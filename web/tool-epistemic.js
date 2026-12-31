// What is special about the first tool. start.py sends this file as /tool.js.

export const TOOL = {
  title: "DEL product update",
  modelName: "Epistemic model",
  button: "Compute product update",
  reuse: "Use as the epistemic model",
  newModel: "new epistemic model",
  key: "epistemic",                  // name of the first model in saved files
  storage: "del-gui",
  fileName: "del-models.json",
  imageName: "epistemic-model",
  command: "py start.py",
  loops: true,                       // loops are drawn, not implied
  dashed: false,
  signs: "KM",                       // operators that are shown with a lower index
  formulaHelp: "For example: p and not q, K_a p, p -> q",
  readings: true,                    // events can have a reading action, such as (a:b)
  readingHelp: "For example: (a:b), ({a,b}:{c,d}), (a:b, c:d)",
  postconditions: true,              // events can change facts, such as q := not q
  postHelp: "For example: q := not q, p := K_a q",
  bundles: true,                     // the result can be shown as one bundle per event
  bundleNote: "",                    // what an arrow between bundles means, if not as in app.js
  network: true,                     // the switch for who has access to whom
  checker: true,                     // the button that shows where a sentence is true
  generate: true,                    // the button that makes a world for every combination of letters
  handleHelp: "Drag to another node to draw an arrow. Click for a loop.",
  arrowHelp: node => [
    `Point at ${node} and drag its blue dot to draw an arrow. Click the dot for a loop.`],
  resultNote: "",

  // The private announcement of p to agent a (PDF pp. 25 and 28).
  example: {
    epistemic: {
      agents: ["a", "b"],
      worlds: [{ id: "w", true: ["p", "q"], x: 0, y: 0 }, { id: "v", true: ["q"], x: 150, y: 0 }],
      arrows: "ab w w, ab w v, ab v w, ab v v",
      actual: "w",
    },
    event: {
      agents: ["a", "b"],
      events: [{ id: "f", pre: "true", x: 0, y: 0 }, { id: "e", pre: "p", x: 150, y: 0 }],
      arrows: "a e e, b e f, ab f f",
      actual: "e",
    },
  },

  // Shown by the Example button in network mode: c hacks b, who has access to a.
  networkExample: {
    epistemic: {
      agents: ["a", "b", "c"],
      worlds: [{ id: "w_1", true: ["p"], x: 0, y: 0 }, { id: "w_2", true: ["q"], x: 170, y: 0 },
               { id: "w_3", true: ["r"], x: 0, y: 170 }, { id: "w_4", true: ["s"], x: 170, y: 170 }],
      arrows: "abc w_1 w_1, abc w_2 w_2, abc w_3 w_3, abc w_4 w_4, a w_1 w_3, a w_3 w_1, a w_2 w_4, a w_4 w_2, "
        + "b w_1 w_4, b w_4 w_1, b w_2 w_3, b w_3 w_2, c w_1 w_2, c w_2 w_1, c w_3 w_4, c w_4 w_3",
      actual: "w_1",
      network: {
        agents: [{ id: "a", x: 0, y: 0 }, { id: "b", x: 130, y: 0 }, { id: "c", x: 130, y: 110 }],
        arrows: [{ from: "c", to: "b" }, { from: "b", to: "a" }],
      },
    },
    event: {
      agents: ["a", "b", "c"],
      events: [{ id: "e", pre: "true", reads: "(c:b)", x: 0, y: 0 }],
      arrows: "abc e e",
      actual: "e",
    },
  },
};
