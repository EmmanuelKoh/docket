// e1-r2  A whole field of strands, leaning in a wind, drawn down to a point off
// centre; one drop has let go and falls alone through the empty lower field.
// Back: the path seen afterwards, a faint ghost, and the drop.
const cx = 150, tipY = 372, dropY = 528;
const N = 50;
const sm = (s) => s * s * (3 - 2 * s);

const strand = (i) => {
  const x0 = -46 + ((W + 70) * (i + 0.5)) / N;
  const pts = [];
  for (let s = 0; s <= 1.0001; s += 0.004) {
    const y = s * tipY;
    const e = sm(Math.pow(s, 1.3));
    const lean = 34 * Math.sin(Math.PI * Math.pow(s, 0.8)) * (1 - e);
    const wob = (1 - e) * 10 * noise(i * 0.15, y / 150);
    pts.push([x0 + (cx - x0) * e + lean + wob, y]);
  }
  return pts;
};

if (!back) {
  for (let i = 0; i < N; i++) path(strand(i), 2);
} else {
  for (let i = 0; i < N; i += 2) {
    const p = strand(i);
    for (let k = 0; k < p.length; k += 9) disc(p[k][0], p[k][1], 1.1);
  }
}
// the drop: round below, drawn to a short point above
const d = [];
for (let k = 0; k <= 40; k++) {
  const a = (k / 40) * Math.PI * 2;
  const r = 10;
  const x = cx + r * Math.sin(a);
  let y = dropY - r * Math.cos(a);
  if (Math.cos(a) > 0) y -= 8 * Math.pow(Math.cos(a), 3);
  d.push([x, y]);
}
fill(d);