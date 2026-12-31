"""The private announcement of p to agent a (pp. 25 and 28).

Run it from the folder with start.py:  py -m engine.example
"""

from .update import product_update


def arrows(*texts):
    """Shorthand: arrows("ab: w v") gives an a-arrow and a b-arrow w -> v."""
    result = []
    for text in texts:
        agents, ends = text.split(":")
        start, end = ends.split()
        result += [{"agent": agent, "from": start, "to": end} for agent in agents]
    return result


# p. 28: neither a nor b knows whether p.
M = {
    "agents": ["a", "b"],
    "worlds": [{"id": "w", "true": ["p", "q"]}, {"id": "v", "true": ["q"]}],
    "arrows": arrows("ab: w w", "ab: w v", "ab: v w", "ab: v v"),
    "actual": "w",
}

# p. 25, Figure 3: a is told p; b thinks nothing happened.
PRIVATE = {
    "agents": ["a", "b"],
    "events": [{"id": "e", "pre": "p"}, {"id": "f", "pre": "true"}],
    "arrows": arrows("a: e e", "b: e f", "ab: f f"),
    "actual": "e",
}


if __name__ == "__main__":
    result = product_update(M, PRIVATE)
    for world in result["worlds"]:
        mark = "  <- actual" if world["id"] == result["actual"] else ""
        print(f"world {world['id']}: {', '.join(world['true'])}{mark}")
    for arrow in result["arrows"]:
        print(f"{arrow['agent']}: {arrow['from']} -> {arrow['to']}")
