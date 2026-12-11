// plugins/bookmark.js — a bookmark for the book you name, as a plugin.
//
// It works on request, in two steps, from its Slips page: no schedule, no
// messages.
// - Generate (slips.prepare -> prepare): reads the title, author and
//   direction from config, asks the LLM (through ctx.llm) for a design and
//   draws it. The drawn strip becomes the stored sample of the slip's
//   template, so the slip's preview shows it. Each press asks for a new
//   design; pressing again for the same book asks for a different one.
// - Print (slips.run -> run): prints the template with that stored sample.
//   What the preview shows is what prints. No LLM call.
//
// The design is a concept word, a short code, one of four drawing families
// and four numbers between 0 and 1 that shape the drawing. The LLM chooses
// among drawings this file knows how to make; it writes no drawing code, so
// every reply prints.
//
// The drawings are line art for a 203 dpi thermal head: every line is at
// least 2 dots wide and stops before it would touch its neighbour. Each is
// rasterised here to strict black and white and handed to the template as
// a data: PNG, so the dots that print are the dots drawn (a vector path
// would be anti-aliased and dithered by the renderer).
//
// The strip folds twice: down its length (the right half is blank and ends
// up inside), then across at the dashed line. The front is printed upside
// down at the head of the strip so both faces read upright from the fold.
// The tab at the foot wraps around the front and tucks into its slit.
//
// Config (editable from the Slips page):
//   title      the book's title
//   author     its author (optional)
//   direction  what the drawing should say, in your words (optional)

import zlib from 'node:zlib';
import { z } from 'zod';
import { escapeHtml } from '../render/escape-html.js';

export const id = 'bookmark';

export const meta = {
  title: 'Bookmark',
  description: 'Designs a bookmark for the book you name and prints it.',
  category: 'reading',
  trigger: 'On request',
};

export const defaults = {
  enabled: true,
  config: { title: '', author: '', direction: '' },
};

// Not plain "Bookmark": an owner may already have a template of that name,
// and a slip prints with whatever stored template carries its name.
export const templates = ['Folded Bookmark'];

// ---- the design the LLM returns ----

export const FAMILIES = ['strands', 'converge', 'rings', 'horizons'];
const MARKS = ['none', 'cross', 'dot'];

const Design = z.object({
  concept: z.string().describe('One English word for the idea the book turns on. Capitals, no spaces.'),
  short: z.string().describe('A code for the title: 2 to 5 capital letters.'),
  family: z.enum(FAMILIES).describe('Which drawing fits the concept.'),
  count: z.number().describe('0 to 1. How many lines: 0 is sparse, 1 is dense.'),
  turn: z.number().describe('0 to 1. See the family for what it turns.'),
  sway: z.number().describe('0 to 1. See the family for what it sways.'),
  taper: z.number().describe('0 to 1. See the family for what it tapers.'),
  mark: z.enum(MARKS).describe('A mark at the centre of a converge drawing. Use none for the other families.'),
});

const PROMPT = `You design a bookmark for one book. The bookmark carries one word, the concept
the book turns on, and one line drawing that shows that concept. Choose the
word first, then the drawing that fits it.

There are four drawings. Each takes four numbers from 0 to 1.

strands: a bundle of paths that run down the page, cross and part again.
  For books about systems, relations, dependence, exchange.
  count: how many paths. turn: how often the bundle crosses over itself.
  sway: how far the whole bundle swings from side to side.
  taper: how far out of step the paths are with each other.

converge: lines from the top and from the bottom that draw in to one axis,
  with an opening between them. For books about faith, argument, focus, a
  single answer.
  count: how many lines. turn: how late they draw in (0 early, 1 late).
  sway: how tall the opening is. taper: not used, give 0.5.
  mark: what stands in the opening. A cross only for a Christian book.

rings: closed uneven rings around a centre, with a gap, like the rings of a
  tree or the grooves of a record. For books about memory, time, growth,
  loss.
  count: how many rings. turn: where the gap sits around the ring.
  sway: how uneven the rings are. taper: how many lobes the unevenness has.

horizons: level lines that grow shorter and calmer down the page until
  almost nothing is left. For books about silence, rest, the sea, endings.
  count: how many lines. turn: how many swells cross each line.
  sway: how high the swells are. taper: how fast the lines shorten.

Choose the numbers from the book's own temper, and use the whole range:
- count: a crowded, technical or many-voiced book is dense (0.7 to 1). A
  spare, short or quiet one is sparse (0 to 0.3).
- the other three: a restless, divided or stormy book pushes them high. A
  calm, settled or orderly one keeps them low. Let them differ from each
  other.
Do not answer 0.5 for everything. Two different books must not get the
same numbers.

Make the design for this book alone. Do not fall back on a stock answer
for its genre: think about what happens in this book, what it argues or
how it feels to read, and let the word and the drawing come from that.`;

// What the model sent, made safe to draw and to print: the numbers clamped
// to 0..1, the words reduced to capitals.
function normalize(raw) {
  const unit = v => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5);
  const caps = (s, max, fallback) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, max) || fallback;
  return {
    concept: caps(raw.concept, 18, 'READING'),
    short: caps(raw.short, 5, 'BOOK'),
    family: FAMILIES.includes(raw.family) ? raw.family : 'strands',
    count: unit(raw.count),
    turn: unit(raw.turn),
    sway: unit(raw.sway),
    taper: unit(raw.taper),
    mark: MARKS.includes(raw.mark) ? raw.mark : 'none',
  };
}

// ---- a 1-bit canvas ----

const ART_W = 248; // the drawing's box on a face, in dots
const ART_H = 640;

function makeCanvas(w, h) {
  const ink = new Uint8Array(w * h);
  const dot = (x, y) => {
    if (x >= 0 && y >= 0 && x < w && y < h) ink[y * w + x] = 1;
  };
  // a square brush of `size` dots, centred on the point
  const stamp = (x, y, size) => {
    const x0 = Math.round(x - size / 2);
    const y0 = Math.round(y - size / 2);
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) dot(x0 + dx, y0 + dy);
  };
  return {
    w, h, ink,
    line(points, size) {
      for (let i = 1; i < points.length; i++) {
        const [ax, ay] = points[i - 1];
        const [bx, by] = points[i];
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

// ---- the four drawings ----
// Each draws into a box centred on cx, from y0 down h, half-width hw. The
// verso is the same drawing a step on: a shifted phase, a softer power, the
// gap moved, the taper reversed.

const lerp = (a, b, t) => a + (b - a) * t;

function drawStrands(c, d, verso, cx, y0, h, hw) {
  const n = Math.round(lerp(6, 12, d.count));
  const turns = lerp(0.5, 1.5, d.turn);
  const wobble = hw * lerp(0, 0.3, d.sway);
  const step = lerp(0, 0.45, d.taper);
  const spread = (hw - wobble) / ((n - 1) / 2 || 1);
  const phase = verso ? Math.PI / 3 : 0;
  for (let i = 0; i < n; i++) {
    const at = t => cx + (i - (n - 1) / 2) * spread * Math.cos(2 * Math.PI * turns * t + phase)
      + wobble * Math.sin(4 * Math.PI * turns * t + i * step);
    const points = [];
    for (let j = 0; j <= 400; j++) points.push([at(j / 400), y0 + (h * j) / 400]);
    c.line(points, i % 3 ? 2 : 4);
    c.disc(at(0), y0, 4.5);
  }
}

function drawConverge(c, d, verso, cx, y0, h, hw) {
  const n = Math.round(lerp(8, 14, d.count));
  const power = lerp(0.7, 2, d.turn) * (verso ? 0.55 : 1);
  // the opening is at least as tall as the mark that stands in it
  const opening = Math.max(lerp(0.04, 0.12, d.sway), d.mark === 'cross' ? 0.105 : d.mark === 'dot' ? 0.03 : 0);
  const unit = hw / n;
  const draw = t => Math.abs(Math.cos(Math.PI * t)) ** power;
  for (let i = 1; i <= n; i++) {
    // A line stops where it would come within 4 dots of its neighbour;
    // every second one runs on, then every fourth.
    let keep = 1;
    while (i % (keep * 2) === 0) keep *= 2;
    for (const side of [-1, 1]) {
      for (const fromFoot of [false, true]) {
        const points = [];
        for (let j = 0; j <= 240; j++) {
          const t = fromFoot ? 1 - j / 480 : j / 480;
          if (unit * keep * draw(t) < 4.2 || Math.abs(t - 0.5) < opening) break;
          points.push([cx + side * i * unit * draw(t), y0 + h * t]);
        }
        if (points.length > 1) c.line(points, 2);
      }
    }
  }
  const mid = y0 + h / 2;
  if (d.mark === 'cross') {
    const arm = hw * 0.27;
    c.rect(cx - 2.5, mid - arm * 1.75, 5, Math.round(arm * 3.5));
    c.rect(cx - arm, mid - arm * 0.62, Math.round(arm * 2), 5);
  } else if (d.mark === 'dot') {
    c.disc(cx, mid, 7);
  }
}

function drawRings(c, d, verso, cx, y0, h, hw) {
  const n = Math.round(lerp(12, 24, d.count));
  const gapAt = d.turn * 2 * Math.PI + (verso ? -0.44 : 0);
  // More rings sit closer together, so they take less unevenness before
  // one ring's bulge runs into the next ring.
  const uneven = lerp(0, 1.3, d.sway) * (15 / n);
  const lobes = 3 + Math.round(d.taper * 3);
  const cy = y0 + h / 2;
  for (let i = 1; i <= n; i++) {
    const points = [];
    for (let j = 0; j <= 320; j++) {
      if (j < 10 + (i % 5) || j > 310 - (i % 7)) continue; // the gap
      const a = (j / 320) * 2 * Math.PI + gapAt;
      const r = i / n;
      const warp = 1 + uneven * (0.037 * Math.sin(a * lobes + (i * 7.4) / n) + 0.027 * Math.cos(a * (lobes * 2 - 1) + (i * 3.5) / n));
      points.push([cx + hw * 0.92 * r * Math.cos(a) * warp, cy + (h / 2) * 0.96 * r * Math.sin(a) * warp]);
    }
    c.line(points, i % 5 ? 2 : 4);
  }
  c.disc(cx, cy, 5);
}

function drawHorizons(c, d, verso, cx, y0, h, hw) {
  const n = Math.round(lerp(36, 60, d.count));
  const swells = lerp(1, 5, d.turn);
  const height = lerp(0, 14, d.sway);
  const power = lerp(1, 2.6, d.taper);
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const a = (verso ? t : 1 - t) ** power;
    const length = 10 + (2 * hw - 10) * a;
    const y = y0 + h * t;
    const points = [];
    for (let j = 0; j <= 160; j++) {
      const u = j / 160;
      points.push([cx - length / 2 + u * length, y + height * a * Math.sin(u * Math.PI * swells + t * 4) * Math.sin(u * Math.PI)]);
    }
    c.line(points, i % 6 ? 2 : 3);
  }
}

const DRAW = { strands: drawStrands, converge: drawConverge, rings: drawRings, horizons: drawHorizons };

// One face's drawing as a data: PNG. The box leaves 10 dots above and below
// the drawing for line ends and dots.
export function drawArt(design, { verso = false } = {}) {
  const canvas = makeCanvas(ART_W, ART_H);
  DRAW[design.family](canvas, design, verso, ART_W / 2, 10, ART_H - 20, 118);
  return toPng(canvas, !verso); // the front prints upside down
}

// ---- the print's data ----

// The largest serif size at which the title sets in the room above the
// drawing: the longest word within the face, and the lines within 150
// dots. Widths are estimates (capitals and lowercase of DejaVu Serif), kept
// wide so the real setting never runs over.
function titleSize(title) {
  const width = (s, size) => [...s].reduce((sum, ch) => sum + (ch === ' ' ? 0.32 : /[A-Z0-9]/.test(ch) ? 0.76 : 0.62) * size, 0);
  const words = title.split(/\s+/).filter(Boolean);
  for (const size of [44, 41, 37, 33, 30, 27, 24, 21]) {
    if (words.some(w => width(w, size) > 256)) continue;
    let lines = 1;
    let used = 0;
    for (const w of words) {
      const next = used ? used + width(` ${w}`, size) : width(w, size);
      if (next > 256) { lines += 1; used = width(w, size); } else used = next;
    }
    if (lines * size * 1.16 <= 150) return size;
  }
  return 19;
}

export function bookmarkData({ title, design, number }) {
  return {
    n: String(number).padStart(2, '0'),
    short: design.short,
    concept: design.concept,
    concept_size: design.concept.length > 13 ? 21 : 24,
    title: escapeHtml(title),
    title_size: titleSize(title),
    front_art: drawArt(design),
    back_art: drawArt(design, { verso: true }),
  };
}

// The seeded template's sample (scripts/build-bookmark-template.mjs).
export const sample = {
  title: 'Moby-Dick',
  number: 1,
  design: { concept: 'PURSUIT', short: 'MOBY', family: 'horizons', count: 0.55, turn: 0.5, sway: 0.7, taper: 0.5, mark: 'none' },
};

// ---- generate, then print ----

const settings = config => ({
  title: String(config.title ?? '').trim().slice(0, 120),
  author: String(config.author ?? '').trim().slice(0, 80),
  direction: String(config.direction ?? '').trim().slice(0, 300),
});

// Generate: one LLM call for a design, drawn into the data the template's
// stored sample becomes (slips.prepare saves it). state.current is the
// design on show; state.count numbers the books (a new design for the same
// book keeps its number).
export async function prepare({ config, state, ctx }) {
  const { title, author, direction } = settings(config);
  if (!title) throw new Error('Type a title in the settings and save.');

  const key = [title, author, direction].join('|').toLowerCase();
  const before = state.current?.key === key ? state.current : null;
  const book = `"${title}"${author ? ` by ${author}` : ''}`;
  const asked = [
    PROMPT,
    `\nThe book: ${book}.`,
    direction ? `The reader asks: ${direction}` : '',
    before
      ? `Your last design for this book was ${before.design.concept} with the ${before.design.family} drawing. Make a different one: another word, another drawing or clearly different numbers.`
      : '',
  ].filter(Boolean).join('\n');
  const raw = await ctx.llm.generateObject({ schema: Design, prompt: asked, temperature: 0.7 });
  const design = normalize(raw);

  const count = Number.isInteger(state.count) ? state.count : 0;
  const number = before ? before.number : count + 1;
  ctx.log(`designed ${book}: ${design.concept}, ${design.family}`);
  return {
    state: { ...state, count: Math.max(count, number), current: { key, title, number, design } },
    data: bookmarkData({ title, design, number }),
  };
}

// Print: the template with its stored sample, which is the design on show.
export async function run({ state, ctx }) {
  if (!state.current) throw new Error('Generate a design first.');
  const tpl = await ctx.getTemplate(templates[0]);
  if (!tpl) throw new Error(`template "${templates[0]}" not found`);
  const data = typeof tpl.data === 'string' ? JSON.parse(tpl.data || '{}') : tpl.data || {};
  const job = await ctx.createJob({ template: tpl.template, data, name: `Bookmark: ${state.current.title}` });
  ctx.log(`>> ${templates[0]}: ${job.id}`);
  return { state };
}
