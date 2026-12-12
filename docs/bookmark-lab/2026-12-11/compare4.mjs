// node compare4.mjs -> trial-compare-parts.html: the parts process with Haiku and
// Flash-Lite on five books, every version and both heads, beside the Opus bar.
import fs from 'node:fs';
import path from 'node:path';

const A = path.dirname(new URL(import.meta.url).pathname);
const SRC = [
  [`${A}/trial-haiku4`, 'Claude Haiku, with the parts'],
  [`${A}/trial-3.1-flash-lite-parts`, 'Gemini 3.1 Flash-Lite, with the parts'],
  [`${A}/scratch/draw3/trial`, 'Claude Opus, the trial (the bar)'],
];
const BOOKS = [['g1', 'The Old Man and the Sea', 'Ernest Hemingway'], ['g2', 'Crime and Punishment', 'Fyodor Dostoevsky'], ['g3', 'Norwegian Wood', 'Haruki Murakami'], ['g4', 'The Great Gatsby', 'F. Scott Fitzgerald (new: no Opus version)'], ['g5', 'Frankenstein', 'Mary Shelley (new: no Opus version)']];
const VERSIONS = ['A', 'B', 'C', 'r1', 'r2', 'h1', 'h2'];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const img = (file, cls) => (fs.existsSync(file) ? `<img class="${cls}" src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}">` : '');
const record = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return {}; } };

function row(dir, id, who) {
  const rec = record(`${dir}/${id}.json`);
  const any = VERSIONS.some(v => fs.existsSync(`${dir}/${id}-${v}.png`));
  if (!any) return '';
  let out = `<h3>${esc(who)}${rec.word ? `: ${esc(rec.word)}` : ''}${rec.kept ? `, kept ${esc(rec.kept)}` : ''}${rec.head ? `, head ${esc(rec.head)}` : ''}</h3>`;
  if (rec.why) out += `<p class="dim">${esc(rec.why)}</p>`;
  if (rec.headWhat || rec.head) out += `<p class="dim">Head: ${esc(rec.headWhat || rec.head)}</p>`;
  if (rec.gradePiece) out += `<p class="dim">Its own grade: piece ${esc(rec.gradePiece)} Head ${esc(rec.gradeHead)}</p>`;
  out += '<div class="row">';
  for (const v of VERSIONS) {
    const face = `${dir}/${id}-${v}.png`;
    if (!fs.existsSync(face)) continue;
    const kept = rec.kept === v || rec.head === v;
    const tip = fs.existsSync(`${dir}/${id}-${v}-tip.png`) ? img(`${dir}/${id}-${v}-tip.png`, 'tip') : '<div class="tip blank"></div>';
    out += `<figure class="${kept ? 'kept' : ''}${v[0] === 'h' ? ' headv' : ''}">${tip}${img(face, 'face')}<figcaption>${v}${kept ? ' (kept)' : ''}${v[0] === 'h' ? ' with its head' : ''}</figcaption></figure>`;
  }
  return `${out}</div>`;
}
let body = '';
for (const [id, title, author] of BOOKS) body += `<section><h2>${esc(title)} <small>${esc(author)}</small></h2>${SRC.map(([d, w]) => row(d, id, w)).join('')}</section>`;
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Bookmark: the parts process</title><style>
body{font:15px/1.45 -apple-system,system-ui,sans-serif;background:#d2d2d2;color:#111;margin:16px}
h1{font-size:21px;margin:0 0 4px}h2{font-size:19px;margin:30px 0 4px;border-top:2px solid #999;padding-top:14px}h2 small{font-weight:400;color:#555}h3{font-size:15px;margin:14px 0 2px}
.dim{color:#444;margin:2px 0;max-width:1100px}.row{display:flex;gap:10px;overflow-x:auto;padding-bottom:6px;margin-top:6px}
figure{margin:0;padding:5px;background:#f4f4f2;border:2px solid transparent;flex:0 0 auto}figure.kept{border-color:#0a6b2a}figure.headv{background:#e9eef4}figcaption{font-size:12px;color:#333;margin-top:3px}
img{display:block;image-rendering:pixelated;background:#fff}.face{width:200px;height:781px}.tip{width:200px;height:50px;margin-bottom:6px}.tip.blank{background:#f4f4f2}
</style></head><body><h1>The parts process: Haiku and Flash-Lite, five books</h1>
<p class="dim">Each model writes its own sheet of the book, makes the piece with the parts and its own marks (three directions written before drawing, two revisions always), then makes two heads for the kept piece (running on where it suits, related where not). Fronts at real dots, scaled to fit; above each, its head enlarged. Kept piece and chosen head outlined in green; head versions on blue. Last row for the first three books: the Opus trial, the bar.</p>
${body}</body></html>`;
fs.writeFileSync(`${A}/trial-compare-parts.html`, html);
console.log(`${A}/trial-compare-parts.html`, Math.round(html.length / 1024), 'KB');
