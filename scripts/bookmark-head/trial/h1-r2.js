// DUNE, r2 (from r1): the walk without rhythm.
// Crests swell into black slip faces and thin out again at uneven spacing;
// ripples only in the hollows. The prints are now feet (heel, arch, ball) in a
// gait that never repeats. The head is the walk seen close: a slip face in
// shadow fills the strip on the diagonal and three bare feet go down it,
// cut white into the shadow.

function ph(x, y) {
  const A = 18 + 26*(0.5 + 0.5*Math.sin(y*0.0061 + 0.8));
  return y + A*Math.sin(x*0.017 + y*0.0042 + 0.6) + 22*noise(x*0.011, y*0.0055, 1) + 40;
}
function band(p) {
  const P = 112;
  return p/P + 0.17*Math.sin(p/P*2.3 + 1.2);
}
function lee(x, k) {
  const n = noise(x*0.012 + k*5.3, k*1.9, 2) + 0.25;
  return 0.012 + 0.42*Math.pow(Math.max(0, n), 1.3);
}

mask((x, y) => {
  if (y < head || y > H - 30) return false;
  const u = band(ph(x, y)), k = Math.floor(u), f = u - k;
  return f < lee(x, k);
});
rect(0, head, W, H - head);
mask();

mask((x, y) => {
  if (y < head || y > H - 30) return false;
  const p = ph(x, y), u = band(p), k = Math.floor(u), f = u - k, s = lee(x, k);
  if (f < s + 0.03) return false;
  const t = (f - s)/(1 - s);
  const r = (p + 2.4*Math.sin(x*0.11 + 3*noise(x*0.02, y*0.02, 3)))/7;
  if (r - Math.floor(r) > 0.3) return false;
  return t + 0.3*noise(x*0.03, y*0.03, 4) < 0.26*(0.4 + s*2.4);
});
rect(0, head, W, H - head);
mask();

// a bare foot: heel at (fx, fy), pointing along (ux, uy), length L; m = 1 right, -1 left
const SOLE = [[0, 0], [0.02, 0.10], [0.10, 0.16], [0.25, 0.16], [0.45, 0.17], [0.62, 0.20],
  [0.74, 0.20], [0.80, 0.16], [0.83, 0.02], [0.80, -0.20], [0.70, -0.22], [0.60, -0.20],
  [0.48, -0.08], [0.35, -0.06], [0.22, -0.13], [0.10, -0.15], [0.02, -0.10]];
const TOES = [[0.90, -0.13, 0.07], [0.92, -0.01, 0.055], [0.91, 0.08, 0.05], [0.88, 0.15, 0.045], [0.84, 0.21, 0.04]];
function foot(fx, fy, ux, uy, L, m) {
  const at = (a, c) => [fx + a*L*ux - c*m*L*uy, fy + a*L*uy + c*m*L*ux];
  const c = at(0.45, 0);
  ink(!get(Math.round(c[0]), Math.round(c[1])));
  fill(SOLE.map(p => at(p[0], p[1])));
  if (L >= 18) for (const t of TOES) { const q = at(t[0], t[1]); disc(q[0], q[1], Math.max(1.6, t[2]*L)); }
  ink(true);
}

// the trail: a gait that never repeats
function tx(y) { return 124 + 78*Math.sin(y*0.0052 + 2.4) + 26*noise(5.5, y*0.008, 5); }
const gaits = [12, 6, 17, 10, 26, 8, 14, 20, 0, 11, 32, 9];
let y = plate.bottom + 4, side = 1, last = -1;
while (y < H - 16) {
  const x = tx(y);
  const dx = tx(y + 3) - tx(y - 3);
  const n = Math.hypot(dx, 6);
  const ux = dx/n, uy = 6/n;
  const tw = (rand() - 0.5)*0.35;                 // each foot set down a little askew
  const vx = ux*Math.cos(tw) - uy*Math.sin(tw), vy = ux*Math.sin(tw) + uy*Math.cos(tw);
  foot(x + side*3.4*uy - 5*vx, y - side*3.4*ux - 5*vy, vx, vy, 11, side);
  let gi;
  do { gi = Math.floor(rand()*gaits.length); } while (gi === last);
  last = gi;
  side = -side;
  y += gaits[gi] + 3;
}

// the head, close: a slip face in shadow across the strip, three feet going down it
mask((x, y) => y < head);
function crest(x) { return 38 - x*0.30 + 6*Math.sin(x*0.03 + 0.5); }
function toe(x) { return crest(x) + 46 + 8*Math.sin(x*0.02 + 2.2); }
mask((x, y) => y < head && y >= crest(x) && y < toe(x));
rect(0, 0, W, head);
mask((x, y) => y < head);
// wind ripples on the lit side, above the crest
for (let k = 1; k < 6; k++) {
  let pts = [];
  for (let x = -4; x <= W + 4; x += 4) {
    const yy = crest(x) - 8*k - 2*Math.sin(x*0.08 + k);
    if (noise(x*0.02, k*3.1, 6) > -0.15) pts.push([x, yy]);
    else { if (pts.length > 1) path(pts, 2); pts = []; }
  }
  if (pts.length > 1) path(pts, 2);
}
// a fringe of ripples below the toe, right
for (let k = 1; k < 4; k++) {
  const pts = [];
  for (let x = 120; x <= W + 4; x += 4) pts.push([x, toe(x) + 6*k + 2*Math.sin(x*0.09 + k)]);
  path(pts, 2);
}
const steps = [[150, 2, -1], [114, 20, 1], [82, 38, -1]];
for (const s of steps) {
  const a = 2.0 + 0.08*s[2];
  foot(s[0] + 13*Math.cos(a + 0.5*Math.PI)*s[2], s[1], Math.cos(a), Math.sin(a), 30, s[2]);
}
mask();
