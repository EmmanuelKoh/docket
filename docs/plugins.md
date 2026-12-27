# Plugins

A plugin is the code behind a slip that prints on a schedule, when a
message arrives, or when you ask. DOCKET has four, listed in
`plugins/index.js`.

## How plugins run

The printer's board calls DOCKET every 30 seconds. Each call (a tick) runs
the plugins that are due.

- Each plugin's slip page has an on/off switch, the schedule if it has
  one, and the settings. Save also works out the next run time.
- A new account gets its plugins, and their templates, the first time it
  opens the Slips page.
- A failed run shows its error (`lastError`) in red on the slip page, and
  runs again 90 seconds later.
- If the printer was off at a run time, the plugin runs once, late. Missed
  runs do not pile up.
- A plugin with a `run`, no schedule and no messages prints on request.
  Its slip page has a Print key in place of Print test. Print runs the
  plugin once with the saved settings.
- A plugin that prints on request can also have a `prepare`. Its slip
  page then has a Generate key before Print. Generate makes what the
  plugin prints next, and the preview on the slip page shows it. A plugin
  can do this work in steps: Generate calls it again until it has no more
  to do.

## Morning brief (`morning-brief`)

Prints the Daily Brief receipt once each morning. The receipt has:

- today's meetings, from one or more calendar feeds (iCal addresses);
- the day's weather, from Open-Meteo, which needs no API key;
- a focus line.

The slip starts switched off. Fill in its settings on its slip page, then
switch it on.

| Setting | Key | What to enter |
|---|---|---|
| calendar feeds | `icsUrls` | One secret iCal address per calendar. In Google Calendar: Settings, the calendar, "Secret address in iCal format". Keep these addresses secret: anyone with one can read that calendar |
| latitude, longitude | `latitude`, `longitude` | The place for the forecast |
| timezone | `timezone` | The IANA time zone, for example `America/New_York`. It decides which day is "today" for the calendar |
| unit | `temperatureUnit` | `fahrenheit` (the default) or `celsius` |
| focus | `focus` | The text for the focus bar. Leave it empty to hide the bar |

The slip runs at 06:30 and prints once per local day. Change the time and
time zone on its slip page.

- If the printer was offline at print time, the brief prints late the same
  day. It never prints twice, and it never prints the day before's brief.
- It expands repeating events and skips all-day events. An event on two
  calendars prints once.
- If a calendar feed fails, the run fails, the error shows on the slip
  page, and the run tries again. It does not print a brief with missing
  meetings.
- If the weather fails, the brief prints a dash in place of that value.

## World Cup (`espn-worldcup`)

Watches live FIFA World Cup matches through the ESPN API, and prints a
receipt for three events. One `run()` checks the scoreboard once. By
default it runs every 60 seconds. The slip starts switched off for a new
account.

| Event | Template | Prints when |
|-------|----------|---------|
| Kickoff | [`WC Kickoff`](images/receipt-wc-kickoff.png) | The match state changes from `pre` to `in` |
| Goal | [`WC Goal`](images/receipt-wc-goal.png) | A team's score goes up |
| Full-time | [`WC Full Time`](images/receipt-wc-full-time.png) | The match state changes from `in` to `post` |

When a score goes up, the plugin gets the ESPN match summary for the scorer
and the minute. It reads goals from `summary.rosters[].roster[].plays[]`
where `scoringPlay` is true:

- the scorer is `player.athlete.displayName`;
- the minute is `play.clock.displayValue`;
- `play.ownGoal` marks an own goal.

If the summary call fails or shows no new goal, the receipt prints the
score without a scorer. The summary never stops a print.

The plugin keeps each match in its `state`: the ESPN match state, the
scores, which receipts printed, and how many goals printed for each team.
So nothing prints twice, across ticks or restarts. If a score goes down
(a goal taken back after a video review), the plugin updates its state and
prints nothing. The `watch teams` setting (`watchTeams`) limits it to the
listed team abbreviations. Empty means all teams.

## Text messages (`message-ingest`)

Forward text messages to `POST /ingest`, and DOCKET prints the tasks in
them on Task receipts. Gemini, Google's AI model, finds the tasks in each
message.

- Related items share one receipt as a list: a shopping list, or the steps
  of a routine. When Gemini finds that the order matters, the receipt numbers the steps.
- Unrelated tasks get one receipt each. "Get milk and eggs, and wish your
  dad happy birthday" prints a grocery list and a "Wish Dad happy
  birthday" task.
- Gemini writes the titles for you, the person who got the message. From
  Alice, "call me tonight" prints as "Call Alice tonight".
- Gemini turns phrases like "by friday" into due dates.
- A message that starts with `task:` always prints.

The plugin has no schedule. Its slip page has the on/off switch and these
settings:

| Setting | Key | What it does |
|---|---|---|
| min confidence | `minConfidence` | A message prints only when Gemini's confidence that it holds a task is at least this value. Default 0.6 |
| timezone | `timezone` | The time zone for the date and time on the receipt |
| gemini model | `geminiModel` | The Gemini model. Blank uses `GEMINI_MODEL` |
| ingest token | `ingestToken` | The token that a sender uses for `/ingest`. DOCKET makes it when the account first gets the slip |

### The `/ingest` request

Anything that can send JSON over HTTP can use `/ingest`.

- Token: the ingest token from the slip page, as an
  `Authorization: Bearer <token>` header or as `?token=<token>`. The token
  also picks the account.
- Body: `{ text, sender?, source?, receivedAt? }`. A `?` marks an optional
  field.

| Answer | When |
|---|---|
| 200 `{ task: true, printed, jobs }` | The message held tasks, and they printed |
| 200 `{ task: false, confidence }` | The message held no task, or the confidence was below `min confidence` |
| 200 `{ skipped: 'empty' }` | The text is blank |
| 200 `{ skipped: 'disabled' }` | The slip is switched off |
| 200 `{ duplicate: true }` | The same text, from the same sender and source, came in the last 15 minutes. Nothing prints |
| 400 | The body has no `text` |
| 401 | The token is wrong |
| 409 | DOCKET is still handling the first copy of the same message |
| 429 | Too many unknown tokens in one minute. Wait for the `Retry-After` time, then send again |
| 502 | Handling failed. The error shows on the slip page. Send the message again |

The Android app in `android-forwarder/` forwards text messages (SMS and
RCS) to `/ingest`. It reads them from the phone's message store, so it also
gets a message that arrives while its conversation is open. It sends
contact names in place of phone numbers, and it sends a failed message
again. See [android-forwarder/README.md](../android-forwarder/README.md).

## Bookmark (`bookmark`)

Prints a bookmark for a book that you name. Gemini makes the artwork for
that book.

- The plugin has no schedule. You work it from its slip page, with the
  Generate and Print keys.
- Generate makes a piece and shows it in the preview. It prints nothing.
- Each Generate makes a new piece. For the same book, it asks Gemini for
  other directions.
- Each piece has artwork and a head. The head is a strip of artwork at the
  top of each face. Only the head shows while the book is closed.
- Print prints what the preview shows. It does not call Gemini.
- The Versions plate shows each direction, each revision and each head.
  Select a version to put it in the preview.
- The Refine keys make the artwork or the head again, to your note.
- Generate and the Refine keys need `GEMINI_API_KEY`.

To print a bookmark:

1. Open the Bookmark slip page.
2. Type the title of the book. The author and the direction are optional.
3. Select Generate. Generate also saves the settings.
4. Wait until the status shows Ready. A piece can take three minutes.
   You can open other pages while you wait. Keep the browser tab open.
5. Look at the preview at the top of the page.
6. Look at the versions below the keys. To use a different version,
   select it.
7. To change the artwork or the head, type a note and select its Refine
   key. The note is optional.
8. Select Generate again for different pieces.
9. Select Print.

Generate saves the settings before it starts. Use Save to change a
setting without a new piece.

If you close or reload the tab while Generate works, Generate stops after
its current step. The preview keeps the piece of that step. Select
Generate to start again.

| Setting | Key | What it does |
|---|---|---|
| title | `title` | The title of the book. Generate fails without it |
| author | `author` | The author of the book |
| direction | `direction` | What you want of the piece, in your words |
| gemini model | `geminiModel` | The Gemini model that makes the piece. Select it from the list. The default is `gemini-4-hydrogen`. The models below it in the list are cheaper |
| designer thinking | `thinking` | How much the designer thinks before it answers. Select `low`, `medium`, `high` or `default` from the list. The default is `medium`. More thinking costs more. With `default`, the plugin does not tell Gemini how much to think |

### How Generate works

Gemini does two jobs in separate calls. As the designer, it writes
programs that draw the artwork. As the art director, it sees only the
title of the book and the pictures.

1. The designer makes three directions that are different in kind. Each
   direction starts from one particular thing in the book: a scene, an
   object, a place, an act, a number or a sentence. The designer names
   that source. Each direction is a program.
2. The plugin runs the programs and draws the three pictures.
3. The art director says what is weak in each picture and chooses one.
4. The designer changes the program to answer the art director. This step
   always occurs, also when the art director is satisfied with the first
   picture. If the art director refused the idea and not the drawing, the
   designer can replace the idea. The new idea has its own source and its
   own word.
5. The art director compares the two pictures and chooses one.
6. If the art director is not satisfied, steps 4 and 5 occur one more time.
7. The designer makes the head for the picture that the art director
   kept. The head is a second program.

If a revision does not run, prints worse or changes nothing, the designer
gets the fault and tries one more time. The same applies to a head that
does not run.

The preview shows the result of each step, and the status line names the
step. A Generate makes five to seven calls to Gemini, and ten at most.

When the plugin cannot draw a direction, use a revision or make a head,
the status line and the Versions plate tell you the cause. A piece that
has no head prints with a rule in its place.

The art director does not read the notes of the designer. Thus a piece
cannot pass because of its explanation. The art director gets only the
word of each piece, because the word is printed on the bookmark. If the art director is not
satisfied at the end, the status line gives its last objection. Select
Generate again for a different piece, or refine this one.

The designer of the artwork and the art director get the same
instructions as before there was a head. So the artwork is not made for a
head, and it stays inside its field.

The head has its own instructions. They tell Gemini what the head is for.
It is a second, small picture that answers the artwork. A reader must be
able to recognize it on the closed book. It is not an icon and not a strip
of texture. The designer of the head sees the finished artwork and
chooses one of two kinds:

- A picture of its own. Its program draws on the strip of the head.
- The artwork running on. This kind is for artwork that has no beginning
  at its top edge, such as lines or a texture that can come from higher
  up. The program is the program of the artwork, with those forms started
  higher. The plugin runs it on a taller sheet and prints the rows at the
  position of the head. Thus the forms come out above the title where they
  went in below it.

For the second kind, the plugin makes a check. On the taller sheet, the
field of the artwork must still show the artwork. If it does not, or if
nothing reaches the head, the designer gets the fault and tries one more
time.

### Refine

Refine is your own step after a Generate. It is a small step on one part
of the version that the preview shows. It does not make a new piece.

- Refine artwork: the designer changes the program of the artwork. The
  idea, the word and the composition stay. The head stays.
- Refine head: the designer changes the program of the head. The artwork
  stays.
- The designer gets what the art director said about the artwork on show.
- Type what to change in the Note field. The designer gets your words
  too, and answers them first.
- If the Note field is empty and the art director said nothing about the
  version, the designer finds the one weakest thing and changes that.
- The result is a new version, and the preview shows it. The other
  versions stay.
- A piece with no head has a Make head key in place of Refine head.
- If the head on show was made for a different artwork, Refine head makes
  it for the artwork on show.

For a different idea, select Generate. Refine does not replace the idea.

The plugin compares the new picture with the picture before it. If the
two are the same, or so near that you cannot see the difference, the
designer gets that fault and tries one more time. The same occurs when the
new program does not run. If the second program also fails, the status
line tells you the cause and the preview does not change.

When the Refine is done, the status line tells you how much of the
picture changed ("Refined the artwork: 12% of it changed."). Then the art
director looks at the new version and says what is weak in it. That
sentence comes on the status line and below the versions. If the art
director does not answer, the new version stays.

One Refine is two calls to Gemini: the designer and the art director. It
is three calls when the designer must try one more time.

The plugin keeps six refinements and six heads for each Generate. When
there are more, the oldest one that is not shown goes.

### Versions

The Versions plate keeps each direction, revision and refinement that
the plugin drew, and each head. It keeps the versions of the last three
Generates for the same book, with the newest first. Each set has the
number of its Generate. A book is its title and its author. A different
book starts a new list.

- Chosen: the direction that the art director chose.
- Kept: the version that the art director kept at the end.
- Shown: the artwork or the head that the preview shows and that Print
  prints.
- Runs on: a head that is the artwork running on above the title.

Each artwork has its word below its name. Below the pictures of a set,
the plate lists two sentences for each artwork:

- From the book: the thing in the book that the artwork starts from. The
  designer wrote this sentence.
- Art director: what the art director said about the artwork.

Thus you can see how an artwork is related to the book, and why the art
director chose it, kept it or did not use it. A refinement and a head that you refined have the sentence that the art
director said after the Refine. A head that a Generate made has no
sentence.

Select a version to show it. The heads are a set of their own: you
select the artwork and the head separately, and each one stays when you
change the other. The first of the heads is No head. Select it to print
the rule in place of a head.

![The Versions plate after one Generate: a row of five small pieces of paper, each with its name, its word and a state such as Chosen, Kept or Shown under it, then for each artwork a sentence that starts with From the book and a sentence that starts with Art director, a set named Heads with a bare strip named No head and one head, a Note field and the keys Refine artwork and Refine head](images/bookmark-versions.jpg)

The picture is from a test in which a script answered in place of Gemini,
with trial programs, a head that was made by hand and sentences that were
written for the test. Gemini did not make them.

If you select Print while Generate works, the plugin prints the version
that the preview shows at that time. Generate continues.

The instructions to Gemini give principles of judgment and the properties
of the paper. They do not give a style. The plugin also tells Gemini what
does not print well: a field that is almost empty, a field that is more
than 60% black, lone dots, and a texture that is too fine.

### The drawing program

A program is JavaScript that Gemini wrote. It draws on a field of 248 by
640 dots with a small kit: lines, shapes, cuts, masks, hatching, textures
of dots, chance and noise. `plugins/bookmark-kit.js` has the kit. The
program of a head draws with the same kit on a field of 248 by 56 dots.
A head that runs on draws on the field of the artwork with more rows
above it. A program gets the same dots in its field with or without
those rows.

The plugin does not trust the program. It runs the program in QuickJS, a
JavaScript engine that is compiled to WebAssembly:

- The engine has no files, no network, no process and no clock. The
  program can use only the language and the kit.
- Each run gets a new engine. A program cannot leave data for the next
  program.
- The memory of the engine cannot become larger than 64 MB.
- The engine stops a program after 8 seconds.

A program that fails gives a sentence, not a picture. The designer gets
that sentence with the next request.

### Models and cost

The plugin uses the model of the "gemini model" setting. If Gemini refuses
that model (an unknown name, no access or no quota), the plugin uses
`GEMINI_MODEL` for the rest of the Generate. The status line then names
the model that made the piece.

The list has these models. The prices are from Google, in US dollars for
a million tokens, in December 2026:

| Model | Input | Output and thinking |
|---|---|---|
| `gemini-4-hydrogen` | 1.50 | 7.50 |
| `gemini-3.8-flash` | 0.75 | 3.75 |
| `gemini-3.6-flash` | 0.75 | 3.75 |
| `gemini-3.1-flash-lite` | 0.25 | 1.50 |

Google gives higher prices for the two Flash models from January 2027. A
value that was saved before there was a list stays until you select a
different model.

- A key on the free tier can use these models, with a limited number of
  requests each day. A Generate uses five to ten of them, and a Refine
  uses two or three. Google AI Studio shows the limits of your key.
- A key on a paid tier pays for each token.
- An account that already has the Bookmark slip keeps its own setting.

Gemini thinks before it answers, and Google bills the thinking as output.
Thinking is the largest part of the cost. So the plugin tells Gemini how
much to think in each call:

- The designer thinks at the level of the "designer thinking" setting.
- The art director and the designer of the head think at `low`.
- After a call that takes more than 45 seconds, each call in the same
  Generate or Refine thinks at `low`.

A light model such as `gemini-3.1-flash-lite` thinks less than `low` when
it gets no level. For such a model, set "designer thinking" to `default`.
Do not use `default` with `gemini-4-hydrogen`, which then thinks at its
highest usual level.

If a model refuses the level, the plugin sends it in capital letters,
and then not at all. In the last case the status line tells you that
Gemini did not take the level.

After each Generate and each Refine, the status line gives the number of
calls and the tokens that Google billed: input, output and thinking. The
Versions plate keeps the count of the last Generate. To get the cost,
multiply the tokens by the prices of your model. Output and thinking have
the output price.

If a call takes more than 45 seconds, the plugin stops it and does the
same step again. Google can bill the call that was stopped. The status
line counts such calls.

### Examples

These pieces come from trials of the instructions. In the trials, Claude
did the work in place of Gemini. Each piece is the one that the model
kept. Nothing was left out.

![Six pieces of black and white artwork, each with a book title and one word: The Old Man and the Sea, ENDURANCE; Dune, WATER; Crime and Punishment, DESCENT; One Hundred Years of Solitude, REPETITION; Meditations, STEADFASTNESS; Sapiens, WHEAT](images/bookmark-examples.png)

As the art director, the model gave each piece a last answer to the
question "Would a reader keep it?":

| Book | Word | Answer |
|---|---|---|
| The Old Man and the Sea | ENDURANCE | Yes |
| Sapiens | WHEAT | Yes, probably |
| Dune | WATER | Maybe |
| Meditations | STEADFASTNESS | Borderline no |
| One Hundred Years of Solitude | REPETITION | No |
| Crime and Punishment | DESCENT | No |

The three directions and the kept piece of two trials:

![Two rows of four pictures. Each row has three first directions for one book and the piece that the model kept](images/bookmark-directions.png)

`scripts/bookmark-examples.json` holds each program of the trials.
`node scripts/build-bookmark-examples.mjs` makes the two pictures.

### The print

Each face starts at the fold with the head, a strip 7 mm tall. The head of
the back is the head of the front mirrored left to right, because the
same edge of the paper is on the other side there. If the program of the
head draws the back itself, the back gets that drawing. Below the head,
the front has the title and the author above the artwork. The back
has the word, the artwork again and the title at the foot. On each face
the artwork is in the middle of the space below the text. A short code
for the title is on the tab.

![The front and the back of three bookmarks, side by side. Each face has a strip of artwork at its top. Under it, each front has the title and the author above the artwork, and each back has one word above the artwork and the title at the foot](images/bookmark-faces.jpg)

The heads in this picture were made by hand to test the layout. Gemini
did not make them.

The plugin prints with the Folded Bookmark template. Generate stores the
design as the sample data of that template.

An update of DOCKET does not change a template that your account already
has. To get a new version of the template:

1. Open `reference/bookmark-templates.json` and copy the text of
   `template`.
2. Open Folded Bookmark in the Studio.
3. Replace the template with the text that you copied.
4. Save.

The strip is 300 mm long. Only its left half is printed. To make the
bookmark:

1. Cut along the thin line at the head of the strip.
2. Fold the strip down its length, with the print on the outside.
3. Cut the two shoulders beside the tab.
4. Cut the slit on its line, through both layers.
5. Fold the strip across at the dashed line, with the print on the
   outside.
6. Bring the tab around the foot of the front face, and push it into the
   slit.

The bookmark is 36 mm wide and 140 mm long.

## Write a plugin

A plugin is a module in `plugins/`, listed in `plugins/index.js`:

```js
export const id = 'my-plugin';
export const meta = { title: 'My plugin', description: '...', category: 'daily' };
// schedule: { every: seconds }, or { at: 'HH:MM', timezone: 'America/New_York' }.
// No schedule: the plugin never runs on the tick. With run(), it prints on request.
export const defaults = { enabled: false, schedule: { every: 60 }, config: {} };
export const templates = ['My Template'];      // seeded from reference/*-templates.json
export const configLabels = { someKey: 'label' };
// Optional: a key that takes one of a fixed set of values. The slip page shows a list.
export const configOptions = { someKey: ['one', 'two'] };

// Scheduled: one unit of work per due tick. With no schedule: one print on request.
// Optional with a run on request: export async function prepare({ config, state, ctx, resume, request })
// returns { state, data?, more?, note? }: what the next run prints, shown in the slip's preview.
// more: true asks Generate to call again with resume: true, for the next step. note is a
// sentence for the status line. request ({ part, note }) asks to refine one part of what
// was prepared: part is an id from choices().refine, note is the owner's words.
// Optional with prepare: export function choices({ state }) returns { items, refine?, note? }:
// the versions of what it prepared ({ id, label, status, image, shown, group?, height?,
// caption?, remarks? }: caption is a word or two under the name, remarks are sentences about it)
// and the parts it can refine now ({ id, label }, one key each), and
// export async function choose({ config, state, ctx, choice }) returns { state, data }
// for the version to show.
export async function run({ config, state, ctx }) {
  return { state };
}
// Push: a message delivered to the module (see /ingest).
export async function onMessage(envelope, { config, state, ctx }) {
  return { state, reply: {} };
}
// Optional: config keys the runner mints as random credentials.
export const hooks = { credentials: [{ key: 'ingestToken', kind: 'token' }] };
```

A plugin has `run`, `onMessage`, or both. It uses the templates, the queue
and the language model only through `ctx`, and it fetches its own feeds.
[architecture.md](architecture.md) ("Plugins")
has the contract, `ctx`, registration and ticks.
[CONTRIBUTING.md](../CONTRIBUTING.md) ("Add a plugin") has the steps.
