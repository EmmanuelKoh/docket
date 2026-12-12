// g3-B  THE FIREFLY
// Night on the dormitory roof. Low down, the water tank and the rail, black. Out of
// the dark by the rail a firefly goes up: its pale light drawn as the trail it leaves
// on the eye, bright and wide where it started, looping, blinking out and on again,
// thinner and further apart as it rises, until the night has it.
// The head: the last of the trail, high in the night, going out of the top.

// the flight: a slow wandering climb, with loops low down
const pts = [];
{
  let x = 70, y = 880, a = -1.2, v = 3;
  for (let s = 0; s < 900 && y > -30; s++) {
    const low = Math.max(0, (y - 500) / 400);
    a += 0.16 * noise(s / 40, 0, 1) + 0.09 * low * Math.sin(s / 14);
    a += 0.04 * (-Math.PI / 2 - a);                      // it keeps climbing
    if (x < 24) a += 0.08; if (x > W - 24) a -= 0.08;
    x += v * Math.cos(a); y += v * Math.sin(a);
    pts.push([x, y]);
  }
}
// distance to the trail, on a coarse grid, for the glow round it
const CS = 4, GW = Math.ceil(W / CS) + 1, GH = Math.ceil(H / CS) + 1;
const D = new Float32Array(GW * GH).fill(99);
for (let i = 0; i < pts.length; i += 2) {
  const [px, py] = pts[i], ci = Math.round(px / CS), cj = Math.round(py / CS);
  for (let j = cj - 8; j <= cj + 8; j++) for (let k = ci - 8; k <= ci + 8; k++) {
    if (k < 0 || j < 0 || k >= GW || j >= GH) continue;
    const d = Math.hypot(k * CS - px, j * CS - py);
    if (d < D[j * GW + k]) D[j * GW + k] = d;
  }
}
const dAt = (x, y) => D[Math.min(GH - 1, Math.max(0, Math.round(y / CS))) * GW + Math.min(GW - 1, Math.max(0, Math.round(x / CS)))];

// the night: a dark field of dots, the glow lifting it near the trail
tone((x, y) => {
  const glow = Math.exp(-dAt(x, y) / 14) * (0.5 + 0.5 * Math.max(0, (y - 100) / H));
  return Math.max(0, Math.min(0.44, 0.4 + 0.05 * noise(x / 30, y / 30, 2) - 0.36 * glow));
});

// the trail: blinks on and off, wide and close low down, thin and sparse high up
ink(false);
let i = 0;
while (i < pts.length - 2) {
  const t = 1 - pts[i][1] / H;                         // 0 low, 1 high
  const on = Math.round(18 - 10 * t + 6 * rand()), off = Math.round(3 + 18 * t * t + 4 * rand());
  const seg = pts.slice(i, Math.min(pts.length, i + on));
  const w0 = Math.max(3, 6.5 - 3.5 * t);
  if (seg.length > 1) path(seg, s => w0 * (0.75 + 0.25 * Math.sin(Math.PI * s)), false);
  i += on + off;
}
ink(true);

// the roof: the rail and the water tank on its legs
const rail = H - 70;
rect(-4, rail, W + 8, 4);
for (let x = 6; x < W; x += 14) rect(x, rail, 3, 70);
rect(-4, H - 24, W + 8, 28);
fill([[150, H - 24], [158, H - 150], [W + 6, H - 150], [W + 6, H - 24]]);
rect(146, H - 168, W - 140, 20);
fill(arc(W + 30, H - 168, 96, Math.PI, Math.PI * 2));
ink(false);
for (let k = 0; k < 4; k++) line(164, H - 140 + k * 28, W + 6, H - 140 + k * 28, 3);
ink(true);
