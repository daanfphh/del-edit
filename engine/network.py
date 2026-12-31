"""The network: which agent has access to which agent, and so who can hack whom.

The network is stored in the worlds, as propositions. At a world where aNb is
true, a has access to b. So worlds can have different networks, and agents can
be uncertain about the network. An epistemic model that uses this has the key
"network", with the rule for readings:

    "network": {"rule": "copy", "mutual": "destructive"}

Every agent always has access to itself, so aNa is not used.

The product update (update.py) knows nothing about networks. What a reading needs
and what it does to the network are an ordinary precondition and postcondition,
which conditions() writes. If a reads b:

    precondition          aNb                   the hack needs access
    postcondition, for every other agent c:
        "copy"            aNc := aNc or bNc     a also gets the access that b has
        "steal"           the same, and b loses its access: bNa := false and so on

With "steal", "mutual" says what happens if a hacker is hacked in the same event,
as when a and b read each other:

    "destructive"   a and b lose access to each other; the default
    "canceling"     a also steals the access that b has to itself, so a keeps
                    access to b, and b to a
"""

from .formulas import is_letter

RULES = ("copy", "steal")
MUTUAL = ("destructive", "canceling")


class NetworkError(ValueError):
    """The network is not a proper one, or a network proposition is misused."""


def access_letters(agents):
    """All network propositions: a dictionary from "aNb" to ("a", "b")."""
    letters = {}
    for a in agents:
        for b in agents:
            if a == b:
                continue
            letter = f"{a}N{b}"
            if letter in letters or not is_letter(letter):
                raise NetworkError(f"With these names of agents, {letter} cannot be used as a "
                                   "network proposition. Give an agent another name.")
            letters[letter] = (a, b)
    return letters


def check_network(model):
    """Raise NetworkError if the "network" of `model` is not a proper one."""
    network = model["network"]
    if not isinstance(network, dict):
        raise NetworkError("The network is not a dictionary.")
    if "arrows" in network:
        raise NetworkError("This network is from an older version, with arrows instead of "
                           "propositions in the worlds. Open the file in the editor and save it again.")
    check_rule(network.get("rule", "copy"), network.get("mutual", "destructive"))
    access_letters(model["agents"])


def check_rule(rule, mutual):
    if rule not in RULES:
        raise NetworkError(f"There is no network reading rule called '{rule}'.")
    if mutual not in MUTUAL:
        raise NetworkError(f"There is no kind of mutual hack called '{mutual}'.")


def check_letters(letters, agents, has_network):
    """Network propositions are reserved: they only make sense with a network."""
    for letter in letters:
        for agent in agents:
            if letter == f"{agent}N{agent}":
                raise NetworkError(f"{letter} is not used: every agent always has access to itself.")
            if not has_network and letter.startswith(f"{agent}N") and letter[len(agent) + 1:] in agents:
                raise NetworkError(f"{letter} is a network proposition. Switch Network on to use it, "
                                   "or choose another name for this letter.")


def conditions(reads, rule="copy", mutual="destructive"):
    """What the readings of one event need and what they do to the network.

    `reads` is a reading map from parse_reading(). Returns the precondition and
    the postcondition as text, both empty if nobody reads another agent. All
    readings happen at once, so what a hacker takes is what the other had before.
    """
    check_rule(rule, mutual)
    access_letters(reads)
    # The agents in a fixed order, so that the text is always the same.
    sources = {a: [b for b in reads if b in reads[a] and b != a] for a in reads}
    robbed = {b for a in reads for b in sources[a]} if rule == "steal" else set()

    needed = [f"{a}N{b}" for a in reads for b in sources[a]]
    changes = []
    for a in reads:
        if not sources[a] and a not in robbed:
            continue
        for c in reads:
            if c == a:
                continue
            # The precondition says that a has access to its sources now.
            if c in sources[a] and (a not in robbed or mutual == "canceling"):
                continue                       # a keeps this access
            kept = [] if a in robbed else [f"{a}N{c}"]
            taken = [f"{b}N{c}" for b in sources[a] if b != c]
            if kept and not taken:
                continue                       # nothing changes
            changes.append(f"{a}N{c} := {' or '.join(kept + taken) or 'false'}")
    return " and ".join(needed), ", ".join(changes)
