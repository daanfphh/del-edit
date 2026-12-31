"""Tests. Run from the del-gui folder with:  py -m unittest engine.test_plausibility"""

import copy
import random
import unittest

from engine import FormulaError, ModelError, UpdateUndefined, parse
from engine.example import arrows
from engine.formulas import PLAUSIBILITY
from engine.plausibility import Order, action_priority_update, true_worlds

# p. 54, Figure 8: b lied that p; a trusts b.
LIE = {
    "agents": ["a", "b"],
    "worlds": [{"id": "w1", "true": ["q"]}, {"id": "w2", "true": []},
               {"id": "w3", "true": ["p", "q"]}, {"id": "w4", "true": ["p"]}],
    "arrows": arrows("ab: w1 w2", "ab: w2 w1", "a: w2 w3", "ab: w3 w4", "ab: w4 w3"),
    "actual": "w1",
}
ALL = {"w1", "w2", "w3", "w4"}


def announce(formula, drawn=("ab: f e",)):
    """p. 64, Figure 9: the revisable public announcement."""
    return {"agents": ["a", "b"],
            "events": [{"id": "e", "pre": formula}, {"id": "f", "pre": f"not ({formula})"}],
            "arrows": arrows(*drawn), "actual": "e"}


def relation(model, agent):
    order = Order(model, "worlds", agent)
    return {(w, v) for w in order.nodes for v in order.nodes if order.geq(w, v)}


def ranking(*groups):
    """All pairs w >= v, for groups of equally plausible worlds, least plausible first."""
    return {(w, v) for i, group in enumerate(groups) for w in group
            for later in groups[i:] for v in later}


class Figure8(unittest.TestCase):
    """What pp. 53-55 say about the example."""

    def test_implied_arrows(self):
        self.assertEqual(relation(LIE, "a"), ranking(["w1", "w2"], ["w3", "w4"]))
        self.assertEqual(relation(LIE, "b"), ranking(["w1", "w2"]) | ranking(["w3", "w4"]))

    def test_attitudes(self):
        for text, expected in (
                ("B_a p", ALL),
                ("K_a p", set()),
                ("B_a^(not p) not p", ALL),             # she would revise her belief
                ("B_a q or B_a not q", set()),          # no information about q
                ("K_b p or K_b not p", ALL),
                ("K_a (K_b p or K_b not p)", ALL),
                ("K_b not p", {"w1", "w2"}),
                ("K_b B_a p", ALL),
                ("D_a p", {"w3", "w4"}),                # not at w1: p is false there
                ("*_a p", {"w3", "w4"}),
                ("*_a true", {"w3", "w4"}),
                ("*_a not p", {"w1", "w2"}),
                ("*_a q", {"w3"})):
            self.assertEqual(true_worlds(text, LIE), expected, text)


class Update(unittest.TestCase):
    def test_revisable_announcement(self):
        # Figure 9: the q-worlds move below the others, the rest stays (p. 68).
        result = action_priority_update(LIE, announce("q"))
        self.assertEqual({w["id"]: w["true"] for w in result["worlds"]},
                         {"(w1,e)": ["q"], "(w3,e)": ["p", "q"], "(w2,f)": [], "(w4,f)": ["p"]})
        self.assertEqual(result["actual"], "(w1,e)")
        self.assertEqual(relation(result, "a"), ranking(["(w2,f)"], ["(w4,f)"], ["(w1,e)"], ["(w3,e)"]))
        self.assertEqual(relation(result, "b"),
                         ranking(["(w2,f)"], ["(w1,e)"]) | ranking(["(w4,f)"], ["(w3,e)"]))
        everywhere = {w["id"] for w in result["worlds"]}
        self.assertEqual(true_worlds("B_a q and B_b q and not K_a q", result), everywhere)

    def test_private_announcement(self):
        # Figure 11 with G = {a}: a gets the information, b does not notice.
        event = {"agents": ["a", "b"],
                 "events": [{"id": "e", "pre": "q"}, {"id": "f", "pre": "true"}],
                 "arrows": arrows("b: e f"), "actual": "e"}
        result = action_priority_update(LIE, event)
        for text in ("K_a q", "not B_b q", "B_b not B_a q", "K_b not p"):
            self.assertIn("(w1,e)", true_worlds(text, result), text)

    def test_conservative_upgrade(self):
        # p. 68, one agent: only the best F-worlds move to the most plausible place.
        chain = {"agents": ["a"], "actual": "x",
                 "worlds": [{"id": "x", "true": ["p"]}, {"id": "y", "true": ["p"]}, {"id": "z", "true": []}],
                 "arrows": arrows("a: x y", "a: y z")}
        event = {"agents": ["a"], "actual": "f", "arrows": arrows("a: f e"),
                 "events": [{"id": "e", "pre": "*_a p"}, {"id": "f", "pre": "not *_a p"}]}
        self.assertEqual(relation(action_priority_update(chain, event), "a"),
                         ranking(["(x,f)"], ["(z,f)"], ["(y,e)"]))

    def test_undefined(self):
        with self.assertRaises(UpdateUndefined):
            action_priority_update(LIE, announce("p"))

    def test_inputs_are_unchanged_and_result_can_be_used_again(self):
        event = announce("q")
        before = copy.deepcopy((LIE, event))
        second = action_priority_update(action_priority_update(LIE, event), event)
        self.assertEqual(second["actual"], "((w1,e),e)")
        self.assertEqual((LIE, event), before)


class RandomModels(unittest.TestCase):
    """Checks that hold for all models, on many random ones."""

    TEXTS = ["p", "not q", "p and q", "p or q", "K_a p", "D_a q", "D_b not p", "B_a p",
             "B_b^q p", "*_a p", "*_b (p or q)", "K_b (p -> q)", "<>_a p", "M_b q", "true"]

    def random_order(self, rng, nodes):
        """Random arrows for one agent that can always be compared."""
        parts = [[], []]
        for node in nodes:
            rng.choice(parts).append((rng.randrange(3), node))
        return [(w, v) for part in parts for i, w in part for j, v in part if i >= j and w != v]

    def random_model(self, rng, kind, count, names):
        ids = [f"{names}{i}" for i in range(count)]
        nodes = ([{"id": i, "true": [x for x in "pq" if rng.random() < 0.5]} for i in ids]
                 if kind == "worlds" else [{"id": i, "pre": rng.choice(self.TEXTS)} for i in ids])
        return {"agents": ["a", "b"], kind: nodes, "actual": rng.choice(ids),
                "arrows": [{"agent": agent, "from": w, "to": v} for agent in "ab"
                           for w, v in self.random_order(rng, ids)]}

    def updates(self):
        rng = random.Random(1)
        done = 0
        while done < 150:
            model = self.random_model(rng, "worlds", rng.randint(1, 5), "w")
            event = self.random_model(rng, "events", rng.randint(1, 4), "e")
            try:
                result = action_priority_update(model, event)
            except UpdateUndefined:
                continue
            done += 1
            yield model, event, result

    def test_arrows_between_bundles_tell_the_whole_update(self):
        # Read the bundled picture as MANUAL-plausibility.txt explains it, and
        # compare with the definition on p. 66.
        for model, event, result in self.updates():
            bundle = {w["id"]: w["event"] for w in result["worlds"]}
            old = {new: new[1:-1].split(",")[0] for new in bundle}
            picture = result["bundle_arrows"]
            for agent in "ab":
                worlds = Order(model, "worlds", agent)
                events = Order(event, "events", agent)
                inside = Order(dict(result, arrows=picture["inside"]), "worlds", agent)
                between = Order(dict(event, arrows=picture["between"]), "events", agent)
                for w in bundle:
                    for v in bundle:
                        e, f = bundle[w], bundle[v]
                        if e == f:
                            seen = inside.geq(w, v)
                        elif between.equal(e, f):
                            seen = worlds.geq(old[w], old[v])
                        else:
                            seen = between.geq(e, f) and old[v] in worlds.component[old[w]]
                        true = ((events.greater(e, f) and old[v] in worlds.component[old[w]])
                                or (events.equal(e, f) and worlds.geq(old[w], old[v])))
                        self.assertEqual(seen, true, (agent, w, v))

    def test_no_arrow_between_bundles_can_be_missed(self):
        for model, event, result in self.updates():
            between = result["bundle_arrows"]["between"]
            compared = {(r["agent"], r["from"], r["to"]) for r in between}
            for agent, e, f in compared:
                rest = [r for r in between if (r["agent"], {r["from"], r["to"]}) != (agent, {e, f})]
                self.assertFalse(Order(dict(event, arrows=rest), "events", agent).geq(e, f))

    def test_definition_of_the_update(self):
        # The arrows of the result, with the implied ones, are exactly p. 66.
        for model, event, result in self.updates():
            ids = {w["id"] for w in result["worlds"]}
            for agent in "ab":
                m, e = Order(model, "worlds", agent), Order(event, "events", agent)
                expected = set()
                for v1 in m.nodes:
                    for f1 in e.nodes:
                        for v2 in m.nodes:
                            for f2 in e.nodes:
                                start, end = f"({v1},{f1})", f"({v2},{f2})"
                                if start in ids and end in ids and (
                                        (e.greater(f1, f2) and m.component[v1] == m.component[v2])
                                        or (e.equal(f1, f2) and m.geq(v1, v2))):
                                    expected.add((start, end))
                self.assertEqual(relation(result, agent), expected)

    def test_reduction_axioms(self):
        # Axioms 4 and 5 (p. 71), for K_a and D_a after the update.
        for model, event, result in self.updates():
            names = {w["id"] for w in result["worlds"]}
            for agent in "ab":
                m, e = Order(model, "worlds", agent), Order(event, "events", agent)
                for text in ("p", "q", "p and not q"):
                    good = true_worlds(text, result)
                    # [A,f]G: where f cannot happen, or G is true afterwards.
                    after = {f: {v for v in m.nodes if f"({v},{f})" not in names or f"({v},{f})" in good}
                             for f in e.nodes}
                    know = true_worlds(f"K_{agent} ({text})", result)
                    safe = true_worlds(f"D_{agent} ({text})", result)
                    for v in m.nodes:
                        for f in e.nodes:
                            if f"({v},{f})" not in names:
                                continue
                            # Axiom 4 is printed with "equally plausible"; it holds
                            # for all events that the agent considers possible.
                            self.assertEqual(f"({v},{f})" in know, all(
                                m.component[v] <= after[g] for g in e.component[f]))
                            self.assertEqual(f"({v},{f})" in safe, all(
                                m.component[v] <= after[g] if e.greater(f, g) else m.below[v] <= after[g]
                                for g in e.below[f]))

    def test_conditional_belief(self):
        # The abbreviation on p. 58 and the fact about *_a on p. 61.
        for model, _, _ in self.updates():
            for g in ("q", "not p", "K_b p", "true"):
                belief = true_worlds(f"B_a^({g}) p", model)
                self.assertEqual(belief, true_worlds(f"M_a ({g}) -> M_a (({g}) and D_a (({g}) -> p))", model))
                self.assertEqual(belief, true_worlds(f"K_a (*_a ({g}) -> p)", model))

    def test_few_arrows(self):
        for _, _, result in self.updates():
            # Two for each world at most: linked both ways, or one to the next group.
            for agent in "ab":
                count = sum(r["agent"] == agent for r in result["arrows"])
                self.assertLessEqual(count, 2 * (len(result["worlds"]) - 1))


class Formulas(unittest.TestCase):
    def test_spellings_agree(self):
        for group in (["D_a p", "[]_a p", "□_a p"], ["<>_a p", "◇_a p"], ["*_a p", "∗_a p"],
                      ["K_a p", "[a]p"], ["B_a p", "B_a^true p"],
                      ["B_a^(p and q) r", "B_a^{p and q} r", "B_a ^ (p∧q) r"]):
            self.assertEqual(len({parse(text, PLAUSIBILITY) for text in group}), 1, group)

    def test_what_binds_tighter(self):
        for short, full in (("B_a p and q", "(B_a p) and q"), ("B_a^q p and r", "(B_a^q p) and r"),
                            ("B_a^not q p", "B_a^(not q) p"), ("*_a p -> q", "(*_a p) -> q"),
                            ("not D_a p", "not (D_a p)")):
            self.assertEqual(parse(short, PLAUSIBILITY), parse(full, PLAUSIBILITY))

    def test_unreadable(self):
        for text in ("B_a^ p", "B_a^q", "B_a^K_b q p", "B_a^(q p", "B_a^{q) p", "K_a^q p", "[] p", "{p}"):
            with self.assertRaises(FormulaError, msg=text):
                parse(text, PLAUSIBILITY)

    def test_the_first_tool_does_not_read_them(self):
        self.assertEqual(parse("B_a"), ("letter", "B_a"))
        for text in ("B_a p", "[]_a p", "*_a p", "<>_a p"):
            with self.assertRaises(FormulaError, msg=text):
                parse(text)


class Checks(unittest.TestCase):
    def test_incomparable_worlds(self):
        # The picture that p. 52 forbids: a-arrows from u to w and to v only.
        model = {"agents": ["a"], "actual": "u", "arrows": arrows("a: u w", "a: u v"),
                 "worlds": [{"id": i, "true": []} for i in "wuv"]}
        event = {"agents": ["a"], "actual": "e", "arrows": [], "events": [{"id": "e", "pre": "true"}]}
        with self.assertRaisesRegex(ModelError, "'w' and 'v'"):
            action_priority_update(model, event)
        model["arrows"] += arrows("a: w v")
        action_priority_update(model, event)

    def test_actual_world_and_event_are_optional(self):
        event = announce("q")
        full = action_priority_update(LIE, event)
        for actual_world, actual_event in ((None, "e"), ("w1", None), (None, None)):
            result = action_priority_update(dict(LIE, actual=actual_world),
                                            dict(event, actual=actual_event))
            self.assertEqual(result, dict(full, actual=None))
        never = dict(event, actual=None, events=[dict(e, pre="false") for e in event["events"]])
        with self.assertRaisesRegex(UpdateUndefined, "no event can happen"):
            action_priority_update(LIE, never)

    def test_other_mistakes(self):
        for model, event in ((dict(LIE, actual="x"), announce("q")),
                             (dict(LIE, agents=["a", "b", "c"]), announce("q")),
                             (LIE, announce("B_c q")), (LIE, announce("B_a^(K_c q) q"))):
            with self.assertRaises(ModelError):
                action_priority_update(model, event)


if __name__ == "__main__":
    unittest.main()
