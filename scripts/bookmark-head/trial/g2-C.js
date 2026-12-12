// g2-C  SEVEN HUNDRED AND THIRTY STEPS
// A plan of a quarter of the city: blocks hatched grey round their courtyard wells,
// streets left white, a canal bending through with its bridges. From one black house
// to another, a track of exactly seven hundred and thirty footsteps, the walk he had
// counted, taking every street there is. The head: the house it starts from, black,
// and the first steps out of its door.

const SY = [30, 150, 300, 420, 540, 660, 790, 905];
const SS = [0.05, -0.03, -0.06, 0.04, -0.05, 0.07, -0.04, 0.03];
const sy = (k, x) => SY[k] + SS[k] * (x - 124);
const LANES = [[-1, 112], [0, 186], [1, 92], [2, 62], [2, 176], [3, 124], [3, 220], [4, 30], [4, 150], [5, 92], [5, 204], [6, 50], [6, 160], [7, 104]];
// a lane runs from street k down to street k+1 (k = -1: from the top edge; k = 7: to the bottom edge)
const laneSpan = (k, x) => [k < 0 ? -20 : sy(k, x), k >= 7 ? H + 20 : sy(k + 1, x)];
const isStreet = (x, y) => {
  for (let k = 0; k < 8; k++) if (Math.abs(y - sy(k, x)) < 4.5) return true;
  for (const [k, lx] of LANES) { if (Math.abs(x - lx) < 4) { const [a, b] = laneSpan(k, lx); if (y > a && y < b) return true; } }
  return false;
};
const g = y => 300 - (y - 330) * 0.85 + 26 * Math.sin((y - 330) / 46);
const gp = y => -0.85 + 26 / 46 * Math.cos((y - 330) / 46);
const canalD = (x, y) => (y < 250 || y > 720) ? 99 : Math.abs(x - g(y)) / Math.sqrt(1 + gp(y) * gp(y));

// his house, and hers: the blocks the walk joins
const his = [[-4, -4], [112 - 4.5, -4], [112 - 4.5, sy(0, 108) - 4.5], [-4, sy(0, -4) - 4.5]];
const hers = [[104 + 4.5, sy(7, 108) + 4.5], [W + 4, sy(7, W + 4) + 4.5], [W + 4, H + 4], [104 + 4.5, H + 4]];

// the blocks
const isBlock = (x, y) => !isStreet(x, y) && canalD(x, y) > 13;
mask((x, y) => isBlock(x, y));
hatch(5, Math.PI / 4, 2);
mask();
mask((x, y) => isBlock(x, y) && (!isBlock(x - 2, y) || !isBlock(x + 2, y) || !isBlock(x, y - 2) || !isBlock(x, y + 2)));
tone(1);
mask();
// courtyard wells
for (let i = 0; i < 260; i++) {
  const w = 10 + rand() * 16, h = 10 + rand() * 22, x = rand() * (W - w), y = rand() * (H - h);
  let ok = true;
  for (let u = -7; u <= w + 7 && ok; u += 4) for (let v = -7; v <= h + 7 && ok; v += 4) if (!isBlock(x + u, y + v) || !(get(x + u, y + v) || isBlock(x + u, y + v))) ok = false;
  for (let u = -3; u <= w + 3 && ok; u += 3) for (let v = -3; v <= h + 3 && ok; v += 3) if (get(x + u, y + v) && !isBlock(x + u, y + v)) ok = false;
  if (!ok) continue;
  ink(false); rect(x - 2, y - 2, w + 4, h + 4); ink(true);
  path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], 2, true);
}
// the canal: water, granite edges, and the bridges that carry the streets over it
mask((x, y) => canalD(x, y) < 10.5 && !isStreet(x, y));
tone(0.1);
hatch(6, 0.05, 2);
mask();
mask((x, y) => { const d = canalD(x, y); return d >= 10.5 && d < 13.5 && !isStreet(x, y); });
tone(1);
mask();
mask((x, y) => {
  if (canalD(x, y) > 14) return false;
  for (let k = 0; k < 8; k++) { const d = Math.abs(y - sy(k, x)); if (d > 3 && d < 5.5) return true; }
  for (const [k, lx] of LANES) { const d = Math.abs(x - lx); if (d > 2.5 && d < 5) { const [a, b] = laneSpan(k, lx); if (y > a && y < b) return true; } }
  return false;
});
tone(1);
mask();
// the two houses, solid
fill(his);
fill(hers);

// the walk: along every street, down the lanes, from his door to hers
const R = [[112, -6], [112, sy(0, 112)], [186, sy(0, 186)], [186, sy(1, 186)],
  [92, sy(1, 92)], [92, sy(2, 92)], [176, sy(2, 176)], [176, sy(3, 176)],
  [124, sy(3, 124)], [124, sy(4, 124)], [30, sy(4, 30)], [30, sy(5, 30)], [204, sy(5, 204)],
  [204, sy(6, 204)], [50, sy(6, 50)], [50, sy(7, 50)], [104, sy(7, 104)], [104, H - 40], [109, H - 40]];
const seg = [];
let total = 0;
for (let i = 1; i < R.length; i++) {
  const l = Math.hypot(R[i][0] - R[i - 1][0], R[i][1] - R[i - 1][1]);
  seg.push(l); total += l;
}
const N = 730, step = total / N;
let si = 0, acc = 0;
for (let n = 0; n < N; n++) {
  const s = (n + 0.5) * step;
  while (si < seg.length - 1 && acc + seg[si] < s) { acc += seg[si]; si++; }
  const t = seg[si] ? (s - acc) / seg[si] : 0;
  const [ax, ay] = R[si], [bx, by] = R[si + 1];
  const ux = (bx - ax) / (seg[si] || 1), uy = (by - ay) / (seg[si] || 1);
  const side = n & 1 ? 2.4 : -2.4;
  const x = ax + (bx - ax) * t - uy * side, y = ay + (by - ay) * t + ux * side;
  ink(false); disc(x, y, 2.2); ink(true);
  line(x - ux * 1.2, y - uy * 1.2, x + ux * 1.2, y + uy * 1.2, 2);
}
