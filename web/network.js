// The network: which agent has access to which agent.
//
// Each world stores its own network, as the propositions that are true there:
// aNb says that a has access to b. In a drawing they are kept apart from the
// other letters, in node.access = ["aNb", ...]. The network window only shows
// and changes those lists. What a reading action needs and does is written as a
// precondition and a postcondition by engine/network.py; the second half of
// this file joins them with what the user typed.

import { TOOL } from "./tool.js";

const WORD = /[\p{L}\p{N}_]+/gu;

export const letter = (a, b) => `${a}N${b}`;

// Is this word a network proposition? It is reserved, also for a = b.
export function isAccess(word, agents) {
  return TOOL.network && agents.some(a => word.startsWith(`${a}N`) && agents.includes(word.slice(a.length + 1)));
}

// Cuts text into pieces: [{ text, access }], where access marks a word aNb.
export function accessParts(text, agents) {
  const parts = [];
  let end = 0;
  for (const { 0: word, index } of text.matchAll(WORD)) {
    if (!isAccess(word, agents)) continue;
    if (index > end) parts.push({ text: text.slice(end, index), access: false });
    parts.push({ text: word, access: true });
    end = index + word.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end), access: false });
  return parts;
}

// Puts the network propositions among the true letters of the worlds in
// node.access, and forgets those about agents that are gone.
export function sortLetters(nodes, agents) {
  for (const node of nodes) {
    const letters = node.text.split(/[\s,]+/).filter(Boolean);
    const proper = word => isAccess(word, agents) && !agents.some(a => word === letter(a, a));
    const all = [...new Set([...(node.access ?? []), ...letters.filter(proper)])];
    node.access = all.filter(proper);
    if (letters.some(proper)) node.text = letters.filter(word => !proper(word)).join(", ");
  }
}

// The arrows of the network in these worlds together. An arrow is "access" if
// it is there in all of them and "some" if not. If the worlds are new, and
// node.before is the network that they had, access that is new in one of them
// becomes "gained" or "gainedSome".
export function accessArrows(worlds, places) {
  const arrows = [];
  for (const a of places) {
    for (const b of places) {
      const name = letter(a.id, b.id), having = worlds.filter(world => world.access.includes(name));
      if (a === b || !having.length) continue;
      const isNew = having.some(world => world.before && !world.before.includes(name));
      const agent = having.length === worlds.length ? (isNew ? "gained" : "access") : (isNew ? "gainedSome" : "some");
      arrows.push({ agent, from: a.key, to: b.key });
    }
  }
  return arrows;
}

export const LOOKS = ["access", "some", "gained", "gainedSome"];

// The first place where an agent does not know its own access: it has an arrow
// between two worlds in which it has access to different agents.
export function unsureOfOwnAccess(model, agents) {
  const node = new Map(model.nodes.map(n => [n.key, n]));
  for (const { agent, from, to } of model.arrows) {
    for (const other of agents) {
      const name = letter(agent, other);
      const [here, there] = [from, to].map(key => node.get(key).access.includes(name));
      if (other !== agent && here !== there) return { agent, name, from: node.get(from).id, to: node.get(to).id };
    }
  }
  return null;
}

// --- Generated conditions --------------------------------------------------
// An event has the complete text and post, which the engine uses, and in
// node.own the part of them that the user typed. The rest was generated. If
// node.custom is true, the user changed the generated part, so it stays as it is.

export const always = text => /^\s*(true|⊤)?\s*$/.test(text);

function withoutBrackets(text) {
  for (let last; last !== text;) { last = text; text = text.replace(/\([^()]*\)/g, "x"); }
  return text;
}

const loose = text => /(^|[^\p{L}\p{N}_])(or|implies)(?![\p{L}\p{N}_])|->|=>|\||∨|→/u.test(withoutBrackets(text));

export function joinPre(own, generated) {
  if (!generated) return own;
  if (always(own)) return generated;
  return `${loose(own) ? `(${own.trim()})` : own.trim()} and ${generated}`;
}

const changes = text => text.split(/[,;]/).map(part => part.trim()).filter(Boolean);

export function joinPost(own, generated) {
  return generated ? [...changes(own), generated].join(", ") : own;
}

// The user's own part of a text that was edited, or null if the generated part
// is not there any more.
export function ownPre(text, generated) {
  text = text.trim();
  if (!generated) return text;
  if (text === generated) return "true";
  if (!text.endsWith(` and ${generated}`)) return null;
  const own = text.slice(0, -` and ${generated}`.length);
  return joinPre(own, generated) === text ? own : null;
}

export function ownPost(text, generated) {
  const parts = changes(text);
  for (const change of changes(generated)) {
    const i = parts.indexOf(change);
    if (i < 0) return null;
    parts.splice(i, 1);
  }
  return parts.join(", ");
}

// The precondition of a failed hack: the agents do not have all access they need.
export function failure(generated) {
  return generated.includes(" and ") ? `not (${generated})` : `not ${generated}`;
}
