// Builder for the Bookmark slip's example pictures in docs/images/, from
// scripts/bookmark-examples.json. Run: node scripts/build-bookmark-examples.mjs
//
// The examples file holds designs from trials of the slip's brief
// (plugins/bookmark.js). In a trial a model got the brief and a book,
// wrote a design, was shown it drawn and measured by
// plugins/bookmark-draw.js, and revised it, two times at most. The model
// was Claude standing in for Gemini, so the pictures show what the brief
// and the look step produce, not what Gemini does. Round 1 used the brief
// before it told the model to choose how the lines lie; round 2 used the
// brief after. Each book has every version in order and the number of the
// version the model kept. Nothing was left out or redrawn.
//
// - bookmark-examples.png: the kept drawing of every trial.
// - bookmark-looks.png: four trials, the first draft beside the kept one.
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';
import { ART_H, ART_W, render } from '../plugins/bookmark-draw.js';
import { escapeHtml } from '../render/escape-html.js';

const here = name => new URL(name, import.meta.url);
const trials = JSON.parse(fs.readFileSync(here('./bookmark-examples.json'), 'utf8'));
const font = name => here(`../render/fonts/${name}`).pathname;

const GAP = 44; // between drawings
const EDGE = 40; // around the sheet
const LABEL = 96; // room under a drawing for its title and word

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

// One drawing with its title and word under it, as SVG at (x, y).
function cell(x, y, { title, design, note }) {
  const text = lines(title).map((line, n) =>
    `<text x="${x}" y="${y + ART_H + 30 + n * 22}" font-family="DejaVu Sans" font-size="17" fill="#000">${escapeHtml(line)}</text>`);
  const under = y + ART_H + 30 + lines(title).length * 22;
  return [
    `<image x="${x}" y="${y}" width="${ART_W}" height="${ART_H}" href="${render(design).look}" style="image-rendering:pixelated"/>`,
    ...text,
    `<text x="${x}" y="${under}" font-family="DejaVu Sans Mono" font-size="14" letter-spacing="1" fill="#000">${escapeHtml(note ?? design.concept)}</text>`,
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

// Every trial's kept drawing, six to a row.
{
  const PER_ROW = 6;
  const rows = Math.ceil(trials.length / PER_ROW);
  const parts = trials.map((t, n) => cell(
    EDGE + (n % PER_ROW) * (ART_W + GAP),
    EDGE + Math.floor(n / PER_ROW) * (ART_H + LABEL + GAP),
    { title: t.title, design: t.versions[t.kept - 1] },
  ));
  write('bookmark-examples.png', 2 * EDGE + PER_ROW * ART_W + (PER_ROW - 1) * GAP, 2 * EDGE + rows * (ART_H + LABEL) + (rows - 1) * GAP, parts);
}

// The look at work: the first draft, then what the model kept after it saw
// its drawings. Two trials to a row.
{
  const shown = ['Meditations', 'Dune', 'Crime and Punishment', 'Beloved']
    .map(title => trials.findLast(t => t.title === title));
  const PAIR = 2 * ART_W + GAP;
  const parts = shown.flatMap((t, n) => {
    const x = EDGE + (n % 2) * (PAIR + 2 * GAP);
    const y = EDGE + Math.floor(n / 2) * (ART_H + LABEL + GAP);
    return [
      cell(x, y, { title: t.title, design: t.versions[0], note: `FIRST DRAFT: ${t.versions[0].concept}` }),
      cell(x + ART_W + GAP, y, { title: '', design: t.versions[t.kept - 1], note: `KEPT: ${t.versions[t.kept - 1].concept}` }),
    ];
  });
  write('bookmark-looks.png', 2 * EDGE + 2 * PAIR + 2 * GAP, 2 * EDGE + 2 * (ART_H + LABEL) + GAP, parts);
}
