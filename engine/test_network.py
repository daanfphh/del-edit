"""Tests. Run from the folder with start.py:  py -m unittest engine.test_network"""

import itertools
import json
import random
import unittest
from pathlib import Path

from engine import (NetworkError, UpdateUndefined, access_letters, conditions,
                    parse_reading, product_update, true_worlds)
from engine.test_readings import SQUARE, event_model, relation, s5


def with_network(model, links, rule="copy", mutual="destructive"):
    """with_network(model, "cb ba"): in every world c has access to b, and b to a."""
    letters = [f"{a}N{b}" for a, b in links.split()]
    return {**model, "network": {"rule": rule, "mutual": mutual},
            "worlds": [{**world, "true": world["true"] + letters} for world in model["worlds"]]}


def links(world):
    return {letter[0] + letter[2] for letter in world["true"] if letter[1:2] == "N"}


def link_sets(model):
    return [links(world) for world in model["worlds"]]


def prepared(event, network):
    """The event model with the conditions that the editor adds to a reading."""
    events = []
    for f in event["events"]:
        pre, post = conditions(parse_reading(f["reads"], event["agents"]), network["rule"], network["mutual"])
        events.append({**f, "pre": f"({f['pre']}) and {pre}" if pre else f["pre"], "post": post})
    return {**event, "events": events}


def update(model, event):
    return product_update(model, prepared(event, model["network"]))


def same(relation1, event="e"):
    return {(f"({w},{event})", f"({v},{event})") for w, v in relation1}


def hack(text, agents="abc"):
    return event_model(agents, {"e": text}, {}, "e")


def expected_links(reads, before, rule, mutual, agents):
    """The rules in words, as sets: what a hacker takes is the access that the
    other had before, and somebody who is robbed keeps nothing."""
    access = {a: {b for b in agents if a + b in before} for a in agents}
    sources = {a: reads[a] - {a} for a in agents}
    robbed = set().union(*sources.values()) if rule == "steal" else set()
    after = set()
    for a in agents:
        has = set() if a in robbed else set(access[a])
        for source in sources[a]:
            has |= access[source] | ({source} if mutual == "canceling" else set())
        after |= {a + b for b in has if a != b}
    return after


class Conditions(unittest.TestCase):
    def write(self, text, *rule, agents="abc"):
        return conditions(parse_reading(text, agents), *rule)

    def test_text(self):
        self.assertEqual(self.write(""), ("", ""))
        self.assertEqual(self.write("(a:a)", "steal"), ("", ""))
        self.assertEqual(self.write("(c:b)"), ("cNb", "cNa := cNa or bNa"))
        self.assertEqual(self.write("(c:b)", "steal"),
                         ("cNb", "bNa := false, bNc := false, cNa := cNa or bNa"))
        self.assertEqual(self.write("(a:b, b:a)", "steal"),
                         ("aNb and bNa", "aNb := false, aNc := bNc, bNa := false, bNc := aNc"))
        self.assertEqual(self.write("(a:b, b:a)", "steal", "canceling"),
                         ("aNb and bNa", "aNc := bNc, bNc := aNc"))
        self.assertEqual(self.write("({a,b}:c)", agents="abcd"),
                         ("aNc and bNc", "aNb := aNb or cNb, aNd := aNd or cNd, "
                                         "bNa := bNa or cNa, bNd := bNd or cNd"))

    def test_mistakes(self):
        for rule in (("borrow",), ("copy", "both")):
            with self.assertRaises(NetworkError):
                self.write("(a:b)", *rule)

    def test_names_of_agents(self):
        self.assertEqual(access_letters(["a1", "b"]), {"a1Nb": ("a1", "b"), "bNa1": ("b", "a1")})
        for agents in (["a", "c", "aNb", "bNc"], ["K_a", "b"]):    # aNbNc has two meanings
            with self.assertRaisesRegex(NetworkError, "another name"):
                access_letters(agents)


class Network(unittest.TestCase):
    def test_one_hack(self):
        result = update(with_network(SQUARE, "cb ba"), hack("(c:b)"))
        self.assertEqual(link_sets(result), [{"cb", "ba", "ca"}] * 4)
        self.assertEqual(relation(result, "c"), {(f"(w_{i},e)",) * 2 for i in range(1, 5)})
        self.assertEqual(relation(result, "a"), same(relation(SQUARE, "a")))

    def test_no_access(self):
        with self.assertRaisesRegex(UpdateUndefined, "A hack needs access"):
            update(with_network(SQUARE, "cb ba"), hack("(c:a)"))

    def test_hacking_along_a_path(self):
        # a knows whether p; b and c know nothing. c only reaches a through b.
        model = {"agents": list("abc"), "actual": "w",
                 "worlds": [{"id": "w", "true": ["p"]}, {"id": "v", "true": []}],
                 "arrows": s5("abc", "wv", {"b": ["w v"], "c": ["w v"]})}
        first = update(with_network(model, "cb ba"), hack("(c:b)"))
        self.assertEqual(len(relation(first, "c")), 4)
        second = update(first, hack("(c:a)"))
        self.assertEqual(len(relation(second, "c")), 2)

    def test_steal_access(self):
        for before, reading, after in (
                ("cb ba", "(c:b)", "cb ca"),             # b loses its access to a
                ("cb ba", "(b:b)", "cb ba"),             # reading yourself steals nothing
                ("cb bc ba", "(c:b)", "cb ca"),          # b also loses its access to c
                ("cb ab bd", "({a,c}:b)", "cb ab ad cd"),   # two thieves both get it
                ("ca ab bd", "(c:a, a:b)", "ca cb ad"),  # c takes a's old access
                ("ab ba ac bd", "(a:b, b:a)", "ad bc")):   # they swap
            model = {**SQUARE, "agents": list("abcd")}
            result = update(with_network(model, before, "steal"), hack(reading, "abcd"))
            self.assertEqual(link_sets(result), [set(after.split())] * 4, (before, reading))

    def test_canceling_mutual_hack(self):
        for before, reading, after in (
                ("ab ba", "(a:b, b:a)", "ab ba"),              # it cancels out
                ("ab ba ac bd", "(a:b, b:a)", "ab ba ad bc"),  # the rest is swapped
                ("ab ba ac", "(a:b)", "ab ac"),                # not mutual
                ("ca ab bd", "(c:a, a:b)", "ca cb ab ad"),     # a chain: a keeps b
                ("ab bc ca", "(a:b, b:c, c:a)", "ab bc ca ac ba cb")):  # a circle
            model = {**SQUARE, "agents": list("abcd")}
            result = update(with_network(model, before, "steal", "canceling"), hack(reading, "abcd"))
            self.assertEqual(link_sets(result), [set(after.split())] * 4, (before, reading))

    def test_random_networks_that_differ_per_world(self):
        dice = random.Random(2)
        agents, worlds = "abcd", "stuvw"
        pairs = ["".join(pair) for pair in itertools.permutations(agents, 2)]
        happened = 0
        for _ in range(300):
            net = {w: set(dice.sample(pairs, dice.randrange(5, 13))) for w in worlds}
            rule, mutual = dice.choice(["copy", "steal"]), dice.choice(["destructive", "canceling"])
            model = {"agents": list(agents), "actual": None, "network": {"rule": rule, "mutual": mutual},
                     "worlds": [{"id": w, "true": [f"{a}N{b}" for a, b in net[w]]} for w in worlds],
                     "arrows": s5(agents, worlds, {a: [" ".join(dice.sample(worlds, 2))
                                                       for _ in range(3)] for a in agents})}
            text = ", ".join(f"{a}:{b}" for a, b in dice.sample(pairs, dice.randrange(1, 4)))
            reads = parse_reading(text, agents)
            possible = [w for w in worlds
                        if all(a + b in net[w] for a in agents for b in reads[a] - {a})]
            if not possible:
                continue
            result = update(model, {**hack(text, agents), "actual": None})
            self.assertEqual({w["world"]: links(w) for w in result["worlds"]},
                             {w: expected_links(reads, net[w], rule, mutual, agents) for w in possible})
            for a in agents:
                self.assertEqual(relation(result, a), same(
                    {(v, w) for v in possible for w in possible
                     if all((v, w) in relation(model, b) for b in reads[a])}))
            happened += 1
        self.assertGreater(happened, 100)

    def test_events_may_change_the_network_differently(self):
        # c hacks b in secret. Afterwards a does not know whether cNa.
        secret = event_model("abc", {"e": "(c:b)", "f": ""}, {"a": ["e f"], "b": ["e f"]}, "e")
        result = update(with_network(SQUARE, "cb ba"), secret)
        here = "(w_1,e)"
        for sentence, expected in (("cNa", True), ("K_c cNa", True), ("K_a cNa", False),
                                   ("M_a cNa and M_a not cNa", True), ("K_b cNb", True)):
            self.assertEqual(here in true_worlds(sentence, result), expected, sentence)

    def test_reserved_letters(self):
        plain, network = SQUARE, with_network(SQUARE, "cb")
        for model, event in ((plain, {"pre": "cNb"}), (plain, {"post": "aNb := true"}),
                             (network, {"pre": "K_a bNb"}), (network, {"post": "p := aNa"})):
            made = hack("")
            made["events"][0].update(event)
            with self.assertRaises(NetworkError):
                product_update(model, made)
        for model, sentence in ((plain, "aNb"), (network, "aNa")):
            with self.assertRaises(NetworkError):
                true_worlds(sentence, model)
        self.assertEqual(true_worlds("rainN or p", plain), ["w_1"])      # an ordinary letter

    def test_mistakes(self):
        for network in (None, {"rule": "borrow"}, {"mutual": "both"}, {"arrows": []}):
            with self.assertRaises(NetworkError):
                product_update({**SQUARE, "network": network}, hack(""))

    def test_example_file(self):
        path = Path(__file__).resolve().parent.parent / "examples" / "uncertain-network.json"
        file = json.loads(path.read_text(encoding="utf-8"))
        result = product_update(file["epistemic"], file["event"])
        self.assertEqual(result["actual"], "(w_1,e)")
        for sentence, expected in (("K_c p", True), ("K_c cNa", True), ("K_b cNa or K_b not cNa", False),
                                   ("K_b (K_c p or K_c not p)", False)):
            self.assertEqual("(w_1,e)" in true_worlds(sentence, result), expected, sentence)


if __name__ == "__main__":
    unittest.main()
