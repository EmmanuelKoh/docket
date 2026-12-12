// The tools of the Opus method trial. Run from the repo root with
// DATABASE_URL= so nothing reads the .env database.
//
//   node lab.mjs draw <piece.js>            the artwork: piece.png (2 px a dot) and piece-1x.png
//   node lab.mjs head <head.js> [--runs <piece.js> <word>]
//                                           the head: head.png (4 px a dot) and head-1x.png
//   node lab.mjs face <piece.js> <word> [<head.js> [--runs]] <out>
//                                           the printed faces: out-front.png, out-back.png, out-tip.png
//
// Each prints what it measured: the time, the length, the share of black,
// and what stops it printing well, as the slip measures it.
import fs from 'node:fs';
import path from 'node:path';

process.env.PRINT_WIDTH = '';
process.env.FONT_DIR = '';
const root = '<repo>';
const { draw, measure, toPng, turned, mirrored, ART_W, ART_H, HEAD_H } = await import(`${root}/plugins/bookmark-draw.js`);
const bookmark = await import(`${root}/plugins/bookmark.js`);

export const TITLE = 'Crime and Punishment';
export const AUTHOR = 'Fyodor Dostoevsky';

const writePng = (file, dataUrl) => fs.writeFileSync(file, Buffer.from(dataUrl.split(',')[1], 'base64'));
const report = (dots, program, ms, extra = {}) => {
  const seen = measure(dots);
  return { ms, chars: program.length, black: `${Math.round(seen.facts.ink * 100)}%`, problems: seen.problems, cannotPrint: seen.blocked, ...extra };
};
// Where the artwork starts on the front, in rows from the top of the face.
const frontOf = word => {
  const data = bookmark.bookmarkData({ title: TITLE, author: AUTHOR, word, number: 1, front: new Uint8Array(ART_W * ART_H), back: new Uint8Array(ART_W * ART_H) });
  return bookmark.FACE.rows - bookmark.FACE.art - data.front_top;
};
const apart = (a, b) => { let d = 0; let ink = 0; for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) d++; ink += a[i] + b[i]; } return ink ? d / ink : 0; };

async function artOf(file) {
  const program = fs.readFileSync(file, 'utf8');
  const front = await draw(program);
  let back = turned(front);
  if (/\bback\b/.test(program)) {
    try { const own = await draw(program, { back: true }); if (!measure(own).blocked) back = own; } catch {}
  }
  return { program, front, back };
}

async function headOf(file, runs, piece, word) {
  const program = fs.readFileSync(file, 'utf8');
  if (!runs) {
    const head = await draw(program, { h: HEAD_H });
    let back = mirrored(head);
    if (/\bback\b/.test(program)) { try { const own = await draw(program, { back: true, h: HEAD_H }); if (!measure(own).blocked) back = own; } catch {} }
    return { program, head, back };
  }
  const up = frontOf(word);
  const sheet = await draw(program, { up });
  const head = sheet.slice(0, ART_W * HEAD_H);
  const pieceDots = await draw(fs.readFileSync(piece, 'utf8'));
  const off = apart(sheet.subarray(up * ART_W), pieceDots);
  return { program, head, back: mirrored(head), off, up };
}

const [cmd, ...args] = process.argv.slice(2);
try {
  if (cmd === 'draw') {
    const file = args[0];
    const started = Date.now();
    const program = fs.readFileSync(file, 'utf8');
    const dots = await draw(program);
    writePng(file.replace(/\.js$/, '.png'), toPng(dots, 2));
    writePng(file.replace(/\.js$/, '-1x.png'), toPng(dots, 1));
    console.log(JSON.stringify(report(dots, program, Date.now() - started)));
  } else if (cmd === 'head') {
    const [file, flag, piece, word] = args;
    const runs = flag === '--runs';
    const started = Date.now();
    const h = await headOf(file, runs, piece, word);
    writePng(file.replace(/\.js$/, '.png'), toPng(h.head, 4));
    writePng(file.replace(/\.js$/, '-1x.png'), toPng(h.head, 1));
    const extra = runs ? { headRows: `y = ${-h.up} to ${-h.up + HEAD_H - 1}`, fieldChanged: `${Math.round(h.off * 100)}% (must be 15% or less)` } : {};
    console.log(JSON.stringify(report(h.head, h.program, Date.now() - started, extra)));
  } else if (cmd === 'face') {
    const [pieceFile, word, ...rest] = args;
    const out = rest.pop();
    const [headFile, flag] = rest;
    const { renderToEscpos } = await import(`${root}/render/render-core.js`);
    const { PNG } = (await import(`${root}/node_modules/pngjs/lib/png.js`)).default;
    const [reference] = JSON.parse(fs.readFileSync(`${root}/reference/bookmark-templates.json`, 'utf8'));
    const art = await artOf(pieceFile);
    const h = headFile ? await headOf(headFile, flag === '--runs', pieceFile, word) : null;
    const data = bookmark.bookmarkData({ title: TITLE, author: AUTHOR, word, number: 1, front: art.front, back: art.back, ...(h ? { head: h.head, headBack: h.back } : {}) });
    const printed = await renderToEscpos(reference.template, data);
    const img = PNG.sync.read(Buffer.from(printed.preview));
    const crop = (pick, rows = 1120, scale = 1) => {
      const face = new PNG({ width: 320 * scale, height: rows * scale });
      for (let y = 0; y < rows * scale; y++) for (let x = 0; x < 320 * scale; x++) {
        const [sx, sy] = pick(Math.floor(x / scale) - 32, Math.floor(y / scale));
        const v = sx < 0 || sx > 287 ? 255 : img.data[(sy * img.width + sx) * 4];
        const o = (y * 320 * scale + x) * 4;
        face.data[o] = face.data[o + 1] = face.data[o + 2] = v;
        face.data[o + 3] = 255;
      }
      return PNG.sync.write(face);
    };
    const front = (x, y) => [x < 0 || x > 255 ? -1 : 255 - x, 1119 - y];
    fs.writeFileSync(`${out}-front.png`, crop(front));
    fs.writeFileSync(`${out}-back.png`, crop((x, y) => [x < 0 || x > 255 ? -1 : x, 1120 + y]));
    fs.writeFileSync(`${out}-tip.png`, crop(front, 64, 3));
    console.log(JSON.stringify({ front: `${out}-front.png`, back: `${out}-back.png`, tip: `${out}-tip.png (the top 8 mm, three times enlarged)` }));
  } else if (cmd === 'place') {
    const data = bookmark.bookmarkData({ title: TITLE, author: AUTHOR, word: args[0], number: 1, front: new Uint8Array(ART_W * ART_H), back: new Uint8Array(ART_W * ART_H) });
    console.log(JSON.stringify({ front: frontOf(args[0]), back: data.back_top }));
  } else {
    console.log('usage: node lab.mjs draw|head|face|place ...');
  }
} catch (err) {
  console.log(`FAILED: ${err.message}`);
}
