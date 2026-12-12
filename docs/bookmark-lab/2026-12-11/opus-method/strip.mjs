// node strip.mjs <out.png> "<label>=<picture.png>" ...
// Lays pictures side by side at their own size, each under its label, on grey.
import fs from 'node:fs';

const root = '<repo>';
const { Resvg } = await import(`${root}/node_modules/@resvg/resvg-js/index.js`);
const { PNG } = (await import(`${root}/node_modules/pngjs/lib/png.js`)).default;
const [out, ...items] = process.argv.slice(2);
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
let x = 20;
let tall = 0;
let body = '';
for (const item of items) {
  const at = item.lastIndexOf('=');
  const label = item.slice(0, at);
  const file = item.slice(at + 1);
  const buf = fs.readFileSync(file);
  const { width, height } = PNG.sync.read(buf);
  const lines = label.split('|');
  lines.forEach((l, n) => { body += `<text x="${x}" y="${24 + n * 18}" font-family="DejaVu Sans" font-size="14">${esc(l)}</text>`; });
  body += `<image x="${x}" y="64" width="${width}" height="${height}" href="data:image/png;base64,${buf.toString('base64')}" style="image-rendering:pixelated"/>`;
  x += Math.max(width, 150) + 24;
  tall = Math.max(tall, height);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${x}" height="${tall + 84}"><rect width="100%" height="100%" fill="#d2d2d2"/>${body}</svg>`;
fs.writeFileSync(out, new Resvg(svg, { font: { fontFiles: [`${root}/render/fonts/DejaVuSans.ttf`], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng());
console.log(out);
