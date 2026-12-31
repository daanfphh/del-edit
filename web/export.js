// Turns the drawing in one window into a PNG image or into TikZ code.

import { miniature } from "./bundles.js";
import { alwaysPossible, border, changesIn, cut, nameParts, operatorParts, pretty, prettyReading } from "./graph.js";
import { isAccess } from "./network.js";
import { TOOL } from "./tool.js";

// --- PNG -------------------------------------------------------------------

export async function toPng(view, sharpness = 3) {
  const { drawing, box } = view.snapshot();
  const margin = 12;
  const width = Math.ceil(box.width + 2 * margin), height = Math.ceil(box.height + 2 * margin);

  // A separate image does not see the page's style.css, so take the rules along.
  // Only from our own file: browser extensions can add style sheets to the page
  // that may not be read, and trying to gives an error.
  const own = document.querySelector('link[rel=stylesheet][href="style.css"]').sheet;
  const rules = [...own.cssRules]
    .filter(rule => /^(:root|svg )/.test(rule.selectorText ?? "")).map(rule => rule.cssText);
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("width", width * sharpness);
  svg.setAttribute("height", height * sharpness);
  svg.setAttribute("viewBox", `${box.x - margin} ${box.y - margin} ${width} ${height}`);
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = rules.join("\n");
  svg.append(style, drawing);

  const image = new Image();
  const text = new XMLSerializer().serializeToString(svg);
  await new Promise((done, failed) => {
    image.onload = done;
    image.onerror = () => failed(new Error("the browser could not read the drawing"));
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(text);
  });
  const canvas = document.createElement("canvas");
  canvas.width = width * sharpness;
  canvas.height = height * sharpness;
  const pen = canvas.getContext("2d");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0);
  return new Promise((done, failed) =>
    canvas.toBlob(blob => blob ? done(blob) : failed(new Error("the browser returned an empty image")), "image/png"));
}

// --- LaTeX text ------------------------------------------------------------

const GREEK = Object.fromEntries(("α alpha β beta γ gamma δ delta ε varepsilon ζ zeta η eta θ theta "
  + "ι iota κ kappa λ lambda μ mu ν nu ξ xi π pi ρ rho σ sigma τ tau υ upsilon φ varphi χ chi ψ psi "
  + "ω omega Γ Gamma Δ Delta Θ Theta Λ Lambda Ξ Xi Π Pi Σ Sigma Υ Upsilon Φ Phi Ψ Psi Ω Omega")
  .split(" ").reduce((pairs, item, i, all) => i % 2 ? pairs : [...pairs, [item, `\\${all[i + 1]}`]], []));
const SPECIAL = {
  "\\": "\\backslash ", "{": "\\{", "}": "\\}", "$": "\\$", "&": "\\&", "#": "\\#", "%": "\\%",
  "^": "\\hat{}", "~": "\\sim ", " ": "\\ ",
};
const WORD = /[\p{L}\p{N}_]+/gu;

let agents = [];                     // of the drawing that toTikz is working on

// A letter, agent or part of a name. More than one character is set as a word.
// Network propositions aNb get the colour that toTikz defines.
function word(text) {
  if (isAccess(text, agents)) return `\\textcolor{access}{\\textit{${text.replaceAll("_", "\\_")}}}`;
  if (GREEK[text]) return `${GREEK[text]}{}`;
  return /^[A-Za-z0-9]$/.test(text) ? text : `\\textit{${text.replaceAll("_", "\\_")}}`;
}

// Names of worlds and events: w_1 becomes w_{1}.
function name(text) {
  return nameParts(text).map(({ text: piece, index }) =>
    index ? `${GREEK[piece] ?? word(piece)}_{${index}}` : words(piece)).join("");
}

// What an event shows: its precondition, its reading action, or both, and below
// that a line for each fact that it changes. The struts make all lines equally
// high, so that the style "changes" knows where the thin line has to be.
function eventText(node) {
  const changes = changesIn(node.post, formula, " \\mathrel{:}= ");
  const condition = conditionText(node) && `$${conditionText(node)}$`;
  if (!changes.length) return condition;
  return `\\strut${condition}\\\\[4pt] ${changes.map(line => `\\strut$${line}$`).join(" \\\\ ")}`;
}

function conditionText(node) {
  const reading = words(prettyReading(node.reads).replaceAll(" ", ""));
  if (reading && alwaysPossible(node.text)) return reading;
  return [formula(node.text), reading].filter(Boolean).join(";\\ ");
}

function words(text) {
  let result = "", end = 0;
  const signs = part => [...part].map(sign => SPECIAL[sign] ?? sign).join("");
  for (const match of text.matchAll(WORD)) {
    result += signs(text.slice(end, match.index)) + word(match[0]);
    end = match.index + match[0].length;
  }
  return result + signs(text.slice(end));
}

const list = text => text.split(", ").filter(Boolean).map(word).join(", ");

// Operators such as □_a and B_a^q first, then the pieces between them.
function formula(text) {
  if (TOOL.signs === "KM") return plainFormula(text);
  const signs = { "□": "\\Box", "◇": "\\Diamond", "∗": "{\\ast}" };
  return operatorParts(pretty(text)).map(({ plain, sign, agent, condition }) =>
    plain ? plainFormula(plain)
      : `${signs[sign] ?? sign}_{${word(agent)}}${condition ? `^{${formula(condition)}}` : ""}`)
    .join(" ").replace(/ {2,}/g, " ").trim();
}

function plainFormula(text) {
  const signs = {
    not: "\\neg ", and: " \\land ", or: " \\lor ", implies: " \\to ", true: "\\top", false: "\\bot",
    "¬": "\\neg ", "!": "\\neg ", "~": "\\neg ", "∧": " \\land ", "&": " \\land ", "&&": " \\land ",
    "∨": " \\lor ", "|": " \\lor ", "||": " \\lor ", "→": " \\to ", "->": " \\to ", "=>": " \\to ",
    "⊤": "\\top", "⊥": "\\bot",
  };
  const part = (all, diamond, token) => {
    if (diamond) return `\\langle ${word(diamond)}\\rangle `;
    if (Object.hasOwn(signs, token)) return signs[token];
    const modal = token.match(/^([KM])_(.+)$/u);
    if (modal) return `${modal[1]}_{${word(modal[2])}} `;
    return /^[\p{L}\p{N}_]+$/u.test(token) ? word(token) : SPECIAL[token] ?? token;
  };
  return text.replace(/<\s*([\p{L}\p{N}_]+)\s*>|([\p{L}\p{N}_]+|->|=>|&&|\|\||\S)|\s+/gu,
    (all, diamond, token) => diamond || token ? part(all, diamond, token) : "")
    .replace(/ {2,}/g, " ").trim();
}

// --- TikZ ------------------------------------------------------------------

const CM = 50;                       // this many pixels on the screen become 1 cm
const degrees = angle => Math.round(angle * 180 / Math.PI);

// Short names for the nodes inside the code: world "(w,e)" becomes w-e.
function codeNames(nodes) {
  const names = new Map(), used = new Set();
  nodes.forEach((node, i) => {
    const plain = node.id.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "") || `n${i + 1}`;
    let choice = plain;
    for (let n = 2; used.has(choice); n++) choice = `${plain}-${n}`;
    used.add(choice);
    names.set(node.key, choice);
  });
  return names;
}

export function toTikz(view) {
  agents = view.agents;
  const { nodes } = view.model;
  const bundled = nodes.some(node => node.inner);
  const code = codeNames(nodes.flatMap(node => node.open ? [node, ...node.inner.nodes] : [node]));
  const left = Math.min(...nodes.map(n => n.x)), bottom = Math.max(...nodes.map(n => n.y));
  const cm = pixels => String(Number((pixels / CM).toFixed(2)) || 0);
  const dashed = TOOL.dashed ? ", dashed" : "";
  const kind = view.isEvent ? "event" : "world";
  const { network } = view.model;
  const gained = view.model.arrows.some(arrow => arrow.agent.startsWith("gained"));

  const rows = [
    "% Needs \\usepackage{tikz} in the preamble.",
    "\\begin{tikzpicture}[",
    "    >=latex, semithick,",
    network ? "    agent/.style={circle, inner sep=3pt}," : view.isEvent
      ? "    event/.style={draw, rectangle, minimum width=1.08cm, minimum height=0.96cm, inner sep=5pt, align=center},"
      : "    world/.style={draw, circle, minimum size=1.08cm, inner sep=3pt},",
    ...(network ? [] : ["    actual/.style={double, double distance=1.5pt},"]),
    ...(nodes.some(node => view.isEvent && changesIn(node.post).length) ? [
      "    changes/.style={path picture={   % the thin line between precondition and postcondition",
      "      \\draw[very thin] ([yshift=#1\\baselineskip]path picture bounding box.west)",
      "        -- ([yshift=#1\\baselineskip]path picture bounding box.east);}},"] : []),
    ...(view.marks ? ["    holds/.style={fill=green!25},   % the checked sentence is true here",
                      "    fails/.style={fill=red!25},     % ... and false here"] : []),
    ...(gained ? ["    gained/.style={very thick, green!45!black},   % access gained by the event"] : []),
    ...(bundled ? ["    bundle/.style={draw, circle, inner sep=0pt},", "    mini/.style={gray, thin},"] : []),
    "  ]",
  ];

  // Everything in one model, moved by dx and dy.
  const add = (model, dx, dy) => {
    const { straight, loops, nameSide } = view.layout(model);
    const at = ({ x, y }) => `(${cm(x + dx - left)}, ${cm(bottom - y - dy)})`;
    for (const node of model.nodes) {
      const actual = node.key === model.actual ? ", actual" : "";
      const side = nameSide.get(node.key) > 0 ? "below" : "above";
      if (node.inner) {
        rows.push(`  \\node[bundle${actual}, minimum size=${cm(2 * node.r)}cm, label={${side}:{$${name(node.id)}$}}]`
          + ` (${code.get(node.key)}) at ${at(node)} {};`);
        if (node.open) {
          add(node.inner, node.x, node.y);
        } else {
          const { dots, radius, edges } = miniature(node, view.layout(node.inner));
          const inside = ({ x, y }) => at({ x: x + node.x, y: y + node.y });
          for (const [p, c, d, q] of edges) {
            rows.push(`  \\draw[mini${dashed}] ${inside(p)} .. controls ${inside(c)} and ${inside(d)} .. ${inside(q)};`);
          }
          const colors = { holds: ", green!55!black", fails: ", red!75!black", "": "" };
          dots.forEach((dot, i) => rows.push(`  \\fill[mini${colors[view.markOf(node.inner.nodes[i])]}] ${inside(dot)}`
            + ` circle[radius=${cm(radius)}cm];`));
        }
        continue;
      }
      if (node.agent) {
        rows.push(`  \\node[agent] (${code.get(node.key)}) at ${at(node)} {$${word(node.id)}$};`);
        continue;
      }
      const inside = view.isEvent ? eventText(node) : node.text && `$${list(node.text)}$`;
      const count = view.isEvent ? changesIn(node.post).length : 0;
      const changes = count ? `, changes=${(count - 1) / 2}` : "";
      const mark = view.markOf(node) && `, ${view.markOf(node)}`;
      rows.push(`  \\node[${kind}${actual}${mark}${changes}, label={${side}:{$${name(node.id)}$}}] (${code.get(node.key)})`
        + ` at ${at(node)} {${inside}};`);
    }
    for (const { from, to, label, twoWay, curve, side, gained: isNew, some } of straight) {
      if (bundled && model === view.model && curve.bend) {
        // Circles this large need the exact curve: from edge to edge.
        const ends = [from, to].map(key => model.nodes.find(node => node.key === key));
        const { p, c, q } = cut(curve, border(curve, ends[0], false, false), border(curve, ends[1], false, true));
        const control = end => at({ x: end.x + (c.x - end.x) * 2 / 3, y: end.y + (c.y - end.y) * 2 / 3 });
        rows.push(`  \\draw[${twoWay ? "<->" : "->"}${dashed}] ${at(p)} .. controls ${control(p)} and ${control(q)} ..`
          + ` node[auto${side > 0 ? "" : ", swap"}] {$${list(label)}$} ${at(q)};`);
        continue;
      }
      // The angle at which our curve leaves the node; TikZ bends much the same way.
      const length = Math.hypot(curve.q.x - curve.p.x, curve.q.y - curve.p.y) || 1;
      const angle = degrees(Math.atan2(4 * Math.abs(curve.bend), length));
      const bend = angle ? `[bend ${curve.bend > 0 ? "left" : "right"}=${angle}]` : "";
      const text = label && ` node[auto${side > 0 ? "" : ", swap"}] {$${list(label)}$}`;
      rows.push(`  \\draw[${twoWay ? "<->" : "->"}${dashed}${some ? ", dashed" : ""}${isNew ? ", gained" : ""}] (${code.get(from)}) to${bend}`
        + `${text} (${code.get(to)});`);
    }
    for (const { from, label, angle, width } of loops) {
      // On the screen y grows downwards, in TikZ upwards.
      const middle = (degrees(-angle) + 360) % 360;
      const place = ["right", "above right", "above", "above left", "left", "below left", "below", "below right"][Math.round(middle / 45) % 8];
      const half = Math.min(15, Math.max(3, degrees(Math.atan2(8, width))));
      rows.push(`  \\draw[->${dashed}] (${code.get(from)}) to[loop, out=${middle + half}, in=${middle - half},`
        + ` min distance=0.8cm] node[${place}] {$${list(label)}$} (${code.get(from)});`);
    }
  };
  add(view.model, 0, 0);
  if (rows.some(row => row.includes("\\textcolor{access}"))) {
    rows.splice(rows.indexOf("  ]") + 1, 0, "  \\colorlet{access}{blue}   % the colour of network propositions; black also works");
  }
  rows.push("\\end{tikzpicture}");
  if (rows.some(row => /\\(Box|Diamond)/.test(row))) {
    rows[0] = "% Needs \\usepackage{tikz} and \\usepackage{amssymb} in the preamble.";
  }
  return rows.join("\n") + "\n";
}
