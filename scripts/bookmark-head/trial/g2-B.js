// g2-B  THE PAPER
// The cheap wallpaper of his room: a small lozenge in a lattice, broken stripes.
// Low on the wall the pattern swells, as a fevered eye sees it, the lozenges grown
// and crowding; lower still the paper has come away and a flap of it curls off the
// plaster. The head: the ceiling, low and slanting, coming down on the same paper.

const C = [150, 590], R = 150, A = 0.5;
const warp = (x, y) => {
  const dx = x - C[0], dy = y - C[1], e = Math.exp(-(dx * dx + dy * dy) / (R * R));
  return [C[0] + dx * (1 + A * e), C[1] + dy * (1 + A * e), e];
};
const lozenge = (x, y, s) => {
  const r = 5 * s;
  path([[x, y - r * 1.3], [x + r, y], [x, y + r * 1.3], [x - r, y]], Math.min(4, 2 * Math.sqrt(s)), true);
  disc(x, y, 1.4 * s);
};

// the tear: the paper gone from this patch of wall
const tear = [];
for (let i = 0; i <= 36; i++) {
  const a = i / 36 * Math.PI * 2;
  const rr = 1 + 0.22 * noise(Math.cos(a) * 2, Math.sin(a) * 2, 3) + 0.08 * Math.sin(a * 9);
  tear.push([30 + 95 * rr * Math.cos(a), 820 + 70 * rr * Math.sin(a)]);
}

// the paper, outside the tear
mask(tear, true);
const PX = 22, PY = 26;
for (let j = -2; j * PY < H + 40; j++)
  for (let i = -2; i * PX < W + 40; i++) {
    const x = i * PX + (j & 1 ? PX / 2 : 0), y = j * PY + 6;
    const [wx, wy, e] = warp(x, y);
    lozenge(wx, wy, 1 + 0.9 * e);
  }
for (let i = -1; i * PX < W + 30; i++) {                     // broken stripes between the lozenges
  const x = i * PX + PX / 2 + PX / 4;
  for (let y = -4; y < H + 20; y += 13) {
    const a = warp(x, y), b = warp(x, y + 7);
    line(a[0], a[1], b[0], b[1], 2);
  }
}
// grime, heavier low on the wall and round the swelling
tone((x, y) => {
  const dx = x - C[0], dy = y - C[1], e = Math.exp(-(dx * dx + dy * dy) / (R * R * 1.4));
  return Math.max(0, 0.04 + 0.18 * e + 0.08 * (y / H) + 0.05 * noise(x / 30, y / 30, 5));
});
mask();

// the plaster where the paper came away: bare, stained, cracked
mask(tear);
tone((x, y) => Math.max(0, 0.08 + 0.1 * noise(x / 18, y / 18, 6)));
for (let k = 0; k < 3; k++) {
  const p = []; let x = 10 + k * 35, y = 770 + k * 25;
  for (let s = 0; s < 14; s++) { p.push([x, y]); x += 6 + 4 * noise(s, k, 7); y += 4 * noise(s, k + 3, 8) + 2; }
  path(p, 2, false);
}
mask();
path(tear, 2, true);
// the flap: the torn paper curling off its top edge, its bare back to us, its shadow under it
const fl = [[60, 752], [120, 770], [128, 790], [118, 800], [96, 794], [74, 782]];
fill(fl.map(([x, y]) => [x + 4, y + 7]));
ink(false); fill(smooth(fl, true)); ink(true);
path(smooth(fl, true), 2, true);
line(96, 794, 120, 773, 2);

// ---- the head: the ceiling slanting down onto the paper
const cy = x => 50 - 0.16 * x;
const ceil = [[-4, -4], [W + 4, -4], [W + 4, cy(W + 4)], [-4, cy(-4)]];
mask((x, y) => y < head && y > cy(x));
tone((x, y) => Math.max(0, Math.min(0.45, 0.45 - (y - cy(x)) / 30)));
mask();
ink(false); fill(ceil); ink(true);
mask(ceil);
hatch(4, -0.5, 2);
tone(0.12);
mask();
path([[-4, cy(-4)], [W + 4, cy(W + 4)]], 4, false);
ink(false);
path([[20, cy(20) - 6], [70, cy(70) - 14], [92, cy(92) - 11], [150, cy(150) - 30]], 3, false);   // a crack
ink(true);
