// plugins/bookmark-kit.js — the drawing kit a Bookmark program gets
// (plugins/bookmark.js writes the brief, plugins/bookmark-draw.js runs the
// program).
//
// KIT is JavaScript source, not code this file runs: bookmark-draw.js
// evaluates it inside the sandbox, ahead of the model's program, so the kit
// and the program share one world that has no way out. It is written in
// plain old JavaScript with no dependency on anything outside itself.
// GUIDE is the same kit described for the model, line for line, for the
// artwork's field. guide(h) is the same for a field h rows tall.
//
// A field is W by H dots, each black or white. Everything draws through
// put(), which keeps to the field and to the mask, in the current ink.
//
// makeKit can give the program a taller sheet: `up` rows above the field.
// The program still sees W and H of the field, and (0, 0) is still the
// field's top left corner, so the rows above it have negative y. Whatever a
// program draws up there, its field gets exactly the dots it gets on the
// field alone: strokes, hatching and tone do the field first, as they
// always did, and the rows above in a pass of their own that cannot write
// into the field. The slip uses this for a head that is the piece running on above
// its field (plugins/bookmark.js).

export const KIT_NAMES = [
  'W', 'H', 'back', 'ink', 'dot', 'line', 'path', 'smooth', 'arc', 'fill', 'disc', 'rect',
  'mask', 'hatch', 'tone', 'get', 'rand', 'noise',
];

export const guide = h => `  W, H                      the field: 248 by ${h} dots. (0, 0) is its top left corner.
  back                      false while the front is drawn, true for the back
  ink(on)                   true: what follows draws black (the start).
                            false: what follows draws white, to cut into black.
  dot(x, y)                 one dot
  line(x0, y0, x1, y1, w)   a line w dots wide (2 if left out)
  path(points, w, closed)   lines through [[x, y], ...]. w may be a function of
                            the place along the path, from 0 to 1, for a stroke
                            that swells and tapers.
  smooth(points, closed)    the points of a smooth curve through the given
                            points, to hand to path or fill
  arc(cx, cy, r, a0, a1)    the points of a circle, or of the part of it from
                            angle a0 to a1 (radians)
  fill(points)              a filled shape
  disc(x, y, r)             a filled circle
  rect(x, y, w, h)          a filled rectangle
  mask(shape, outside)      from now on draw only inside shape: a list of
                            points, or a function (x, y) that is true inside.
                            With outside true, draw only outside it. mask()
                            ends it.
  hatch(spacing, angle, w)  parallel lines over the whole field, spacing dots
                            apart, at angle (radians), w dots wide. Use mask
                            to hold them to a shape.
  tone(f, grain)            a texture of scattered dots. f is a number or a
                            function (x, y), from 0 (none) to 1 (solid).
                            grain is the size of one dot of the texture, 2 if
                            left out. It draws in the current ink.
  get(x, y)                 true where the field is black now
  rand()                    0 to 1. The same sequence at every run and on
                            both faces.
  noise(x, y, n)            smooth, -1 to 1, changes over about one unit. n
                            picks another field of noise (0 if left out).`;

export const GUIDE = guide(640);

export const KIT = `
function makeKit(W, H, seed, back, up) {
  var TOP = -(up | 0); // the first row of the sheet: 0, or above the field
  var LIM = H; // put() writes the rows from TOP to here: 0 while the rows above the field are drawn alone
  var data = new Uint8Array(W * (H - TOP));
  var on = 1;
  var clip = null;
  var s = (seed >>> 0) || 1;

  function rand() { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }
  function put(x, y) { if (x >= 0 && y >= TOP && x < W && y < LIM && (!clip || clip[(y - TOP) * W + x])) data[(y - TOP) * W + x] = on; }
  function dot(x, y) { put(Math.round(x), Math.round(y)); }
  function get(x, y) { x = Math.round(x); y = Math.round(y); return x >= 0 && y >= TOP && x < W && y < H && data[(y - TOP) * W + x] === 1; }
  function ink(v) { on = v === false || v === 0 ? 0 : 1; }

  function rect(x, y, w, h) {
    var x0 = Math.max(0, Math.round(x)), y0 = Math.max(TOP, Math.round(y));
    var x1 = Math.min(W, Math.round(x + w)), y1 = Math.min(H, Math.round(y + h));
    for (var yy = y0; yy < y1; yy++) for (var xx = x0; xx < x1; xx++) put(xx, yy);
  }
  function disc(cx, cy, r) {
    var y0 = Math.max(TOP, Math.floor(cy - r)), y1 = Math.min(H - 1, Math.ceil(cy + r));
    var x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(W - 1, Math.ceil(cx + r));
    for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) {
      if ((xx + 0.5 - cx) * (xx + 0.5 - cx) + (yy + 0.5 - cy) * (yy + 0.5 - cy) <= r * r) put(xx, yy);
    }
  }
  function stamp(x, y, w) {
    if (!(w > 0)) return;
    if (w <= 1) { dot(x, y); return; }
    if (w <= 3) {
      var x0 = Math.round(x - w / 2), y0 = Math.round(y - w / 2);
      for (var dy = 0; dy < w; dy++) for (var dx = 0; dx < w; dx++) put(x0 + dx, y0 + dy);
      return;
    }
    disc(x, y, w / 2);
  }
  // A stroke whose width runs from w0 to w1: the field first, then the
  // rows above it.
  function stroke(x0, y0, x1, y1, w0, w1) {
    part(x0, y0, x1, y1, w0, w1, 0, H);
    if (TOP < 0) { LIM = 0; part(x0, y0, x1, y1, w0, w1, TOP, 0); LIM = H; }
  }
  // What shows of a stroke in the rows from a to b. The part far outside
  // them is skipped, so a long line costs what shows of it.
  function part(x0, y0, x1, y1, w0, w1, a, b) {
    if (!(isFinite(x0) && isFinite(y0) && isFinite(x1) && isFinite(y1))) return;
    var pad = Math.max(w0, w1, 1) + 1, t0 = 0, t1 = 1, dx = x1 - x0, dy = y1 - y0;
    var edges = [[-dx, x0 + pad], [dx, W + pad - x0], [-dy, y0 - a + pad], [dy, b + pad - y0]];
    for (var e = 0; e < 4; e++) {
      var p = edges[e][0], q = edges[e][1];
      if (p === 0) { if (q < 0) return; continue; }
      var r = q / p;
      if (p < 0) { if (r > t1) return; if (r > t0) t0 = r; } else { if (r < t0) return; if (r < t1) t1 = r; }
    }
    var span = Math.max(Math.abs(dx), Math.abs(dy)) * (t1 - t0);
    var n = Math.max(1, Math.ceil(span * (Math.max(w0, w1) > 3 ? 1 : 2)));
    for (var k = 0; k <= n; k++) {
      var t = t0 + (t1 - t0) * k / n;
      stamp(x0 + dx * t, y0 + dy * t, w0 + (w1 - w0) * t);
    }
  }
  function widthAt(w, k) { return typeof w === 'function' ? Number(w(k)) || 0 : (w === undefined ? 2 : Number(w) || 0); }
  function line(x0, y0, x1, y1, w) { var v = widthAt(w, 0); stroke(x0, y0, x1, y1, v, v); }
  function path(points, w, closed) {
    var n = points ? points.length : 0;
    if (n < 2) return;
    var total = closed ? n : n - 1;
    for (var k = 0; k < total; k++) {
      var a = points[k], b = points[(k + 1) % n];
      stroke(a[0], a[1], b[0], b[1], widthAt(w, k / total), widthAt(w, (k + 1) / total));
    }
  }
  function smooth(points, closed) {
    var n = points ? points.length : 0, out = [];
    if (n < 3) return points ? points.slice() : out;
    var at = function (k) { return closed ? points[((k % n) + n) % n] : points[Math.min(n - 1, Math.max(0, k))]; };
    var last = closed ? n : n - 1;
    for (var k = 0; k < last; k++) {
      var p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
      var steps = Math.min(64, Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2)));
      for (var j = 0; j < steps; j++) {
        var t = j / steps, t2 = t * t, t3 = t2 * t;
        out.push([
          0.5 * (2 * p1[0] + (p2[0] - p0[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (3 * p1[0] - p0[0] - 3 * p2[0] + p3[0]) * t3),
          0.5 * (2 * p1[1] + (p2[1] - p0[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (3 * p1[1] - p0[1] - 3 * p2[1] + p3[1]) * t3),
        ]);
      }
    }
    if (!closed) out.push(points[n - 1]);
    return out;
  }
  function arc(cx, cy, r, a0, a1) {
    a0 = a0 === undefined ? 0 : a0;
    a1 = a1 === undefined ? a0 + Math.PI * 2 : a1;
    var n = Math.min(2000, Math.max(8, Math.ceil(Math.abs(a1 - a0) * Math.max(1, r) / 1.5))), out = [];
    for (var k = 0; k <= n; k++) { var a = a0 + (a1 - a0) * k / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return out;
  }
  // Even-odd scan of a shape; each inside dot goes to hit(x, y).
  function scan(points, hit) {
    var n = points ? points.length : 0, minY = H, maxY = TOP, k;
    if (n < 3) return;
    for (k = 0; k < n; k++) { minY = Math.min(minY, points[k][1]); maxY = Math.max(maxY, points[k][1]); }
    for (var yy = Math.max(TOP, Math.floor(minY)); yy <= Math.min(H - 1, Math.ceil(maxY)); yy++) {
      var xs = [], cy = yy + 0.5;
      for (k = 0; k < n; k++) {
        var a = points[k], b = points[(k + 1) % n];
        if ((a[1] <= cy && b[1] > cy) || (b[1] <= cy && a[1] > cy)) xs.push(a[0] + (cy - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort(function (p, q) { return p - q; });
      for (k = 0; k + 1 < xs.length; k += 2) {
        var x1 = Math.min(W, Math.round(xs[k + 1]));
        for (var xx = Math.max(0, Math.round(xs[k])); xx < x1; xx++) hit(xx, yy);
      }
    }
  }
  function fill(points) { scan(points, put); }
  function mask(shape, outside) {
    if (shape === undefined || shape === null) { clip = null; return; }
    var m = new Uint8Array(W * (H - TOP));
    if (typeof shape === 'function') {
      for (var yy = TOP; yy < H; yy++) for (var xx = 0; xx < W; xx++) if (shape(xx + 0.5, yy + 0.5)) m[(yy - TOP) * W + xx] = 1;
    } else {
      scan(shape, function (x, y) { m[(y - TOP) * W + x] = 1; });
    }
    if (outside) for (var i = 0; i < m.length; i++) m[i] = 1 - m[i];
    clip = m;
  }
  function hatch(spacing, angle, w) {
    spacing = Math.max(2, Number(spacing) || 6);
    angle = Number(angle) || 0;
    var dx = Math.cos(angle), dy = Math.sin(angle), v = widthAt(w, 0);
    var lines = function (reach, a, b) {
      for (var k = -Math.ceil(reach / spacing); k <= Math.ceil(reach / spacing); k++) {
        var px = W / 2 - dy * k * spacing, py = H / 2 + dx * k * spacing;
        part(px - dx * reach, py - dy * reach, px + dx * reach, py + dy * reach, v, v, a, b);
      }
    };
    lines(Math.hypot(W, H), 0, H);
    if (TOP < 0) { LIM = 0; lines(Math.hypot(W, H - 2 * TOP), TOP, 0); LIM = H; }
  }
  function hash(ix, iy, iz) {
    var h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 1274126177) ^ Math.imul(iz | 0, 1911520717);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295 * 2 - 1;
  }
  function noise(x, y, n) {
    y = y === undefined ? 0 : y;
    n = Math.floor(Number(n) || 0);
    var ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    var sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    var a = hash(ix, iy, n), b = hash(ix + 1, iy, n), c = hash(ix, iy + 1, n), d = hash(ix + 1, iy + 1, n);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  // Error diffusion over cells of grain dots, so a tone becomes a texture
  // of scattered dots and not a regular screen. The field is done first,
  // from its own start, so rows above it never change what it gets.
  function tone(f, grain) {
    grain = Math.max(1, Math.round(grain === undefined ? 2 : Number(grain) || 2));
    var fn = typeof f === 'function' ? f : function () { return f; };
    var cw = Math.ceil(W / grain), ch = Math.ceil(H / grain), err = new Float32Array((cw + 2) * 2);
    var rows = function (from, to) {
      var cur = 0;
      for (var q0 = 0; q0 < err.length; q0++) err[q0] = 0;
      for (var cy = from; cy < to; cy++) {
        var dir = cy % 2 ? -1 : 1, nxt = 1 - cur;
        for (var q = 0; q < cw + 2; q++) err[nxt * (cw + 2) + q] = 0;
        for (var m = 0; m < cw; m++) {
          var cx = dir > 0 ? m : cw - 1 - m;
          var v = Math.min(1, Math.max(0, Number(fn((cx + 0.5) * grain, (cy + 0.5) * grain)) || 0)) + err[cur * (cw + 2) + cx + 1];
          var out = v >= 0.5 ? 1 : 0, e = v - out;
          if (out) rect(cx * grain, cy * grain, grain, grain);
          err[cur * (cw + 2) + cx + 1 + dir] += e * 7 / 16;
          err[nxt * (cw + 2) + cx + 1 - dir] += e * 3 / 16;
          err[nxt * (cw + 2) + cx + 1] += e * 5 / 16;
          err[nxt * (cw + 2) + cx + 1 + dir] += e * 1 / 16;
        }
        cur = nxt;
      }
    };
    rows(0, ch);
    if (TOP < 0) { LIM = 0; rows(Math.floor(TOP / grain), 0); LIM = H; }
  }
  // The sheet as text, four dots to a character, for the host to read.
  function pack() {
    var hex = '0123456789abcdef', out = [];
    for (var i = 0; i < data.length; i += 4) out.push(hex[(data[i] << 3) | (data[i + 1] << 2) | (data[i + 2] << 1) | data[i + 3]]);
    return out.join('');
  }
  return {
    pack: pack,
    api: {
      W: W, H: H, back: !!back, ink: ink, dot: dot, line: line, path: path, smooth: smooth, arc: arc, fill: fill,
      disc: disc, rect: rect, mask: mask, hatch: hatch, tone: tone, get: get, rand: rand, noise: noise,
    },
  };
}
`;
