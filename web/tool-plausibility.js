// What is special about the plausibility tool. start_plausibility.py sends this
// file as /tool.js. The meaning of each line is explained in tool-epistemic.js.

export const TOOL = {
  title: "DEL plausibility update",
  modelName: "Plausibility model",
  button: "Compute action-priority update",
  reuse: "Use as the plausibility model",
  newModel: "new plausibility model",
  key: "plausibility",
  storage: "plausibility-gui",
  fileName: "plausibility-models.json",
  imageName: "plausibility-model",
  command: "py start_plausibility.py",
  loops: false,
  dashed: true,
  signs: "KMB□◇∗",
  formulaHelp: "For example: q, K_a p, B_a p, B_a^q p, D_a p, *_a p",
  readings: false,
  postconditions: false,
  bundles: true,
  bundleNote: "A one-way a-arrow from bundle e to bundle f means that a finds (v,f) strictly more plausible than (w,e) "
    + "whenever a’s arrows linked w and v before the update. If a has arrows both ways, the old order of w and v decides. "
    + "Implied arrows are not drawn.",
  network: false,
  checker: false,
  generate: false,
  handleHelp: "Drag to a node that is at least as plausible.",
  arrowHelp: node => [
    `Point at ${node} and drag its blue dot to one that is at least as plausible.`,
    "Loops and transitive arrows are implied."],
  resultNote: " Implied arrows are not drawn.",

  // Agent b lied that p (PDF p. 54, Figure 8). Then q is announced in a way that
  // can be revised later (p. 64, Figure 9).
  example: {
    plausibility: {
      agents: ["a", "b"],
      worlds: [{ id: "w1", true: ["q"], x: 0, y: 0 }, { id: "w2", true: [], x: 130, y: 0 },
               { id: "w3", true: ["p", "q"], x: 260, y: 0 }, { id: "w4", true: ["p"], x: 390, y: 0 }],
      arrows: "ab w1 w2, ab w2 w1, a w2 w3, ab w3 w4, ab w4 w3",
      actual: "w1",
    },
    event: {
      agents: ["a", "b"],
      events: [{ id: "f", pre: "not q", x: 0, y: 0 }, { id: "e", pre: "q", x: 150, y: 0 }],
      arrows: "ab f e",
      actual: "e",
    },
  },
};
