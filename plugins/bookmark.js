// plugins/bookmark.js — a bookmark for the book you name, as a plugin.
//
// It works on request, in two steps, from its Slips page: no schedule, no
// messages.
// - Generate (slips.prepare -> prepare): reads the title, author and
//   direction from config and has the LLM (through ctx.llm) make the
//   artwork for that book. The strip becomes the stored sample of the
//   slip's template, so the slip's preview shows it. Each press makes a new
//   piece; pressing again for the same book asks for other directions.
// - Print (slips.run -> run): prints the template with that stored sample.
//   What the preview shows is what prints. No LLM call.
//
// The model makes the artwork by writing a program that draws it dot by
// dot (plugins/bookmark-kit.js is the kit it draws with). The program runs
// in a sandbox that can reach nothing (plugins/bookmark-draw.js). The brief
// below gives the model principles of judgment and the facts of the paper.
// It sets no style: a brief that asked for restraint in a medium of thin
// lines got twelve polite drawings that looked alike.
//
// Generate is a designer and an art director, played by the same model in
// separate calls:
//   write   the designer makes three directions that differ in kind, each
//           a finished program
//   pick    the art director sees only the book's title and the three
//           pictures, chooses one, and says what is weak in it
//   revise  the designer answers that with a new program. This always
//           happens once: a first proposal is not printed unrevised,
//           whatever the art director thought of it.
//   judge   the art director sees the piece and its revision and chooses;
//           if it is still not good, revise and judge once more
// A revision whose program does not run goes back to the designer once,
// with the fault, before the round is given up. What could not be drawn
// or made is said on the slip's page, not only in the log.
//   head    the designer makes the head for the piece that was kept: the
//           strip at the top of each face, which is all that shows while
//           the book is closed. It is a second program, on its own small
//           field, so the head and the artwork can each be changed
//           without the other.
// A revision or a head whose program does not run goes back to the
// designer once, with the fault, before it is given up. What could not be
// drawn or made is said on the slip's page, not only in the log.
// The art director never reads the designer's notes, so a piece cannot
// pass on its explanation. Its last verdict goes on the status line: when
// it has doubts, the owner knows to generate again or to refine.
//
// Every direction, revision and head that drew is kept as a version: the
// slip's page lists them (choices) and the owner can put any artwork and
// any head on show (choose), whatever the art director preferred. The
// versions of the last three Generates for the same book stay.
//
// Refine (slips.prepare with a request) is the owner's own round: a small
// step on the artwork or the head on show, to what the art director said
// of it and to the owner's note when there is one. The idea stays. The
// result is one more version, put on show. Then the art director says
// what is weak in it. That is two calls, and three when the program has
// to be mended.
//
// The route that runs this has 60 seconds and an LLM call may take 45 of
// them, so each request does one stage (slips.prepare's `more` has the
// page call again). Drawing is cheap and is fitted in around the call. A
// Generate is five to seven calls, and up to ten when a revision and the
// head have to be mended.
//
// The front carries the head, then the title and the author over the
// artwork. The back carries the head, the word and the artwork again.
//
// The strip folds twice: down its length (the right half is blank and ends
// up inside), then across at the dashed line. The front is printed upside
// down at the head of the strip so both faces read upright from the fold.
// The tab at the foot wraps around the front and tucks into its slit.
//
// Config (editable from the Slips page):
//   title        the book's title
//   author       its author (optional)
//   direction    what you want of the piece, in your words (optional)
//   geminiModel  the model that designs, chosen from a list. A model the
//                key cannot use (no such model, no access, no quota left)
//                is passed over for the account's default model. A value
//                saved before there was a list may name several models,
//                with commas between: they are tried in order.
//   thinking     how much the designer thinks before it answers: low,
//                medium or high. Thinking is billed as output and is most
//                of what a Generate costs. The art director and the head
//                think at low. With "default" no call names a level and
//                each model thinks as it does by itself, which for a light
//                model is the least and for the strongest is the most.

import { z } from 'zod';
import { escapeHtml } from '../render/escape-html.js';
import { ART_H, draw, HEAD_H, MAX_PROGRAM, measure, mirrored, pack, toPng, turned, unpack } from './bookmark-draw.js';
import { GUIDE, guide } from './bookmark-kit.js';

export const id = 'bookmark';

export const meta = {
  title: 'Bookmark',
  description: 'Designs a bookmark for the book you name and prints it.',
  category: 'reading',
  trigger: 'On request',
};

export const defaults = {
  enabled: true,
  config: { title: '', author: '', direction: '', geminiModel: 'gemini-4-hydrogen', thinking: 'medium' },
};

export const configLabels = { geminiModel: 'gemini model', thinking: 'designer thinking' };
// Settings with a fixed set of values: the slip's page offers them as a
// list. The models are the Gemini models that take a picture and a
// thinking level, the strongest first and the cheapest last.
export const configOptions = {
  geminiModel: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.1-flash-lite'],
  thinking: ['low', 'medium', 'high', 'default'],
};

// Not plain "Bookmark": an owner may already have a template of that name,
// and a slip prints with whatever stored template carries its name.
export const templates = ['Folded Bookmark'];

// ---- the brief ----

const OBJECT = `THE OBJECT
A slip of white thermal paper, 36 mm wide and 140 mm long, printed by a receipt
printer. The top of its front carries the book's title and one word. Below them
is the field for the artwork: 31 mm wide and 80 mm tall. The back carries the
word and the artwork again.
It is held in the hand and seen at reading distance, at its real size. It lives
in a book for weeks. Then someone keeps it or throws it away.`;

const ASKED = `WHAT IS ASKED
A piece of graphic art that belongs to this book. Not decoration, and not an
illustration of the title. An object a reader would keep after the book is
finished.`;

// The rule of the source is the artwork's alone. Without it the designer
// was free to tie a piece to its book in any way at all, and a weaker
// model answered with pictures that could serve any book: the pieces that
// were kept all began from one thing in the text.
const reading = rule => `READING THE BOOK
- Work from the book's substance: what it argues or what happens to its people,
  how it is built, its tensions, its temper, its time and place.
${rule}- Look past the first association of the title and the subject. The whale for
  Moby-Dick is a default, and a default is not a decision. The tie to the book
  may be abstract, literal, symbolic, structural or mathematical. It may be
  plain at once or found slowly. Do not force one.
- An image taken from the text, a thing or a place or a count, can carry the
  book when it holds what the book turns on. When it only names something in
  the book, it is an illustration.
- Give away nothing about how the book ends.
- If you do not know the book, work from its title and author and do not
  pretend.`;
const READING = reading('');
const READING_ART = reading(`- Start each direction from one particular thing in this book: a scene, an
  object, a place, an act, a number, a sentence. Name it as the source. A
  picture that could be moved to another book without loss has no source.
`);

const JUDGMENT = `JUDGMENT
- Find an idea worth making before anything is drawn. Consider directions that
  differ in kind: another idea, another visual language. Not three versions of
  the first thought.
- Decide composition, proportion, rhythm, scale, contrast, density, empty space
  and texture on purpose. Every part needs a reason to be there.
- Neither sparseness nor richness is a virtue. Choose what the idea needs.
- The commonest failure is the polite pattern: even, balanced, pleasant, and
  like a thousand others. It offends no one and no one keeps it. A piece needs
  a reason to be looked at twice: a tension, a surprise, a risk taken.
- Use the whole range the medium has: mass against line, large against small,
  crowded against empty, order against its breaking, solid black against bare
  paper.
- No house style. Two books get the same kind of picture only if they are the
  same kind of book.
- Do not mistake minimalism for sophistication, complexity for craft, or
  symbolism for depth. Do not spend effort on explaining. A strong piece
  survives the removal of its explanation.`;

// The facts of the paper. The artwork's brief and the head's share them all
// but the line about the shape of the field.
const material = shape => `THE MATERIAL
- One ink. A dot is black or white, 8 dots to the millimetre. Grey exists only
  as a texture: stipple, hatching, a field of dots.
- Print runs darker than the screen. A dot texture darker than half tone fuses
  to black. Light textures hold. Solid black prints solid and strong, but a
  field more than 60% black scorches and curls the paper.
- The finest line that prints well is 2 dots wide. A lone dot is faint. A
  white line cut into black needs 3 dots to stay open. Lines packed closer
  than 4 dots, centre to centre, fuse into grey.
${shape}
- The paper is thin and cheap, and the print fades in a few years.`;

const MATERIAL = material(`- The field is tall and narrow, five to two, and small. Judge the piece at
  31 mm wide, not enlarged.`);

const MEDIUM = `THE MEDIUM
You write a program in JavaScript that draws the artwork dot by dot. The
program is a list of statements. It may use the language, Math, and these
and nothing else:
${GUIDE}
There is no text: no letters and no numerals. The program must finish in two
seconds: one or two passes over every dot of the field with light arithmetic,
or about a million steps of a simulation. It may be ${MAX_PROGRAM} characters long.

Program whatever the idea needs: constructions, growth, flow, packing,
tilings, simulations, fields, recursion, chance, hatching, stipple, the plot of
a function, a structure taken from the shape of the book itself. These are
possibilities, not a list to choose from. What is interesting as mathematics
is not thereby good as a picture.

The program runs once for each face, from the same start. Use back to make
the back a counterpart of the front: a variation, a reverse, a later state.
Draw it upright. If the program never reads back, the back is the front
turned top to foot.`;

export const BRIEF = [
  'You make the artwork for a bookmark, for one book.',
  OBJECT, ASKED, READING_ART, JUDGMENT, MATERIAL,
].join('\n\n');

// The head's brief. A trial of an earlier wording, which said only how a
// head looks (fills its strip, is cut by its edges, has mass), got the same
// close crop with a black wedge for six unlike books. This one says first
// what the head is for. The artwork's designer and the art director are
// told nothing of the head: what they read is as it was before there was
// one.
const HEAD_OBJECT = `THE OBJECT
A slip of white thermal paper, 36 mm wide and 140 mm long, printed by a receipt
printer. Its front carries, from the top: the head, a strip 31 mm wide and 7 mm
tall; the book's title and its author; and the piece of artwork, 31 mm wide and
80 mm tall. The back carries the head, one word and the artwork again.
It is held in the hand and seen at reading distance, at its real size. It lives
in a book for weeks. Then someone keeps it or throws it away.`;

const HEAD = `THE HEAD
While the book is closed, the top of the bookmark is all that shows above the
pages: a strip 31 mm wide and 7 mm tall, and often only its top 5 mm. It is
seen every day for weeks. Under it come the title, then the piece.
- The head is a second, small picture that answers the piece. With the book
  open the two are read together, the top and the body of one object. It may
  be the piece going on above the title, as if the title lay over one
  picture. It may be the piece's subject seen from much nearer, or from far
  off. It may be what stands at the other end of what the piece shows: what
  made it, what it leads to, where it is seen from. These are kinds of
  answer, not a list to choose from.
- With the book closed it stands alone, so it must be a picture in its own
  right: something a person can make out and would look at again, with no
  explanation. A strip of texture is not a picture. A slice left over from
  the piece is not a picture.
- It is not an icon, a logo or an emblem: nothing small, centred and alone on
  blank paper. It uses its whole strip from edge to edge, as a view does, and
  the strip's edges may cut what is in it.
- At this size only a few large shapes survive. Give it a mass of black, a
  good share of bare paper, and at most one texture. Keep the black under
  half of the strip.
- Its top 5 mm, the first 40 rows, must hold when the rows under them are
  hidden.
- What it shows must make sense: a thing lies, stands, hangs or casts its
  shadow as it would.`;

const HEAD_MEDIUM = `THE MEDIUM
You write a program in JavaScript that draws the head dot by dot. The program
is a list of statements. It may use the language, Math, and these and nothing
else:
${guide(HEAD_H)}
There is no text: no letters and no numerals. The program must finish in two
seconds. It may be ${MAX_PROGRAM} characters long.

There are two ways to make a head. Answer runs to say which.

A PICTURE OF ITS OWN (runs: false)
The program draws on the head's strip: W by H is 248 by 56, as above. A strip
this small seldom needs a tenth of the length allowed.

THE PIECE RUNNING ON (runs: true)
The head is the piece itself, come up from behind the title. Choose this only
for a piece that has no beginning at its top edge: its lines, its flow or its
texture could as well have come from higher up. A piece that begins inside
its field, as a count, a figure or an object does, does not run on.
The program is then the piece's own program, changed in one way: the forms
that leave the field at its top start higher, so that they pass behind the
title and reach the head. It draws in the piece's frame: W by H is the piece's
field, 248 by 640, and (0, 0) is still the field's top left corner. The sheet
goes on above the field, where y is negative.
- Keep the piece's code in its order, with every call to rand(), so that each
  form falls where it fell.
- In its field the program must still draw the piece as it is. That is
  checked.
- Only what it draws in the head's rows is printed from it. The title covers
  the rows between the head and the field.
- hatch, tone and a mask reach the rows above the field as well.

In both ways the program runs once for each face, from the same start. Use
back to make the back's head a counterpart of the front's. If the program
never reads back, the back's head is the front's mirrored left to right: the
edge of the paper that is on the left of the front is on the right of the
back.`;

export const HEAD_BRIEF = [
  'You make the head of a bookmark, for one book and for the piece of artwork already made for it.',
  HEAD_OBJECT, HEAD, READING, JUDGMENT,
  material(`- The strip is wide and very low, more than four to one, and small. Judge the
  head at 31 mm wide, not enlarged.`),
].join('\n\n');

const DIRECTOR = `You are the art director for a series of bookmarks, one for each book. You
judge finished pictures. You have not seen the designer's notes and you do not
want them: a piece must stand without its explanation. You are told the one
word that is printed with each piece, because the reader has it too.

Look at each picture as the object it will be, 31 mm wide in a reader's hand.
Ask whether it belongs to this book, whether its composition was decided or
only filled in, and whether a reader would keep it. Refuse the polite pattern,
the stock image, clip art, the diagram, and anything that could serve any book.
Do not praise. Say what is weak.`;

// The art director's brief for a head. It never judged heads in a
// Generate; it reviews one after the owner's Refine.
const HEAD_DIRECTOR = `You are the art director for a series of bookmarks, one for each book. You
judge the head of a bookmark: a strip 31 mm wide and 7 mm tall at the top of
each face, which is all that shows while the book is closed. The piece of
artwork lies under it, below the title.

Ask whether the head is a picture in its own right, which a person can make
out on the closed book, and whether it answers the piece. Refuse an icon, a
strip of texture, and a slice left over from the piece. Do not praise. Say
what is weak.`;

// ---- what the LLM returns ----

const PROGRAM = 'The whole program: JavaScript statements, with no fences around them.';
const Directions = z.object({
  directions: z.array(z.object({
    source: z.string().describe('The one particular thing in this book that the piece starts from: a scene, an object, a place, an act, a number or a sentence. One plain sentence. If you do not know the book, say so here.'),
    word: z.string().describe('One plain English noun, in capitals, for what the piece is about. It is printed on the back of the bookmark.'),
    idea: z.string().describe('What is drawn and how it sits in the field, in one plain sentence. No praise, and nothing about what it means.'),
    program: z.string().describe(PROGRAM),
  })).describe('Three directions that differ in kind.'),
});
const Program = z.object({ program: z.string().describe(PROGRAM) });
// The designer's second look at its own directions: only those it changed.
const Looked = z.object({
  fixes: z.array(z.object({
    direction: z.number().describe('The number of the direction you changed.'),
    seen: z.string().describe('What you saw in its picture that you did not mean, in one plain sentence.'),
    program: z.string().describe(PROGRAM),
  })).describe('Only the directions you changed. Leave out a direction that is right as it is.'),
});
// The designer's second look at its head.
const HeadLooked = z.object({
  changed: z.boolean().describe('True if you changed the program.'),
  seen: z.string().describe('What you saw in the picture that you did not mean, in one plain sentence, or that it is as you meant.'),
  program: z.string().describe(`${PROGRAM} The same program if you changed nothing.`),
});
// A revision of a piece. It carries the piece's source, word and idea, or
// new ones when the designer replaces the idea.
const Revision = z.object({
  source: z.string().describe('The particular thing in the book that the piece starts from. As it was, unless you replace the idea.'),
  word: z.string().describe('The word for the piece, in capitals. As it was, unless you replace the idea.'),
  idea: z.string().describe('What is drawn and how it sits in the field, in one plain sentence. As it was, unless you replace the idea.'),
  program: z.string().describe(PROGRAM),
});
const HeadProgram = z.object({
  runs: z.boolean().describe("True when the head is the piece running on: the program is the piece's own, in the piece's frame. False when the head is a picture of its own, drawn on its strip."),
  program: z.string().describe(PROGRAM),
});
// What the art director says of one version that the owner had refined.
const Review = z.object({
  review: z.string().describe('One or two plain sentences on the last picture: what is weak in it, and whether it is better than what it replaces. No praise.'),
});
const Verdict = z.object({
  reviews: z.array(z.string()).describe('One plain sentence on each picture, in the order given: what is weak in it. No praise.'),
  choice: z.number().describe('The number of the picture you choose.'),
  good: z.boolean().describe('True only if you would print it as it is and a reader would keep it. A first proposal is seldom that good.'),
  weak: z.string().describe('What is weak in the one you chose, plainly, in one or two sentences.'),
  change: z.string().describe('The one change that would do most to lift it.'),
});

// ---- the print's data ----

// A face, in dots from its top (the fold) and its outer edge. The artwork's
// field is ART_W by ART_H (plugins/bookmark-draw.js) and starts EDGE from
// the edge; the head, the text and the rules keep to the same two edges.
// The template (scripts/build-bookmark-template.mjs) is laid out from these
// numbers.
export const FACE = {
  rows: 1120, // 140 mm
  edge: 4,
  wide: 248,
  head: HEAD_H, // the head's strip, from the top of the face
  rule: 52, // the rule at the head of a face that has no head
  text: 64, // where the title starts on the front, and the word on the back
  foot: 961, // the rule at the foot
  art: 640,
  gap: 22, // the least room between the text and the artwork
};

// The largest serif size at which the title sets in the room above the
// artwork, and the lines it takes: the longest word within the face, and
// the lines within 150 dots. Widths are estimates (capitals and lowercase
// of DejaVu Serif), kept wide so the real setting never runs over.
function titleFit(title) {
  const width = (s, size) => [...s].reduce((sum, ch) => sum + (ch === ' ' ? 0.32 : /[A-Z0-9]/.test(ch) ? 0.76 : 0.62) * size, 0);
  const words = title.split(/\s+/).filter(Boolean);
  const linesAt = (size) => {
    let lines = 1;
    let used = 0;
    for (const w of words) {
      const next = used ? used + width(` ${w}`, size) : width(w, size);
      if (next > FACE.wide) { lines += 1; used = width(w, size); } else used = next;
    }
    return lines;
  };
  for (const size of [44, 41, 37, 33, 30, 27, 24, 21]) {
    if (words.some(w => width(w, size) > FACE.wide)) continue;
    if (linesAt(size) * size * 1.16 <= 150) return { size, lines: linesAt(size) };
  }
  return { size: 19, lines: linesAt(19) };
}

// Where the artwork starts on a face whose text ends at `end`: centred in
// the room between the text and the rule at the foot, never closer to the
// text than FACE.gap, and never over the rule.
const artTop = end => Math.round(Math.min(FACE.foot - FACE.art - 12, end + Math.max(FACE.gap, (FACE.foot - end - FACE.art) / 2)));

// A code for the title, printed small: the initials of its main words, or
// the start of a one-word title.
export function shortOf(title) {
  const words = title.toUpperCase().split(/[^A-Z0-9]+/).filter(w => w && !['THE', 'A', 'AN', 'AND', 'OF', 'IN', 'ON', 'TO', 'FOR'].includes(w));
  if (words.length > 1) return words.map(w => w[0]).join('').slice(0, 5);
  return (words[0] || 'BOOK').slice(0, 4);
}

const wordOf = s => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 18) || 'READING';

// The author as the front sets it: one or two lines under the title.
const authorLine = author => {
  const name = String(author ?? '').trim();
  return name.length > 56 ? `${name.slice(0, 55).trimEnd()}…` : name;
};

// How a piece's text sets, and so where its artwork starts on each face, by
// rows from the top of the face.
function setting({ title, author, word }) {
  const concept = wordOf(word);
  const fit = titleFit(title);
  const name = authorLine(author);
  // The author's lines at 16 px, counted short so the block is never
  // taken for smaller than it sets.
  const nameLines = name ? Math.min(2, Math.ceil(name.length / 25)) : 0;
  const conceptSize = concept.length > 13 ? 21 : 24;
  const frontEnd = FACE.text + fit.lines * fit.size * 1.16 + (nameLines ? 9 + nameLines * 16 * 1.2 : 0);
  const backEnd = FACE.text + conceptSize * 1.2;
  return { concept, conceptSize, fit, name, front: artTop(frontEnd), back: artTop(backEnd) };
}

// The template's data for a piece: `front` and `back` are fields of dots,
// and so is `head`, the strip at the top of the front, when the piece has
// one. `headBack` is the back's head, and the front's mirrored when it is
// left out. `front_top` and `back_top` place the artwork on each face, by rows
// from the top of the strip and of the back: the text above it has no
// fixed height, and the artwork sits in the middle of the room left. `n`
// numbers the book; the template no longer prints it, and a stored copy of
// an older template still does.
export function bookmarkData({ title, author, word, number, front, back, head, headBack }) {
  const set = setting({ title, author, word });
  return {
    n: String(number).padStart(2, '0'),
    short: shortOf(title),
    concept: set.concept,
    concept_size: set.conceptSize,
    title: escapeHtml(title),
    title_size: set.fit.size,
    author: escapeHtml(set.name),
    front_art: toPng(turned(front)),
    back_art: toPng(back),
    // the front is printed upside down at the head of the strip
    front_top: FACE.rows - (set.front + FACE.art),
    back_top: set.back,
    ...(head ? { front_head: toPng(turned(head)), back_head: toPng(headBack ?? mirrored(head)) } : {}),
  };
}

// The seeded template's sample (scripts/build-bookmark-template.mjs): rows
// of a calm sea, and one line that will not lie level with them. Its head
// is the same sea close up and dark, under a black sun, with the line
// running through.
export const sample = {
  title: 'Moby-Dick',
  author: 'Herman Melville',
  word: 'PURSUIT',
  number: 1,
  program: `var horizon = 150;
for (var k = 0; k < 34; k++) {
  var y = horizon + 14 * k + 0.16 * k * k;
  var points = [];
  for (var x = -4; x <= W + 4; x += 4) points.push([x, y + (1.5 + k * 0.22) * Math.sin(x / (9 + k) + k * 1.7)]);
  path(points, k % 6 === 0 ? 3 : 2);
}
ink(false);
fill([[150, horizon - 6], [W, 250], [W, H], [70, H]]);
ink(true);
fill([[196, 0], [204, 0], [118, H], [96, H]]);
ink(false);
line(200, 0, 107, H, 2);
ink(true);
disc(back ? 60 : 200, back ? 560 : 70, back ? 26 : 13);`,
  head: `var horizon = 26;
rect(0, horizon, W, H - horizon);
ink(false);
for (var k = 0; k < 4; k++) {
  var y = horizon + 7 + 6 * k + 0.9 * k * k;
  var points = [];
  for (var x = -4; x <= W + 4; x += 4) points.push([x, y + (1.2 + k * 0.6) * Math.sin(x / (10 + 3 * k) + k * 1.7)]);
  path(points, k < 2 ? 2 : 3);
}
fill([[212, 0], [224, 0], [214, H], [198, H]]);
ink(true);
line(218, 0, 206, H, 3);
disc(58, -4, 21);`,
};

export async function sampleData() {
  const front = await draw(sample.program);
  const back = await draw(sample.program, { back: true });
  const head = await draw(sample.head, { h: HEAD_H });
  return bookmarkData({ ...sample, front, back, head });
}

// ---- generate, refine, then print ----

const settings = config => ({
  title: String(config.title ?? '').trim().slice(0, 120),
  author: String(config.author ?? '').trim().slice(0, 80),
  direction: String(config.direction ?? '').trim().slice(0, 300),
  models: String(config.geminiModel ?? '').split(',').map(m => m.trim()).filter(Boolean).slice(0, 4),
  ...thinkingOf(config.thinking),
  // The designer looks at what its programs drew and fixes them before
  // anyone judges them (a test switch, off unless set to "on").
  look: String(config.look ?? '').trim().toLowerCase() === 'on',
});
// The thinking levels that every Gemini of the list takes. The designer's
// is the owner's setting (`thinking`). The art director and the head think
// at the lowest (`least`): they look and say a sentence, or draw 56 rows.
// With the setting "default" no call names a level, and each model thinks
// as much as it does by itself: for a light model that is less than low.
const LEVELS = ['low', 'medium', 'high'];
const LEAST = 'low';
function thinkingOf(setting) {
  const asked = String(setting ?? '').trim().toLowerCase();
  if (asked === 'default') return { thinking: '', least: '' };
  return { thinking: LEVELS.includes(asked) ? asked : 'medium', least: LEAST };
}

const MAX_ROUNDS = 2; // revisions the art director may ask for
const KEEP_RUNS = 3; // Generates of one book whose versions stay on the slip's page
const KEEP_MADE = 6; // refinements of the artwork, and heads, that stay in one Generate
// Gemini's guide for its 3 series says to leave the temperature at 1: lower
// values can make those models loop or do worse.
const TEMPERATURE = 1;
// Time inside one request (the route has 60 seconds, a call up to 45): a
// call starts only this early, and a drawing (up to 8 seconds) only this
// early.
const CALL_BY_MS = 9000;
const DRAW_BY_MS = 46_000;

const text = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : '');
// A program as the model sent it, without the fences some models add.
const programOf = raw => text(raw?.program, MAX_PROGRAM + 200).replace(/^```[a-z]*\s*\n/i, '').replace(/\n```\s*$/, '');
// A version is a piece of artwork (a direction "d", a revision "r", the
// owner's refinement "u") or a head ("h"), by the letter its id starts with.
const isHead = v => v.id.startsWith('h');
const rowsOf = v => (isHead(v) ? HEAD_H : ART_H);
const dotsOf = v => unpack(v.bits, rowsOf(v));
// A version as the model sees it. A head is small, so it is shown larger.
const picture = v => ({ mimeType: 'image/png', data: toPng(dotsOf(v), isHead(v) ? 4 : 2).split(',')[1] });
const drawn = v => Boolean(v.bits);
const waiting = v => !v.bits && !v.failed;
// What stays of a version when the work on it is over.
const stored = v => (isHead(v)
  ? { id: v.id, for: v.for, program: v.program, bits: v.bits, ...(v.runs ? { runs: true } : {}), ...(v.review ? { review: v.review } : {}), ...(v.seen ? { seen: v.seen } : {}) }
  : { id: v.id, word: v.word, idea: v.idea, ...(v.source ? { source: v.source } : {}), program: v.program, bits: v.bits, ...(v.review ? { review: v.review } : {}), ...(v.seen ? { seen: v.seen } : {}) });

// One LLM call, by the first of the slip's models the provider lets this
// key use. A model it refuses (an id it does not know, or one the key has
// no access to or no quota left for) is out for the rest of this Generate,
// and the account's default model answers when all are out. cur.by is the
// model that answered ('' for the default).
//
// Every request names a thinking level (req.thinking): thinking is billed
// as output and is most of what the work costs. After a slow call every
// request asks for the lowest (cur.thinking). The provider's documents do
// not settle how a newer model wants the level written in this request
// form, so a model that answers a request with a 400 is asked again with
// the level in capitals, then with none, and the way that worked is kept
// for the rest of the work (cur.way).
//
// cur.spent counts the work: the calls made, and the tokens the provider
// says it billed for them.
const WAYS = ['lower', 'upper', 'none'];
async function ask(job, req) {
  const { ctx, set, cur } = job;
  const { thinking: asked, ...rest } = req;
  const level = cur.thinking === LEAST ? LEAST : asked;
  cur.spent ??= { calls: 0, input: 0, output: 0, thinking: 0 };
  const send = (model) => {
    const way = cur.way ?? WAYS[0];
    const thinking = !level || way === 'none' ? '' : way === 'upper' ? level.toUpperCase() : level;
    cur.spent.calls += 1;
    return ctx.llm.generateObject({
      ...rest,
      temperature: TEMPERATURE,
      ...(thinking ? { thinking } : {}),
      ...(model ? { model } : {}),
      onUsage: (used) => {
        for (const part of ['input', 'output', 'thinking']) cur.spent[part] += Number(used?.[part]) || 0;
      },
    }).catch((err) => {
      // dropped here, and perhaps billed there all the same
      if (/timed out/.test(err.message)) cur.spent.lost = (cur.spent.lost ?? 0) + 1;
      throw err;
    });
  };
  const call = async (model) => {
    for (;;) {
      try {
        return await send(model);
      } catch (err) {
        const way = cur.way ?? WAYS[0];
        if (!level || way === 'none' || !/^Gemini 400\b/.test(err.message)) throw err;
        cur.way = WAYS[WAYS.indexOf(way) + 1];
        ctx.log(`! the thinking level was refused (${err.message.slice(0, 80)}); asking again with ${cur.way === 'none' ? 'none' : 'it in capitals'}`);
      }
    }
  };
  cur.out ??= [];
  for (const model of set.models) {
    if (cur.out.includes(model)) continue;
    try {
      const reply = await call(model);
      cur.by = model;
      return reply;
    } catch (err) {
      if (!/^Gemini (403|404|429)\b/.test(err.message)) throw err;
      ctx.log(`! model "${model}" did not answer (${err.message.slice(0, 80)}); trying the next`);
      cur.out.push(model);
    }
  }
  const reply = await call();
  cur.by = '';
  return reply;
}

// What the work cost, in a sentence for the owner: nothing is said when
// the provider gave no count.
function usedLine(spent) {
  const tokens = spent ? spent.input + spent.output + spent.thinking : 0;
  if (!tokens) return '';
  const n = v => Math.round(v).toLocaleString('en-US');
  const lost = spent.lost ? ` ${spent.lost} slow ${spent.lost === 1 ? 'call was' : 'calls were'} dropped and can be billed too.` : '';
  return ` Used ${spent.calls} ${spent.calls === 1 ? 'call' : 'calls'} and ${n(tokens)} tokens: ${n(spent.input)} in, ${n(spent.output)} out, ${n(spent.thinking)} thinking.${lost}`;
}
const wayLine = cur => (cur.way === 'none' ? ' Gemini did not take the thinking level, so it thought as much as it chose.' : '');

const byId = (cur, id) => cur.pieces.find(p => p.id === id);
// The source, the word and the idea that a revision of `piece` carries:
// the piece's own, or what the designer gave in their place.
const carried = (reply, piece) => {
  const source = text(reply?.source, 300) || piece.source;
  return {
    word: text(reply?.word, 60) ? wordOf(reply.word) : piece.word,
    idea: text(reply?.idea, 400) || piece.idea,
    ...(source ? { source } : {}),
  };
};
const fromBook = piece => (piece.source ? `It starts from this in the book: ${piece.source}` : '');
// What the art director said of each picture it was shown, kept with the
// piece: `review` is its latest remark on that artwork. Of the one it
// chose, that is what it called weak.
function reviewed(pieces, reply, chosen, weak) {
  const said = Array.isArray(reply?.reviews) ? reply.reviews : [];
  pieces.forEach((p, n) => {
    const remark = p === chosen ? weak || text(said[n], 300) : text(said[n], 300);
    if (remark) p.review = remark;
  });
}
const NAMES = { d: 'Direction', r: 'Revision', u: 'Refinement', h: 'Head' };
const labelOf = id => `${NAMES[id[0]] ?? 'Version'} ${id.slice(1)}`;
// Something that was asked for and is not among the versions, in a sentence
// for the owner: the slip's page shows these.
const lose = (cur, sentence) => {
  cur.lost = [...(cur.lost ?? []), sentence.slice(0, 240)].slice(-6);
};

// Draw a program on a field `rows` tall and measure it. The answer is the
// field, packed, with what is wrong with it as a print, or `failed`: why
// it cannot be used at all.
async function attempt(program, rows) {
  try {
    const dots = await draw(program, { h: rows });
    const seen = measure(dots);
    return seen.blocked ? { failed: seen.problems.join(' ') } : { bits: pack(dots), problems: seen.problems };
  } catch (err) {
    return { failed: err.message };
  }
}

// The back of a piece. A program that never reads `back` draws one face,
// and so does one whose back fails or cannot print: its back is the front
// turned top to foot.
async function backOf(piece, log) {
  if (/\bback\b/.test(piece.program)) {
    try {
      const dots = await draw(piece.program, { back: true });
      if (!measure(dots).blocked) return dots;
    } catch (err) {
      log(`! the back failed: ${err.message}`);
    }
  }
  return turned(unpack(piece.bits));
}

// Where the artwork starts on each face of a piece of this book, by rows
// from the top of the face.
const placeOf = (cur, piece) => setting({ title: cur.title, author: cur.author, word: piece.word });

// How far apart two fields are: the dots that differ, over the ink of
// both. 0 is the same drawing; two unlike drawings are near 1.
function apart(a, b) {
  let differ = 0;
  let ink = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) differ++;
    ink += a[i] + b[i];
  }
  return ink ? differ / ink : 0;
}
// A head that runs on must leave the piece as it is in its field. A taller
// sheet by itself moves a few dots (the worst of sixty trial programs was
// 3% apart); a program that draws something else is far past this.
const RUNS_APART = 0.15;
// A refinement that moves less of the ink than this cannot be seen at the
// bookmark's size: it is the same picture.
const UNSEEN = 0.02;
const headRows = sheet => sheet.slice(0, FACE.wide * HEAD_H);

// Draw a head and measure it, as attempt does for a piece. A head that is
// a picture of its own is drawn on its strip. A head that runs on is the
// piece's own program on a taller sheet: its head is the rows that lie
// where the head is on the front, and its field must still be the piece.
async function attemptHead(head, piece, cur) {
  if (!head.runs) return attempt(head.program, HEAD_H);
  const up = placeOf(cur, piece).front;
  try {
    const sheet = await draw(head.program, { up });
    const strip = headRows(sheet);
    const seen = measure(strip);
    if (seen.blocked && seen.facts.ink < 0.01) return { failed: `Nothing reaches the head: the rows from y = ${-up} to y = ${-up + HEAD_H - 1} are bare.` };
    if (seen.blocked) return { failed: seen.problems.join(' ') };
    const off = apart(sheet.subarray(up * FACE.wide), dotsOf(piece));
    if (off > RUNS_APART) return { failed: `In its field the program does not draw the piece as it is: ${Math.round(Math.min(1, off) * 100)}% of the ink is in another place. Keep the piece's own code in its order, and only make the forms that leave the field at its top start higher.` };
    return { bits: pack(strip), problems: seen.problems };
  } catch (err) {
    return { failed: err.message };
  }
}

// The back's head. A program that never reads `back` draws one face, and
// so does one whose back fails or cannot print: its back is the front's
// head mirrored left to right. `place` is where the artwork lies on the
// faces of the piece that is printed with this head.
async function headBackOf(head, place, log) {
  if (/\bback\b/.test(head.program)) {
    try {
      const dots = head.runs
        ? headRows(await draw(head.program, { back: true, up: place.back }))
        : await draw(head.program, { back: true, h: HEAD_H });
      if (!measure(dots).blocked) return dots;
    } catch (err) {
      log(`! the back's head failed: ${err.message}`);
    }
  }
  return mirrored(dotsOf(head));
}

// Draw what is written and not yet drawn, while there is time.
async function drawPending({ ctx, cur, started, set }) {
  for (const v of [...cur.pieces, ...(cur.heads ?? [])]) {
    if (!waiting(v) || Date.now() - started > DRAW_BY_MS) continue;
    const t = Date.now();
    Object.assign(v, isHead(v) ? await attemptHead(v, byId(cur, v.for), cur) : await attempt(v.program, ART_H));
    ctx.log(`drew ${v.id} ${v.word ?? 'the head'} in ${Date.now() - t} ms${v.failed ? `: ${v.failed}` : ''}`);
    // A fix made on a second look that does not draw, or prints worse, is
    // undone: the version is what it was before the look.
    if (v.before && (v.failed || (v.problems?.length ?? 0) > (v.before.problems?.length ?? 0))) {
      ctx.log(`! the fix of ${v.id} is undone: ${v.failed ?? v.problems.join(' ')}`);
      const { before } = v;
      for (const key of ['bits', 'problems', 'failed']) delete v[key];
      Object.assign(v, Object.fromEntries(Object.entries(before).filter(([, value]) => value !== undefined)));
      v.seen = '';
    }
    delete v.before;
  }
  if (cur.stage === 'head') {
    const head = cur.heads?.[0];
    if (head && drawn(head) && set?.look && !head.looked) {
      delete cur.repair;
      cur.stage = 'headlook';
    } else if (head && drawn(head)) {
      delete cur.repair;
      cur.stage = 'back';
    } else if (head?.failed) {
      cur.heads = [];
      if (cur.repair) { // mended once already: the piece goes without a head
        lose(cur, `The head could not be drawn: ${head.failed}`);
        delete cur.repair;
        cur.stage = 'back';
      } else cur.repair = { program: head.program, failed: head.failed, ...(head.runs ? { runs: true } : {}) };
    }
  }
  if (cur.stage === 'back' && Date.now() - started <= DRAW_BY_MS) {
    cur.back = pack(await backOf(byId(cur, cur.best), ctx.log));
    const head = cur.heads?.find(drawn);
    if (head) cur.headBack = pack(await headBackOf(head, placeOf(cur, byId(cur, cur.best)), ctx.log));
    cur.stage = 'done';
  }
}

const bookLine = set => `The book: "${set.title}"${set.author ? ` by ${set.author}` : ''}.${set.direction ? `\nThe reader asks: ${set.direction}` : ''}`;
// What stops a version printing well, for the model. A version that is
// kept has lost its list of problems, so it is measured again.
const cannotPrint = (v) => {
  const problems = v.problems ?? measure(dotsOf(v)).problems;
  return problems.length ? `It cannot print as it is: ${problems.join(' ')}` : '';
};
// What a refinement answers: the owner's note, or the designer's own
// second look when the owner gave none.
const asked = (note, what) => (note
  ? `The reader who will use this bookmark has looked at the ${what} and asks:\n${note}`
  : `No one has said what to change. Look at the ${what} as an art director would: at its real size, without its explanation. Decide what is weakest in it and answer that.`);

// The two kinds of head, as the designer is told of them.
const kindOf = head => (head.runs ? 'the piece running on' : 'a picture of its own');

// What the designer is asked for a head of `piece`: a first one, or the
// head `old` done again. `foreign` says that `old` was made for another
// version of the artwork, so it is to be made for this one and not only
// revised. `note` is the owner's. `repair` is an answer that could not be
// used, with its fault.
function headRequest(set, piece, { old, foreign, note, repair } = {}) {
  const place = setting({ title: set.title, author: set.author, word: piece.word });
  return {
    schema: HeadProgram,
    thinking: set.least,
    images: [picture(piece), ...(old ? [picture(old)] : [])],
    prompt: [
      HEAD_BRIEF,
      HEAD_MEDIUM,
      bookLine(set),
      `The piece is ${piece.word} (${piece.idea}).${piece.source ? ` ${fromBook(piece)}` : ''} The first picture is the piece: its field, at two pixels to a dot. This program draws it:\n\n${piece.program}`,
      `On the front, the piece's field begins ${place.front - FACE.head} rows under the foot of the head's strip, between the same left and right edges. The title and the author are printed in the room between them. In the piece's frame the head is the ${HEAD_H} rows from y = ${-place.front} on the front, and from y = ${-place.back} on the back.`,
      old ? `The second picture is the head as it is now, at four pixels to a dot. It is ${kindOf(old)}.${foreign ? ' It was made for another version of the artwork.' : ''} This program draws it:\n\n${old.program}` : '',
      old ? cannotPrint(old) : '',
      old && !foreign ? asked(note, 'head') : note ? `The reader who will use this bookmark asks, of the head:\n${note}` : '',
      repair
        ? `You answered with the program below, as ${kindOf(repair)}, and it could not be used: ${repair.failed}\n\n${repair.program}\n\nMend it, or make the head another way. Return the whole program.`
        : old && foreign
          ? 'Make the head for this piece, as a finished program. Keep from the present head only what still answers the piece.'
          : old
            ? 'Refine the head to answer that. This is a small step, not a new head: keep what it shows and how it sits in its strip, and leave every part of the program that is not concerned as it is. The change itself must be plain to see at the real size. Return the whole program.'
            : 'Make the head for this piece, as a finished program.',
    ].filter(Boolean).join('\n\n'),
  };
}

// What the designer is asked for the owner's Refine of a piece: a small
// step on the version on show, not a new piece. It gets what the art
// director said of that version (`change` is what it would change, when
// that is known) and the owner's `note`. The idea, the word and the
// composition stay: a new idea is what Generate is for. An earlier
// wording, the automatic revision's "change it as deeply as it needs",
// gave the owner a different picture at every press.
function refineRequest(set, piece, { note, change, repair } = {}) {
  const said = piece.review;
  return {
    schema: Program,
    thinking: set.thinking,
    images: [picture(piece)],
    prompt: [
      BRIEF,
      MEDIUM,
      bookLine(set),
      `This is your program for the piece ${piece.word} (${piece.idea}):\n\n${piece.program}`,
      fromBook(piece),
      'The picture is what it draws: the front, at two pixels to a dot.',
      cannotPrint(piece),
      said ? `The art director, who saw the picture, the book's title and the word, said of it: ${said}${change ? `\nWhat it would change: ${change}` : ''}` : '',
      note ? `The reader who will use this bookmark has looked at the piece and asks:\n${note}` : '',
      note || said ? '' : 'No one has said what to change. Look at the picture as an art director would: at its real size, without its explanation. Decide the one thing that is weakest in it.',
      repair
        ? `You answered with the program below, and it could not be used: ${repair.failed}\n\n${repair.program}\n\nMend it. Return the whole program.`
        : `Refine the piece. This is a small step, not a new piece: keep its idea, its word and its composition, and leave every part of the program that is not concerned as it is. The change itself must be plain to see at the bookmark's real size. ${note ? (said ? 'Answer the reader first, and the art director where the two agree.' : 'Answer the reader.') : said ? 'Answer the art director.' : 'Mend that one thing.'} Return the whole program.`,
    ].filter(Boolean).join('\n\n'),
  };
}

// What the art director is asked after a Refine: to look at the new
// version beside what it replaces (a piece), or over the piece it heads
// (a head), and say what is weak in it. `before` is the version that was
// refined, when there was one.
function reviewRequest(set, { head, piece, version, before, note }) {
  const asked = note ? ` It was made to answer this request of the reader: ${note}` : '';
  if (head) {
    return {
      schema: Review,
      thinking: set.least,
      images: [picture(piece), picture(version)],
      prompt: [
        HEAD_DIRECTOR,
        bookLine(set),
        `Two pictures follow. The first is the piece, its field at two pixels to a dot. The word printed with it is ${piece.word}. The second is the head, at four pixels to a dot. ${before ? 'It is a refinement of the head that was there.' : 'It is new.'}${asked}`,
        cannotPrint(version),
        'Say what is weak in the head.',
      ].filter(Boolean).join('\n\n'),
    };
  }
  return {
    schema: Review,
    thinking: set.least,
    images: [picture(before), picture(version)],
    prompt: [
      DIRECTOR, OBJECT, JUDGMENT, MATERIAL, bookLine(set),
      `Two pictures follow, each the field at two pixels to a dot. Picture 1 is the piece as it was. Picture 2 is a refinement of it.${asked} The word printed with both is ${version.word}.`,
      cannotPrint(version) ? `Picture 2: ${cannotPrint(version)}` : '',
      'Say what is weak in picture 2, and whether it is better than picture 1.',
    ].filter(Boolean).join('\n\n'),
  };
}

// What the designer is asked in a Generate, to revise the piece that the
// art director chose: to answer its `verdict`. This revision may go deep,
// and may replace the idea.
function artRequest(set, piece, { verdict, repair } = {}) {
  return {
    schema: Revision,
    thinking: set.thinking,
    images: [picture(piece)],
    prompt: [
      BRIEF,
      MEDIUM,
      bookLine(set),
      `This is your program for the piece ${piece.word} (${piece.idea}):\n\n${piece.program}`,
      fromBook(piece),
      'The picture is what it draws: the front, at two pixels to a dot.',
      cannotPrint(piece),
      `The art director, who saw only the picture and the book's title, says:\nWhat is weak: ${verdict.weak}\nWhat to change: ${verdict.change}`,
      repair
        ? `You answered with the revision below, and it could not be used: ${repair.failed}\n\n${repair.program}\n\nMend it, or revise the piece another way. Return the whole program, with the source, the word and the idea that go with it.`
        : `Revise the program to answer the art director. Change it as deeply as it needs, and keep what is strong. If the objection is to the idea and not to the drawing, replace the idea: start from another particular thing in the book, and give its source, a new word and the new idea. If not, give the source, the word and the idea as they are. Return the whole program.`,
    ].filter(Boolean).join('\n\n'),
  };
}

// The designer's instruction for a second look at its own drawings. The
// trials that made the samples worked this way: the designer drew, looked
// at the picture, and drew again before anyone judged it.
const LOOK = `Look at each picture as it will be: 31 mm wide in a reader's hand, printed
on thermal paper. Compare it with what you meant. Where the picture is not what
you meant, or a part of it was not decided, change the program: a form in the
wrong place or of the wrong size, a line that broke, ran off or fused with the
next, a texture that turned to flat grey, a part that is empty or crowded
without your choosing it. Keep the idea and the word. Leave a direction that is
right as it is.`;

// The next stage that needs the LLM, if its drawings are ready.
async function think(job) {
  const { set, cur } = job;
  const book = bookLine(set);

  if (cur.stage === 'write') {
    const reply = await ask(job, {
      schema: Directions,
      thinking: set.thinking,
      prompt: [
        BRIEF,
        MEDIUM,
        book,
        cur.last ? `Your last piece for this book was ${cur.last.word}: ${cur.last.idea} Do not repeat it.` : '',
        'Make three directions for the artwork that differ in kind, each as a finished program.',
      ].filter(Boolean).join('\n\n'),
    });
    cur.pieces = (Array.isArray(reply?.directions) ? reply.directions : [])
      .map(d => ({ word: wordOf(d?.word), idea: text(d?.idea, 400), ...(text(d?.source, 300) ? { source: text(d.source, 300) } : {}), program: programOf(d) }))
      .filter(d => d.program)
      .slice(0, 3)
      .map((d, n) => ({ id: `d${n + 1}`, ...d }));
    if (!cur.pieces.length) throw new Error('The model wrote no program. Generate again.');
    cur.stage = set.look ? 'look' : 'pick';
    return;
  }

  if (cur.stage === 'look') {
    if (cur.pieces.some(waiting)) return; // the next request goes on drawing
    const shown = cur.pieces.filter(drawn);
    const listed = cur.pieces.map((p, n) => [
      `Direction ${n + 1}: ${p.word} (${p.idea})${drawn(p) ? ` Picture ${shown.indexOf(p) + 1}.` : ` It did not draw: ${p.failed}`}`,
      drawn(p) ? cannotPrint(p) : '',
      p.program,
    ].filter(Boolean).join('\n')).join('\n\n---\n\n');
    const reply = await ask(job, {
      schema: Looked,
      thinking: set.thinking,
      images: shown.map(picture),
      prompt: [
        BRIEF,
        MEDIUM,
        book,
        `These are your directions, each with its program. ${shown.length === 1 ? 'One picture follows' : `${shown.length} pictures follow, in order`}: what the programs draw, the field at two pixels to a dot.`,
        listed,
        LOOK,
        'Return only the directions you changed, each as its whole program.',
      ].join('\n\n'),
    });
    for (const fix of Array.isArray(reply?.fixes) ? reply.fixes : []) {
      const piece = cur.pieces[Math.round(Number(fix?.direction)) - 1];
      const program = programOf(fix);
      if (!piece || !program || program === piece.program) continue;
      piece.before = { program: piece.program, bits: piece.bits, problems: piece.problems, failed: piece.failed };
      piece.seen = text(fix?.seen, 300);
      piece.program = program;
      for (const key of ['bits', 'problems', 'failed']) delete piece[key];
    }
    cur.stage = 'pick';
    return;
  }

  if (cur.stage === 'pick') {
    if (cur.pieces.some(waiting)) return; // the next request goes on drawing
    const shown = cur.pieces.filter(drawn);
    if (!shown.length) throw new Error(`No direction could be drawn. ${cur.pieces[0]?.failed ?? ''} Generate again.`);
    for (const p of cur.pieces) if (p.failed) lose(cur, `${labelOf(p.id)} did not draw: ${p.failed}`);
    const reply = await ask(job, {
      schema: Verdict,
      thinking: set.least,
      images: shown.map(picture),
      prompt: [
        DIRECTOR, OBJECT, JUDGMENT, MATERIAL, book,
        `${shown.length === 1 ? 'One picture follows: proposal 1' : `${shown.length} pictures follow, in order: proposals 1 to ${shown.length}`} for this book's artwork. Each shows the field at two pixels to a dot.`,
        `The word printed with ${shown.length === 1 ? 'it' : 'each, in order'}: ${shown.map(p => p.word).join(', ')}. The word is on the back of the bookmark.`,
        shown.map((p, n) => (cannotPrint(p) ? `Proposal ${n + 1}: ${cannotPrint(p)}` : '')).filter(Boolean).join('\n'),
        'Say in a sentence what is weak in each. Then choose the strongest.',
      ].filter(Boolean).join('\n\n'),
    });
    const best = shown[Math.min(shown.length, Math.max(1, Math.round(Number(reply.choice) || 1))) - 1];
    cur.best = best.id;
    cur.picked = best.id;
    cur.verdict = { good: Boolean(reply.good) && !best.problems.length, weak: text(reply.weak, 300), change: text(reply.change, 300) };
    reviewed(shown, reply, best, cur.verdict.weak);
    cur.stage = 'revise'; // also when it was called good: nothing prints unrevised
    return;
  }

  if (cur.stage === 'revise') {
    const best = byId(cur, cur.best);
    const reply = await ask(job, artRequest(set, best, { verdict: cur.verdict, repair: cur.repair }));
    cur.rival = `r${cur.rounds + 1}`;
    cur.pieces.push({ id: cur.rival, ...carried(reply, best), program: programOf(reply) });
    cur.stage = 'judge';
    return;
  }

  if (cur.stage === 'judge') {
    const best = byId(cur, cur.best);
    const rival = byId(cur, cur.rival);
    if (waiting(rival)) return;
    // A revision that cannot stand beside the piece: it did not draw, it
    // prints worse, or it changed nothing.
    const fault = !drawn(rival)
      ? rival.failed
      : rival.problems.length > best.problems.length
        ? `It prints worse than the piece it revises: ${rival.problems.join(' ')}`
        : rival.program === best.program
          ? 'It is the same program as before.'
          : '';
    if (fault && !cur.repair) { // back to the designer once, with the fault
      cur.repair = { program: rival.program, failed: fault };
      cur.pieces = cur.pieces.filter(p => p !== rival);
      delete cur.rival;
      cur.stage = 'revise';
      return;
    }
    let kept = best;
    if (fault) lose(cur, `${labelOf(rival.id)} could not be used: ${fault}`);
    else {
      const reply = await ask(job, {
        schema: Verdict,
        thinking: set.least,
        images: [picture(best), picture(rival)],
        prompt: [
          DIRECTOR, OBJECT, JUDGMENT, MATERIAL, book,
          `Two pictures follow, each the field at two pixels to a dot. Picture 1 is the piece as it was. Picture 2 is the designer's revision, made to answer what you said of picture 1:\nWhat is weak: ${cur.verdict.weak}\nWhat to change: ${cur.verdict.change}`,
          `The word printed with picture 1 is ${best.word}. ${rival.word === best.word ? 'Picture 2 keeps it.' : `The designer replaced the idea: the word with picture 2 is ${rival.word}.`}`,
          [best, rival].map((p, n) => (cannotPrint(p) ? `Picture ${n + 1}: ${cannotPrint(p)}` : '')).filter(Boolean).join('\n'),
          'Say in a sentence what is weak in each. Then choose the one to print.',
        ].filter(Boolean).join('\n\n'),
      });
      kept = Math.round(Number(reply.choice)) === 1 ? best : rival;
      cur.verdict = { good: Boolean(reply.good) && !kept.problems.length, weak: text(reply.weak, 300), change: text(reply.change, 300) };
      reviewed([best, rival], reply, kept, cur.verdict.weak);
    }
    // Only now is the round over: a call that failed leaves it to be tried again.
    cur.rounds += 1;
    cur.best = kept.id;
    delete cur.rival;
    delete cur.repair;
    cur.stage = cur.verdict.good || cur.rounds >= MAX_ROUNDS || kept === best ? 'head' : 'revise';
    return;
  }

  if (cur.stage === 'headlook') {
    const best = byId(cur, cur.best);
    const head = cur.heads?.[0];
    const place = setting({ title: set.title, author: set.author, word: best.word });
    const reply = await ask(job, {
      schema: HeadLooked,
      thinking: set.least || set.thinking,
      images: [picture(best), picture(head)],
      prompt: [
        HEAD_BRIEF,
        HEAD_MEDIUM,
        book,
        `The piece is ${best.word} (${best.idea}).${best.source ? ` ${fromBook(best)}` : ''} The first picture is the piece, its field at two pixels to a dot. On the front, the piece's field begins ${place.front - FACE.head} rows under the foot of the head's strip.`,
        `The second picture is the head your program drew, at four pixels to a dot. It is ${kindOf(head)}. This program draws it:\n\n${head.program}`,
        cannotPrint(head),
        LOOK.replace('Keep the idea and the word. Leave a direction that is\nright as it is.', 'Keep what the head shows. Leave it as it is if it is right.').replace('31 mm wide in a reader\'s hand', '31 mm wide and 7 mm tall at the top of a closed book'),
        'Return the whole program.',
      ].filter(Boolean).join('\n\n'),
    });
    const program = programOf(reply);
    head.looked = true;
    head.seen = text(reply?.seen, 300);
    if (reply?.changed === true && program && program !== head.program) {
      head.before = { program: head.program, bits: head.bits, problems: head.problems };
      head.program = program;
      for (const key of ['bits', 'problems', 'failed']) delete head[key];
    }
    cur.stage = 'head';
    return;
  }

  if (cur.stage === 'head') {
    if (cur.heads?.some(waiting)) return; // the next request goes on drawing
    const best = byId(cur, cur.best);
    const reply = await ask(job, headRequest(set, best, { repair: cur.repair }));
    const program = programOf(reply);
    if (!program) throw new Error('The model wrote no program for the head.');
    cur.heads = [{ id: 'h1', for: best.id, program, ...(reply.runs === true ? { runs: true } : {}) }];
  }
}

// What the status line says of where Generate stands.
function noteOf(cur) {
  if (cur.slow) return 'Gemini was slow. Trying again with less thinking.';
  if (cur.stage === 'look') return cur.pieces.some(waiting) ? 'Drawing the directions.' : `Drew ${cur.pieces.filter(drawn).length} directions. Looking at them again.`;
  if (cur.stage === 'pick') return cur.pieces.some(waiting) ? 'Drawing the directions.' : `Drew ${cur.pieces.filter(drawn).length} directions. Choosing one.`;
  if (cur.stage === 'headlook') return 'Made the head. Looking at it again.';
  if (cur.stage === 'revise') return `Chose ${byId(cur, cur.best).word}. Revising it.`;
  if (cur.stage === 'judge') return 'Revised. Judging the revision.';
  if (cur.stage === 'head') return cur.repair ? 'The head did not draw. Mending it.' : 'Making the head.';
  if (cur.stage === 'back') return 'Finishing.';
  const by = cur.out?.length ? ` Made by ${cur.by || 'the default model'}: ${cur.out.join(' and ')} did not answer.` : '';
  const lost = cur.lost?.length ? ` ${cur.lost.join(' ')}` : '';
  const cost = `${wayLine(cur)}${usedLine(cur.spent)}`;
  if (cur.verdict && !cur.verdict.good && cur.verdict.weak) return `Ready, with doubts: ${cur.verdict.weak}${by}${lost}${cost}`;
  return by || lost || cost ? `Ready. See the preview.${by}${lost}${cost}` : undefined;
}

// Generate, one stage a request. state.current is the work in hand, and
// after the last stage the piece that was made, with every version of it
// that drew; state.count numbers the books (a new piece for the same book
// keeps its number). The data returned is the piece to show now: none
// while nothing is drawn yet.
//
// A book is its title and author. Each Generate for a book is a run,
// numbered from 1. A new run keeps the versions of the runs before it in
// `past`, newest first, KEEP_RUNS runs in all; another book starts again.
// A changed direction is the same book: it starts a new run and does not
// take up a run left half done.
//
// With `request` ({ part, note }) this is Refine, not Generate: see refine.
export async function prepare({ config, state, ctx, resume, request }) {
  if (request || (resume && state.current?.job)) return refine({ config, state, ctx, request: resume ? undefined : request });
  const set = settings(config);
  if (!set.title) throw new Error('Type a title in the settings and save.');
  const started = Date.now();

  const key = [set.title, set.author, set.direction].join('|').toLowerCase();
  const book = [set.title, set.author].join('|').toLowerCase();
  const before = state.current?.key === key ? state.current : null;
  // The work on this book so far, whatever direction it was given. Work
  // from before runs were numbered is run 1 of the book in its key.
  const bookOf = c => c.book ?? String(c.key ?? '').split('|').slice(0, 2).join('|');
  const prior = state.current && bookOf(state.current) === book ? state.current : null;
  const count = Number.isInteger(state.count) ? state.count : 0;
  let cur;
  // Work left by an older version of this file has no ids: it starts over.
  if (resume && before?.stage && before.stage !== 'done' && before.pieces?.every(p => p.id)) {
    cur = structuredClone(before);
  } else {
    const earlier = Array.isArray(prior?.pieces) && prior.pieces.every(p => p.id) ? prior.pieces.filter(drawn).map(stored) : [];
    cur = {
      key,
      book,
      title: set.title,
      author: set.author,
      number: prior ? prior.number : count + 1,
      run: prior ? (prior.run ?? 1) + 1 : 1,
      stage: 'write',
      pieces: [],
      rounds: 0,
      past: [
        ...(earlier.length ? [{ run: prior.run ?? 1, pieces: earlier, heads: (prior.heads ?? []).filter(drawn).map(stored), best: prior.best, picked: prior.picked }] : []),
        ...(prior?.past ?? []),
      ].slice(0, KEEP_RUNS - 1),
      ...(prior?.word ? { last: { word: prior.word, idea: prior.idea ?? '' } } : {}),
    };
  }
  delete cur.slow;

  const job = { ctx, set, cur, started };
  await drawPending(job);
  if (cur.stage !== 'done' && Date.now() - started < CALL_BY_MS) {
    try {
      await think(job);
    } catch (err) {
      const kept = byId(cur, cur.best);
      if (/timed out/.test(err.message) && cur.thinking !== 'low') {
        cur.thinking = 'low'; // the same stage again, with less thinking
        cur.slow = true;
      } else if (kept && ['revise', 'judge'].includes(cur.stage)) {
        ctx.log(`! ${cur.stage} failed: ${err.message}; keeping ${kept.word}`);
        lose(cur, `The ${cur.stage === 'revise' ? 'revision' : 'judging of the revision'} did not run: ${err.message}`);
        delete cur.rival;
        delete cur.repair;
        cur.stage = 'head';
      } else if (kept && cur.stage === 'head') { // the piece goes without a head
        ctx.log(`! the head failed: ${err.message}`);
        lose(cur, `The head was not made: ${err.message}`);
        cur.heads = [];
        delete cur.repair;
        cur.stage = 'back';
      } else throw err;
    }
    await drawPending(job);
  }

  const show = byId(cur, cur.best) ?? cur.pieces.find(drawn);
  const head = cur.heads?.find(drawn);
  const data = show
    ? bookmarkData({
      title: set.title,
      author: set.author,
      word: show.word,
      number: cur.number,
      front: unpack(show.bits),
      back: cur.back ? unpack(cur.back) : turned(unpack(show.bits)),
      head: head ? dotsOf(head) : undefined,
      headBack: head && cur.headBack ? unpack(cur.headBack, HEAD_H) : undefined,
    })
    : undefined;
  const note = noteOf(cur);
  if (cur.stage === 'done') {
    const piece = byId(cur, cur.best);
    ctx.log(`made ${piece.word} for "${set.title}": ${cur.verdict?.good ? 'good' : `doubts, ${cur.verdict?.weak ?? 'none given'}`}`);
    // The work is over. Every version that drew stays, so the owner can
    // look at each and put any of them on show (choices, choose).
    cur = {
      key,
      book,
      title: set.title,
      author: set.author,
      number: cur.number,
      run: cur.run,
      stage: 'done',
      word: piece.word,
      idea: piece.idea,
      verdict: cur.verdict ?? null,
      pieces: cur.pieces.filter(drawn).map(stored),
      heads: head ? [stored(head)] : [],
      best: cur.best,
      picked: cur.picked,
      shown: `${cur.run}.${cur.best}`,
      ...(head ? { head: `${cur.run}.${head.id}` } : {}),
      past: cur.past ?? [],
      ...(cur.lost?.length ? { lost: cur.lost } : {}),
      ...(usedLine(cur.spent) ? { spent: cur.spent } : {}),
    };
  }
  return {
    state: { ...state, count: Math.max(count, cur.number), current: cur },
    ...(data ? { data } : {}),
    more: cur.stage !== 'done',
    ...(note ? { note } : {}),
  };
}

// The runs kept for the book, newest first: the one in hand, then the
// earlier ones. A version's id is its run and its place in it: "2.r1".
const runsOf = cur => [
  { run: cur.run ?? 1, pieces: cur.pieces, heads: cur.heads ?? [], best: cur.stage === 'done' ? cur.best : undefined, picked: cur.picked },
  ...(cur.past ?? []).map(r => ({ ...r, heads: r.heads ?? [] })),
];

// The artwork and the head on show, each as { ref, run, version }, or null.
// The artwork is what the owner chose, else the piece the work has
// reached. A choice saved before runs were numbered is an id in this run.
// A piece made before there were heads has none.
function onShow(cur) {
  const run = cur.run ?? 1;
  const runs = runsOf(cur);
  const find = (ref, list) => {
    const [r, id] = String(ref ?? '').split('.');
    const from = runs.find(x => String(x.run) === r);
    const version = from?.[list].find(v => v.id === id && drawn(v));
    return version ? { ref: `${from.run}.${id}`, run: from, version } : null;
  };
  const done = cur.stage === 'done';
  const art = done && cur.shown
    ? (String(cur.shown).includes('.') ? cur.shown : `${run}.${cur.shown}`)
    : `${run}.${cur.best ?? cur.pieces.find(drawn)?.id}`;
  const made = cur.heads?.find(drawn);
  return { art: find(art, 'pieces'), head: find(done ? cur.head : made && `${run}.${made.id}`, 'heads') };
}

// The template's data for what is on show.
async function dataOf(cur, log) {
  const { art, head } = onShow(cur);
  const piece = art.version;
  return bookmarkData({
    title: cur.title,
    author: cur.author,
    word: piece.word,
    number: cur.number,
    front: dotsOf(piece),
    back: await backOf(piece, log),
    head: head ? dotsOf(head.version) : undefined,
    headBack: head ? await headBackOf(head.version, placeOf(cur, piece), log) : undefined,
  });
}

// Refine: the owner's own round on what is on show, after a Generate.
// request.part is 'art' or 'head'; request.note is what the owner wants
// changed, and may be empty. The designer revises that version's program
// (or makes a first head for a piece that has none), and what it draws
// becomes one more version, put on show. Nothing else changes: a new
// head keeps the artwork, and a new artwork keeps the head.
//
// state.current.job is the work in hand: the request, then the program
// that was written. One request writes it, draws it and shows it when
// there is time; `more` has the page call again when there is not. A
// program that cannot be used goes back to the designer once.
async function refine({ config, state, ctx, request }) {
  const started = Date.now();
  const cur = structuredClone(state.current ?? {});
  if (cur.stage !== 'done' || !Array.isArray(cur.pieces) || !cur.pieces.every(p => p.id)) throw new Error('Generate a design first.');
  if (request) {
    if (!['art', 'head'].includes(request.part)) throw new Error('That cannot be refined.');
    cur.job = { part: request.part, note: text(request.note, 300) };
  }
  const j = cur.job;
  if (!j) throw new Error('Nothing is being refined. Select the key again.');
  delete j.slow;
  cur.heads ??= [];
  for (const r of cur.past ?? []) r.heads ??= [];
  const on = onShow(cur);
  if (!on.art) throw new Error('The version on show is not there. Generate again.');
  const piece = on.art.version;
  const head = j.part === 'head';
  const old = head ? on.head?.version : piece;
  // A head that stayed on show while another artwork was chosen.
  const foreign = head && Boolean(old) && !(old.for === piece.id && on.head.run.run === on.art.run.run);
  const what = head ? 'head' : 'artwork';
  const set = { ...settings(config), title: cur.title, author: cur.author };

  if (!j.added && !j.program && Date.now() - started < CALL_BY_MS) {
    // Of the piece the art director kept, what it would change is known too.
    const change = on.art.ref === `${cur.run}.${cur.best}` && cur.verdict?.weak === piece.review ? cur.verdict.change : '';
    try {
      const reply = await ask({ ctx, set, cur: j }, head
        ? headRequest(set, piece, { old, foreign, note: j.note, repair: j.repair })
        : refineRequest(set, piece, { note: j.note, change, repair: j.repair }));
      j.program = programOf(reply);
      j.runs = head && reply?.runs === true;
      if (!j.program) throw new Error('The model wrote no program. Try again.');
    } catch (err) {
      if (!/timed out/.test(err.message) || j.thinking === 'low') throw err;
      j.thinking = 'low'; // the same call again, with less thinking
      j.slow = true;
    }
  }

  if (!j.added && j.program && Date.now() - started <= DRAW_BY_MS) {
    const made = head ? await attemptHead({ program: j.program, runs: j.runs }, piece, cur) : await attempt(j.program, ART_H);
    // How far the new picture is from the one it refines. A program can
    // change and draw the same dots: that is not a refinement, whatever
    // its text says, and the owner must not be told that it is one.
    const moved = made.bits && old && !foreign ? apart(unpack(made.bits, head ? HEAD_H : ART_H), dotsOf(old)) : 1;
    const fault = made.failed ?? (!old || foreign
      ? ''
      : j.program === old.program && Boolean(j.runs) === Boolean(old.runs)
        ? 'It is the same program as before.'
        : moved === 0
          ? `It draws the same ${what} as before, dot for dot. Make the change, and make it plain to see at the real size.`
          : moved < UNSEEN
            ? `It draws almost the same ${what} as before: ${(moved * 100).toFixed(1)}% of the ink is in another place, which no one will see. Make the change plain to see at the real size.`
            : '');
    ctx.log(`refine ${what}: ${fault || 'drew'}`);
    if (fault && j.repair) throw new Error(`The ${what} was not ${old ? 'refined' : 'made'}: ${fault}`);
    if (fault) { // back to the designer once, with the fault
      j.repair = { program: j.program, failed: fault, ...(j.runs ? { runs: true } : {}) };
      delete j.program;
    } else {
      // The new version joins the run of the artwork on show.
      const list = head ? on.art.run.heads : on.art.run.pieces;
      const letter = head ? 'h' : 'u';
      const id = `${letter}${1 + Math.max(0, ...list.filter(v => v.id[0] === letter).map(v => Number(v.id.slice(1)) || 0))}`;
      list.push(head ? { id, for: piece.id, program: j.program, bits: made.bits, ...(j.runs ? { runs: true } : {}) } : { id, ...carried(null, piece), program: j.program, bits: made.bits });
      const ref = `${on.art.run.run}.${id}`;
      // for the art director: the new version and the one it replaces
      j.made = ref;
      j.from = old && !foreign ? (head ? on.head.ref : on.art.ref) : '';
      if (head) cur.head = ref;
      else cur.shown = ref;
      // Only so many stay: the oldest that is not on show goes.
      const kind = list.filter(v => v.id[0] === letter);
      if (kind.length > KEEP_MADE) list.splice(list.indexOf(kind.find(v => v.id !== id)), 1);
      j.added = `${old && !foreign ? `Refined the ${what}: ${Math.max(1, Math.round(moved * 100))}% of it changed` : `Made the ${what}`}. See the preview.${made.problems.length ? ` It may print badly: ${made.problems.join(' ')}` : ''}`;
    }
  }

  let data;
  let note = j.slow ? 'Gemini was slow. Trying again with less thinking.' : j.repair && !j.program ? `The ${what} did not draw. Mending it.` : 'Drawing.';
  // The new version goes on show as soon as it is drawn. Then the art
  // director looks at it, in a request of its own when the designer's
  // call left no time. A review that fails loses nothing but its sentence.
  if (j.added && !j.shown && Date.now() - started <= DRAW_BY_MS) {
    data = await dataOf(cur, ctx.log);
    j.shown = true;
  }
  if (j.shown && !j.reviewed && Date.now() - started < CALL_BY_MS) {
    const find = (ref, list) => {
      const [r, id] = String(ref).split('.');
      return runsOf(cur).find(x => String(x.run) === r)?.[list].find(v => v.id === id);
    };
    const version = find(j.made, head ? 'heads' : 'pieces');
    const before = j.from ? find(j.from, head ? 'heads' : 'pieces') : undefined;
    try {
      if (!version || (!head && !before)) throw new Error('the version is not there');
      const reply = await ask({ ctx, set, cur: j }, reviewRequest(set, { head, piece: onShow(cur).art.version, version, before, note: j.note }));
      j.said = text(reply?.review, 300);
      if (j.said) version.review = j.said;
    } catch (err) {
      ctx.log(`! the review failed: ${err.message}`);
      j.unsaid = err.message.slice(0, 160);
    }
    j.reviewed = true;
  }
  if (j.shown) note = `${j.added} Asking the art director.`;
  if (j.shown && j.reviewed) {
    const review = j.said ? ` Art director: ${j.said}` : j.unsaid ? ` The art director did not answer: ${j.unsaid}` : '';
    note = `${j.added}${review}${j.out?.length ? ` Made by ${j.by || 'the default model'}: ${j.out.join(' and ')} did not answer.` : ''}${wayLine(j)}${usedLine(j.spent)}`;
    delete cur.job;
  }
  return { state: { ...state, current: cur }, ...(data ? { data } : {}), more: Boolean(cur.job), note };
}

// What a face with no head prints at its top: bare paper and the rule.
const NO_HEAD = 'h0';
const bare = () => {
  const dots = new Uint8Array(FACE.wide * HEAD_H);
  dots.fill(1, FACE.rule * FACE.wide, (FACE.rule + 2) * FACE.wide);
  return dots;
};

// The versions, for the slip's page (slips.get): every direction, revision
// and refinement that drew, as a picture, with the one the art director
// chose first, the one it kept, and the one on show; then the heads, as
// a set of their own. When earlier runs are kept too, each set names its
// run. Where there are heads, the first of them is "No head": the owner
// can always print the plain rule in place of a head. Each artwork has
// its word as `caption`, and as `remarks` what in the book it starts
// from and what the art director said of it: the owner sees the tie to
// the book, or that there is none, and why a piece was chosen, kept or
// passed over. A refinement was shown to no one and has no remark of the
// art director's; a head has none at all. `refine` lists what the owner may ask to have refined now, each
// with the legend of its key. `note` is what could not be drawn or made in
// the latest run.
export function choices({ state }) {
  const cur = state?.current;
  if (!Array.isArray(cur?.pieces) || !cur.pieces.every(p => p.id)) return { items: [] };
  const done = cur.stage === 'done';
  const on = onShow(cur);
  const runs = runsOf(cur).filter(r => r.pieces.some(drawn));
  const several = runs.length > 1;
  const items = runs.flatMap(r => [
    ...r.pieces.filter(drawn).map(p => ({
      id: `${r.run}.${p.id}`,
      label: labelOf(p.id),
      caption: p.word,
      status: p.id === r.best ? 'Kept' : p.id === r.picked ? 'Chosen' : '',
      ...(p.source || p.review || p.seen ? { remarks: [p.source ? `From the book: ${p.source}` : '', p.seen ? `Designer, on looking again: ${p.seen}` : '', p.review ? `Art director: ${p.review}` : ''].filter(Boolean) } : {}),
      image: toPng(dotsOf(p)),
      shown: `${r.run}.${p.id}` === on.art?.ref,
      ...(several ? { group: `Generate ${r.run}` } : {}),
    })),
    ...r.heads.filter(drawn).map(h => ({
      id: `${r.run}.${h.id}`,
      label: labelOf(h.id),
      status: h.runs ? 'Runs on' : '',
      ...(h.review || h.seen ? { remarks: [h.seen ? `Designer, on looking again: ${h.seen}` : '', h.review ? `Art director: ${h.review}` : ''].filter(Boolean) } : {}),
      image: toPng(dotsOf(h)),
      height: HEAD_H,
      shown: `${r.run}.${h.id}` === on.head?.ref,
      group: several ? `Generate ${r.run}, heads` : 'Heads',
    })),
  ]);
  const first = items.findIndex(v => v.height === HEAD_H);
  if (done && first >= 0) {
    items.splice(first, 0, { id: NO_HEAD, label: 'No head', status: '', image: toPng(bare()), height: HEAD_H, shown: !on.head, group: items[first].group });
  }
  const refine = done && on.art
    ? [{ id: 'art', label: 'Refine artwork' }, { id: 'head', label: on.head ? 'Refine head' : 'Make head' }]
    : [];
  // The last objection is the kept piece's remark. It is a note of its own
  // only for a piece from before each artwork kept what was said of it.
  const doubts = done && cur.verdict && !cur.verdict.good && cur.verdict.weak && !byId(cur, cur.best)?.review ? `The art director's doubts: ${cur.verdict.weak}` : '';
  const cost = done && usedLine(cur.spent) ? `Generate ${cur.run ?? 1}:${usedLine(cur.spent)}` : '';
  const note = [doubts, ...(cur.lost ?? []), cost].filter(Boolean).join(' ');
  return { items, ...(refine.length ? { refine } : {}), ...(note ? { note } : {}) };
}

// Put another version on show (slips.choose): an artwork, a head, or no
// head. What is on show becomes the template's stored sample, so the
// preview shows it and Print prints it. The other of the two stays as it
// was.
export async function choose({ state, ctx, choice }) {
  const cur = state?.current;
  const none = String(choice) === NO_HEAD;
  const [run, id = ''] = String(choice).split('.');
  const from = Array.isArray(cur?.pieces) ? runsOf(cur).find(r => String(r.run) === run) : null;
  const head = none || id.startsWith('h');
  const version = none ? Array.isArray(cur?.pieces) : (head ? from?.heads : from?.pieces)?.find(v => v.id === id && drawn(v));
  if (!version) throw new Error('That version is not there. Generate again.');
  if (cur.stage !== 'done') throw new Error('Wait until Generate is ready.');
  const next = { ...cur, [head ? 'head' : 'shown']: none ? '' : `${from.run}.${id}` };
  return { state: { ...state, current: next }, data: await dataOf(next, ctx.log) };
}

// Print: the template with its stored sample, which is what is on show.
export async function run({ state, ctx }) {
  if (!state.current) throw new Error('Generate a design first.');
  const tpl = await ctx.getTemplate(templates[0]);
  if (!tpl) throw new Error(`template "${templates[0]}" not found`);
  const data = typeof tpl.data === 'string' ? JSON.parse(tpl.data || '{}') : tpl.data || {};
  const job = await ctx.createJob({ template: tpl.template, data, name: `Bookmark: ${state.current.title}` });
  ctx.log(`>> ${templates[0]}: ${job.id}`);
  return { state };
}
