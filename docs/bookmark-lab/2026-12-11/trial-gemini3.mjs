// node trial-gemini3.mjs [model] [thinking] [book ids]
// The parts process with a Gemini model, one conversation per book: a book
// sheet; three directions for the piece written before drawing, drawn and seen
// side by side; two revisions, always; then two heads for the kept piece,
// judged on their relation first. Tools and briefs in kit3/.
// Free-tier key from ~/.config/docket/gemini-free-key only; never the shell's key.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const A = '<repo>/data/bookmark-lab/2026-12-11';
const ROOT = '<repo>';
const [model = 'gemini-3.1-flash-lite', thinking = 'low', which = 'g1,g2,g3,g4,g5'] = process.argv.slice(2);
const key = fs.readFileSync(path.join(os.homedir(), '.config/docket/gemini-free-key'), 'utf8').trim();
if (!key || key === process.env.GEMINI_API_KEY) { console.error('no free key, or the free key file holds the shell key: stopping'); process.exit(1); }
const out = `${A}/trial-${model.replace(/^gemini-/, '').replace(/[^a-z0-9.]+/g, '-')}-parts`;
fs.mkdirSync(out, { recursive: true });
const ART = fs.readFileSync(`${A}/kit3/brief-art.txt`, 'utf8');
const HEAD = fs.readFileSync(`${A}/kit3/brief-head.txt`, 'utf8');
const BOOKS = { g1: ['The Old Man and the Sea', 'Ernest Hemingway'], g2: ['Crime and Punishment', 'Fyodor Dostoevsky'], g3: ['Norwegian Wood', 'Haruki Murakami'], g4: ['The Great Gatsby', 'F. Scott Fitzgerald'], g5: ['Frankenstein', 'Mary Shelley'] };
const used = { input: 0, output: 0, thinking: 0, calls: 0 };

async function ask(contents) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents, generationConfig: { responseMimeType: 'application/json', ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) } }),
      signal: AbortSignal.timeout(240_000),
    });
    if ((res.status === 429 || res.status === 503) && attempt < 4) { console.log(`  ${res.status}, waiting 65 s`); await new Promise(r => setTimeout(r, 65_000)); continue; }
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const u = data.usageMetadata || {};
    used.calls++; used.input += u.promptTokenCount || 0; used.output += u.candidatesTokenCount || 0; used.thinking += u.thoughtsTokenCount || 0;
    const content = data.candidates?.[0]?.content;
    const reason = data.candidates?.[0]?.finishReason;
    if (reason && reason !== 'STOP') throw new Error(`Gemini stopped: ${reason}`);
    const text = (content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
    return { content: { role: 'model', parts: content.parts }, json: JSON.parse(text.replace(/^```(json)?\s*|\s*```$/g, '')) };
  }
}
const png = file => (fs.existsSync(file) ? { inlineData: { mimeType: 'image/png', data: fs.readFileSync(file).toString('base64') } } : { text: '(not drawn: the program did not run)' });
const draw = (title, author, files, art) => execFileSync('node', [`${A}/kit3/face3.mjs`, title, author, ...files], { cwd: ROOT, env: { ...process.env, DATABASE_URL: '', ...(art ? { ART: '1' } : {}) }, encoding: 'utf8' }).trim();
const sheet = (file, pngs) => { const have = pngs.filter(p => fs.existsSync(p)); if (have.length) execFileSync('node', [`${A}/kit3/sheet.mjs`, file, ...have], { cwd: ROOT, encoding: 'utf8' }); };
const JA = 'As the art director: set your own notes aside and judge as a demanding, independent art director who has only the book\'s title and the pictures. A tame, polite or generic piece fails, and so does a piece that needs its explanation or a part used as it comes, without being made for this book.';
const JH = 'As the art director: first ask of each head whether it is related to the piece, so that a reader who sees both sees one object, by running on where that suits the piece or by a clear relation. A head that could sit on any piece fails, however good it is alone. Then whether it is a picture in its own right on a closed book.';

async function book(id) {
  const [title, author] = BOOKS[id];
  const f = v => `${out}/${id}-${v}.js`;
  const log = [], contents = [];
  const say = (text, images = []) => { contents.push({ role: 'user', parts: [{ text }, ...images] }); log.push({ role: 'user', text }); };
  const turn = async () => { const r = await ask(contents); contents.push(r.content); log.push({ role: 'model', json: r.json }); return r.json; };
  const render = async (vs, art) => {
    let report = draw(title, author, vs.map(f), art);
    const bad = report.split('\n').filter(l => /the program failed/.test(l));
    if (bad.length) {
      say(`These did not run:\n${bad.join('\n')}\n\nMend the fault only. Reply as JSON: {"fixes":[{"id":"...","program":"the whole program"}]}`);
      const j = await turn();
      for (const fix of j.fixes || []) if (vs.includes(fix.id)) fs.writeFileSync(f(fix.id), fix.program);
      report = draw(title, author, vs.map(f), art);
    }
    return report;
  };
  say(`${ART}\n\nThe book: "${title}" by ${author}.\n\nAs a reader, before any idea: write your sheet of the book: 15 to 20 things this book is made of, each in a line or two with what it carries for a reader. Say only what you are sure of; mark anything you are not sure of. Give numbers only if you are sure of them. Mark [ENDING] anything that gives away how the book ends. No pictures yet.\n\nReply as JSON: {"sheet":["...", "..."]}`);
  const s0 = await turn();
  fs.writeFileSync(`${out}/${id}-book.md`, `${(s0.sheet || []).map(x => `- ${x}`).join('\n')}\n`);
  say('Working from your book sheet, as the designer: write three directions for the piece that differ in kind, each as a program. They are your honest first attempts; you will see them drawn afterwards.\n\nReply as JSON: {"directions":[{"id":"A","idea":"what is drawn, one sentence","twice":"what makes someone look twice, one sentence","program":"the whole program"},{"id":"B",...},{"id":"C",...}]}');
  const d = await turn();
  for (const dir of d.directions || []) fs.writeFileSync(f(dir.id), dir.program);
  let report = await render(['A', 'B', 'C'], true);
  sheet(`${out}/${id}-sheet1.png`, ['A', 'B', 'C'].map(v => `${out}/${id}-${v}.png`));
  say(`Your three directions, drawn: the whole fronts side by side, lettered A, B and C. What the drawing tool measured:\n${report}\n\n${JA} Which is the strongest as an object for this book? Or is none good enough? Name plainly what is weak in it.\n\nThen as the designer: revise the chosen one to answer the art director, or write a new direction if all three were refused. It may change as deeply as it needs, even its point of view.\n\nReply as JSON: {"pick":"A, B, C or none","weak":"what is weak","program":"the whole revised program"}`, [png(`${out}/${id}-sheet1.png`)]);
  const j1 = await turn();
  fs.writeFileSync(f('r1'), j1.program);
  report = await render(['r1'], true);
  const pick = ['A', 'B', 'C'].includes(j1.pick) ? j1.pick : null;
  const pair1 = [...(pick ? [pick] : []), 'r1'];
  sheet(`${out}/${id}-sheet2.png`, pair1.map(v => `${out}/${id}-${v}.png`));
  say(`Drawn: ${pick ? `${pick} on the left, r1 on the right` : 'r1'}. What the drawing tool measured:\n${report}\n\n${JA} ${pick ? 'Which of the two is better?' : ''} What is still weak?\n\nThen as the designer, revise again, always: the better one, to answer what is still weak.\n\nReply as JSON: {"better":"${pick ? `${pick} or r1` : 'r1'}","weak":"what is still weak","program":"the whole revised program"}`, [png(`${out}/${id}-sheet2.png`)]);
  const j2 = await turn();
  const better = pair1.includes(j2.better) && fs.existsSync(`${out}/${id}-${j2.better}.png`) ? j2.better : (fs.existsSync(`${out}/${id}-r1.png`) ? 'r1' : (pick || 'A'));
  fs.writeFileSync(f('r2'), j2.program);
  report = await render(['r2'], true);
  sheet(`${out}/${id}-sheet3.png`, [better, 'r2'].map(v => `${out}/${id}-${v}.png`));
  say(`Drawn: ${better} on the left, r2 on the right. What the drawing tool measured:\n${report}\n\n${JA} Choose the one to keep.\n\nReply as JSON: {"kept":"${better} or r2","word":"ONE ENGLISH NOUN IN CAPITALS naming what the piece is about","why":"one sentence","gradePiece":"would a reader keep it: yes or no, and why"}`, [png(`${out}/${id}-sheet3.png`)]);
  const j3 = await turn();
  const kept = [better, 'r2'].includes(j3.kept) && fs.existsSync(`${out}/${id}-${j3.kept}.png`) ? j3.kept : better;
  const keptProgram = fs.readFileSync(f(kept), 'utf8');
  say(`${HEAD}\n\nThe kept piece is ${kept}. Its program:\n\n${keptProgram}\n\nMake two heads for it, two different answers: two versions of this program, each changed so it draws its head. The piece below the title must stay as it is.\n\nReply as JSON: {"heads":[{"id":"h1","what":"what the head shows and how it relates, one sentence","program":"the whole program"},{"id":"h2",...}]}`);
  const hs = await turn();
  for (const h of hs.heads || []) fs.writeFileSync(f(h.id), h.program);
  report = await render(['h1', 'h2'], false);
  sheet(`${out}/${id}-sheet4.png`, ['h1', 'h2'].map(v => `${out}/${id}-${v}.png`));
  say(`Your two heads, drawn: the whole fronts, h1 on the left and h2 on the right; then each head alone, enlarged three times. What the drawing tool measured:\n${report}\n\n${JH} Choose one, and say what is weak.\n\nReply as JSON: {"head":"h1 or h2","headWhat":"one sentence: what the head is and how it relates to the piece","gradeHead":"would a reader keep the head: yes or no, and why"}`,
    [png(`${out}/${id}-sheet4.png`), png(`${out}/${id}-h1-tip.png`), png(`${out}/${id}-h2-tip.png`)]);
  const j4 = await turn();
  const head = ['h1', 'h2'].includes(j4.head) && fs.existsSync(`${out}/${id}-${j4.head}.png`) ? j4.head : (fs.existsSync(`${out}/${id}-h1.png`) ? 'h1' : 'h2');
  if (fs.existsSync(f(head))) { fs.copyFileSync(f(head), f('final')); draw(title, author, [f('final')], false); }
  fs.writeFileSync(`${out}/${id}.json`, `${JSON.stringify({ word: j3.word, kept, head, headWhat: j4.headWhat, why: j3.why, gradePiece: j3.gradePiece, gradeHead: j4.gradeHead, pick: j1.pick, weak1: j1.weak, better, weak2: j2.weak }, null, 1)}\n`);
  fs.writeFileSync(`${out}/${id}-log.json`, `${JSON.stringify(log, null, 1)}\n`);
  console.log(`${id} ${title}: kept ${kept} (${j3.word}), head ${head}. Piece: ${j3.gradePiece} Head: ${j4.gradeHead}`);
}

const ids = which.split(',');
const results = await Promise.allSettled(ids.map(book));
results.forEach((r, n) => { if (r.status === 'rejected') console.log(`${ids[n]} failed: ${r.reason.message}`); });
const PRICE = { 'gemini-3.1-flash-lite': [0.25, 1.5] }[model] || [0, 0];
const dollars = (used.input * PRICE[0] + (used.output + used.thinking) * PRICE[1]) / 1e6;
console.log(`${used.calls} calls; tokens in ${used.input}, out ${used.output}, thinking ${used.thinking}; ${dollars.toFixed(4)} dollars at the paid price (free key used).`);
fs.writeFileSync(`${out}/usage.json`, `${JSON.stringify({ model, thinking, ...used, dollarsAtPaidPrice: dollars }, null, 1)}\n`);
