// g1-B  EIGHTY-FOUR DAYS
// A tally kept by hand. The head: the days with the boy, in doubled strokes, rows
// cut by the edges. The piece: the forty-four days alone in single heavy strokes,
// four groups to a row; then four more marks, and the fifth does not stop. It runs
// on, alone, down the empty field and out of it.

const mark = (x, y, h, w, dbl) => {
  const tilt = (rand() - 0.5) * 0.08, bow = (rand() - 0.5) * 3, hh = h * (0.92 + rand() * 0.14);
  const p = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    p.push([x + tilt * hh * t + bow * Math.sin(Math.PI * t), y + hh * t]);
  }
  const wf = t => w * (0.7 + 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.15)));
  path(p, wf, false);
  if (dbl) path(p.map(([a, b]) => [a + 5, b + 1]), wf, false);
};
const strike = (x0, y0, x1, y1, w) => {
  const p = [], bow = (rand() - 0.5) * 4;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    p.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + bow * Math.sin(Math.PI * t)]);
  }
  path(p, t => w * (0.65 + 0.5 * Math.sin(Math.PI * t)), false);
};
const group = (x, y, h, w, sp, dbl) => {
  for (let i = 0; i < 4; i++) mark(x + i * sp, y, h, w, dbl);
  strike(x - 6, y + h * 0.8, x + 3 * sp + (dbl ? 11 : 6) + 6, y + h * 0.2, w);
};

// the head: days with the boy, doubled, the rows running past the edges
for (let gx = -22; gx < W; gx += 58) group(gx, -10, 32, 2, 12, true);
for (let gx = 6; gx < W; gx += 58) group(gx, 27, 34, 2, 12, true);

// the piece: forty-four days alone
const y0 = plate.bottom + 26, h = 48;
for (let r = 0; r < 2; r++)
  for (let g = 0; g < 4; g++) group(18 + g * 58, y0 + r * 72, h, 4, 11, false);
const yc = y0 + 2 * 72;
for (let i = 0; i < 4; i++) mark(18 + i * 11, yc, h, 4, false);

// the eighty-fifth: starts as a mark and does not stop
const x5 = 18 + 4 * 11 + 1, xe = 150;
const p5 = [];
for (let i = 0; i <= 60; i++) {
  const t = i / 60;
  p5.push([x5 + (xe - x5) * t, yc + (H + 12 - yc) * t]);
}
path(p5, t => 2 + 2.4 * Math.max(0, 1 - t * 7), false);
