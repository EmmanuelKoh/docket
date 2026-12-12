// DESIGNING DATA-INTENSIVE APPLICATIONS, r2 (from r1): no clock agrees.
// Twenty-four clocks, one column each, time running down. After each sync the
// ticks stand in rows; then every clock runs at its own rate, the rows tilt
// and buckle, and each tick's bar grows with that clock's doubt, so the worst
// clocks smear first. Syncs come at uneven times; one node pauses and its
// column goes blank. The head is the true instant seen close: the clocks'
// intervals stand shoulder to shoulder across the strip, each notched where it
// believes the time is, and one straight hairline of paper, the real instant,
// runs through all of them.

const M = 24, pitch = W/M, T = 9;
const syncs = [plate.bottom + 4, Math.round(H*0.43), Math.round(H*0.58), Math.round(H*0.9)];
const rate = [];
for (let i = 0; i < M; i++) {
  rate.push(0.12*Math.sin(i*0.33 + 0.7) + 0.06*noise(i*0.4, 2.2, 1) + 0.04*(rand() - 0.5));
}
const pause = { i: 15, y0: Math.round(H*0.66), y1: Math.round(H*0.76) };
for (let i = 0; i < M; i++) {
  const x = Math.round(i*pitch + 2);
  for (let s = 0; s < syncs.length; s++) {
    const y0 = syncs[s], y1 = s + 1 < syncs.length ? syncs[s + 1] - 4 : H;
    for (let k = 0; ; k++) {
      const y = y0 + k*T/(1 + rate[i]);
      if (y >= y1) break;
      if (i === pause.i && y > pause.y0 && y < pause.y1) continue;
      const doubt = 2 + Math.abs(rate[i])*(y - y0)*0.5;
      const h = Math.min(7, Math.max(2, Math.round(doubt*0.5)));
      rect(x, Math.round(y - h/2), 6, h);
    }
  }
}

// the head: the intervals, close, shoulder to shoulder, around one true instant
const tr = 26;
for (let i = 0; i < 9; i++) {
  const x = i*31 - 13;
  const lo = 10 + rand()*18, hi = 10 + rand()*26;
  const own = tr + (rand() - 0.5)*22;
  rect(x, Math.round(own - lo), 28, Math.round(lo + hi));
  ink(false);
  rect(x, Math.round(own - 1), 28, 3);
  ink(true);
}
ink(false);
rect(0, tr - 1, W, 3);
ink(true);
