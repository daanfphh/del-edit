"""Run with:  py -m unittest engine.test_checker"""

import unittest

from engine import FormulaError, ModelError, product_update, true_worlds


def arrows(agents, *pairs):
    return [{"agent": a, "from": w, "to": v} for a in agents for w, v in pairs]


# a cannot tell w (p, q) and v (q) apart, b can. No arrows leave u.
MODEL = {
    "agents": ["a", "b"],
    "worlds": [{"id": "w", "true": ["p", "q"]}, {"id": "v", "true": ["q"]},
               {"id": "u", "true": []}],
    "arrows": arrows("ab", ("w", "w"), ("v", "v")) + arrows("a", ("w", "v"), ("v", "w")),
    "actual": "w",
}


class CheckerTest(unittest.TestCase):
    def test_sentences(self):
        for text, expected in {
            "p": ["w"],
            "not p": ["v", "u"],
            "true": ["w", "v", "u"],
            "r": [],                                  # a letter that is true nowhere
            "K_a q": ["w", "v", "u"],                 # u: no arrows, so K_a holds
            "K_a p": ["u"],
            "K_b p": ["w", "u"],
            "M_a p": ["w", "v"],
            "<a>p and not p": ["v"],
            "K_a (K_b p or K_b not p)": ["w", "v", "u"],
            "p -> K_a p": ["v", "u"],
        }.items():
            with self.subTest(text):
                self.assertEqual(true_worlds(text, MODEL), expected)

    def test_after_an_update(self):
        # The private announcement of p to a (PDF p. 28).
        model = {**MODEL, "worlds": MODEL["worlds"][:2],
                 "arrows": arrows("ab", ("w", "w"), ("w", "v"), ("v", "w"), ("v", "v"))}
        event = {"agents": ["a", "b"],
                 "events": [{"id": "e", "pre": "p"}, {"id": "f", "pre": "true"}],
                 "arrows": arrows("a", ("e", "e")) + arrows("b", ("e", "f"))
                           + arrows("ab", ("f", "f")), "actual": "e"}
        new = product_update(model, event)
        self.assertEqual(true_worlds("K_a p", new), ["(w,e)"])
        self.assertEqual(true_worlds("K_b not K_a p", new), ["(w,e)", "(w,f)", "(v,f)"])

    def test_mistakes(self):
        for text in ("", "p and", "K_c p", "(p"):
            with self.subTest(text), self.assertRaises(FormulaError):
                true_worlds(text, MODEL)
        with self.assertRaises(ModelError):
            true_worlds("p", {**MODEL, "worlds": []})


if __name__ == "__main__":
    unittest.main()
