// g1-r2  EIGHTY-FOUR DAYS, AND THE LINE
// The piece: eighty-four days pressed by hand into one close block; four marks of the
// next group, and the fifth does not stop. It runs down through a swell drawn by the
// same hand, sparse flicks crowding to a dark the line goes on into, white.
// The head: the same line close up, where it bears on him: a laid cord pulled across
// the sacking on his shoulder, the cloth dragged into creases by it.

const T0 = plate.bottom;

// ---- the head
const cordY = x => 44 - 0.17 * x - 6 * Math.sin(x / 70);
const CW = 9;
const dist = (x, y) => y - cordY(x);                       // signed distance below the cord, roughly
// sacking: holes and threads, over and under, dragged toward the cord
const P = 7;
for (let j = -1; j * P < head + 8; j++)
  for (let i = -1; i * P < W + 8; i++) {
    let cx = i * P + 3.5, cy = j * P + 3.5;
    const d = dist(cx, cy);
    if (Math.abs(d) < CW + 3) continue;
    const pull = 3 * Math.exp(-Math.abs(d) / 10) * Math.sign(d);   // cloth pulled in toward the cord
    cy -= pull;
    cx += 1.5 * noise(cx / 25, cy / 25, 7);
    cy += 1.5 * noise(cx / 25, cy / 25, 8);
    disc(cx - 3.5, cy - 3.5, 1.3);                                // the hole at the corner
    if ((i + j) & 1) path([[cx - 3, cy], [cx + 3, cy]], t => 1 + 1.6 * Math.sin(Math.PI * t), false);
    else path([[cx, cy - 3], [cx, cy + 3]], t => 1 + 1.6 * Math.sin(Math.PI * t), false);
  }
// the shoulder turns away from the light below the cord
mask((x, y) => y < head + 4 && dist(x, y) > CW + 3);
tone((x, y) => Math.max(0, Math.min(0.4, 0.02 + 0.38 * Math.pow((dist(x, y) - CW) / 34, 1.4) + 0.08 * noise(x / 18, y / 18, 9))));
mask();
// creases dragged out of the cloth by the cord
for (const [x0, side, len] of [[28, 1, 22], [70, -1, 16], [104, 1, 26], [150, 1, 18], [176, -1, 20], [222, 1, 16]]) {
  const y0 = cordY(x0) + side * (CW + 2), p = [], q = [];
  for (let k = 0; k <= 6; k++) {
    const t = k / 6, x = x0 - 6 * t * side + 3 * Math.sin(t * 3), y = y0 + side * len * t;
    p.push([x, y]); q.push([x + 3, y]);
  }
  path(p, t => 3.2 * (1 - t) + 0.5, false);
  ink(false); path(q, t => 2.5 * (1 - t) + 0.5, false); ink(true);
}
// the cord's shadow on the cloth
const sh = [], up = [];
for (let x = -12; x <= W + 12; x += 4) { sh.push([x, cordY(x) + CW + 4]); up.unshift([x, cordY(x)]); }
fill(sh.concat(up));
// the cord: three strands laid in a twist, lit from above
const tp = [], bt = [];
for (let x = -12; x <= W + 12; x += 4) { tp.push([x, cordY(x) - CW]); bt.unshift([x, cordY(x) + CW]); }
const cord = tp.concat(bt);
fill(cord);
mask(cord);
ink(false);
for (let s = -40; s < W + 40; s += 10) {
  const p = [];
  for (let k = -CW + 1; k <= CW - 1; k += 1.5) { const x = s + k * 0.75; p.push([x, cordY(x) + k]); }
  path(p, t => 1.5 + 4.2 * Math.sin(Math.PI * t) * (1 - 0.45 * t), false);
}
ink(true);
tone((x, y) => Math.max(0, Math.min(0.5, (dist(x, y) + 2) / CW * 0.5)));
mask();

// ---- the piece: the count, close and heavy
const mark = (x, y, h, w) => {
  const tilt = (rand() - 0.45) * 0.12, bow = (rand() - 0.5) * 3.5, hh = h * (0.86 + rand() * 0.22);
  const press = 0.8 + rand() * 0.45, p = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([x + tilt * hh * t + bow * Math.sin(Math.PI * t), y + hh * t]); }
  path(p, t => Math.max(2, w * press * (0.6 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.1 + t)))), false);
};
const strike = (x0, y0, x1, y1, w) => {
  const p = [], bow = (rand() - 0.5) * 4;
  for (let i = 0; i <= 8; i++) { const t = i / 8; p.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + bow * Math.sin(Math.PI * t)]); }
  path(p, t => Math.max(2, w * (0.55 + 0.6 * Math.sin(Math.PI * t))), false);
};
let y0 = T0 + 18;
for (let r = 0; r < 4; r++) {
  let x = 8 + rand() * 5;
  for (let g = 0; g < 4; g++) {
    const gy = y0 + (rand() - 0.5) * 5, sp = 8 + rand() * 2;
    for (let i = 0; i < 4; i++) mark(x + i * sp, gy, 38, 4.2);
    strike(x - 5 - rand() * 3, gy + 31 + rand() * 5, x + 3 * sp + 7 + rand() * 3, gy + 5 + rand() * 5, 3.8);
    x += 3 * sp + 26 + rand() * 6;
  }
  y0 += 48 + rand() * 4;
}
const xs = 10, yc = y0;
for (let i = 0; i < 4; i++) mark(xs + i * 9, yc, 38, 4.2);
const x5 = xs + 37, xe = 176, ye = H + 12;
const LX = y => x5 + (xe - x5) * (y - yc) / (ye - yc);

// the swell, in the same hand
const s0 = yc + 58, yDark = H - 170;
const swell = (x, y) => 3.5 * Math.sin(x / 38 + y / 23) + 2 * noise(x / 50, y / 40, 10);
let y = s0;
while (y < H + 6) {
  const d = (y - s0) / (H - s0);
  const gap = 16 - 11.5 * Math.pow(d, 0.75);
  const len = 8 + 200 * Math.pow(d, 1.8);
  const wd = 2 + 0.6 * Math.pow(d, 2);
  let x = -10 + rand() * 30;
  while (x < W + 10) {
    const l = len * (0.4 + rand() * 0.9), p = [];
    for (let k = 0; k <= 8; k++) { const xx = x + l * k / 8; p.push([xx, y + swell(xx, y) - 1.5 * Math.sin(Math.PI * k / 8) * (1 - d)]); }
    path(p, t => Math.max(2, wd * (0.65 + 0.45 * Math.sin(Math.PI * t))), false);
    x += l + 7 + rand() * (46 * Math.pow(1 - d, 1.5) + 5);
  }
  y += gap;
}
// the line: a clear channel through the light water, then cut white into the dark
ink(false);
path([[LX(s0 - 12), s0 - 12], [LX(yDark), yDark]], t => 9 - 3 * t, false);
path([[LX(yDark - 2), yDark - 2], [LX(ye), ye]], 4, false);
ink(true);
path([[x5, yc], [LX(yc + 34), yc + 34], [LX(yDark), yDark]], t => (t < 0.07 ? 4.4 - 20 * t : 3), false);
