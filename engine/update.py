"""The product update (definition on p. 27), also for events with a reading action
("Learning What Others Know", p. 16), for events that change facts (p. 174).

A network needs nothing special here. It consists of ordinary propositions, and what
a reading needs and does to it is in the pre- and postconditions, see network.py."""

from .formulas import parse, worlds_where
from .models import (ModelError, check_epistemic, check_event, check_reserved, event_changes,
                     event_readings)
from .postconditions import letters_after


class UpdateUndefined(ValueError):
    """The actual event cannot happen in the actual world, or no event can happen
    in any world."""


def product_update(epistemic, event):
    """Return the epistemic model that results when `event` happens.

    Both arguments and the result are dictionaries in the format described in
    models.py. The arguments are not changed. The result can be used as the
    epistemic model of a next update.

    The actual world and the actual event are optional. If both are given, the
    event must be possible in that world, and the result has an actual world.
    Otherwise the result has none: "actual" is None.
    """
    check_epistemic(epistemic)
    check_event(event)
    check_reserved(epistemic, event)
    # The PDF uses one fixed set of agents. If the two models disagree, that is
    # probably a drawing mistake, so say so instead of continuing.
    if set(epistemic["agents"]) != set(event["agents"]):
        raise ModelError(
            "The two models have different agents: "
            f"{', '.join(epistemic['agents'])} and {', '.join(event['agents'])}.")

    # For each event: the worlds where its precondition is true.
    possible_in = {e["id"]: worlds_where(parse(e["pre"]), epistemic)
                   for e in event["events"]}

    actual = (epistemic.get("actual"), event.get("actual"))
    if None not in actual and actual[0] not in possible_in[actual[1]]:
        raise UpdateUndefined(
            f"The update is undefined: the precondition of the actual event "
            f"'{actual[1]}' is false at the actual world '{actual[0]}'."
            + about_access(epistemic, event, [actual[1]]))
    if not any(possible_in.values()):
        raise UpdateUndefined("The update has no worlds: no event can happen in any world."
                              + about_access(epistemic, event, list(possible_in)))

    # New worlds: pairs (v, f) where v satisfies the precondition of f.
    # The pair keeps the letters of v, except those that the postcondition of f
    # changes. Its formulas are read in the old model, at v.
    # "event" and "world" are extra: the editor uses them to bundle the new worlds
    # by event and to compare them with the old ones.
    name_of = {}            # (v, f) -> name of the new world
    new_worlds = []
    changes = event_changes(event)
    for f in event["events"]:
        letters = letters_after(changes[f["id"]], epistemic)
        for v in epistemic["worlds"]:
            if v["id"] in possible_in[f["id"]]:
                name = f"({v['id']},{f['id']})"
                while name in name_of.values():   # only if names contain commas
                    name += "'"
                name_of[v["id"], f["id"]] = name
                new_worlds.append({"id": name, "true": letters[v["id"]],
                                   "event": f["id"], "world": v["id"]})

    # New arrows: (v1, f1) -> (v2, f2) for an agent exactly when that agent has
    # both an arrow v1 -> v2 and an arrow f1 -> f2. If the agent reads others in
    # f1, all of those must have an arrow v1 -> v2 too: what one of them can
    # tell apart, the reader can now tell apart.
    reads = event_readings(event)
    old_arrows = {(r["agent"], r["from"], r["to"]) for r in epistemic["arrows"]}
    new_arrows = []
    for r in epistemic["arrows"]:
        for s in event["arrows"]:
            start = name_of.get((r["from"], s["from"]))
            end = name_of.get((r["to"], s["to"]))
            if r["agent"] == s["agent"] and start and end and all(
                    (source, r["from"], r["to"]) in old_arrows
                    for source in reads[s["from"]][r["agent"]]):
                arrow = {"agent": r["agent"], "from": start, "to": end}
                if arrow not in new_arrows:       # in case one was drawn twice
                    new_arrows.append(arrow)

    return {
        "agents": list(epistemic["agents"]),
        "worlds": new_worlds,
        "arrows": new_arrows,
        "actual": name_of.get(actual),
        **({"network": epistemic["network"]} if "network" in epistemic else {}),
    }


def about_access(epistemic, event, event_ids):
    """The most likely reason in a model with a network: a hack without access."""
    reads = event_readings(event)
    hacks = any(sources - {agent} for e in event_ids for agent, sources in reads[e].items())
    return " A hack needs access: (a:b) can only happen where aNb is true." \
        if "network" in epistemic and hacks else ""
