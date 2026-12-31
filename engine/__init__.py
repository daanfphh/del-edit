"""Product update for dynamic epistemic logic.

    from engine import product_update
    new_model = product_update(epistemic, event)

Page numbers in the comments are those of the PDF version of "Dynamic Epistemic
Logic" by Baltag and Renne, unless another paper is named. See README.md.
"""

from .checker import true_worlds
from .formulas import FormulaError, parse, worlds_where
from .models import ModelError, check_epistemic, check_event, event_changes, event_readings, letters_in
from .network import NetworkError, access_letters, check_letters, conditions
from .postconditions import PostconditionError, parse_postcondition
from .readings import ReadingError, parse_reading
from .update import UpdateUndefined, product_update
