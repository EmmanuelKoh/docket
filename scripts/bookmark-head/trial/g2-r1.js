// g2-r1  THE STAIRS, DOWN
// The staircase seen from the top, falling away: each floor smaller than the one
// above, the walls closing in, the flights shrinking toward a dark that has no floor.
// Every door on the way down is shut and black but one, open a crack, a blade of
// light out of it. The head: the nearest flight, the first steps down from the
// garret, huge and close, cut by every edge.

const r = 0.72, h0 = 270, yTop = -40, VP = yTop + h0 / (1 - r);
const sc = v => Math.pow(r, v);
const T = (u, v) => [124 + (u - 124) * sc(v), yTop + h0 * (1 - sc(v)) / (1 - r)];
const vOf = y => Math.log(1 - (y - yTop) * (1 - r) / h0) / Math.log(r);   // screen row back to depth
const poly = pts => {                                                       // map a section polygon, edges subdivided
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const [u0, v0] = pts[i], [u1, v1] = pts[(i + 1) % pts.length];
    for (let k = 0; k < 6; k++) out.push(T(u0 + (u1 - u0) * k / 6, v0 + (v1 - v0) * k / 6));
  }
  return out;
};
const LU = 56, RU = 192, slab = 0.075, n = 10;

// the walls of the shaft, seen past the stair, closing in toward the dark
const inShaft = (x, y) => { if (y >= VP) return false; const v = vOf(y); return Math.abs(x - 124) < 124 * sc(v); };
mask((x, y) => !inShaft(x, y));
for (let k = -40; k <= 40; k++) { const a = Math.PI / 2 + k * 0.0125; line(124, VP, 124 + 1400 * Math.cos(a), VP - 1400 * Math.sin(a), 2); }
tone((x, y) => Math.min(0.45, 0.15 + 0.3 * y / H));
mask();
// the back wall of the stair: dirty plaster, darker as it goes down
mask((x, y) => inShaft(x, y));
tone((x, y) => { const v = y < VP ? vOf(y) : 9; return Math.max(0, Math.min(0.46, 0.04 + 0.42 * (1 - sc(v * 0.9)) + 0.06 * noise(x / (6 + 20 * sc(v)), y / (6 + 20 * sc(v)), 1))); });
mask();

const openF = 2;
for (let f = 0; f < 9; f++) {
  // the window on the half-landing
  const wv0 = f + 0.12, wv1 = f + 0.44;
  ink(false); fill(poly([[200, wv0], [238, wv0], [238, wv1], [200, wv1]])); ink(true);
  mask(poly([[200, wv0], [238, wv0], [238, wv1], [200, wv1]])); tone(0.14); mask();
  const fw = Math.max(2, 4 * sc(f));
  path(poly([[200, wv0], [238, wv0], [238, wv1], [200, wv1]]), fw, true);
  path([T(219, wv0), T(219, wv1)], Math.max(2, 3 * sc(f)), false);
  path([T(200, (wv0 + wv1) / 2), T(238, (wv0 + wv1) / 2)], Math.max(2, 3 * sc(f)), false);
  // the flat's door on the landing below
  const dv0 = f + 1 - 0.4, dv1 = f + 1;
  const door = poly([[10, dv0], [46, dv0], [46, dv1], [10, dv1]]);
  if (f === openF) {
    fill(door);
    // open a crack: a slit of light, and the light it lets out across the landing and the steps
    ink(false);
    const [sx0, sy0] = T(46, dv0 + 0.02), [sx1, sy1] = T(46, dv1);
    rect(sx0 - 3, sy0, 3, sy1 - sy0);
    fill([[sx0, sy0 + 2], [sx1, sy1], T(150, f + 1.42), T(160, f + 1.3)]);
    ink(true);
  } else {
    fill(door);
    ink(false);
    path(poly([[14, dv0 + 0.04], [42, dv0 + 0.04], [42, dv1 - 0.02], [14, dv1 - 0.02]]), Math.max(2, 3 * sc(f)), true);
    ink(true);
  }
}
// landings and flights, cut black
for (let f = 0; f < 10; f++) {
  fill(poly([[-30, f], [LU, f], [LU, f + slab], [-30, f + slab]]));
  fill(poly([[RU, f + 0.5], [278, f + 0.5], [278, f + 0.5 + slab], [RU, f + 0.5 + slab]]));
  for (const [ua, va, ub, vb] of [[LU, f, RU, f + 0.5], [RU, f + 0.5, LU, f + 1]]) {
    const p = [[ua, va]];
    for (let i = 0; i < n; i++) {
      const u0 = ua + (ub - ua) * i / n, u1 = ua + (ub - ua) * (i + 1) / n, v1 = va + (vb - va) * (i + 1) / n;
      p.push([u0, v1], [u1, v1]);
    }
    p.push([ub, vb + slab], [ua, va + slab * 1.8]);
    const out = [];
    for (let i = 0; i < p.length; i++) {
      const [u0, v0] = p[i], [u1, v1] = p[(i + 1) % p.length];
      const steps = Math.abs(u1 - u0) > 30 ? 8 : 1;
      for (let k = 0; k < steps; k++) out.push(T(u0 + (u1 - u0) * k / steps, v0 + (v1 - v0) * k / steps));
    }
    fill(out);
  }
}
// where it all goes
fill(arc(124, VP + 4, 26, 0, Math.PI * 2));
rect(0, VP, W, H - VP + 4);
