// MERE CHRISTIANITY, r2 (from r1): a level up.
// Under the title a few loose strokes come down through bare paper; lower,
// they close into squares, the squares settle and fold into cubes, and the
// cubes lock into a solid that rises unevenly from the foot, higher in some
// places than others, a shape against the lighter field. The head is the next
// level: one cube too large for the strip, seen at its corner and turned so
// that its faces are unequal: a steep hatched face, a black face, and the
// lit top running out of the strip.

const s = 19, c30 = 0.866;
const y0 = plate.bottom + 6;
const colW = 2*c30*s;

function cube(vx, vy, e, sp, lw) {
  ink(false);
  fill([[vx, vy - e - 2], [vx + c30*e + 2, vy - e/2 - 1], [vx + c30*e + 2, vy + e/2 + 1],
        [vx, vy + e + 2], [vx - c30*e - 2, vy + e/2 + 1], [vx - c30*e - 2, vy - e/2 - 1]]);
  ink(true);
  fill([[vx, vy], [vx + c30*e, vy - e/2], [vx + c30*e, vy + e/2], [vx, vy + e]]);
  for (let x = vx - sp*0.6; x > vx - c30*e + 1; x -= sp) {
    const yt = vy + (x - vx)*(0.5/c30);
    line(x, yt + 1, x, yt + e - 1, lw);
  }
  path([[vx, vy], [vx + c30*e, vy - e/2], [vx, vy - e], [vx - c30*e, vy - e/2]], lw, true);
  path([[vx - c30*e, vy - e/2], [vx - c30*e, vy + e/2], [vx, vy + e], [vx, vy]], lw, false);
}
function corners(cx, cy, e, a) {
  const p = [];
  for (let k = 0; k < 4; k++) {
    const t = a + Math.PI/4 + k*Math.PI/2;
    p.push([cx + Math.cos(t)*e*0.7071, cy + Math.sin(t)*e*0.7071]);
  }
  return p;
}
function square(cx, cy, e, a, filled) {
  const p = corners(cx, cy, e, a);
  if (filled) {
    for (let t = 0.18; t < 0.9; t += 5/e) {
      line(p[0][0] + t*(p[1][0] - p[0][0]), p[0][1] + t*(p[1][1] - p[0][1]),
           p[3][0] + t*(p[2][0] - p[3][0]), p[3][1] + t*(p[2][1] - p[3][1]), 2);
    }
  }
  path(p, 3, true);
}
function stick(cx, cy, e, a) {
  line(cx - Math.cos(a)*e/2, cy - Math.sin(a)*e/2, cx + Math.cos(a)*e/2, cy + Math.sin(a)*e/2, 3);
}

for (let r = 0; ; r++) {
  const vy = y0 + s + r*1.5*s;
  if (vy > H + s) break;
  for (let c = -1; c < 9; c++) {
    const vx = c*colW + (r % 2 ? colW/2 : 0);
    const L = 3.2*Math.pow((vy - y0)/(H - y0), 0.85) + 0.75*noise(vx*0.011, 0.5, 3)
      + 0.35*noise(vx*0.025, vy*0.02, 1) - 0.25;
    const jx = (rand() - 0.5), jy = (rand() - 0.5), ja = (rand() - 0.5);
    if (L >= 2.15) {
      cube(vx, vy, s, 5, 2);
    } else if (L >= 1.45) {
      const loose = 2.15 - L;
      square(vx + jx*loose*16, vy + jy*loose*16, s, ja*loose*1.6, rand() < 0.5);
    } else if (L >= 0.75) {
      const loose = 1.45 - L + 0.5;
      square(vx + jx*loose*20, vy + jy*loose*20, s, ja*2.4, false);
    } else if (L >= 0.1) {
      const p = corners(vx, vy, s, ja*3);
      const n = 2 + Math.floor(rand()*2);
      for (let k = 0; k < n; k++) {
        const a0 = p[k], a1 = p[(k + 1) % 4];
        const ox = (rand() - 0.5)*14, oy = (rand() - 0.5)*14;
        line(a0[0] + ox, a0[1] + oy, a1[0] + ox + (rand() - 0.5)*6, a1[1] + oy + (rand() - 0.5)*6, 3);
      }
    } else if (rand() < 0.15 + 2.2*Math.max(0, L + 0.1)) {
      stick(vx + jx*20, vy + jy*20, s, rand()*Math.PI);
    }
  }
}

// the head: the next level, one cube too large for the strip, turned
mask((x, y) => y < head);
const V = [120, 44], e = 320;
const A = [Math.cos(0.32)*e, -Math.sin(0.32)*e];      // the shallow edge, to the right
const B = [-Math.cos(0.87)*e, -Math.sin(0.87)*e];     // the steep edge, to the left
const D = [0, e];
const add = (p, q) => [p[0] + q[0], p[1] + q[1]];
// black face
fill([V, add(V, A), add(add(V, A), D), add(V, D)]);
// hatched face
mask((x, y) => {
  if (y >= head || x >= V[0]) return false;
  const yEdge = V[1] + (x - V[0])*(B[1]/B[0]);
  return y > yEdge;
});
hatch(12, Math.PI/2, 5);
mask((x, y) => y < head);
// edges
line(V[0], V[1], V[0] + A[0], V[1] + A[1], 5);
line(V[0], V[1], V[0] + B[0], V[1] + B[1], 5);
line(V[0], V[1], V[0], V[1] + 40, 5);
mask();
