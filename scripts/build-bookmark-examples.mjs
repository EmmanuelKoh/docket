// Builder for the Bookmark slip's example pictures in docs/images/, from
// scripts/bookmark-examples.json. Run: node scripts/build-bookmark-examples.mjs
//
// The examples file holds the programs from trials of the slip's brief
// (plugins/bookmark.js). In a trial a model got the brief and a book, wrote
// three directions as programs (A, B, C), saw them drawn, chose one as the
// art director, and revised it two times at most (r1, r2). `kept` names the
// version it kept, and `verdict` is its own answer to "would a reader keep
// it?". The model was Claude standing in for Gemini, so the pictures show
// what the brief and the process produce, not what Gemini does. Nothing was
// left out or redrawn. The trial's kit was the first twelve names of the
// kit in plugins/bookmark-kit.js; its programs draw the same dots here.
//
// - bookmark-examples.png: the kept piece of every trial.
// - bookmark-directions.png: two trials, the three directions and the
//   kept piece.
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';
import { ART_H, ART_W, draw, toPng } from '../plugins/bookmark-draw.js';
import { escapeHtml } from '../render/escape-html.js';

const here = name => new URL(name, import.meta.url);
const trials = JSON.parse(fs.readFileSync(here('./bookmark-examples.json'), 'utf8'));
const font = name => here(`../render/fonts/${name}`).pathname;

const GAP = 44; // between pictures
const EDGE = 40; // around the sheet
const LABEL = 96; // room under a picture for its lines of text

// A title on one or two lines of about 26 characters.
function lines(title) {
  const out = [''];
  for (const word of title.split(' ')) {
    const last = out.length - 1;
    if (out[last] && `${out[last]} ${word}`.length > 26) out.push(word);
    else out[last] = out[last] ? `${out[last]} ${word}` : word;
  }
  return out;
}

// One picture with a title and a note under it, as SVG at (x, y). A
// program that does not draw leaves its frame empty and says so.
async function cell(x, y, { title, program, note }) {
  let image = '';
  let failed = false;
  try {
    image = `<image x="${x}" y="${y}" width="${ART_W}" height="${ART_H}" href="${toPng(await draw(program))}" style="image-rendering:pixelated"/>`;
  } catch {
    failed = true;
  }
  const text = lines(title).map((line, n) =>
    `<text x="${x}" y="${y + ART_H + 30 + n * 22}" font-family="DejaVu Sans" font-size="17" fill="#000">${escapeHtml(line)}</text>`);
  const under = y + ART_H + 30 + lines(title).length * 22;
  return [
    `<rect x="${x - 1}" y="${y - 1}" width="${ART_W + 2}" height="${ART_H + 2}" fill="none" stroke="#c8c8c8"/>`,
    image,
    ...text,
    `<text x="${x}" y="${under}" font-family="DejaVu Sans Mono" font-size="14" letter-spacing="1" fill="#000">${escapeHtml(failed ? 'DID NOT DRAW' : note)}</text>`,
  ].join('\n');
}

function write(name, width, height, parts) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fff"/>${parts.join('\n')}</svg>`;
  const drawn = new Resvg(svg, {
    font: { fontFiles: [font('DejaVuSans.ttf'), font('DejaVuSansMono.ttf')], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' },
  }).render();
  // black on white needs no colour: an 8-bit gray PNG is a third of the size
  const png = PNG.sync.write({ width: drawn.width, height: drawn.height, data: drawn.pixels }, { colorType: 0, inputColorType: 6, inputHasAlpha: true });
  fs.writeFileSync(here(`../docs/images/${name}`), png);
  console.log(`wrote docs/images/${name} (${width} by ${height}, ${png.length} bytes)`);
}

// Every trial's kept piece, in one row.
{
  const parts = [];
  for (const [n, t] of trials.entries()) {
    parts.push(await cell(EDGE + n * (ART_W + GAP), EDGE, { title: t.title, program: t.versions[t.kept], note: t.word }));
  }
  write('bookmark-examples.png', 2 * EDGE + trials.length * ART_W + (trials.length - 1) * GAP, 2 * EDGE + ART_H + LABEL, parts);
}

// Two trials from the first thought to the kept piece: the three
// directions, then what the art director's pick became.
{
  const shown = ['The Old Man and the Sea', 'Crime and Punishment'].map(title => trials.find(t => t.title === title));
  const parts = [];
  for (const [row, t] of shown.entries()) {
    const y = EDGE + row * (ART_H + LABEL + GAP);
    for (const [n, name] of ['A', 'B', 'C'].entries()) {
      parts.push(await cell(EDGE + n * (ART_W + GAP), y, { title: n ? '' : t.title, program: t.versions[name], note: `DIRECTION ${name}` }));
    }
    parts.push(await cell(EDGE + 3 * (ART_W + GAP) + GAP, y, { title: '', program: t.versions[t.kept], note: `KEPT: ${t.word}` }));
  }
  write('bookmark-directions.png', 2 * EDGE + 4 * ART_W + 4 * GAP, 2 * EDGE + 2 * (ART_H + LABEL) + GAP, parts);
}
