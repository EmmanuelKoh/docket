// g3-r1  THE FIELD WELL
// A section through the meadow where the well is. On top, the grass, leaning over a
// mouth with no rim, so that from above there is nothing to see. Below, the shaft,
// narrow, off to one side, lined with rough stone, going down through quiet earth;
// the dark inside it thickens without a seam until it is solid, and it does not end.
// The head: what is over it, the meadow close up in October light: long grass and
// pale silver plumes leaning in the wind, airy, nothing in it to warn you.

const T0 = plate.bottom, G = T0 + 30;
const SL = 150, SR = 198, WT = 16;                  // the shaft and the thickness of its lining
const lining = x => (x > SL - WT && x < SL) || (x > SR && x < SR + WT);
const shaft = x => x >= SL && x <= SR;

// earth: coarse, quiet grain, a little darker with depth
mask((x, y) => y > G && !lining(x) && !shaft(x));
tone((x, y) => Math.max(0, 0.07 + 0.08 * (y - G) / (H - G) + 0.05 * noise(x / 16, y / 16, 1) + 0.04 * noise(x / 70, y / 30, 2)), 2);
mask();
// rootlets under the grass: many, fine, branching, only near the top
const root = (x, y, a, len, depth) => {
  const p = [[x, y]];
  for (let s = 0; s < len; s += 2.5) {
    a += (rand() - 0.5) * 0.35 + 0.04 * (Math.PI / 2 - a);
    x += 2.5 * Math.cos(a); y += 2.5 * Math.sin(a); p.push([x, y]);
    if (depth < 2 && rand() < 0.05) root(x, y, a + (rand() < 0.5 ? -0.7 : 0.7), len * 0.45, depth + 1);
  }
  path(p, 2, false);
};
mask((x, y) => !lining(x) && !shaft(x) && y > G);
for (let i = 0; i < 34; i++) root(rand() * W, G + 1, Math.PI / 2 + (rand() - 0.5) * 0.8, 14 + rand() * 40, 0);
mask();

// the lining: rough stones, dark joints, swallowed by the dark as it goes down
const course = (x0, x1, inner) => {
  let y = G + 2, row = 0;
  while (y < H + 20) {
    const h = 9 + rand() * 7;
    const cut = x0 + (x1 - x0) * (0.3 + rand() * 0.4);
    const jitter = (rand() - 0.5) * 2;
    path([[x0, y + jitter], [x1, y - jitter]], 2, false);                 // bed joint
    if (row & 1) path([[cut, y], [cut + (rand() - 0.5) * 3, y + h]], 2, false);
    y += h; row++;
  }
};
mask((x, y) => y > G && lining(x));
tone((x, y) => Math.min(0.9, 0.1 + 0.55 * Math.pow((y - G) / (H - G), 1.3) + 0.06 * noise(x / 5, y / 5, 3)));
course(SL - WT, SL, SL);
course(SR, SR + WT, SR);
mask();
rect(SL - WT - 1, G, 2, H - G + 4);
rect(SR + WT - 1, G, 2, H - G + 4);

// the dark in the shaft: one ramp, no seam, solid below, going on
mask((x, y) => y > G && shaft(x));
tone((x, y) => { const d = (y - G) / (H - G); return Math.min(1, 0.2 + 1.25 * Math.pow(d, 1.15) + 0.04 * noise(x / 8, y / 8, 4)); });
mask();

// the grass in section: blades over the ground and over the mouth, hiding it
const blade = (x, y, h, lean, w) => {
  const p = [];
  for (let k = 0; k <= 8; k++) { const t = k / 8; p.push([x + lean * t * t * h, y - h * t + 0.25 * lean * h * t * t]); }
  path(p, t => Math.max(2, w * (1 - 0.8 * t)), false);
};
mask((x, y) => y > T0 + 2);
path([[-4, G], [SL - WT, G]], 2, false);
path([[SR + WT, G], [W + 4, G]], 2, false);
for (let i = 0; i < 90; i++) {
  const x = -10 + rand() * (W + 20);
  const over = x > SL - 30 && x < SL;              // the blades by the mouth lean right across it
  blade(x, G + 1, over ? 24 + rand() * 10 : 12 + rand() * 18, over ? 1.6 + rand() * 0.4 : 0.5 + rand() * 0.5, 3);
}
mask();

// ---- the head: the meadow close, in light and wind
mask((x, y) => y < head + 2);
tone((x, y) => Math.max(0, Math.min(0.3, (y - 26) / 30 * 0.3 + 0.04 * noise(x / 9, y / 9, 5))));
// far blades, thin
for (let i = 0; i < 70; i++) blade(-30 + rand() * (W + 40), head + 6, 26 + rand() * 30, 0.5 + rand() * 0.4, 2);
// near blades, broad, with their light edge cut white
for (let i = 0; i < 34; i++) {
  const x = -30 + rand() * (W + 40), h = 46 + rand() * 30, lean = 0.4 + rand() * 0.45, w = 4 + rand() * 2.5;
  blade(x, head + 8, h, lean, w);
  ink(false);
  const p = [];
  for (let k = 1; k <= 7; k++) { const t = k / 8; p.push([x + lean * t * t * h - w * 0.35 * (1 - 0.8 * t), head + 8 - h * t + 0.25 * lean * h * t * t]); }
  path(p, 2, false);
  ink(true);
}
// silver plumes, pale, cut white with fine barbs
for (let i = 0; i < 7; i++) {
  const x = 8 + i * 34 + rand() * 18, y = 2 + rand() * 18, lean = 1;
  const p = [];
  for (let k = 0; k <= 6; k++) { const t = k / 6; p.push([x + 22 * t, y + 22 - 26 * t + 4 * t * t]); }
  ink(false); path(p, t => 7 * Math.sin(Math.PI * (0.15 + 0.85 * t)), false); ink(true);
  path(p, 2, false);
  for (let k = 1; k < 6; k++) { const [px, py] = p[k]; line(px, py, px + 4, py - 4, 2); line(px, py, px + 5, py + 2, 2); }
}
mask();
