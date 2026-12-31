// Draws one model in one drawing area and turns mouse movements into changes.
//
// A model here is
//   { nodes:  [{ key, id, text, x, y }],      text = true letters or precondition
//                                             (events can also have reads, a reading action,
//                                             and post, a postcondition)
//     arrows: [{ agent, from, to }],          from and to are node keys
//     actual: key or null }
// In a network the nodes are agents ({ agent: true }) and the arrows say who has
// access to whom: their agent is "access", or another look in LOOKS of network.js.
// In the result, a node can also be a bundle of worlds (see bundles.js).
// Names (id) can be edited, so arrows point to the hidden, fixed key instead.

import { align } from "./align.js";
import { center, closedRadius, miniature, resize } from "./bundles.js";
import { accessParts } from "./network.js";
import { TOOL } from "./tool.js";

const SVG = "http://www.w3.org/2000/svg";
const MORE_SIGNS = TOOL.signs !== "KM";    // the plausibility tool has more operators
const ARROW = TOOL.dashed ? "arrow dashed" : "arrow";
const SMALLEST = 27;                 // radius of a circle, half height of a box
const LINE = 23;                     // height of a line in a box with more lines
const SPLIT = 8;                     // extra room for the thin line above a postcondition
const SMALLEST_AGENT = 19;           // radius of an agent in a network

function el(name, attributes = {}, text) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}

// --- Text ------------------------------------------------------------------

const ruler = document.createElement("canvas").getContext("2d");
function textWidth(text, size = 18) {
  ruler.font = `italic ${size}px Cambria, "STIX Two Text", "Times New Roman", serif`;
  return ruler.measureText(text).width;
}

// "K_a p and not q" is shown as "K_a p ∧ ¬q", with symbols as in the PDF.
export function pretty(formula) {
  const signs = { not: "¬", and: "∧", or: "∨", implies: "→", true: "⊤", false: "⊥" };
  if (MORE_SIGNS) {
    // D_a, "a defeasibly knows", is written with a box in the PDF.
    formula = formula.replace(/(?<![\p{L}\p{N}_])D_(?=[\p{L}\p{N}_])/gu, "□_")
      .replace(/\[\]|◻/g, "□").replace(/<>/g, "◇").replace(/\*/g, "∗");
  }
  return formula
    .replace(/->|=>/g, "→").replace(/&&?/g, "∧").replace(/\|\|?/g, "∨").replace(/[~!]/g, "¬")
    .replace(/[\p{L}\p{N}_]+/gu, word => Object.hasOwn(signs, word) ? signs[word] : word)
    .replace(/¬\s+/g, "¬").trim();
}

// Cuts a name into pieces: a word like w_1 is w with 1 as a lower index. So
// "(w_1,e)" gives [{ text: "(" }, { text: "w", index: "1" }, { text: ",e)" }].
// Only numbers become an index.
export function nameParts(name) {
  const parts = [];
  let end = 0;
  for (const match of name.matchAll(/(?<![\p{L}\p{N}_])([\p{L}\p{N}]+)_([0-9]+)(?![\p{L}\p{N}_])/gu)) {
    if (match.index > end) parts.push({ text: name.slice(end, match.index) });
    parts.push({ text: match[1], index: match[2] });
    end = match.index + match[0].length;
  }
  if (end < name.length) parts.push({ text: name.slice(end) });
  return parts;
}

function nameWidth(name) {
  return nameParts(name).reduce((sum, { text, index = "" }) =>
    sum + textWidth(text, 16) + textWidth(index, 11.5), 0);
}

// The white edge is a separate copy underneath. Otherwise the edge of each piece
// would cover part of the piece before it.
function nameText(name, { x, y }) {
  const group = el("g", { class: "under" });
  group.append(nameLine(name, { class: "edge", x, y }), nameLine(name, { x, y }));
  return group;
}

function nameLine(name, attributes) {
  const element = el("text", attributes);
  let low = false;                   // was the last piece an index?
  for (const { text, index } of nameParts(name)) {
    element.append(el("tspan", { dy: low ? -4 : 0 }, text));
    low = Boolean(index);
    if (index) element.append(el("tspan", { dy: 4, "font-size": 11.5 }, index));
  }
  return element;
}

// A reading action without needless spaces: "(a:b, c:{a,d})".
export function prettyReading(text = "") {
  return text.replace(/\s+/g, "").replace(/,(?![^{]*\})/g, ", ");
}

// The changes in a postcondition: "q := not q, p := q" gives ["q := ¬q", "p := q"].
// `show` turns a formula into text.
export function changesIn(text = "", show = pretty, sign = " := ") {
  return text.split(/[,;]/).filter(part => part.trim()).map(part => {
    const [letter, ...formula] = part.split(":=");
    return formula.length ? show(letter) + sign + show(formula.join(":=")) : show(letter);
  });
}

// Is there nothing to say about when this event can happen?
export function alwaysPossible(formula) { return /^(true|⊤)$/.test(formula.trim()); }

// Cuts a formula into plain pieces and operators such as K_a and B_a^(p ∧ q):
// [{ plain }, { sign, agent, condition }, ...]. The formula comes from pretty().
export function operatorParts(text) {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])([${TOOL.signs}])\\s*_([\\p{L}\\p{N}_]+)`, "gu");
  const parts = [];
  let end = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index < end) continue;               // inside a condition
    if (match.index > end) parts.push({ plain: text.slice(end, match.index) });
    end = match.index + match[0].length;
    const part = { sign: match[1], agent: match[2], condition: "" };
    const power = part.sign === "B" && text.slice(end).match(/^\s*\^\s*/);
    if (power) {
      const start = end + power[0].length;
      end = conditionEnd(text, start);
      const condition = text.slice(start, end);
      part.condition = /^[({]/.test(condition) ? condition.slice(1, -1) : condition;
    }
    parts.push(part);
  }
  if (end < text.length) parts.push({ plain: text.slice(end) });
  return parts;
}

// Where the condition that starts at `start` ends: after a letter or its brackets.
function conditionEnd(text, start) {
  let i = start;
  while (/[¬\s]/.test(text[i] ?? "")) i++;
  if (!/[({]/.test(text[i] ?? "")) return i + (text.slice(i).match(/^([\p{L}\p{N}_]+|[⊤⊥])/u)?.[0].length ?? 0);
  for (let depth = 0; i < text.length; i++) {
    if (/[({]/.test(text[i])) depth++;
    if (/[)}]/.test(text[i]) && --depth === 0) return i + 1;
  }
  return i;
}

function shorten(text, width) {
  if (textWidth(text) <= width) return text;
  while (text && textWidth(text + "…") > width) text = text.slice(0, -1);
  return text + "…";
}

// --- Shapes ----------------------------------------------------------------

// Half the width and half the height of a node. Worlds are circles.
function size(node, isEvent) {
  if (node.inner) return { w: node.r, h: node.r };
  if (node.agent) {
    const r = Math.max(SMALLEST_AGENT, textWidth(node.text) / 2 + 9);
    return { w: r, h: r };
  }
  const lines = insideLines(node, isEvent);
  const half = Math.max(...lines.map(line => textWidth(line))) / 2;
  if (isEvent) return { w: Math.max(SMALLEST, half + 13), h: SMALLEST - 3 + (lines.length - 1) * LINE / 2 + (lines.length > 1 ? SPLIT / 2 : 0) };
  const r = Math.max(SMALLEST, half + 11);
  return { w: r, h: r };
}

// The lines of text in a node. An event has one for its precondition and reading,
// and one for each fact that it changes.
function insideLines(node, isEvent) {
  if (!isEvent) return [shorten(node.text, 220)];
  // As in "Learning What Others Know", an event that only reads shows only that.
  const reading = prettyReading(node.reads);
  const formula = reading && alwaysPossible(node.text) ? "" : pretty(node.text);
  return [[formula, reading].filter(Boolean).join("; "), ...changesIn(node.post)].map(line => shorten(line, 420));
}

// Text in the middle of a node, with the a of K_a and the like written lower,
// and the condition q of B_a^q higher. Network propositions aNb are blue.
function formulaText(text, { x, y }, agents = []) {
  const element = el("text", { class: "inside", x, y });
  let now = 0;                       // how far below the middle the last piece was
  const add = (piece, height, size) => {
    for (const { text, access } of accessParts(piece, agents)) {
      element.append(el("tspan", { dy: height - now, "font-size": size, ...(access ? { class: "access" } : {}) }, text));
      now = height;
    }
  };
  const write = (part, height, size) => {
    for (const { plain, sign, agent, condition } of operatorParts(part)) {
      if (plain) { add(plain, height, size); continue; }
      add(sign, height, size);
      if (condition) write(condition, height - size * 0.45, size * 0.72);
      add(agent, height + size * 0.22, size * 0.72);
    }
  };
  write(text, 0, 18);
  return element;
}

// How far apart worlds with this text must be, with some room for their names.
export function roomFor(text) { return 2 * size({ text }, false).w + 50; }

function contains(node, isEvent, x, y, margin = 0) {
  const { w, h } = size(node, isEvent);
  const dx = x - node.x, dy = y - node.y;
  return isEvent ? Math.abs(dx) <= w + margin && Math.abs(dy) <= h + margin
                 : Math.hypot(dx, dy) <= w + margin;
}

// --- Curves ----------------------------------------------------------------
// An arrow is a curve with a start p, a control point c and an end q.

function pointOn({ p, c, q }, t) {
  const s = 1 - t;
  return { x: s * s * p.x + 2 * s * t * c.x + t * t * q.x,
           y: s * s * p.y + 2 * s * t * c.y + t * t * q.y };
}

function bent(p, q, bend) {
  const length = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const nx = (q.y - p.y) / length, ny = -(q.x - p.x) / length;
  return { p, q, nx, ny, bend,
           c: { x: (p.x + q.x) / 2 + 2 * bend * nx, y: (p.y + q.y) / 2 + 2 * bend * ny } };
}

// Bend an arrow away from nodes it would otherwise run through.
function route(from, to, start, nodes, isEvent) {
  const others = nodes.filter(node => node !== from && node !== to);
  const free = curve => others.every(node => {
    for (let t = 0.04; t < 1; t += 0.04) {
      const { x, y } = pointOn(curve, t);
      if (contains(node, isEvent, x, y, 6)) return false;
    }
    return true;
  });
  const tries = start ? [start, start + 35, start + 70, start + 110, start + 150]
                      : [0, 45, -45, 80, -80, 120, -120, 160, -160];
  // Around an open bundle takes a wider bend.
  const widest = Math.max(0, ...others.map(node => node.inner ? node.r : 0));
  for (let bend = 200; bend < 2.5 * widest + 100; bend += 50) tries.push(...(start ? [bend] : [bend, -bend]));
  const curves = tries.map(bend => bent(from, to, bend));
  return curves.find(free) || curves[0];
}

// The t where the curve leaves the node at its start (or enters the one at its end).
export function border(curve, node, isEvent, atEnd) {
  let inside = atEnd ? 1 : 0, outside = 1 - inside;
  for (let i = 0; i < 20; i++) {
    const t = (inside + outside) / 2;
    const { x, y } = pointOn(curve, t);
    if (contains(node, isEvent, x, y, 2)) inside = t; else outside = t;
  }
  return outside;
}

// The part of the curve between t0 and t1.
export function cut(curve, t0, t1) {
  const p = pointOn(curve, t0), q = pointOn(curve, t1);
  const mix = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const c = mix(mix(curve.p, curve.c, t0), mix(curve.c, curve.q, t0), t1);
  return { ...curve, p, c, q };
}

function head(tip, tail) {
  const angle = Math.atan2(tip.y - tail.y, tip.x - tail.x);
  const corner = side => `${tip.x - 11 * Math.cos(angle + side)},${tip.y - 11 * Math.sin(angle + side)}`;
  return el("polygon", { class: "head", points: `${tip.x},${tip.y} ${corner(0.38)} ${corner(-0.38)}` });
}

// --- Arrows of a model, grouped as they are drawn --------------------------
// Arrows with the same start and end share one line with a list of agents.
// If both directions have the same agents, they become one two-headed line.

export function agentsOf(model, agents, from, to) {
  return agents.filter(agent => model.arrows.some(
    arrow => arrow.agent === agent && arrow.from === from && arrow.to === to));
}

function lines(model, agents) {
  const result = [];
  const seen = new Set();
  for (const { from, to } of model.arrows) {
    if (seen.has(`${from} ${to}`)) continue;
    seen.add(`${from} ${to}`);
    const label = agentsOf(model, agents, from, to).join(", ");
    const back = from === to ? "" : agentsOf(model, agents, to, from).join(", ");
    if (label === back) seen.add(`${to} ${from}`);
    const line = { from, to, label, twoWay: label === back, pair: back !== "" && label !== back };
    // Arrows in a network have a look instead of a label.
    if (model.network) {
      Object.assign(line, { gained: label.startsWith("gained"), some: /some/i.test(label), label: "" });
    }
    result.push(line);
  }
  return result;
}

// --- The drawing area ------------------------------------------------------

export class GraphView {
  // `on` holds the functions to call when something is drawn; without them the
  // drawing can only be rearranged (that is how the result is shown).
  constructor(container, { isEvent = false, on = {} } = {}) {
    this.isEvent = isEvent;
    this.on = on;
    this.editable = Boolean(on.addNode);
    this.model = { nodes: [], arrows: [], actual: null };
    this.agents = [];
    this.selection = null;
    this.shown = null;               // keys of the worlds whose network is shown, if not all
    this.marks = null;               // name of a world -> is the checked sentence true there?
    this.top = 0;                    // height to leave free above the drawing
    this.view = { x: 0, y: 0, scale: 1 };
    this.hover = null;               // key of the node under the mouse
    this.drag = null;                // what the mouse is doing while pressed
    this.lastClick = null;           // time and place, to notice a double click

    this.svg = el("svg", { class: this.editable ? "editable" : "" });
    this.world = el("g");
    this.svg.append(this.world);
    container.append(this.svg, this.zoomButtons());

    this.svg.addEventListener("pointerdown", event => this.press(event));
    this.svg.addEventListener("pointermove", event => this.move(event));
    this.svg.addEventListener("pointerup", event => this.release(event));
    this.svg.addEventListener("pointercancel", () => { this.drag = null; this.draw(); });
    this.svg.addEventListener("pointerleave", () => {
      if (!this.drag && this.hover) { this.hover = null; this.draw(); }
    });
    this.svg.addEventListener("wheel", event => this.wheel(event), { passive: false });
  }

  show(model, agents, selection = null) {
    this.model = model;
    this.agents = agents;
    this.selection = selection;
    this.draw();
  }

  // --- Drawing ---

  // Where the arrows, loops and names go. Used for the screen and for TikZ.
  layout(model = this.model) {
    const nodes = new Map(model.nodes.map(node => [node.key, node]));
    const directions = new Map(model.nodes.map(node => [node.key, []]));
    const straight = [], loops = [];

    for (const line of lines(model, this.agents)) {
      if (line.from === line.to) { loops.push(line); continue; }
      const from = nodes.get(line.from), to = nodes.get(line.to);
      line.curve = route(from, to, line.pair ? 22 : 0, model.nodes, this.isEvent);
      // The label stands outside the bend, else above or right of the line.
      const { nx, ny, bend } = line.curve;
      line.side = bend ? Math.sign(bend) : (Math.abs(ny) > 0.3 ? -Math.sign(ny) : Math.sign(nx));
      straight.push(line);
      const towards = (node, c) => directions.get(node.key).push(Math.atan2(c.y - node.y, c.x - node.x));
      towards(from, line.curve.c);
      towards(to, line.curve.c);
    }

    // The name goes under the node, or above it if an arrow leaves downwards.
    const near = (key, angle) => directions.get(key).some(d => gap(d, angle) < 0.7);
    const nameSide = new Map(model.nodes.map(({ key }) =>
      [key, near(key, Math.PI / 2) && !near(key, -Math.PI / 2) ? -1 : 1]));

    for (const line of loops) {
      line.angle = this.loopAngle(directions.get(line.from), nameSide.get(line.from));
      const { w, h } = size(nodes.get(line.from), this.isEvent);
      line.width = Math.abs(Math.sin(line.angle)) > 0.9 ? h : w;    // from the middle to the loop
    }
    return { nodes, straight, loops, nameSide };
  }

  draw() {
    const { x, y, scale } = this.view;
    this.world.setAttribute("transform", `translate(${x} ${y}) scale(${scale})`);
    const nodes = new Map(this.model.nodes.map(node => [node.key, node]));
    const parts = this.drawModel(this.model);
    if (this.drag?.kind === "arrow") parts.push(this.drawPending(nodes));
    else if (this.editable && !this.drag) {
      const key = this.hover ?? (this.selection?.kind === "node" ? this.selection.key : null);
      if (nodes.has(key)) parts.push(this.drawHandle(nodes.get(key)));
    }
    this.world.replaceChildren(...parts);
  }

  drawModel(model) {
    const { nodes, straight, loops, nameSide } = this.layout(model);
    const parts = [];
    for (const line of straight) parts.push(this.drawLine(line, nodes));
    for (const line of loops) parts.push(this.drawLoop(line, nodes.get(line.from)));
    for (const node of model.nodes) {
      parts.push(node.inner ? this.drawBundle(node, node.key === model.actual, nameSide.get(node.key))
                            : this.drawNode(node, node.key === model.actual, nameSide.get(node.key)));
    }
    // Labels last, so that no line runs over them. Those in a bundle stay there.
    for (const part of [...parts]) {
      parts.push(...[...part.children].filter(child => child.matches(".under, .agents-label")));
    }
    return parts;
  }

  isSelected(line) {
    const s = this.selection;
    return s?.kind === "arrow" && ((s.from === line.from && s.to === line.to)
      || (line.twoWay && s.from === line.to && s.to === line.from));
  }

  drawLine(line, nodes) {
    const from = nodes.get(line.from), to = nodes.get(line.to);
    const group = el("g", { class: `line${line.gained ? " gained" : ""}${line.some ? " some" : ""}${this.isSelected(line) ? " selected" : ""}` });
    const start = border(line.curve, from, this.isEvent, false);
    const end = border(line.curve, to, this.isEvent, true);
    if (start >= end) return group;            // the two nodes overlap
    const curve = cut(line.curve, start, end);
    const { p, c, q, nx, ny } = curve;
    const d = `M${p.x},${p.y} Q${c.x},${c.y} ${q.x},${q.y}`;
    group.append(el("path", { class: ARROW, d }), head(q, pointOn(curve, 0.93)));
    if (line.twoWay) group.append(head(p, pointOn(curve, 0.07)));

    const middle = pointOn(curve, 0.5);
    const away = line.side * (12 + Math.abs(nx) * textWidth(line.label, 16) / 2);
    group.append(
      el("text", { class: this.isSelected(line) ? "agents-label selected" : "agents-label", x: middle.x + nx * away, y: middle.y + ny * away }, line.label),
      el("path", { class: "hit", d, "data-from": line.from, "data-to": line.to }));
    return group;
  }

  // Put a loop where there is most room, and not on the name.
  loopAngle(directions, nameSide) {
    const taken = [...directions, nameSide * Math.PI / 2];
    let best = null, most = -1;
    const angles = [Math.PI, 0, -nameSide * Math.PI / 2];
    if (!this.isEvent) angles.push(-2.36, -0.79, 2.36, 0.79);
    for (const angle of angles) {
      const room = Math.min(1.5, ...taken.map(d => gap(d, angle)));
      if (room > most + 0.01) { best = angle; most = room; }
    }
    return best;
  }

  drawLoop(line, node) {
    const { w, h } = size(node, this.isEvent);
    const cos = Math.cos(line.angle), sin = Math.sin(line.angle);
    // A point `far` outside the node and `aside` to the side of the loop's middle.
    const at = (aside, far) => {
      const edge = this.isEvent ? Math.abs(cos) * w + Math.abs(sin) * h
                                : Math.sqrt(Math.max(0, w * w - aside * aside));
      return { x: node.x + cos * (edge + far) - sin * aside,
               y: node.y + sin * (edge + far) + cos * aside };
    };
    const p = at(-12, 1), q = at(12, 3), c1 = at(-20, 38), c2 = at(20, 38), top = at(0, 27);
    const d = `M${p.x},${p.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${q.x},${q.y}`;
    const label = { x: top.x + cos * (8 + textWidth(line.label, 16) / 2),
                    y: top.y + sin * 12 };
    const group = el("g", { class: this.isSelected(line) ? "line selected" : "line" });
    group.append(el("path", { class: ARROW, d }), head(q, c2),
      el("text", { class: this.isSelected(line) ? "agents-label selected" : "agents-label", ...label }, line.label),
      el("path", { class: "hit", d, "data-from": line.from, "data-to": line.to }));
    return group;
  }

  // The look of a world after a check: "holds", "fails", or "" without a check.
  markOf(node) {
    return this.marks?.has(node.id) ? (this.marks.get(node.id) ? "holds" : "fails") : "";
  }

  drawNode(node, actual, nameSide) {
    const { w, h } = size(node, this.isEvent);
    const shape = (cls, less) => this.isEvent
      ? el("rect", { class: cls, x: node.x - w + less, y: node.y - h + less, width: 2 * (w - less), height: 2 * (h - less) })
      : el("circle", { class: cls, cx: node.x, cy: node.y, r: w - less });
    const selected = this.selection?.kind === "node" && this.selection.key === node.key;
    const target = this.drag?.kind === "arrow" && this.drag.target === node.key;
    const group = el("g", { class: `node${node.agent ? " agent-node" : ""}${selected ? " selected" : ""}${target ? " target" : ""}`, "data-key": node.key });
    if (this.shown?.has(node.key)) group.classList.add("shown");
    const mark = this.markOf(node);
    if (mark) group.classList.add(mark);
    group.append(shape("shape", 0));
    if (actual) group.append(shape("inner", 4));
    if (node.agent) {
      group.append(formulaText(node.text, node), el("title", {}, `Agent ${node.id}`));
      return group;
    }
    const lines = insideLines(node, this.isEvent);
    const split = lines.length > 1 ? SPLIT / 2 : 0;
    lines.forEach((line, i) => group.append(
      formulaText(line, { x: node.x, y: node.y + (i - (lines.length - 1) / 2) * LINE + (i ? split : -split) }, this.agents)));
    if (split) {                     // a thin line between the precondition and the postcondition
      const y = node.y + (1 - lines.length / 2) * LINE, half = w - (actual ? 4 : 0);
      group.append(el("line", { class: "divider", x1: node.x - half, x2: node.x + half, y1: y, y2: y }));
    }
    group.append(nameText(node.id, { x: node.x, y: node.y + nameSide * (h + 14) }));
    const verdict = mark ? `\nThe sentence is ${mark === "holds" ? "true" : "false"} here.` : "";
    group.append(el("title", {}, ([node.text, node.reads, node.post, (node.access ?? []).join(", ")].filter(Boolean).join("; ") || "no letter is true here") + verdict));
    return group;
  }

  drawBundle(bundle, actual, nameSide) {
    const { x, y, r, inner, open } = bundle;
    const chosen = this.shown && inner.nodes.every(node => this.shown.has(node.key));
    const group = el("g", { class: chosen ? "bundle shown" : "bundle", "data-bundle": bundle.id });
    group.append(el("circle", { class: "shape", cx: x, cy: y, r }));
    if (actual) group.append(el("circle", { class: "inner", cx: x, cy: y, r: r - 4 }));
    const inside = el("g", { transform: `translate(${x} ${y})` });
    if (open) {
      inside.append(...this.drawModel(inner));
    } else {
      const { dots, radius, edges } = miniature(bundle, this.layout(inner));
      const cls = TOOL.dashed ? "mini dashed" : "mini";
      for (const [p, c, d, q] of edges) {
        inside.append(el("path", { class: cls, d: `M${p.x},${p.y} C${c.x},${c.y} ${d.x},${d.y} ${q.x},${q.y}` }));
      }
      dots.forEach((dot, i) => inside.append(
        el("circle", { class: `dot ${this.markOf(inner.nodes[i])}`.trim(), cx: dot.x, cy: dot.y, r: radius })));
    }
    const event = [bundle.text, bundle.reads, bundle.post].filter(Boolean).join("; ");
    group.append(inside, nameText(bundle.id, { x, y: y + nameSide * (r + 14) }),
      el("title", {}, `Event ${bundle.id}: ${event}\n${inner.nodes.length} ${inner.nodes.length === 1 ? "world" : "worlds"}. `
        + `Click to ${open ? "close" : "open"}.`));
    return group;
  }

  // How large the circle around an open bundle has to be.
  openRadius({ inner }) {
    const { nodes, straight, loops, nameSide } = this.layout(inner);
    let most = 0;
    const reach = (x, y, extra = 0) => { most = Math.max(most, Math.hypot(x, y) + extra); };
    for (const node of inner.nodes) {
      const { w, h } = size(node, false), half = nameWidth(node.id) / 2;
      reach(node.x, node.y, w);
      for (const side of [-half, half]) reach(node.x + side, node.y + nameSide.get(node.key) * (h + 24));
    }
    for (const { curve, label } of straight) {
      for (let t = 0.1; t < 1; t += 0.1) {
        const { x, y } = pointOn(curve, t);
        reach(x, y, curve.bend ? 20 + textWidth(label, 16) : 0);
      }
    }
    for (const { from, angle, width, label } of loops) {
      const node = nodes.get(from), far = width + 36 + Math.abs(Math.cos(angle)) * textWidth(label, 16);
      reach(node.x + far * Math.cos(angle), node.y + far * Math.sin(angle), 6);
    }
    return most + 16;
  }

  toggleBundle(bundle) {
    bundle.open = !bundle.open;
    resize(this.model.nodes, bundle, bundle.open ? this.openRadius(bundle) : closedRadius(bundle));
    this.fit();
  }

  handleAt(node) {
    const { w, h } = size(node, this.isEvent);
    return this.isEvent ? { x: node.x + w, y: node.y - h }
                        : { x: node.x + w * 0.707, y: node.y - w * 0.707 };
  }

  drawHandle(node) {
    const { x, y } = this.handleAt(node);
    const group = el("g");
    const dot = el("circle", { class: "handle", "data-handle": node.key, cx: x, cy: y, r: 9 });
    dot.append(el("title", {}, node.agent ? `Drag to an agent that ${node.id} has access to.` : TOOL.handleHelp));
    group.append(dot, el("path", { class: "handle-mark", d: `M${x - 3.5},${y + 3.5} L${x + 3},${y - 3} M${x - 1.5},${y - 3} H${x + 3} V${y + 1.5}` }));
    return group;
  }

  drawPending(nodes) {
    const { x, y } = this.handleAt(nodes.get(this.drag.key));
    return el("line", { class: "pending", x1: x, y1: y, x2: this.drag.x, y2: this.drag.y });
  }

  // --- Mouse ---

  // Where in the drawing is the mouse?
  place(event) {
    const box = this.svg.getBoundingClientRect();
    return { x: (event.clientX - box.left - this.view.x) / this.view.scale,
             y: (event.clientY - box.top - this.view.y) / this.view.scale };
  }

  nodeAt({ x, y }) {
    return this.model.nodes.findLast(node => contains(node, this.isEvent, x, y, 3));
  }

  // The world at this place in an open bundle.
  worldIn(bundle, { x, y }) {
    if (!bundle?.open) return undefined;
    return bundle.inner.nodes.findLast(node => contains(node, false, x - bundle.x, y - bundle.y, 3));
  }

  press(event) {
    if (event.button !== 0) return;
    document.activeElement?.blur();
    this.pressedAt = { x: event.clientX, y: event.clientY };
    const place = this.place(event);
    const { handle, from, to } = event.target.dataset;
    const node = this.nodeAt(place);
    this.svg.setPointerCapture(event.pointerId);
    if (handle) {
      this.drag = { kind: "arrow", key: handle, target: handle, ...place };
    } else if (node) {
      const world = this.worldIn(node, place), moving = world ?? node;
      this.drag = { kind: "node", key: node.key, moving, bundle: node.inner && node, world,
                    dx: moving.x - place.x, dy: moving.y - place.y,
                    startX: event.clientX, startY: event.clientY, moved: false };
      this.on.select?.({ kind: "node", key: node.key, world: world?.key });
    } else if (from) {
      this.on.select?.({ kind: "arrow", from, to });
    } else {
      this.drag = { kind: "view", x: event.clientX - this.view.x, y: event.clientY - this.view.y };
      this.on.select?.(null);
    }
    this.draw();
  }

  move(event) {
    const place = this.place(event), drag = this.drag;
    if (!drag) {
      const key = event.target.dataset.handle ?? this.nodeAt(place)?.key ?? null;
      if (key !== this.hover) { this.hover = key; this.draw(); }
      return;
    }
    if (drag.kind === "arrow") {
      Object.assign(drag, place, { target: this.nodeAt(place)?.key ?? null });
    } else if (drag.kind === "view") {
      this.view.x = event.clientX - drag.x;
      this.view.y = event.clientY - drag.y;
    } else {
      if (!drag.moved) {
        // A click with a trembling hand is not a move.
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 4) return;
        drag.moved = true;
        this.on.startMove?.();
      }
      drag.moving.x = place.x + drag.dx;
      drag.moving.y = place.y + drag.dy;
      if (drag.world) drag.bundle.r = this.openRadius(drag.bundle);
    }
    this.draw();
  }

  release(event) {
    if (event.button !== 0 || !this.pressedAt) return;
    const drag = this.drag;
    this.drag = null;
    if (drag?.kind === "arrow") {
      const place = this.place(event);
      const handle = this.handleAt(this.model.nodes.find(n => n.key === drag.key));
      const overHandle = Math.hypot(place.x - handle.x, place.y - handle.y) < 10;
      const target = this.nodeAt(place)?.key ?? (overHandle ? drag.key : null);
      if (target) this.on.addArrow(drag.key, target);
    }
    if (drag?.kind === "node" && drag.moved) {
      if (drag.world) {
        center(drag.bundle);
        resize(this.model.nodes, drag.bundle, this.openRadius(drag.bundle));
      }
      this.on.endMove?.();
    }
    this.draw();

    // The browser's own "dblclick" is not sent here, because draw() replaces
    // the shape that was clicked. So compare with the previous click instead.
    const click = { time: event.timeStamp, x: event.clientX, y: event.clientY };
    const last = this.lastClick;
    const dragged = drag?.kind === "arrow"
      || Math.hypot(click.x - this.pressedAt.x, click.y - this.pressedAt.y) > 4;
    this.lastClick = dragged ? null : click;
    if (!dragged && last && click.time - last.time < 450
        && Math.hypot(click.x - last.x, click.y - last.y) < 6) {
      this.lastClick = null;
      this.doubleClick(event);
    } else if (!dragged && drag?.bundle && !drag.world) {
      this.toggleBundle(drag.bundle);
    }
  }

  doubleClick(event) {
    const place = this.place(event);
    const under = document.elementFromPoint(event.clientX, event.clientY);
    if (this.nodeAt(place)) this.on.edit?.();
    else if (under === this.svg) this.on.addNode?.(place);
  }

  // --- Zooming ---

  wheel(event) {
    // Where the page or one of the columns can scroll, only Ctrl + wheel zooms.
    const scrolling = [document.documentElement, ...document.querySelectorAll(".column")]
      .some(part => part.scrollHeight > part.clientHeight + 1);
    if (!event.ctrlKey && scrolling) return;
    event.preventDefault();
    const box = this.svg.getBoundingClientRect();
    this.zoom(Math.exp(-Math.max(-60, Math.min(60, event.deltaY)) * 0.003),
              event.clientX - box.left, event.clientY - box.top);
  }

  zoom(factor, x = this.svg.clientWidth / 2, y = this.svg.clientHeight / 2) {
    const scale = Math.max(0.05, Math.min(3, this.view.scale * factor));
    const real = scale / this.view.scale;
    this.view = { scale, x: x - (x - this.view.x) * real, y: y - (y - this.view.y) * real };
    this.draw();
  }

  fit() {
    const width = this.svg.clientWidth;
    const height = this.svg.clientHeight - 34 - this.top;    // leave the buttons free
    this.view = { x: width / 2, y: this.top + height / 2, scale: 1 };
    this.draw();
    if (this.model.nodes.length && width) {
      const box = this.world.getBBox();
      const scale = Math.max(0.05, Math.min(1.15, (width - 28) / box.width, (height - 28) / box.height));
      this.view = { scale, x: width / 2 - (box.x + box.width / 2) * scale,
                    y: this.top + height / 2 - (box.y + box.height / 2) * scale };
      this.draw();
    }
  }

  // Move all nodes to a grid (see align.js).
  align() {
    const { nodes, arrows } = this.model;
    const index = new Map(nodes.map((node, i) => [node.key, i]));
    const pairs = new Map();
    for (const { from, to } of arrows) {
      const pair = [index.get(from), index.get(to)].sort((a, b) => a - b);
      if (from !== to) pairs.set(String(pair), pair);
    }
    const boxes = nodes.map(node => {
      const { w, h } = size(node, this.isEvent);
      return { x: node.x, y: node.y, w: node.agent ? w : Math.max(w, nameWidth(node.id) / 2), h };
    });
    align(boxes, [...pairs.values()]).forEach((place, i) => Object.assign(nodes[i], place));
    this.fit();
  }

  // A copy of the drawing without selection or blue dot, and its measurements.
  snapshot() {
    const { selection, hover } = this;
    this.selection = this.hover = null;
    this.draw();
    const box = this.world.getBBox();
    const drawing = this.world.cloneNode(true);
    drawing.removeAttribute("transform");
    Object.assign(this, { selection, hover });
    this.draw();
    return { drawing, box };
  }

  // A free place for a new node, near the middle of what is visible.
  freePlace() {
    const middle = { x: (this.svg.clientWidth / 2 - this.view.x) / this.view.scale,
                     y: (this.svg.clientHeight / 2 - this.view.y) / this.view.scale };
    for (let i = 0; ; i++) {
      const place = { x: middle.x + 28 * Math.sqrt(i) * Math.cos(i * 2.4),
                      y: middle.y + 28 * Math.sqrt(i) * Math.sin(i * 2.4) };
      if (this.model.nodes.every(n => Math.hypot(n.x - place.x, n.y - place.y) > 125)) return place;
    }
  }

  zoomButtons() {
    const box = document.createElement("div");
    box.className = "zoom";
    for (const [text, title, action] of [["−", "Zoom out", () => this.zoom(1 / 1.25)],
                                         ["+", "Zoom in", () => this.zoom(1.25)],
                                         ["Fit", "Show the whole drawing", () => this.fit()]]) {
      const button = document.createElement("button");
      button.textContent = text;
      button.title = title;
      button.setAttribute("aria-label", title);
      button.addEventListener("click", action);
      box.append(button);
    }
    return box;
  }
}

function gap(a, b) {                 // the angle between two directions
  const d = Math.abs(a - b) % (2 * Math.PI);
  return Math.min(d, 2 * Math.PI - d);
}
