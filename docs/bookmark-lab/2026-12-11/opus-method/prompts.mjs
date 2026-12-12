// The slip's own words for each step, taken from plugins/bookmark.js as it
// is on main (after PR 52), with one change: the artwork's brief is the one
// from before PR 50, without the rule that each direction starts from one
// particular thing in the book. That brief made the samples.
//
//   node prompts.mjs <step> [args]   writes prompt-<name>.txt in the run folder
//
// Steps: write | pick | revise <id> | judge <best> <rival> | head <id> | headjudge <id> <h...>
// The run's record is state.json: { pieces: { id: { word, idea } }, verdict }.
import fs from 'node:fs';
import path from 'node:path';

const root = '<repo>';
const here = path.dirname(new URL(import.meta.url).pathname);
const src = fs.readFileSync(`${root}/plugins/bookmark.js`, 'utf8');
const { BRIEF: BRIEF_NOW, HEAD_BRIEF: HEAD_BRIEF_NOW } = await import(`${root}/plugins/bookmark.js`);
const { GUIDE, guide } = await import(`${root}/plugins/bookmark-kit.js`);
const { HEAD_H, MAX_PROGRAM } = await import(`${root}/plugins/bookmark-draw.js`);

// A template constant of the slip, filled in.
const grab = (name) => {
  const start = src.indexOf(`const ${name} = \``);
  if (start < 0) throw new Error(`no ${name}`);
  const body = src.slice(start + `const ${name} = \``.length, src.indexOf('`;\n', start));
  return new Function('GUIDE', 'guide', 'HEAD_H', 'MAX_PROGRAM', `return \`${body}\`;`)(GUIDE, guide, HEAD_H, MAX_PROGRAM);
};
const SOURCE_RULE = `- Start each direction from one particular thing in this book: a scene, an
  object, a place, an act, a number, a sentence. Name it as the source. A
  picture that could be moved to another book without loss has no source.
`;
if (!BRIEF_NOW.includes(SOURCE_RULE)) throw new Error('the source rule moved');
// The owner's note, added after the directions were begun: strokes may
// change width.
const RANGE = `  paper.\n- No house style.`;
const STROKE = `  paper.\n- A line need not keep one width. Where lines curve or wind, a stroke may
  swell, taper and thin as a hand would, and be expressive.\n- No house style.`;
const stroked = brief => { if (!brief.includes(RANGE)) throw new Error('JUDGMENT moved'); return brief.replace(RANGE, STROKE); };
const BRIEF = stroked(BRIEF_NOW.replace(SOURCE_RULE, ''));
const HEAD_BRIEF = stroked(HEAD_BRIEF_NOW);
const [, OBJECT, , , JUDGMENT, MATERIAL] = BRIEF.split('\n\n');
const MEDIUM = grab('MEDIUM');
const HEAD_MEDIUM = grab('HEAD_MEDIUM');
const DIRECTOR = grab('DIRECTOR');
const HEAD_DIRECTOR = grab('HEAD_DIRECTOR');
const book = 'The book: "Crime and Punishment" by Fyodor Dostoevsky.';

const state = fs.existsSync(`${here}/run/state.json`) ? JSON.parse(fs.readFileSync(`${here}/run/state.json`, 'utf8')) : { pieces: {} };
const program = id => fs.readFileSync(`${here}/run/${id}.js`, 'utf8');
const p = id => state.pieces[id];

const [step, ...args] = process.argv.slice(2);
let text;
if (step === 'write') {
  text = [BRIEF, MEDIUM, book, 'Make three directions for the artwork that differ in kind, each as a finished program.'];
} else if (step === 'pick') {
  const ids = args;
  text = [
    DIRECTOR, OBJECT, JUDGMENT, MATERIAL, book,
    `${ids.length} pictures follow, in order: proposals 1 to ${ids.length} for this book's artwork. Each shows the field at two pixels to a dot.`,
    `The word printed with each, in order: ${ids.map(id => p(id).word).join(', ')}. The word is on the back of the bookmark.`,
    'Say in a sentence what is weak in each. Then choose the strongest.',
  ];
} else if (step === 'revise') {
  const [id] = args;
  text = [
    BRIEF, MEDIUM, book,
    `This is your program for the piece ${p(id).word} (${p(id).idea}):\n\n${program(id)}`,
    'The picture is what it draws: the front, at two pixels to a dot.',
    `The art director, who saw only the picture and the book's title, says:\nWhat is weak: ${state.verdict.weak}\nWhat to change: ${state.verdict.change}`,
    'Revise the program to answer the art director. Change it as deeply as it needs, and keep what is strong. If the objection is to the idea and not to the drawing, replace the idea: start from another particular thing in the book, and give a new word and the new idea. If not, give the word and the idea as they are. Return the whole program.',
  ];
} else if (step === 'judge') {
  const [best, rival] = args;
  text = [
    DIRECTOR, OBJECT, JUDGMENT, MATERIAL, book,
    `Two pictures follow, each the field at two pixels to a dot. Picture 1 is the piece as it was. Picture 2 is the designer's revision, made to answer what you said of picture 1:\nWhat is weak: ${state.verdict.weak}\nWhat to change: ${state.verdict.change}`,
    `The word printed with picture 1 is ${p(best).word}. ${p(rival).word === p(best).word ? 'Picture 2 keeps it.' : `The designer replaced the idea: the word with picture 2 is ${p(rival).word}.`}`,
    'Say in a sentence what is weak in each. Then choose the one to print.',
  ];
} else if (step === 'head') {
  const [id] = args;
  const front = state.place.front;
  const back = state.place.back;
  text = [
    HEAD_BRIEF, HEAD_MEDIUM, book,
    `The piece is ${p(id).word} (${p(id).idea}). The first picture is the piece: its field, at two pixels to a dot. This program draws it:\n\n${program(id)}`,
    `On the front, the piece's field begins ${front - 56} rows under the foot of the head's strip, between the same left and right edges. The title and the author are printed in the room between them. In the piece's frame the head is the ${HEAD_H} rows from y = ${-front} on the front, and from y = ${-back} on the back.`,
    'Make the head for this piece, as a finished program.',
  ];
} else if (step === 'headjudge') {
  const [id, ...heads] = args;
  text = [
    HEAD_DIRECTOR, book,
    `${heads.length + 1} pictures follow. The first is the piece, its field at two pixels to a dot. The word printed with it is ${p(id).word}. ${heads.length === 1 ? 'The second is the head, at four pixels to a dot. It is new.' : `Then come ${heads.length} heads for it, at four pixels to a dot: head 1 is the first made, head 2 a revision of it made to answer what you said of head 1:\nWhat is weak: ${state.headVerdict.weak}\nWhat to change: ${state.headVerdict.change}`}`,
    heads.length === 1 ? 'Say what is weak in the head, and the one change that would do most to lift it.' : 'Say in a sentence what is weak in each head. Then choose the one to print.',
  ];
} else {
  throw new Error('step?');
}
const name = [step, ...args].join('-');
fs.writeFileSync(`${here}/run/prompt-${name}.txt`, `${text.filter(Boolean).join('\n\n')}\n`);
console.log(`run/prompt-${name}.txt`);
