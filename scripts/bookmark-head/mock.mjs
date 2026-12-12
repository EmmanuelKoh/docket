// Mock-ups made by hand, not by a model, to test a direction for the head:
// the top 7 mm of the front, which is all that shows on a closed book.
// The artwork has the whole face; the title and the author lie over it on
// a cleared plate; the head is a second, small picture that answers the
// piece. In three of the six the piece goes on above the title. In the
// other three the head is something at the piece's other end: the burnt
// stick that made the marks, a door open a crack on the dark landing, the
// rain. Run: node scripts/bookmark-head/mock.mjs (pictures go to
// data/bookmark-head/). mock-fronts.png and mock-tips.png beside this file
// are the pictures the owner called "much better".
//
// Work in progress. Programs here run with node:vm, not in the slip's
// sandbox: they are this file's own.
import fs from 'node:fs';
import vm from 'node:vm';
import { PNG } from 'pngjs';
import { Resvg } from '@resvg/resvg-js';
import { renderToEscpos } from '../../render/render-core.js';
import { draw } from '../../plugins/bookmark-draw.js';
import { KIT, KIT_NAMES } from '../../plugins/bookmark-kit.js';
import { bookmarkData } from '../../plugins/bookmark.js';
// Pictures go to data/, which git ignores.
const out = new URL('../../data/bookmark-head/', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const [ref] = JSON.parse(fs.readFileSync(new URL('../../reference/bookmark-templates.json', import.meta.url), 'utf8'));
const trials = JSON.parse(fs.readFileSync(new URL('../bookmark-examples.json', import.meta.url), 'utf8'));
const W = 248, TALL = 944, HEAD = 56;

// A program on the whole face: the kit at 248 by 944, with `plate` (the
// rows the text covers) and `head` (the rows that show on a closed book).
function tall(code, plate) {
  const ctx = vm.createContext({});
  vm.runInContext(KIT, ctx);
  const data = vm.runInContext(`(function () { var kit = makeKit(${W}, ${TALL}, 20261211, false); (function (${KIT_NAMES.join(',')}, plate, head) { "use strict";\n${code}\n}).apply(null, [${KIT_NAMES.map(n => `kit.api.${n}`).join(',')}, ${JSON.stringify(plate)}, ${HEAD}]); return kit.api; })()`, ctx, { timeout: 20000 });
  const dots = new Uint8Array(W * TALL);
  for (let y = 0; y < TALL; y++) for (let x = 0; x < W; x++) dots[y * W + x] = data.get(x, y) ? 1 : 0;
  return dots;
}
function titleLines(title, size) {
  const width = (s) => [...s].reduce((sum, ch) => sum + (ch === ' ' ? 0.32 : /[A-Z0-9]/.test(ch) ? 0.76 : 0.62) * size, 0);
  let lines = 1, used = 0;
  for (const w of title.split(/\s+/).filter(Boolean)) { const next = used ? used + width(` ${w}`) : width(w); if (next > 248) { lines += 1; used = width(w); } else used = next; }
  return lines;
}
const png = (dots, h, flip) => { const p = new PNG({ width: W, height: h }); for (let i = 0; i < W * h; i++) { const v = dots[flip ? W * h - 1 - i : i] ? 0 : 255; p.data[i * 4] = p.data[i * 4 + 1] = p.data[i * 4 + 2] = v; p.data[i * 4 + 3] = 255; } return `data:image/png;base64,${PNG.sync.write(p).toString('base64')}`; };

// ---- the six heads ----
const pieces = [
  { trial: 0, how: '', head: `
    // Close on the hand's work: the burnt stick that made the marks, large,
    // lying across the strip and cut off by its edge, on its own dust.
    const ax = 66, ay = 45, bx = 276, by = 13;                 // the stick's axis, tip to far end
    const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len, nx = -uy, ny = ux;
    const half = (s) => (s < 0.1 ? 3.5 + 55 * s : 9 + 4 * Math.min(1, (s - 0.1) * 2)) + 1.1 * noise(s * 9, 3);
    const at = (s, o) => [ax + ux * len * s + nx * o, ay + uy * len * s + ny * o];
    // the dust it left, under and behind the tip
    tone((x, y) => {
      const dx = x - 44, dy = y - 46;
      return 0.42 * Math.exp(-(dx * dx) / 1700 - (dy * dy) / 90) * (0.6 + 0.4 * noise(x / 5, y / 5));
    }, 1);
    // its shadow on the board
    tone((x, y) => {
      const s = ((x - ax) * ux + (y - ay) * uy) / len, o = (x - ax) * nx + (y - ay) * ny;
      return s > 0.02 && o > half(s) - 1 && o < half(s) + 6 ? 0.45 : 0;
    }, 1);
    const top = [], under = [];
    for (let s = 0; s <= 1.0001; s += 0.01) { top.push(at(s, -half(s))); under.push(at(s, half(s))); }
    fill([...top, ...under.reverse()]);
    // the light along its upper edge, and the breaks in it
    ink(false);
    for (let s = 0.14; s < 0.98; s += 0.012) if (noise(s * 14, 8) > -0.35) dot(...at(s, -half(s) * 0.55));
    ink(true);
` },
  { trial: 1, how: '', all: `
    // the strands come down from above the fold; the text lies over them
    const cx = 150, tipY = 610, dropY = 800, N = 50;
    const sm = (s) => s * s * (3 - 2 * s);
    for (let i = 0; i < N; i++) {
      const x0 = -46 + ((W + 70) * (i + 0.5)) / N, pts = [];
      for (let s = 0; s <= 1.0001; s += 0.003) {
        const y = s * tipY, e = sm(Math.pow(s, 1.3));
        pts.push([x0 + (cx - x0) * e + 34 * Math.sin(Math.PI * Math.pow(s, 0.8)) * (1 - e) + (1 - e) * 10 * noise(i * 0.15, y / 150), y]);
      }
      path(pts, 2);
    }
    const d = [];
    for (let k = 0; k <= 40; k++) { const t = (k / 40) * Math.PI * 2; let y = dropY - 10 * Math.cos(t); if (Math.cos(t) > 0) y -= 8 * Math.pow(Math.cos(t), 3); d.push([cx + 10 * Math.sin(t), y]); }
    fill(d);` },
  { trial: 2, how: '', head: `
    // The landing at the top of the stairs: dark, and one door open a
    // crack, with the light of the room laid along the wall beside it.
    rect(0, 0, W, 51);
    ink(false);
    const gap = (y) => 5 + y * 0.05;                            // the crack, a little wider lower down
    for (let y = 0; y < 51; y++) rect(158, y, gap(y), 1);
    // light on the jamb and the wall, falling off away from the door
    tone((x, y) => {
      if (y >= 51 || x >= 158) return 0;
      const d = 158 - x;
      return 0.5 * Math.exp(-d / 26) * (0.75 + 0.25 * noise(x / 6, y / 9));
    }, 1);
    // the door's own edge and one panel of it
    rect(166 + 2, 0, 1, 51);
    path([[188, 51], [188, 12], [236, 12], [236, 51]], 1);
    ink(true);` },
  { trial: 3, how: '', head: `
    // The rain over Macondo: years of it, slanting, in gusts.
    const fall = 0.36;                                         // how far a drop moves sideways as it falls
    for (let gy = -1; gy < 5; gy++) for (let gx = 0; gx < 32; gx++) {
      const x = gx * 8.5 + (gy % 2 ? 4 : 0) + (rand() - 0.5) * 5, y = gy * 13 + (rand() - 0.5) * 9;
      const gust = 0.5 + 0.5 * noise(x / 80, y / 40 + 3);      // heavy here, thin there
      if (rand() > 0.25 + 0.75 * gust) continue;
      const l = 7 + 13 * gust + 5 * rand();
      line(x, y, x - l * fall, y + l, gust > 0.72 && rand() < 0.4 ? 3 : 2);
    }` },
  { trial: 4, how: '', all: `
    // the swell comes in from above the fold; the rock stands at the foot
    const S = H - 640;
    const L = [[140, 312], [122, 338], [116, 380], [97, 414], [92, 470], [72, 528], [66, 590], [50, 650]].map(([x, y]) => [x, y + S]);
    const R = [[166, 300], [176, 332], [170, 374], [184, 418], [188, 472], [196, 540], [208, 600], [218, 650]].map(([x, y]) => [x, y + S]);
    const edge = (E, y) => { if (y <= E[0][1]) return E[0][0]; for (let i = 1; i < E.length; i++) if (y <= E[i][1]) { const [x0, y0] = E[i - 1], [x1, y1] = E[i]; return x0 + ((x1 - x0) * (y - y0)) / (y1 - y0); } return E[E.length - 1][0]; };
    const topY = 300 + S, rows = [];
    for (let y = topY; y < H + 20; y += 3) rows.push([y, edge(L, y), edge(R, y)]);
    const G = 4, gw = Math.ceil(W / G) + 2, gh = Math.ceil(H / G) + 2, D = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { let best = 1e9; for (const [yy, p, q] of rows) { const dx = i * G < p ? p - i * G : i * G > q ? i * G - q : 0, dy = yy - j * G; best = Math.min(best, dx * dx + dy * dy); } D[j * gw + i] = Math.sqrt(best); }
    const dAt = (x, y) => { const i = Math.floor(x / G), j = Math.floor(y / G), fx = x / G - i, fy = y / G - j; return (D[j * gw + i] * (1 - fx) + D[j * gw + i + 1] * fx) * (1 - fy) + (D[(j + 1) * gw + i] * (1 - fx) + D[(j + 1) * gw + i + 1] * fx) * fy; };
    const ct = Math.cos(0.32), st = Math.sin(0.32);
    tone((x, y) => {
      const d = dAt(x, y), lee = y > topY + 10 && x > (edge(L, y) + edge(R, y)) / 2;
      const T = y * ct - x * st + 62 * Math.exp(-d / 46) + 5 * noise(x / 40, y / 40), sp = lee ? 24 : 13;
      let on = (((T % sp) + sp) % sp) < 2.2;
      if (lee) return on && d > 8 ? 1 : 0;
      const k = Math.max(0, 1 - d / 34);
      if (k > 0) { if (on && noise(x / 4, y / 4) < k * 1.6 - 0.5) on = false; return Math.max(on ? 1 : 0, 0.34 * k * k * (0.6 + 0.4 * noise(x / 7, y / 7))); }
      return on ? 1 : 0;
    }, 1);
    fill([...L.slice().reverse(), ...R]);` },
  { trial: 5, how: '', all: `
    // the paths roam from above the fold, behind the text, down to the furrows
    const Y0 = 468 + (H - 640), N = 27;
    for (let i = 0; i < N; i++) {
      const xr = 8 + ((W - 16) * i) / (N - 1);
      let x = 14 + rand() * (W - 28), y = 6 + rand() * Math.max(20, Y0 - 140), a = rand() * Math.PI * 2;
      const K = 460 + Math.floor(rand() * 240), pts = [[x, y]];
      for (let k = 0; k < K; k++) {
        const f = k / K; let da = Math.atan2(Y0 - 24 - y, xr - x) - a; da = Math.atan2(Math.sin(da), Math.cos(da));
        a += 0.075 * noise(i * 1.7 + x / 90, y / 90) + da * 0.12 * f * f * f * f;
        if (x < 8 && Math.cos(a) < 0) a = Math.PI - a; if (x > W - 8 && Math.cos(a) > 0) a = Math.PI - a;
        if (y < 4 && Math.sin(a) < 0) a = -a; if (y > Y0 - 24 && Math.sin(a) > 0 && f < 0.9) a = -a;
        x += 3 * Math.cos(a); y += 3 * Math.sin(a); pts.push([x, y]);
      }
      const p0 = [x, y], p1 = [x + 16 * Math.cos(a), y + 16 * Math.sin(a)], p2 = [xr, Y0 - 14], p3 = [xr, Y0];
      for (let j = 1; j <= 20; j++) { const t = j / 20, u = 1 - t; pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]); }
      path(pts, 2); rect(xr - 2, Y0, 4, H - Y0);
    }` },
];

// the template: the artwork under the text, no rule at the head
const RULE = '<div style="display:flex;position:absolute;left:4px;top:52px;width:248px;height:2px;background:#000"></div>';
const TURNED = '<div style="display:flex;position:absolute;left:0;top:0;width:256px;height:1120px;transform:rotate(180deg)">';
let tpl = ref.template.replace(/<img src="\{\{ front_art \}\}"[^>]*\/>/, '');
if (!tpl.includes(TURNED) || !tpl.includes(RULE)) throw new Error('the template is not as expected');
tpl = tpl.replace(TURNED, `<img src="{{ front_tall }}" width="248" height="${TALL}" style="position:absolute;left:4px;top:${1120 - TALL}px;width:248px;height:${TALL}px" />${TURNED}`).replace(RULE, '');

const faces = [];
for (const p of pieces) {
  const t = trials[p.trial];
  const body = await draw(t.versions[t.kept]);
  const data = bookmarkData({ title: t.title, author: t.author, word: t.word, number: 1, front: body, back: body });
  const textEnd = 64 + titleLines(t.title, data.title_size) * data.title_size * 1.16 + 9 + 16 * 1.2;
  const plate = { top: HEAD, bottom: Math.round(textEnd + 12) };
  let dots;
  if (p.all) dots = tall(p.all, plate);
  else {
    dots = tall(p.head, plate);
    const top = Math.round(plate.bottom + Math.max(8, (TALL - plate.bottom - 640) / 2));
    for (let y = 0; y < 640 && top + y < TALL; y++) for (let x = 0; x < W; x++) if (body[y * W + x]) dots[(top + y) * W + x] = 1;
  }
  for (let y = plate.top; y < plate.bottom; y++) for (let x = 0; x < W; x++) dots[y * W + x] = 0;
  const r = await renderToEscpos(tpl, { ...data, front_tall: png(dots, TALL, true) });
  const img = PNG.sync.read(r.preview);
  const crop = (h) => { const f = new PNG({ width: 256, height: h }); for (let y = 0; y < h; y++) for (let x = 0; x < 256; x++) { const v = img.data[((1119 - y) * img.width + 255 - x) * 4]; const o = (y * 256 + x) * 4; f.data[o] = f.data[o + 1] = f.data[o + 2] = v; f.data[o + 3] = 255; } return `data:image/png;base64,${PNG.sync.write(f).toString('base64')}`; };
  faces.push([crop(1000), crop(64), p.how, r.encoding.mode]);
  console.log(t.title, r.encoding.mode, 'plate', plate.top, plate.bottom);
}
{
  // the tips alone, three times enlarged
  const tips = faces.map(([, tip]) => tip);
  const Z = 3, G = 14;
  const svgT = `<svg xmlns="http://www.w3.org/2000/svg" width="${256 * Z + 2 * G}" height="${tips.length * (64 * Z + G) + G}"><rect width="100%" height="100%" fill="#d2d2d2"/>${tips.map((href, n) => `<image x="${G}" y="${G + n * (64 * Z + G)}" width="${256 * Z}" height="${64 * Z}" href="${href}" style="image-rendering:pixelated"/>`).join('')}</svg>`;
  fs.writeFileSync(`${out}mock-tips.png`, new Resvg(svgT).render().asPng());
}
const GAP = 22, TOPM = 34 + 64 + 30;
const parts = [`<text x="${GAP}" y="24" font-family="DejaVu Sans" font-weight="700" font-size="19">On a closed book: the top 8 mm of each front</text>`];
faces.forEach(([face, tip, how], n) => {
  const x = GAP + n * (256 + GAP);
  parts.push(`<image x="${x}" y="34" width="256" height="64" href="${tip}" style="image-rendering:pixelated"/>`);
  parts.push(`<text x="${x}" y="${TOPM - 8}" font-family="DejaVu Sans" font-weight="700" font-size="16">${how}</text>`);
  parts.push(`<image x="${x}" y="${TOPM}" width="256" height="1000" href="${face}" style="image-rendering:pixelated"/>`);
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${GAP + faces.length * (256 + GAP)}" height="${TOPM + 1000 + GAP}"><rect width="100%" height="100%" fill="#d2d2d2"/>${parts.join('')}</svg>`;
fs.writeFileSync(`${out}mock-fronts.png`, new Resvg(svg, { fitTo: { mode: 'zoom', value: 0.8 }, font: { fontFiles: [new URL('../../render/fonts/DejaVuSans-Bold.ttf', import.meta.url).pathname], loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' } }).render().asPng());
console.log('wrote mock-fronts.png');
