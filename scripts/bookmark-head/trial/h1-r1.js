// DUNE, r1 (from A): the walk without rhythm.
// The dunes are no longer even stripes: each crest is a fine line that swells
// into a black slip face and thins out again, the crests come at uneven
// spacing, and the ripples are kept to the hollows. The trail is the subject:
// larger prints, heel and ball, in a gait that never repeats (hurry, halt,
// side-step, long stride). The head is the same walk seen close: a crest
// crossing the strip and three prints going over it.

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

// crests: a fine edge that swells into a shadowed slip face
mask((x, y) => {
  if (y < head) return false;
  const u = band(ph(x, y)), k = Math.floor(u), f = u - k;
  return f < lee(x, k);
});
rect(0, head, W, H - head);
mask();

// ripples only in the hollows below the slip faces
mask((x, y) => {
  if (y < head) return false;
  const p = ph(x, y), u = band(p), k = Math.floor(u), f = u - k, s = lee(x, k);
  if (f < s + 0.03) return false;
  const t = (f - s)/(1 - s);
  const r = (p + 2.4*Math.sin(x*0.11 + 3*noise(x*0.02, y*0.02, 3)))/7;
  if (r - Math.floor(r) > 0.3) return false;
  return t + 0.3*noise(x*0.03, y*0.03, 4) < 0.26*(0.4 + s*2.4);
});
rect(0, head, W, H - head);
mask();

// one print: ball and heel, along heading (ux, uy), size k
function print(fx, fy, ux, uy, k) {
  const ball = [], heel = [];
  for (let i = 0; i < 14; i++) {
    const a = i/14*Math.PI*2;
    const al = Math.sin(a), ac = Math.cos(a);
    ball.push([fx + (al*3.4 + 2.6)*k*ux + ac*2.5*k*uy, fy + (al*3.4 + 2.6)*k*uy - ac*2.5*k*ux]);
    heel.push([fx + (al*2.0 - 3.6)*k*ux + ac*1.9*k*uy, fy + (al*2.0 - 3.6)*k*uy - ac*1.9*k*ux]);
  }
  ink(!get(Math.round(fx), Math.round(fy)));
  fill(ball); fill(heel);
  ink(true);
}

// the trail: a gait that never repeats
function tx(y) { return 124 + 78*Math.sin(y*0.0052 + 2.4) + 26*noise(5.5, y*0.008, 5); }
const gaits = [9, 4, 13, 7, 21, 5, 11, 16, 3, 8, 26, 6];
let y = plate.bottom + 6, side = 1, last = -1;
while (y < H - 8) {
  const x = tx(y);
  const dx = tx(y + 3) - tx(y - 3);
  const n = Math.hypot(dx, 6);
  const ux = dx/n, uy = 6/n;
  print(x + side*3.6*uy, y - side*3.6*ux, ux, uy, 1);
  let gi;
  do { gi = Math.floor(rand()*gaits.length); } while (gi === last);
  last = gi;
  const g = gaits[gi];
  if (g === 3) { side = -side; continue; }      // a halt: feet together
  side = -side;
  y += g + 2;
}

// the head, close: a crest crossing the strip, three steps going over it
mask((x, y) => y < head);
function crest(x) { return 47 - x*0.17 + 7*Math.sin(x*0.024 + 0.5); }
function toe(x) { return crest(x) + 20 + 14*Math.sin(x*0.016 + 2.2) + 0.05*x; }
mask((x, y) => y < head && y >= crest(x) && y < toe(x));
rect(0, 0, W, head);
mask((x, y) => y < head);
// ripples on the windward side, above the crest, few
for (let k = 1; k < 5; k++) {
  let pts = [];
  for (let x = -4; x <= W + 4; x += 4) {
    if (noise(x*0.02, k*3.1, 6) > 0.05*k - 0.1) pts.push([x, crest(x) - 9*k - 2*Math.sin(x*0.09 + k)]);
    else { if (pts.length > 1) path(pts, 2); pts = []; }
  }
  if (pts.length > 1) path(pts, 2);
}
const hs = [[36, 12], [70, 30], [104, 48]];
for (let i = 0; i < hs.length; i++) {
  const ang = 1.05 + 0.12*(i - 1);
  print(hs[i][0] + (i % 2 ? 7 : -7), hs[i][1], Math.cos(ang), Math.sin(ang), 2.2);
}
mask();
