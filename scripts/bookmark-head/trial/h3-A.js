// MERE CHRISTIANITY, A: the straight line.
// "A man does not call a line crooked unless he has some idea of a straight
// line." A field of hand-drawn lines, every one of them bent; one rule runs
// true through them, and they give way round it. The head is the same field
// seen close: heavy crooked strokes, and the one straight bar among them.

const sx = Math.round(W*0.39);
const N = 34;
for (let i = 0; i < N; i++) {
  const x0 = (i + 0.5)*W/N;
  const pts = [];
  for (let y = head; y <= H + 4; y += 5) {
    const amp = 5 + 9*(0.5 + 0.5*noise(i*0.4, y*0.004, 2));
    let x = x0 + amp*noise(i*0.53, y*0.011, 1) + 1.6*noise(i*2.1, y*0.07, 3);
    const d = x - sx;
    if (Math.abs(d) < 11) x = sx + (d < 0 ? -11 : 11) + d*0.3;
    pts.push([x, y]);
  }
  path(pts, (t) => 2 + 1.3*(0.5 + 0.5*noise(i*0.9, t*9, 4)));
}
rect(sx - 1, head, 3, H - head);

// the head, close
mask((x, y) => y < head);
for (let j = 0; j < 11; j++) {
  const x0 = (j + 0.5)*22.5;
  if (Math.abs(x0 - sx) < 14) continue;
  const pts = [];
  for (let y = -6; y <= head + 6; y += 3) {
    let x = x0 + 16*noise(j*0.53 + 7, y*0.03, 1) + 3*noise(j*2.1, y*0.12, 3);
    const d = x - sx;
    if (Math.abs(d) < 22) x = sx + (d < 0 ? -22 : 22) + d*0.3;
    pts.push([x, y]);
  }
  path(pts, (t) => 6 + 3*(0.5 + 0.5*noise(j*0.9 + 3, t*4, 4)));
}
rect(sx - 3, 0, 7, head);
mask();
