# The Bookmark's head: work in progress

Only the top 5 to 8 mm of a bookmark shows while the book is closed. This
folder holds the work on what goes there. None of it is in the slip yet.

## The direction

- The artwork has the whole front: 248 by 944 dots from the fold.
- The title and the author lie over it on a cleared plate.
- The top 56 rows, above the title, are the head.
- The head is a second, small picture that answers the piece: the piece
  going on above the title, or something at the piece's other end.
- It is never an icon: nothing small, centred and alone. It fills its strip,
  is seen close, is cut by the strip's edges, and has mass, light and
  texture.

## What was tried and refused

- The artwork first, with the text under it.
- A band cut from the artwork by a rule (its busiest slice).
- Small objects at the head: a chalk stick, footsteps, one fish.

## Files

- `mock.mjs`: six heads made by hand on the six trial pieces.
  `mock-fronts.png` and `mock-tips.png` are its pictures.
- `brief.mjs`: writes `brief.txt`, the slip's brief changed for this
  direction.
- `face.mjs`: draws one front from a program, with its text and its
  enlarged tip.
- `sheet.mjs`: lays fronts side by side for a look.
- `tips.mjs`: lays the enlarged tips one under the other.
- `trial/`: the trial's programs, five for each book (directions A, B
  and C, then revisions r1 and r2), and `trial.json`, its record.
  `trial-fronts.png` and `trial-tips.png` show the six kept fronts.

## The trial

A stand-in model (Claude Opus, not Gemini) worked through six books with
`brief.txt`: three directions, an art director's pick, two revisions.
Every book kept its second revision. The art director graded its own
kept work:

| Book | Word | Piece | Head |
| --- | --- | --- | --- |
| The Old Man and the Sea | PERSEVERANCE | keep | no |
| Crime and Punishment | DESCENT | keep | no |
| Norwegian Wood | WELL | keep | keep |
| Dune | SAND | no | no |
| Designing Data-Intensive Applications | CLOCKS | no | no |
| Mere Christianity | DIMENSIONS | no | no |

What the trial showed about the brief:

- The head's rules say what a head is not and how it looks. They do not
  say what makes it work on a closed book. Every head became a close crop
  with a black mass or a texture strip: a house style.
- "The piece going on above the title" invites a leftover. The plate
  parts the head from the piece, so the two seldom read as one picture.
- The plate's height is not given. It took rows 56 to 247 on a
  three-line title, a quarter of the field.
- The limit on black is for the whole face. Heads came out at 52% to 62%
  black and one piece has a solid black third, and the tool passed them.
- The tip picture shows 8 mm. The brief says the head is 7 mm and must
  hold at 5 mm, and does not say which 5 mm.
- A `tone` or `hatch` under a small mask still passes over the whole
  field. Programs ran for 3 to 5 seconds and one timed out.

What the model wanted from the kit: an inside test for a shape, masks
that combine, shading held to one shape, hatching that follows a curve,
an offset of a path, and a map of where the print is too black.

To draw a book again:

    node scripts/bookmark-head/face.mjs "Dune" "Frank Herbert" scripts/bookmark-head/trial/h1-r2.js

## Next

1. Decide from the trial: change the brief for the head and try again,
   or build the direction into the slip as it is.
2. If the owner approves the build: the slip's field becomes the whole
   face; the program gets `plate` and `head`; the brief gains THE HEAD;
   the art director judges the head too; the back gets the same with the
   word as its plate; the template, tests, docs and examples follow.
