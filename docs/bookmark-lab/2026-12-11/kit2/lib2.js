// ---- the tools (kit2/lib2.js), in the program's own scope ----
// rand is replaced by one that view() can restart, so a scene drawn twice
// falls the same way both times.
var __seed = 20261211;
function __rand() { __seed ^= __seed << 13; __seed >>>= 0; __seed ^= __seed >>> 17; __seed ^= __seed << 5; __seed >>>= 0; return __seed / 4294967296; }
rand = __rand;

function wander(x, y, o) {
  o = o || {};
  var n = o.steps || 400, s = o.step || 2, a = o.heading || 0, turn = o.turn == null ? 0.12 : o.turn, k = o.seed || 0;
  var pts = [[x, y]];
  for (var i = 0; i < n; i++) {
    a += turn * noise(i * 0.04, k * 7.31 + 0.5, 11);
    if (o.toward) { var d = Math.atan2(o.toward[1] - y, o.toward[0] - x) - a; a += Math.atan2(Math.sin(d), Math.cos(d)) * (o.pull == null ? 0.04 : o.pull); }
    var step = s * (1 + 0.3 * noise(i * 0.03, k * 3.7 + 1.5, 12));
    x += Math.cos(a) * step; y += Math.sin(a) * step;
    pts.push([x, y]);
    if (x < -40 || x > W + 40 || y < -40 || y > H + 40) break;
  }
  return pts;
}
function follow(angle, x, y, o) {
  o = o || {};
  var n = o.steps || 400, s = o.step || 2, pts = [[x, y]];
  for (var i = 0; i < n; i++) {
    var a = angle(x, y);
    x += Math.cos(a) * s; y += Math.sin(a) * s;
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) break;
    pts.push([x, y]);
  }
  return pts;
}
function contours(f, n, w) {
  w = w || 2;
  var g = new Float64Array((W + 1) * (H + 1));
  for (var y = 0; y <= H; y++) for (var x = 0; x <= W; x++) g[y * (W + 1) + x] = f(x, y) * n;
  for (var y2 = 0; y2 < H; y2++) for (var x2 = 0; x2 < W; x2++) {
    var i = y2 * (W + 1) + x2, v = g[i], gx = g[i + 1] - v, gy = g[i + W + 1] - v, m = Math.sqrt(gx * gx + gy * gy);
    if (m > 1e-9 && Math.abs(v - Math.round(v)) / m < w / 2) dot(x2, y2);
  }
}
function stroke(pts, w, gap) {
  gap = gap == null ? 2 : gap;
  var C = 10, last = pts.length - 1;
  for (var i = 0; i < last; i += C) {
    var seg = pts.slice(i, Math.min(pts.length, i + C + 1));
    var at = (function (i0, len) { return function (t) { var p = (i0 + t * (len - 1)) / last; return typeof w === 'function' ? w(p) : (w || 2); }; })(i, seg.length);
    if (seg.length > 3) { ink(false); path(seg.slice(2), function (t) { return at(t) + 2 * gap; }); }
    ink(true);
    path(seg, at);
  }
}
function swell(a, b) { return function (t) { return a + (b - a) * Math.sin(Math.PI * t); }; }
function taper(a, b) { return function (t) { return a + (b - a) * t; }; }
function inside(poly) {
  if (typeof poly === 'function') return poly; // already a test
  return function (x, y) {
    var c = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  };
}
function both(f, g) { return function (x, y) { return f(x, y) && g(x, y); }; }
function either(f, g) { return function (x, y) { return f(x, y) || g(x, y); }; }
function not(f) { return function (x, y) { return !f(x, y); }; }
function shade(shape, f, grain) { mask(shape); tone(f, grain); mask(); }

// Places along a run that goes away from the eye: n values from near to
// far, the steps between them shrinking by ratio k each time (0.9: slowly,
// 0.7: fast), as rows of things, courses or steps do in depth.
function recede(n, near, far, k) {
  k = k || 0.85;
  var steps = [], total = 0, s = 1;
  for (var i = 0; i < n - 1; i++) { steps.push(s); total += s; s *= k; }
  var out = [near], at = near;
  for (var j = 0; j < steps.length; j++) { at += (far - near) * steps[j] / total; out.push(at); }
  return out;
}
// A family of n lines: line i follows curve(u, t) for t from 0 to 1, where
// u = i / (n - 1) runs across the family; curve returns [x, y]. w is a
// width, or a function of (u, t).
function family(n, curve, w, steps) {
  steps = steps || 200;
  for (var i = 0; i < n; i++) {
    var u = n > 1 ? i / (n - 1) : 0, pts = [];
    for (var j = 0; j <= steps; j++) pts.push(curve(u, j / steps));
    path(pts, typeof w === 'function' ? (function (uu) { return function (t) { return w(uu, t); }; })(u) : (w || 2));
  }
}
// Light from a point: a function of (x, y) that is 1 at (x, y) of the light
// and falls to 0 at distance r. Use it to thin marks where light falls,
// for example tone(function (x, y) { return 0.6 * (1 - lit(x, y)); }).
function light(lx, ly, r, power) {
  power = power || 1;
  return function (x, y) { var d = Math.hypot(x - lx, y - ly) / r; return d >= 1 ? 0 : Math.pow(1 - d, power); };
}


// hand(a): from now on every line, path, fill, rect and disc is drawn as a
// hand would draw it. a from 0 (a ruler: exact) to 1 (a quick, loose hand):
// each stroke gets its own slight tilt, bow, length and pressure, its width
// swells through the middle and lifts at the ends, and edges waver.
var __H = { line: line, path: path, fill: fill, rect: rect, disc: disc }, __ha = 0, __hs = 99991;
function __hr() { __hs ^= __hs << 13; __hs >>>= 0; __hs ^= __hs >>> 17; __hs ^= __hs << 5; __hs >>>= 0; return __hs / 4294967296 - 0.5; }
function __press(w, a, p) { return function (t) { var base = typeof w === 'function' ? w(t) : (w == null ? 2 : w); return Math.max(1, base * ((1 - a) + a * p * (0.55 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95))))); }; }
function __wobble(pts, a, closed) {
  var out = [], n = pts.length, k = Math.random ? 0 : 0, seed = __hr() * 50;
  for (var i = 0; i < (closed ? n : n - 1); i++) {
    var p = pts[i], q = pts[(i + 1) % n], len = Math.hypot(q[0] - p[0], q[1] - p[1]), m = Math.max(1, Math.round(len / 6));
    var nx = -(q[1] - p[1]) / (len || 1), ny = (q[0] - p[0]) / (len || 1);
    for (var j = 0; j < m; j++) { var t = j / m, x = p[0] + (q[0] - p[0]) * t, y = p[1] + (q[1] - p[1]) * t, d = 1.6 * a * noise(x / 14 + seed, y / 14, 5); out.push([x + nx * d, y + ny * d]); }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}
function hand(a) {
  __ha = Math.max(0, Math.min(1, a || 0));
  if (!__ha) { line = __H.line; path = __H.path; fill = __H.fill; rect = __H.rect; disc = __H.disc; return; }
  line = function (x0, y0, x1, y1, w) {
    var A = __ha, L = Math.hypot(x1 - x0, y1 - y0) || 1, ang = Math.atan2(y1 - y0, x1 - x0) + __hr() * 0.14 * A;
    var len = L * (1 + __hr() * 0.22 * A), bow = __hr() * L * 0.08 * A, sx = x0 + __hr() * 2.5 * A, sy = y0 + __hr() * 2.5 * A;
    var ux = Math.cos(ang), uy = Math.sin(ang), pts = [];
    for (var i = 0; i <= 10; i++) { var t = i / 10; pts.push([sx + ux * len * t - uy * bow * Math.sin(Math.PI * t), sy + uy * len * t + ux * bow * Math.sin(Math.PI * t)]); }
    __H.path(pts, __press(w, A, 1 + __hr() * 0.5 * A), false);
  };
  path = function (pts, w, closed) { var A = __ha; __H.path(__wobble(pts, A, closed), __press(w, A, 1 + __hr() * 0.4 * A), closed); };
  fill = function (pts) { __H.fill(__wobble(pts, __ha * 1.4, true)); };
  rect = function (x, y, w, h) { fill([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); };
  disc = function (x, y, r) { var pts = []; for (var i = 0; i < 40; i++) { var t = i / 40 * Math.PI * 2; pts.push([x + r * Math.cos(t), y + r * Math.sin(t)]); } fill(pts); };
}

// One scene, two views. scene() draws the piece with the kit as usual, in
// the column's own coordinates. view() draws it below the plate as it is,
// then draws it again in the head as seen from nearer: the point (x, y) of
// the piece at the head's centre, enlarged zoom times. So the head is part
// of the same picture, seen close.
function view(scene, x, y, zoom) {
  var K = { dot: dot, line: line, path: path, fill: fill, disc: disc, rect: rect, mask: mask, hatch: hatch, tone: tone, get: get };
  var clip = null;
  var setMask = function (shape, outside) {
    var own = shape ? (typeof shape === 'function' ? shape : inside(shape)) : null;
    if (own && outside) { var o = own; own = function (a, b) { return !o(a, b); }; }
    K.mask(own ? function (a, b) { return clip(a, b) && own(a, b); } : clip);
  };
  // the piece, below the head
  clip = function (a, b) { return b >= head; };
  mask = setMask; K.mask(clip);
  __seed = 77; scene();
  // the head: scene points map to head points
  var z = zoom || 3, cx = x, cy = y, hx = W / 2, hy = head / 2;
  var X = function (a) { return (a - cx) * z + hx; }, Y = function (b) { return (b - cy) * z + hy; };
  var IX = function (a) { return (a - hx) / z + cx; }, IY = function (b) { return (b - hy) / z + cy; };
  var P = function (pts) { return pts.map(function (p) { return [X(p[0]), Y(p[1])]; }); };
  var Wd = function (w) { return typeof w === 'function' ? function (t) { return w(t) * z; } : (w == null ? 2 : w) * z; };
  clip = function (a, b) { return b < head; };
  K.mask(clip);
  dot = function (a, b) { K.disc(X(a), Y(b), Math.max(0.5, z / 2)); };
  line = function (a, b, c, d, w) { K.line(X(a), Y(b), X(c), Y(d), (w == null ? 2 : w) * z); };
  path = function (pts, w, closed) { K.path(P(pts), Wd(w), closed); };
  fill = function (pts) { K.fill(P(pts)); };
  disc = function (a, b, r) { K.disc(X(a), Y(b), r * z); };
  rect = function (a, b, w, h) { K.rect(X(a), Y(b), w * z, h * z); };
  hatch = function (sp, an, w) { K.hatch(sp * z, an, (w == null ? 2 : w) * z); };
  tone = function (f, grain) { K.tone(typeof f === 'function' ? function (a, b) { return f(IX(a), IY(b)); } : f, grain); };
  get = function (a, b) { return K.get(X(a), Y(b)); };
  mask = function (shape, outside) {
    var own = shape ? (typeof shape === 'function' ? shape : inside(shape)) : null;
    if (own && outside) { var o = own; own = function (a, b) { return !o(a, b); }; }
    K.mask(own ? function (a, b) { return clip(a, b) && own(IX(a), IY(b)); } : clip);
  };
  __seed = 77; scene();
  dot = K.dot; line = K.line; path = K.path; fill = K.fill; disc = K.disc; rect = K.rect; hatch = K.hatch; tone = K.tone; get = K.get; mask = K.mask;
  K.mask();
  ink(true);
}
// ---- the program ----
