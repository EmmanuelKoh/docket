# Bookmark lab, 2026-12-11

The record of a night of tests on why the Bookmark slip's artwork falls short
of its samples, and of what was tried to bring cheap models (Claude Haiku,
Gemini 3.1 Flash-Lite) up to them. This folder keeps the sources: drawing
tools, briefs, process prompts, the Opus programs used as examples, and
summary pictures in `pictures/`. The raw outputs (every program and picture
of every run) stay on the maintainer's machine in `data/bookmark-lab/2026-12-11/`,
which git ignores; the paths below name files there. `<repo>` in the sources
stands for the repository's root. The scripts were run from there and are
kept as a record, not as maintained tools.

## Where to look first

- `scratch/compare-cp.png`: Crime and Punishment from each model at real size,
  with program lengths: the sample (Claude Opus, trial process), Haiku, Gemini 4
  Hydrogen at low and at medium, Gemini 3.1 Flash-Lite.
- `scratch/haiku/strip.png`, `scratch/sonnet/strip.png`, `scratch/opus/strip.png`:
  Claude stand-ins on Crime and Punishment, draft and four rounds of draw, look
  and fix, under my short probe brief (`brief.txt` in each folder). Each folder
  holds ideas.md, log.md and every program (draft.js, r1.js to r4.js, final.js).
- `scratch/draw3/trial/`: the head trial (Opus stand-ins, the slip's brief from
  before PR 50 plus the head). `six.png` and `six-tips.png` are the six kept
  fronts; Norwegian Wood is g3 (kept r2, the inside of the well), The Old Man and
  the Sea g1, Crime and Punishment g2. `g*.json` hold each book's word, head and
  reason. The programs are also on branch `bookmark-head`, in
  `scripts/bookmark-head/trial/`.
- The artwork samples (Hemingway, Dune and the rest) are in the repo:
  `scripts/bookmark-examples.json`, pictured in `docs/images/bookmark-examples.png`.

## Gemini runs

`eval-runs/` and `scratch/variants-data/bookmark-eval/` hold the runs of
`scripts/bookmark-eval.mjs`. Each folder has sheet.png, versions-<book>.png,
run.json (words, sources, reviews, tokens, programs) and log.txt.

- `202612120102-run`: Gemini 4 Hydrogen, Crime and Punishment, paid key by
  accident (about 11 cents), thinking cut to low after a 45 s timeout.
- `202612120112-run`: Hydrogen, free key, Dune only (two books timed out).
- `202612120122-run`: Hydrogen at medium, free key, Crime and Punishment.
- `202612120137-flash-now`: Gemini 3.8 Flash, The Old Man and the Sea, no look.
- `202612120155-look-oms` (variants-data): 3.8 Flash with the second look. Its
  pictures were lost when the daily limit stopped it; only the log is left.
- `202612120217-look36-oms` (variants-data): Gemini 3.6 Flash with the second
  look, The Old Man and the Sea. The look fixed slips, not taste.
- `*-fake*`, `*-keep`: runs against the scripted Gemini (`scratch/refine/fake-gemini.mjs`).

`scratch/probe/`: Flash-Lite probes. `strip-gemini-3.1-flash-lite-low-crime.png`
is four look-and-fix rounds on the Hydrogen room (1 cent, no improvement);
`search-gemini-3.1-flash-lite-low-crime.png` is ideas, drafts and variants
chosen by the critic (0.7 of a cent, blobs; its critic approved a black ellipse).

## What was found

- The pipeline never reached the samples. The samples came from Claude Opus
  that could draw and look at its programs many times, three directions first,
  deep revisions that changed the point of view.
- Gemini (Hydrogen, 3.8 Flash, 3.6 Flash) draws blind, writes short programs
  (300 to 900 characters) and makes diagrams and stock ideas. Its art director
  judged fairly. More thinking (medium, no timeout) did not help. One second
  look fixed slips (a wrong count, a stray shape), not taste.
- Flash-Lite fails both as designer and as critic. Haiku makes stock pictures.
  Sonnet and Opus under my probe brief and narrow loop made illustrations (a
  door with an eye, an axe in a coat lining) with dense engraving texture; the
  rounds only polished the first draft. Cause: my brief asked for a particular
  thing and dense marks, and my loop allowed one small change per round.
- Measured cost per Generate: Hydrogen 11 to 19 cents, 3.8 Flash about 13
  cents, Flash-Lite under 1 cent. Thinking is most of the cost.
- The slip's 45 s call limit drops the designer's call (it takes 50 to 150 s),
  after which every call thinks at low.
- The line-spacing print: lines across the face need a 2-dot gap, lines down
  the face hold a 1-dot gap, white lines need 2 dots (`scratch/fuse/`).

## Next, as proposed

1. Run Opus once more on Crime and Punishment with the trial's brief and
   process, to confirm the method reaches the samples.
2. If it does, build that process into the slip on Claude's API: the trial's
   brief, a designer with a drawing tool that draws and looks as each step
   needs, deep revisions, the art director judging by looking.
3. Test it through the API on three books (about 2 to 4 dollars on Opus) and
   judge the sheets before shipping. Needs an Anthropic API key in Vercel.

## Opus method run (late evening)

`opus-method/`: Claude Opus stand-ins (not Gemini) on Crime and Punishment
with the slip's words from main, minus the PR 50 source rule, plus the owner's
note that strokes may swell and taper. The designer could draw and look
(`lab.mjs draw`); the art director saw only the pictures. `prompts.mjs` builds
each step's prompt from plugins/bookmark.js; `strip.mjs` lays pictures side by
side; `sample/` holds the sample stairwell drawn by the same tools.

- `run/directions.png`: A THRESHOLD (eyes in a door crack), B GAIN (the stone
  over the purse), C ALMS (a coin sinking in a river). All illustrations.
  21 minutes, 187K tokens, 62 tool calls; A was redrawn six times and moved from
  abstract lines to the door because the lines "read as a cord".
- `run/verdict-pick.json`: the art director found all three weak, chose A, and
  asked only for larger eyes.
- `run/revision.png`: r1, a cartoon door with eyes. Stopped there.
- Found: the failure is in the ideas, not the drawing; looking made the
  designer more literal; the process cannot leave a weak set of directions.
  In the head trial Opus's own art director kept 3 of 6 pieces and 1 of 6
  heads, so the samples are the books that came out well, each from one run.
- Proposed next: ideas in words first (about eight), the art director cuts
  the literal ones and picks three to draw, and one more round of ideas when
  all three drawn pieces are weak.

## Brief test and Haiku rerun (late evening)

- `brief-test/`: Opus and Haiku, slip brief and trial brief, three directions
  each written before drawing and drawn once (`slip-brief.png`,
  `trial-brief.png`, `heads*.png`). Writing first gave far fewer props; the
  brief made little difference; Haiku copied the trial brief's example.
- `haiku-v2/`: Haiku as designer with a new brief (`brief.txt`: marks section,
  measured paper rules, no 60% rule, no picture examples, one program for the
  head and the piece), a tool library (`lib.js`: wander, follow, contours,
  stroke, swell, taper, inside, shade) and `col.mjs` (draws the column in the
  slip's printed layout). Eight ideas per book in words, cut by an Opus and a
  Haiku art director (`director.txt`), every kept idea drawn twice by Haiku.
  `run.html` shows it all. Best: LINE and CURRENT (Old Man and the Sea),
  LAZARUS (Crime and Punishment). Judging ideas in words was unreliable for
  both judges.

## The trial's exact setup with Haiku

`trial-haiku/`: the head trial's prompt word for word (`trial-prompt-original.txt`),
one Haiku agent per book, same brief and tools, on The Old Man and the Sea,
Crime and Punishment and Norwegian Wood. `compare.html` sets each above the
Opus trial for the same book. Haiku kept SKELETON (a white spine through
dots), AXE (three slashes) and GRAIN (wood grain and a knot), and graded its
own work no. Same setup, Opus far ahead: the setup is necessary (Opus did
worse in fragmented setups) but not enough.

## The trial's setup with Gemini 3.1 Flash-Lite

`trial-gemini.mjs` runs the trial's steps as one Gemini conversation per book
(free key only), drawing with scratch/draw3's tools and sending the sheets back
as pictures. `trial-3.1-flash-lite/`: 16 calls, about 5 cents at the paid
price, free key used. Old Man: a fat sine wave (graded itself yes). Crime and
Punishment: a checkerboard dither with a white circle (yes). Norwegian Wood:
every version drew nothing (no). `trial-compare.html` shows Flash-Lite, Haiku
and Opus for each book.

## Code

- Branch `bookmark-eval` (pushed, no PR): `scripts/bookmark-eval.mjs`, the Gemini
  layer reading every part of an answer, the longer wait for scripts.
- Branch `bookmark-look` (pushed, no PR): the designer's second look, behind a
  test switch.
- Branch `bookmark-head` (draft PR 48): the head trial's brief and programs.
- The free-tier test key is in `~/.config/docket/gemini-free-key`. The paid key
  is never to be used for tests.

## New process with cheap models (late evening)

`kit2/`: `brief2.txt` (marks section, measured paper rules, head continues the
piece where it suits it or is clearly related), `lib2.js` (tools incl. recede,
family, light, view), `face2.mjs` (says why a program drew nothing; flags an
icon head and an even piece). `trial-haiku2/` (Haiku) and
`trial-3.1-flash-lite-v2/` (Flash-Lite, free key, 19 calls, about 7 cents at
the paid price), each writing its own book sheet first. `trial-compare-v2.html`
sets them beside the earlier Haiku run and the Opus trial. Flash-Lite drew
every book this time (GROOVE for Norwegian Wood: a record's grooves); Haiku's
best is Norwegian Wood (wind lines, the well's mouth in the head, a shaft).
Still below the bar. The sheet step's words "counts, days" leaked into tallies.
These runs told the designer about the head from the start, against the
owner's rule that the artwork is made first and the head after.

## Haiku with worked examples

`examples/`: five Opus programs (Old Man, Norwegian Wood, Crime and
Punishment from the trial; Dune and Meditations from the samples).
`trial-haiku3/`: Haiku with the same process, `kit2/brief3.txt` (adds hand())
and four examples from other books each. `trial-compare-v3.html`. Craft rose a
little (Old Man: a line falling through darkening water to a fish); ideas
borrowed the examples' structures (lines bending round a thing, from
Meditations) and stayed literal (an axe; a knot in wood grain). Heads still
weak. Own grades: borderline, no, no.

## The parts round (picture grammar, first try)

`kit3/`: `parts.js` (well, stair, tally, swell, fall, strands, crests, grass,
built from the Opus pieces; `gallery/parts.png`), `brief-art.txt` (no head),
`brief-head.txt` (run on where it suits, related where not), `face3.mjs`
(ART=1 says nothing of the head). `trial-haiku4/` (Haiku) and
`trial-3.1-flash-lite-parts/` (Flash-Lite, free key, 42 calls, about 16 cents
at the paid price) on five books: the three plus The Great Gatsby and
Frankenstein. `trial-compare-parts.html`, `parts-g1..g5.png`. A part used
well carries its craft (Haiku's stairwell); the models' own additions stay
crude; heads still weak. Flash-Lite graded nearly everything yes. Next idea:
rebuild the parts on six core tools (space, fields, marks by hand, light,
cuts, rhythm) so they become recipes, not the only options.
