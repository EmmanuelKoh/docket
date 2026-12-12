// node page.mjs -> compare.html: the trial's setup with Haiku (this folder)
// above the same setup with Opus (../scratch/draw3/trial), book by book:
// every version, its head enlarged, and which one was kept.
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname) + '/trial-haiku';
const opusDir = path.join(here, '../scratch/draw3/trial');
const liteDir = path.join(here, '../trial-3.1-flash-lite-v2');
const haiku2Dir = path.join(here, '../trial-haiku2');
const BOOKS = [['g1', 'The Old Man and the Sea', 'Ernest Hemingway'], ['g2', 'Crime and Punishment', 'Fyodor Dostoevsky'], ['g3', 'Norwegian Wood', 'Haruki Murakami']];
const VERSIONS = ['A', 'B', 'C', 'r1', 'r2'];
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const img = (file, cls) => (fs.existsSync(file) ? `<img class="${cls}" src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}">` : '');
const record = file => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});

function row(dir, id, who) {
  const rec = record(`${dir}/${id}.json`);
  let out = `<h3>${who}${rec.word ? `: ${esc(rec.word)}` : ''}${rec.kept ? `, kept ${esc(rec.kept)}` : ''}</h3>`;
  if (rec.why) out += `<p class="dim">${esc(rec.why)}</p>`;
  if (rec.head) out += `<p class="dim">Head: ${esc(rec.head)}</p>`;
  if (rec.gradePiece) out += `<p class="dim">Its own grade: piece ${esc(rec.gradePiece)} Head ${esc(rec.gradeHead)}</p>`;
  out += '<div class="row">';
  for (const v of VERSIONS) {
    const face = `${dir}/${id}-${v}.png`;
    if (!fs.existsSync(face)) continue;
    const kept = rec.kept === v;
    out += `<figure class="${kept ? 'kept' : ''}">${img(`${dir}/${id}-${v}-tip.png`, 'tip')}${img(face, 'face')}<figcaption>${v}${kept ? ' (kept)' : ''}</figcaption></figure>`;
  }
  return `${out}</div>`;
}

let body = '';
for (const [id, title, author] of BOOKS) {
  body += `<section><h2>${esc(title)} <small>${esc(author)}</small></h2>${row(liteDir, id, 'Gemini 3.1 Flash-Lite, new process')}${row(haiku2Dir, id, 'Claude Haiku, new process')}${row(here, id, 'Claude Haiku, the trial process (earlier)')}${row(opusDir, id, 'Claude Opus, the trial process (the bar)')}</section>`;
}
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bookmark: the trial setup, Flash-Lite, Haiku and Opus</title><style>
body{font:15px/1.45 -apple-system,system-ui,sans-serif;background:#d2d2d2;color:#111;margin:24px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:20px;margin:36px 0 4px;border-top:2px solid #999;padding-top:16px}h2 small{font-weight:400;color:#555}h3{font-size:16px;margin:16px 0 2px}
.dim{color:#444;margin:2px 0;max-width:1100px}.row{display:flex;gap:14px;flex-wrap:wrap;margin-top:8px}
figure{margin:0;padding:6px;background:#f4f4f2;border:2px solid transparent}figure.kept{border-color:#0a6b2a}figcaption{font-size:13px;color:#333;margin-top:4px}
img{display:block;image-rendering:pixelated;background:#fff}.face{width:256px;height:1000px}.tip{width:256px;height:64px;margin-bottom:8px}
</style></head><body><h1>The new process with cheap models, beside the earlier runs and the bar</h1>
<p class="dim">New process: the model first writes its own sheet of the book, then works with a brief that teaches what marks do, the measured paper rules and a head that continues the piece where that suits it or is clearly related to it, and with new tools (depth, line families, light, a closer view for the head) and a drawing tool that says why a program drew nothing or made an icon head. Steps as the head trial: three directions written before drawing, all three seen side by side, the model as its own art director, up to two revisions each compared side by side. Each front is at real dots with its head (the top 8 mm) above it. The kept version is outlined in green.</p>
${body}</body></html>`;
fs.writeFileSync(`${here}/../trial-compare-v2.html`, html);
console.log(`${here}/../trial-compare-v2.html`, Math.round(html.length / 1024), 'KB');
