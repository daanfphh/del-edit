"""Tests. Run from the del-gui folder with:  py -m unittest engine.test_engine"""

import copy
import unittest

from engine import (FormulaError, ModelError, UpdateUndefined, parse,
                    product_update, worlds_where)
from engine.example import M, PRIVATE, arrows


def arrow_set(model):
    return {(r["agent"], r["from"], r["to"]) for r in model["arrows"]}


def letters(model):
    return {world["id"]: set(world["true"]) for world in model["worlds"]}


# p. 19, Figure 1.
CHAIN = {
    "agents": ["a", "b"],
    "worlds": [{"id": "w", "true": ["p"]}, {"id": "v", "true": ["p"]},
               {"id": "u", "true": ["p"]}, {"id": "t", "true": []}],
    "arrows": arrows("a: w v", "b: v u", "a: u t"),
    "actual": "w",
}
# p. 31, Figure 4: the public announcement of p.
PUBLIC = {
    "agents": ["a", "b"],
    "events": [{"id": "e", "pre": "p"}],
    "arrows": arrows("ab: e e"),
    "actual": "e",
}


class PicturesInThePdf(unittest.TestCase):
    def test_page_19_public_announcement(self):
        # Figure 2, where the PDF writes w for what is here (w,e), and so on.
        result = product_update(CHAIN, PUBLIC)
        self.assertEqual(letters(result),
                         {"(w,e)": {"p"}, "(v,e)": {"p"}, "(u,e)": {"p"}})
        self.assertEqual(arrow_set(result),
                         {("a", "(w,e)", "(v,e)"), ("b", "(v,e)", "(u,e)")})
        self.assertEqual(result["actual"], "(w,e)")

    def test_page_28_private_announcement(self):
        result = product_update(M, PRIVATE)
        self.assertEqual(letters(result),
                         {"(w,e)": {"p", "q"}, "(w,f)": {"p", "q"}, "(v,f)": {"q"}})
        expected = {("a", "(w,e)", "(w,e)"),
                    ("b", "(w,e)", "(w,f)"), ("b", "(w,e)", "(v,f)")}
        for agent in "ab":
            for start in ("(w,f)", "(v,f)"):
                for end in ("(w,f)", "(v,f)"):
                    expected.add((agent, start, end))
        self.assertEqual(arrow_set(result), expected)
        self.assertEqual(result["actual"], "(w,e)")

    def test_page_29_what_the_agents_know_afterwards(self):
        result = product_update(M, PRIVATE)
        for text in ("K_a p", "not K_b p", "K_b not K_a p"):
            self.assertIn("(w,e)", worlds_where(parse(text), result), text)


class Update(unittest.TestCase):
    def test_new_worlds_name_their_event(self):
        result = product_update(M, PRIVATE)
        for world in result["worlds"]:
            self.assertTrue(world["id"].endswith(f",{world['event']})"))

    def test_actual_world_and_event_are_optional(self):
        full = product_update(M, PUBLIC)
        for actual_world, actual_event in ((None, "e"), ("w", None), ("v", None), (None, None)):
            result = product_update(dict(M, actual=actual_world), dict(PUBLIC, actual=actual_event))
            self.assertEqual(result, dict(full, actual=None))
            self.assertEqual(product_update(result, dict(PUBLIC, actual=None))["actual"], None)
        without = [{k: v for k, v in model.items() if k != "actual"} for model in (M, PUBLIC)]
        self.assertEqual(product_update(*without), dict(full, actual=None))

    def test_undefined_when_nothing_can_happen(self):
        never = dict(PUBLIC, actual=None, events=[{"id": "e", "pre": "false"}])
        with self.assertRaisesRegex(UpdateUndefined, "no event can happen"):
            product_update(dict(M, actual=None), never)

    def test_undefined_when_actual_event_cannot_happen(self):
        event = copy.deepcopy(PUBLIC)
        event["events"][0]["pre"] = "not p"
        with self.assertRaises(UpdateUndefined):
            product_update(M, event)

    def test_precondition_about_knowledge(self):
        # On the chain, "a does not know p" is true at u only: u has an a-arrow
        # to t, where p is false. So u has to be the actual world here.
        chain = dict(CHAIN, actual="u")
        event = copy.deepcopy(PUBLIC)
        event["events"][0]["pre"] = "not K_a p"
        result = product_update(chain, event)
        self.assertEqual(set(letters(result)), {"(u,e)"})

    def test_result_can_be_updated_again_and_inputs_are_unchanged(self):
        before = copy.deepcopy((M, PRIVATE))
        second = product_update(product_update(M, PRIVATE), PUBLIC)
        self.assertEqual(second["actual"], "((w,e),e)")
        self.assertEqual((M, PRIVATE), before)

    def test_new_names_never_clash(self):
        model = {"agents": ["a"], "arrows": [], "actual": "x",
                 "worlds": [{"id": "x", "true": []}, {"id": "x,y", "true": []}]}
        event = {"agents": ["a"], "arrows": [], "actual": "z",
                 "events": [{"id": "z", "pre": "true"}, {"id": "y,z", "pre": "true"}]}
        self.assertEqual(len(letters(product_update(model, event))), 4)


class Formulas(unittest.TestCase):
    def test_spellings_agree(self):
        for group in (["not p", "~p", "!p", "¬p"],
                      ["p and q", "p & q", "p && q", "p∧q"],
                      ["p or q", "p | q", "p || q", "p∨q"],
                      ["p implies q", "p -> q", "p => q", "p→q"],
                      ["K_a p", "[a]p", "[ a ] p"], ["M_a p", "<a>p"],
                      ["true", "⊤"], ["false", "⊥"]):
            self.assertEqual(len({parse(text) for text in group}), 1, group)

    def test_what_binds_tighter(self):
        for short, full in (("K_a p and q", "(K_a p) and q"),
                            ("not p and q", "(not p) and q"),
                            ("p or q and r", "p or (q and r)"),
                            ("p or q -> r", "(p or q) -> r"),
                            ("p -> q -> r", "p -> (q -> r)")):
            self.assertEqual(parse(short), parse(full))

    def test_truth(self):
        for text, expected in (("true", "wvut"), ("false", ""), ("p", "wvu"),
                               ("not p", "t"), ("p and K_a p", "wv"),
                               ("K_a p", "wvt"),      # no a-arrow: K_a holds
                               ("M_a p", "w"), ("M_a not p", "u"),
                               ("p -> M_a not p", "ut"), ("K_b M_a not p", "wvut")):
            self.assertEqual(worlds_where(parse(text), CHAIN), set(expected), text)

    def test_dual(self):
        self.assertEqual(worlds_where(parse("M_a p"), CHAIN),
                         worlds_where(parse("not K_a not p"), CHAIN))

    def test_unreadable_formulas(self):
        for text in ("", "p and", "(p", "p)", "p q", "p ? q", "K_a", "and p", "[a p"):
            with self.assertRaises(FormulaError, msg=text):
                parse(text)


class Checks(unittest.TestCase):
    def test_mistakes_in_the_drawing(self):
        def broken(model, **changes):
            return dict(copy.deepcopy(model), **changes)

        for model, event in (
                (broken(M, actual="x"), PUBLIC),
                (broken(M, worlds=[]), PUBLIC),
                (broken(M, worlds=M["worlds"] * 2), PUBLIC),
                (broken(M, arrows=arrows("a: w x")), PUBLIC),
                (broken(M, arrows=arrows("c: w v")), PUBLIC),
                (broken(M, agents=["a", "b", "c"]), PUBLIC),
                (broken(M, worlds=[{"id": "w", "true": ["and"]}]), PUBLIC),
                (M, broken(PUBLIC, events=[{"id": "e", "pre": "p and"}])),
                (M, broken(PUBLIC, events=[{"id": "e", "pre": "K_c p"}]))):
            with self.assertRaises(ModelError):
                product_update(model, event)


if __name__ == "__main__":
    unittest.main()
