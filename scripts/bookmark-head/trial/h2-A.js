// DESIGNING DATA-INTENSIVE APPLICATIONS, A: compaction.
// A log-structured store. Each key is a tick; its height is its value in the
// key order. New writes arrive unsorted at the top; below the title they settle
// in sorted runs (each a little ramp), and runs are merged as they sink, fewer
// and longer at each level, until the oldest data lies in one long sorted bed.
// The head is the newest writes, not yet sorted: the same ticks in disorder.

// the head: fresh writes, unsorted
for (let x = 1; x < W - 1; x += 4.4 + rand()*2.2) {
  const h = 6 + Math.pow(rand(), 0.7)*50;
  rect(Math.round(x), Math.round(head - h), 2, Math.round(h));
}

// the levels below the title
const counts = [16, 8, 4, 2, 1];
const weights = [1, 1.7, 2.9, 4.9, 8.3];
const gap = 14;
const top0 = plate.bottom + 14;
const avail = H - 6 - top0 - gap*(counts.length - 1);
const sumw = weights.reduce((a, b) => a + b, 0);
let yTop = top0;
for (let L = 0; L < counts.length; L++) {
  const hL = avail*weights[L]/sumw;
  const base = yTop + hL;
  const n = counts[L];
  const segGap = 4;
  const segW = (W + segGap)/n - segGap;
  for (let s = 0; s < n; s++) {
    const a = s*(segW + segGap);
    const keys = Math.max(2, Math.round(segW/5.2));
    const vs = [];
    for (let k = 0; k < keys; k++) vs.push(rand());
    vs.sort((p, q) => p - q);
    for (const v of vs) {
      const x = Math.round(a + v*(segW - 2));
      const h = Math.max(3, hL*(0.12 + 0.88*v));
      rect(x, Math.round(base - h), 2, Math.round(h));
    }
  }
  // the floor of the level
  rect(0, Math.round(base), W, 2);
  yTop = base + gap;
}
