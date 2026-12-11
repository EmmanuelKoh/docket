// node tips.mjs <out.png> <a.png> <b.png> ...  : the top 8 mm of each front, three times real size, lettered, one under the other.
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
const [out, ...files] = process.argv.slice(2);
const font = new URL('../../render/fonts/DejaVuSans-Bold.ttf', import.meta.url).pathname;
const b64 = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
const GAP = 24, ROW = 192 + GAP, parts = [];
files.forEach((f, n) => {
  const y = GAP + n * ROW;
  parts.push(`<text x="${GAP}" y="${y + 108}" font-family="DejaVu Sans" font-weight="700" font-size="28">${String.fromCharCode(65 + n)}</text>`);
  parts.push(`<image x="${GAP + 44}" y="${y}" width="768" height="192" href="${b64(f.replace(/\.png$/, '-tip.png'))}" style="image-rendering:pixelated"/>`);
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${GAP * 2 + 44 + 768}" height="${GAP + files.length * ROW}"><rect width="100%" height="100%" fill="#d2d2d2"/>${parts.join('')}</svg>`;
fs.writeFileSync(out, new Resvg(svg, { font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng());
console.log(`wrote ${out} (each strip: a front's top 8 mm, three times real size)`);
