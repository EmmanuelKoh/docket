// node page.mjs  ->  run.html: every idea of the Haiku rerun, what each art
// director cut or kept, and every drawing, first and refined, with its head.
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const notes = JSON.parse(fs.readFileSync(`${here}/designer-notes.json`, 'utf8'));
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const img = (file, cls) => (fs.existsSync(file) ? `<img class="${cls}" src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}">` : '<div class="none">Did not run: its program failed, and the refined one mends it.</div>');
const BOOKS = [['cp', 'Crime and Punishment', 'Fyodor Dostoevsky'], ['oms', 'The Old Man and the Sea', 'Ernest Hemingway']];

let body = '';
for (const [key, title, author] of BOOKS) {
  const ideas = JSON.parse(fs.readFileSync(`${here}/${key}/ideas.json`, 'utf8')).ideas;
  const opus = JSON.parse(fs.readFileSync(`${here}/${key}/cut.json`, 'utf8'));
  const haiku = JSON.parse(fs.readFileSync(`${here}/${key}/cut-haiku.json`, 'utf8'));
  const verdict = (cut, id) => {
    const rank = cut.keep.findIndex(k => k.id === id);
    const note = cut.notes.find(n => n.id === id)?.note ?? '';
    return `<span class="${rank >= 0 ? 'kept' : 'cut'}">${rank >= 0 ? `Kept, ${rank + 1}` : 'Cut'}</span> ${esc(note.replace(/^(Kept|Cut)[^:]*:\s*/, ''))}`;
  };
  body += `<section><h2>${esc(title)} <small>${esc(author)}</small></h2>`;
  body += '<h3>The eight ideas, and what each art director said before anything was drawn</h3><table><tr><th>Idea</th><th>What a reader would see</th><th>Opus</th><th>Haiku</th></tr>';
  for (const i of ideas) {
    body += `<tr><td class="w">${esc(i.word)}</td><td>${esc(i.seen)}<br><span class="dim">Head: ${esc(i.head)}</span></td><td>${verdict(opus, i.id)}</td><td>${verdict(haiku, i.id)}</td></tr>`;
  }
  body += '</table><h3>Drawn: every idea either kept. First drawing, then the refined one, each with its head enlarged</h3><div class="cards">';
  const card = (i, label) => {
    const dir = `${here}/${key}/${i.word.toLowerCase()}`;
    const n = notes[`${key}/${i.word.toLowerCase()}`] ?? {};
    return `<div class="card"><h4>${esc(i.word)} <small>${label}</small></h4>
      <div class="pair"><figure>${img(`${dir}/v1-face.png`, 'face')}<figcaption>First</figcaption></figure><figure>${img(`${dir}/v2-face.png`, 'face')}<figcaption>Refined</figcaption></figure></div>
      <div class="tips"><figure>${img(`${dir}/v1-tip.png`, 'tip')}<figcaption>First: the head, as on a closed book, 3 times</figcaption></figure><figure>${img(`${dir}/v2-tip.png`, 'tip')}<figcaption>Refined: the head, 3 times</figcaption></figure></div>
      ${n.changed ? `<p><b>Refined:</b> ${esc(n.changed)}</p>` : ''}${n.weak ? `<p><b>Still weak, by the designer's own look:</b> ${esc(n.weak)}</p>` : ''}</div>`;
  };
  const keptBy = i => [opus.keep.some(k => k.id === i.id) && 'Opus', haiku.keep.some(k => k.id === i.id) && 'Haiku'].filter(Boolean);
  for (const i of ideas) if (keptBy(i).length) body += card(i, `kept by ${keptBy(i).join(' and ')}`);
  body += '</div><h3>Cut by both art directors, drawn afterwards to check the cut</h3><div class="cards">';
  for (const i of ideas) if (!keptBy(i).length) body += card(i, 'cut by both');
  body += '</div></section>';
}

const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Bookmark: Haiku rerun, 2026-12-11</title><style>
body{font:15px/1.45 -apple-system,system-ui,sans-serif;background:#d2d2d2;color:#111;margin:24px;max-width:1500px}
h1{font-size:22px;margin:0 0 4px}h2{font-size:20px;margin:36px 0 8px}h2 small,h4 small{font-weight:400;color:#555}h3{font-size:15px;margin:20px 0 8px}
p.lede{max-width:900px;margin:4px 0}table{border-collapse:collapse;background:#f4f4f2;width:100%}th,td{border:1px solid #bbb;padding:6px 8px;text-align:left;vertical-align:top}
td.w{font-weight:600;white-space:nowrap}.dim{color:#555}.kept{font-weight:700;color:#0a6b2a}.cut{font-weight:700;color:#8a1c1c}
.cards{display:flex;flex-wrap:wrap;gap:20px}.card{background:#f4f4f2;padding:12px;border:1px solid #bbb;width:700px}.card h4{margin:0 0 8px;font-size:16px}
.pair,.tips{display:flex;gap:12px;flex-wrap:wrap}figure{margin:0}figcaption{font-size:13px;color:#555}
img{image-rendering:pixelated;display:block;background:#fff}.face{width:320px;height:1120px}.tip{width:660px;height:132px}.none{width:320px;padding:20px;background:#fff}
</style></head><body><h1>Bookmark: the Haiku rerun</h1>
<p class="lede">Claude stand-ins, not Gemini. Designer: Claude Haiku with the new brief and drawing tools. Art directors: Claude Opus and Claude Haiku, each judging the same eight ideas in words. Pictures are the printed front at real dots (one pixel a dot) and the head enlarged three times.</p>
${body}</body></html>`;
fs.writeFileSync(`${here}/run.html`, html);
console.log(`${here}/run.html`, Math.round(html.length / 1024), 'KB');
