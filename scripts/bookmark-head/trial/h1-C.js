// DUNE, C: the water rings.
// Among the desert people a man's water is counted in metal rings on a cord,
// and when he dies his water is the tribe's. A cord hangs down the strip,
// almost bare; at its foot the rings have run together, heavy, on the knot.
// The head is close by: the great ring the cord hangs from, and the rope.

function pt(cx, cy, rx, ry, th, a) {
  const x = Math.cos(a)*rx, y = Math.sin(a)*ry;
  return [cx + x*Math.cos(th) - y*Math.sin(th), cy + x*Math.sin(th) + y*Math.cos(th)];
}
function inE(x, y, cx, cy, rx, ry, th) {
  const dx = x - cx, dy = y - cy;
  const u = dx*Math.cos(th) + dy*Math.sin(th), v = -dx*Math.sin(th) + dy*Math.cos(th);
  return u*u/(rx*rx) + v*v/(ry*ry) <= 1;
}
function vOf(x, y, cx, cy, th) {
  return -(x - cx)*Math.sin(th) + (y - cy)*Math.cos(th);
}
function annulus(r, grow, half, cord) {
  const k = 1 - r.tk;
  return (x, y) => {
    if (!inE(x, y, r.cx, r.cy, r.rx + grow, r.ry + grow, r.th)) return false;
    if (inE(x, y, r.cx, r.cy, r.rx*k - grow, r.ry*k - grow, r.th)) return false;
    const v = vOf(x, y, r.cx, r.cy, r.th);
    if (half < 0 && v >= 0) return false;
    if (half > 0 && v < 0) return false;
    if (cord && Math.abs(x - cord(y)) < 5) return false;
    return true;
  };
}
function ring(r, cord) {
  const bx = r.cx - r.rx - 6, by = r.cy - r.rx - 6, bs = 2*r.rx + 12;
  // far half: the inner face, lit, behind the cord
  ink(false); mask(annulus(r, 2.5, -1, cord)); rect(bx, by, bs, bs); mask();
  ink(true); mask(annulus(r, 0, -1, cord)); hatch(5, 0.35, 2); mask();
  // near half: dark metal in front of the cord
  ink(false); mask(annulus(r, 2.5, 1, null)); rect(bx, by, bs, bs); mask();
  ink(true); mask(annulus(r, 0, 1, null)); rect(bx, by, bs, bs); mask();
  // a glint along the near half
  const m = 1 - r.tk/2, g = [];
  for (let a = 0.15*Math.PI; a <= 0.55*Math.PI; a += 0.04) g.push(pt(r.cx, r.cy, r.rx*m, r.ry*m, r.th, a));
  ink(false); path(g, 3); ink(true);
}

const knotY = Math.round(H*0.86);
function cordX(y) { return 116 + 16*Math.sin(y*0.0036 + 0.4) + 3*noise(1.1, y*0.01, 1); }

// the cord, twisted
const cp = [];
for (let y = head; y <= knotY; y += 4) cp.push([cordX(y), y]);
path(cp, 5);
ink(false);
for (let y = head; y < knotY; y += 6) line(cordX(y) - 3, y, cordX(y) + 3, y + 4, 2);
ink(true);

// the knot and its frayed ends
fill([[cordX(knotY) - 9, knotY - 4], [cordX(knotY) + 7, knotY - 7], [cordX(knotY) + 10, knotY + 5], [cordX(knotY) - 4, knotY + 9], [cordX(knotY) - 11, knotY + 3]]);
for (let e = -1; e <= 1; e += 2) {
  const x0 = cordX(knotY) + e*4;
  const p = smooth([[x0, knotY + 6], [x0 + e*10, knotY + 40], [x0 + e*6, knotY + 80], [x0 + e*16, knotY + 110]], false);
  path(p, 4);
  for (let f = -1; f <= 1; f++) line(x0 + e*16, knotY + 108, x0 + e*16 + f*5, knotY + 122 + Math.abs(f)*3, 2);
}

// the rings, from the knot up
const rings = [];
let cy = knotY - 10;
for (let i = 0; i < 12; i++) {
  const rx = 18 + rand()*30;
  const ry = rx*(0.28 + rand()*0.22);
  const th = (rand() - 0.5)*0.7;
  const tk = 0.2 + rand()*0.08;
  const cxr = cordX(cy) + (rand() - 0.5)*rx*0.8;
  rings.push({ cx: cxr, cy, rx, ry, th, tk });
  cy -= ry*0.9 + 4 + rand()*rand()*30;
}
for (const r of rings) ring(r, cordX);

// the head: close by, the ring the cord hangs from, and the rope over it
mask((x, y) => y < head);
const big = { cx: 124, cy: -40, rx: 190, ry: 78, th: -0.12, tk: 0.3 };
ink(true); mask(annulus(big, 0, 0, null)); hatch(5, 0.35, 2); mask();
mask((x, y) => y < head && annulus(big, 0, 1, null)(x, y));
rect(0, 0, W, head);
mask();
mask((x, y) => y < head);
const gl = [];
for (let a = 0.1*Math.PI; a <= 0.9*Math.PI; a += 0.02) gl.push(pt(big.cx, big.cy, big.rx*0.86, big.ry*0.86, big.th, a));
ink(false); path(gl, 3);
// the rope, thick, in front
const rx0 = 158;
const rope = [[rx0 - 6, -4], [rx0 - 2, 20], [rx0 + 4, 40], [rx0 + 2, head + 4]];
path(smooth(rope, false), 22);
ink(true);
path(smooth(rope, false), 16);
ink(false);
for (let y = -6; y < head + 6; y += 7) line(rx0 - 12, y, rx0 + 12, y + 9, 3);
ink(true);
mask();
