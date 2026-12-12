// node sheet.mjs <out.png> <a.png> <b.png> ...  : whole fronts side by side, lettered, each with its tip above it.
import fs from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
const [out, ...files] = process.argv.slice(2);
const font = new URL('../../render/fonts/DejaVuSans-Bold.ttf', import.meta.url).pathname;
const b64 = (f) => `data:image/png;base64,${fs.readFileSync(f).toString('base64')}`;
const GAP = 30, parts = [];
files.forEach((f, n) => {
  const x = GAP + n * (256 + GAP);
  parts.push(`<text x="${x}" y="30" font-family="DejaVu Sans" font-weight="700" font-size="24">${String.fromCharCode(65 + n)}</text>`);
  parts.push(`<image x="${x}" y="44" width="256" height="64" href="${b64(f.replace(/\.png$/, '-tip.png'))}" style="image-rendering:pixelated"/>`);
  parts.push(`<image x="${x}" y="128" width="256" height="1000" href="${b64(f)}" style="image-rendering:pixelated"/>`);
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${GAP + files.length * (256 + GAP)}" height="1150"><rect width="100%" height="100%" fill="#d2d2d2"/>${parts.join('')}</svg>`;
fs.writeFileSync(out, new Resvg(svg, { font: { fontFiles: [font], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng());
console.log(`wrote ${out} (above each front: its top 8 mm at real dots)`);
