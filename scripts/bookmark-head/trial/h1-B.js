// DUNE, B: every way bends to one.
// Prescience as a field of ways. At the foot they start apart, free; as they
// rise each is drawn toward the same course, and there they crowd together and
// fuse into one dark channel. One alone turns off. The head is where the
// channel goes: it widens into a dark mass that leaves the strip.

const N = 28;
function cx(y) { return 124 + 72*Math.cos(y/H*Math.PI*0.9 + 0.35); }
function g(y) { return 0.12 + 0.88*Math.pow(Math.max(0, y)/H, 1.35); }
const xBase = cx(H);
for (let i = 0; i < N; i++) {
  const xb = (i + 0.5)/N*W + (rand() - 0.5)*5;
  const lone = i === 9;
  const pts = [];
  for (let y = H + 4; y >= -6; y -= 3) {
    const gy = g(y);
    let spread = gy;
    if (y < head) spread *= 1 + 1.6*(head - y)/head;
    let x = cx(y) + (xb - xBase)*spread + 30*gy*noise(i*0.83, y*0.006, 1) + 4*noise(i*1.7, y*0.03, 2);
    if (lone && y < 600) x -= Math.pow((600 - y)/600, 1.5)*175;
    pts.push([x, y]);
  }
  const len = H + 10;
  path(pts, (t) => {
    const y = H + 4 - t*len;
    if (lone) return 2;
    const c = 1 - g(y);
    return 2 + 5*c*c*c*c + (y < head ? 4*(head - y)/head : 0);
  });
}
