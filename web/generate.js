// The Generate button: one world for every combination of true and false letters.

export const MOST = 8;               // 8 letters already give 256 worlds

const RESERVED = /^(not|and|or|implies|true|false|[KM]_.*)$/;

// "p, q" gives { letters: ["p", "q"] }, or { error } if it cannot be used.
export function readLetters(text) {
  const letters = [...new Set(text.split(/[\s,]+/).filter(Boolean))];
  const wrong = letters.find(word => !/^[\p{L}\p{N}_]+$/u.test(word) || RESERVED.test(word));
  if (wrong) return { letters, error: `${wrong} cannot be used as a proposition. Type for example: p, q, r` };
  if (!letters.length) return { letters, error: "Type at least one proposition, for example: p, q, r" };
  if (letters.length > MOST) return { letters, error: `Type at most ${MOST} propositions. ${letters.length} would give ${2 ** letters.length} worlds.` };
  return { letters };
}

// The 2^n combinations in the order of a truth table, from all true to all false:
// [{ letters, x, y }]. `room` is the smallest distance between two worlds.
//
// The last letter goes from left to right, the one before it from top to bottom,
// and the one before that from the front of a cube to the back. So 1 letter gives
// a line, 2 a square and 3 a cube. With more letters, each next one puts a copy of
// everything next to it or below it: 4 letters give two cubes, 5 a square of cubes.
// Within a cube, worlds joined by an edge differ in one letter.
export function combinations(letters, room) {
  const n = letters.length;
  const edge = n < 3 ? room * 1.25 : room / 0.58;    // the back of the cube is 0.58 edge away
  const steps = [[edge, 0], [0, edge], [edge * 0.5, -edge * 0.3]];
  let width = edge * 1.5 + room * 1.3, height = edge * 1.3 + room * 1.3;
  for (let i = 3; i < n; i++) {
    if (i % 2) { steps.push([width, 0]); width *= 2; } else { steps.push([0, height]); height *= 2; }
  }
  return Array.from({ length: 2 ** n }, (_, number) => {
    const isFalse = i => Boolean(number & (1 << i));     // i counts from the last letter
    const place = { x: 0, y: 0 };
    steps.slice(0, n).forEach(([x, y], i) => { if (isFalse(i)) { place.x += x; place.y += y; } });
    return { letters: letters.filter((_, i) => !isFalse(n - 1 - i)), ...place };
  });
}
