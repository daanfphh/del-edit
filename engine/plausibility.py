"""Plausibility models and the action-priority update.

    from engine.plausibility import action_priority_update
    new_model = action_priority_update(plausibility, event)

Page numbers are those of the PDF that engine/__init__.py names (sections 4.3 and
4.4). The two formats are those of models.py, but arrows mean something else:

    an a-arrow from w to v  means  w >=_a v  (p. 49),

that is, agent a finds v at least as plausible as w. Arrows point towards the
more plausible worlds. As in the PDF, loops and transitive arrows are implied:
you may leave them out, and the result leaves them out too.
"""

from .formulas import PLAUSIBILITY, parse, worlds_where
from .models import ModelError, check_epistemic, check_event
from .update import UpdateUndefined


# --- The order of one agent -------------------------------------------------

class Order:
    """The relation >=_a of one agent on the worlds or events of a model."""

    def __init__(self, model, nodes_key, agent):
        self.nodes = [node["id"] for node in model[nodes_key]]
        next_to = {node: set() for node in self.nodes}      # one arrow away
        beside = {node: set() for node in self.nodes}       # the same, ignoring direction
        for arrow in model["arrows"]:
            if arrow["agent"] == agent:
                next_to[arrow["from"]].add(arrow["to"])
                beside[arrow["from"]].add(arrow["to"])
                beside[arrow["to"]].add(arrow["from"])
        # below[w] = all v with w >=_a v, including the implied arrows.
        self.below = {node: reachable(node, next_to) for node in self.nodes}
        # component[w] = cc_a(w), what a considers possible at w (p. 50).
        self.component = {node: reachable(node, beside) for node in self.nodes}

    def geq(self, w, v):
        """w >=_a v: v is at least as plausible as w."""
        return v in self.below[w]

    def greater(self, w, v):
        """w >_a v: v is strictly more plausible than w."""
        return self.geq(w, v) and not self.geq(v, w)

    def equal(self, w, v):
        return self.geq(w, v) and self.geq(v, w)

    def most_plausible(self, some):
        """min_a(some): the worlds in `some` with none in `some` strictly below (p. 56)."""
        return {w for w in some if not any(self.greater(w, v) for v in some)}


def reachable(start, steps):
    """Everything you can reach from `start`, including `start` itself."""
    found, todo = {start}, [start]
    while todo:
        for node in steps[todo.pop()]:
            if node not in found:
                found.add(node)
                todo.append(node)
    return found


def check_connected(model, name, nodes_key):
    """Local connectedness (pp. 50-52): an agent can compare any two worlds that
    are linked by its arrows, whatever the direction of those arrows."""
    for agent in model["agents"]:
        order = Order(model, nodes_key, agent)
        for w in order.nodes:
            for v in order.nodes:
                if v in order.component[w] and not (order.geq(w, v) or order.geq(v, w)):
                    raise ModelError(
                        f"In the {name}, {agent}-arrows link '{w}' and '{v}', but "
                        f"do not say which of the two is more plausible for {agent}. "
                        f"Draw an {agent}-arrow between them, or one both ways if "
                        "they are equally plausible.")


# --- Formulas (pp. 57-61) ---------------------------------------------------

def true_worlds(text, model):
    """The set of ids of the worlds of a plausibility model where a formula holds."""
    return worlds_where(parse(text, PLAUSIBILITY), model, compare_plausibility)


def compare_plausibility(kind, agent, parts, model):
    """The worlds where K_a, M_a, D_a, <>_a, *_a or B_a holds, given `parts`:
    the worlds where the inside (and for B_a also the condition) holds."""
    order = Order(model, "worlds", agent)
    inside = parts[0]

    def holds(w):
        if kind == "K":                 # in all worlds a considers possible
            return order.component[w] <= inside
        if kind == "M":
            return bool(order.component[w] & inside)
        if kind == "D":                 # in all worlds at least as plausible
            return order.below[w] <= inside
        if kind == "dual D":
            return bool(order.below[w] & inside)
        if kind == "*":                 # here, but nowhere strictly more plausible
            return w in inside and not any(order.greater(w, v) for v in inside)
        # B: in the most plausible worlds where the condition is true
        return order.most_plausible(parts[1] & order.component[w]) <= inside

    return {w for w in order.nodes if holds(w)}


# --- The update (pp. 65-66) -------------------------------------------------

def action_priority_update(plausibility, event):
    """Return the plausibility model that results when `event` happens.

    The arguments are not changed. The result can be used as the plausibility
    model of a next update. The actual world and the actual event are optional,
    as in product_update (update.py).
    """
    check_epistemic(plausibility, "plausibility model", PLAUSIBILITY)
    check_event(event, PLAUSIBILITY)
    if set(plausibility["agents"]) != set(event["agents"]):
        raise ModelError(
            "The two models have different agents: "
            f"{', '.join(plausibility['agents'])} and {', '.join(event['agents'])}.")
    check_connected(plausibility, "plausibility model", "worlds")
    check_connected(event, "event model", "events")

    # For each event: the worlds where its precondition is true.
    possible_in = {f["id"]: true_worlds(f["pre"], plausibility) for f in event["events"]}
    actual = (plausibility.get("actual"), event.get("actual"))
    if None not in actual and actual[0] not in possible_in[actual[1]]:
        raise UpdateUndefined(
            f"The update is undefined: the precondition of the actual event "
            f"'{actual[1]}' is false at the actual world '{actual[0]}'.")
    if not any(possible_in.values()):
        raise UpdateUndefined("The update has no worlds: no event can happen in any world.")

    # New worlds: pairs (v, f) where v satisfies the precondition of f.
    # The pair keeps the letters of v, because events do not change facts.
    name_of = {}            # (v, f) -> name of the new world
    new_worlds = []
    for f in event["events"]:
        for v in plausibility["worlds"]:
            if v["id"] in possible_in[f["id"]]:
                name = f"({v['id']},{f['id']})"
                while name in name_of.values():   # only if names contain commas
                    name += "'"
                name_of[v["id"], f["id"]] = name
                new_worlds.append({"id": name, "true": list(v["true"]),
                                   "event": f["id"]})

    new_arrows = []
    inside, between = [], []        # for "Bundle by event", see bundle_links
    for agent in plausibility["agents"]:
        worlds = Order(plausibility, "worlds", agent)
        events = Order(event, "events", agent)

        def geq(pair1, pair2):
            (v1, f1), (v2, f2) = pair1, pair2
            return ((events.greater(f1, f2) and v2 in worlds.component[v1])
                    or (events.equal(f1, f2) and worlds.geq(v1, v2)))

        for pair1, pair2 in arrows_to_draw(list(name_of), geq, plausibility, event, agent):
            new_arrows.append({"agent": agent, "from": name_of[pair1], "to": name_of[pair2]})

        for f in events.nodes:
            pairs = [pair for pair in name_of if pair[1] == f]
            for pair1, pair2 in arrows_to_draw(pairs, geq, plausibility, event, agent):
                inside.append({"agent": agent, "from": name_of[pair1], "to": name_of[pair2]})
        for f1, f2 in bundle_links(list(name_of), geq, events, event, agent):
            between.append({"agent": agent, "from": f1, "to": f2})

    return {
        "agents": list(plausibility["agents"]),
        "worlds": new_worlds,
        "arrows": new_arrows,
        "actual": name_of.get(actual),
        "bundle_arrows": {"inside": inside, "between": between},
    }


# --- Leaving out the implied arrows -----------------------------------------
# Drawing all of >=_a would give very many arrows. It is enough to draw, as in
# Figure 8 (p. 54), two-way arrows that link the equally plausible worlds, and
# one arrow from each such group to the group just below it.

def arrows_to_draw(pairs, geq, plausibility, event, agent):
    """Few arrows from which all of `geq` follows. Where there is a choice, take
    arrows that look like those in the two models that were drawn."""
    worlds_drawn, events_drawn = (
        {(r["from"], r["to"]) for r in model["arrows"] if r["agent"] == agent}
        for model in (plausibility, event))
    place = {pair: i for i, pair in enumerate(pairs)}

    def strangeness(link):
        (v1, f1), (v2, f2) = link
        like_worlds = f1 == f2 and ((v1, v2) in worlds_drawn or (v2, v1) in worlds_drawn)
        like_events = v1 == v2 and ((f1, f2) in events_drawn or (f2, f1) in events_drawn)
        kind = (0 if like_worlds else 1 if like_events else 2 if f1 == f2
                else 3 if v1 == v2 else 4)
        return kind, place[v1, f1], place[v2, f2]

    # Groups of equally plausible pairs, for each set of comparable pairs.
    groups = []
    for pair in pairs:
        for group in groups:
            if geq(pair, group[0]) and geq(group[0], pair):
                group.append(pair)
                break
        else:
            groups.append([pair])

    arrows = []
    for group in groups:
        # Link the whole group, each time with the least strange arrow.
        best = {q: (group[0], q) for q in group[1:]}     # q -> best arrow to reach q
        while best:
            one, other = min(best.values(), key=strangeness)
            arrows += [(one, other), (other, one)]
            del best[other]
            for q in best:
                best[q] = min(best[q], (other, q), key=strangeness)
        # Then one arrow to the next group: the least plausible of those below.
        below = [g for g in groups if g is not group and geq(group[0], g[0])]
        if below:
            following = next(g for g in below if all(geq(g[0], h[0]) for h in below))
            arrows.append(min(((p, q) for p in group for q in following), key=strangeness))
    return arrows


# --- One bundle of worlds per event -----------------------------------------
# The bundle of event f holds all new worlds (v, f). The arrows drawn between
# the new worlds do not show the arrows between bundles: many are left out,
# also inside a bundle if a detour through another bundle implies them.

def bundle_links(pairs, geq, events, event, agent):
    """Few arrows (f1, f2) between events that tell how the agent compares worlds
    in different bundles, by the definition of the update:

    one way    (v2, f2) is strictly more plausible than (v1, f1) whenever the
               agent's arrows linked v1 and v2 in the old model;
    two ways   the old order of v1 and v2 decides.

    As always, arrows that follow by transitivity are left out. Bundles in which
    the agent cannot compare any two worlds do not get an arrow.
    """
    needed = {(p[1], q[1]) for p in pairs for q in pairs if p[1] != q[1] and geq(p, q)}
    # Equally plausible events always get an arrow both ways, so that an arrow
    # one way can only mean "strictly".
    needed |= {(f2, f1) for f1, f2 in needed if events.equal(f1, f2)}

    def enough(links):
        steps = {f: {f2 for f1, f2 in links if f1 == f} for f in events.nodes}
        reach = {f: reachable(f, steps) for f in events.nodes}
        return all(f2 in reach[f1] for f1, f2 in needed)

    drawn = {(r["from"], r["to"]) for r in event["arrows"] if r["agent"] == agent}
    place = {f: i for i, f in enumerate(events.nodes)}

    def removal_order(link):        # try to miss the arrows that nobody drew first
        return link in drawn or link[::-1] in drawn, -place[link[0]], -place[link[1]]

    links = set(needed)
    for link in sorted(needed, key=removal_order):
        fewer = links - {link, link[::-1]}
        if link in links and enough(fewer):
            links = fewer
    return sorted(links, key=lambda link: (place[link[0]], place[link[1]]))
