// DESIGNING DATA-INTENSIVE APPLICATIONS, r1 (from C): no clock agrees.
// Twenty-four clocks, one column each, time running down. After each sync the
// ticks stand in rows; then every clock runs at its own rate, the rows tilt
// and buckle, and each tick's bar grows with the clock's own doubt, so the
// worst clocks smear first. Syncs come at uneven times. One node pauses and
// its column goes blank. The head is the true instant seen close: a hairline
// of bare paper that every clock's interval straddles and none sits on.

const M = 24, pitch = W/M, T = 9;
const syncs = [plate.bottom + 4, Math.round(H*0.43), Math.round(H*0.58), Math.round(H*0.9)];
const rate = [];
for (let i = 0; i < M; i++) {
  rate.push(0.085*Math.sin(i*0.33 + 0.7) + 0.05*noise(i*0.4, 2.2, 1) + 0.035*(rand() - 0.5));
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
      const doubt = 2 + Math.abs(rate[i])*(y - y0)*0.55;
      const h = Math.min(7, Math.max(2, Math.round(doubt*0.5)));
      rect(x, Math.round(y - h/2), 6, h);
    }
  }
}

// the head: each clock's interval, close, around one true instant
const tr = 30;
for (let i = -1; i < 9; i++) {
  const x = Math.round(i*31 + 6 + 4*rand());
  const lo = 6 + rand()*22, hi = 6 + rand()*22;
  const off = (rand() - 0.5)*16;
  rect(x, Math.round(tr + off - lo), 20, Math.round(lo + hi));
  // its own tick, a notch of paper where it thinks the time is
  ink(false);
  rect(x, Math.round(tr + off - 1), 20, 3);
  ink(true);
}
ink(false);
rect(0, tr - 1, W, 3);
ink(true);
