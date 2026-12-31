"""Reading actions: agents that learn everything other agents know.

From Baltag & Smets, "Learning What Others Know" (learning-what-others-know.pdf),
sections 4 and 6. What you can type at an event:

    (a:b)                a reads b
    ({a,b}:{c,d})        a reads c and d, and so does b
    (a:b, c:{a,d})       a reads b, while c reads a and d
    (empty)              nobody reads anybody

Every agent always reads itself too, so (a:b) and (a:{a,b}) mean the same. The
outer brackets may be left out, and a "!" in front is allowed, as in !(a:b).
"""

import re


class ReadingError(ValueError):
    """The reading action cannot be read, or mentions an unknown agent."""


def parse_reading(text, agents):
    """Return the reading map: for each agent, the set of agents it reads."""
    tokens = re.findall(r"\w+|[^\w\s]", text)
    position = 0
    reads = {agent: {agent} for agent in agents}

    def next_token():
        return tokens[position] if position < len(tokens) else None

    def take(wanted):
        nonlocal position
        if next_token() != wanted:
            found = f"found '{next_token()}'" if next_token() else "it stops there"
            raise ReadingError(f"I expected '{wanted}' in '{text}', but {found}. "
                               "Write a reading as (a:b) or ({a,b}:{c,d}).")
        position += 1

    def read_agent():
        nonlocal position
        name = next_token()
        if name is None or not re.fullmatch(r"\w+", name):
            raise ReadingError(f"An agent is missing in '{text}'. "
                               "Write a reading as (a:b) or ({a,b}:{c,d}).")
        if name not in reads:
            raise ReadingError(f"There is no agent called '{name}'.")
        position += 1
        return name

    def read_group():                   # a  or  {a,b}
        if next_token() != "{":
            return {read_agent()}
        take("{")
        group = {read_agent()}
        while next_token() == ",":
            take(",")
            group.add(read_agent())
        take("}")
        return group

    def read_part():                    # a:b, or anything between round brackets
        if next_token() == "!":
            take("!")
        if next_token() == "(":
            take("(")
            read_list()
            take(")")
            return
        readers = read_group()
        take(":")
        sources = read_group()
        for reader in readers:
            reads[reader] |= sources

    def read_list():
        read_part()
        while next_token() == ",":
            take(",")
            read_part()

    if tokens:
        read_list()
        if next_token() is not None:
            raise ReadingError(f"Unexpected '{next_token()}' in '{text}'.")
    return reads
