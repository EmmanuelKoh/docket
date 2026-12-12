// node demo.mjs <program.js> <out.png> [h] : draws a program with lib2's tools on a 248 by h field (300) at 2 px a dot.
import fs from 'node:fs';
import vm from 'node:vm';
import pngjs from '<repo>/node_modules/pngjs/lib/png.js';
import { KIT, KIT_NAMES } from '<repo>/plugins/bookmark-kit.js';
const { PNG } = pngjs;
const [file, out, hh] = process.argv.slice(2);
const W = 248, H = Number(hh || 300), Z = 2;
const code = `${fs.readFileSync(new URL('./lib2.js', import.meta.url), 'utf8')}\n${fs.readFileSync(file, 'utf8')}`;
const ctx = vm.createContext({});
vm.runInContext(KIT, ctx);
const api = vm.runInContext(`(function () { var kit = makeKit(${W}, ${H}, 20261211, false); (function (${KIT_NAMES.join(',')}, plate, head) { "use strict";\n${code}\n}).apply(null, [${KIT_NAMES.map(n => `kit.api.${n}`).join(',')}, {top: 0, bottom: 0}, 0]); return kit.api; })()`, ctx, { timeout: 6000 });
const p = new PNG({ width: W * Z, height: H * Z });
for (let y = 0; y < H * Z; y++) for (let x = 0; x < W * Z; x++) { const v = api.get(Math.floor(x / Z), Math.floor(y / Z)) ? 0 : 255; const o = (y * W * Z + x) * 4; p.data[o] = p.data[o + 1] = p.data[o + 2] = v; p.data[o + 3] = 255; }
fs.writeFileSync(out, PNG.sync.write(p));
