// g2-A  THE STAIRS
// A section through a Petersburg back staircase, flight on flight. Doors on the
// left landings, shut and black; stair windows on the right, grey with dirt. One
// door stands open and its light falls across the steps. The dark thickens downward.
// The head: the last flight going on up, steep and narrow, into the slope of the
// roof: the way to the garret.

const T0 = plate.bottom;
const FH = 150, half = FH / 2, LL = 46, RL = W - 46;       // floor height, landing edges
const flights = [];                                        // [xa, ya, xb, yb]: bottom end to top end
for (let f = 0; f < 6; f++) {
  const yb = H + 20 - f * FH;
  flights.push([LL, yb, RL, yb - half]);                   // left landing up to the right
  flights.push([RL, yb - half, LL, yb - FH]);              // right landing up to the left
}

// the wall behind: dirty plaster, darker the lower it goes
tone((x, y) => Math.max(0, Math.min(0.4, 0.06 + 0.3 * Math.pow(y / H, 1.6) + 0.07 * noise(x / 22, y / 22, 1) + 0.05 * noise(x / 5, y / 5, 2))));

// windows on the right half-landings, doors on the left landings
const openFloor = 2;
for (let f = 0; f < 6; f++) {
  const yl = H + 20 - f * FH, ym = yl - half;
  // stair window: grimy glass with its bars
  ink(false); rect(RL + 8, ym - 64, 26, 50); ink(true);
  mask([[RL + 8, ym - 64], [RL + 34, ym - 64], [RL + 34, ym - 14], [RL + 8, ym - 14]]);
  tone(0.12);
  mask();
  rect(RL + 6, ym - 66, 30, 3); rect(RL + 6, ym - 16, 30, 3); rect(RL + 6, ym - 66, 3, 53); rect(RL + 33, ym - 66, 3, 53);
  rect(RL + 20, ym - 66, 2, 53); rect(RL + 6, ym - 42, 30, 2);
  // the flat's door
  if (f === openFloor) {
    ink(false); rect(6, yl - 66, 32, 56); ink(true);
    rect(4, yl - 68, 36, 3); rect(4, yl - 68, 3, 58);
    fill([[38, yl - 68], [46, yl - 62], [46, yl - 12], [38, yl - 10]]);     // the door, swung back
    // its light, thrown across the landing and up the steps
    ink(false);
    fill([[38, yl - 66], [200, yl - 6], [200, yl + 14], [38, yl - 8]]);
    ink(true);
  } else {
    rect(6, yl - 66, 32, 56);
    ink(false); rect(9, yl - 63, 26, 3); rect(9, yl - 63, 3, 50); rect(32, yl - 63, 3, 50); ink(true);
    disc(30, yl - 36, 2);
  }
}

// landings and flights, cut through: black slabs with the steps on top
const slab = 11, n = 11;
for (let f = 0; f < 7; f++) {
  const yl = H + 20 - f * FH;
  rect(-4, yl - 2, LL + 6, slab + 2);
  rect(RL - 2, yl - half - 2, W - RL + 6, slab + 2);
}
for (const [xa, ya, xb, yb] of flights) {
  const p = [[xa, ya]];
  for (let i = 0; i < n; i++) {
    const x0 = xa + (xb - xa) * i / n, x1 = xa + (xb - xa) * (i + 1) / n;
    const y1 = ya + (yb - ya) * (i + 1) / n;
    p.push([x0, y1], [x1, y1]);
  }
  p.push([xb, yb + slab], [xa, ya + slab + 12]);
  fill(p);
}

// ---- the head: the last flight, steep and narrow, under the roof
const hp = [[-10, head + 10]];
for (let i = 0; i < 9; i++) { const x0 = -10 + i * 22, y1 = head + 4 - (i + 1) * 7.5; hp.push([x0, y1], [x0 + 22, y1]); }
hp.push([200, head + 12]);
fill(hp);
// the roof coming down over it, rafters cut
const roof = [[110, -2], [W + 4, -2], [W + 4, head + 4], [W - 10, head + 4]];
fill(roof);
ink(false);
for (let k = 0; k < 6; k++) {
  const x = 140 + k * 22;
  line(x, -2, x + 30, head + 4, 3);
}
ink(true);
tone((x, y) => (y < head && x < 160 - y * 0.6 ? 0.18 : 0));
