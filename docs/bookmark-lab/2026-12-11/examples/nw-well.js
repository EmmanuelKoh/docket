// g3-r2  THE FIELD WELL
// Inside the well. The grass leans over a mouth with no rim; below it the shaft
// takes the whole field: the far wall's courses of stone, curved round, lit at the
// top and losing the light course by course, until there is only the dark, solid,
// with no bottom in sight. Thin slivers of earth and rootlet at the sides.
// The head: what is over it, the meadow close up, bright, the grass leaning in the
// wind, nothing in it to warn you.

const T0 = plate.bottom, G = T0 + 26;
const EL = 22, ER = W - 22, CUT = 9;                // earth slivers, and the cut lining
const L0 = EL + CUT, R0 = ER - CUT, cx = (L0 + R0) / 2, R = (R0 - L0) / 2;
const depth = y => Math.max(0, (y - G) / (H - G));

// earth at the sides, with rootlets
mask((x, y) => y > G && (x < EL || x > ER));
tone((x, y) => 0.08 + 0.06 * depth(y) + 0.04 * noise(x / 10, y / 10, 1));
for (let i = 0; i < 16; i++) {
  let x = i < 8 ? rand() * EL : ER + rand() * (W - ER), y = G, a = Math.PI / 2 + (rand() - 0.5) * 0.6;
  const p = [[x, y]];
  for (let s = 0; s < 20 + rand() * 40; s += 2.5) { a += (rand() - 0.5) * 0.4; x += 2.5 * Math.cos(a); y += 2.5 * Math.sin(a); p.push([x, y]); }
  path(p, 2, false);
}
mask();
// the lining, cut: solid stone either side
rect(EL, G, CUT, H - G + 4);
rect(ER - CUT, G, CUT, H - G + 4);

// the far wall: courses of stone curving round, lit from the mouth, darkening down
const inside = (x, y) => y > G && x > L0 && x < R0;
mask(inside);
tone((x, y) => {
  const d = depth(y), side = Math.pow(Math.abs(x - cx) / R, 4);
  return Math.min(1, 0.03 + 1.15 * Math.pow(d, 1.25) + 0.22 * side + 0.04 * noise(x / 6, y / 6, 2));
});
const bow = 9, n = 10;
let y = G + 6, row = 0;
while (y < H + 20) {
  const h = 15 - 3 * depth(y) + (rand() - 0.5) * 2;
  const p = [];
  for (let k = 0; k <= 32; k++) { const th = Math.PI * k / 32, x = cx - R * Math.cos(th); p.push([x, y - bow * Math.sin(th)]); }
  path(p, 2, false);
  for (let k = 0; k < n; k++) {                                   // the joints between stones, closer at the sides
    const th = Math.PI * (k + (row & 1 ? 0.5 : 0) + 0.25 + rand() * 0.2) / n;
    if (th <= 0.05 || th >= Math.PI - 0.05) continue;
    const x = cx - R * Math.cos(th), yt = y - bow * Math.sin(th);
    path([[x, yt], [x + (rand() - 0.5) * 1.5, yt + h]], 2, false);
  }
  y += h; row++;
}
mask();

// the grass over the mouth: a line of ground, and blades leaning across the opening
const blade = (x, y, h, lean, w) => {
  const p = [];
  for (let k = 0; k <= 8; k++) { const t = k / 8; p.push([x + lean * t * t * h, y - h * t + 0.3 * lean * h * t * t]); }
  path(p, t => Math.max(2, w * (1 - 0.8 * t)), false);
};
mask((x, y) => y > T0 + 2);
rect(-4, G - 1, L0 + 4, 3);
rect(R0, G - 1, W - R0 + 4, 3);
for (let i = 0; i < 60; i++) {
  const left = rand() < 0.6, x = left ? -6 + rand() * (L0 + 14) : R0 - 8 + rand() * (W - R0 + 14);
  blade(x, G + 1, 14 + rand() * 18, left ? 1.3 + rand() * 0.9 : 0.4 + rand() * 0.5, 3);
}
mask();

// ---- the head: the meadow close, in light and wind
mask((x, y) => y < head + 2);
tone((x, y) => Math.max(0, Math.min(0.22, (y - 30) / 26 * 0.22)));
for (let i = 0; i < 60; i++) blade(-30 + rand() * (W + 40), head + 6, 24 + rand() * 34, 0.5 + rand() * 0.4, 2.2);
for (let i = 0; i < 30; i++) blade(-30 + rand() * (W + 40), head + 10, 50 + rand() * 30, 0.35 + rand() * 0.45, 4 + rand() * 2.5);
mask();
