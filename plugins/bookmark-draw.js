// plugins/bookmark-draw.js — the drawing side of the Bookmark slip
// (plugins/bookmark.js): a small language of formulas, a 1-bit canvas, and
// the measurements that tell a drawing's author what it looks like.
//
// A drawing is one to three families of lines. A family is N lines; each
// line is traced by a point that moves from t = 0 to t = 1, and two
// formulas give where the point is: x from -1 (left edge of the face) to 1
// (right edge), y from 0 (top) to 1 (foot). The formulas see which line
// they are on (i, u, c), where along it they are (t) and which face they
// draw (v), so one pair of formulas makes a whole family, each line a
// little different from the last. This is how the first four bookmark
// drawings were made by hand; here the LLM writes the formulas.
//
// A formula is arithmetic and nothing else: numbers, the variables and
// functions listed below, + - * / ^ and brackets. It is read by the parser
// in this file and never evaluated as code, so whatever the model writes
// can only compute numbers.
//
// Line art for a 203 dpi thermal head: lines are 2 dots wide (4 when a
// family marks them heavy), drawn without anti-aliasing, and handed to the
// template as a data: PNG, so the dots that print are the dots drawn.

import zlib from 'node:zlib';

// ---- formulas ----

// Smooth one-dimensional noise in -1..1, the same for the same x.
function noise(x) {
  const at = k => {
    let h = Math.imul(k | 0, 374761393) ^ 0x5bf03635;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return (((h ^ (h >>> 16)) >>> 0) / 4294967295) * 2 - 1;
  };
  const k = Math.floor(x);
  const f = x - k;
  const s = f * f * (3 - 2 * f);
  return at(k) + (at(k + 1) - at(k)) * s;
}

const FUNCTIONS = {
  sin: [1, Math.sin], cos: [1, Math.cos], tan: [1, Math.tan], abs: [1, Math.abs],
  sqrt: [1, Math.sqrt], exp: [1, Math.exp], log: [1, Math.log], sign: [1, Math.sign],
  floor: [1, Math.floor], ceil: [1, Math.ceil], round: [1, Math.round], noise: [1, noise],
  pow: [2, Math.pow], min: [2, Math.min], max: [2, Math.max],
  mod: [2, (a, b) => a - b * Math.floor(a / b)],
  step: [2, (edge, x) => (x >= edge ? 1 : 0)],
  clamp: [3, (x, lo, hi) => Math.min(hi, Math.max(lo, x))],
  mix: [3, (a, b, k) => a + (b - a) * k],
};
// i: the line's number from 0. n: how many lines. u: i from 0 to 1.
// c: i from -1 to 1. t: along the line, 0 to 1. v: 0 on the front, 1 on
// the verso. pi.
export const VARIABLES = ['i', 'n', 'u', 'c', 't', 'v', 'pi'];
export const FUNCTION_NAMES = Object.keys(FUNCTIONS);

const MAX_FORMULA = 320; // characters
const MAX_NODES = 200;
const TOKEN = /\s*(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?|[a-z]+|[-+*/^(),])/y;

// A formula as a function of { i, n, u, c, t, v, pi }. Throws a plain
// message on anything that is not arithmetic in the listed names.
export function compile(source) {
  const text = String(source ?? '').trim().toLowerCase();
  if (!text) throw new Error('the formula is empty');
  if (text.length > MAX_FORMULA) throw new Error(`the formula is longer than ${MAX_FORMULA} characters`);
  const tokens = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) {
      if (!text.slice(at).trim()) break;
      throw new Error(`"${text.slice(at).trim()[0]}" is not allowed in a formula`);
    }
    tokens.push(m[1]);
  }
  let pos = 0;
  let nodes = 0;
  const uses = new Set();
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  const node = fn => {
    if (++nodes > MAX_NODES) throw new Error('the formula is too long');
    return fn;
  };

  function primary() {
    const tok = take();
    if (tok === undefined) throw new Error('the formula stops too early');
    if (tok === '(') {
      const inner = sum();
      if (take() !== ')') throw new Error('a bracket is not closed');
      return inner;
    }
    if (/^[\d.]/.test(tok)) {
      const value = Number(tok);
      return node(() => value);
    }
    if (/^[a-z]+$/.test(tok)) {
      if (peek() === '(') {
        const known = Object.hasOwn(FUNCTIONS, tok) ? FUNCTIONS[tok] : null;
        if (!known) throw new Error(`"${tok}" is not a function a formula can use`);
        take();
        const args = [sum()];
        while (peek() === ',') {
          take();
          args.push(sum());
        }
        if (take() !== ')') throw new Error('a bracket is not closed');
        const [arity, fn] = known;
        if (args.length !== arity) throw new Error(`${tok} takes ${arity} value${arity > 1 ? 's' : ''}`);
        return node(env => fn(...args.map(a => a(env))));
      }
      if (!VARIABLES.includes(tok)) throw new Error(`"${tok}" is not a name a formula can use`);
      uses.add(tok);
      return node(env => env[tok]);
    }
    throw new Error(`"${tok}" is in the wrong place`);
  }
  function power() {
    const base = primary();
    if (peek() !== '^') return base;
    take();
    const exponent = unary(); // right to left: a^b^c is a^(b^c)
    return node(env => base(env) ** exponent(env));
  }
  function unary() {
    if (peek() === '-') {
      take();
      const inner = unary();
      return node(env => -inner(env));
    }
    if (peek() === '+') {
      take();
      return unary();
    }
    return power();
  }
  function product() {
    let left = unary();
    while (peek() === '*' || peek() === '/') {
      const op = take();
      const a = left;
      const b = unary();
      left = node(op === '*' ? env => a(env) * b(env) : env => a(env) / b(env));
    }
    return left;
  }
  function sum() {
    let left = product();
    while (peek() === '+' || peek() === '-') {
      const op = take();
      const a = left;
      const b = product();
      left = node(op === '+' ? env => a(env) + b(env) : env => a(env) - b(env));
    }
    return left;
  }

  const fn = sum();
  if (pos < tokens.length) throw new Error(`"${tokens[pos]}" is in the wrong place`);
  fn.uses = uses;
  return fn;
}

// ---- a 1-bit canvas ----

export const ART_W = 248; // the drawing's box on a face, in dots
export const ART_H = 640;
const HALF = 118; // x = 1 is this many dots from the centre line
const TOP = 10; // y = 0 is this many dots down; y = 1 is as far from the foot
const SPAN = ART_H - 2 * TOP;

function makeCanvas(w, h) {
  const ink = new Uint8Array(w * h);
  const dot = (x, y) => {
    if (x >= 0 && y >= 0 && x < w && y < h) ink[y * w + x] = 1;
  };
  const stamp = (x, y, size) => {
    const x0 = Math.round(x - size / 2);
    const y0 = Math.round(y - size / 2);
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) dot(x0 + dx, y0 + dy);
  };
  return {
    w, h, ink,
    line(points, size) {
      for (let k = 1; k < points.length; k++) {
        const [ax, ay] = points[k - 1];
        const [bx, by] = points[k];
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2));
        for (let s = 0; s <= steps; s++) stamp(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps, size);
      }
    },
    disc(cx, cy, r) {
      for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) dot(x, y);
        }
      }
    },
    rect(x, y, rw, rh) {
      for (let dy = 0; dy < rh; dy++) for (let dx = 0; dx < rw; dx++) dot(Math.round(x) + dx, Math.round(y) + dy);
    },
  };
}

// The canvas as a 1-bit grayscale PNG data: URL, turned upside down when
// asked (the front face is printed that way).
function toPng({ w, h, ink }, upsideDown) {
  const stride = Math.ceil(w / 8) + 1; // a filter byte, then the packed row
  const rows = Buffer.alloc(stride * h, 0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const on = upsideDown ? ink[(h - 1 - y) * w + (w - 1 - x)] : ink[y * w + x];
      if (!on) rows[y * stride + 1 + (x >> 3)] |= 0x80 >> (x & 7); // 1 is white
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = 1; // bit depth; colour type 0 (gray), default compression, filter and interlace follow as zeros
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString('base64')}`;
}

// ---- a design's drawing ----

export const MARKS = ['dot', 'ring', 'cross'];
const MAX_FAMILIES = 3;
const MAX_LINES = 60;
const MAX_MARKS = 4;
const SAMPLES = 320; // points traced along each line

const finite = Number.isFinite;

// Trace every family of one face in model space. Returns the visible runs
// of each line, the formulas that could not be read, and how much of what
// was traced gave no number.
function trace(drawing, verso) {
  const errors = [];
  const runs = []; // { points: [[x, y], ...], heavy }
  let traced = 0;
  let lost = 0;
  let usesFace = false;
  (drawing.families || []).slice(0, MAX_FAMILIES).forEach((family, f) => {
    const part = {};
    for (const name of ['x', 'y', 'heavy', 'show']) {
      const optional = name === 'heavy' || name === 'show';
      if (optional && (family[name] == null || family[name] === '')) continue;
      try {
        part[name] = compile(family[name]);
        if (part[name].uses.has('v')) usesFace = true;
      } catch (err) {
        errors.push(`${name} of family ${f + 1}: ${err.message}`);
      }
    }
    if (!part.x || !part.y) return;
    const n = Math.min(MAX_LINES, Math.max(1, Math.round(Number(family.lines) || 1)));
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) : 0.5;
      const env = { i, n, u, c: u * 2 - 1, t: 0.5, v: verso ? 1 : 0, pi: Math.PI };
      const heavy = part.heavy ? part.heavy(env) > 0 : false;
      let run = [];
      for (let j = 0; j <= SAMPLES; j++) {
        env.t = j / SAMPLES;
        const shown = part.show ? part.show(env) > 0 : true;
        if (!shown) {
          if (run.length > 1) runs.push({ points: run, heavy });
          run = [];
          continue;
        }
        traced++;
        const x = part.x(env);
        const y = part.y(env);
        if (finite(x) && finite(y) && Math.abs(x) < 20 && Math.abs(y) < 20) run.push([x, y]);
        else {
          lost++;
          if (run.length > 1) runs.push({ points: run, heavy });
          run = [];
        }
      }
      if (run.length > 1) runs.push({ points: run, heavy });
    }
  });
  return { runs, errors, traced, lost, usesFace };
}

// One face of a drawing on a canvas. A drawing that runs past the face is
// shrunk to fit it; one that stays inside is left where its author put
// it. A drawing whose formulas never use v gets its verso turned top to
// foot, so the two faces differ.
function drawFace(drawing, verso) {
  const canvas = makeCanvas(ART_W, ART_H);
  const { runs, errors, traced, lost, usesFace } = trace(drawing, verso);
  const marks = (drawing.marks || []).slice(0, MAX_MARKS).filter(m => finite(m?.x) && finite(m?.y));

  let minX = -1;
  let maxX = 1;
  let minY = 0;
  let maxY = 1;
  for (const { points } of runs) {
    for (const [x, y] of points) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const flip = verso && !usesFace;
  const place = ([x, y]) => {
    const fx = ((x - minX) / (maxX - minX)) * 2 - 1;
    const fy = (y - minY) / (maxY - minY);
    return [ART_W / 2 + fx * HALF, TOP + (flip ? 1 - fy : fy) * SPAN];
  };

  let length = 0; // dots of line drawn, times its width
  for (const { points, heavy } of runs) {
    const placed = points.map(place);
    for (let k = 1; k < placed.length; k++) {
      length += Math.hypot(placed[k][0] - placed[k - 1][0], placed[k][1] - placed[k - 1][1]) * (heavy ? 4 : 2);
    }
    canvas.line(placed, heavy ? 4 : 2);
  }
  for (const mark of marks) {
    const [mx, my] = place([Math.max(minX, Math.min(maxX, mark.x)), Math.max(minY, Math.min(maxY, mark.y))]);
    if (mark.shape === 'cross') {
      canvas.rect(mx - 2.5, my - 56, 5, 112);
      canvas.rect(mx - 32, my - 20, 64, 5);
    } else if (mark.shape === 'ring') {
      for (let a = 0; a < 360; a += 2) canvas.rect(mx + 11 * Math.cos((a * Math.PI) / 180) - 1, my + 11 * Math.sin((a * Math.PI) / 180) - 1, 2, 2);
    } else {
      canvas.disc(mx, my, 5);
    }
  }
  return { canvas, errors, traced, lost, length, lines: runs.length };
}

// ---- what a drawing looks like, in numbers ----

// The share of ink that sits in solid patches: dots whose 7 by 7
// surroundings are all ink. Thin lines that keep apart have none.
function solidShare({ w, h, ink }) {
  const sums = new Uint32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += ink[y * w + x];
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  let total = 0;
  let solid = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!ink[y * w + x]) continue;
      total++;
      if (x < 3 || y < 3 || x + 4 > w || y + 4 > h) continue;
      const a = sums[(y - 3) * (w + 1) + x - 3];
      const b = sums[(y - 3) * (w + 1) + x + 4];
      const c = sums[(y + 4) * (w + 1) + x - 3];
      const d = sums[(y + 4) * (w + 1) + x + 4];
      if (d - b - c + a === 49) solid++;
    }
  }
  return total ? solid / total : 0;
}

// Measure a face and say, in sentences its author can act on, what is
// wrong with it as a print. An empty list means it is fit to print; it
// does not mean it is good.
function measure({ canvas, errors, traced, lost, length, lines }) {
  const { w, h, ink } = canvas;
  let dots = 0;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!ink[y * w + x]) continue;
      dots++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  const pct = n => Math.round(n * 100);
  const facts = {
    lines,
    ink: dots / (w * h),
    width: dots ? (maxX - minX + 1) / w : 0,
    height: dots ? (maxY - minY + 1) / h : 0,
    solid: solidShare(canvas),
    overlap: length > 0 ? Math.max(0, 1 - dots / length) : 0,
    lost: traced ? lost / traced : 0,
  };
  const problems = errors.map(e => `A formula cannot be read (${e}).`);
  if (!dots) {
    problems.push('Nothing is drawn.');
    return { facts, problems };
  }
  if (facts.ink < 0.04) problems.push(`The drawing is too faint: ink covers ${pct(facts.ink)}% of the face. Use more lines or longer ones.`);
  if (facts.ink > 0.24) problems.push(`The drawing is too black: ink covers ${pct(facts.ink)}% of the face. Use fewer lines or space them out. Keep it under 20%.`);
  if (facts.width < 0.55) problems.push(`The drawing uses only ${pct(facts.width)}% of the face's width. Let x reach close to -1 and 1.`);
  if (facts.height < 0.6) problems.push(`The drawing uses only ${pct(facts.height)}% of the face's height. Let y run from near 0 to near 1.`);
  if (facts.solid > 0.08) problems.push(`${pct(facts.solid)}% of the ink has run together into solid black. Where lines draw close, stop them with show before they touch, or use fewer lines.`);
  if (facts.overlap > 0.5) problems.push(`Lines lie on top of each other: ${pct(facts.overlap)}% of what was drawn is hidden under other lines. Make the lines differ more from one to the next.`);
  if (facts.lost > 0.2) problems.push(`${pct(facts.lost)}% of the points have no number (a division by zero, a root or a power of a negative). Rewrite those formulas.`);
  return { facts, problems };
}

// Both faces of a drawing: the PNGs the template prints (the front upside
// down), an upright front for the author to look at, the facts and the
// problems. The front's problems come first; the verso adds only its own.
export function render(drawing) {
  const front = drawFace(drawing, false);
  const back = drawFace(drawing, true);
  const seen = measure(front);
  const behind = measure(back);
  const problems = [...seen.problems];
  for (const p of behind.problems) {
    if (!problems.includes(p)) problems.push(`On the verso: ${p.charAt(0).toLowerCase()}${p.slice(1)}`);
  }
  return {
    front_art: toPng(front.canvas, true),
    back_art: toPng(back.canvas, false),
    look: toPng(front.canvas, false),
    facts: seen.facts,
    problems,
  };
}

// ---- four drawings in the language ----
// The first four bookmarks, as the formulas that make them. They show the
// model how the language is used; they are not offered as answers.

export const EXAMPLES = [
  {
    about: 'A bundle of paths that cross over twice and part again. Each path swings a little out of step with the next.',
    families: [{
      lines: 10,
      x: 'c*0.64*cos(2*pi*t + v*pi/3) + 0.18*sin(4*pi*t + i*0.22)',
      y: 't',
      heavy: '0.6 - mod(i, 3)',
    }],
    marks: [],
  },
  {
    about: 'Lines from the top and the foot that draw in toward one axis. They stop together before they would touch, and leave an opening.',
    families: [{
      lines: 24,
      x: 'c*0.9*pow(abs(cos(pi*t)), 1.35 - 0.6*v)',
      y: 't',
      show: 'pow(abs(cos(pi*t)), 1.35 - 0.6*v) - 0.42',
    }],
    marks: [],
  },
  {
    about: 'Uneven rings around a centre, like the rings of a tree, open on one side. Here t goes round the ring and i counts outward.',
    families: [{
      lines: 16,
      x: '0.94*(i+1)/n*cos(2*pi*t + 0.6 - 0.44*v)*(1 + 0.037*sin(5*(2*pi*t + 0.6) + i*0.37) + 0.027*cos(9*(2*pi*t + 0.6) + i*0.18))',
      y: '0.5 + 0.48*(i+1)/n*sin(2*pi*t + 0.6 - 0.44*v)*(1 + 0.037*sin(5*(2*pi*t + 0.6) + i*0.37) + 0.027*cos(9*(2*pi*t + 0.6) + i*0.18))',
      heavy: '0.6 - mod(i, 5)',
      show: '(t - 0.035)*(0.965 - t)',
    }],
    marks: [{ shape: 'dot', x: 0, y: 0.5 }],
  },
  {
    about: 'Level lines that grow shorter and calmer down the face until almost nothing is left. Here u places each line and t runs along it.',
    families: [{
      lines: 49,
      x: '(2*t - 1)*(0.04 + 0.96*pow(abs(1 - u - v), 1.8))',
      y: 'u + 0.013*pow(abs(1 - u - v), 1.8)*sin(3*pi*t + 4*u)*sin(pi*t)',
      heavy: '0.6 - mod(i, 6)',
    }],
    marks: [],
  },
];
