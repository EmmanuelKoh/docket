// Builder for reference/bookmark-templates.json: the Bookmark template and
// its sample data, whose artwork the bookmark module's sample program
// draws. Run: node scripts/build-bookmark-template.mjs
//
// The print is one strip, 576 dots wide and 2368 rows long. Only its left
// half is printed: the front face upside down at the head, the back face
// below it, then the tab. The right half stays blank and folds inside.
// The front carries the title and the author over the artwork; the back
// carries the word, the artwork again and the title at its foot.
import fs from 'node:fs';
import { sampleData } from '../plugins/bookmark.js';

const FACE = 1120; // rows in a face (140 mm)
const dashes = (left, top, count) => `{% for i in (1..${count}) %}<div style="display:flex;position:absolute;left:{{ i | minus: 1 | times: 16 | plus: ${left} }}px;top:${top}px;width:8px;height:2px;background:#000"></div>{% endfor %}`;
// Small text. At 14 to 16 px the regular weight comes out one dot thick with
// broken strokes, which reads too light on the paper. Drawing it twice, the
// second time half a dot over, fills the strokes: about 1.3 times the ink,
// lighter than bold. (A whole dot over is about 1.5 times; nothing lies
// between, because a stroke is a whole number of dots.)
const SMALL = 'text-shadow:0.5px 0 0 #000';

// The head of a face: the code for the title at the right, over a rule.
const head = `<div style="display:flex;position:absolute;left:0;top:22px;width:256px;justify-content:flex-end;align-items:flex-end;font-family:Mono">
      <div style="display:flex;font-size:15px;${SMALL}">{{ short }}</div>
    </div>
    <div style="display:flex;position:absolute;left:0;top:52px;width:256px;height:2px;background:#000"></div>`;

const template = `<div style="display:flex;position:relative;width:576px;height:${2 * FACE + 128}px;background:#fff;color:#000;font-family:Sans">
  <div style="display:flex;position:absolute;left:0;top:0;width:288px;height:2px;background:#000"></div>
  <div style="display:flex;position:absolute;left:287px;top:0;width:2px;height:14px;background:#000"></div>
  <div style="display:flex;position:absolute;left:287px;top:${2 * FACE - 14}px;width:2px;height:14px;background:#000"></div>

  <div style="display:flex;position:absolute;left:0;top:0;width:256px;height:${FACE}px;transform:rotate(180deg)">
    ${head}
    <div style="display:flex;flex-direction:column;position:absolute;left:0;top:64px;width:256px">
      <div style="display:flex;width:256px;font-family:Serif;font-size:{{ title_size }}px;line-height:1.16">{{ title }}</div>
      {% if author != blank %}<div style="display:flex;width:256px;font-size:16px;line-height:1.2;margin-top:9px;${SMALL}">{{ author }}</div>{% endif %}
    </div>
    <div style="display:flex;position:absolute;left:0;top:961px;width:256px;height:2px;background:#000"></div>
    <div style="display:flex;position:absolute;left:36px;top:1047px;width:184px;height:3px;background:#000"></div>
    <div style="display:flex;position:absolute;left:35px;top:1042px;width:2px;height:12px;background:#000"></div>
    <div style="display:flex;position:absolute;left:219px;top:1042px;width:2px;height:12px;background:#000"></div>
  </div>
  <img src="{{ front_art }}" width="248" height="640" style="position:absolute;left:4px;top:${FACE - 934}px;width:248px;height:640px" />

  ${dashes(0, FACE - 1, 18)}

  <div style="display:flex;position:absolute;left:0;top:${FACE}px;width:256px;height:${FACE}px">
    ${head}
    <div style="display:flex;position:absolute;left:0;top:66px;font-size:{{ concept_size }}px;font-weight:700">{{ concept }}</div>
    <div style="display:flex;position:absolute;left:0;top:104px;font-family:Mono;font-size:15px;${SMALL}">VERSO</div>
    <img src="{{ back_art }}" width="248" height="640" style="position:absolute;left:4px;top:294px;width:248px;height:640px" />
    <div style="display:flex;position:absolute;left:0;top:961px;width:256px;height:2px;background:#000"></div>
    <div style="display:flex;position:absolute;left:0;top:974px;width:256px;justify-content:center;text-align:center;font-size:14px;${SMALL}">{{ title }}</div>
  </div>

  <div style="display:flex;position:absolute;left:0;top:${2 * FACE - 1}px;width:40px;height:3px;background:#000"></div>
  <div style="display:flex;position:absolute;left:216px;top:${2 * FACE - 1}px;width:72px;height:3px;background:#000"></div>
  ${dashes(40, 2 * FACE - 1, 11)}
  <svg width="288" height="128" viewBox="0 0 288 128" style="position:absolute;left:0;top:${2 * FACE}px"><path d="M41 0V113L57 127H199L215 113V0" fill="none" stroke="#000" stroke-width="2"/></svg>
  <div style="display:flex;position:absolute;left:40px;top:${2 * FACE + 30}px;width:176px;height:30px;align-items:center;justify-content:center;font-family:Mono;font-size:15px;${SMALL};transform:rotate(180deg)">{{ short }}</div>
</div>`;

const data = await sampleData();

const out = [{ name: 'Folded Bookmark', template, data }];
fs.writeFileSync(new URL('../reference/bookmark-templates.json', import.meta.url), `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote reference/bookmark-templates.json (template ${template.length} chars)`);
