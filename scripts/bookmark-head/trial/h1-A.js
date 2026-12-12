// DUNE, A: the walk without rhythm.
// Dunes seen from above under a low sun from the head: each crest throws its
// slip face into shadow, wind ripples gather in the hollows. The dunes keep a
// beat. Across them runs a trail of steps that keeps none, so that nothing
// under the sand can count it. The head is the same sand, a crest crossing it.

const P = 116;
function ph(x, y) {
  return y + 34*Math.sin(x*0.019 + y*0.003 + 0.6) + 24*noise(x*0.010, y*0.005, 1) + 70;
}
function lee(x, k) {
  return 0.13 + 0.22*(0.5 + 0.5*noise(x*0.014 + k*7.1, k*1.7, 2));
}

// slip faces, in shadow
mask((x, y) => {
  const u = ph(x, y)/P, k = Math.floor(u), f = u - k;
  return f < lee(x, k);
});
rect(0, 0, W, H);
mask();

// wind ripples in the hollows, thinning out up the windward slope
mask((x, y) => {
  const p = ph(x, y), u = p/P, k = Math.floor(u), f = u - k, s = lee(x, k);
  if (f < s + 0.025) return false;
  const t = (f - s)/(1 - s);
  const r = (p + 2.6*Math.sin(x*0.12 + 3*noise(x*0.02, y*0.02, 3)))/7;
  if (r - Math.floor(r) > 0.3) return false;
  return t + 0.4*noise(x*0.03, y*0.03, 4) < 0.5;
});
rect(0, 0, W, H);
mask();

// the trail: no two steps the same length
function tx(y) { return 124 + 64*Math.sin(y*0.0047 + 2.0) + 30*noise(5.5, y*0.007, 5); }
let y = 2, side = 1;
while (y < H - 3) {
  const x = tx(y);
  const dx = tx(y + 2) - tx(y - 2);
  const n = Math.hypot(dx, 4);
  const ux = dx/n, uy = 4/n;
  const fx = x + side*3.4*uy, fy = y - side*3.4*ux;
  const pts = [];
  for (let i = 0; i < 12; i++) {
    const a = i/12*Math.PI*2;
    const along = Math.sin(a)*3.6, across = Math.cos(a)*2.3;
    pts.push([fx + along*ux + across*uy, fy + along*uy - across*ux]);
  }
  ink(!get(Math.round(fx), Math.round(fy)));
  fill(pts);
  side = -side;
  y += 6 + 20*rand()*rand();
}
ink(true);
