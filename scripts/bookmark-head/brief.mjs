// The trial's brief: the slip's own brief, with the object and the medium
// changed for artwork that has the whole face and a head.
import fs from 'node:fs';
import { BRIEF } from '../../plugins/bookmark.js';
import { GUIDE } from '../../plugins/bookmark-kit.js';
const cut = (text, from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a); if (a < 0 || b < 0) throw new Error(`not found: ${from}`); return [text.slice(0, a), text.slice(b)]; };
const [before, after] = cut(BRIEF, 'THE OBJECT', 'WHAT IS ASKED');
const OBJECT = `THE OBJECT
A slip of white thermal paper, 36 mm wide and 140 mm long, printed by a receipt
printer and folded at its top. The artwork has the whole front: a field 31 mm
wide and 118 mm tall, from the fold down. The book's title and its author are
set over the artwork, near the top, on a plate of bare paper. Nothing prints
under them.
It is held in the hand and seen at reading distance, at its real size. It lives
in a book for weeks. Then someone keeps it or throws it away.

THE HEAD
The top 7 mm of the field, above the title, is the head. While the bookmark is
in a closed book the head is all that shows, for weeks. The rest is seen when
the book is open.
- The head is a second, small picture that answers the piece. It may be the
  piece going on above the title. It may be what stands at the piece's other
  end: what made it, where it leads, what is over it. Which, is yours to decide.
- It is not an icon. Nothing small, centred and alone. It fills its strip, is
  seen close, is cut by the strip's edges, and has mass, light and texture
  like the piece.
- It must hold when only 5 mm of it shows.
- It gets the same judgment as the piece. It belongs to this book and to this
  piece, and it is drawn with the same care.

`;
let brief = before + OBJECT + after;
const range = `- Use the whole range the medium has: mass against line, large against small,
  crowded against empty, order against its breaking, solid black against bare
  paper.`;
if (!brief.includes(range)) throw new Error('the range bullet moved');
brief = brief.replace(range, `- Use the whole range the medium has: mass against line, large against small,
  near against far, crowded against empty, order against its breaking, solid
  black against bare paper. A shape read whole against bare paper, a row of
  things growing small as it goes away, a ground under them: these are in
  reach.`);
const MEDIUM = `THE MEDIUM
You write a program in JavaScript that draws the front dot by dot. The program
is a list of statements. It may use the language, Math, and these and nothing
else:
${GUIDE.replace('the field: 248 by 640 dots.', 'the field: 248 by 944 dots.')}
  plate.top, plate.bottom   the rows the title and the author cover. Whatever
                            you draw from plate.top to plate.bottom is not
                            printed.
  head                      56: rows 0 to 55 are the head.
There is no text: no letters and no numerals. The program must finish in two
seconds: one or two passes over every dot of the field with light arithmetic,
or about a million steps of a simulation. It may be 12000 characters long.

Program whatever the idea needs: constructions, growth, flow, packing,
tilings, simulations, fields, recursion, chance, hatching, stipple, the plot of
a function, a structure taken from the shape of the book itself. These are
possibilities, not a list to choose from. What is interesting as mathematics
is not thereby good as a picture.`;
fs.writeFileSync(new URL('./brief.txt', import.meta.url), `${brief}\n\n${MEDIUM}\n`);
console.log('wrote brief.txt', (brief + MEDIUM).length, 'characters');
