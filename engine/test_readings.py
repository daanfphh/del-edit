"""Tests. Run from the del-gui folder with:  py -m unittest engine.test_readings"""

import itertools
import random
import unittest

from engine import ModelError, ReadingError, parse, parse_reading, product_update, worlds_where


def s5(agents, nodes, links):
    """All arrows of equivalence relations. links = {"a": ["w v", "u t"], ...}"""
    result = []
    for agent in agents:
        group = {node: {node} for node in nodes}
        for link in links.get(agent, []):
            merged = set().union(*(group[node] for node in link.split()))
            for node in merged:
                group[node] = merged
        result += [{"agent": agent, "from": w, "to": v} for w in nodes for v in nodes
                   if v in group[w]]
    return result


def event_model(agents, events, links, actual):
    """events = {"e": "(a:b)", ...}, all with precondition true."""
    return {"agents": list(agents), "actual": actual, "arrows": s5(agents, events, links),
            "events": [{"id": e, "pre": "true", "reads": r} for e, r in events.items()]}


def relation(model, agent):
    return {(r["from"], r["to"]) for r in model["arrows"] if r["agent"] == agent}


# Four worlds in a square. Together, any two agents can tell all of them apart.
SQUARE = {"agents": ["a", "b", "c"], "actual": "w_1",
          "worlds": [{"id": f"w_{i}", "true": [p]} for i, p in enumerate("pqrs", 1)],
          "arrows": s5("abc", ["w_1", "w_2", "w_3", "w_4"],
                       {"a": ["w_1 w_3", "w_2 w_4"], "b": ["w_1 w_4", "w_2 w_3"],
                        "c": ["w_1 w_2", "w_3 w_4"]})}


class Notation(unittest.TestCase):
    def test_reading_maps(self):
        for text, a, b, c in (
                ("", "a", "b", "c"), ("(a:b)", "ab", "b", "c"),
                ("a:b", "ab", "b", "c"), ("!(a:b)", "ab", "b", "c"),
                ("({a}:{a,b})", "ab", "b", "c"),
                (" ( { a , b } : { b , c } ) ", "abc", "bc", "c"),
                ("(a:b, c:{a,b})", "ab", "b", "abc"),
                ("(a:b),(a:c)", "abc", "b", "c")):
            self.assertEqual(parse_reading(text, "abc"),
                             {"a": set(a), "b": set(b), "c": set(c)}, text)

    def test_mistakes(self):
        for text in ("(a:d)", "(a:b", "a:b)", "(a)", "(a,b:c)", "(a:{})", "({a b}:c)",
                     "(:a)", "(a:)", "()", "a:b c:a", "(a;b)"):
            with self.assertRaises(ReadingError, msg=text):
                parse_reading(text, "abc")


class Updates(unittest.TestCase):
    def test_one_hack(self):
        result = product_update(SQUARE, event_model("abc", {"e": "(c:b)"}, {}, "e"))
        for agent in "ab":
            self.assertEqual(relation(result, agent),
                             {(f"({w},e)", f"({v},e)") for w, v in relation(SQUARE, agent)})
        self.assertEqual(relation(result, "c"), {(f"(w_{i},e)",) * 2 for i in range(1, 5)})
        self.assertEqual(worlds_where(parse("K_c p and not K_a p"), result), {"(w_1,e)"})

    def test_secret_hacking(self):
        # "Learning What Others Know", Example 6.1 (p. 17):
        # b hacks a, who considers it possible but does not know.
        model = {"agents": ["a", "b"], "actual": "w",
                 "worlds": [{"id": "w", "true": ["p"]}, {"id": "v", "true": []}],
                 "arrows": s5("ab", "wv", {"b": ["w v"]})}
        hack = event_model("ab", {"e": "(b:a)", "f": ""}, {"a": ["e f"]}, "e")
        result = product_update(model, hack)
        for text in ("K_b p", "not K_a K_b p", "M_a K_b p", "K_b not K_a K_b p"):
            self.assertIn("(w,e)", worlds_where(parse(text), result), text)
        self.assertNotIn("(w,f)", worlds_where(parse("K_b p"), result))

    def test_precondition_and_reading_together(self):
        event = event_model("abc", {"e": "({a,b,c}:{a,b,c})"}, {}, "e")
        event["events"][0]["pre"] = "p or q"
        result = product_update(SQUARE, event)
        self.assertEqual([w["id"] for w in result["worlds"]], ["(w_1,e)", "(w_2,e)"])
        self.assertTrue(all(r["from"] == r["to"] for r in result["arrows"]))

    def test_agents_know_what_they_read(self):
        with self.assertRaisesRegex(ModelError, "Agent b"):
            product_update(SQUARE, event_model("abc", {"e": "(b:a)", "f": ""},
                                               {"b": ["e f"]}, "e"))

    def test_unknown_agent(self):
        with self.assertRaisesRegex(ModelError, "called 'd'"):
            product_update(SQUARE, event_model("abc", {"e": "(d:a)"}, {}, "e"))

    def test_the_definition_on_random_models(self):
        # (s,e) ~a (t,f)  iff  e ~a f  and  s ~b t for every b in e(a)   (p. 16)
        dice = random.Random(1)
        for _ in range(60):
            worlds = "stuvw"
            model = {"agents": list("abc"), "actual": "s",
                     "worlds": [{"id": w, "true": []} for w in worlds],
                     "arrows": s5("abc", worlds, {a: [" ".join(dice.sample(worlds, 2))
                                                      for _ in range(3)] for a in "abc"})}
            texts = [dice.choice(["", "(a:b)", "({a,b}:c)", "(c:{a,b})", "(a:b, b:a)"])
                     for _ in range(2)]
            maps = [parse_reading(text, "abc") for text in texts]
            links = {a: ["e f"] for a in "abc" if maps[0][a] == maps[1][a]}
            events = event_model("abc", dict(zip("ef", texts)), links, "e")
            reads = dict(zip("ef", maps))
            result = product_update(model, events)
            for a in "abc":
                expected = {(f"({s},{e})", f"({t},{f})")
                            for s, t, e, f in itertools.product(worlds, worlds, "ef", "ef")
                            if (e, f) in relation(events, a)
                            and all((s, t) in relation(model, b) for b in reads[e][a])}
                self.assertEqual(relation(result, a), expected)


if __name__ == "__main__":
    unittest.main()
