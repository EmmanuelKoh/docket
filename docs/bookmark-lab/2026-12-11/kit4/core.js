// ---- the core (kit4/core.js): six things most strong pieces are made of.
// Space, fields, marks steered by fields, lines steered by fields, light,
// cuts, and rhythm. They combine; the parts are recipes made from them.

// SPACE. space(o) gives a plane seen in depth. Draw in its plan, u across
// (-1 left edge, 1 right edge) and v away from the eye (0 near, growing
// away), and it lands on the page shrinking toward a vanishing point.
// o.kind: 'ground' (a floor, the sea, a road: near at the bottom, going away
// up to o.horizon) or 'down' (looking down a shaft or a stair: near at the
// top, going away down to o.horizon). o.near (row of v = 0), o.horizon (row
// it never reaches), o.x (centre, W / 2), o.width (half-width at v = 0,
// W / 2), o.shrink (0.72: each step of v is that much smaller).
function space(o) {
  o = o || {};
  var kind = o.kind || 'ground', r = o.shrink || 0.72, cx = o.x == null ? W / 2 : o.x, hw = o.width == null ? W / 2 : o.width;
  var near = o.near == null ? (kind === 'ground' ? H : plate.bottom) : o.near, hor = o.horizon == null ? (kind === 'ground' ? plate.bottom : H + 200) : o.horizon;
  var s = function (v) { return Math.pow(r, v); };
  var at = function (u, v) { return [cx + u * hw * s(v), hor + (near - hor) * s(v)]; };
  var vAt = function (y) { var k = (y - hor) / (near - hor); return k <= 0 ? 99 : Math.log(k) / Math.log(r); };
  var poly = function (pts, k) { k = k || 8; var out = []; for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; for (var j = 0; j < k; j++) out.push(at(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k)); } return out; };
  return {
    at: at, scale: s, vAt: vAt, poly: poly,
    // a line in the plan, its width shrinking with distance
    line: function (u0, v0, u1, v1, w) { var p = []; for (var i = 0; i <= 12; i++) { var t = i / 12; p.push(at(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t)); } path(p, function (t) { return Math.max(1.5, (w || 3) * s(v0 + (v1 - v0) * t)); }, false); },
    fill: function (pts) { fill(poly(pts)); },
    vanish: [cx, hor],
  };
}

// FIELDS: functions of (x, y) that other tools read.
// depthOf(top, bottom): 0 at top, 1 at bottom.
function depthOf(top, bottom) { return function (x, y) { return Math.max(0, Math.min(1, (y - top) / (bottom - top))); }; }
// distanceTo(points): distance in dots to a shape's outline (0 inside it).
function distanceTo(pts) {
  var inn = inside(pts);
  return function (x, y) {
    if (inn(x, y)) return 0;
    var best = 1e9;
    for (var i = 0; i < pts.length; i++) { var p = pts[i], q = pts[(i + 1) % pts.length], dx = q[0] - p[0], dy = q[1] - p[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L)), ex = p[0] + t * dx - x, ey = p[1] + t * dy - y; best = Math.min(best, ex * ex + ey * ey); }
    return Math.sqrt(best);
  };
}
// toward(x, y): the direction to a point, as an angle field.
function toward(px, py) { return function (x, y) { return Math.atan2(py - y, px - x); }; }
// around(points, angle): a flow coming in at angle and bending round a shape.
function around(pts, angle) {
  var d = distanceTo(pts), cx = 0, cy = 0;
  for (var i = 0; i < pts.length; i++) { cx += pts[i][0] / pts.length; cy += pts[i][1] / pts.length; }
  return function (x, y) { var k = Math.exp(-d(x, y) / 40), side = Math.atan2(y - cy, x - cx); return angle + k * Math.atan2(Math.sin(side + Math.PI / 2 - angle), Math.cos(side + Math.PI / 2 - angle)) * 0.9; };
}

// MARKS steered by fields: marks(o) fills a region with marks in rows (or
// scattered), each mark's spacing, length, weight and angle read from
// numbers or functions of (x, y). o.region: a test or points (default: the
// piece). o.kind: 'dash' (a short swelling stroke), 'tick' (a short upright
// stroke), 'blade' (a curved tapering stroke, like grass), 'dot'.
// o.gap (space between marks along a row, 12), o.row (space between rows,
// 10), o.length (14), o.weight (2), o.angle (0, flat), o.rows (true; false
// scatters them), o.skip (a function: true where no mark goes).
function marks(o) {
  o = o || {};
  var reg = o.region ? (typeof o.region === 'function' ? o.region : inside(o.region)) : function (x, y) { return y >= plate.bottom; };
  var val = function (v, x, y, d) { return v == null ? d : (typeof v === 'function' ? v(x, y) : v); };
  var kind = o.kind || 'dash', top = o.top == null ? 0 : o.top, bottom = o.bottom == null ? H : o.bottom;
  var one = function (x, y) {
    if (!reg(x, y) || (o.skip && o.skip(x, y))) return;
    var l = val(o.length, x, y, 14), w = val(o.weight, x, y, 2), a = val(o.angle, x, y, kind === 'tick' ? -Math.PI / 2 : 0);
    if (l <= 0 || w <= 0) return;
    if (kind === 'dot') { disc(x, y, w / 2); return; }
    var ux = Math.cos(a), uy = Math.sin(a), p = [];
    var bend = kind === 'blade' ? (o.lean == null ? 0.35 : o.lean) * l : (rand() - 0.5) * 0.12 * l;
    for (var i = 0; i <= 8; i++) { var t = i / 8; p.push([x + ux * l * t - uy * bend * t * t, y + uy * l * t + ux * bend * t * t]); }
    path(p, kind === 'blade' ? function (t) { return Math.max(1.5, w * (1 - 0.8 * t)); } : function (t) { return Math.max(1.5, w * (0.6 + 0.5 * Math.sin(Math.PI * t))); }, false);
  };
  if (o.rows === false) {
    var n = o.count || 400;
    for (var i = 0; i < n; i++) { var x = rand() * W, y = top + rand() * (bottom - top); one(x, y); }
    return;
  }
  var y2 = top;
  while (y2 < bottom) {
    var x2 = -10 + rand() * 12;
    while (x2 < W + 10) { one(x2, y2 + (rand() - 0.5) * 2); x2 += Math.max(2, val(o.gap, x2, y2, 12) * (0.7 + rand() * 0.6)) + val(o.length, x2, y2, 14) * (kind === 'tick' || kind === 'dot' ? 0 : 1); }
    y2 += Math.max(2, val(o.row, 0, y2, 10));
  }
}

// LINES steered by fields: lines(o) draws o.count lines (30) that start
// spread along an edge and follow a field: o.to [x, y] (all drawn to one
// point), or o.angle (an angle field, or a number). o.from: 'top' (default),
// 'left', 'right', 'bottom', or a list of start points. o.top (where 'top'
// lines start, plate.bottom; 0 runs on into the head). o.steps (400),
// o.step (2), o.weight (2, or a function of t from 0 to 1 along the line),
// o.wobble (0), o.lean (0: sideways drift near the start, as wind).
function lines(o) {
  o = o || {};
  var n = o.count || 30, top = o.top == null ? plate.bottom : o.top, starts = [];
  if (Array.isArray(o.from)) starts = o.from;
  else for (var i = 0; i < n; i++) {
    var u = (i + 0.5) / n;
    if (o.from === 'left') starts.push([0, top + u * (H - top)]); else if (o.from === 'right') starts.push([W, top + u * (H - top)]);
    else if (o.from === 'bottom') starts.push([-20 + u * (W + 40), H]); else starts.push([-20 + u * (W + 40), top]);
  }
  for (var k = 0; k < starts.length; k++) {
    var x = starts[k][0], y = starts[k][1], pts = [[x, y]], st = o.step || 2, steps = o.steps || 400;
    for (var j = 0; j < steps; j++) {
      var a;
      if (o.to) { var dx = o.to[0] - x, dy = o.to[1] - y; if (dx * dx + dy * dy < st * st * 2) break; a = Math.atan2(dy, dx); }
      else a = typeof o.angle === 'function' ? o.angle(x, y) : (o.angle == null ? Math.PI / 2 : o.angle);
      var t = j / steps;
      a += (o.wobble || 0) * 0.02 * noise(k * 0.3, j * 0.02, 13) + (o.lean || 0) * 0.01 * (1 - t);
      x += Math.cos(a) * st; y += Math.sin(a) * st;
      pts.push([x, y]);
      if (x < -30 || x > W + 30 || y < -30 || y > H + 30) break;
    }
    path(pts, o.weight == null ? 2 : o.weight, false);
  }
}

// LIGHT: light(x, y, r, power) is in the kit: 1 at the light, 0 at r.
// shadeBy(f, region, grain): dots whose density is f(x, y) (0 to 1), held to
// a region (a test or points; default the piece).
function shadeBy(f, region, grain) {
  var reg = region ? (typeof region === 'function' ? region : inside(region)) : function (x, y) { return y >= plate.bottom; };
  mask(reg); tone(function (x, y) { return Math.max(0, Math.min(1, f(x, y))); }, grain || 2); mask();
}

// CUTS: figure against ground.
// cut(points, w): a white channel w dots wide along a path, through what is drawn.
function cut(pts, w) { ink(false); path(pts, w == null ? 6 : w, false); ink(true); }
// mass(points, hollow): a solid black shape; with hollow, cut white instead.
function mass(pts, hollow) { if (hollow) ink(false); fill(pts); ink(true); }

// RHYTHM: rhythm(n, from, to, o) gives n positions from from to to, the steps
// changing by o.ease (1 even; 0.85 crowding toward the end; 1.15 opening),
// each drifting by o.drift (0) dots, and the one at o.breakAt (an index)
// marked broken: [{ at, i, broken }]. Use it for rows, courses, strokes,
// floors, anything repeated; let the broken one be where the eye goes.
function rhythm(n, from, to, o) {
  o = o || {};
  var e = o.ease || 1, steps = [], total = 0, s = 1;
  for (var i = 0; i < n - 1; i++) { steps.push(s); total += s; s *= e; }
  var out = [{ at: from, i: 0, broken: o.breakAt === 0 }], at = from;
  for (var j = 0; j < steps.length; j++) { at += (to - from) * steps[j] / total; out.push({ at: at + (o.drift ? (rand() - 0.5) * 2 * o.drift : 0), i: j + 1, broken: o.breakAt === j + 1 }); }
  return out;
}
// ---- end of the core ----
