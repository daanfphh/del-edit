// The page around the drawings: agents, details of the selected node or arrow,
// undo, files, and asking the Python program for the update. Both tools use this
// file; "epistemic" below is the plausibility model in the plausibility tool.

import { GraphView, agentsOf, nameParts, roomFor } from "./graph.js";
import { bundleByEvent } from "./bundles.js";
import { LOOKS, accessArrows, accessParts, failure, isAccess, joinPost, joinPre, letter, ownPost, ownPre, sortLetters,
         unsureOfOwnAccess } from "./network.js";
import { combinations, readLetters } from "./generate.js";
import { toPng, toTikz } from "./export.js";
import { TOOL } from "./tool.js";

const $ = id => document.getElementById(id);
const KINDS = {
  epistemic: { node: "world", nodes: "worlds", field: "true", names: "wvuxyzst" },
  event: { node: "event", nodes: "events", field: "pre", names: "efghijkl" },
};

// The example of this tool, with its arrows written out.
const EXAMPLE = withArrows(TOOL.example);

// The example for network mode, with the rules that are chosen now.
function networkExample() {
  const example = withArrows(TOOL.networkExample);
  const { rule, mutual } = drawn.network;
  example.epistemic.network = { ...example.epistemic.network, rule, mutual };
  return example;
}

function withArrows(example) {
  return Object.fromEntries(Object.entries(example)
    .map(([name, model]) => [name, { ...model, arrows: arrowList(model.arrows) }]));
}

function arrowList(text) {
  return text.split(", ").flatMap(part => {
    const [agents, from, to] = part.split(" ");
    return [...agents].map(agent => ({ agent, from, to }));
  });
}

// --- What is on the page ---------------------------------------------------

let drawn = { agents: ["a", "b"], epistemic: emptyModel(), event: emptyModel(), network: emptyNetwork() };
let selection = null;                // { model: "epistemic", "event" or "network", kind, ... }
let penAgents = new Set(["a", "b"]); // new arrows are drawn for these agents
let bothWays = false;                // ... and in both directions if this is true
let result = null;                   // the last computed model
let resultOf = "";                   // the two models it was computed from
let bundled = false;                 // is it shown as one bundle per event?
let shownWorld = null;               // the world whose network is shown; null means all of them
let shownNew = null;                 // the same for the new network: { name, keys } or null
let nextKey = 1;

function emptyModel() { return { nodes: [], arrows: [], actual: null }; }
// The network window. The access itself is stored in the worlds (see network.js);
// here are only the places of the agents. `on` is the Network switch and `rule`
// the network reading rule; `mutual` belongs to the rule "steal".
function emptyNetwork(on = false, { rule = "copy", mutual = "destructive" } = {}) {
  return { nodes: [], on, rule, mutual };
}

const views = {};
for (const name of ["epistemic", "event"]) {
  views[name] = new GraphView(document.querySelector(`#${name} .canvas`), {
    isEvent: name === "event",
    on: {
      select: what => {
        if (name === "epistemic" && what?.kind !== "arrow") shownWorld = what && what.key;
        select(what && { model: name, ...what });
      },
      startMove: () => remember(),
      endMove: () => { store(); showAll({ keepDetails: true }); },
      edit: () => focusText(name),
      addNode: place => addNode(name, place),
      addArrow: (from, to) => addArrow(name, from, to),
    },
  });
}
views.result = new GraphView(document.querySelector("#result .canvas"), {
  on: { select: what => { if (what?.kind !== "arrow") showNewNetworkOf(what && (what.world ?? what.key)); } },
});
views.network = new GraphView(document.querySelector("#network .canvas"), {
  on: {
    select: what => select(what && { model: "network", ...what }),
    startMove: () => remember(),
    endMove: () => { store(); showAll({ keepDetails: true }); },
    addNode: () => { $("new-agent").focus(); say("Type the name of the new agent next to “Agents” and press Enter."); },
    addArrow: addAccess,
  },
});
views.newNetwork = new GraphView(document.querySelector("#newNetwork .canvas"));

// --- Changing and undoing --------------------------------------------------

let past = [], future = [], lastTyping = null;

// Keep a copy of the drawing for Undo. Typing in one field counts as one step.
function remember(typing = null) {
  if (typing && typing === lastTyping) return;
  lastTyping = typing;
  past.push(JSON.stringify(drawn));
  if (past.length > 200) past.shift();
  future = [];
}

function change(action, { typing = null, keepDetails = false } = {}) {
  remember(typing);
  action();
  showAll({ keepDetails });
  store();
}

function travel(from, to) {
  if (!from.length) return;
  to.push(JSON.stringify(drawn));
  drawn = JSON.parse(from.pop());
  penAgents = new Set(drawn.agents.filter(agent => penAgents.has(agent)));
  if (!penAgents.size) penAgents = new Set(drawn.agents);
  lastTyping = null;
  showAll();
  store();
}

function select(what) {
  lastTyping = null;
  selection = what;
  showAll();
}

function store() {                   // so the drawing survives closing the page
  try { localStorage.setItem(TOOL.storage, JSON.stringify(toFile())); } catch { /* storage is off */ }
}

// --- Editing the models ----------------------------------------------------

function addNode(name, place) {
  const model = drawn[name], { names } = KINDS[name];
  const used = new Set(model.nodes.map(node => node.id));
  let id = [...names].find(letter => !used.has(letter));
  for (let i = 1; !id; i++) if (!used.has(names[0] + i)) id = names[0] + i;
  const node = { key: `n${nextKey++}`, id, text: name === "event" ? "true" : "", reads: "", post: "", ...place };
  if (name === "event") Object.assign(node, { own: { text: "true", post: "" }, custom: false });
  else {
    node.access = commonAccess();
    shownWorld = shownWorld && node.key;
  }
  selection = { model: name, kind: "node", key: node.key };
  change(() => model.nodes.push(node));
  focusText(name);
}

// Add a world for every combination of these letters, right of what is drawn.
// Returns what is wrong with the text, or "".
function generateWorlds(text) {
  const { letters, error } = readLetters(text);
  if (error) return error;
  const { nodes } = drawn.epistemic, { on } = drawn.network;
  const wrong = letterError(letters);
  if (wrong) return wrong;
  const inNetwork = letters.filter(word => on && isAccess(word, drawn.agents));
  const shown = words => words.filter(word => !inNetwork.includes(word)).join(", ");
  const room = roomFor(shown(letters));
  const worlds = combinations(letters, room);

  // Number on after the last w_1, w_2, ... in the drawing.
  let number = Math.max(0, ...nodes.map(node => Number(node.id.match(/^w_(\d+)$/)?.[1] ?? 0)));
  const range = (list, key) => [Math.min(...list.map(n => n[key])), Math.max(...list.map(n => n[key]))];
  let dx = 0, dy = 0;
  if (nodes.length) {
    const middle = list => { const [low, high] = range(list, "y"); return (low + high) / 2; };
    dx = Math.max(...nodes.map(node => node.x + roomFor(node.text) / 2)) + room - range(worlds, "x")[0];
    dy = middle(nodes) - middle(worlds);
  }
  const access = commonAccess().filter(name => !letters.includes(name));
  selection = shownWorld = null;
  change(() => nodes.push(...worlds.map(world => ({
    key: `n${nextKey++}`, id: `w_${++number}`, text: shown(world.letters), reads: "", post: "",
    access: [...access, ...world.letters.filter(word => inNetwork.includes(word))],
    x: world.x + dx, y: world.y + dy,
  }))));
  return "";
}

// Is there a network proposition among these words that cannot be used now?
function letterError(words) {
  const self = drawn.agents.map(a => letter(a, a)).find(word => TOOL.network && words.includes(word));
  const access = words.find(word => isAccess(word, drawn.agents));
  return self ? `${self} is not used: every agent always has access to itself.`
    : access && !drawn.network.on ? `${access} is a network proposition. Switch Network on to use it, or choose another name.` : "";
}

function setArrow(model, agent, from, to, wanted) {
  model.arrows = model.arrows.filter(a => !(a.agent === agent && a.from === from && a.to === to));
  if (wanted) model.arrows.push({ agent, from, to });
}

function addArrow(name, from, to) {
  if (from === to && !TOOL.loops) {
    say(name === "event" ? "Every event is as plausible as itself, so loops are not drawn."
                         : "Every world is as plausible as itself, so loops are not drawn.");
    return;
  }
  if (!penAgents.size) {
    say("Tick at least one agent under “New arrows” before drawing an arrow.");
    return;
  }
  say("");
  selection = { model: name, kind: "arrow", from, to };
  change(() => {
    for (const agent of penAgents) {
      setArrow(drawn[name], agent, from, to, true);
      if (bothWays) setArrow(drawn[name], agent, to, from, true);
    }
  });
}

// --- The network, which is stored in the worlds ---

// The worlds whose network the window shows, and that change with it.
function networkWorlds() {
  const { nodes } = drawn.epistemic;
  return shownWorld ? nodes.filter(node => node.key === shownWorld) : nodes;
}

// The network of these worlds as a drawing for graph.js.
function networkModel(nodes, worlds) {
  return { nodes, arrows: accessArrows(worlds, nodes), actual: null, network: true };
}

function hasAccess(from, to) {       // true, false, or null if it depends on the world
  const name = accessName(from, to), worlds = networkWorlds();
  const count = worlds.filter(world => world.access.includes(name)).length;
  return count === 0 ? false : count === worlds.length ? true : null;
}

function accessName(from, to) {
  const id = key => drawn.network.nodes.find(node => node.key === key).id;
  return letter(id(from), id(to));
}

function setAccess(from, to, wanted) {
  const name = accessName(from, to);
  for (const world of networkWorlds()) {
    world.access = world.access.filter(other => other !== name);
    if (wanted) world.access.push(name);
  }
}

// What all worlds agree on. A new world starts with this.
function commonAccess() {
  const [first, ...others] = drawn.epistemic.nodes;
  return first ? first.access.filter(name => others.every(world => world.access.includes(name))) : [];
}

function addAccess(from, to) {
  if (from === to) {
    say("Every agent has access to itself, so those arrows are not drawn.");
    return;
  }
  if (!drawn.epistemic.nodes.length) {
    say("Add a world first. The network is stored in the worlds.");
    return;
  }
  say("");
  selection = { model: "network", kind: "arrow", from, to };
  change(() => setAccess(from, to, true));
}

// --- The conditions that readings need in a network ---
// The Python program writes them. Each answer is kept, so it is asked only once.

const written = new Map();           // question -> { pre, post }, or a promise of it
const NOTHING = { pre: "", post: "" };

function conditionsOf(node) {
  if (!drawn.network.on || !node.reads.trim()) return NOTHING;
  const { rule, mutual } = drawn.network;
  const data = { reading: node.reads, agents: drawn.agents, rule, mutual }, question = JSON.stringify(data);
  if (!written.has(question)) {
    written.set(question, ask("/conditions", data).then(answer => {
      written.set(question, answer);
      showAll({ keepDetails: true });
      store();
    }, problem => {
      // A mistake in the reading is shown at its field. Without the program, ask again later.
      if (problem.stopped) written.delete(question); else written.set(question, NOTHING);
    }));
  }
  const answer = written.get(question);
  return answer instanceof Promise ? null : answer;
}

// Conditions that arrive make the events larger, so wait for them.
async function fitEvents() {
  views.event.fit();
  await Promise.all(written.values());
  views.event.fit();
}

// Join what the user typed with the generated conditions.
function writeConditions() {
  for (const node of drawn.event.nodes) {
    const { pre, post } = conditionsOf(node) ?? NOTHING;
    if (!node.custom) Object.assign(node, { text: joinPre(node.own.text, pre), post: joinPost(node.own.post, post) });
  }
}

// The user typed a complete precondition ("text") or postcondition ("post").
function editCondition(node, key, value) {
  const { pre, post } = conditionsOf(node) ?? NOTHING;
  node[key] = value;
  const own = { text: ownPre(node.text, pre), post: ownPost(node.post, post) };
  if (!pre && !post) {               // nothing is generated
    if (!node.custom) node.own = { ...node.own, [key]: value };
  } else if (own.text === null || own.post === null) {
    node.custom = true;
  } else {
    Object.assign(node, { own, custom: false });
  }
}

// The event in which the hack of this event fails: nothing is read, nothing changes.
function addFailedHack(node) {
  const { pre } = conditionsOf(node) ?? NOTHING, { nodes } = drawn.event;
  let x = node.x + 270;
  while (nodes.some(other => Math.hypot(other.x - x, other.y - node.y) < 120)) x += 270;
  const text = joinPre(node.own.text, failure(pre));
  const names = [`${node.id}_0`, ...[...KINDS.event.names].map(name => `${name}_0`)];
  const id = names.find(name => nodes.every(other => other.id !== name)) ?? `n_${nextKey}`;
  const failed = { key: `n${nextKey++}`, id, text, reads: "", post: "", own: { text, post: "" }, custom: false, x, y: node.y };
  selection = { model: "event", kind: "node", key: failed.key };
  change(() => {
    nodes.push(failed);
    for (const agent of drawn.agents) setArrow(drawn.event, agent, failed.key, failed.key, true);
  });
  views.event.fit();
}

// Every agent has a place in the network, and nobody else has.
function placeAgents() {
  const { network, agents } = drawn;
  network.nodes = network.nodes.filter(node => agents.includes(node.id));
  for (const id of agents) {
    if (network.nodes.some(node => node.id === id)) continue;
    let place;
    for (let i = 0; !place; i++) {   // a zigzag, so that arrows do not run through agents
      const spot = { x: i * 80, y: i % 2 ? 0 : 110 };
      if (network.nodes.every(n => Math.hypot(n.x - spot.x, n.y - spot.y) > 75)) place = spot;
    }
    network.nodes.push(agentNode(id, place));
  }
}

function agentNode(id, { x, y }) { return { key: `n${nextKey++}`, id, text: id, agent: true, x, y }; }

function deleteSelected() {
  if (!selection) return;
  const { model: name, kind, key, from, to } = selection;
  const model = drawn[name];
  if (name === "network" && kind === "node") {
    say("To remove an agent, press × next to its name at the top.");
    return;
  }
  if (name === "network") {
    // A two-headed arrow is one line on the screen, so it goes as a whole.
    const { arrows } = views.network.model, look = (a, b) => arrows.find(x => x.from === a && x.to === b)?.agent;
    change(() => {
      if (look(from, to) === look(to, from)) setAccess(to, from, false);
      setAccess(from, to, false);
      selection = null;
    });
    return;
  }
  change(() => {
    if (kind === "node") {
      model.nodes = model.nodes.filter(node => node.key !== key);
      model.arrows = model.arrows.filter(a => a.from !== key && a.to !== key);
      if (model.actual === key) model.actual = null;
    } else {
      // A two-headed arrow is one line on the screen, so it goes as a whole.
      const twoWay = String(agentsOf(model, drawn.agents, from, to)) === String(agentsOf(model, drawn.agents, to, from));
      model.arrows = model.arrows.filter(a => !(a.from === from && a.to === to)
        && !(twoWay && a.from === to && a.to === from));
    }
    selection = null;
  });
}

function addAllLoops(name) {
  change(() => {
    for (const node of drawn[name].nodes) {
      for (const agent of drawn.agents) setArrow(drawn[name], agent, node.key, node.key, true);
    }
  });
}

function alignModel(name) {
  // The result is not part of what Undo remembers, just as when you drag in it.
  if (name === "result" || name === "newNetwork") views[name].align();
  else change(() => views[name].align());
}

// --- Showing everything ----------------------------------------------------

function showAll({ keepDetails = false } = {}) {
  placeAgents();
  if (drawn.network.on) sortLetters(drawn.epistemic.nodes, drawn.agents);
  writeConditions();
  if (!drawn.epistemic.nodes.some(node => node.key === shownWorld)) shownWorld = null;
  const network = networkModel(drawn.network.nodes, networkWorlds());
  // After Undo the selected thing may be gone.
  if (selection) {
    const { model: name, kind, key, from, to } = selection;
    const exists = kind === "node" ? drawn[name].nodes.some(node => node.key === key)
      : (name === "network" ? network : drawn[name]).arrows.some(a => (a.from === from && a.to === to) || (a.from === to && a.to === from));
    if (!exists) { selection = null; keepDetails = false; }
  }
  showCheck("epistemic");
  for (const name of ["epistemic", "event", "network"]) {
    const [model, agents] = name === "network" ? [network, LOOKS] : [drawn[name], drawn.agents];
    if (name === "epistemic") views[name].shown = drawn.network.on && shownWorld ? new Set([shownWorld]) : null;
    views[name].show(model, agents, selection?.model === name ? selection : null);
    if (!keepDetails || (name === "network" && selection?.model !== "network")) showDetails(name);
  }
  showConditions();
  if (!keepDetails) showAgents();
  showNetworkMode();
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  showExportButtons();
  showResultText();
}

// Show or hide the two network windows. This changes the size of the others.
function showNetworkMode() {
  const { on, rule, mutual } = drawn.network;
  $("rule").value = rule;
  $("rule-choice").hidden = !on;
  $("mutual").value = mutual;
  $("mutual-choice").hidden = !on || rule !== "steal";
  const world = drawn.epistemic.nodes.find(node => node.key === shownWorld);
  networkTitle("network", "Network", world && [" in ", ...nameTag(world.id)]);
  if (on === document.body.classList.contains("with-network")) return;
  document.body.classList.toggle("with-network", on);
  $("network-on").checked = on;
  $("network").hidden = $("newNetwork").hidden = !on;
  Object.values(views).forEach(view => view.fit());
}

function networkTitle(name, title, place) {
  document.querySelector(`#${name} h2`).replaceChildren(title, ...(place || [" in all worlds"]));
  document.querySelector(`#${name} [data-do=all-worlds]`).hidden = !place;
}

function collapse(name) {
  const button = document.querySelector(`#${name} [data-do=collapse]`);
  const closed = $(name).classList.toggle("collapsed");
  button.textContent = closed ? "Expand" : "Collapse";
  button.setAttribute("aria-expanded", !closed);
  views[name].fit();
  views[name === "network" ? "epistemic" : "result"].fit();   // it may have more room now
}

function make(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children);
  return element;
}

function tick(text, checked, action, className = "name") {
  const box = make("input", { type: "checkbox", checked });
  box.addEventListener("change", () => action(box.checked));
  return make("label", {}, box, make("span", { className }, text));
}

function showAgents() {
  $("agents").replaceChildren(...drawn.agents.map(agent => {
    const remove = make("button", { textContent: "×", title: `Remove agent ${agent} and its arrows` });
    remove.setAttribute("aria-label", remove.title);
    remove.addEventListener("click", () => change(() => {
      drawn.agents = drawn.agents.filter(other => other !== agent);
      penAgents.delete(agent);
      for (const model of [drawn.epistemic, drawn.event]) {
        model.arrows = model.arrows.filter(arrow => arrow.agent !== agent);
      }
    }));
    return make("span", { className: "agent" }, agent, remove);
  }));
}

// The name of a world or event, with the 1 of w_1 as a lower index.
function nameTag(id) {
  return nameParts(id).flatMap(({ text, index }) =>
    index ? [text, make("sub", {}, index)] : [text]);
}

function showDetails(name) {
  const box = document.querySelector(`#${name} .details`);
  if (name === "network") box.replaceChildren(...networkDetails());
  else if (selection?.model !== name) box.replaceChildren(...helpFor(name));
  else if (selection.kind === "node") box.replaceChildren(...nodeDetails(name));
  else box.replaceChildren(...arrowDetails(name));
}

function helpFor(name) {
  const { node } = KINDS[name];
  const pen = make("div", { className: "row" }, make("span", { className: "label" }, "New arrows"),
    ...drawn.agents.map(agent => tick(agent, penAgents.has(agent), on => {
      if (on) penAgents.add(agent); else penAgents.delete(agent);
      showAll();
    })),
    tick("both ways", bothWays, on => { bothWays = on; showAll(); }, ""));
  const help = make("ul", { className: "hint" },
    make("li", {}, `Double-click an empty spot to add ${node === "event" ? "an event" : "a world"}.`),
    ...TOOL.arrowHelp(node === "event" ? "an event" : "a world").map(text => make("li", {}, text)),
    make("li", {}, "Click something to edit it. Press Delete to remove it."));
  return [pen, help];
}

function field(label, value, action, extra = {}) {
  const input = make("input", { value, autocomplete: "off", spellcheck: false, ...extra });
  input.addEventListener("input", () => action(input.value));
  return make("label", { className: "field" }, make("span", { className: "label" }, label), colourful(input));
}

// An input cannot have words in another colour. So as soon as it contains a
// network proposition, its text becomes invisible and a copy behind it, with
// aNb in blue, is seen instead.
function colourful(input) {
  if (!TOOL.network) return input;
  const line = make("span"), copy = make("span", { className: "copy" }, line);
  copy.setAttribute("aria-hidden", true);
  const box = make("span", { className: "typed" }, copy, input);
  const follow = () => { line.scrollLeft = input.scrollLeft; };
  input.colour = () => {
    const parts = accessParts(input.value, drawn.agents), some = parts.some(part => part.access);
    box.classList.toggle("coloured", some);
    line.replaceChildren(...(some ? parts : []).map(({ text, access }) => make("span", { className: access ? "access" : "" }, text)));
    follow();
  };
  input.addEventListener("input", input.colour);
  for (const name of ["scroll", "input", "keydown", "keyup", "pointerdown", "pointermove", "pointerup", "focus", "blur", "select"]) {
    input.addEventListener(name, () => requestAnimationFrame(follow));
  }
  input.colour();
  return box;
}

function deleteButton(what) {
  const button = make("button", { textContent: `Delete ${what}`, className: "grow" });
  button.addEventListener("click", deleteSelected);
  return button;
}

function nodeDetails(name) {
  const model = drawn[name], { node: word } = KINDS[name];
  const node = model.nodes.find(n => n.key === selection.key);
  const error = make("p", { className: "error" });
  const type = (key, value) => change(() => { node[key] = value; }, { typing: `${node.key} ${key}`, keepDetails: true });

  const nameField = field("Name", node.id, value => {
    type("id", value.trim());
    showNameError();
  }, { title: "Type w_1 for w with a lower 1" });
  const showNameError = () => {
    error.textContent = !node.id ? `Give this ${word} a name.`
      : model.nodes.some(n => n !== node && n.id === node.id) ? `Another ${word} is also called ${node.id}.` : "";
  };

  const condition = (key, value) => {
    change(() => editCondition(node, key, value), { typing: `${node.key} ${key}`, keepDetails: true });
    checkFormula(node, error);
  };

  const { on } = drawn.network;
  const textField = name === "event"
    ? field("Precondition", node.text, value => condition("text", value),
            { placeholder: "true", title: TOOL.formulaHelp })
    : field("True letters", [node.text, on ? node.access.join(", ") : ""].filter(Boolean).join(", "), value => {
        // showAll() moves the network propositions to node.access.
        change(() => { node.text = splitLetters(value).join(", "); if (on) node.access = []; },
               { typing: `${node.key} text`, keepDetails: true });
        showLetterError(value);
      }, { placeholder: "p, q" });
  const showLetterError = value => { error.textContent = letterError(splitLetters(value)); };
  const readingField = name === "event" && TOOL.readings
    ? [field("Reading", node.reads, value => { type("reads", value); checkFormula(node, error); },
             { placeholder: "nobody reads", title: TOOL.readingHelp })]
    : [];
  const postField = name === "event" && TOOL.postconditions
    ? [field("Postcondition", node.post, value => condition("post", value),
             { placeholder: "no fact changes", title: TOOL.postHelp })]
    : [];
  textField.querySelector("input").dataset.main = "";
  if (name === "event") {
    for (const [[box], key] of [[[textField], "text"], [postField, "post"]]) if (box) box.querySelector("input").dataset.shows = key;
  }
  const note = name === "event" && TOOL.network ? [make("p", { className: "hint note", id: "conditions" })] : [];
  if (name === "event") checkFormula(node, error); else showNameError();

  return [textField, ...readingField, ...postField, error, ...note,
    make("div", { className: "row" }, nameField,
      tick(`Actual ${word}`, model.actual === node.key,
        on => change(() => { model.actual = on ? node.key : null; }, { keepDetails: true }), ""),
      deleteButton(word))];
}

// Keeps the fields of the selected event up to date with the generated conditions,
// and tells where they come from.
function showConditions() {
  const node = selection?.model === "event" && drawn.event.nodes.find(n => n.key === selection.key);
  const note = $("conditions");
  if (!node || !note) return;
  for (const input of document.querySelectorAll("#event [data-shows]")) {
    const value = node[input.dataset.shows];
    if (input === document.activeElement) continue;
    if (input.value !== value) input.value = value;
    input.colour();
  }
  const { pre } = conditionsOf(node) ?? NOTHING;
  note.hidden = !drawn.network.on || (!pre && !node.custom);
  const button = (text, title, action) => {
    const element = make("button", { textContent: text, title });
    element.addEventListener("click", action);
    return element;
  };
  note.replaceChildren(
    node.custom ? "Edited by hand, so the reading and the rule no longer change the conditions."
      : "The blue conditions come from the reading.",
    ...(node.custom ? [button("Generate again", "Replace your changes by the conditions that belong to the reading",
      () => change(() => { node.custom = false; }))] : []),
    ...(pre ? [button("Add “hack failed” event", `Add an event for the worlds without this access (${failure(pre)}), in which nothing is read`,
      () => addFailedHack(node))] : []));
}

function arrowDetails(name) {
  const model = drawn[name], { from, to } = selection;
  const id = key => model.nodes.find(node => node.key === key).id;
  const row = (start, end) => make("div", { className: "row" },
    make("span", { className: "name" }, ...nameTag(id(start)), " → ", ...nameTag(id(end))),
    ...drawn.agents.map(agent => tick(agent, agentsOf(model, drawn.agents, start, end).includes(agent),
      on => change(() => setArrow(model, agent, start, end, on), { keepDetails: true }))));
  return [
    make("p", { className: "hint" }, "Tick the agents that have this arrow."),
    row(from, to),
    ...(from === to ? [] : [row(to, from)]),
    make("div", { className: "row" }, deleteButton("arrow")),
  ];
}

function networkDetails() {
  const { nodes } = drawn.network;
  const id = key => nodes.find(node => node.key === key).id;
  const access = (from, to, text) => {
    const now = hasAccess(from, to);
    const label = tick(text, now === true, on => change(() => setAccess(from, to, on), { keepDetails: true }));
    label.firstChild.indeterminate = now === null;
    label.firstChild.disabled = !networkWorlds().length;
    if (now === null) label.title = "In some worlds. Click to choose all or none.";
    return label;
  };
  const place = shownWorld ? "in this world" : "in all worlds";
  if (selection?.model !== "network") {
    const unsure = unsureOfOwnAccess(drawn.epistemic, drawn.agents);
    return [
      ...(unsure ? [make("p", { className: "warning" }, ...unsureText(unsure))] : []),
      make("ul", { className: "hint" },
        make("li", {}, shownWorld ? "This is the network of the selected world. Click an empty spot in the model to see all worlds."
          : "Solid: access in all worlds. Dashed: only in some. Click a world to see its own network."),
        make("li", {}, `Drag the blue dot of an agent to another agent to give it access ${place}.`),
        make("li", {}, "Scroll to move this column. Hold Ctrl and scroll to zoom."))];
  }
  if (selection.kind === "node") {
    const { key } = selection;
    return [make("div", { className: "row" },
      make("span", { className: "name" }, id(key)), make("span", { className: "label" }, `has access ${place} to`),
      ...nodes.filter(node => node.key !== key).map(node => access(key, node.key, node.id)))];
  }
  const { from, to } = selection;
  return [make("p", { className: "hint" }, `Access ${place}:`), make("div", { className: "row" },
    access(from, to, letter(id(from), id(to))),
    access(to, from, letter(id(to), id(from))),
    deleteButton("arrow"))];
}

function unsureText({ agent, name, from, to }) {
  return [`Agent ${agent} does not know its own access: it has an arrow from `, ...nameTag(from), " to ", ...nameTag(to), ", but ",
          make("span", { className: "access" }, name), " is true in only one of them. This is allowed."];
}

function focusText(name) {
  const input = document.querySelector(`#${name} .details [data-main]`);
  input?.focus();
  input?.select();
}

function say(text) {
  $("message").textContent = text;
  $("message").hidden = !text;
}

// --- Talking to the Python program -----------------------------------------

async function ask(address, data) {
  let reply;
  try {
    reply = await fetch(address, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
    });
  } catch {
    const problem = new Error(`The Python program is not running. Start it again with  ${TOOL.command}  and then try again.`);
    throw Object.assign(problem, { stopped: true });
  }
  const answer = await reply.json();
  if (!reply.ok) throw new Error(answer.error);
  return answer;
}

let checkTimer;
function checkFormula(node, error) {
  clearTimeout(checkTimer);
  checkTimer = setTimeout(async () => {
    const { text: formula, reads: reading, post } = node;
    let message = "";
    try { await ask("/check", { formula, reading, post, agents: drawn.agents, network: drawn.network.on }); } catch (problem) { message = problem.message; }
    if (formula === node.text && reading === node.reads && post === node.post) error.textContent = message;
  }, 250);
}

function splitLetters(text) { return text.split(/[\s,]+/).filter(Boolean); }

// From the drawing to the JSON format of the engine. x and y are extra; the
// engine ignores them, and they let a saved file keep its layout.
function toEngine(name, model = drawn[name], agents = drawn.agents, withAccess = drawn.network.on) {
  const { nodes, field: textKey } = KINDS[name];
  const id = new Map(model.nodes.map(node => [node.key, node.id]));
  return {
    agents,
    [nodes]: model.nodes.map(node => ({
      id: node.id,
      [textKey]: name === "event" ? node.text : [...splitLetters(node.text), ...(withAccess ? node.access : [])],
      ...(name === "event" && TOOL.readings ? { reads: node.reads } : {}),
      ...(name === "event" && TOOL.postconditions ? { post: node.post } : {}),
      // The engine does not need these. They separate what was typed from what was generated.
      ...(name === "event" && (node.custom || node.own.text !== node.text || node.own.post !== node.post)
        ? { own: { pre: node.own.text, post: node.own.post }, ...(node.custom ? { custom: true } : {}) } : {}),
      x: Math.round(node.x), y: Math.round(node.y),
    })),
    arrows: model.arrows.map(({ agent, from, to }) => ({ agent, from: id.get(from), to: id.get(to) })),
    actual: id.get(model.actual) ?? null,
  };
}

// ... and back.
function fromEngine(data, name) {
  const { nodes, field: textKey } = KINDS[name];
  const keys = new Map();
  const model = emptyModel();
  data[nodes].forEach((node, i) => {
    const key = `n${nextKey++}`;
    keys.set(node.id, key);
    model.nodes.push({
      key, id: String(node.id),
      text: name === "event" ? String(node[textKey]) : node[textKey].join(", "),
      reads: String(node.reads ?? ""),
      post: String(node.post ?? ""),
      ...(node.event === undefined ? {} : { event: node.event }),   // only in a result
      ...(name === "event" ? { own: { text: String(node.own?.pre ?? node.pre), post: String(node.own?.post ?? node.post ?? "") },
                               custom: node.custom === true } : { access: [] }),
      x: Number.isFinite(node.x) ? node.x : (i % 3) * 150,
      y: Number.isFinite(node.y) ? node.y : Math.floor(i / 3) * 150,
    });
  });
  model.arrows = data.arrows.map(({ agent, from, to }) => {
    if (!keys.has(from) || !keys.has(to)) throw new Error("an arrow starts or ends nowhere");
    return { agent, from: keys.get(from), to: keys.get(to) };
  });
  model.actual = keys.get(data.actual) ?? null;
  return model;
}

// The network in a file: the places of the agents and the rule. The access is
// among the true letters of the worlds.
function networkToEngine({ nodes, rule, mutual }) {
  return { rule, mutual, agents: nodes.map(node => ({ id: node.id, x: Math.round(node.x), y: Math.round(node.y) })) };
}

function networkFromEngine(data, on) {
  const network = emptyNetwork(on, data);
  for (const name of ["rule", "mutual"]) {
    if (![...$(name).options].some(option => option.value === network[name])) throw new Error(`unknown ${name}`);
  }
  network.nodes = (data.agents ?? []).map(agent => agentNode(String(agent.id), agent));
  return network;
}

// The epistemic model, with its network if there is one.
function firstModel() {
  const model = toEngine("epistemic");
  return drawn.network.on ? { ...model, network: networkToEngine(drawn.network) } : model;
}

// What the result depends on: everything except the positions.
function meaning() {
  return withoutPlaces([firstModel(), toEngine("event")]);
}

function withoutPlaces(models) {
  return JSON.stringify(models, (key, value) => key === "x" || key === "y" ? undefined : value);
}

let updateError = "";

async function computeUpdate() {
  drawn.event.nodes.forEach(conditionsOf);       // wait for conditions that are still being written
  await Promise.all(written.values());
  writeConditions();
  const epistemic = firstModel(), event = toEngine("event"), before = meaning();
  try {
    const { model, blocked } = await ask("/update", { [TOOL.key]: epistemic, event });
    arrange(model, epistemic, event);
    result = { agents: model.agents, model: fromEngine(model, "epistemic") };
    shownNew = null;
    // Each new world remembers the network of the world it comes from.
    const old = new Map(drawn.epistemic.nodes.map(node => [node.id, node.access]));
    model.worlds.forEach((world, i) => { result.model.nodes[i].access = [...old.get(world.world) ?? []]; });
    if (model.network) {
      result.network = networkFromEngine(epistemic.network, true);
      for (const node of result.model.nodes) Object.assign(node, { before: node.access, access: [] });
      sortLetters(result.model.nodes, result.agents);
    }
    if (TOOL.bundles) result.bundles = bundleByEvent(result.model, event.events, model.bundle_arrows);
    resultOf = before;
    updateError = "";
  } catch (problem) {
    result = null;
    updateError = problem.message;
  }
  showResult();
  showExportButtons();
  showResultText();
}

// Show the new network of one world, or of all worlds in one bundle.
function showNewNetworkOf(key) {
  if (!result?.network) return;
  const world = result.model.nodes.find(node => node.key === key);
  const bundle = result.bundles?.nodes.find(node => node.key === key);
  shownNew = world ? { name: world.id, keys: new Set([key]) }
    : bundle ? { name: bundle.id, bundle: true, keys: new Set(bundle.inner.nodes.map(node => node.key)) } : null;
  showNewNetwork();
  showResultText();
}

function newWorlds() {
  return result.model.nodes.filter(node => !shownNew || shownNew.keys.has(node.key));
}

function showNewNetwork() {
  const network = result?.network && networkModel(result.network.nodes, newWorlds());
  views.newNetwork.show(network ?? { ...emptyModel(), network: true }, LOOKS);
  views.result.shown = shownNew?.keys ?? null;
  views.result.draw();
  networkTitle("newNetwork", "New network",
    shownNew && [shownNew.bundle ? " after event " : " in ", ...nameTag(shownNew.name)]);
}

function showResult() {
  showNewNetwork();
  views.newNetwork.fit();
  const shown = bundled ? result?.bundles : result?.model;
  showCheck("result");
  views.result.show(shown ?? emptyModel(), result?.agents ?? []);
  views.result.fit();
}

// Place the new worlds as on p. 28: one copy of the epistemic model per event,
// the actual event first. The copies go below each other or side by side,
// whichever can be shown larger.
function arrange(model, epistemic, event) {
  const xs = epistemic.worlds.map(w => w.x), ys = epistemic.worlds.map(w => w.y);
  const width = Math.max(...xs) - Math.min(...xs), height = Math.max(...ys) - Math.min(...ys);
  const more = event.events.length - 1;
  const fits = (w, h) => Math.min(500 / (w + 150), 400 / (h + 150));
  const stacked = fits(width, height + more * (height + 150))
               >= fits(width + more * (width + 150), height);
  const events = [...event.events].sort((e, f) => (f.id === event.actual) - (e.id === event.actual));
  const places = new Map();
  events.forEach((e, i) => {
    for (const w of epistemic.worlds) {
      places.set(`(${w.id},${e.id})`, stacked ? { x: w.x, y: w.y + i * (height + 150) }
                                              : { x: w.x + i * (width + 150), y: w.y });
    }
  });
  const taken = new Set();
  for (const world of model.worlds) {
    // The engine adds ' to a name that would otherwise occur twice.
    const place = { ...(places.get(world.id.replace(/'+$/, "")) ?? { x: 0, y: 0 }) };
    while (taken.has(`${place.x} ${place.y}`)) place.x += 90;
    taken.add(`${place.x} ${place.y}`);
    Object.assign(world, place);
  }
}

// Which access is new or lost in the worlds that are shown: "a to b (in some worlds)".
function networkChanges() {
  const worlds = newWorlds(), { nodes } = result.network;
  const pairs = nodes.flatMap(a => nodes.map(b => [a.id, b.id]));
  const list = (now, then) => pairs.flatMap(([a, b]) => {
    const name = letter(a, b), count = worlds.filter(w => w[now].includes(name) && !w[then].includes(name)).length;
    return count ? [`${a} to ${b}${count < worlds.length ? " (in some worlds)" : ""}`] : [];
  }).join(", ");
  const gained = list("access", "before"), lost = list("before", "access");
  return `${gained ? `New access, in green: ${gained}.` : "No agent gained access to another agent."}${lost ? ` Lost access: ${lost}.` : ""}`;
}

function showResultText() {
  const outdated = result && resultOf !== meaning();
  const unsure = result?.network && !outdated && unsureOfOwnAccess(result.model, result.agents);
  $("network-text").textContent = !result?.network ? "The network after the event appears here."
    : outdated ? "You changed the models after this network was computed." : networkChanges();
  $("network-help").hidden = !result?.network || outdated;
  $("network-warning").hidden = !unsure;
  $("network-warning").replaceChildren(...(unsure ? unsureText(unsure) : []));
  const text = $("result-text");
  text.className = updateError ? "error" : "hint";
  $("reuse").hidden = !result;
  if (updateError) {
    text.textContent = updateError;
  } else if (!result) {
    text.textContent = `Press the button to compute the update. The ${TOOL.newModel} appears here.`;
  } else if (outdated) {
    text.textContent = "You changed the models after this result was computed. Press the button again to renew it.";
  } else {
    const count = result.model.nodes.length;
    const chosen = [["actual world", drawn.epistemic], ["actual event", drawn.event]]
      .filter(([, model]) => model.actual).map(([word]) => word);
    const noActual = chosen.length === 1 ? ` There is no actual world here, because you only chose an ${chosen[0]}.` : "";
    if (bundled) {
      const bundles = result.bundles.nodes.length;
      const reading = drawn.event.nodes.some(node => node.reads.trim());
      text.textContent = `${count} ${count === 1 ? "world" : "worlds"} in ${bundles} ${bundles === 1 ? "bundle" : "bundles"}. `
        + "Click a bundle to open or close it, or drag it. "
        + (TOOL.bundleNote || "An arrow of agent a from bundle e to bundle f stands for all "
          + "arrows from (w,e) to (v,f) where a had an arrow from w to v before the update"
          + (reading ? `, and so did everyone a reads in e.` : "."))
        + noActual;
      return;
    }
    text.textContent = `${count} ${count === 1 ? "world" : "worlds"}. You can drag them to rearrange the drawing.${TOOL.resultNote}${noActual}`;
  }
}

// --- The model checker -----------------------------------------------------
// In the windows with an epistemic model: a button that opens a field for a
// sentence, and colours the worlds where it is true or false.

const checkers = {};                 // window -> { entry, input, message, last }

function addChecker(name) {
  const toggle = make("button", { type: "button", className: "toggle", textContent: "✓", title: "Model checker" });
  toggle.setAttribute("aria-label", "Model checker");
  toggle.setAttribute("aria-expanded", false);
  const input = make("input", { placeholder: "K_a p and not q", title: TOOL.formulaHelp, autocomplete: "off", spellcheck: false });
  input.setAttribute("aria-label", "Sentence to check");
  const entry = make("div", { className: "entry", hidden: true }, colourful(input), make("button", {}, "Check"));
  const message = make("p");
  message.setAttribute("role", "status");
  const form = make("form", {}, toggle, entry);
  document.querySelector(`#${name} .canvas`).prepend(make("div", { className: "checker" }, form, message));
  checkers[name] = { entry, input, message, last: null };
  views[name].top = 36;

  toggle.addEventListener("click", () => {
    entry.hidden = !entry.hidden;
    toggle.setAttribute("aria-expanded", !entry.hidden);
    if (entry.hidden) { checkers[name].last = null; redrawCheck(name); }   // closing removes the colours
    else input.focus();
  });
  form.addEventListener("submit", event => { event.preventDefault(); checkSentence(name); });
}

// The model in this window in the format of the engine, or null.
function modelIn(name) {
  const network = name === "epistemic" ? drawn.network.on : Boolean(result?.network);
  const model = name === "epistemic" ? toEngine("epistemic")
    : result && toEngine("epistemic", result.model, result.agents, network);
  return model && network ? { ...model, network: {} } : model;
}

async function checkSentence(name) {
  const checker = checkers[name], sentence = checker.input.value, model = modelIn(name);
  const last = checker.last = { of: withoutPlaces(model), marks: null, error: "", text: "" };
  if (!model) last.error = "There is no result yet. Compute the update first.";
  else if (!sentence.trim()) last.error = "Type a sentence first.";
  else {
    try {
      const { worlds } = await ask("/model-check", { sentence, model });
      last.marks = new Map(model.worlds.map(({ id }) => [id, worlds.includes(id)]));
      last.text = `True in ${worlds.length} of ${model.worlds.length} ${model.worlds.length === 1 ? "world" : "worlds"}`
        + (model.actual === null ? "." : `, and ${last.marks.get(model.actual) ? "true" : "false"} at the actual world.`);
    } catch (problem) {
      last.error = problem.message;
    }
  }
  // Meanwhile another check may have started, or the field may be closed.
  if (checker.last === last) redrawCheck(name);
}

// Colours only count for the model that was checked. Moving worlds is fine.
function showCheck(name) {
  if (!checkers[name]) return;
  const { last, message } = checkers[name];
  const current = last && last.of === withoutPlaces(modelIn(name));
  views[name].marks = current ? last.marks : null;
  message.className = current && last.error ? "error" : "hint";
  message.textContent = current ? last.error || last.text
    : last?.marks ? "The model has changed. Press Check again." : "";
}

function redrawCheck(name) {
  showCheck(name);
  views[name].draw();
}

// --- Files -----------------------------------------------------------------

// A network that is switched off is not part of the model, but it is kept.
function toFile() {
  const { on, rule } = drawn.network, { nodes } = drawn.epistemic;
  const access = Object.fromEntries(nodes.filter(node => node.access.length).map(node => [node.id, node.access]));
  return { [TOOL.key]: firstModel(), event: toEngine("event"),
           ...(!on && (Object.keys(access).length || rule !== "copy") ? { network: { ...networkToEngine(drawn.network), access } } : {}) };
}

function fromFile(file) {
  const data = { epistemic: file[TOOL.key], event: file.event };
  const network = data.epistemic.network ?? file.network;
  const next = {
    agents: [...new Set([...data.epistemic.agents, ...data.event.agents])].map(String),
    epistemic: fromEngine(data.epistemic, "epistemic"),
    event: fromEngine(data.event, "event"),
    network: TOOL.network && network ? networkFromEngine(network, Boolean(data.epistemic.network)) : emptyNetwork(),
  };
  for (const node of next.epistemic.nodes) {
    // Files from before the network was stored in the worlds have arrows: the same in every world.
    node.access = network && TOOL.network ? [...(network.arrows ?? []).map(({ from, to }) => letter(from, to)),
                                            ...(network.access?.[node.id] ?? [])] : [];
  }
  drawn = next;
  selection = shownWorld = null;
  penAgents = new Set(drawn.agents);
}

function replaceAll(data) {
  change(() => fromFile(data));
  views.epistemic.fit();
  fitEvents();
  views.network.fit();
}

async function openFile(file) {
  try {
    replaceAll(JSON.parse(await file.text()));
    say("");
  } catch {
    past.pop();                      // nothing changed, so nothing to undo
    showAll();
    say(`${file.name} is not a file saved by this editor.`);
  }
}

function download(content, type, fileName) {
  const link = make("a", { href: URL.createObjectURL(new Blob([content], { type })), download: fileName });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function saveFile() {
  download(JSON.stringify(toFile(), null, 2), "application/json", TOOL.fileName);
}

// --- PNG and TikZ, for each window ---------------------------

const EXPORT_NAMES = { epistemic: TOOL.imageName, event: "event-model", result: "updated-model",
                       network: "network", newNetwork: "updated-network" };
let tikzName = "";

function showExportButtons() {
  for (const [name, view] of Object.entries(views)) {
    for (const button of document.querySelectorAll(`#${name} .export button`)) {
      button.disabled = !view.model.nodes.length;
    }
  }
}

async function savePng(name) {
  try {
    download(await toPng(views[name]), "image/png", `${EXPORT_NAMES[name]}.png`);
    say("");
  } catch (problem) {
    say(`The image could not be made (${problem.message}). You can still use the TikZ code.`);
  }
}

function showTikz(name) {
  tikzName = EXPORT_NAMES[name];
  const code = toTikz(views[name]);
  $("tikz-code").value = code;
  $("tikz-symbols").hidden = !code.includes("amssymb");
  $("tikz-message").textContent = "";
  $("tikz").showModal();
  $("tikz-code").scrollTop = 0;
}

async function copyTikz() {
  try {
    await navigator.clipboard.writeText($("tikz-code").value);
    $("tikz-message").textContent = "Copied.";
  } catch {
    $("tikz-code").select();
    $("tikz-message").textContent = "Press Ctrl+C to copy the selected code.";
  }
}

// --- Buttons and keys ------------------------------------------------------

document.title = document.querySelector("h1").textContent = TOOL.title;
document.querySelector("#epistemic h2").textContent = TOOL.modelName;
$("update").textContent = TOOL.button;
$("reuse").textContent = TOOL.reuse;

for (const name of ["epistemic", "event"]) {
  document.querySelector(`#${name} [data-do=add]`).addEventListener("click", () => addNode(name, views[name].freePlace()));
  const loops = document.querySelector(`#${name} [data-do=loops]`);
  loops.addEventListener("click", () => addAllLoops(name));
  loops.hidden = !TOOL.loops;
}
for (const name of Object.keys(views)) {
  document.querySelector(`#${name} [data-do=align]`).addEventListener("click", () => alignModel(name));
  document.querySelector(`#${name} [data-do=png]`).addEventListener("click", () => savePng(name));
  document.querySelector(`#${name} [data-do=tikz]`).addEventListener("click", () => showTikz(name));
}
$("tikz-copy").addEventListener("click", copyTikz);
$("tikz-save").addEventListener("click", () => download($("tikz-code").value, "text/x-tex", `${tikzName}.tex`));
$("tikz-close").addEventListener("click", () => $("tikz").close());
for (const name of ["network", "newNetwork"]) {
  document.querySelector(`#${name} [data-do=collapse]`).addEventListener("click", () => collapse(name));
  document.querySelector(`#${name} [data-do=all-worlds]`).addEventListener("click", () => {
    if (name === "newNetwork") { showNewNetworkOf(null); return; }
    shownWorld = null;
    select(null);
  });
}
if (TOOL.checker) for (const name of ["epistemic", "result"]) addChecker(name);
$("generate").hidden = !TOOL.generate;
function openGenerate(open) {
  $("generate-form").hidden = !open;
  $("generate").setAttribute("aria-expanded", open);
  $("generate-error").textContent = "";
  views.epistemic.fit();             // the drawing area has another height now
  if (open) $("generate-letters").select();
}
document.querySelector("#generate-form label").after(colourful($("generate-letters")));
$("generate").addEventListener("click", () => openGenerate($("generate-form").hidden));
$("generate-letters").addEventListener("input", () => { $("generate-error").textContent = ""; });
$("generate-form").addEventListener("submit", event => {
  event.preventDefault();
  const error = generateWorlds($("generate-letters").value);
  if (error) $("generate-error").textContent = error; else openGenerate(false);
});
$("network-switch").hidden = !TOOL.network;
$("network-on").checked = false;
$("network-on").addEventListener("change", () => {
  if (selection?.model === "network") selection = null;
  change(() => { drawn.network.on = $("network-on").checked; });
});
for (const name of ["rule", "mutual"]) {
  $(name).addEventListener("change", () => change(() => { drawn.network[name] = $(name).value; }));
}
$("bundle-switch").hidden = !TOOL.bundles;
$("bundle").checked = false;         // Firefox remembers it when the page is reloaded
$("bundle").addEventListener("change", () => {
  bundled = $("bundle").checked;
  showResult();
  showResultText();
});
$("update").addEventListener("click", computeUpdate);
$("reuse").addEventListener("click", () => {
  selection = shownWorld = null;
  change(() => { drawn.epistemic = structuredClone(result.model); drawn.agents = [...new Set([...result.agents, ...drawn.agents])];
    for (const node of drawn.epistemic.nodes) delete node.before;       // no longer new
    if (result.network) drawn.network = { ...structuredClone(result.network), rule: drawn.network.rule, mutual: drawn.network.mutual };
  });
  views.epistemic.fit();
  views.network.fit();
});
$("undo").addEventListener("click", () => travel(past, future));
$("redo").addEventListener("click", () => travel(future, past));
$("example").addEventListener("click", () =>
  replaceAll(drawn.network.on ? networkExample() : EXAMPLE));
$("new").addEventListener("click", () => change(() => {
  drawn = { agents: drawn.agents, epistemic: emptyModel(), event: emptyModel(),
            network: emptyNetwork(drawn.network.on, drawn.network) };
  selection = null;
}));
$("save").addEventListener("click", saveFile);
$("open").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", () => {
  if ($("file").files[0]) openFile($("file").files[0]);
  $("file").value = "";              // so the same file can be opened again
});
$("add-agent").addEventListener("submit", event => {
  event.preventDefault();
  const agent = $("new-agent").value.trim();
  if (!/^[\p{L}\p{N}_]+$/u.test(agent)) return say("An agent name can only have letters, digits and _.");
  if (drawn.agents.includes(agent)) return say(`There already is an agent ${agent}.`);
  say("");
  $("new-agent").value = "";
  penAgents.add(agent);
  change(() => { drawn.agents = [...drawn.agents, agent]; });
  views.network.fit();
});

document.addEventListener("keydown", event => {
  if ($("tikz").open) return;        // the keys belong to the window with the code
  const typing = event.target.matches("input:not([type=checkbox])");
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && !typing && (key === "z" || key === "y")) {
    event.preventDefault();
    if (key === "y" || event.shiftKey) travel(future, past); else travel(past, future);
  } else if (event.key === "Escape") {
    document.activeElement?.blur();
    shownWorld = null;
    select(null);
  } else if (event.key === "Enter" && typing && event.target.closest(".details")) {
    event.target.blur();
  } else if ((event.key === "Delete" || event.key === "Backspace") && !typing && selection) {
    event.preventDefault();
    deleteSelected();
  }
});

// --- Start: the last drawing, or the example the first time ----------------

try {
  fromFile(JSON.parse(localStorage.getItem(TOOL.storage)) ?? EXAMPLE);
} catch {
  fromFile(EXAMPLE);
}
showAll();
document.fonts.ready.then(() => {
  Object.values(views).forEach(view => view.fit());
  fitEvents();
});
