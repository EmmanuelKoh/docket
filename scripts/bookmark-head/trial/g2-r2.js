// g2-r2  THE STAIRS, DOWN
// The staircase seen from the top, falling away: each floor smaller than the one
// above, the walls closing in, the flights and their iron rails shrinking toward a
// dark with no floor. Every door on the way down is shut and black but one, open a
// crack, and a blade of light comes out of it across the landing and the steps.
// The head: the first flight down from the garret, huge and close, its rail and
// bars cut by every edge.

const r = 0.72, yTop = -40, h0 = (H + 40 - yTop) * (1 - r), VP = yTop + h0 / (1 - r);
const sc = v => Math.pow(r, v);
const T = (u, v) => [124 + (u - 124) * sc(v), yTop + h0 * (1 - sc(v)) / (1 - r)];
const vOf = y => Math.log(1 - (y - yTop) * (1 - r) / h0) / Math.log(r);
const poly = (pts, k = 8) => {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [u0, v0] = pts[i], [u1, v1] = pts[(i + 1) % pts.length];
    for (let j = 0; j < k; j++) out.push(T(u0 + (u1 - u0) * j / k, v0 + (v1 - v0) * j / k));
  }
  return out;
};
const LU = 56, RU = 192, slab = 0.08, n = 10, RAIL = 0.24;

// the side walls of the shaft: plaster darkening downward, a few courses running in
const inShaft = (x, y) => y < VP && Math.abs(x - 124) < 124 * sc(vOf(y));
mask((x, y) => !inShaft(x, y));
tone((x, y) => Math.max(0, Math.min(0.42, 0.1 + 0.32 * Math.pow(y / H, 1.3) + 0.05 * noise(x / 12, y / 30, 4))));
mask();
mask((x, y) => !inShaft(x, y) && Math.hypot(x - 124, y - VP) > 160);
for (let k = -14; k <= 14; k++) { const a = Math.PI / 2 + k * 0.034; line(124, VP, 124 + 1400 * Math.cos(a), VP - 1400 * Math.sin(a), 2); }
mask();
// the back wall of the stair
mask((x, y) => inShaft(x, y));
tone((x, y) => { const v = vOf(y); return Math.max(0, Math.min(0.46, 0.04 + 0.42 * (1 - sc(v * 0.85)) + 0.05 * noise(x / (5 + 20 * sc(v)), y / (5 + 20 * sc(v)), 1))); });
mask();

const openF = 1;
let blade = null;
for (let f = 0; f < 10; f++) {
  if (f > 0) {   // the window on the half-landing (none in the head)
    const wv0 = f + 0.12, wv1 = f + 0.44, win = poly([[202, wv0], [238, wv0], [238, wv1], [202, wv1]]);
    ink(false); fill(win); ink(true);
    mask(win); tone(0.22); mask();
    path(win, Math.max(2, 4 * sc(f)), true);
    path([T(220, wv0), T(220, wv1)], Math.max(2, 3 * sc(f)), false);
  }
  // the flat's door on the landing below
  const dv0 = f + 1 - 0.42, dv1 = f + 1;
  fill(poly([[8, dv0], [46, dv0], [46, dv1], [8, dv1]]));
  if (f === openF) {
    const [ax, ay] = T(46, dv0 + 0.03), [bx, by] = T(46, dv1);
    blade = [[ax - 4, ay], [ax, ay], T(240, f + 1.62), T(240, f + 1.86), [bx, by], [bx - 4, by]];
  } else {
    ink(false);
    path(poly([[13, dv0 + 0.05], [41, dv0 + 0.05], [41, dv1 - 0.03], [13, dv1 - 0.03]]), Math.max(2, 3 * sc(f)), true);
    ink(true);
  }
}
// the light from the one open door: a blade across the landing, the steps, the wall
ink(false); fill(blade); ink(true);

// landings and flights, cut black; the iron rail over each flight
for (let f = 0; f < 11; f++) {
  fill(poly([[-30, f], [LU, f], [LU, f + slab], [-30, f + slab]]));
  fill(poly([[RU, f + 0.5], [278, f + 0.5], [278, f + 0.5 + slab], [RU, f + 0.5 + slab]]));
  for (const [ua, va, ub, vb] of [[LU, f, RU, f + 0.5], [RU, f + 0.5, LU, f + 1]]) {
    const p = [[ua, va]];
    for (let i = 0; i < n; i++) {
      const u0 = ua + (ub - ua) * i / n, u1 = ua + (ub - ua) * (i + 1) / n, v1 = va + (vb - va) * (i + 1) / n;
      p.push([u0, v1], [u1, v1]);
    }
    p.push([ub, vb + slab], [ua, va + slab * 2]);
    const out = [];
    for (let i = 0; i < p.length; i++) {
      const [u0, v0] = p[i], [u1, v1] = p[(i + 1) % p.length];
      const k = Math.abs(u1 - u0) > 30 ? 10 : 1;
      for (let j = 0; j < k; j++) out.push(T(u0 + (u1 - u0) * j / k, v0 + (v1 - v0) * j / k));
    }
    fill(out);
    // the rail, and a bar on every other step
    const s = sc(va);
    const rail = [];
    for (let j = 0; j <= 12; j++) { const t = j / 12; rail.push(T(ua + (ub - ua) * t, va + (vb - va) * t - RAIL)); }
    path(rail, Math.max(2, 7 * s), false);
    for (let i = 1; i < n; i += 2) {
      const t = (i + 0.5) / n, u = ua + (ub - ua) * t, v = va + (vb - va) * (i + 1) / n;
      path([T(u, v), T(u, va + (vb - va) * t - RAIL)], Math.max(2, 3.4 * s), false);
    }
  }
}
// where it goes: no floor, only the dark closing
mask((x, y) => y > VP - 120);
tone((x, y) => Math.min(0.5, Math.max(0, (y - (VP - 120)) / 120 * 0.5)));
mask();
