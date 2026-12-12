// node trial-gemini.mjs [model] [thinking] [book ids]
//   e.g. node trial-gemini.mjs gemini-3.1-flash-lite low g1,g2,g3
// The head trial's setup, run by a Gemini model as one conversation per book:
// three directions written before drawing, all three drawn and shown side by
// side, the model as its own art director, up to two revisions each shown
// beside what it replaces, then the kept one graded. The same brief and the
// same drawing tools as the trial (scratch/draw3).
// Free-tier key from ~/.config/docket/gemini-free-key only; never the shell's key.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const A = '<repo>/data/bookmark-lab/2026-12-11';
const ROOT = '<repo>';
const [model = 'gemini-3.1-flash-lite', thinking = 'low', which = 'g1,g2,g3', version = 'v1'] = process.argv.slice(2);
const V2 = version === 'v2';
const TOOLS = V2 ? `${A}/kit2` : `${A}/scratch/draw3`;
const key = fs.readFileSync(path.join(os.homedir(), '.config/docket/gemini-free-key'), 'utf8').trim();
if (!key || key === process.env.GEMINI_API_KEY) { console.error('no free key, or the free key file holds the shell key: stopping'); process.exit(1); }
const out = `${A}/trial-${model.replace(/^gemini-/, '').replace(/[^a-z0-9.]+/g, '-')}${V2 ? '-v2' : ''}`;
fs.mkdirSync(out, { recursive: true });
const brief = fs.readFileSync(V2 ? `${A}/kit2/brief2.txt` : `${A}/scratch/draw3/brief.txt`, 'utf8');
const BOOKS = { g1: ['The Old Man and the Sea', 'Ernest Hemingway'], g2: ['Crime and Punishment', 'Fyodor Dostoevsky'], g3: ['Norwegian Wood', 'Haruki Murakami'] };
const used = { input: 0, output: 0, thinking: 0, calls: 0 };

async function ask(contents) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents, generationConfig: { responseMimeType: 'application/json', ...(thinking ? { thinkingConfig: { thinkingLevel: thinking } } : {}) } }),
      signal: AbortSignal.timeout(240_000),
    });
    if ((res.status === 429 || res.status === 503) && attempt < 3) { console.log(`  ${res.status}, waiting 65 s`); await new Promise(r => setTimeout(r, 65_000)); continue; }
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    const u = data.usageMetadata || {};
    used.calls++; used.input += u.promptTokenCount || 0; used.output += u.candidatesTokenCount || 0; used.thinking += u.thoughtsTokenCount || 0;
    const content = data.candidates?.[0]?.content;
    const text = (content?.parts || []).filter(p => !p.thought && p.text).map(p => p.text).join('');
    const reason = data.candidates?.[0]?.finishReason;
    if (reason && reason !== 'STOP') throw new Error(`Gemini stopped: ${reason}`);
    return { content: { role: 'model', parts: content.parts }, json: JSON.parse(text.replace(/^```(json)?\s*|\s*```$/g, '')) };
  }
}
const png = file => (fs.existsSync(file) ? { inlineData: { mimeType: 'image/png', data: fs.readFileSync(file).toString('base64') } } : { text: '(not drawn: the program did not run)' });
function draw(title, author, files) {
  return execFileSync('node', [`${TOOLS}/${V2 ? 'face2' : 'face'}.mjs`, title, author, ...files], { cwd: ROOT, env: { ...process.env, DATABASE_URL: '' }, encoding: 'utf8' }).trim();
}
function sheet(file, pngs) { const have = pngs.filter(p => fs.existsSync(p)); if (have.length) execFileSync('node', [`${TOOLS}/sheet.mjs`, file, ...have], { cwd: ROOT, encoding: 'utf8' }); }
const failed = report => report.split('\n').filter(l => /the program failed/.test(l));

const JUDGE = `As the art director: set your own notes aside and judge as a demanding, independent art director who has only the book\'s title and the pictures. Judge the head as hard as the piece: it is what will be seen for weeks.${V2 ? ' First ask whether the head is related to the piece: whether a reader who sees both sees one object, by continuing it where that suits it, or by a clear relation. A head that could sit on any piece fails, however good it is alone.' : ''} A tame, polite or generic piece fails, and so does a head that is an icon, a leftover or an afterthought, however well it is explained.`;

async function book(id) {
  const [title, author] = BOOKS[id];
  const f = v => `${out}/${id}-${v}.js`;
  const log = [];
  const say = (text, images = []) => { const turn = { role: 'user', parts: [{ text }, ...images] }; log.push({ role: 'user', text }); return turn; };
  const contents = [];
  const turn = async () => { const r = await ask(contents); contents.push(r.content); log.push({ role: 'model', json: r.json }); return r.json; };
  let sheetNote = '';
  if (V2) {
    contents.push(say(`${brief}\n\nThe book: "${title}" by ${author}.\n\nAs a reader, before any idea: write your sheet of the book: 15 to 20 concrete things from it, each in a line or two with what it carries for a reader. Places (their shape, scale, light, what is above and below), things that recur, structures (counts, days, repetitions, journeys, returns), physical sensations, a few short lines from the text (paraphrased and marked so if you are not sure of the words), and the book's central tension in one line. Mark [ENDING] anything that gives away how the book ends. No pictures yet.\n\nReply as JSON: {"sheet":["...", "..."]}`));
    const s0 = await turn();
    fs.writeFileSync(`${out}/${id}-book.md`, `${(s0.sheet || []).map(x => `- ${x}`).join('\n')}\n`);
    sheetNote = 'Working from your book sheet: ';
  }
  contents.push(say(`${V2 ? '' : `${brief}\n\nThe book: "${title}" by ${author}.\n\n`}${sheetNote}As the designer: write three directions that differ in kind, each as a program. Each program draws the whole front: the piece and its head. They are your honest first attempts from the brief alone; you will see them drawn afterwards.\n\nReply as JSON: {"directions":[{"id":"A","idea":"what is drawn, one sentence","head":"what the head shows, one sentence","program":"the whole program"},{"id":"B",...},{"id":"C",...}]}`));
  // a program that fails is sent back once to be mended
  const render = async (vs) => {
    let report = draw(title, author, vs.map(f));
    const bad = failed(report);
    if (bad.length) {
      contents.push(say(`These did not run:\n${bad.join('\n')}\n\nMend the fault only. Reply as JSON: {"fixes":[{"id":"...","program":"the whole program"}]}`));
      const j = await turn();
      for (const fix of j.fixes || []) if (vs.includes(fix.id)) fs.writeFileSync(f(fix.id), fix.program);
      report = draw(title, author, vs.map(f));
    }
    return report;
  };

  const d = await turn();
  for (const dir of d.directions || []) fs.writeFileSync(f(dir.id), dir.program);
  let report = await render(['A', 'B', 'C']);
  sheet(`${out}/${id}-sheet1.png`, ['A', 'B', 'C'].map(v => `${out}/${id}-${v}.png`));
  contents.push(say(`Your three directions, drawn. The first picture is a sheet of the whole fronts side by side, lettered A, B and C, each with its head above it. Then each head alone, enlarged three times, in order A, B, C. What the drawing tool measured:\n${report}\n\n${JUDGE} Which one is the strongest as an object for this book? Or is none good enough? Name plainly what is weak in it, in the piece and in the head.\n\nThen as the designer again: revise the chosen one to answer the art director, or write a new direction if all three were refused.\n\nReply as JSON: {"pick":"A, B, C or none","weak":"what is weak, in the piece and in the head","program":"the whole revised program"}`,
    [png(`${out}/${id}-sheet1.png`), ...['A', 'B', 'C'].map(v => png(`${out}/${id}-${v}-tip.png`))]));
  const j1 = await turn();
  fs.writeFileSync(f('r1'), j1.program);
  report = await render(['r1']);
  const pick = ['A', 'B', 'C'].includes(j1.pick) ? j1.pick : null;
  const pair1 = [...(pick ? [pick] : []), 'r1'];
  sheet(`${out}/${id}-sheet2.png`, pair1.map(v => `${out}/${id}-${v}.png`));
  contents.push(say(`Drawn. The sheet shows ${pick ? `${pick} on the left and r1 on the right` : 'r1'}, each with its head above it; then r1's head enlarged three times. What the drawing tool measured:\n${report}\n\n${JUDGE} ${pick ? 'Choose which of the two is better, and say what is still weak.' : 'Say what is still weak.'}\n\nThen as the designer, you may revise once more: the better one, to answer what is still weak.\n\nReply as JSON: {"better":"${pick ? `${pick} or r1` : 'r1'}","weak":"what is still weak","program":"the whole revised program"}`,
    [png(`${out}/${id}-sheet2.png`), png(`${out}/${id}-r1-tip.png`)]));
  const j2 = await turn();
  const better = pair1.includes(j2.better) ? j2.better : 'r1';
  fs.writeFileSync(f('r2'), j2.program);
  report = await render(['r2']);
  sheet(`${out}/${id}-sheet3.png`, [better, 'r2'].map(v => `${out}/${id}-${v}.png`));
  contents.push(say(`Drawn. The sheet shows ${better} on the left and r2 on the right, each with its head above it; then r2's head enlarged three times. What the drawing tool measured:\n${report}\n\n${JUDGE} Choose the one to keep, and grade it honestly: would a reader keep the piece, and would they keep the head?\n\nReply as JSON: {"kept":"${better} or r2","word":"ONE ENGLISH NOUN IN CAPITALS naming what the piece is about","head":"one sentence: what the head is and how it answers the piece","why":"one sentence","gradePiece":"yes or no, and why","gradeHead":"yes or no, and why"}`,
    [png(`${out}/${id}-sheet3.png`), png(`${out}/${id}-r2-tip.png`)]));
  const j3 = await turn();
  const kept = [better, 'r2'].includes(j3.kept) ? j3.kept : better;
  const keptOk = fs.existsSync(`${out}/${id}-${kept}.png`) ? kept : better;
  fs.copyFileSync(f(keptOk), f('final'));
  draw(title, author, [f('final')]);
  fs.writeFileSync(`${out}/${id}.json`, `${JSON.stringify({ word: j3.word, kept, head: j3.head, why: j3.why, gradePiece: j3.gradePiece, gradeHead: j3.gradeHead, pick: j1.pick, weak1: j1.weak, better, weak2: j2.weak }, null, 1)}\n`);
  fs.writeFileSync(`${out}/${id}-log.json`, `${JSON.stringify(log, null, 1)}\n`);
  console.log(`${id} ${title}: kept ${kept} (${j3.word}). Piece: ${j3.gradePiece} Head: ${j3.gradeHead}`);
}

const ids = which.split(',');
const results = await Promise.allSettled(ids.map(book));
results.forEach((r, n) => { if (r.status === 'rejected') console.log(`${ids[n]} failed: ${r.reason.message}`); });
const PRICE = { 'gemini-3.1-flash-lite': [0.25, 1.5] }[model] || [0, 0];
const dollars = (used.input * PRICE[0] + (used.output + used.thinking) * PRICE[1]) / 1e6;
console.log(`${used.calls} calls; tokens in ${used.input}, out ${used.output}, thinking ${used.thinking}; ${dollars.toFixed(4)} dollars at the paid price (free key used).`);
fs.writeFileSync(`${out}/usage.json`, `${JSON.stringify({ model, thinking, ...used, dollarsAtPaidPrice: dollars }, null, 1)}\n`);
