// plugins/bookmark-draw.js — runs a Bookmark drawing program and reports
// what it drew (plugins/bookmark.js asks the LLM for the program;
// plugins/bookmark-kit.js is the kit the program draws with).
//
// The program is JavaScript the model wrote, so it runs where it can touch
// nothing: inside QuickJS, a JavaScript engine compiled to WebAssembly. That
// engine has no file system, no network, no process and no clock. The only
// things in it are the language itself and the kit. Each run gets
// - a new engine, thrown away whole afterwards, so one program can leave
//   nothing behind for the next;
// - a memory that cannot grow past MEMORY_MB, enforced by WebAssembly;
// - a deadline: the engine stops the program when it passes.
// What comes out is a string of dots, nothing else. The engine loads only
// when a program is drawn, so no other route pays for it.
//
// A drawing is a field of dots, black or white: the dots that print are the
// dots drawn. The artwork's field is ART_W by ART_H. The head's, the strip
// at the top of a face, is as wide and HEAD_H tall. A field is kept as one
// byte a dot, row after row, so its length tells its height.

import zlib from 'node:zlib';
import { KIT, KIT_NAMES } from './bookmark-kit.js';

export const ART_W = 248; // the artwork's field on a face, in dots (31 mm)
export const ART_H = 640; // (80 mm)
export const HEAD_H = 56; // the head's field is as wide and this tall (7 mm)
export const MAX_PROGRAM = 12_000; // characters
const MAX_UP = 480; // the most rows a sheet may have above its field
const DRAW_MS = 8000;
const MEMORY_MB = 64;
const PAGE = 65_536; // bytes in a WebAssembly memory page
const SEED = 20261211; // rand() and noise() are the same at every run

let engine; // the engine's modules, loaded at the first draw

// Run a program for one face, on a field `h` rows tall. Returns the field
// as one byte a dot, 1 for black. With `up`, the sheet has that many rows
// above the field (negative y for the program), and what returns is the
// whole sheet, from its top row: the field starts `up` rows down. Throws
// an Error whose message says, for the program's author, what went wrong.
export async function draw(program, { back = false, ms = DRAW_MS, h = ART_H, up = 0 } = {}) {
  const source = String(program ?? '');
  const rise = Math.min(Math.max(0, Math.round(Number(up) || 0)), MAX_UP);
  if (!source.trim()) throw new Error('The program is empty.');
  if (source.length > MAX_PROGRAM) throw new Error(`The program is longer than ${MAX_PROGRAM} characters.`);

  engine ??= Promise.all([import('quickjs-emscripten-core'), import('@jitl/quickjs-wasmfile-release-sync')]);
  const [core, variant] = await engine;
  const memory = new WebAssembly.Memory({ initial: (16 * 1024 * 1024) / PAGE, maximum: (MEMORY_MB * 1024 * 1024) / PAGE });
  const quickjs = await core.newQuickJSWASMModuleFromVariant(core.newVariant(variant.default, { wasmMemory: memory }));
  const runtime = quickjs.newRuntime();
  runtime.setMemoryLimit((MEMORY_MB - 8) * 1024 * 1024);
  runtime.setMaxStackSize(256 * 1024);
  runtime.setInterruptHandler(core.shouldInterruptAfterDeadline(Date.now() + ms));
  const vm = runtime.newContext();
  // Nothing is disposed: a program that ran out of memory can leave the
  // engine unfit to free, and the whole engine goes with this call.

  const fail = (result) => {
    let name = 'Error';
    let message = 'it failed';
    let line = '';
    try {
      const err = vm.dump(result.error);
      if (err && typeof err === 'object') {
        name = String(err.name || name);
        message = String(err.message || message);
        const at = /program\.js:(\d+)/.exec(String(err.stack || ''));
        if (at) line = ` (line ${Number(at[1]) - 1})`; // the program starts on the wrapper's second line
      } else message = String(err);
    } catch {}
    if (/interrupted/.test(message)) return new Error(`The program ran longer than ${ms / 1000} seconds. Do less work.`);
    if (/out of memory/.test(message)) return new Error('The program used too much memory.');
    if (/stack overflow/.test(message)) return new Error('The program called itself too deeply.');
    return new Error(`The program failed: ${name}: ${message}${line}.`.slice(0, 300));
  };

  const kit = vm.evalCode(KIT, 'kit.js');
  if (kit.error) throw fail(kit);
  const names = KIT_NAMES.join(', ');
  const result = vm.evalCode(
    `(function () { var kit = makeKit(${ART_W}, ${h}, ${SEED}, ${back ? 'true' : 'false'}, ${rise}); (function (${names}) { "use strict";
${source}
}).apply(null, [${KIT_NAMES.map(n => `kit.api.${n}`).join(', ')}]); return kit.pack(); })()`,
    'program.js',
  );
  if (result.error) throw fail(result);
  const packed = vm.getString(result.value);
  const dots = new Uint8Array(ART_W * (h + rise));
  for (let i = 0; i < packed.length && i * 4 < dots.length; i++) {
    const v = Number.parseInt(packed[i], 16);
    dots[i * 4] = (v >> 3) & 1;
    dots[i * 4 + 1] = (v >> 2) & 1;
    dots[i * 4 + 2] = (v >> 1) & 1;
    dots[i * 4 + 3] = v & 1;
  }
  return dots;
}

// ---- a field, kept and shown ----

// A field as text for the slip's state: its bits, deflated, in base64.
export function pack(dots) {
  const bytes = Buffer.alloc(Math.ceil(dots.length / 8));
  for (let i = 0; i < dots.length; i++) if (dots[i]) bytes[i >> 3] |= 0x80 >> (i & 7);
  return zlib.deflateSync(bytes, { level: 9 }).toString('base64');
}

export function unpack(text, h = ART_H) {
  const dots = new Uint8Array(ART_W * h);
  try {
    const bytes = zlib.inflateSync(Buffer.from(String(text), 'base64'), { maxOutputLength: dots.length });
    for (let i = 0; i < dots.length && i >> 3 < bytes.length; i++) dots[i] = (bytes[i >> 3] >> (7 - (i & 7))) & 1;
  } catch {} // not a field: a blank one
  return dots;
}

// The field turned top to foot (the front is printed that way, and a
// program that draws one face gives the back as the front turned).
export const turned = dots => Uint8Array.from(dots).reverse();

// The field mirrored left to right. The same edge of the paper is on the
// left of one face and on the right of the other, so a head that is drawn
// for one face is mirrored on the other.
export function mirrored(dots) {
  const out = new Uint8Array(dots.length);
  for (let i = 0; i < dots.length; i++) out[i] = dots[i - (i % ART_W) + (ART_W - 1 - (i % ART_W))];
  return out;
}

// The field as a 1-bit PNG data: URL, each dot `scale` pixels wide.
export function toPng(dots, scale = 1) {
  const w = ART_W * scale;
  const h = (dots.length / ART_W) * scale;
  const stride = Math.ceil(w / 8) + 1; // a filter byte, then the packed row
  const rows = Buffer.alloc(stride * h, 0);
  for (let y = 0; y < h; y++) {
    const from = Math.floor(y / scale) * ART_W;
    for (let x = 0; x < w; x++) {
      if (!dots[from + Math.floor(x / scale)]) rows[y * stride + 1 + (x >> 3)] |= 0x80 >> (x & 7); // 1 is white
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

// ---- what a field looks like in print, in numbers ----

// Measure a field and say, in sentences its author can act on, what is
// wrong with it as a print. `blocked` means it must not print: it is blank,
// or its texture is so fine that the job would leave the renderer's plain
// raster path (render-core.js prints a strip with more than 0.2 tone
// changes a dot in chunks, turned round, which the fold was not laid out
// for). An empty list of problems means fit to print, not good.
export function measure(dots) {
  const rows = dots.length / ART_W;
  let ink = 0;
  let lone = 0;
  let flips = 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < ART_W; x++) {
      const v = dots[y * ART_W + x];
      if (x && v !== dots[y * ART_W + x - 1]) flips++;
      if (!v) continue;
      ink++;
      let near = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dy) && x + dx >= 0 && x + dx < ART_W && y + dy >= 0 && y + dy < rows && dots[(y + dy) * ART_W + x + dx]) near++;
        }
      }
      if (near < 2) lone++;
    }
  }
  const total = ART_W * rows;
  const pct = n => Math.round(n * 100);
  const facts = { ink: ink / total, lone: ink ? lone / ink : 0, flips: flips / total };
  const problems = [];
  let blocked = false;
  if (facts.ink < 0.01) return { facts, problems: ['Almost nothing is drawn.'], blocked: true };
  if (facts.flips > 0.6) {
    problems.push('The texture is too fine to print: nearly every dot differs from the next. Use a coarser grain or wider spacing.');
    blocked = true;
  } else if (facts.flips > 0.34) {
    problems.push('Very fine texture covers most of the field. In print it fuses to dark grey.');
  }
  if (facts.ink > 0.6) problems.push(`${pct(facts.ink)}% of the field is black. More than 60% scorches and curls the paper. Open it up.`);
  if (facts.lone > 0.25) problems.push(`${pct(facts.lone)}% of the ink is lone dots, which print faint or not at all.`);
  return { facts, problems, blocked };
}
