// g3-C  THE MEADOW, WITHOUT HER
// The meadow remembered in every blade: the grass leaning one way in the wind, the
// line of the hills, the dark of the wood at its edge. In it, walking away, a girl
// who is only the shape where the drawing stops: bare paper, read whole, nothing
// inside. The scene came back; her face would not.
// The head: the sky over the meadow, high and clear, one cloud caught in it.

const T0 = plate.bottom;
const HZ = T0 + 60;                                    // the far edge of the meadow
const ridge = x => HZ - 30 - 18 * Math.sin(x / 70 + 1) - 8 * noise(x / 30, 0, 1);

// the figure: from behind, long straight hair, a sweater, a skirt, walking
const fx = 150, fy = 600, s = 1.0;                       // the top of her head
const P = pts => pts.map(([x, y]) => [fx + x * s, fy + y * s]);
const her = [
  P(smooth([[-11, 6], [-9, -4], [0, -8], [9, -4], [11, 6], [12, 22], [14, 44], [10, 46], [-10, 46], [-14, 44], [-12, 22]], true)),  // head and hair
  P([[-22, 46], [22, 46], [28, 56], [32, 92], [30, 118], [24, 122], [-24, 122], [-30, 118], [-32, 92], [-28, 56]]),                // sweater
  P([[-24, 118], [24, 118], [34, 176], [-34, 176]]),                                                                              // skirt
  P([[-18, 176], [-8, 176], [-9, 232], [-17, 232]]), P([[6, 176], [16, 176], [20, 226], [12, 228]]),                              // legs
  P([[-32, 60], [-26, 58], [-30, 112], [-36, 112]]), P([[28, 58], [33, 60], [40, 108], [34, 110]])                                 // arms
];
const inHer = (x, y) => {
  for (const poly of her) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
    }
    if (c) return true;
  }
  return false;
};
const bx0 = fx - 45, bx1 = fx + 45, by0 = fy - 12, by1 = fy + 240;
const out = (x, y) => !(x > bx0 && x < bx1 && y > by0 && y < by1 && inHer(x, y));

// the hills and the wood
mask((x, y) => y > ridge(x) && y < HZ && out(x, y));
hatch(4, 0.15, 2);
mask();
mask((x, y) => y > HZ - 10 && y < HZ + 4);
tone(0.5);
mask();
for (let x = -4; x < W + 4; x += 5) { const h = 8 + 10 * (0.5 + 0.5 * noise(x / 12, 0, 2)); line(x, HZ - 6, x + 1, HZ - 6 - h, 3); }

// the meadow: strokes leaning in the wind, small and close-packed far off, long and loose near
let y = HZ + 4;
while (y < H + 30) {
  const d = (y - HZ) / (H - HZ);
  const len = 4 + 34 * Math.pow(d, 1.2), gap = 4 + 9 * d;
  for (let x = -20 + rand() * gap; x < W + 20; x += gap * (0.6 + rand() * 0.8)) {
    const yy = y + (rand() - 0.5) * gap, lean = 0.45 + 0.25 * noise(x / 60, yy / 60, 4);
    const p = [];
    for (let k = 0; k <= 5; k++) { const t = k / 5; p.push([x + lean * len * t * t, yy - len * t]); }
    if (p.some(([px, py]) => !out(px, py))) continue;
    path(p, t => Math.max(2, (2 + 1.6 * d) * (1 - 0.6 * t)), false);
  }
  y += 2.2 + 6 * d;
}

// ---- the head: the sky, high, one cloud in it
const cloud = [];
for (let k = 0; k < 40; k++) {
  const a = k / 40 * Math.PI * 2, r = 1 + 0.25 * Math.sin(a * 5 + 1) + 0.12 * Math.sin(a * 11);
  cloud.push([150 + 92 * r * Math.cos(a), 30 + 20 * r * Math.sin(a) * (Math.sin(a) > 0 ? 0.6 : 1)]);
}
const inCloud = (x, y) => {
  let c = false;
  for (let i = 0, j = cloud.length - 1; i < cloud.length; j = i++) {
    const [xi, yi] = cloud[i], [xj, yj] = cloud[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
  }
  return c;
};
mask((x, y) => y < head + 2 && !inCloud(x, y));
for (let yy = 1; yy < head + 4; yy += 4.6 + yy * 0.02) line(-4, yy, W + 4, yy, 2);
mask();
path(smooth(cloud, true), 2, true);
