"""Preconditions: reading them, and finding the worlds where they are true.

What you can type (every row lists spellings that mean the same):

    letters        p   q   rain   p1
    true, false    true  ⊤        false  ⊥
    not            not p          ~p      !p      ¬p
    and            p and q        p & q   p ∧ q
    or             p or q         p | q   p ∨ q
    implies        p implies q    p -> q  p → q
    a knows p      K_a p          [a]p
    dual of K_a    M_a p          <a>p        (p is possible for a: ¬K_a ¬p)

"not", K_a and M_a bind tightest, then "and", then "or", then "implies".
So K_a p and q means (K_a p) and q. Write K_a (p and q) for the other reading.
p -> q -> r means p -> (q -> r).

The plausibility tool adds more operators, see plausibility.py. Its spellings
are only read by parse(text, PLAUSIBILITY):

    a defeasibly knows p             D_a p     []_a p    □_a p
    dual of D_a                      <>_a p    ◇_a p     (¬D_a ¬p)
    a believes p                     B_a p
    a believes p, conditional on q   B_a^q p   B_a^(q and r) p   B_a^{q and r} p
    p, and no world that a finds
    strictly more plausible has p    *_a p
"""

import re


class FormulaError(ValueError):
    """The formula cannot be read, or mentions an agent that does not exist."""


# --- Step 1: cut the text into tokens ---------------------------------------
#
# A token is a pair (kind, name). The name only matters for letters, K and M.

SYMBOLS = {
    "~": "not", "!": "not", "¬": "not",
    "&&": "and", "&": "and", "∧": "and",
    "||": "or", "|": "or", "∨": "or",
    "->": "implies", "=>": "implies", "→": "implies",
    "⊤": "true", "⊥": "false",
    "(": "(", ")": ")",
}
WORDS = {"not", "and", "or", "implies", "true", "false"}

TOKEN = r"""
    \[ \s* (?P<box>\w+) \s* \]          # [a]
  | <  \s* (?P<diamond>\w+) \s* >       # <a>
  | (?P<word>\w+)                       # p, and, K_a, ...
  | (?P<symbol>->|=>|&&|\|\||[~!¬&∧|∨→⊤⊥()])
"""
MORE_TOKENS = r"""
  | (?: \[\] | [□◻] ) \s* _ (?P<safe>\w+)       # []_a
  | (?: <> | ◇ ) \s* _ (?P<safe_dual>\w+)       # <>_a
  | [*∗] \s* _ (?P<best>\w+)                    # *_a
  | (?P<condition>[\^{}])                       # B_a^{...}
"""

# What each tool can read: words that start with K_ and so on, and the tokens.
EPISTEMIC = {"operators": ("K", "M"), "token": re.compile(TOKEN, re.VERBOSE)}
PLAUSIBILITY = {"operators": ("K", "M", "D", "B"),
                "token": re.compile(TOKEN + MORE_TOKENS, re.VERBOSE)}


def tokenize(text, language=EPISTEMIC):
    tokens = []
    position = 0
    while position < len(text):
        if text[position].isspace():
            position += 1
            continue
        match = language["token"].match(text, position)
        if match is None:
            raise FormulaError(
                f"I don't understand '{text[position]}' at position "
                f"{position + 1} in '{text}'.")
        tokens.append(token_from(match, language))
        position = match.end()
    return tokens


def token_from(match, language):
    if language is PLAUSIBILITY:
        for group, kind in (("safe", "D"), ("safe_dual", "dual D"), ("best", "*")):
            if match[group]:
                return (kind, match[group])
        if match["condition"]:
            return (match["condition"], match["condition"])
    if match["box"]:
        return ("K", match["box"])
    if match["diamond"]:
        return ("M", match["diamond"])
    if match["symbol"]:
        return (SYMBOLS[match["symbol"]], match["symbol"])
    word = match["word"]
    if word in WORDS:
        return (word, word)
    if starts_with_operator(word, language) and len(word) > 2:
        return (word[0], word[2:])
    return ("letter", word)


def starts_with_operator(word, language):
    return word[:1] in language["operators"] and word[1:2] == "_"


def is_letter(text, language=EPISTEMIC):
    """Can this text be used as a propositional letter?"""
    return (re.fullmatch(r"\w+", text) is not None
            and text not in WORDS
            and not starts_with_operator(text, language))


# --- Step 2: turn the tokens into a tree ------------------------------------
#
# A formula becomes nested tuples. For example  p and K_a q  becomes
#     ("and", ("letter", "p"), ("K", "a", ("letter", "q")))

# For the plausibility tool also ("D", "a", inside), ("dual D", ...), ("*", ...)
# and ("B", "a", inside, condition), where plain B_a has the condition "true".

MODAL = ("K", "M", "D", "dual D", "*", "B")      # these have an agent


def parse(text, language=EPISTEMIC):
    """Turn a formula written as text into a tree of nested tuples."""
    tokens = tokenize(text, language)
    if not tokens:
        raise FormulaError("The formula is empty. Use 'true' for no condition.")

    position = 0

    def next_kind():
        return tokens[position][0] if position < len(tokens) else None

    def take():
        nonlocal position
        token = tokens[position]
        position += 1
        return token

    # One function per level, from the loosest connective to the tightest.

    def read_implies():
        left = read_or()
        if next_kind() == "implies":
            take()
            return ("implies", left, read_implies())
        return left

    def read_or():
        left = read_and()
        while next_kind() == "or":
            take()
            left = ("or", left, read_and())
        return left

    def read_and():
        left = read_tight()
        while next_kind() == "and":
            take()
            left = ("and", left, read_tight())
        return left

    def read_tight():
        if next_kind() is None:
            raise FormulaError(f"'{text}' stops too early.")
        kind, name = take()
        if kind == "not":
            return ("not", read_tight())
        if kind == "B":
            condition = ("true",)
            if next_kind() == "^":
                take()
                condition = read_condition()
            return (kind, name, read_tight(), condition)
        if kind in MODAL:
            return (kind, name, read_tight())
        if kind == "letter":
            return ("letter", name)
        if kind in ("true", "false"):
            return (kind,)
        if kind == "(":
            return read_until(")")
        raise FormulaError(f"Unexpected '{name}' in '{text}'.")

    def read_until(closing):
        inside = read_implies()
        if next_kind() != closing:
            raise FormulaError(f"A closing '{closing}' is missing in '{text}'.")
        take()
        return inside

    def read_condition():       # what comes after the ^ of B_a^q
        if next_kind() == "{":
            take()
            return read_until("}")
        if next_kind() == "not":
            take()
            return ("not", read_condition())
        if next_kind() in ("letter", "true", "false", "("):
            return read_tight()
        raise FormulaError("Put brackets around the condition after '^', "
                           f"as in B_a^(K_b q) p, in '{text}'.")

    tree = read_implies()
    if position < len(tokens):
        raise FormulaError(f"Unexpected '{tokens[position][1]}' in '{text}'.")
    return tree


# --- Step 3: find the worlds where a formula is true (pp. 104-105) ----------

def worlds_where(formula, model, modal=None):
    """Return the set of ids of the worlds of `model` where `formula` is true.

    `formula` is a tree from parse(); `model` is an epistemic model. `modal` is
    the function that handles K_a and the like; plausibility.py has its own.
    """
    modal = modal or follow_arrows
    all_worlds = {world["id"] for world in model["worlds"]}
    kind = formula[0]

    def true_at(part):
        return worlds_where(part, model, modal)

    if kind == "true":
        return all_worlds
    if kind == "false":
        return set()
    if kind == "letter":
        return {world["id"] for world in model["worlds"]
                if formula[1] in world["true"]}
    if kind == "not":
        return all_worlds - true_at(formula[1])
    if kind == "and":
        return true_at(formula[1]) & true_at(formula[2])
    if kind == "or":
        return true_at(formula[1]) | true_at(formula[2])
    if kind == "implies":
        return (all_worlds - true_at(formula[1])) | true_at(formula[2])

    # What is left has an agent: K_a, M_a, ...
    agent = formula[1]
    if agent not in model["agents"]:
        raise FormulaError(f"There is no agent called '{agent}'.")
    return modal(kind, agent, [true_at(part) for part in formula[2:]], model)


def follow_arrows(kind, agent, parts, model):
    """K: all arrows of the agent lead to a world where the inside is true.
    M: at least one arrow does."""
    inside_true = parts[0]
    arrows = [arrow for arrow in model["arrows"] if arrow["agent"] == agent]
    if kind == "K":
        # K_a fails exactly where some a-arrow leaves to a world without it.
        return ({world["id"] for world in model["worlds"]}
                - {arrow["from"] for arrow in arrows
                   if arrow["to"] not in inside_true})
    return {arrow["from"] for arrow in arrows if arrow["to"] in inside_true}
