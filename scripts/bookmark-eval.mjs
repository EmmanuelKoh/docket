// A test of the Bookmark slip on real books with a real Gemini key: it
// runs Generate as the slip's page does (prepare, then resume until the
// slip has no more to do) and makes a sheet that sets what the slip made
// beside the sample made for the same book (scripts/bookmark-examples.json).
// Nothing is printed, and no database or store is touched.
//
//   node scripts/bookmark-eval.mjs [--books dune,oms] [--model gemini-4-hydrogen]
//     [--thinking medium] [--limit 2] [--wait 240] [--look] [--label baseline]
//
// --look turns on the designer's second look: it sees what its programs
// drew and fixes them before the art director chooses, and the same for
// the head.
//
// It asks for the Gemini key at the start, without showing it, and keeps
// it only in this process: use a key of a project on the free tier, and
// run the script in your own terminal, not through a chat. A key in the
// environment (GEMINI_API_KEY) is never used, so a paid key exported in a
// shell cannot be spent by mistake; --key-from-env uses it on purpose.
// --key-file reads the key from ~/.config/docket/gemini-free-key (or the
// file named after it) in place of asking, so the test can run unattended.
// It refuses a file that holds the same key as GEMINI_API_KEY: that one may
// be paid.
//
// Each call may take --wait seconds (240 when left out). The slip on the
// server stops a call after 45, and then thinks less for the rest of the
// work: the test waits longer so that it measures the drawing, not the
// clock. A call that Google refuses for demand (503) or for its limit per
// minute (429) is asked again after a pause.
//
// The cost is counted from the tokens Gemini reports for each call, at the
// model's paid price. The run stops when the count reaches --limit dollars
// (2 when left out). On the free tier nothing is billed; the count says
// what the same run would cost on a paid key.
//
// Books, by key: oms (The Old Man and the Sea), dune, cp (Crime and
// Punishment), solitude, meditations, sapiens. The default is oms, dune, cp.
// What it makes goes to data/bookmark-eval/<time>-<label>/, which git
// ignores: sheet.png, one versions sheet per book, run.json and log.txt.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const BOOKS = {
  oms: 'The Old Man and the Sea',
  dune: 'Dune',
  cp: 'Crime and Punishment',
  solitude: 'One Hundred Years of Solitude',
  meditations: 'Meditations',
  sapiens: 'Sapiens',
};
const picked = option('books', 'oms,dune,cp').split(',').map(k => k.trim()).filter(Boolean);
const unknown = picked.filter(k => !BOOKS[k]);
if (unknown.length) {
  console.error(`unknown book: ${unknown.join(', ')}. Use: ${Object.keys(BOOKS).join(', ')}`);
  process.exit(1);
}
const model = option('model', 'gemini-4-hydrogen');
const thinking = option('thinking', 'medium');
const limit = Number(option('limit', '2'));
const label = option('label', 'run').replace(/[^a-z0-9-]/gi, '');
const waitMs = Math.round(Number(option('wait', '240')) * 1000);
// US dollars for a million tokens: input, then output with thinking.
const PRICES = {
  'gemini-4-hydrogen': [1.5, 7.5],
  'gemini-3.8-flash': [0.75, 3.75],
  'gemini-3.6-flash': [0.75, 3.75],
  'gemini-3.1-flash-lite': [0.25, 1.5],
};
if (!PRICES[model]) {
  console.error(`no price known for ${model}. Use: ${Object.keys(PRICES).join(', ')}`);
  process.exit(1);
}
if (!(waitMs >= 10_000)) {
  console.error('--wait must be at least 10 seconds');
  process.exit(1);
}
if (!(limit > 0)) {
  console.error('--limit must be a number of dollars above 0');
  process.exit(1);
}

// Read a line from the terminal without echoing the keystrokes.
function promptHidden(question) {
  return new Promise(resolve => {
    process.stdout.write(question);
    const stdin = process.stdin;
    stdin.resume();
    stdin.setRawMode(true);
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.removeListener('data', onData);
          process.stdout.write('\n');
          resolve(value.trim());
          return;
        }
        if (ch === '\u0003') {
          process.stdout.write('\n');
          process.exit(1);
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

if (args.includes('--key-file')) {
  const named = args[args.indexOf('--key-file') + 1];
  const file = named && !named.startsWith('--') ? named : path.join(os.homedir(), '.config/docket/gemini-free-key');
  let key = '';
  try {
    key = fs.readFileSync(file, 'utf8').trim();
  } catch {
    console.error(`no key file at ${file}`);
    process.exit(1);
  }
  if (!key) {
    console.error(`the key file ${file} is empty`);
    process.exit(1);
  }
  if (key === process.env.GEMINI_API_KEY) {
    console.error(`the key in ${file} is the one in your shell (GEMINI_API_KEY), which may be paid: not used`);
    process.exit(1);
  }
  process.env.GEMINI_API_KEY = key;
} else if (!args.includes('--key-from-env')) {
  if (!process.stdin.isTTY) {
    console.error('no terminal to ask for the key on: run this in your own terminal');
    process.exit(1);
  }
  const key = await promptHidden('Gemini key (free tier; not shown, not saved): ');
  if (!key) {
    console.error('no key given');
    process.exit(1);
  }
  process.env.GEMINI_API_KEY = key;
}
// The slip falls back to GEMINI_MODEL when a model refuses: here that is
// the same model, so a refusal cannot bring another model into the test.
process.env.GEMINI_MODEL = model;
// The renderer's defaults, as on the server.
process.env.PRINT_WIDTH = '';
process.env.FONT_DIR = '';

// Loaded only now: config.js reads the key when it is first imported.
const { generateObject } = await import('../lib/llm/index.js');
const bookmark = await import('../plugins/bookmark.js');
const { draw, measure, turned } = await import('../plugins/bookmark-draw.js');
const { renderToEscpos } = await import('../render/render-core.js');
const { PNG } = (await import('pngjs')).default ?? (await import('pngjs'));
const { Resvg } = await import('@resvg/resvg-js');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const [reference] = JSON.parse(fs.readFileSync(path.join(root, 'reference/bookmark-templates.json'), 'utf8'));
const samples = JSON.parse(fs.readFileSync(path.join(root, 'scripts/bookmark-examples.json'), 'utf8'));
const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
const out = path.join(root, 'data/bookmark-eval', `${stamp}-${label}`);
fs.mkdirSync(out, { recursive: true });
const logFile = path.join(out, 'log.txt');
const log = (line) => fs.appendFileSync(logFile, `${line}\n`);

// ---- the calls, counted and held to the limit ----

const spent = { calls: 0, input: 0, output: 0, thinking: 0, slow: 0, ms: 0 };
const dollars = () => (spent.input * PRICES[model][0] + (spent.output + spent.thinking) * PRICES[model][1]) / 1e6;
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
class OverLimit extends Error {}

async function counted(req) {
  if (dollars() >= limit) throw new OverLimit(`The limit of ${limit} dollars is reached.`);
  for (let attempt = 0; ; attempt++) {
    const started = Date.now();
    spent.calls += 1;
    try {
      const reply = await generateObject({
        ...req,
        timeoutMs: waitMs,
        onUsage: (used) => {
          req.onUsage?.(used);
          spent.input += used.input;
          spent.output += used.output;
          spent.thinking += used.thinking;
        },
      });
      spent.ms += Date.now() - started;
      const kind = Object.keys(req.schema.shape).join(',');
      log(`call ${spent.calls} ${req.model ?? model} ${req.thinking ?? 'no level'} ${kind}: ${Date.now() - started} ms, ${dollars().toFixed(3)} dollars so far`);
      return reply;
    } catch (err) {
      spent.ms += Date.now() - started;
      if (/timed out/.test(err.message)) spent.slow += 1;
      log(`call ${spent.calls} failed after ${Date.now() - started} ms: ${err.message.slice(0, 300)}`);
      // Google's demand (503) and the free tier's limit per minute (429):
      // wait and ask again. A limit per day does not pass by waiting, so
      // three refusals in a row end the run.
      if (/^Gemini (429|503)\b/.test(err.message) && attempt < 3) {
        console.log(`  Gemini ${err.message.slice(7, 10)}: ${/^Gemini 503/.test(err.message) ? 'too busy' : 'too many requests'}; waiting a minute.`);
        await wait(65_000);
        continue;
      }
      if (/^Gemini 429\b/.test(err.message)) throw new OverLimit(`Gemini refuses more requests: ${err.message.slice(0, 160)}`);
      throw err;
    }
  }
}

// ---- one Generate, as the page runs it ----

async function generate(title, author) {
  const config = { title, author, direction: '', geminiModel: model, thinking, ...(args.includes('--look') ? { look: 'on' } : {}) };
  const ctx = { llm: { generateObject: counted }, log: line => log(`  ${line}`) };
  const steps = [];
  let state = {};
  let last;
  let data;
  try {
    for (let step = 0; step < 16; step++) {
      last = await bookmark.prepare({ config, state, ctx, resume: step > 0 });
      state = last.state;
      data = last.data ?? data;
      // Every step's work goes to disk at once: whatever happens later,
      // each program written and each piece drawn so far is kept.
      fs.writeFileSync(path.join(out, `state-${title.split(' ')[0].toLowerCase()}-${step + 1}.json`), `${JSON.stringify(state, null, 1)}\n`);
      steps.push(last.note ?? '');
      console.log(`  ${last.note ?? '(no note)'}`);
      if (!last.more) break;
    }
  } catch (err) {
    // A Generate cut short keeps what it made so far, for the sheets.
    return { state, data, steps, error: err };
  }
  return { state, data, steps };
}

// ---- pictures ----

const font = path.join(root, 'render/fonts/DejaVuSans.ttf');
const b64 = buf => `data:image/png;base64,${Buffer.from(buf).toString('base64')}`;
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// The print of `data`, cut into its two faces as they are in the hand: 40
// mm wide once the strip is folded down its length, the print in the
// middle.
async function faces(data) {
  const printed = await renderToEscpos(reference.template, data);
  const img = PNG.sync.read(Buffer.from(printed.preview));
  const crop = (pick) => {
    const face = new PNG({ width: 320, height: 1120 });
    for (let y = 0; y < 1120; y++) {
      for (let x = 0; x < 320; x++) {
        const [sx, sy] = pick(x - 32, y);
        const v = sx < 0 || sx > 287 ? 255 : img.data[(sy * img.width + sx) * 4];
        const o = (y * 320 + x) * 4;
        face.data[o] = face.data[o + 1] = face.data[o + 2] = v;
        face.data[o + 3] = 255;
      }
    }
    return b64(PNG.sync.write(face));
  };
  return {
    front: crop((x, y) => [x < 0 || x > 255 ? -1 : 255 - x, 1119 - y]),
    back: crop((x, y) => [x < 0 || x > 255 ? -1 : x, 1120 + y]),
    mode: printed.encoding.mode,
    rows: printed.height,
  };
}
// Lines of text no longer than `width` characters.
function wrap(text, width) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines;
}
const textBlock = (x, y, lines, size = 15, weight = 400) => lines
  .map((l, n) => `<text x="${x}" y="${y + n * (size + 5)}" font-family="DejaVu Sans" font-size="${size}" font-weight="${weight}">${esc(l)}</text>`)
  .join('');
function writeSvg(file, width, height, body) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#d2d2d2"/>${body}</svg>`;
  fs.writeFileSync(file, new Resvg(svg, { font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng());
}

// The sample of a book, as it prints now (it was made before heads).
async function sampleFaces(sample) {
  const program = sample.versions[sample.kept];
  const front = await draw(program);
  let back = turned(front);
  if (/\bback\b/.test(program)) {
    const own = await draw(program, { back: true });
    if (!measure(own).blocked) back = own;
  }
  return faces(bookmark.bookmarkData({ title: sample.title, author: sample.author, word: sample.word, number: 1, front, back }));
}

// Every version of a Generate, as the slip's page lists them.
function versionsSheet(file, title, state) {
  const { items, note } = bookmark.choices({ state });
  const tiles = items.filter(v => v.id !== 'h0');
  const art = tiles.filter(v => !v.height);
  const heads = tiles.filter(v => v.height);
  const W = 260;
  let body = textBlock(20, 34, [title], 22, 700);
  art.forEach((v, n) => {
    const x = 20 + n * W;
    body += `<image x="${x}" y="56" width="248" height="640" href="${v.image}" style="image-rendering:pixelated"/>`;
    body += textBlock(x, 720, [`${v.label}${v.status ? `, ${v.status}` : ''}`, v.caption ?? ''], 15, 700);
    body += textBlock(x, 764, (v.remarks ?? []).flatMap(r => wrap(r, 30)).slice(0, 16), 13);
  });
  heads.forEach((v, n) => {
    const y = 1000 + n * 200;
    body += `<image x="20" y="${y}" width="744" height="168" href="${v.image}" style="image-rendering:pixelated"/>`;
    body += textBlock(790, y + 20, [`${v.label}${v.status ? `, ${v.status}` : ''}`, ...(v.remarks ?? []).flatMap(r => wrap(r, 50))], 15);
  });
  const noteLines = note ? wrap(note, 120) : [];
  const height = 1000 + heads.length * 200 + 40 + noteLines.length * 20;
  body += textBlock(20, height - 20 - noteLines.length * 20 + 16, noteLines, 14);
  writeSvg(file, Math.max(800, 40 + art.length * W), height, body);
}

// ---- the run ----

console.log(`${picked.length} ${picked.length === 1 ? 'book' : 'books'} on ${model}, designer thinking ${thinking}${args.includes('--look') ? ', with the second look' : ''}, up to ${waitMs / 1000} s a call, limit ${limit} dollars.`);
console.log(`Writing to ${path.relative(process.cwd(), out)}/`);
const results = [];
for (const key of picked) {
  const sample = samples.find(s => s.title === BOOKS[key]);
  console.log(`\n${sample.title}`);
  const before = { ...spent };
  const started = Date.now();
  const result = { book: sample.title, key };
  try {
    const made = await generate(sample.title, sample.author);
    if (made.error) {
      result.error = made.error.message;
      console.log(`  Stopped: ${made.error.message}`);
    }
    const cur = made.state.current;
    const kept = cur?.pieces?.find(p => p.id === cur.best);
    Object.assign(result, {
      steps: made.steps,
      word: cur?.word,
      kept: kept ? { id: kept.id, word: kept.word, idea: kept.idea, source: kept.source, review: kept.review } : null,
      verdict: cur?.verdict ?? null,
      head: cur?.heads?.[0] ? { runs: Boolean(cur.heads[0].runs), review: cur.heads[0].review ?? null } : null,
      lost: cur?.lost ?? [],
      pieces: (cur?.pieces ?? []).map(({ bits: _bits, ...p }) => p),
      heads: (cur?.heads ?? []).map(({ bits: _bits, ...h }) => h),
    });
    if (made.data) result.faces = await faces(made.data);
    versionsSheet(path.join(out, `versions-${key}.png`), sample.title, made.state);
  } catch (err) {
    result.error = err.message;
    console.log(`  Stopped: ${err.message}`);
  }
  result.sample = await sampleFaces(sample);
  result.used = {
    calls: spent.calls - before.calls,
    input: spent.input - before.input,
    output: spent.output - before.output,
    thinking: spent.thinking - before.thinking,
    slow: spent.slow - before.slow,
    seconds: Math.round((Date.now() - started) / 1000),
  };
  result.dollars = (result.used.input * PRICES[model][0] + (result.used.output + result.used.thinking) * PRICES[model][1]) / 1e6;
  console.log(`  ${result.used.calls} calls, ${result.used.input + result.used.output + result.used.thinking} tokens, ${result.dollars.toFixed(2)} dollars at the paid price, ${result.used.seconds} s.`);
  results.push(result);
  if (dollars() >= limit || (result.error && /limit|refuses more/.test(result.error))) {
    console.log(`\nStopped before the next book: ${dollars() >= limit ? `the limit of ${limit} dollars is reached` : result.error}.`);
    break;
  }
}

// One row a book: the sample's front, then the slip's front, back and the
// top 8 mm of its front three times enlarged, then what was said.
const ROW = 1120 * 0.5 + 80;
let body = '';
results.forEach((r, n) => {
  const y = 20 + n * ROW;
  const panel = (x, href, caption) => (href
    ? `<image x="${x}" y="${y + 30}" width="160" height="560" href="${href}"/>${textBlock(x, y + 20, [caption], 14, 700)}`
    : textBlock(x, y + 20, [caption, '(none)'], 14, 700));
  body += panel(20, r.sample.front, 'Sample, front');
  body += panel(200, r.faces?.front, 'Slip, front');
  body += panel(380, r.faces?.back, 'Slip, back');
  if (r.faces?.front) {
    // the head: the top 64 rows of the front face, three times enlarged
    body += `<svg x="560" y="${y + 30}" width="960" height="192" viewBox="0 0 320 64"><image width="320" height="1120" href="${r.faces.front}" style="image-rendering:pixelated"/></svg>`;
    body += textBlock(560, y + 20, ['Slip, top 8 mm of the front, x3'], 14, 700);
  }
  const said = [
    r.book,
    r.error ? `Stopped: ${r.error}` : `Word: ${r.word ?? '-'}`,
    ...(r.kept?.source ? wrap(`From the book: ${r.kept.source}`, 110) : []),
    ...(r.kept?.idea ? wrap(`Idea: ${r.kept.idea}`, 110) : []),
    ...(r.kept?.review ? wrap(`Art director: ${r.kept.review}`, 110) : []),
    ...(r.head ? [`Head: ${r.head.runs ? 'the artwork running on' : 'a picture of its own'}`] : ['Head: none']),
    `${r.used.calls} calls, ${r.used.input + r.used.output + r.used.thinking} tokens (${r.used.thinking} thinking), ${r.dollars.toFixed(2)} dollars at the paid price, ${r.used.seconds} s${r.used.slow ? `, ${r.used.slow} slow calls dropped` : ''}`,
  ];
  body += textBlock(560, y + 260, said, 15);
});
writeSvg(path.join(out, 'sheet.png'), 1560, 40 + results.length * ROW, body);
fs.writeFileSync(path.join(out, 'run.json'), `${JSON.stringify({ model, thinking, limit, spent, dollars: dollars(), results: results.map(({ faces: _f, sample: _s, ...r }) => r) }, null, 2)}\n`);

console.log(`\nIn all: ${spent.calls} calls, ${spent.input + spent.output + spent.thinking} tokens, ${dollars().toFixed(2)} dollars at the paid price.`);
console.log(`Sheet: ${path.relative(process.cwd(), path.join(out, 'sheet.png'))}`);
