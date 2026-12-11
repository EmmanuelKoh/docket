// DESIGNING DATA-INTENSIVE APPLICATIONS, B: two leaders.
// A space-time diagram, the book's own way of drawing a distributed system:
// five nodes are five lines, time runs down the strip, each message is a
// slanted line from sender to receiver. The leader's line is heavy. Midway the
// network breaks: messages across the break are lost in it, the far side
// elects a new leader, and for a while two lines are heavy at once. The head
// is where the work comes from: client requests converging on the leader.

const xs = [20, 72, 124, 176, 228];
const P0 = Math.round(H*0.43), P1 = Math.round(H*0.66);
const cutX = 98;
const reign = [[1, -10, P1 + 46], [3, P0 + 74, H + 10]];
function side(p) { return p < 2 ? 0 : 1; }
function cut(y) { return y >= P0 && y < P1; }

// the break in the network
const bp = [];
for (let y = P0; y <= P1; y += 4) {
  const t = (y - P0)/(P1 - P0), w = 2 + 7*Math.pow(Math.sin(Math.PI*t), 0.5);
  bp.push([cutX - w - 3*Math.abs(noise(1, y*0.05, 3)), y]);
}
for (let y = P1; y >= P0; y -= 4) {
  const t = (y - P0)/(P1 - P0), w = 2 + 7*Math.pow(Math.sin(Math.PI*t), 0.5);
  bp.push([cutX + w + 3*Math.abs(noise(2, y*0.05, 4)), y]);
}
fill(bp);

// the nodes
for (let p = 0; p < 5; p++) line(xs[p], 0, xs[p], H, 2);
for (const r of reign) rect(xs[r[0]] - 4, Math.max(0, r[1]), 8, Math.min(H, r[2]) - Math.max(0, r[1]));

function send(p, q, y0, d) {
  const x0 = xs[p], x1 = xs[q], y1 = y0 + d;
  if (cut(y0) && side(p) !== side(q)) {
    const t = (cutX - x0)/(x1 - x0);
    line(x0, y0, cutX, y0 + t*d, 2);
    return null;
  }
  line(x0, y0, x1, y1, 2);
  disc(x1, y1, 2.5);
  return y1;
}

// replication: each leader sends to every other node, which answers
for (let y = 6; y < H - 10; y += 38 + Math.round(rand()*16)) {
  for (const r of reign) {
    const L = r[0];
    if (y < r[1] || y >= r[2]) continue;
    for (let q = 0; q < 5; q++) {
      if (q === L) continue;
      const d = 12 + rand()*34 + (rand() < 0.08 ? 70 : 0);
      const arr = send(L, q, y, d);
      if (arr !== null && arr < H) send(q, L, arr + 3, 10 + rand()*30);
    }
  }
}

// the election on the far side
const e = P0 + 24;
for (const q of [0, 1, 2, 4]) {
  const a = send(3, q, e, 16 + rand()*18);
  if (a !== null) send(q, 3, a + 3, 12 + rand()*16);
}

// the head: requests from outside, converging on the leader
for (let i = 0; i < 15; i++) {
  const x0 = -30 + i*(W + 60)/14 + (rand() - 0.5)*8;
  line(x0, -2, xs[1], 50, 2);
}
