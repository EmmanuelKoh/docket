// g1-C  THE CURRENT
// The Gulf Stream seen from above, as one flow of lines that never stops. The head:
// the skiff from above, cut by the edge, the old man a dark round in it, coils of line.
// From its bow one straight line goes down through all the moving water: the only
// thing in the field that does not bend.

const ang = (x, y) => -0.32 + 0.75 * noise(x / 120, y / 140, 3) + 0.25 * noise(x / 40, y / 40, 4);
const sep = (x, y) => 5 + 8 * Math.pow(0.5 + 0.5 * noise(x / 90, y / 120, 5), 2) * (1 - 0.5 * y / H);

// the skiff, from above
const S = [-38, 12], B = [198, 46];
const dx = B[0] - S[0], dy = B[1] - S[1], L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
const hw = u => 17 * Math.pow(Math.max(0, Math.sin(Math.PI * (0.18 + 0.82 * u))), 0.55);
const outline = inset => {
  const a = [], b = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40, w = Math.max(0, hw(u) - inset), cx = S[0] + dx * u, cy = S[1] + dy * u;
    a.push([cx + nx * w, cy + ny * w]);
    b.unshift([cx - nx * w, cy - ny * w]);
  }
  return a.concat(b);
};
const at = (u, v) => [S[0] + dx * u + nx * v, S[1] + dy * u + ny * v];

// occupancy, so the flow keeps its spacing and parts round the boat and the line
const CS = 2, GW = Math.ceil(W / CS) + 1, GH = Math.ceil(H / CS) + 1;
const occ = new Uint8Array(GW * GH);
const put = (x, y) => {
  const i = Math.floor(x / CS), j = Math.floor(y / CS);
  if (i >= 0 && j >= 0 && i < GW && j < GH) occ[j * GW + i] = 1;
};
const near = (x, y, r) => {
  const i0 = Math.floor((x - r) / CS), i1 = Math.floor((x + r) / CS);
  const j0 = Math.floor((y - r) / CS), j1 = Math.floor((y + r) / CS);
  for (let j = Math.max(0, j0); j <= Math.min(GH - 1, j1); j++)
    for (let i = Math.max(0, i0); i <= Math.min(GW - 1, i1); i++)
      if (occ[j * GW + i]) {
        const cx = i * CS + 1, cy = j * CS + 1;
        if ((cx - x) * (cx - x) + (cy - y) * (cy - y) < r * r) return true;
      }
  return false;
};

// keep-out: the hull with a margin, and a channel round the line
const ex = 92, ey = H + 10;
for (let i = 0; i <= 80; i++)
  for (let v = -hw(i / 80) - 4; v <= hw(i / 80) + 4; v += 1.5) { const [x, y] = at(i / 80, v); put(x, y); }
for (let y = B[1]; y <= ey; y += 1.5) {
  const t = (y - B[1]) / (ey - B[1]), x = B[0] + (ex - B[0]) * t;
  for (let o = -6; o <= 6; o += 1.5) put(x + o, y);
}

// trace the flow
const trace = (sx, sy) => {
  const pts = [[sx, sy]];
  for (const dir of [1, -1]) {
    let x = sx, y = sy;
    for (let k = 0; k < 500; k++) {
      const a = ang(x, y);
      x += dir * 2 * Math.cos(a);
      y += dir * 2 * Math.sin(a);
      if (x < -6 || x > W + 6 || y < -6 || y > H + 6) break;
      if (near(x, y, sep(x, y) * 0.6)) break;
      if (dir === 1) pts.push([x, y]); else pts.unshift([x, y]);
    }
  }
  return pts;
};
for (let gy = 0; gy < H; gy += 4)
  for (let gx = (gy * 7) % 4; gx < W; gx += 4) {
    const x = gx + rand() * 3, y = gy + rand() * 3;
    if (near(x, y, sep(x, y))) continue;
    const p = trace(x, y);
    if (p.length < 10) continue;
    const heavy = noise(x / 70, y / 70, 6) > 0.25;
    path(p, t => (heavy ? 3 : 2) * (t < 0.06 || t > 0.94 ? 0.75 : 1), false);
    for (const [px, py] of p) put(px, py);
  }

// the skiff
fill(outline(0));
ink(false);
fill(outline(4));
ink(true);
mask(outline(4));
tone(0.14);
mask();
for (const u of [0.3, 0.62]) { const a = at(u, -hw(u)), b = at(u, hw(u)); line(a[0], a[1], b[0], b[1], 3); }
const [mx, my] = at(0.44, 1);
disc(mx, my, 8);                                   // the old man, his hat from above
const [kx, ky] = at(0.16, -2);
path(arc(kx, ky, 4, 0, Math.PI * 2), 2, true);     // coils of spare line
path(arc(kx, ky, 8, 0, Math.PI * 2), 2, true);

// the line: over his shoulder, out at the bow, down through the current
line(mx, my, B[0], B[1], 2);
line(B[0], B[1], ex, ey, 2);
