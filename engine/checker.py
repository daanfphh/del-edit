"""The model checker: in which worlds of a drawn model is a sentence true?"""

from .formulas import parse, worlds_where
from .models import check_epistemic, check_reserved, letters_in
from .network import check_letters


def true_worlds(text, model):
    """Return the ids of the worlds of an epistemic model where the sentence
    `text` is true, in the order of the model. formulas.py lists what you can type."""
    check_epistemic(model)
    check_reserved(model)
    formula = parse(text)
    check_letters(letters_in(formula), model["agents"], "network" in model)
    found = worlds_where(formula, model)
    return [world["id"] for world in model["worlds"] if world["id"] in found]
