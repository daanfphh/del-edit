"""Postconditions: events that change facts.

From Appendix G.2 of "Dynamic Epistemic Logic" (PDF pp. 172-175), where they are
called substitutions. What you can type at an event:

    q := not q               q gets the other truth value
    p := q, q := p           p and q swap their truth values
    p := true, r := K_a q    p becomes true, r becomes true where a knows q
    (empty)                  no fact changes

A semicolon may be used instead of a comma. The formulas after := are about the
situation before the event, and all changes happen at the same moment. Letters
that are not mentioned keep their truth value.
"""

import re

from .formulas import EPISTEMIC, FormulaError, is_letter, parse, worlds_where


class PostconditionError(ValueError):
    """The postcondition cannot be read."""


def parse_postcondition(text, language=EPISTEMIC):
    """Return the changes as a dictionary: letter -> formula (a tree)."""
    changes = {}
    if not text.strip():
        return changes
    for part in re.split("[,;]", text):
        letter, sign, formula = (piece.strip() for piece in part.partition(":="))
        if not sign or not letter or not formula:
            raise PostconditionError(
                f"I can't read '{part.strip()}' in the postcondition. "
                "Write a postcondition as q := not q, with a comma between two of them.")
        if not is_letter(letter, language):
            raise PostconditionError(f"'{letter}' in the postcondition cannot be used as a letter.")
        if letter in changes:
            raise PostconditionError(f"The postcondition changes '{letter}' twice.")
        try:
            changes[letter] = parse(formula, language)
        except FormulaError as error:
            raise PostconditionError(f"Postcondition of '{letter}': {error}") from error
    return changes


def letters_after(changes, model):
    """For each world of `model`: the letters that are true there after `changes`.

    A changed letter is true afterwards exactly where its formula is true now.
    """
    true_in = {letter: worlds_where(formula, model) for letter, formula in changes.items()}
    return {world["id"]: [letter for letter in world["true"] if letter not in changes]
            + [letter for letter in changes if world["id"] in true_in[letter]]
            for world in model["worlds"]}
