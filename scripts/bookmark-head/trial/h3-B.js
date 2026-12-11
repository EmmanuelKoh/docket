// MERE CHRISTIANITY, B: the hall.
// Lewis's own figure for his book: a hall out of which doors open into
// several rooms. "It is in the rooms, not in the hall, that there are fires
// and chairs and meals." The hall is dim and long; every door stands a little
// open, and the light of each room lies across the floor. The head is what is
// over the hall: its near ceiling and a beam, close.

const vx = 124, vy = Math.round(H*0.44);
const F = 150, hw = 1, eye = 1, ceil = 1.7, zEnd = 9;
const doors = [
  { s: -1, z0: 1.30, z1: 1.85 }, { s: 1, z0: 1.75, z1: 2.30 },
  { s: -1, z0: 2.70, z1: 3.20 }, { s: 1, z0: 3.40, z1: 3.90 },
  { s: -1, z0: 4.60, z1: 5.05 }, { s: 1, z0: 5.60, z1: 6.05 },
  { s: -1, z0: 7.00, z1: 7.40 }
];
const top = 0.45;
const beams = [0.66, 0.95, 1.3, 1.75, 2.3, 3.0, 3.9, 5.0, 6.4, 8.0];

function surf(X, Y) {
  const dx = X - vx, dy = Y - vy;
  if (Math.abs(dx) > 0.01) {
    const zw = F*hw/Math.abs(dx), yw = -dy*zw/F;
    if (yw >= -eye && yw <= ceil) {
      if (zw > zEnd) return { k: 'end' };
      return { k: 'wall', s: dx < 0 ? -1 : 1, y: yw, z: zw };
    }
  }
  if (dy > 0) {
    const z = F*eye/dy;
    if (z > zEnd) return { k: 'end' };
    return { k: 'floor', x: dx*z/F, z };
  }
  if (dy < 0) {
    const z = F*ceil/(-dy);
    if (z > zEnd) return { k: 'end' };
    return { k: 'ceil', x: dx*z/F, z };
  }
  return { k: 'end' };
}
function doorAt(w) {
  for (const d of doors) if (d.s === w.s && w.z >= d.z0 && w.z <= d.z1 && w.y <= top) return d;
  return null;
}
function frameAt(w) {
  const tz = 3*w.z*w.z/(F*hw), ty = 3*w.z/F;
  for (const d of doors) {
    if (d.s !== w.s) continue;
    if (w.z >= d.z0 - tz && w.z <= d.z1 + tz && w.y <= top + ty && !(w.z >= d.z0 && w.z <= d.z1 && w.y <= top)) return true;
  }
  return false;
}
function light(f) {
  // how far the light of a room reaches onto the floor here: 1 full, 0 none
  const q = hw - Math.abs(f.x);
  let best = 0;
  for (const d of doors) {
    if (d.s*f.x <= 0) continue;
    if (f.z < d.z0 - 0.5*q || f.z > d.z1 - 0.12*q) continue;
    best = Math.max(best, Math.min(1, Math.max(0, (0.9 - q)/0.35)));
  }
  return best;
}

// the dim hall, and the light lying in it
tone((X, Y) => {
  const w = surf(X, Y);
  if (w.k === 'end') return 0.42;
  if (w.k === 'wall') {
    const d = doorAt(w);
    if (d) return 0;
    return 0.34;
  }
  if (w.k === 'floor') return 0.27*(1 - light(w));
  return 0.3;
});

// the solid parts: beams overhead, door frames and the doors' leaves,
// the rail along the walls, the boards of the floor
mask((X, Y) => {
  const w = surf(X, Y);
  if (w.k === 'ceil') {
    for (const b of beams) if (Math.abs(w.z - b) < Math.max(0.0225, 1.1*w.z*w.z/(F*ceil))) return true;
    return false;
  }
  if (w.k === 'wall') {
    if (frameAt(w)) return true;
    const d = doorAt(w);
    if (d) return w.z > d.z1 - 0.28*(d.z1 - d.z0);
    if (Math.abs(w.y + 0.1) < 1.1*w.z/F) return true;
    if (Math.abs(w.y + 0.93) < 1.1*w.z/F) return true;
    return false;
  }
  if (w.k === 'floor') {
    const u = (w.x + hw)/0.125;
    const dist = Math.abs(u - Math.round(u))*0.125;
    return dist < 1.1*w.z/F;
  }
  return false;
});
rect(0, 0, W, H);
mask();
