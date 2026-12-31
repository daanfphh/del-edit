"""Start the plausibility editor:  py start_plausibility.py

The same page and the same small server as start.py, with other settings: the
models are plausibility models, and the button computes the action-priority
update (engine/plausibility.py). Stop it with Ctrl+C. Both editors can run at
the same time.
"""

from engine import parse
from engine.formulas import PLAUSIBILITY
from engine.plausibility import action_priority_update
from start import main


def update(data):
    return {"model": action_priority_update(data["plausibility"], data["event"])}


def check(data):
    parse(data["formula"], PLAUSIBILITY)    # raises FormulaError if it cannot be read
    return {}


TOOL = {
    "name": "plausibility-gui",
    "title": "The plausibility editor",
    "settings": "tool-plausibility.js",
    "ports": range(8775, 8785),
    "questions": {"/update": update, "/check": check},
}

if __name__ == "__main__":
    main(TOOL)
