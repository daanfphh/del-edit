"""Checks that a drawn model is complete, with messages meant for the user.

The two formats (plain dictionaries, the same as the JSON files):

    epistemic = {"agents": ["a", "b"],
                 "worlds": [{"id": "w", "true": ["p", "q"]}, ...],
                 "arrows": [{"agent": "a", "from": "w", "to": "v"}, ...],
                 "actual": "w"}

    event     = {"agents": ["a", "b"],
                 "events": [{"id": "e", "pre": "p"}, ...],
                 "arrows": [...],
                 "actual": "e"}

"actual" can be None or left out: the product update works without it.
An event can also have "reads", a reading action such as "(a:b)", see readings.py,
and "post", a postcondition such as "q := not q", see postconditions.py.
An epistemic model can also have a "network": then the letters aNb say which agent
has access to which agent, see network.py.

Arrows are taken exactly as given. Nothing is added: a missing loop means that
the agent does not consider that world possible there. The PDF allows this too
(p. 101 puts no condition on the arrows; p. 28 uses it).
"""

import re

from .formulas import EPISTEMIC, MODAL, FormulaError, is_letter, parse
from .network import check_letters, check_network
from .postconditions import PostconditionError, parse_postcondition
from .readings import ReadingError, parse_reading


class ModelError(ValueError):
    """The drawn model is incomplete or contradicts itself."""


def check_epistemic(model, name="epistemic model", language=EPISTEMIC):
    """Raise ModelError if `model` is not a proper epistemic model."""
    check_graph(model, name, "worlds", "world")
    for world in model["worlds"]:
        if not isinstance(world.get("true"), list):
            raise ModelError(f"World '{world['id']}' has no list of true letters.")
        for letter in world["true"]:
            if not isinstance(letter, str) or not is_letter(letter, language):
                raise ModelError(
                    f"'{letter}' at world '{world['id']}' cannot be used as a letter.")
    if "network" in model:
        check_network(model)


def check_event(model, language=EPISTEMIC):
    """Raise ModelError if `model` is not a proper event model."""
    check_graph(model, "event model", "events", "event")
    for event in model["events"]:
        if not isinstance(event.get("pre"), str):
            raise ModelError(f"Event '{event['id']}' has no precondition.")
        try:
            formula = parse(event["pre"], language)
        except FormulaError as error:
            raise ModelError(f"Precondition of event '{event['id']}': {error}") from error
        check_agents(formula, model, f"Precondition of event '{event['id']}'")
    for event_id, changes in event_changes(model, language).items():
        for letter, formula in changes.items():
            check_agents(formula, model, f"Postcondition of '{letter}' in event '{event_id}'")
    check_readings(event_readings(model), model)


def check_agents(formula, model, place):
    for agent in agents_in(formula):
        if agent not in model["agents"]:
            raise ModelError(f"{place}: there is no agent called '{agent}'.")


def check_reserved(epistemic, event=None):
    """The letters aNb are reserved for the network, see network.py."""
    def check(letters):
        check_letters(letters, epistemic["agents"], "network" in epistemic)

    for world in epistemic["worlds"]:
        check(world["true"])
    for f in event["events"] if event else []:
        check(letters_in(parse(f["pre"])))
        for letter, formula in parse_postcondition(f.get("post", "")).items():
            check([letter, *letters_in(formula)])


def event_changes(model, language=EPISTEMIC):
    """For each event id: the letters it changes, with their formulas."""
    changes = {}
    for event in model["events"]:
        text = event.get("post", "")
        if not isinstance(text, str):
            raise ModelError(f"The postcondition of event '{event['id']}' is not text.")
        try:
            changes[event["id"]] = parse_postcondition(text, language)
        except PostconditionError as error:
            raise ModelError(f"Event '{event['id']}': {error}") from error
    return changes


def event_readings(model):
    """For each event id: its reading map (for each agent, the agents it reads)."""
    readings = {}
    for event in model["events"]:
        text = event.get("reads", "")
        if not isinstance(text, str):
            raise ModelError(f"The reading action of event '{event['id']}' is not text.")
        try:
            readings[event["id"]] = parse_reading(text, model["agents"])
        except ReadingError as error:
            raise ModelError(f"Reading action of event '{event['id']}': {error}") from error
    return readings


def check_readings(readings, model):
    """Agents know what they read: an a-arrow only links events in which a reads
    the same agents ("Learning What Others Know", p. 16)."""
    for arrow in model["arrows"]:
        agent, start, end = arrow["agent"], arrow["from"], arrow["to"]
        if readings[start][agent] != readings[end][agent]:
            raise ModelError(
                f"Agent {agent} has an arrow from event '{start}' to '{end}', but does "
                f"not read the same agents in both. Agents know what they read, so "
                f"remove {agent} from that arrow or make {agent}'s readings the same.")


def check_graph(model, name, nodes_key, node_name):
    """The checks that both kinds of model share."""
    if not isinstance(model, dict):
        raise ModelError(f"The {name} is not a dictionary.")
    for key in ("agents", nodes_key, "arrows"):
        if not isinstance(model.get(key), list):
            raise ModelError(f"The {name} has no list called '{key}'.")

    if not model["agents"]:
        raise ModelError(f"The {name} has no agents.")
    for agent in model["agents"]:
        if not isinstance(agent, str) or not re.fullmatch(r"\w+", agent):
            raise ModelError(f"'{agent}' cannot be used as an agent name. "
                             "Use letters, digits and _ only.")
    if len(set(model["agents"])) < len(model["agents"]):
        raise ModelError(f"The {name} lists an agent twice.")

    ids = set()
    if not model[nodes_key]:
        raise ModelError(f"The {name} has no {nodes_key}.")
    for node in model[nodes_key]:
        node_id = node.get("id") if isinstance(node, dict) else None
        if not isinstance(node_id, str) or not node_id:
            raise ModelError(f"The {name} has a {node_name} without a name.")
        if node_id in ids:
            raise ModelError(f"Two {nodes_key} are called '{node_id}'.")
        ids.add(node_id)

    for arrow in model["arrows"]:
        if not isinstance(arrow, dict) or not all(
                isinstance(arrow.get(key), str) for key in ("agent", "from", "to")):
            raise ModelError(f"An arrow in the {name} needs 'agent', 'from' and 'to'.")
        if arrow["agent"] not in model["agents"]:
            raise ModelError(f"An arrow in the {name} belongs to unknown agent "
                             f"'{arrow['agent']}'.")
        for end in ("from", "to"):
            if arrow[end] not in ids:
                raise ModelError(f"An arrow in the {name} goes {end} "
                                 f"'{arrow[end]}', which does not exist.")

    if model.get("actual") is not None and model["actual"] not in list(ids):
        raise ModelError(f"The actual {node_name} '{model['actual']}' does not exist.")


def agents_in(formula):
    """All agents mentioned by K_a, M_a and the like in a parsed formula."""
    found = {formula[1]} if formula[0] in MODAL else set()
    for part in formula[1:]:
        if isinstance(part, tuple):
            found |= agents_in(part)
    return found


def letters_in(formula):
    """All letters in a parsed formula, in order."""
    if formula[0] == "letter":
        return [formula[1]]
    return [letter for part in formula[1:] if isinstance(part, tuple)
            for letter in letters_in(part)]
