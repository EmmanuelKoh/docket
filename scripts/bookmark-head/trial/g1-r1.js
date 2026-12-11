// g1-r1  EIGHTY-FOUR DAYS, AND THE LINE
// The piece: eighty-four days kept by hand, pressed hard and unevenly; four marks of
// the next group, and the fifth does not stop. It runs down through a sea drawn by
// the same hand, strokes sparse at first and crowding to dark, and goes into the dark.
// The head: the same line close up, where it bears on him: a twisted cord pressed
// across the sack on his shoulders, cut by every edge.

const T0 = plate.bottom;

// ---- the head: the sack, then the cord across it
const cordY = x => 44 - 0.17 * x - 6 * Math.sin(x / 70);     // the cord's centre, bowing over the shoulder
const CW = 9;                                                 // half its width
// burlap: an over-and-under weave, wrinkled, darker away from the light
for (let cy = -3; cy < head + 3; cy += 6)
  for (let cx = -3; cx < W + 3; cx += 6) {
    const wx = cx + 2.5 * noise(cx / 30, cy / 30, 7), wy = cy + 2.5 * noise(cx / 30, cy / 30, 8);
    if (Math.abs(wy - cordY(wx)) < CW + 2) continue;
    const odd = ((cx / 6 | 0) + (cy / 6 | 0)) % 2;
    if (odd) line(wx - 2, wy, wx + 2, wy, 2); else line(wx, wy - 2, wx, wy + 2, 2);
  }
mask((x, y) => y < head + 4 && y > cordY(x) - CW);
tone((x, y) => Math.max(0, Math.min(0.42, 0.05 + 0.32 * (y - cordY(x) - CW) / 28 + 0.1 * noise(x / 25, y / 25, 9))));
mask();
// the cord's shadow, pressed into the cloth below it
const lower = [], upper = [];
for (let x = -12; x <= W + 12; x += 4) { lower.push([x, cordY(x) + CW + 3]); upper.unshift([x, cordY(x) - CW]); }
fill(lower.concat(upper));
// the cord: dark body, twisted strands cut white, light along its top
const top = [], bot = [];
for (let x = -12; x <= W + 12; x += 4) { top.push([x, cordY(x) - CW]); bot.unshift([x, cordY(x) + CW]); }
const cord = top.concat(bot);
ink(false);
fill(cord);
ink(true);
mask(cord);
for (let s = -40; s < W + 40; s += 9) {                       // the lay of the strands
  const p = [];
  for (let k = -CW - 2; k <= CW + 2; k += 2) { const x = s + k * 0.9; p.push([x, cordY(x) + k]); }
  path(p, 3, false);
}
tone((x, y) => Math.max(0, Math.min(0.5, (y - cordY(x)) / CW * 0.55)));
mask();
path(top.map(([x, y]) => [x, y]), 2, false);
path(bot.map(([x, y]) => [x, y]), 2, false);

// ---- the piece: the count
const mark = (x, y, h, w) => {
  const tilt = (rand() - 0.45) * 0.12, bow = (rand() - 0.5) * 4, hh = h * (0.85 + rand() * 0.25);
  const press = 0.75 + rand() * 0.5;
  const p = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([x + tilt * hh * t + bow * Math.sin(Math.PI * t), y + hh * t]); }
  path(p, t => Math.max(2, w * press * (0.6 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.1 + t)))), false);
};
const strike = (x0, y0, x1, y1, w) => {
  const p = [], bow = (rand() - 0.5) * 5;
  for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + bow * Math.sin(Math.PI * t)]); }
  path(p, t => Math.max(2, w * (0.55 + 0.6 * Math.sin(Math.PI * t))), false);
};
let y0 = T0 + 22;
for (let r = 0; r < 4; r++) {
  let x = 12 + rand() * 6;
  for (let g = 0; g < 4; g++) {
    const gy = y0 + (rand() - 0.5) * 6 + g * (rand() - 0.3) * 2, sp = 9.5 + rand() * 3;
    for (let i = 0; i < 4; i++) mark(x + i * sp, gy, 46, 4.5);
    strike(x - 6 - rand() * 4, gy + 38 + rand() * 6, x + 3 * sp + 8 + rand() * 4, gy + 6 + rand() * 6, 4);
    x += 3 * sp + 20 + rand() * 6;
  }
  y0 += 62 + rand() * 6;
}
// the last four, and the eighty-fifth
const xs = 14, yc = y0;
for (let i = 0; i < 4; i++) mark(xs + i * 11, yc, 46, 4.5);
const x5 = xs + 44, xe = 168, ye = H + 12;
const LX = y => x5 + (xe - x5) * (y - yc) / (ye - yc);

// the sea, in the same hand: strokes sparse below the count, crowding to dark
const s0 = yc + 70;
let y = s0;
while (y < H + 4) {
  const d = (y - s0) / (H - s0);                     // 0 near, 1 deep
  const gap = 15 - 10.6 * Math.pow(d, 0.8);
  const len = 14 + 220 * Math.pow(d, 1.6);
  let x = -10 + rand() * len * 0.6;
  while (x < W + 10) {
    const l = len * (0.5 + rand() * 0.8);
    const yy = y + (rand() - 0.5) * 2;
    const p = [];
    for (let k = 0; k <= 6; k++) p.push([x + l * k / 6, yy + 1.2 * Math.sin((x + l * k / 6) / 9 + y)]);
    path(p, t => Math.max(2, (2 + 0.8 * d) * (0.7 + 0.4 * Math.sin(Math.PI * t))), false);
    x += l + 8 + rand() * (40 * (1 - d) + 6);
  }
  y += gap;
}
// keep the line clear of the sea until the dark takes it
ink(false);
const yDark = H - 110;
path([[LX(s0 - 10), s0 - 10], [LX(yDark), yDark]], t => 9 - 2 * t, false);
ink(true);
path([[x5, yc], [LX(yc + 40), yc + 40], [LX(yDark + 20), yDark + 20]],
  t => (t < 0.08 ? 4 - 22 * t : 3), false);
