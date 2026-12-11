// g1-A  THE LINE
// A section through the sea beside the skiff. The head: the old hull at the waterline,
// and the line going over the side. The piece: that one taut line falling through
// water that darkens with depth, into a striped flank too large for the field.

const WL = 26;                       // the waterline, in the head
const LX = y => 226 - 0.138 * y;     // the line: straight, leaning, pulled away under the boat

// the water: light from above in slanting shafts, darkening with depth
tone((x, y) => {
  if (y <= WL) return 0;
  const d = (y - WL) / (H - WL);
  let f = 0.025 + 0.45 * Math.pow(d, 1.35);
  const s = 0.5 + 0.5 * Math.sin((x - 0.45 * y) / 17 + 1.8 * noise(x / 60, y / 150, 1));
  f *= 1 - 0.7 * Math.pow(s, 5) * (1 - 0.85 * d);
  f *= 1 + 0.2 * noise(x / 13, y / 13, 2);
  return Math.max(0, Math.min(0.48, f));
});

// the hull, cut by the left edge and the fold
const hull = smooth([[-40, 2], [60, 5], [150, 5], [196, 1], [216, -4], [214, 10], [204, 26],
  [184, 40], [150, 49], [80, 53], [-40, 53]], true);
fill(hull);
mask(hull);
ink(false);
for (let y = 6; y < WL - 3; y += 6) line(-10, y + 2, 230, y - 2, 3);   // weathered planks above the water
ink(true);
mask();

// the surface, beyond the bow
const surf = [];
for (let x = 200; x <= W + 6; x += 3) surf.push([x, WL + 1.6 * Math.sin(x / 6.5) + noise(x / 20, 0, 4)]);
path(surf, 2);

// specks of light in the dark water
ink(false);
for (let i = 0; i < 70; i++) {
  const y = 420 + rand() * (H - 620), x = rand() * W;
  if (Math.abs(x - LX(y)) > 8) disc(x, y, 1.5);
}
// a clear channel round the line where the water darkens
path([[LX(300), 300], [LX(H), H]], t => 1 + 7 * t);
ink(true);
line(LX(-2), -2, LX(H), H, 2);

// the deep: a flank, striped, larger than the field; the line goes into it
const deep = smooth([[-40, H - 20], [30, H - 92], [110, H - 150], [190, H - 186], [290, H - 205],
  [290, H + 30], [-40, H + 30]], true);
fill(deep);
mask(deep);
ink(false);
tone((x, y) => (Math.sin((x + 0.22 * y) / 10 + 0.6 * noise(x / 40, y / 40, 3)) > 0.55 ? 0.42 : 0));
ink(true);
mask();
