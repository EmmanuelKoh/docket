// node col.mjs <book> <program.js>   (book: cp or oms; run from the repo root with DATABASE_URL=)
// Draws one program for the whole front column in the slip's layout: the
// head (rows 0 to 55), the rows the title covers (left bare), and the
// artwork's field below. Writes beside the program:
//   <program>-face.png  the printed front, at real dots, with the title and author
//   <program>-tip.png   the top 8 mm, three times enlarged: what shows on a closed book
// and prints what it measured.
import fs from 'node:fs';
import path from 'node:path';

process.env.PRINT_WIDTH = '';
process.env.FONT_DIR = '';
const root = '<repo>';
const here = path.dirname(new URL(import.meta.url).pathname);
const { draw, measure, turned, mirrored, ART_W, ART_H, HEAD_H } = await import(`${root}/plugins/bookmark-draw.js`);
const bookmark = await import(`${root}/plugins/bookmark.js`);
const { renderToEscpos } = await import(`${root}/render/render-core.js`);
const { PNG } = (await import(`${root}/node_modules/pngjs/lib/png.js`)).default;
const [reference] = JSON.parse(fs.readFileSync(`${root}/reference/bookmark-templates.json`, 'utf8'));

export const BOOKS = {
  cp: ['Crime and Punishment', 'Fyodor Dostoevsky'],
  oms: ['The Old Man and the Sea', 'Ernest Hemingway'],
};
export function placeOf(book) {
  const [title, author] = BOOKS[book];
  const blank = new Uint8Array(ART_W * ART_H);
  const data = bookmark.bookmarkData({ title, author, word: 'WORD', number: 1, front: blank, back: blank });
  const front = bookmark.FACE.rows - bookmark.FACE.art - data.front_top;
  return { front, H: front + ART_H };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [book, file] = process.argv.slice(2);
  const [title, author] = BOOKS[book];
  const { front, H } = placeOf(book);
  const lib = fs.readFileSync(`${here}/lib.js`, 'utf8');
  const program = fs.readFileSync(file, 'utf8');
  const prelude = `var plate = { top: ${HEAD_H}, bottom: ${front} }; var head = ${HEAD_H};\n${lib}`;
  const started = Date.now();
  try {
    const dots = await draw(`${prelude}\n${program}`, { h: H, ms: 4000 });
    const ms = Date.now() - started;
    const headDots = dots.slice(0, ART_W * HEAD_H);
    const art = dots.slice(front * ART_W, (front + ART_H) * ART_W);
    const data = bookmark.bookmarkData({ title, author, word: 'WORD', number: 1, front: art, back: turned(art), head: headDots, headBack: mirrored(headDots) });
    const printed = await renderToEscpos(reference.template, data);
    const img = PNG.sync.read(Buffer.from(printed.preview));
    const crop = (rows, scale) => {
      const face = new PNG({ width: 320 * scale, height: rows * scale });
      for (let y = 0; y < rows * scale; y++) for (let x = 0; x < 320 * scale; x++) {
        const fx = Math.floor(x / scale) - 32, fy = Math.floor(y / scale);
        const sx = fx < 0 || fx > 255 ? -1 : 255 - fx, sy = 1119 - fy;
        const v = sx < 0 || sx > 287 ? 255 : img.data[(sy * img.width + sx) * 4];
        const o = (y * 320 * scale + x) * 4;
        face.data[o] = face.data[o + 1] = face.data[o + 2] = v;
        face.data[o + 3] = 255;
      }
      return PNG.sync.write(face);
    };
    fs.writeFileSync(file.replace(/\.js$/, '-face.png'), crop(1120, 1));
    fs.writeFileSync(file.replace(/\.js$/, '-tip.png'), crop(64, 3));
    const keep = p => !/scorches/.test(p);
    const a = measure(art), h = measure(headDots);
    console.log(JSON.stringify({
      ms, chars: program.length,
      artwork: { black: `${Math.round(a.facts.ink * 100)}%`, problems: a.problems.filter(keep) },
      head: { black: `${Math.round(h.facts.ink * 100)}%`, problems: h.problems.filter(keep) },
    }));
  } catch (err) {
    console.log(`FAILED: ${err.message}`);
  }
}
