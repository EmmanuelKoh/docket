// ---- the parts (kit3/parts.js): structures taken from the strongest pieces,
// each with its craft built in and its own settings. They draw in the field's
// coordinates; every setting has a sensible default. Combine them, set them,
// and draw your own marks around them.

// well(o): a round shaft seen from inside, the far wall's courses of stone
// curving round, lit at the mouth and darkening course by course.
function well(o) {
  o = o || {};
  var G = o.mouth == null ? plate.bottom + 26 : o.mouth, bottom = o.bottom == null ? H : o.bottom;
  var EL = o.left == null ? 22 : o.left, ER = o.right == null ? W - 22 : o.right, CUT = o.lining == null ? 9 : o.lining;
  var L0 = EL + CUT, R0 = ER - CUT, cx = (L0 + R0) / 2, R = (R0 - L0) / 2;
  var light = o.light == null ? 1 : o.light, course = o.course || 15, bow = o.bow == null ? 9 : o.bow, joints = o.joints || 10;
  var depth = function (y) { return Math.max(0, (y - G) / (bottom - G)); };
  if (o.earth !== false) {
    mask(function (x, y) { return y > G && y < bottom && (x < EL || x > ER); });
    tone(function (x, y) { return 0.08 + 0.06 * depth(y) + 0.04 * noise(x / 10, y / 10, 1); });
    for (var i = 0; i < 16; i++) {
      var x = i < 8 ? rand() * EL : ER + rand() * (W - ER), y = G, a = Math.PI / 2 + (rand() - 0.5) * 0.6, p = [[x, y]];
      for (var s = 0; s < 20 + rand() * 40; s += 2.5) { a += (rand() - 0.5) * 0.4; x += 2.5 * Math.cos(a); y += 2.5 * Math.sin(a); p.push([x, y]); }
      path(p, 2, false);
    }
    mask();
  }
  rect(EL, G, CUT, bottom - G + 4); rect(ER - CUT, G, CUT, bottom - G + 4);
  mask(function (x, y) { return y > G && y < bottom && x > L0 && x < R0; });
  tone(function (x, y) { var d = depth(y), side = Math.pow(Math.abs(x - cx) / R, 4); return Math.min(1, 0.03 + 1.15 * Math.pow(d, 0.5 + 0.75 * light) + 0.22 * side + 0.04 * noise(x / 6, y / 6, 2)); });
  var yy = G + 6, row = 0;
  while (yy < bottom + 20) {
    var hh = course - 3 * depth(yy) + (rand() - 0.5) * 2, q = [];
    for (var k = 0; k <= 32; k++) { var th = Math.PI * k / 32; q.push([cx - R * Math.cos(th), yy - bow * Math.sin(th)]); }
    path(q, 2, false);
    for (var j = 0; j < joints; j++) {
      var t2 = Math.PI * (j + (row & 1 ? 0.5 : 0) + 0.25 + rand() * 0.2) / joints;
      if (t2 <= 0.05 || t2 >= Math.PI - 0.05) continue;
      var xj = cx - R * Math.cos(t2), yt = yy - bow * Math.sin(t2);
      path([[xj, yt], [xj + (rand() - 0.5) * 1.5, yt + hh]], 2, false);
    }
    yy += hh; row++;
  }
  mask();
  return { mouth: G, left: L0, right: R0, cx: cx };
}

// stair(o): a stairwell seen from the top, falling away: each floor smaller than
// the one above, flights and iron rails shrinking toward a dark with no floor.
// o.shrink (0.72): how fast it goes away; o.top (-40): where the first floor is,
// above the field's top if negative; o.open: the floor whose door stands open a
// crack, throwing a blade of light (-1: none); o.rays: lines falling to it
// outside the shaft.
function stair(o) {
  o = o || {};
  var r = o.shrink || 0.72, yTop = o.top == null ? -40 : o.top, CX = o.x == null ? 124 : o.x;
  var h0 = (H + 40 - yTop) * (1 - r), VP = yTop + h0 / (1 - r);
  var sc = function (v) { return Math.pow(r, v); };
  var T = function (u, v) { return [CX + (u - 124) * sc(v), yTop + h0 * (1 - sc(v)) / (1 - r)]; };
  var vOf = function (y) { return Math.log(1 - (y - yTop) * (1 - r) / h0) / Math.log(r); };
  var poly = function (pts, k) { k = k || 8; var out = []; for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; for (var j = 0; j < k; j++) out.push(T(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k)); } return out; };
  var LU = 56, RU = 192, slab = 0.08, n = 10, RAIL = 0.24, floors = o.floors || 11, openF = o.open == null ? 1 : o.open;
  var inShaft = function (x, y) { return y < VP && Math.abs(x - CX) < 124 * sc(vOf(y)); };
  mask(function (x, y) { return !inShaft(x, y); });
  tone(function (x, y) { return Math.max(0, Math.min(0.42, 0.1 + 0.32 * Math.pow(Math.max(0, y) / H, 1.3) + 0.05 * noise(x / 12, y / 30, 4))); });
  mask();
  if (o.rays !== false) {
    mask(function (x, y) { return !inShaft(x, y) && Math.hypot(x - CX, y - VP) > 160; });
    for (var k = -14; k <= 14; k++) { var a = Math.PI / 2 + k * 0.034; line(CX, VP, CX + 1400 * Math.cos(a), VP - 1400 * Math.sin(a), 2); }
    mask();
  }
  mask(function (x, y) { return inShaft(x, y); });
  tone(function (x, y) { var v = vOf(y); return Math.max(0, Math.min(0.46, 0.04 + 0.42 * (1 - sc(v * 0.85)) + 0.05 * noise(x / (5 + 20 * sc(v)), y / (5 + 20 * sc(v)), 1))); });
  mask();
  var blade = null;
  for (var f = 0; f < floors - 1; f++) {
    if (f > 0 && o.windows !== false) {
      var win = poly([[202, f + 0.12], [238, f + 0.12], [238, f + 0.44], [202, f + 0.44]]);
      ink(false); fill(win); ink(true); mask(win); tone(0.22); mask();
      path(win, Math.max(2, 4 * sc(f)), true); path([T(220, f + 0.12), T(220, f + 0.44)], Math.max(2, 3 * sc(f)), false);
    }
    var dv0 = f + 1 - 0.42, dv1 = f + 1;
    fill(poly([[8, dv0], [46, dv0], [46, dv1], [8, dv1]]));
    if (f === openF) { var A = T(46, dv0 + 0.03), B = T(46, dv1); blade = [[A[0] - 4, A[1]], A, T(240, f + 1.62), T(240, f + 1.86), B, [B[0] - 4, B[1]]]; }
    else { ink(false); path(poly([[13, dv0 + 0.05], [41, dv0 + 0.05], [41, dv1 - 0.03], [13, dv1 - 0.03]]), Math.max(2, 3 * sc(f)), true); ink(true); }
  }
  if (blade) { ink(false); fill(blade); ink(true); }
  for (var f2 = 0; f2 < floors; f2++) {
    fill(poly([[-30, f2], [LU, f2], [LU, f2 + slab], [-30, f2 + slab]]));
    fill(poly([[RU, f2 + 0.5], [278, f2 + 0.5], [278, f2 + 0.5 + slab], [RU, f2 + 0.5 + slab]]));
    var runs = [[LU, f2, RU, f2 + 0.5], [RU, f2 + 0.5, LU, f2 + 1]];
    for (var q = 0; q < 2; q++) {
      var ua = runs[q][0], va = runs[q][1], ub = runs[q][2], vb = runs[q][3], p = [[ua, va]];
      for (var i = 0; i < n; i++) { var u0 = ua + (ub - ua) * i / n, u1 = ua + (ub - ua) * (i + 1) / n, v1 = va + (vb - va) * (i + 1) / n; p.push([u0, v1], [u1, v1]); }
      p.push([ub, vb + slab], [ua, va + slab * 2]);
      var outp = [];
      for (var i2 = 0; i2 < p.length; i2++) { var P0 = p[i2], P1 = p[(i2 + 1) % p.length], kk = Math.abs(P1[0] - P0[0]) > 30 ? 10 : 1; for (var j2 = 0; j2 < kk; j2++) outp.push(T(P0[0] + (P1[0] - P0[0]) * j2 / kk, P0[1] + (P1[1] - P0[1]) * j2 / kk)); }
      fill(outp);
      if (o.rails !== false) {
        var s = sc(va), rail = [];
        for (var j3 = 0; j3 <= 12; j3++) { var t3 = j3 / 12; rail.push(T(ua + (ub - ua) * t3, va + (vb - va) * t3 - RAIL)); }
        path(rail, Math.max(2, 7 * s), false);
        for (var i3 = 1; i3 < n; i3 += 2) { var t4 = (i3 + 0.5) / n, u = ua + (ub - ua) * t4, v = va + (vb - va) * (i3 + 1) / n; path([T(u, v), T(u, va + (vb - va) * t4 - RAIL)], Math.max(2, 3.4 * s), false); }
      }
    }
  }
  if (o.dark !== false) { mask(function (x, y) { return y > VP - 120; }); tone(function (x, y) { return Math.min(0.5, Math.max(0, (y - (VP - 120)) / 120 * 0.5)); }); mask(); }
  return { floor: function (f) { return T(124, f); }, vanish: [CX, VP] };
}

// tally(o): a count kept by hand: strokes in fives, each stroke with its own
// tilt, bow, length and pressure, the fifth struck across. o.count (84),
// o.x, o.y (top left), o.groups (per row, 4), o.size (stroke length, 38),
// o.weight (4.2). Returns where the next stroke would go: { x, y }.
function tally(o) {
  o = o || {};
  var n = o.count == null ? 84 : o.count, per = o.groups || 4, h = o.size || 38, w = o.weight || 4.2;
  var mark = function (x, y) { var tilt = (rand() - 0.45) * 0.12, bow = (rand() - 0.5) * 3.5, hh = h * (0.86 + rand() * 0.22), press = 0.8 + rand() * 0.45, p = []; for (var i = 0; i <= 8; i++) { var t = i / 8; p.push([x + tilt * hh * t + bow * Math.sin(Math.PI * t), y + hh * t]); } path(p, function (t) { return Math.max(2, w * press * (0.6 + 0.6 * Math.sin(Math.PI * Math.min(1, 0.1 + t)))); }, false); };
  var strike = function (x0, y0, x1, y1) { var p = [], bow = (rand() - 0.5) * 4; for (var i = 0; i <= 8; i++) { var t = i / 8; p.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + bow * Math.sin(Math.PI * t)]); } path(p, function (t) { return Math.max(2, w * 0.9 * (0.55 + 0.6 * Math.sin(Math.PI * t))); }, false); };
  var y0 = o.y == null ? plate.bottom + 18 : o.y, x = (o.x == null ? 8 : o.x) + rand() * 5, g = 0, left = n, sp = 9;
  while (left > 0) {
    var gy = y0 + (rand() - 0.5) * 5; sp = 8 + rand() * 2;
    var m = Math.min(4, left);
    for (var i = 0; i < m; i++) mark(x + i * sp, gy);
    left -= m;
    if (m === 4 && left > 0) { strike(x - 5 - rand() * 3, gy + h * 0.82 + rand() * 5, x + 3 * sp + 7 + rand() * 3, gy + 5 + rand() * 5); left -= 1; }
    else if (m < 4) return { x: x + m * sp, y: gy };
    x += 3 * sp + 26 + rand() * 6; g++;
    if (g % per === 0) { x = (o.x == null ? 8 : o.x) + rand() * 5; y0 += h + 10 + rand() * 4; }
  }
  return { x: x, y: y0 };
}

// swell(o): open water drawn by hand: sparse flicks at o.top crowding and
// lengthening with depth until they fuse dark at o.bottom (H).
function swell(o) {
  o = o || {};
  var s0 = o.top == null ? plate.bottom + 100 : o.top, b = o.bottom == null ? H : o.bottom, k = o.calm || 1;
  var wave = function (x, y) { return 3.5 * k * Math.sin(x / 38 + y / 23) + 2 * noise(x / 50, y / 40, 10); };
  var y = s0;
  while (y < b + 6) {
    var d = (y - s0) / (b - s0), gap = 16 - 11.5 * Math.pow(d, 0.75), len = 8 + 200 * Math.pow(d, 1.8), wd = 2 + 0.6 * Math.pow(d, 2), x = -10 + rand() * 30;
    while (x < W + 10) {
      var l = len * (0.4 + rand() * 0.9), p = [];
      for (var i = 0; i <= 8; i++) { var xx = x + l * i / 8; p.push([xx, y + wave(xx, y) - 1.5 * Math.sin(Math.PI * i / 8) * (1 - d)]); }
      path(p, function (t) { return Math.max(2, wd * (0.65 + 0.45 * Math.sin(Math.PI * t))); }, false);
      x += l + 7 + rand() * (46 * Math.pow(1 - d, 1.5) + 5);
    }
    y += gap;
  }
}

// fall(o): one decisive stroke from o.from [x, y] to o.to [x, y], cut through
// whatever lies under it by a white channel, heavy where it starts and
// steady after. o.weight (3), o.channel (white on each side, 3).
function fall(o) {
  o = o || {};
  var a = o.from || [W / 2, plate.bottom], b = o.to || [W / 2, H + 10], w = o.weight || 3, c = o.channel == null ? 3 : o.channel;
  ink(false); path([a, b], function (t) { return w + 2 * c + 2 * (1 - t); }, false); ink(true);
  path([a, b], function (t) { return t < 0.06 ? w + 1.5 - 25 * t : w; }, false);
}

// strands(o): a field of strands leaning in a wind and drawn down to one point,
// o.tip [x, y]; o.count (50), o.top (plate.bottom; 0 to run on into the head),
// o.lean (34), o.wobble (10).
function strands(o) {
  o = o || {};
  var top = o.top == null ? plate.bottom : o.top, tip = o.tip || [150, plate.bottom + 0.58 * (H - plate.bottom)], N = o.count || 50, lean = o.lean == null ? 34 : o.lean, wob = o.wobble == null ? 10 : o.wobble;
  var sm = function (s) { return s * s * (3 - 2 * s); };
  for (var i = 0; i < N; i++) {
    var x0 = -46 + (W + 70) * (i + 0.5) / N, pts = [];
    for (var s = 0; s <= 1.0001; s += 0.004) { var y = top + s * (tip[1] - top), e = sm(Math.pow(s, 1.3)), l = lean * Math.sin(Math.PI * Math.pow(s, 0.8)) * (1 - e), wb = (1 - e) * wob * noise(i * 0.15, y / 150); pts.push([x0 + (tip[0] - x0) * e + l + wb, y]); }
    path(pts, o.weight || 2);
  }
  return { tip: tip };
}

// crests(o): a swell coming in slant (o.angle, 0.32) and bending round a mass,
// o.mass: a list of points; it breaks into spray on the near face and lies
// long and still behind it. The mass is drawn solid. o.top (plate.bottom).
function crests(o) {
  o = o || {};
  var poly = o.mass || [[140, 312], [97, 414], [72, 528], [50, 650], [218, 650], [196, 540], [184, 418], [166, 300]];
  var top = o.top == null ? plate.bottom : o.top, th = o.angle == null ? 0.32 : o.angle, sp0 = o.spacing || 13;
  var cxm = 0, ytop = 1e9; for (var i = 0; i < poly.length; i++) { cxm += poly[i][0] / poly.length; ytop = Math.min(ytop, poly[i][1]); }
  var segd = function (x, y) { var best = 1e9; for (var i = 0; i < poly.length; i++) { var p = poly[i], q = poly[(i + 1) % poly.length], dx = q[0] - p[0], dy = q[1] - p[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - p[0]) * dx + (y - p[1]) * dy) / L)), ex = p[0] + t * dx - x, ey = p[1] + t * dy - y; best = Math.min(best, ex * ex + ey * ey); } return Math.sqrt(best); };
  var G = 4, gw = Math.ceil(W / G) + 2, gh = Math.ceil(H / G) + 2, D = new Float32Array(gw * gh);
  for (var j = 0; j < gh; j++) for (var i2 = 0; i2 < gw; i2++) D[j * gw + i2] = j * G < top - 8 ? 999 : segd(i2 * G, j * G);
  var dAt = function (x, y) { var i = Math.max(0, Math.min(gw - 2, Math.floor(x / G))), j = Math.max(0, Math.min(gh - 2, Math.floor(y / G))), fx = x / G - i, fy = y / G - j; return (D[j * gw + i] * (1 - fx) + D[j * gw + i + 1] * fx) * (1 - fy) + (D[(j + 1) * gw + i] * (1 - fx) + D[(j + 1) * gw + i + 1] * fx) * fy; };
  var ct = Math.cos(th), st = Math.sin(th);
  mask(function (x, y) { return y >= top; });
  tone(function (x, y) {
    var d = dAt(x, y), lee = y > ytop + 10 && x > cxm, T = y * ct - x * st + 62 * Math.exp(-d / 46) + 5 * noise(x / 40, y / 40), sp = lee ? sp0 * 1.85 : sp0, f = ((T % sp) + sp) % sp, on = f < 2.2;
    if (lee) return on && d > 8 ? 1 : 0;
    var k = Math.max(0, 1 - d / 34);
    if (k > 0) { if (on && noise(x / 4, y / 4) < k * 1.6 - 0.5) on = false; return Math.max(on ? 1 : 0, 0.34 * k * k * (0.6 + 0.4 * noise(x / 7, y / 7))); }
    return on ? 1 : 0;
  }, 1);
  mask();
  fill(poly);
}

// grass(o): blades of grass leaning in the wind from a ground line at o.ground,
// across o.from to o.to in x; o.count (60), o.height ([14, 32]), o.lean (1.3,
// to the right; negative to the left), o.weight (3).
function grass(o) {
  o = o || {};
  var g = o.ground == null ? plate.bottom + 30 : o.ground, x0 = o.from == null ? -20 : o.from, x1 = o.to == null ? W + 20 : o.to;
  var n = o.count || 60, hmin = o.height ? o.height[0] : 14, hmax = o.height ? o.height[1] : 32, lean = o.lean == null ? 1.3 : o.lean, w = o.weight || 3;
  for (var i = 0; i < n; i++) {
    var x = x0 + rand() * (x1 - x0), h = hmin + rand() * (hmax - hmin), ln = lean * (0.6 + rand() * 0.8), p = [];
    for (var k = 0; k <= 8; k++) { var t = k / 8; p.push([x + ln * t * t * h, g - h * t + 0.3 * ln * h * t * t]); }
    path(p, function (t) { return Math.max(2, w * (1 - 0.8 * t)); }, false);
  }
}
// ---- the program ----
