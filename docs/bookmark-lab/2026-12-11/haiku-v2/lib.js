// ---- the tools (lib.js) ----
// A line that wanders as a living thing does: its heading drifts smoothly.
function wander(x, y, o) {
  o = o || {};
  var n = o.steps || 400, s = o.step || 2, a = o.heading || 0, turn = o.turn == null ? 0.12 : o.turn, k = o.seed || 0;
  var pts = [[x, y]];
  for (var i = 0; i < n; i++) {
    a += turn * noise(i * 0.04, k * 7.31 + 0.5, 11);
    if (o.toward) {
      var d = Math.atan2(o.toward[1] - y, o.toward[0] - x) - a;
      a += Math.atan2(Math.sin(d), Math.cos(d)) * (o.pull == null ? 0.04 : o.pull);
    }
    var step = s * (1 + 0.3 * noise(i * 0.03, k * 3.7 + 1.5, 12));
    x += Math.cos(a) * step;
    y += Math.sin(a) * step;
    pts.push([x, y]);
    if (x < -40 || x > W + 40 || y < -40 || y > H + 40) break;
  }
  return pts;
}
// A line that follows a direction field: angle(x, y) in radians.
function follow(angle, x, y, o) {
  o = o || {};
  var n = o.steps || 400, s = o.step || 2, pts = [[x, y]];
  for (var i = 0; i < n; i++) {
    var a = angle(x, y);
    x += Math.cos(a) * s;
    y += Math.sin(a) * s;
    if (x < -20 || x > W + 20 || y < -20 || y > H + 20) break;
    pts.push([x, y]);
  }
  return pts;
}
// Lines along the levels of f(x, y): n lines from f = 0 to f = 1, each w
// dots wide. They crowd where f changes fast and open where it changes
// slowly, and they bend as f bends.
function contours(f, n, w) {
  w = w || 2;
  var g = new Float64Array((W + 1) * (H + 1));
  for (var y = 0; y <= H; y++) for (var x = 0; x <= W; x++) g[y * (W + 1) + x] = f(x, y) * n;
  for (var y2 = 0; y2 < H; y2++) for (var x2 = 0; x2 < W; x2++) {
    var i = y2 * (W + 1) + x2, v = g[i], gx = g[i + 1] - v, gy = g[i + W + 1] - v;
    var m = Math.sqrt(gx * gx + gy * gy);
    if (m < 1e-9) continue;
    if (Math.abs(v - Math.round(v)) / m < w / 2) dot(x2, y2);
  }
}
// A line drawn over what is already there: it cuts a white channel gap
// dots wide on each side of itself first, so where it crosses other lines
// it reads as passing over them. w may be a function of the place along
// the line, from 0 to 1. It ends in black ink.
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
// Widths for a stroke: swell(a, b) runs a, b, a; taper(a, b) runs a to b.
function swell(a, b) { return function (t) { return a + (b - a) * Math.sin(Math.PI * t); }; }
function taper(a, b) { return function (t) { return a + (b - a) * t; }; }
// Shapes as tests, for mask: inside(points) is true inside the shape;
// both, either and not combine tests.
function inside(poly) {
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
// Shading held to one shape: tone(f, grain) only inside it.
function shade(shape, f, grain) { mask(shape); tone(f, grain); mask(); }
// ---- the program ----
