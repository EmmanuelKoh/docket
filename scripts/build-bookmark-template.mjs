// Builder for reference/bookmark-templates.json: the Bookmark template and
// its sample data, whose artwork the bookmark module's sample program
// draws. Run: node scripts/build-bookmark-template.mjs
//
// The print is one strip, 576 dots wide and 2368 rows long. Only its left
// half is printed: the front face upside down at the head, the back face
// below it, then the tab. The right half stays blank and folds inside.
// The front carries the title and the author over the artwork; the back
// carries the word, the artwork again and the title at its foot. Each face
// starts at the fold with its head, a strip of artwork that is all that
// shows while the book is closed. A face with no head has a rule there.
// A rule stands at the foot of each face. The code for the title is on
// the tab only.
import fs from 'node:fs';
import { FACE as F, sampleData } from '../plugins/bookmark.js';

const FACE = F.rows; // rows in a face (140 mm)
const dashes = (left, top, count) => `{% for i in (1..${count}) %}<div style="display:flex;position:absolute;left:{{ i | minus: 1 | times: 16 | plus: ${left} }}px;top:${top}px;width:8px;height:2px;background:#000"></div>{% endfor %}`;
// Small text. At 14 to 16 px the regular weight comes out one dot thick with
// broken strokes, which reads too light on the paper. Drawing it twice, the
// second time half a dot over, fills the strokes: about 1.3 times the ink,
// lighter than bold. (A whole dot over is about 1.5 times; nothing lies
// between, because a stroke is a whole number of dots.)
const SMALL = 'text-shadow:0.5px 0 0 #000';

// A rule across a face, on the edges of the artwork's field.
const rule = top => `<div style="display:flex;position:absolute;left:${F.edge}px;top:${top}px;width:${F.wide}px;height:2px;background:#000"></div>`;

// The head of a face: its strip of artwork from the fold when the data has
// one (bookmarkData), else the rule. `top` is the strip's top in the print.
const head = (name, top) => `{% if ${name} != blank %}<img src="{{ ${name} }}" width="${F.wide}" height="${F.head}" style="position:absolute;left:${F.edge}px;top:${top}px;width:${F.wide}px;height:${F.head}px" />{% endif %}`;
const headRule = name => `{% if ${name} == blank %}${rule(F.rule)}{% endif %}`;

// The artwork has no fixed place: the data gives its top on each face
// (bookmarkData), and data from before it did puts it where it used to be.
const template = `<div style="display:flex;position:relative;width:576px;height:${2 * FACE + 128}px;background:#fff;color:#000;font-family:Sans">
  <div style="display:flex;position:absolute;left:0;top:0;width:288px;height:2px;background:#000"></div>
  <div style="display:flex;position:absolute;left:287px;top:0;width:2px;height:14px;background:#000"></div>
  <div style="display:flex;position:absolute;left:287px;top:${2 * FACE - 14}px;width:2px;height:14px;background:#000"></div>

  <div style="display:flex;position:absolute;left:0;top:0;width:256px;height:${FACE}px;transform:rotate(180deg)">
    ${headRule('front_head')}
    <div style="display:flex;flex-direction:column;position:absolute;left:${F.edge}px;top:${F.text}px;width:${F.wide}px">
      <div style="display:flex;width:${F.wide}px;font-family:Serif;font-size:{{ title_size }}px;line-height:1.16">{{ title }}</div>
      {% if author != blank %}<div style="display:flex;width:${F.wide}px;font-size:16px;line-height:1.2;margin-top:9px;${SMALL}">{{ author }}</div>{% endif %}
    </div>
    ${rule(F.foot)}
    <div style="display:flex;position:absolute;left:36px;top:1047px;width:184px;height:3px;background:#000"></div>
    <div style="display:flex;position:absolute;left:35px;top:1042px;width:2px;height:12px;background:#000"></div>
    <div style="display:flex;position:absolute;left:219px;top:1042px;width:2px;height:12px;background:#000"></div>
  </div>
  <img src="{{ front_art }}" width="248" height="640" style="position:absolute;left:${F.edge}px;top:{{ front_top | default: ${FACE - 934} }}px;width:248px;height:640px" />
  ${head('front_head', FACE - F.head)}

  ${dashes(0, FACE - 1, 18)}

  <div style="display:flex;position:absolute;left:0;top:${FACE}px;width:256px;height:${FACE}px">
    ${headRule('back_head')}
    ${head('back_head', 0)}
    <div style="display:flex;position:absolute;left:${F.edge}px;top:${F.text}px;font-size:{{ concept_size }}px;font-weight:700">{{ concept }}</div>
    <img src="{{ back_art }}" width="248" height="640" style="position:absolute;left:${F.edge}px;top:{{ back_top | default: 294 }}px;width:248px;height:640px" />
    ${rule(F.foot)}
    <div style="display:flex;position:absolute;left:${F.edge}px;top:974px;width:${F.wide}px;justify-content:center;text-align:center;font-size:14px;${SMALL}">{{ title }}</div>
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
