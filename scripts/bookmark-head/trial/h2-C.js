// DESIGNING DATA-INTENSIVE APPLICATIONS, C: no clock agrees.
// Twenty-four clocks tick down the strip, one column each. Just after a sync
// their ticks line up in rows. Then each runs at its own rate, the rows bend
// and break, and the doubt each clock carries grows (each tick drawn as a bar
// as tall as its error) until the column is a smear; the next sync snaps them
// back. The head is the reference they are set by: unbroken rules.

const M = 24, pitch = W/M;
const T = 9;
const syncs = [plate.bottom + 4, Math.round(H*0.5), Math.round(H*0.8)];
const rate = [];
for (let i = 0; i < M; i++) rate.push(0.035*Math.sin(i*0.42 + 1) + 0.03*(rand() - 0.5));
for (let i = 0; i < M; i++) {
  const x = Math.round(i*pitch + 2);
  for (let s = 0; s < syncs.length; s++) {
    const y0 = syncs[s], y1 = s + 1 < syncs.length ? syncs[s + 1] - 3 : H;
    for (let k = 0; ; k++) {
      const y = y0 + k*T/(1 + rate[i]);
      if (y >= y1) break;
      const age = (y - y0)/(y1 - y0);
      const err = 2 + age*age*16;
      rect(x, Math.round(y - err/2), 6, Math.max(2, Math.round(err*0.45)));
    }
  }
}

// the head: the reference clock, every row whole
for (let y = 2; y < head; y += 7) rect(0, y, W, 3);
