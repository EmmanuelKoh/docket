// plugins/bookmark.js — a bookmark for the book you name, as a plugin.
//
// It works on request, in two steps, from its Slips page: no schedule, no
// messages.
// - Generate (slips.prepare -> prepare): reads the title, author and
//   direction from config and has the LLM (through ctx.llm) design a
//   drawing for that book, then look at it and revise it. The drawn strip
//   becomes the stored sample of the slip's template, so the slip's
//   preview shows it. Each press makes a new design; pressing again for
//   the same book asks for a different one.
// - Print (slips.run -> run): prints the template with that stored sample.
//   What the preview shows is what prints. No LLM call.
//
// The model does not choose from a set of drawings. It writes the drawing:
// one word for the idea the book turns on, and one to three families of
// lines, each given by formulas for where a point on a line is
// (plugins/bookmark-draw.js has the language). Formulas are arithmetic
// read by our own parser, never run as code.
//
// A model that writes formulas cannot see what they draw, so Generate
// shows it. The first request drafts a design and puts it on show. Then
// the page calls again: the slip draws the design, measures it (ink, how
// much of the face it uses, lines run together or hidden) and sends the
// model the picture and the measurements with one question: is this
// right, and if not, what is the revision. A revision goes on show when it
// has no more measured problems than the design it replaces. That repeats
// until the model calls the drawing good, twice at most. If the second
// look ends in a revision, the model is shown that revision beside the
// design it replaced and chooses which prints, so nothing prints that it
// has not looked at. None of this proves a drawing is good; the owner
// sees it before printing and can generate again.
//
// The strip folds twice: down its length (the right half is blank and ends
// up inside), then across at the dashed line. The front is printed upside
// down at the head of the strip so both faces read upright from the fold.
// The tab at the foot wraps around the front and tucks into its slit.
//
// Config (editable from the Slips page):
//   title        the book's title
//   author       its author (optional)
//   direction    what the drawing should say, in your words (optional)
//   geminiModel  the model that designs. This job needs judgement, so the
//                default is the strongest Gemini, not the account's default
//                model. Blank uses the account's default.

import { z } from 'zod';
import { escapeHtml } from '../render/escape-html.js';
import { EXAMPLES, FUNCTION_NAMES, MARKS, render, VARIABLES } from './bookmark-draw.js';

export const id = 'bookmark';

export const meta = {
  title: 'Bookmark',
  description: 'Designs a bookmark for the book you name and prints it.',
  category: 'reading',
  trigger: 'On request',
};

export const defaults = {
  enabled: true,
  config: { title: '', author: '', direction: '', geminiModel: 'gemini-3.1-pro-preview' },
};

export const configLabels = { geminiModel: 'gemini model' };

// Not plain "Bookmark": an owner may already have a template of that name,
// and a slip prints with whatever stored template carries its name.
export const templates = ['Folded Bookmark'];

// ---- the design the LLM returns ----

const Family = z.object({
  lines: z.number().describe('How many lines in this family, 1 to 60.'),
  x: z.string().describe('Formula for x: -1 is the left edge of the face, 1 the right edge.'),
  y: z.string().describe('Formula for y: 0 is the top of the face, 1 the foot.'),
  heavy: z.string().optional().describe('Formula. A line is drawn heavy when this is above 0. Leave it out for all light lines.'),
  show: z.string().optional().describe('Formula. A line is drawn only where this is above 0. Leave it out to draw whole lines.'),
});
const Mark = z.object({
  shape: z.enum(MARKS),
  x: z.number().describe('-1 to 1'),
  y: z.number().describe('0 to 1'),
});
const Design = z.object({
  idea: z.string().describe('One sentence: what the book turns on, and how the lines show it.'),
  concept: z.string().describe('One English noun for that idea, in capitals.'),
  short: z.string().describe('A code for the title: 2 to 5 capital letters.'),
  families: z.array(Family).describe('One to three families of lines. One is usually right.'),
  marks: z.array(Mark).optional().describe('At most one or two marks. Usually none.'),
});
const Review = z.object({
  good: z.boolean().describe('True only if you would print this drawing as it is.'),
  why: z.string().describe('One sentence: what is right, or what you are changing.'),
  design: Design.describe('The same design if good. The revised design if not.'),
});

const Choice = z.object({
  keep: z.enum(['first', 'second']).describe('The picture to print.'),
  why: z.string().describe('One sentence: why that one.'),
});

const example = e => `${e.about}\n${e.families.map(f => `  lines ${f.lines}\n  x = ${f.x}\n  y = ${f.y}${f.heavy ? `\n  heavy = ${f.heavy}` : ''}${f.show ? `\n  show = ${f.show}` : ''}`).join('\n')}`;

export const BRIEF = `You design the drawing for a bookmark. It is a slip of white thermal paper 36 mm
wide and 140 mm long, printed in black by a receipt printer. Its front carries
the book's title, one word, and one line drawing 30 mm wide and 78 mm tall.
The back carries the word and the drawing again.

GOOD SENSE
- Find what the book turns on: an idea, a tension, a movement. Not its plot
  and not its cover.
- The word names that idea. One plain English noun: INTERDEPENDENCE,
  RECOLLECTION. Not the title, not the genre.
- The drawing is the idea as a system of lines. What the lines do to each
  other is the meaning: paths that depend on each other cross and part,
  things that settle grow short and calm.
- Never draw an object, a scene, a letter or a symbol. No picture of anything.
  If the lines or the white between them start to look like a thing (an eye,
  a hill, a curtain, a target), change them.
- A mark is rare. Use one only when the idea has a single centre. Use a cross
  only for a book about Christian faith.
- Give away nothing about how the book ends.
- If you do not know the book, work from the title and the author's name, and
  stay modest.

GOOD TASTE
- One idea, one system. One family of lines is usually right. Add a second
  only when it answers the first. Never unrelated parts.
- Choose how the lines lie from the idea, before anything else. Lines can run
  down the face, run across it, go round a centre, spread from a point, wind
  as a spiral, close into loops, or stop partway. Lines that run from top to
  foot and sway are the first thing that comes to mind. Use them only when
  the idea is about things that travel side by side.
- Order with a slow change. Each line is almost like its neighbour, and the
  small difference builds across the family. That is where the beauty is.
- Be plain. The change across the family must be easy to see at arm's length.
  Evenly spaced lines with a slight wobble say nothing. Lines that move a lot
  need room: use fewer of them, with wide gaps.
- Restraint. 8 to 40 lines in all. The white paper is part of the drawing.
- Use the tall face: the drawing should run most of its height and width.
  Keep it balanced about the centre line, or give it one clear lean.
- No randomness for its own sake. Use noise only for unevenness that means
  something.
- Lines may cross. Lines that run side by side must stay apart. Where lines
  draw together, end them with show before they touch.
- A heavy line every few lines gives rhythm. Most lines stay light. Put the
  heavy lines where the idea has weight, not at the edges like a frame.

THE LANGUAGE
A drawing is one to three families of lines. A family is N lines. A point
moves along each line as t goes from 0 to 1, and two formulas say where the
point is: x from -1 (left edge) to 1 (right edge), y from 0 (top) to 1 (foot).

On paper one unit of x is 15 mm and one unit of y is 78 mm. Adding to y moves
a point down. A line is 0.25 mm thick, 0.5 mm when heavy. Keep lines that run
down the face at least 0.05 apart in x, and lines that run across it at least
0.012 apart in y. A drawing that runs past the face is shrunk to fit it.

A formula may use only:
- numbers, + - * / ^ and brackets
- ${VARIABLES.join(', ')}
  i is the line's number from 0. n is how many lines. u is i scaled 0 to 1
  (the first line 0, the last line 1). c is i scaled -1 to 1, and 0 on the
  middle line of an odd family. t runs along the line. v is 0 on the front
  and 1 on the back, never between. pi is 3.14159.
- ${FUNCTION_NAMES.join(', ')}
  mod(a, b), step(edge, x) is 1 when x is at least edge, clamp(x, lo, hi),
  mix(a, b, k). noise(x) is one smooth curve that runs from -1 to 1 and
  changes over about one unit of x: put i in its argument to give each line
  its own. sqrt and log of a negative number, and pow of a negative base,
  give no number and break the line: use abs.
Angles are in radians. There is no "if": use show to hide part of a line.
Each formula stands alone. It cannot use another formula or a name of your
own, so write out again what two formulas share.

Beside x and y a family may have:
- heavy: the whole line is heavy when this is above 0.
- show: the line is drawn only where this is above 0.

The back draws the same formulas with v = 1. Use v to make the back a
variation of the front: a turn, a later moment. If no formula uses v, the
back is the front turned top to foot.

The design also has "short": a code for the title, printed small. Its
initials or its main word, 2 to 5 capital letters.

How lines can lie, as bare skeletons. A drawing is what you do to one.
  down the face     x = 0.9*c                       y = t
  across the face   x = 2*t - 1                     y = 0.05 + 0.9*u
  round a centre    x = 0.9*u*cos(2*pi*t)           y = 0.5 + 0.17*u*sin(2*pi*t)
  out from a point  x = 0.9*t*cos(2*pi*u)           y = 0.5 + 0.17*t*sin(2*pi*u)
  a spiral          x = 0.9*t*cos(2*pi*(5*t + u))   y = 0.5 + 0.17*t*sin(2*pi*(5*t + u))
With 0.17 a round form is a true circle, 27 mm across. The face is tall, so a
round form is usually stretched down it (up to 0.45) or its centre moves.

Four finished drawings in this language, to show how it is used. Do not copy
them and do not make a variation of one. Invent the drawing for the book.

${EXAMPLES.map(example).join('\n\n')}`;

// What the model sent, made safe to draw and to print: the words reduced
// to capitals, the lists cut to size. Formulas stay as written; the
// drawing code reads them and reports the ones it cannot.
function normalize(raw) {
  const caps = (s, max, fallback) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, max) || fallback;
  const text = (s, max) => (typeof s === 'string' ? s.slice(0, max) : undefined);
  const families = (Array.isArray(raw?.families) ? raw.families : []).slice(0, 3).map(f => ({
    lines: Math.min(60, Math.max(1, Math.round(Number(f?.lines) || 1))),
    x: text(f?.x, 400) ?? '',
    y: text(f?.y, 400) ?? '',
    ...(text(f?.heavy, 400) ? { heavy: text(f.heavy, 400) } : {}),
    ...(text(f?.show, 400) ? { show: text(f.show, 400) } : {}),
  }));
  const marks = (Array.isArray(raw?.marks) ? raw.marks : []).slice(0, 2)
    .filter(m => MARKS.includes(m?.shape) && Number.isFinite(m?.x) && Number.isFinite(m?.y))
    .map(m => ({ shape: m.shape, x: Math.min(1, Math.max(-1, m.x)), y: Math.min(1, Math.max(0, m.y)) }));
  return {
    idea: text(raw?.idea, 300) ?? '',
    concept: caps(raw?.concept, 18, 'READING'),
    short: caps(raw?.short, 5, 'BOOK'),
    families,
    marks,
  };
}

// ---- the print's data ----

// The largest serif size at which the title sets in the room above the
// drawing: the longest word within the face, and the lines within 150
// dots. Widths are estimates (capitals and lowercase of DejaVu Serif), kept
// wide so the real setting never runs over.
function titleSize(title) {
  const width = (s, size) => [...s].reduce((sum, ch) => sum + (ch === ' ' ? 0.32 : /[A-Z0-9]/.test(ch) ? 0.76 : 0.62) * size, 0);
  const words = title.split(/\s+/).filter(Boolean);
  for (const size of [44, 41, 37, 33, 30, 27, 24, 21]) {
    if (words.some(w => width(w, size) > 256)) continue;
    let lines = 1;
    let used = 0;
    for (const w of words) {
      const next = used ? used + width(` ${w}`, size) : width(w, size);
      if (next > 256) { lines += 1; used = width(w, size); } else used = next;
    }
    if (lines * size * 1.16 <= 150) return size;
  }
  return 19;
}

export function bookmarkData({ title, design, number, art = render(design) }) {
  return {
    n: String(number).padStart(2, '0'),
    short: design.short,
    concept: design.concept,
    concept_size: design.concept.length > 13 ? 21 : 24,
    title: escapeHtml(title),
    title_size: titleSize(title),
    front_art: art.front_art,
    back_art: art.back_art,
  };
}

// The seeded template's sample (scripts/build-bookmark-template.mjs).
export const sample = {
  title: 'Moby-Dick',
  number: 1,
  design: { idea: '', concept: 'PURSUIT', short: 'MOBY', families: EXAMPLES[3].families, marks: [] },
};

// ---- generate, then print ----

const settings = config => ({
  title: String(config.title ?? '').trim().slice(0, 120),
  author: String(config.author ?? '').trim().slice(0, 80),
  direction: String(config.direction ?? '').trim().slice(0, 300),
  model: String(config.geminiModel ?? '').trim() || undefined,
});

// How many times the model looks at its drawing after the first draft.
const MAX_LOOKS = 2;

// Gemini's guide for its 3 series says to leave the temperature at 1: lower
// values can make those models loop or do worse.
const TEMPERATURE = 1;

const sameFormulas = (a, b) => JSON.stringify(a.families) === JSON.stringify(b.families);
const copied = design => EXAMPLES.some(e => sameFormulas(e, design));

// One LLM call. When the provider refuses the slip's own model (an id it
// does not know, or one the key has no access to or no quota for), the
// account's default model answers and `fellBack` says so.
async function ask(ctx, model, req) {
  try {
    return { reply: await ctx.llm.generateObject({ ...req, model }), fellBack: false };
  } catch (err) {
    if (!model || !/^Gemini (403|404|429)\b/.test(err.message)) throw err;
    ctx.log(`! model "${model}" did not answer (${err.message.slice(0, 80)}); using the default model`);
    return { reply: await ctx.llm.generateObject(req), fellBack: true };
  }
}

// Draw a design and list what is wrong with it as a print.
function judge(design) {
  const art = render(design);
  const problems = [...art.problems];
  if (copied(design)) problems.unshift('This is one of the examples, not a drawing for this book. Invent one.');
  return { design, art, problems };
}

const pct = n => Math.round(n * 100);

// What the model is asked when it looks at its drawing.
function lookPrompt(task, { design, art, problems }) {
  const { facts } = art;
  return [
    BRIEF,
    task,
    `Your design: ${JSON.stringify(design)}`,
    'The picture is that design as it will print: the front face, 248 by 640 dots.',
    `Measured: ${facts.lines} strokes drawn (a line that show breaks counts once for each piece), ink on ${pct(facts.ink)}% of the face, ${pct(facts.width)}% of the width and ${pct(facts.height)}% of the height used.`,
    problems.length ? `It cannot print like this:\n${problems.map(p => `- ${p}`).join('\n')}` : 'It is fit to print. Whether it is good is for you to judge.',
    'Look at the picture as its designer. Does it show the idea, or is it only a pattern? Would the same drawing do as well for another book? Does it look like a thing? Is it one system? Does it sit well on the tall face, with room to breathe? Is any line crowded, broken or stray? Would you be glad to print it?',
    'If it is right, answer good and return the design unchanged. If it is not, answer not good, say what you are changing, and return the revised design.',
  ].join('\n\n');
}

// What the model is asked when its last look ended in a revision: the
// revision has not been seen, so it chooses between the two.
function choosePrompt(task, first, second) {
  const state = ({ problems }) => (problems.length ? `It cannot print like this: ${problems.join(' ')}` : 'It is fit to print.');
  return [
    BRIEF,
    task,
    `Picture 1 is the design you had: ${JSON.stringify(first.design)}\n${state(first)}`,
    `Picture 2 is your revision of it, which you have not seen until now: ${JSON.stringify(second.design)}\n${state(second)}`,
    'Each picture is the front face as it will print, 248 by 640 dots. Look at both as their designer and choose the one to print: first or second. Choose the one that shows the idea more plainly and sits better on the face.',
  ].join('\n\n');
}

const png = ({ art }) => ({ mimeType: 'image/png', data: art.look.split(',')[1] });
const sameDrawing = (a, b) => sameFormulas(a, b) && JSON.stringify(a.marks) === JSON.stringify(b.marks);

// Generate, one LLM call a request: the route that runs this has 60
// seconds and a call may take 45 of them.
// - The first request drafts a design. Its drawing becomes the data the
//   template's stored sample becomes (slips.prepare saves it), and `more`
//   asks the page to call again.
// - Each later request (resume) shows the model the design on show, drawn
//   and measured, and takes its revision if that has no more measured
//   problems than what it replaces. This ends when the model calls the
//   drawing good or has looked MAX_LOOKS times.
// - A revision made at the last look has not been seen. One more request
//   shows the model that revision beside the design it replaced, and the
//   model chooses which prints. So what prints was always looked at.
// state.current is the design on show (`before` is the design its unseen
// revision replaced); state.count numbers the books (a new design for the
// same book keeps its number).
export async function prepare({ config, state, ctx, resume }) {
  const { title, author, direction, model } = settings(config);
  if (!title) throw new Error('Type a title in the settings and save.');
  const started = Date.now();

  const key = [title, author, direction].join('|').toLowerCase();
  const current = state.current?.key === key ? state.current : null;
  const book = `"${title}"${author ? ` by ${author}` : ''}`;
  const about = [`The book: ${book}.`, direction ? `The reader asks: ${direction}` : ''].filter(Boolean).join('\n');
  const note = fellBack => (fellBack ? `The model ${model} did not answer. The default model made this design.` : undefined);
  const failed = what => (err) => {
    ctx.log(`! ${what} failed: ${err.message}`);
    return null;
  };

  if (resume && current && !current.settled && current.before) {
    const first = judge(current.before);
    const second = judge(current.design);
    const answer = await ask(ctx, model, {
      schema: Choice,
      prompt: choosePrompt(about, first, second),
      images: [png(first), png(second)],
      temperature: TEMPERATURE,
    }).catch(failed('the choice'));
    const kept = answer?.reply.keep === 'first' ? first : second; // no answer: what is on show stays
    const { before: _, ...rest } = current;
    if (answer) ctx.log(`chose for ${book}: the ${answer.reply.keep}, ${answer.reply.why} in ${Date.now() - started} ms`);
    return {
      state: { ...state, current: { ...rest, design: kept.design, settled: true } },
      data: bookmarkData({ title, design: kept.design, number: current.number, art: kept.art }),
      more: false,
      note: note(answer?.fellBack),
    };
  }

  if (resume && current && !current.settled && current.looks < MAX_LOOKS) {
    const shown = judge(current.design);
    const answer = await ask(ctx, model, {
      schema: Review,
      prompt: lookPrompt(about, shown),
      images: [png(shown)],
      temperature: TEMPERATURE,
    }).catch(failed('the look'));
    if (!answer) { // keep what is on show
      return { state: { ...state, current: { ...current, settled: true } }, data: bookmarkData({ ...current, art: shown.art }), more: false };
    }
    const { reply: review, fellBack } = answer;
    let kept = shown;
    if (!(review.good && !shown.problems.length)) {
      const revised = judge(normalize(review.design));
      const better = revised.art.facts.ink > 0 && revised.problems.length <= shown.problems.length;
      if (better && !sameDrawing(revised.design, shown.design)) kept = revised;
    }
    const looks = current.looks + 1;
    const unseen = kept !== shown && looks >= MAX_LOOKS; // the last look revised: the choice comes next
    const settled = !unseen && (review.good || looks >= MAX_LOOKS); // good with problems left: it stands by the draft; stop asking
    ctx.log(`looked at ${book} (${looks}): ${review.good ? 'good' : `revised, ${review.why}`} (${kept.problems.length} problems left) in ${Date.now() - started} ms`);
    return {
      state: { ...state, current: { ...current, design: kept.design, looks, settled, ...(unseen ? { before: shown.design } : {}) } },
      data: bookmarkData({ title, design: kept.design, number: current.number, art: kept.art }),
      more: !settled,
      note: note(fellBack),
    };
  }

  const task = [
    about,
    current ? `Your last design for this book was ${current.design.concept}: ${current.design.idea || 'no note'} Make a different one: another idea, or the same idea as a clearly different system of lines.` : '',
  ].filter(Boolean).join('\n');
  const { reply, fellBack } = await ask(ctx, model, { schema: Design, prompt: `${BRIEF}\n\n${task}`, temperature: TEMPERATURE });
  const made = judge(normalize(reply));
  if (!made.art.facts.ink) throw new Error('The design did not draw. Generate again.');

  const count = Number.isInteger(state.count) ? state.count : 0;
  const number = current ? current.number : count + 1;
  ctx.log(`drafted ${book}: ${made.design.concept} (${made.problems.length} problems) in ${Date.now() - started} ms`);
  return {
    state: { ...state, count: Math.max(count, number), current: { key, title, number, design: made.design, looks: 0, settled: false } },
    data: bookmarkData({ title, design: made.design, number, art: made.art }),
    more: true,
    note: note(fellBack),
  };
}

// Print: the template with its stored sample, which is the design on show.
export async function run({ state, ctx }) {
  if (!state.current) throw new Error('Generate a design first.');
  const tpl = await ctx.getTemplate(templates[0]);
  if (!tpl) throw new Error(`template "${templates[0]}" not found`);
  const data = typeof tpl.data === 'string' ? JSON.parse(tpl.data || '{}') : tpl.data || {};
  const job = await ctx.createJob({ template: tpl.template, data, name: `Bookmark: ${state.current.title}` });
  ctx.log(`>> ${templates[0]}: ${job.id}`);
  return { state };
}
