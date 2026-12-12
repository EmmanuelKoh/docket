// g3-A  THE FIELD WELL
// A section through the meadow at the place where the well is: grass on top, the
// mouth with no rim, hidden in it; then the shaft going down, stone on stone, through
// earth and roots and pebbles, the dark inside it thickening until it is solid, and it
// does not end in the field. The head: what is over it, the meadow itself, close: long
// autumn grass leaning in the wind, bright, nothing in it to warn you.

const T0 = plate.bottom, G = T0 + 34;                // the ground line in the piece
const SL = 118, SR = 186;                            // the shaft, off centre

// earth: faint, mottled, banded
mask((x, y) => y > G && (x < SL - 10 || x > SR + 10));
tone((x, y) => Math.max(0, 0.06 + 0.06 * Math.sin(y / 37 + noise(x / 60, y / 60, 1) * 2) + 0.05 * noise(x / 10, y / 10, 2) + 0.05 * (y - G) / (H - G)));
mask();
// pebbles in the earth
for (let i = 0; i < 90; i++) {
  const y = G + 30 + rand() * (H - G - 30), x = rand() * W;
  if (x > SL - 22 && x < SR + 22) continue;
  const rx = 2 + rand() * 4, ry = 1.5 + rand() * 2.5, p = [];
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; p.push([x + rx * Math.cos(a), y + ry * Math.sin(a)]); }
  path(p, 2, true);
}
// roots from the grass, reaching down
for (let i = 0; i < 26; i++) {
  let x = rand() * W, y = G, a = Math.PI / 2 + (rand() - 0.5) * 0.6;
  const len = 20 + rand() * 70, p = [[x, y]];
  for (let s = 0; s < len; s += 3) { a += (rand() - 0.5) * 0.5; x += 3 * Math.cos(a); y += 3 * Math.sin(a); p.push([x, y]); }
  if (p.some(([px]) => px > SL - 12 && px < SR + 12)) continue;
  path(p, t => 2 + (1 - t) * 1.5, false);
}

// the stone lining, both walls, all the way down
const stones = (x0, x1) => {
  let y = G + 4, row = 0;
  while (y < H + 20) {
    const h = 11 + rand() * 6;
    let x = x0 - (row & 1 ? 8 : 0);
    while (x < x1) {
      const w = 12 + rand() * 10, p = [];
      const cx = x + w / 2, cy = y + h / 2;
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; p.push([cx + (w / 2 - 1) * Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.5), cy + (h / 2 - 1) * Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.5)]); }
      mask([[x0, -10], [x1, -10], [x1, H + 30], [x0, H + 30]]);
      path(p, 2, true);
      mask();
      x += w;
    }
    y += h; row++;
  }
};
mask((x, y) => y > G && ((x > SL - 14 && x < SL) || (x > SR && x < SR + 14)));
tone((x, y) => Math.min(0.5, 0.12 + 0.3 * (y - G) / (H - G)));
mask();
stones(SL - 14, SL);
stones(SR, SR + 14);

// the dark in the shaft: grey at the mouth, solid below
mask([[SL, G], [SR, G], [SR, H + 20], [SL, H + 20]]);
tone((x, y) => { const d = (y - G) / (H - G); return d > 0.55 ? 1 : Math.min(1, 0.18 + 0.5 * d / 0.55 + 0.3 * Math.pow(d / 0.55, 6)); });
mask();

// the grass of the meadow, in section, over the ground and leaning over the mouth
const blade = (x, y, h, lean, w) => {
  const p = [];
  for (let k = 0; k <= 8; k++) { const t = k / 8; p.push([x + lean * t * t * h, y - h * t]); }
  path(p, t => Math.max(2, w * (1 - t)), false);
};
rect(-4, G, W + 8, 3);
ink(false); rect(SL, G - 1, SR - SL, 6); ink(true);
for (let i = 0; i < 160; i++) {
  const x = -6 + rand() * (W + 12), h = 10 + rand() * 26;
  blade(x, G + 1, h, 0.5 + rand() * 0.6, 3);
}

// ---- the head: the meadow close, the grass leaning in the wind
mask((x, y) => y < head + 2);
tone((x, y) => Math.max(0, Math.min(0.45, (y - 18) / 40 * 0.45 + 0.06 * noise(x / 9, y / 9, 3))));
for (let i = 0; i < 150; i++) {
  const x = -30 + rand() * (W + 40), h = 30 + rand() * 46;
  blade(x, head + 4, h, 0.4 + rand() * 0.5, 2.6 + rand() * 2.4);
}
// seed heads of the silver grass, pale against the darker blades
for (let i = 0; i < 9; i++) {
  const x = 10 + rand() * (W - 20), y = 4 + rand() * 20;
  ink(false);
  path([[x - 2, y + 18], [x + 6, y + 6], [x + 14, y - 2]], 5, false);
  ink(true);
  for (let k = 0; k < 7; k++) { const t = k / 7, bx = x - 2 + 16 * t, by = y + 18 - 20 * t; line(bx, by, bx + 5, by - 1 + (k & 1 ? 3 : -3), 2); }
}
mask();
