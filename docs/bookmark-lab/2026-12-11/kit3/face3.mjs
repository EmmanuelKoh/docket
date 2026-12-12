// kit2/face2.mjs: scratch/draw3/face.mjs with the tools of kit2/lib2.js in the program's scope,
// a reason when nothing is drawn, and measures for an icon head and an even piece.
// node face2.mjs "<title>" "<author>" <program.js> [more.js ...]
// Runs each program for the front of the bookmark and writes, beside it:
//   <program>.png      the whole front at real dots, with the title and author set over it
//   <program>-tip.png  the top 8 mm alone, three times enlarged: what shows on a closed book
// and prints what was measured.
import fs from 'node:fs';
import vm from 'node:vm';
import pngjs from '<repo>/node_modules/pngjs/lib/png.js';
import { renderToEscpos } from '<repo>/render/render-core.js';
import { KIT, KIT_NAMES } from '<repo>/plugins/bookmark-kit.js';
import { bookmarkData } from '<repo>/plugins/bookmark.js';
const { PNG } = pngjs;
const LIB = fs.readFileSync(new URL('../kit2/lib2.js', import.meta.url), 'utf8') + '\n' + fs.readFileSync(new URL('./parts.js', import.meta.url), 'utf8');
export const W = 248, H = 944, HEAD = 56;
const [ref] = JSON.parse(fs.readFileSync('<repo>/reference/bookmark-templates.json', 'utf8'));

function titleLines(title, size) {
  const width = (s) => [...s].reduce((sum, ch) => sum + (ch === ' ' ? 0.32 : /[A-Z0-9]/.test(ch) ? 0.76 : 0.62) * size, 0);
  let lines = 1, used = 0;
  for (const w of title.split(/\s+/).filter(Boolean)) { const next = used ? used + width(` ${w}`) : width(w); if (next > 248) { lines += 1; used = width(w); } else used = next; }
  return lines;
}
// The rows the title and the author cover on the front of this book.
export function plateOf(title, author) {
  const blank = new Uint8Array(248 * 640);
  const data = bookmarkData({ title, author, word: 'WORD', number: 1, front: blank, back: blank });
  const end = 64 + titleLines(title, data.title_size) * data.title_size * 1.16 + (author ? 9 + Math.min(2, Math.ceil(author.length / 25)) * 16 * 1.2 : 0);
  return { plate: { top: HEAD, bottom: Math.round(end + 12) }, data };
}
export function run(code, plate) {
  const ctx = vm.createContext({});
  vm.runInContext(KIT, ctx);
  const started = Date.now();
  const api = vm.runInContext(`(function () { var kit = makeKit(${W}, ${H}, 20261211, false); (function (${KIT_NAMES.join(',')}, plate, head) { "use strict";\n${code}\n}).apply(null, [${KIT_NAMES.map(n => `kit.api.${n}`).join(',')}, ${JSON.stringify(plate)}, ${HEAD}]); return kit.api; })()`, ctx, { timeout: 6000 });
  const dots = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dots[y * W + x] = api.get(x, y) ? 1 : 0;
  for (let y = plate.top; y < plate.bottom; y++) for (let x = 0; x < W; x++) dots[y * W + x] = 0; // under the text nothing prints
  return { dots, ms: Date.now() - started };
}
const png = (dots, flip) => { const p = new PNG({ width: W, height: H }); for (let i = 0; i < W * H; i++) { const v = dots[flip ? W * H - 1 - i : i] ? 0 : 255; p.data[i * 4] = p.data[i * 4 + 1] = p.data[i * 4 + 2] = v; p.data[i * 4 + 3] = 255; } return `data:image/png;base64,${PNG.sync.write(p).toString('base64')}`; };
const RULE = '<div style="display:flex;position:absolute;left:4px;top:52px;width:248px;height:2px;background:#000"></div>';
const TURNED = '<div style="display:flex;position:absolute;left:0;top:0;width:256px;height:1120px;transform:rotate(180deg)">';
const tpl = ref.template.replace(/<img src="\{\{ front_art \}\}"[^>]*\/>/, '').replace(TURNED, `<img src="{{ front_tall }}" width="248" height="${H}" style="position:absolute;left:4px;top:${1120 - H}px;width:248px;height:${H}px" />${TURNED}`).replace(RULE, '');

function share(dots, y0, y1) { let k = 0; for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) k += dots[y * W + x]; return k / ((y1 - y0) * W); }
export async function face(title, author, file) {
  const { plate, data } = plateOf(title, author);
  const source = fs.readFileSync(file, 'utf8');
  const { dots, ms } = run(`${LIB}\n${source}`, plate);
  const img = PNG.sync.read((await renderToEscpos(tpl, { ...data, front_tall: png(dots, true) })).preview);
  const crop = (h, z) => { const f = new PNG({ width: 256 * z, height: h * z }); for (let y = 0; y < h * z; y++) for (let x = 0; x < 256 * z; x++) { const v = img.data[((1119 - Math.floor(y / z)) * img.width + 255 - Math.floor(x / z)) * 4]; const o = (y * 256 * z + x) * 4; f.data[o] = f.data[o + 1] = f.data[o + 2] = v; f.data[o + 3] = 255; } return PNG.sync.write(f); };
  fs.writeFileSync(file.replace(/\.js$/, '.png'), crop(1000, 1));
  fs.writeFileSync(file.replace(/\.js$/, '-tip.png'), crop(64, 3));
  const pct = (n) => Math.round(n * 100);
  const all = share(dots, 0, H), top = share(dots, 0, HEAD);
  const notes = [];
  if (all < 0.02) notes.push('Almost nothing is drawn.');
    const ART = !!process.env.ART; // the artwork step: say nothing of the head
  if (!ART && top < 0.02) notes.push('The head is empty: nothing shows on a closed book.');
  if (all < 0.02) {
    const defined = [...source.matchAll(/function\s+([A-Za-z_$][\w$]*)\s*\(/g)].map(m => m[1]);
    const uncalled = defined.filter(n => (source.match(new RegExp(`\\b${n}\\s*\\(`, 'g')) || []).length < 2);
    const unused = ['arc', 'smooth', 'wander', 'follow', 'recede'].filter(n => new RegExp(`\\b${n}\\s*\\(`).test(source)) ;
    if (unused.length && !/\b(path|fill|stroke)\s*\(/.test(source)) notes.push(`${unused.map(n => `${n}()`).join(', ')} only ${unused.length > 1 ? 'return' : 'returns'} points; nothing draws them. Hand the points to path(), fill() or stroke().`);
    if (uncalled.length) notes.push(`The program defines ${uncalled.map(n => `${n}()`).join(', ')} and never calls ${uncalled.length > 1 ? 'them' : 'it'}, so nothing is drawn. A program is a list of statements that draw.`);
  }
  if (!ART && top >= 0.02) { // the head's ink, left to right
    let x0 = W, x1 = -1;
    for (let y = 0; y < HEAD; y++) for (let x = 0; x < W; x++) if (dots[y * W + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
    if (x1 - x0 < W * 0.5 && x0 > 8 && x1 < W - 8) notes.push('The head is a small shape alone on bare paper, away from both edges: an icon.');
  }
  { // the piece, in cells: the same density everywhere is the polite pattern
    const cells = [], ch = Math.floor((H - plate.bottom) / 8);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 4; c++) { let k = 0; for (let y = plate.bottom + r * ch; y < plate.bottom + (r + 1) * ch; y++) for (let x = c * 62; x < (c + 1) * 62; x++) k += dots[y * W + x]; cells.push(k / (ch * 62)); }
    const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
    if (mean > 0.05 && Math.max(...cells) - Math.min(...cells) < 0.15) notes.push('The piece has the same density everywhere: an even texture, with nowhere for the eye to go.');
  }
  return `${file}: ran in ${ms} ms. The text covers rows ${plate.top} to ${plate.bottom}. Ink on ${pct(all)}% of the face${process.env.ART ? '' : ` and ${pct(top)}% of the head`}. ${notes.join(' ') || 'Nothing stops it printing.'}`;
}
if (process.argv[1] === new URL(import.meta.url).pathname) {
  const [title, author, ...files] = process.argv.slice(2);
  for (const file of files) {
    try { console.log(await face(title, author, file)); } catch (err) { console.log(`${file}: the program failed: ${err.message}`); }
  }
}
