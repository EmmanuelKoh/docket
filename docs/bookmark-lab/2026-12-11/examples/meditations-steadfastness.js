// "Be like the headland, against which the waves continually break": from
// above, a cut black rock juts up from the foot. The swell comes in slant
// from the open sea, drags and bends round it, and shatters on its weather
// face; behind it the water lies long and still.
// Back: the same rock, the whole sea round it tamed.
const L = [[140, 312], [122, 338], [116, 380], [97, 414], [92, 470], [72, 528], [66, 590], [50, 650]];
const R = [[166, 300], [176, 332], [170, 374], [184, 418], [188, 472], [196, 540], [208, 600], [218, 650]];
const poly = [...L.slice().reverse(), ...R];
const lerpEdge = (E, y) => {
  if (y <= E[0][1]) return E[0][0];
  for (let i = 1; i < E.length; i++) {
    if (y <= E[i][1]) {
      const [x0, y0] = E[i - 1], [x1, y1] = E[i];
      return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
    }
  }
  return E[E.length - 1][0];
};
const topY = 300;

// distance to the rock, on a coarse grid
const rowsE = [];
for (let y = topY; y < H + 20; y += 3) rowsE.push([y, lerpEdge(L, y), lerpEdge(R, y)]);
const G = 4, gw = Math.ceil(W / G) + 2, gh = Math.ceil(H / G) + 2;
const D = new Float32Array(gw * gh);
for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
  const x = i * G, y = j * G;
  let best = 1e9;
  for (const [yy, a, b] of rowsE) {
    const dx = x < a ? a - x : x > b ? x - b : 0, dy = yy - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  D[j * gw + i] = Math.sqrt(best);
}
const dAt = (x, y) => {
  const i = Math.floor(x / G), j = Math.floor(y / G), fx = x / G - i, fy = y / G - j;
  const a = D[j * gw + i], b = D[j * gw + i + 1], c = D[(j + 1) * gw + i], d = D[(j + 1) * gw + i + 1];
  return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
};

const th = 0.32; // the swell comes in slant, from the upper left
const ct = Math.cos(th), st = Math.sin(th);
tone((x, y) => {
  const d = dAt(x, y);
  const mid = (lerpEdge(L, y) + lerpEdge(R, y)) / 2;
  const lee = y > topY + 10 && x > mid;
  // arrival of a crest: slower in the shallows by the rock, so it bends round
  const T = y * ct - x * st + 62 * Math.exp(-d / 46) + (back ? 0 : 5 * noise(x / 40, y / 40));
  const sp = back ? 26 : lee ? 24 : 13;
  const f = ((T % sp) + sp) % sp;
  let on = f < 2.2;
  if (back) return on ? 1 : 0;
  if (lee) return on && d > 8 ? 1 : 0;
  const k = Math.max(0, 1 - d / 34);
  if (k > 0) {
    // the weather face: crests tear into dashes, then into spray
    if (on && noise(x / 4, y / 4) < k * 1.6 - 0.5) on = false;
    return Math.max(on ? 1 : 0, 0.34 * k * k * (0.6 + 0.4 * noise(x / 7, y / 7)));
  }
  return on ? 1 : 0;
}, 1);

fill(poly);