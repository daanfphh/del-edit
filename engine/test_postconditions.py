"""Tests. Run from the folder with start.py:  py -m unittest engine.test_postconditions"""

import copy
import random
import unittest

from engine import (ModelError, PostconditionError, parse, parse_postcondition,
                    product_update, worlds_where)


def arrows(agents, *pairs):
    return [{"agent": a, "from": w, "to": v} for a in agents for w, v in map(str.split, pairs)]


def event_model(posts, links=(), pre="true", actual=None):
    """posts = {"e": "q := not q", ...}. All agents have the loops and `links`."""
    return {"agents": ["a", "b"], "actual": actual,
            "events": [{"id": e, "pre": pre, "post": post} for e, post in posts.items()],
            "arrows": arrows("ab", *(f"{e} {e}" for e in posts), *links)}


def letters(model):
    return {world["id"]: set(world["true"]) for world in model["worlds"]}


# Model M of Figure G2 (p. 175).
LIGHT = {"agents": ["a", "b"], "actual": "w",
         "worlds": [{"id": "w", "true": ["p", "q"]}, {"id": "v", "true": ["q"]}],
         "arrows": arrows("ab", "w w", "w v", "v w", "v v")}


class Notation(unittest.TestCase):
    def test_changes(self):
        self.assertEqual(parse_postcondition("  "), {})
        for text in ("p := q and r, q := true", "p:=q & r;q:=⊤"):
            self.assertEqual(parse_postcondition(text),
                             {"p": parse("q and r"), "q": ("true",)}, text)

    def test_mistakes(self):
        for text in ("q", "q :=", ":= q", "q = p", "q := p,", "q := p q := p", "K_a q := p",
                     "K_a := p", "not := p", "p q := p", "q := p, q := r", "q := (p",
                     "q := p := r"):
            with self.assertRaises(PostconditionError, msg=text):
                parse_postcondition(text)


class Updates(unittest.TestCase):
    def test_light_switch_on_page_175(self):
        flip = event_model({"e": "q := not q"}, actual="e")
        off = product_update(LIGHT, flip)
        self.assertEqual(letters(off), {"(w,e)": {"p"}, "(v,e)": set()})
        self.assertEqual(off["actual"], "(w,e)")
        self.assertEqual(len(off["arrows"]), len(LIGHT["arrows"]))
        on = product_update(off, flip)
        self.assertEqual(letters(on), {"((w,e),e)": {"p", "q"}, "((v,e),e)": {"q"}})

    def test_all_changes_happen_at_once(self):
        result = product_update(LIGHT, event_model({"e": "p := q, q := p"}))
        self.assertEqual(letters(result), {"(w,e)": {"p", "q"}, "(v,e)": {"p"}})

    def test_formulas_are_about_the_old_model(self):
        # The event itself tells everybody p, but before it nobody knew p.
        result = product_update(LIGHT, event_model({"e": "r := K_a p, s := not K_a p"}, pre="p"))
        self.assertEqual(letters(result), {"(w,e)": {"p", "q", "s"}})

    def test_a_secret_change(self):
        # Agent b does not notice that the light goes off.
        event = event_model({"e": "q := false", "f": ""}, actual="e")
        event["arrows"] = arrows("a", "e e", "f f") + arrows("b", "e f", "f f")
        result = product_update(LIGHT, event)
        self.assertIn("(w,e)", worlds_where(parse("not q and K_a not q and K_b q"), result))

    def test_together_with_a_reading(self):
        model = copy.deepcopy(LIGHT)
        model["arrows"] = arrows("a", "w w", "w v", "v w", "v v") + arrows("b", "w w", "v v")
        event = event_model({"e": "p := not p"})
        event["events"][0]["reads"] = "(a:b)"
        result = product_update(model, event)
        self.assertEqual(letters(result), {"(w,e)": {"q"}, "(v,e)": {"p", "q"}})
        self.assertTrue(all(r["from"] == r["to"] for r in result["arrows"]))

    def test_the_definition_on_random_models(self):
        # p is true at (v,g) iff the formula of p in g was true at v   (p. 174)
        dice = random.Random(1)
        formulas = ["true", "false", "q", "not p", "K_a p", "M_b (q and r)", "p -> K_b r"]
        for _ in range(60):
            worlds = "stuv"
            model = {"agents": ["a", "b"],
                     "worlds": [{"id": w, "true": dice.sample("pqr", dice.randrange(4))} for w in worlds],
                     "arrows": [{"agent": a, "from": w, "to": v} for a in "ab" for w in worlds
                                for v in worlds if dice.random() < 0.4]}
            before = copy.deepcopy(model)
            sub = {e: {p: dice.choice(formulas) for p in dice.sample("pqrx", dice.randrange(4))}
                   for e in "ef"}
            result = product_update(model, event_model(
                {e: ", ".join(f"{p} := {F}" for p, F in sub[e].items()) for e in "ef"}, ["e f"]))
            self.assertEqual(model, before)
            for v in worlds:
                for g in "ef":
                    expected = {p for p in "pqrx"
                                if v in worlds_where(parse(sub[g].get(p, p)), model)}
                    self.assertEqual(letters(result)[f"({v},{g})"], expected)

    def test_unknown_agent(self):
        with self.assertRaisesRegex(ModelError, "'q' in event 'e'.*called 'd'"):
            product_update(LIGHT, event_model({"e": "q := K_d p"}))


if __name__ == "__main__":
    unittest.main()
