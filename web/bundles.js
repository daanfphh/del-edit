// "Bundle by event": shows an updated model as one bundle per event.
//
// The bundle of event e holds all worlds (w,e). A bundle is a node of a drawing
// like any other (see graph.js), with some extra fields:
//   inner   the model inside it; its places are measured from the bundle's middle
//   open    is the inner model shown at full size?
//   r       the radius of the circle
//
// One arrow from bundle e to bundle f for agent a stands for all a-arrows from
// a world (w,e) to a world (v,f). By the definition of the product update these
// are the pairs in which a had an arrow from w to v (for a reading action: a and
// everybody a reads), so the one arrow says it all.
//
// In the plausibility tool an arrow has another meaning, and many arrows are
// implied. There engine/plausibility.py (bundle_links) says which ones to draw.

const CLOSED = 50;                   // radius of a closed bundle ...
const CLOSED_MOST = 90;              // ... and of one with very many worlds
const DOT = 3.5;                     // radius of the dots in a closed bundle
const ROOM = 70;                     // between two bundles, for an arrow and its label

// model: the updated model, in which every node knows its event.
// events: [{ id, pre, reads, post, x, y }], as they were when it was computed.
// given: the arrows to draw, if the engine chose them: { inside: [{ agent, from, to }] }
// between names of worlds, and { between } the same between names of events.
export function bundleByEvent(model, events, given = null) {
  const bundles = [];
  const bundleOf = new Map();        // key of a world -> its bundle
  for (const event of events) {
    const worlds = model.nodes.filter(node => node.event === event.id);
    if (!worlds.length) continue;    // this event could not happen anywhere
    const bundle = {
      key: `event ${event.id}`, id: event.id, text: event.pre, reads: event.reads ?? "", post: event.post ?? "",
      x: 0, y: 0, open: false, r: CLOSED,
      inner: { nodes: worlds.map(world => ({ ...world })), arrows: [], actual: null },
    };
    center(bundle);
    Object.assign(bundle, { x: event.x, y: event.y });
    bundles.push(bundle);
    for (const world of worlds) bundleOf.set(world.key, bundle);
  }

  const arrows = new Map();
  const keyOf = new Map(model.nodes.map(node => [node.id, node.key]));
  const inside = given?.inside.map(({ agent, from, to }) => ({ agent, from: keyOf.get(from), to: keyOf.get(to) }));
  for (const arrow of inside ?? model.arrows) {
    const from = bundleOf.get(arrow.from), to = bundleOf.get(arrow.to);
    if (from === to) from.inner.arrows.push(arrow);
    else arrows.set(JSON.stringify([arrow.agent, from.key, to.key]), { agent: arrow.agent, from: from.key, to: to.key });
  }
  for (const { agent, from, to } of given?.between ?? []) {
    arrows.set(JSON.stringify([agent, from, to]), { agent, from: `event ${from}`, to: `event ${to}` });
  }
  const home = bundleOf.get(model.actual);
  if (home) home.inner.actual = model.actual;
  for (const bundle of bundles) bundle.r = closedRadius(bundle);
  separate(bundles);
  return { nodes: bundles, arrows: [...arrows.values()], actual: home?.key ?? null };
}

// Puts the middle of the circle in the middle of its worlds, without moving them.
export function center(bundle) {
  const { nodes } = bundle.inner;
  for (const axis of ["x", "y"]) {
    const places = nodes.map(node => node[axis]);
    const middle = (Math.min(...places) + Math.max(...places)) / 2;
    for (const node of nodes) node[axis] -= middle;
    bundle[axis] += middle;
  }
}

// --- Closed bundles --------------------------------------------------------

const reach = nodes => Math.max(...nodes.map(node => Math.hypot(node.x, node.y)));

// The part of the circle that the dots can use. Loops stick out further.
function margin({ inner }) {
  return DOT + (inner.arrows.some(({ from, to }) => from === to) ? 17 : 8);
}

// Large enough to keep the dots apart.
export function closedRadius(bundle) {
  const { nodes } = bundle.inner;
  let least = Infinity;
  nodes.forEach((a, i) => nodes.slice(0, i).forEach(b => {
    least = Math.min(least, Math.hypot(a.x - b.x, a.y - b.y));
  }));
  const needed = margin(bundle) + reach(nodes) * 5 * DOT / Math.max(least, 1);
  return Math.min(CLOSED_MOST, Math.max(CLOSED, needed));
}

// The small drawing in a closed bundle: { dots: [{ x, y }], edges: [[p, c, d, q]] },
// where each edge is a curve from p to q with control points c and d.
// `layout` is the layout of the inner model.
export function miniature(bundle, { nodes, straight, loops }) {
  const scale = (bundle.r - margin(bundle)) / Math.max(1, reach(bundle.inner.nodes));
  const small = Math.min(scale, 0.35);
  const at = ({ x, y }) => ({ x: x * small, y: y * small });
  const mix = (a, b) => ({ x: a.x + (b.x - a.x) * 2 / 3, y: a.y + (b.y - a.y) * 2 / 3 });
  const edges = straight.map(({ curve: { p, c, q } }) => [at(p), at(mix(p, c)), at(mix(q, c)), at(q)]);
  for (const { from, angle } of loops) {
    const middle = at(nodes.get(from));
    const control = side => ({ x: middle.x + 17 * Math.cos(angle + side), y: middle.y + 17 * Math.sin(angle + side) });
    edges.push([middle, control(-0.6), control(0.6), middle]);
  }
  return { dots: bundle.inner.nodes.map(at), radius: DOT, edges };
}

// --- Making room -----------------------------------------------------------

// Gives a bundle another radius. The others move as far as its edge moves.
export function resize(bundles, bundle, r) {
  const change = r - bundle.r;
  bundle.r = r;
  for (const other of bundles) {
    if (other === bundle) continue;
    const dx = other.x - bundle.x, dy = other.y - bundle.y, far = Math.hypot(dx, dy) || 1;
    const move = Math.max(change, 1 - far) / far;
    other.x += dx * move;
    other.y += dy * move;
  }
  separate(bundles, bundle);
}

// Pushes bundles apart that are too close. `fixed` stays where it is.
function separate(bundles, fixed = null) {
  for (let round = 0; round < 200; round++) {
    let changed = false;
    bundles.forEach((a, i) => bundles.slice(0, i).forEach(b => {
      let dx = a.x - b.x, dy = a.y - b.y;
      if (!dx && !dy) dx = 1;
      const far = Math.hypot(dx, dy), short = a.r + b.r + ROOM - far;
      if (short < 0.5) return;
      changed = true;
      const part = a === fixed ? 0 : b === fixed ? 1 : 0.5;
      a.x += dx / far * short * part;
      a.y += dy / far * short * part;
      b.x -= dx / far * short * (1 - part);
      b.y -= dy / far * short * (1 - part);
    }));
    if (!changed) return;
  }
}
