// Moves nodes to nearby points of a square grid, so that the drawing looks even.
//
// Snapping to one fixed grid is not enough: it can put a node that hung nicely
// between two others above one of them. So this tries many grid sizes, gives
// each outcome a number of penalty points, and keeps the best one.

const PENALTY = {
  move: 1.5,          // for moving a node 100 pixels (200 pixels costs 4 times as much)
  steepLine: 0.8,     // for an arrow that is not horizontal, vertical or at 45 degrees
  halfSteepLine: 0.3, // the same, if it goes 2 steps one way and 1 the other
  throughNode: 0.5,   // for an arrow that has to bend around another node
  line: 0.2,          // for every row and every column in use
  gap: 0.2,           // for every extra distance between neighbouring rows or columns
  noMirror: 0.4,      // for a node without a counterpart on the other side
  swap: 4,            // for two nodes that change order (left-right or up-down)
  stretch: 2,         // for making the whole drawing twice as large
};

// nodes: [{ x, y, w, h }] with w and h half the width and height, names included.
// pairs: [[i, j]], the nodes that are joined by an arrow, each pair once.
// Returns the new places [{ x, y }] in the same order.
export function align(nodes, pairs) {
  if (nodes.length < 2) return nodes.map(({ x, y }) => ({ x, y }));

  const starts = gridSizes(nodes).map(grid => {
    const cells = snap(nodes, grid);
    return { grid, cells, points: judge(nodes, pairs, grid, cells) };
  });
  starts.sort((a, b) => a.points - b.points);

  let best = null;
  for (const start of starts.slice(0, nodes.length > 25 ? 3 : 12)) {   // large drawings take longer
    improve(nodes, pairs, start);
    if (!best || start.points < best.points - 1e-6) best = start;
  }

  // Keep the middle of the drawing where it was.
  const { grid, cells } = best;
  const step = Math.ceil(Math.max(grid, roomFor(nodes, cells)));
  const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;
  const left = Math.round(mean(nodes.map(n => n.x)) - step * mean(cells.map(c => c.x)));
  const top = Math.round(mean(nodes.map(n => n.y)) - step * mean(cells.map(c => c.y)));
  return cells.map(cell => ({ x: left + step * cell.x, y: top + step * cell.y }));
}

// Round sizes, and the distances that already occur in the drawing.
function gridSizes(nodes) {
  const sizes = new Set();
  for (let size = 60; size <= 240; size += 10) sizes.add(size);
  for (const a of nodes.slice(0, 25)) {
    for (const b of nodes.slice(0, 25)) {
      for (const distance of [a.x - b.x, a.y - b.y]) {
        for (const size of [distance, distance / 2]) {
          if (size >= 60 && size <= 240) sizes.add(Math.round(size));
        }
      }
    }
  }
  return [...sizes].sort((a, b) => b - a);
}

// The nearest grid point for every node; nodes that want the same one spread out.
function snap(nodes, grid) {
  const x0 = bestStart(nodes.map(n => n.x), grid), y0 = bestStart(nodes.map(n => n.y), grid);
  const taken = new Set();
  return nodes.map(node => {
    const x = (node.x - x0) / grid, y = (node.y - y0) / grid;
    for (let reach = 1; ; reach++) {
      let best = null, least = Infinity;
      for (let i = Math.round(x) - reach; i <= Math.round(x) + reach; i++) {
        for (let j = Math.round(y) - reach; j <= Math.round(y) + reach; j++) {
          const far = Math.hypot(i - x, j - y);
          if (far < least && !taken.has(`${i} ${j}`)) { best = { x: i, y: j }; least = far; }
        }
      }
      if (best) { taken.add(`${best.x} ${best.y}`); return best; }
    }
  });
}

// Where the grid has to start so that the nodes are closest to its lines.
function bestStart(values, grid) {
  let best = values[0], least = Infinity;
  for (const start of values) {
    const shifts = values.map(v => (v - start) - grid * Math.round((v - start) / grid));
    const mean = shifts.reduce((sum, s) => sum + s, 0) / shifts.length;
    const total = shifts.reduce((sum, s) => sum + (s - mean) ** 2, 0);
    if (total < least - 1e-6) { least = total; best = start + mean; }
  }
  return best;
}

// Try to move one node at a time to a neighbouring grid point, while that helps.
function improve(nodes, pairs, state) {
  for (let round = 0; round < 6; round++) {
    let changed = false;
    for (let i = 0; i < nodes.length; i++) {
      const old = state.cells[i];
      let best = old;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const cell = { x: old.x + dx, y: old.y + dy };
          if (state.cells.some(c => c.x === cell.x && c.y === cell.y)) continue;
          const before = state.cells[i];
          state.cells[i] = cell;
          const points = judge(nodes, pairs, state.grid, state.cells);
          if (points < state.points - 1e-6) { state.points = points; best = cell; changed = true; }
          state.cells[i] = before;
        }
      }
      state.cells[i] = best;
    }
    if (!changed) return;
  }
}

// The smallest grid size at which no two nodes or names touch.
function roomFor(nodes, cells) {
  let size = 0;
  for (let i = 0; i < nodes.length; i++) {
    for (let j = 0; j < i; j++) {
      const across = Math.abs(cells[i].x - cells[j].x), down = Math.abs(cells[i].y - cells[j].y);
      size = Math.max(size, Math.min((nodes[i].w + nodes[j].w + 60) / across,
                                     (nodes[i].h + nodes[j].h + 50) / down));
    }
  }
  return size;
}

// The penalty points of an outcome.
function judge(nodes, pairs, grid, cells) {
  const count = nodes.length;
  let points = 0;

  // Moving, apart from a shift of the whole drawing.
  let mx = 0, my = 0;
  for (let i = 0; i < count; i++) {
    mx += (nodes[i].x - grid * cells[i].x) / count;
    my += (nodes[i].y - grid * cells[i].y) / count;
  }
  for (let i = 0; i < count; i++) {
    const dx = nodes[i].x - grid * cells[i].x - mx, dy = nodes[i].y - grid * cells[i].y - my;
    points += PENALTY.move * (dx * dx + dy * dy) / 10000;
    for (let j = 0; j < i; j++) {
      for (const axis of ["x", "y"]) {
        const before = nodes[i][axis] - nodes[j][axis];
        if (Math.abs(before) > 30 && before * (cells[i][axis] - cells[j][axis]) < 0) points += PENALTY.swap;
      }
    }
  }
  points += PENALTY.stretch * Math.max(0, roomFor(nodes, cells) / grid - 1);

  // The angles of the arrows. In a crowded drawing each arrow counts for less.
  const weight = Math.min(1, 2 * count / (pairs.length || 1));
  for (const [i, j] of pairs) {
    const dx = cells[j].x - cells[i].x, dy = cells[j].y - cells[i].y;
    const long = Math.max(Math.abs(dx), Math.abs(dy)), short = Math.min(Math.abs(dx), Math.abs(dy));
    if (short && short !== long) points += weight * (long === 2 * short ? PENALTY.halfSteepLine : PENALTY.steepLine);
    for (let k = 0; k < count; k++) {
      if (k === i || k === j) continue;
      const ax = cells[k].x - cells[i].x, ay = cells[k].y - cells[i].y;
      const along = ax * dx + ay * dy;
      if (ax * dy === ay * dx && along > 0 && along < dx * dx + dy * dy) points += weight * PENALTY.throughNode;
    }
  }

  for (const axis of ["x", "y"]) {
    const used = [...new Set(cells.map(c => c[axis]))].sort((a, b) => a - b);
    const gaps = new Set(used.slice(1).map((value, i) => value - used[i]));
    points += PENALTY.line * used.length + PENALTY.gap * Math.max(0, gaps.size - 1);
  }

  const places = new Set(cells.map(c => `${c.x} ${c.y}`));
  const ends = axis => Math.min(...cells.map(c => c[axis])) + Math.max(...cells.map(c => c[axis]));
  const ex = ends("x"), ey = ends("y");
  const lonely = [c => `${ex - c.x} ${c.y}`,           // left and right mirrored
                  c => `${c.x} ${ey - c.y}`,           // top and bottom mirrored
                  c => `${ex - c.x} ${ey - c.y}`]      // turned around the middle
    .map(mirror => cells.filter(c => !places.has(mirror(c))).length);
  return points + PENALTY.noMirror * Math.min(...lonely);
}
