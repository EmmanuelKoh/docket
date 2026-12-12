// tests/bookmark-slip.test.ts — the Bookmark slip (plugins/bookmark.js),
// the sandbox that runs its drawing programs (plugins/bookmark-draw.js, with
// the kit in plugins/bookmark-kit.js) and the operations that work it
// (slips.prepare, slips.run). A program draws with the kit and can reach
// nothing else; one that fails says why in a sentence. A field is measured
// for what stops it printing. Generate goes stage by stage, one LLM round a
// request: plan, write, pick, revise, judge. The art director's calls carry
// pictures and none of the designer's notes. A piece is strict black and
// white that the renderer prints dot for dot. slips.prepare stores what a
// module prepared as its template's sample, and slips.run prints it.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { z } from 'zod';
import { configFields } from '@/app/_lib/slip-data';
import { toGeminiSchema } from '@/lib/llm/gemini.js';
import { userCaller } from '@/lib/ops/caller.js';
import { jobsList } from '@/lib/ops/jobs.js';
import {
  slipsChoose,
  slipsGet,
  slipsPrepare,
  slipsRegister,
  slipsRun,
  slipsSaveConfig,
  slipsSetEnabled,
} from '@/lib/ops/slips.js';
import { templatesList } from '@/lib/ops/templates.js';
import { getPlugin } from '@/lib/plugin-registry.js';
import {
  BRIEF,
  bookmarkData,
  choices,
  choose,
  HEAD_BRIEF,
  prepare,
  run,
  sampleData,
  shortOf,
} from '@/plugins/bookmark.js';
import {
  ART_H,
  ART_W,
  draw,
  HEAD_H,
  MAX_PROGRAM,
  measure,
  mirrored,
  pack,
  toPng,
  turned,
  unpack,
} from '@/plugins/bookmark-draw.js';
import { GUIDE, guide, KIT_NAMES } from '@/plugins/bookmark-kit.js';
import { runsOnRequest } from '@/plugins/index.js';
import { renderToEscpos } from '@/render/render-core.js';

vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/bookmark-slip`;
  process.env.PRINT_WIDTH = '';
  process.env.FONT_DIR = '';
});

// The LLM seam, stubbed: lib/plugin-context.js hands this to ctx.llm.
const generateObject = vi.hoisted(() => vi.fn());
vi.mock('@/lib/llm/index.js', () => ({ generateObject }));

beforeAll(() => {
  vi.stubGlobal('fetch', () => {
    throw new Error('network access is disabled in tests');
  });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(() => {
  generateObject.mockReset();
});

const ROOT = path.resolve(__dirname, '..');
type Ref = { name: string; template: string; data: Record<string, unknown> };
const [reference]: Ref[] = JSON.parse(
  fs.readFileSync(
    path.join(ROOT, 'reference', 'bookmark-templates.json'),
    'utf8',
  ),
);

// Small programs: each draws something that is fit to print.
const LINES =
  'for (var k = 0; k < 20; k++) line(20, 30 + k * 30, 228, 34 + k * 30, 2);';
const MASS =
  'fill([[0, 300], [W, 200], [W, H], [0, H]]); ink(false); disc(124, 460, 40);';
const DOTS = 'tone(function (x, y) { return 0.4 * y / H; }, 3);';
const BOTH = `${MASS} ink(true); if (back) rect(0, 0, W, 40);`;
const BROKEN = 'line(0, 0, 10, 10;';
const BLANK = 'dot(3, 3);';
// Heads: each fills a part of the 56-row strip.
const STRIP = 'rect(0, 30, W, H - 30); disc(60, 0, 20);';
const BAND = 'rect(0, 0, 120, H); ink(false); line(0, 28, W, 28, 3);';
// A piece with no beginning at its top edge: strands that come in over it.
// RUNS is the same program with each strand started 300 rows higher, on
// the same line.
const STRANDS =
  'for (var k = 0; k < 12; k++) { var x = 20 + k * 18; line(x, 0, 124, 600, 2); }';
const RUNS =
  'for (var k = 0; k < 12; k++) { var x = 20 + k * 18; line(x + (x - 124) / 2, -300, 124, 600, 2); }';

const count = (dots: Uint8Array) => dots.reduce((n, d) => n + d, 0);
const at = (dots: Uint8Array, x: number, y: number) => dots[y * ART_W + x];

// 1 where a data: PNG has ink, and whether any pixel is neither black nor
// white.
function inkOf(dataUrl: string) {
  const png = PNG.sync.read(Buffer.from(dataUrl.split(',')[1], 'base64'));
  const bits = new Uint8Array(png.width * png.height);
  let gray = 0;
  for (let i = 0; i < bits.length; i++) {
    const v = png.data[i * 4];
    if (v !== 0 && v !== 255) gray++;
    bits[i] = v === 0 ? 1 : 0;
  }
  return { width: png.width, height: png.height, bits, gray };
}

describe('a drawing program', () => {
  it('draws with the kit, the same dots at every run', async () => {
    const first = await draw(
      `${MASS} ink(true); for (var k = 0; k < 50; k++) disc(rand() * W, rand() * 180, 2 + noise(k / 3, 0) * 2);`,
    );
    const second = await draw(
      `${MASS} ink(true); for (var k = 0; k < 50; k++) disc(rand() * W, rand() * 180, 2 + noise(k / 3, 0) * 2);`,
    );
    expect(first.length).toBe(ART_W * ART_H);
    expect(count(first)).toBeGreaterThan(40_000);
    expect(Buffer.compare(first, second)).toBe(0);
    expect(at(first, 124, 460)).toBe(0); // the disc cut out of the mass
    expect(at(first, 10, 620)).toBe(1);
    expect(at(first, 124, 100) + at(first, 5, 5)).toBeLessThan(2);

    // back is false for the front and true for the back
    const front = await draw(BOTH);
    const back = await draw(BOTH, { back: true });
    expect(at(front, 100, 20)).toBe(0);
    expect(at(back, 100, 20)).toBe(1);
  });

  it('has every tool the guide names, and the guide names every tool', async () => {
    for (const name of KIT_NAMES)
      expect(GUIDE).toMatch(new RegExp(`\\b${name}\\b`));
    const dots = await draw(`
      var ok = [${KIT_NAMES.map((n) => `typeof ${n}`).join(', ')}].filter(function (t) { return t === 'undefined'; }).length === 0;
      if (ok) rect(0, 0, 8, 8);
      mask(arc(124, 320, 60)); hatch(8, 0.5, 2); mask();
      path(smooth([[20, 600], [124, 540], [228, 600]]), function (k) { return 1 + 8 * Math.sin(Math.PI * k); });
      mask(function (x, y) { return y < 40; }, true); rect(200, 0, 40, 80); mask();
      if (get(4, 4)) dot(240, 630);
    `);
    expect(at(dots, 4, 4)).toBe(1);
    expect(at(dots, 240, 630)).toBe(1);
    // the hatching keeps to the circle
    expect(at(dots, 124, 240)).toBe(0);
    let inCircle = 0;
    for (let y = 270; y < 370; y++) inCircle += at(dots, 124, y);
    expect(inCircle).toBeGreaterThan(10);
    // drawn only outside the masked band
    expect(at(dots, 220, 20)).toBe(0);
    expect(at(dots, 220, 60)).toBe(1);
    // the stroke is thick in the middle and thin at its ends
    let middle = 0;
    for (let y = 520; y < 580; y++) middle += at(dots, 124, y);
    expect(middle).toBeGreaterThan(5);
  });

  it.each([
    ['', 'The program is empty.'],
    [`//${'x'.repeat(MAX_PROGRAM)}`, 'The program is longer than'],
    [BROKEN, /^The program failed: SyntaxError: .+\(line 1\)\.$/],
    [
      'var a = 1;\nvar b = 2;\ncircle(1, 2, 3);',
      /ReferenceError: 'circle' is not defined \(line 3\)/,
    ],
    [
      'while (true) {}',
      'The program ran longer than 0.3 seconds. Do less work.',
    ],
    [
      'var a = []; while (true) a.push(new Float64Array(1000000));',
      'The program used too much memory.',
    ],
    [
      'function f(n) { return f(n + 1) + 1; } f(0);',
      'The program called itself too deeply.',
    ],
    ['throw new Error("no")', /The program failed: Error: no/],
  ])('says in a sentence why %j does not draw', async (program, message) => {
    await expect(draw(program, { ms: 300 })).rejects.toThrow(message);
  });

  it('can reach nothing but the language and the kit', async () => {
    const probe = (test: string) => `if (${test}) rect(0, 0, W, H);`;
    for (const test of [
      'typeof process !== "undefined"',
      'typeof require !== "undefined"',
      'typeof module !== "undefined"',
      'typeof fetch !== "undefined"',
      'typeof setTimeout !== "undefined"',
      'typeof console !== "undefined"',
      'typeof globalThis.process !== "undefined"',
      '(function () {}).constructor("return typeof process + typeof require + typeof fetch")() !== "undefinedundefinedundefined"',
      '(function () { try { return import("node:fs") instanceof Object && typeof Deno !== "undefined"; } catch (e) { return false; } })()',
    ]) {
      expect(count(await draw(probe(test))), test).toBe(0);
    }
    // and one run leaves nothing behind for the next
    await draw(
      'globalThis.left = 1; Object.prototype.left = 1; rect(0, 0, 4, 4);',
    );
    expect(
      count(
        await draw(probe('typeof left !== "undefined" || ({}).left === 1')),
      ),
    ).toBe(0);
  });
});

describe('a taller sheet', () => {
  it('gives a program rows above its field, and leaves the field as it was', async () => {
    // every tool that goes over the whole field, and one that reads it
    const ALL = `${LINES} ${MASS} ink(true); mask(function (x, y) { return x < 124; }); hatch(9, 0.7, 2); mask(); tone(function (x, y) { return 0.3; }, 3); if (get(10, 10)) disc(200, 40, 9);`;
    for (const program of [LINES, MASS, DOTS, STRANDS, ALL]) {
      const field = await draw(program);
      const sheet = await draw(program, { up: 232 });
      expect(sheet).toHaveLength(ART_W * (232 + ART_H));
      expect(sheet.slice(232 * ART_W)).toEqual(field);
    }
    // these pieces stop at the field's edge: a strand that starts on the
    // edge is one dot over it, and nothing is higher
    expect(
      count((await draw(STRANDS, { up: 232 })).slice(0, 231 * ART_W)),
    ).toBe(0);

    // a program that draws at negative y draws there: lines, shapes, and
    // the tools that go over the whole sheet
    const up = 100;
    const above = async (program: string) =>
      (await draw(program, { up })).slice(0, up * ART_W);
    expect(count(await above('rect(0, -50, W, 10);'))).toBe(ART_W * 10);
    expect(count(await above('disc(124, -50, 10);'))).toBeGreaterThan(280);
    expect(
      count(await above('fill([[0, -90], [W, -90], [124, -10]]);')),
    ).toBeGreaterThan(8000);
    expect(count(await above('line(0, -80, W, -20, 4);'))).toBeGreaterThan(800);
    const toned = count(await above('tone(0.25, 2);'));
    expect(toned / (up * ART_W)).toBeCloseTo(0.25, 1);
    expect(count(await above('hatch(10, 0, 2);'))).toBeGreaterThan(4000);
    expect(
      count(
        await above(
          'mask(function (x, y) { return y < -60; }); rect(0, -100, W, 100);',
        ),
      ),
    ).toBe(ART_W * 40);
    // a strand started higher on the same line leaves the field nearly as
    // it was, and passes through the rows above
    const strands = await draw(STRANDS);
    const run = await draw(RUNS, { up: 232 });
    let differ = 0;
    for (let i = 0; i < strands.length; i++) {
      if (strands[i] !== run[232 * ART_W + i]) differ++;
    }
    expect(differ / count(strands)).toBeLessThan(0.1);
    expect(count(run.slice(0, HEAD_H * ART_W))).toBeGreaterThan(400);

    // the rows above are limited, and a strange number is none
    expect(await draw(BLANK, { up: 100_000 })).toHaveLength(
      ART_W * (480 + ART_H),
    );
    expect(await draw(BLANK, { up: -5 })).toHaveLength(ART_W * ART_H);
  }, 60_000);
});

describe("the head's field", () => {
  it('is a strip 56 rows tall that a program draws, packs, shows and measures like the artwork', async () => {
    const dots = await draw('rect(0, H - 10, W, 10); dot(W - 1, 0);', {
      h: HEAD_H,
    });
    expect(dots).toHaveLength(ART_W * HEAD_H);
    expect(count(dots)).toBe(ART_W * 10 + 1);
    expect(at(dots, 0, HEAD_H - 1)).toBe(1);
    expect(at(dots, ART_W - 1, 0)).toBe(1);
    expect(unpack(pack(dots), HEAD_H)).toEqual(dots);
    const png = inkOf(toPng(dots, 4));
    expect([png.width, png.height, png.gray]).toEqual([
      ART_W * 4,
      HEAD_H * 4,
      0,
    ]);
    expect(measure(dots).facts.ink).toBeCloseTo(10 / HEAD_H, 2);
    expect(
      measure(await draw('rect(0, 0, W, H);', { h: HEAD_H })).problems[0],
    ).toContain('100% of the field is black');
    // mirrored left to right: the dot at the right end of the top row is
    // at its left end, and twice mirrored is the field again
    const flipped = mirrored(dots);
    expect(at(flipped, 0, 0)).toBe(1);
    expect(at(flipped, ART_W - 1, 0)).toBe(0);
    expect(count(flipped)).toBe(count(dots));
    expect(mirrored(flipped)).toEqual(dots);
    // the guide tells the program the size of the field it has
    expect(guide(HEAD_H)).toContain('the field: 248 by 56 dots');
    expect(GUIDE).toBe(guide(ART_H));
  });
});

describe('a field of dots', () => {
  it('packs to text and back, turns, and becomes a strict black and white PNG', async () => {
    const dots = await draw(MASS);
    expect(Buffer.compare(unpack(pack(dots)), dots)).toBe(0);
    expect(count(unpack('not a field'))).toBe(0);
    expect(Buffer.compare(turned(turned(dots)), dots)).toBe(0);
    expect(turned(dots)[0]).toBe(dots[dots.length - 1]);

    const one = inkOf(toPng(dots));
    expect([one.width, one.height, one.gray]).toEqual([ART_W, ART_H, 0]);
    expect(Buffer.compare(one.bits, dots)).toBe(0);
    const two = inkOf(toPng(dots, 2));
    expect([two.width, two.height, two.gray]).toEqual([
      ART_W * 2,
      ART_H * 2,
      0,
    ]);
    expect(count(two.bits)).toBe(count(dots) * 4);
  });

  it('is measured for what stops it printing', async () => {
    expect(measure(await draw(LINES))).toMatchObject({
      problems: [],
      blocked: false,
    });
    expect(measure(await draw(BLANK))).toMatchObject({
      problems: ['Almost nothing is drawn.'],
      blocked: true,
    });
    const checker = measure(
      await draw(
        'for (var y = 0; y < H; y++) for (var x = y % 2; x < W; x += 2) dot(x, y);',
      ),
    );
    expect(checker.blocked).toBe(true);
    expect(checker.problems.join(' ')).toContain('too fine to print');
    const black = measure(await draw('rect(0, 0, W, 450);'));
    expect(black.blocked).toBe(false);
    expect(black.problems.join(' ')).toMatch(/70% of the field is black/);
    const specks = measure(
      await draw('for (var k = 0; k < 4000; k++) dot(rand() * W, rand() * H);'),
    );
    expect(specks.problems.join(' ')).toMatch(/lone dots/);
  });
});

describe('the trial programs', () => {
  type Trial = {
    title: string;
    word: string;
    kept: string;
    versions: Record<string, string>;
  };
  const trials: Trial[] = JSON.parse(
    fs.readFileSync(
      path.join(ROOT, 'scripts', 'bookmark-examples.json'),
      'utf8',
    ),
  );

  it('hold three directions and the kept piece of six books', () => {
    expect(trials).toHaveLength(6);
    for (const t of trials) {
      expect(Object.keys(t.versions)).toEqual(
        expect.arrayContaining(['A', 'B', 'C', t.kept]),
      );
    }
  });

  it.each(trials.map((t) => [t.title, t] as const))(
    '%s: the kept piece prints dot for dot inside the height limit',
    {
      timeout: 60_000,
    },
    async (_title, trial) => {
      const program = trial.versions[trial.kept];
      const front = await draw(program);
      const back = await draw(program, { back: true });
      expect(measure(front)).toMatchObject({ problems: [], blocked: false });
      const data = bookmarkData({
        title: trial.title,
        word: trial.word,
        number: 7,
        front,
        back,
      });

      const out = await renderToEscpos(reference.template, data);
      expect(out.encoding.mode).toBe('raster');
      expect(out.height).toBeLessThanOrEqual(2400);
      expect(out.height).toBeGreaterThan(2368); // the tab's foot is on the print

      // each field where the data places it: the front upside down in the
      // head of the strip, the back in the second face
      const printed = PNG.sync.read(out.preview);
      const differs = (dots: Uint8Array, left: number, top: number) => {
        let n = 0;
        for (let y = 0; y < ART_H; y++) {
          for (let x = 0; x < ART_W; x++) {
            const ink =
              printed.data[((top + y) * printed.width + left + x) * 4] === 0;
            if (ink !== (dots[y * ART_W + x] === 1)) n++;
          }
        }
        return n;
      };
      expect(differs(turned(front), 4, data.front_top)).toBe(0);
      expect(differs(back, 4, 1120 + data.back_top)).toBe(0);
    },
  );
});

// ---- the module, with the LLM played by the test ----

type Req = {
  schema: z.ZodObject;
  prompt: string;
  images?: { mimeType: string; data: string }[];
  model?: string;
  temperature?: number;
  thinking?: string;
};
const kind = (req: Req) =>
  'directions' in req.schema.shape
    ? 'write'
    : 'program' in req.schema.shape
      ? req.prompt.startsWith('You make the head')
        ? 'head'
        : 'revise'
      : 'verdict';
const calls = (of?: string) =>
  (generateObject.mock.calls.map((c) => c[0]) as Req[]).filter(
    (req) => !of || kind(req) === of,
  );

const DIRECTIONS = [
  { word: 'memory', idea: 'Level lines that drift.', program: LINES },
  { word: 'Loss', idea: 'A mass with a hole cut in it.', program: MASS },
  {
    word: 'SNOW',
    idea: 'A field of dots that thickens downward.',
    program: DOTS,
  },
];
// The LLM for a whole Generate: it writes the three directions, and
// answers as the art director and the revising designer from the lists.
// Asked for a head it answers from `heads`, or with STRIP when the test
// gives none.
function llm({
  verdicts = [] as object[],
  revisions = [] as string[],
  directions = DIRECTIONS as object[],
  heads = undefined as (string | object)[] | undefined,
} = {}) {
  const left = {
    verdicts: [...verdicts],
    revisions: [...revisions],
    heads: heads && [...heads],
  };
  generateObject.mockImplementation(async (req: Req) => {
    if (kind(req) === 'write') return { directions };
    if (kind(req) === 'verdict') return left.verdicts.shift();
    if (kind(req) === 'head') {
      const head = left.heads ? left.heads.shift() : STRIP;
      return typeof head === 'string' ? { runs: false, program: head } : head;
    }
    return { program: left.revisions.shift() };
  });
}
// The program of the piece a finished Generate kept.
type Kept = { best?: string; pieces?: { id: string; program: string }[] };
const keptProgram = (current: Kept | undefined) =>
  current?.pieces?.find((p) => p.id === current.best)?.program;

const verdict = (
  choice: number,
  good: boolean,
  weak = 'It is polite.',
  reviews?: string[],
) => ({
  ...(reviews ? { reviews } : {}),
  choice,
  good,
  weak,
  change: 'Make it risk something.',
});

describe('the bookmark module', () => {
  type Job = { template: string; data: Record<string, unknown>; name: string };
  function fakeCtx(stored: Ref | null = reference) {
    const jobs: Job[] = [];
    const ctx = {
      createJob: vi.fn(async (job: Job) => {
        jobs.push(job);
        return { id: `job-${jobs.length}` };
      }),
      getTemplate: vi.fn(async () => stored),
      llm: { generateObject },
      log: () => {},
    };
    return { ctx, jobs };
  }
  const config = {
    title: 'Norwegian Wood',
    author: 'Haruki Murakami',
    direction: '',
    geminiModel: 'gemini-strong, gemini-quick',
  };
  const { ctx } = fakeCtx();
  type Out = Awaited<ReturnType<typeof prepare>>;
  // Generate from the first request to the last, as the page does.
  async function generate(state: object = {}, with_ = config) {
    const steps: Out[] = [await prepare({ config: with_, state, ctx })];
    while (steps.at(-1)?.more && steps.length < 16) {
      steps.push(
        await prepare({
          config: with_,
          state: steps.at(-1)?.state,
          ctx,
          resume: true,
        }),
      );
    }
    return steps;
  }

  it('works on request, in two steps: prepare, then run with no schedule', async () => {
    const module = await import('@/plugins/bookmark.js');
    expect(runsOnRequest(module)).toBe(true);
    expect(typeof module.prepare).toBe('function');
    expect(module.templates).toEqual([reference.name]);
  });

  it('the brief sets no style, names no book but the whale, and gives the facts of the paper', () => {
    expect(BRIEF).not.toMatch(
      /Mere Christianity|Data-Intensive|Norwegian|Into the Quiet/,
    );
    expect(BRIEF).toContain('No house style.');
    expect(BRIEF).toContain('more than 60% black scorches');
  });

  it('goes stage by stage: write, pick, revise, judge, head', async () => {
    llm({
      verdicts: [verdict(2, false), verdict(2, true, 'Nothing.')],
      revisions: [BOTH],
    });
    const steps = await generate();
    expect(steps.map((s) => s.note)).toEqual([
      'Drew 3 directions. Choosing one.',
      'Chose LOSS. Revising it.',
      'Revised. Judging the revision.',
      'Making the head.',
      undefined,
    ]);
    expect(steps.map((s) => s.more)).toEqual([true, true, true, true, false]);
    expect(generateObject).toHaveBeenCalledTimes(5);

    // every call: the first of the slip's models, at the temperature
    // Gemini asks for, with a schema the provider takes. Each names how
    // much to think: the designer the slip's setting, the art director
    // and the head the least
    expect(calls().map((req) => [kind(req), req.thinking])).toEqual([
      ['write', 'medium'],
      ['verdict', 'low'],
      ['revise', 'medium'],
      ['verdict', 'low'],
      ['head', 'low'],
    ]);
    for (const req of calls()) {
      expect(req).toMatchObject({ model: 'gemini-strong', temperature: 1 });
      expect(
        toGeminiSchema(z.toJSONSchema(req.schema, { io: 'input' })).type,
      ).toBe('OBJECT');
    }

    // write: the brief, the kit and the book; three directions come back
    // and the first one drawn goes on show
    const [write] = calls('write');
    expect(write.prompt).toContain(BRIEF);
    expect(write.prompt).toContain(GUIDE);
    expect(write.prompt).toContain(
      'The book: "Norwegian Wood" by Haruki Murakami.',
    );
    expect(write.prompt.split('Norwegian Wood')).toHaveLength(2);
    expect(write.images).toBeUndefined();
    const lines = await draw(LINES);
    expect(steps[0].state.current).toMatchObject({ stage: 'pick', number: 1 });
    expect(steps[0].data).toMatchObject({
      concept: 'MEMORY',
      n: '01',
      short: 'NW',
    });
    expect(steps[0].data?.front_art).toBe(toPng(turned(lines)));

    // pick: the art director gets the three pictures, the book and the
    // word printed with each, and no other word of the designer's
    const [pick, judge] = calls('verdict');
    const mass = await draw(MASS);
    expect(pick.images).toEqual(
      [lines, mass, await draw(DOTS)].map((dots) => ({
        mimeType: 'image/png',
        data: toPng(dots, 2).split(',')[1],
      })),
    );
    expect(pick.prompt).toMatch(/^You are the art director/);
    expect(pick.prompt).toContain('"Norwegian Wood" by Haruki Murakami');
    expect(pick.prompt).toContain(
      'The word printed with each, in order: MEMORY, LOSS, SNOW. The word is on the back of the bookmark.',
    );
    expect(pick.prompt).not.toMatch(/drift|hole cut|thickens/);
    expect(pick.prompt).not.toContain('THE MEDIUM');
    expect(steps[1].data).toMatchObject({ concept: 'LOSS' });
    expect(steps[1].data?.front_art).toBe(toPng(turned(mass)));

    // revise: the designer gets its program, the picture and the verdict
    const [revise] = calls('revise');
    expect(revise.prompt).toContain(
      `This is your program for the piece LOSS (A mass with a hole cut in it.):\n\n${MASS}`,
    );
    expect(revise.prompt).toContain(
      'What is weak: It is polite.\nWhat to change: Make it risk something.',
    );
    expect(revise.images).toEqual([pick.images?.[1]]);
    expect(steps[2].data?.front_art).toBe(toPng(turned(mass))); // still the pick

    // judge: the piece and its revision, side by side
    const both = await draw(BOTH);
    expect(judge.images).toEqual([
      pick.images?.[1],
      { mimeType: 'image/png', data: toPng(both, 2).split(',')[1] },
    ]);
    expect(judge.prompt).toContain("Picture 2 is the designer's revision");
    expect(judge.prompt).not.toContain('hole cut');

    // head: the designer gets the head's brief, a kit for the strip, the
    // piece that was kept as a picture and as its program, and where the
    // piece lies under the strip
    const [head] = calls('head');
    expect(head.prompt).toContain(HEAD_BRIEF);
    expect(head.prompt).toContain(guide(HEAD_H));
    expect(head.prompt).not.toContain(GUIDE);
    expect(head.prompt).toContain(
      `The piece is LOSS (A mass with a hole cut in it.). The first picture is the piece: its field, at two pixels to a dot. This program draws it:\n\n${BOTH}`,
    );
    expect(head.prompt).toMatch(
      /the piece's field begins \d+ rows under the foot of the head's strip/,
    );
    expect(head.prompt).toContain('Make the head for this piece');
    expect(head.images).toEqual([judge.images?.[1]]);
    expect(steps[3].data?.front_head).toBeUndefined(); // not made yet

    // done: the revision, with the back its program draws, and the head
    // at the top of both faces
    const strip = await draw(STRIP, { h: HEAD_H });
    expect(strip).toHaveLength(ART_W * HEAD_H);
    const last = steps[4];
    expect(last.data?.front_art).toBe(toPng(turned(both)));
    expect(last.data?.back_art).toBe(toPng(await draw(BOTH, { back: true })));
    expect(last.data?.back_art).not.toBe(toPng(turned(both)));
    expect(last.data?.front_head).toBe(toPng(turned(strip)));
    expect(last.data?.back_head).toBe(toPng(mirrored(strip)));
    // every version that drew stays, with what the art director did
    expect(last.state).toEqual({
      count: 1,
      current: {
        key: 'norwegian wood|haruki murakami|',
        book: 'norwegian wood|haruki murakami',
        title: 'Norwegian Wood',
        author: 'Haruki Murakami',
        number: 1,
        run: 1,
        stage: 'done',
        word: 'LOSS',
        idea: 'A mass with a hole cut in it.',
        verdict: {
          good: true,
          weak: 'Nothing.',
          change: 'Make it risk something.',
        },
        pieces: [
          {
            id: 'd1',
            word: 'MEMORY',
            idea: 'Level lines that drift.',
            program: LINES,
            bits: pack(lines),
          },
          {
            id: 'd2',
            word: 'LOSS',
            idea: 'A mass with a hole cut in it.',
            program: MASS,
            bits: pack(mass),
            review: 'It is polite.',
          },
          {
            id: 'd3',
            word: 'SNOW',
            idea: 'A field of dots that thickens downward.',
            program: DOTS,
            bits: pack(await draw(DOTS)),
          },
          {
            id: 'r1',
            word: 'LOSS',
            idea: 'A mass with a hole cut in it.',
            program: BOTH,
            bits: pack(both),
            review: 'Nothing.',
          },
        ],
        heads: [{ id: 'h1', for: 'r1', program: STRIP, bits: pack(strip) }],
        best: 'r1',
        picked: 'd2',
        shown: '1.r1',
        head: '1.h1',
        past: [],
      },
    });
  });

  it('lists every version as it is made, and puts any one of them on show', async () => {
    llm({
      verdicts: [
        verdict(2, false),
        verdict(2, false, 'Still timid.'),
        verdict(1, false, 'Worse.'),
      ],
      revisions: [BOTH, DOTS],
    });
    const steps = await generate();
    const names = (state: object) =>
      choices({ state }).items.map((v) => [v.id, v.label, v.status, v.shown]);

    // while Generate works: the directions, then the choice, then a
    // revision. Nothing can be refined until it is over.
    expect(choices({ state: {} })).toEqual({ items: [] });
    expect(choices({ state: steps[1].state }).refine).toBeUndefined();
    expect(names(steps[0].state)).toEqual([
      ['1.d1', 'Direction 1', '', true],
      ['1.d2', 'Direction 2', '', false],
      ['1.d3', 'Direction 3', '', false],
    ]);
    expect(names(steps[1].state)).toEqual([
      ['1.d1', 'Direction 1', '', false],
      ['1.d2', 'Direction 2', 'Chosen', true],
      ['1.d3', 'Direction 3', '', false],
    ]);

    // at the end: the second revision drew a line the art director liked
    // less, so the first revision is the one kept
    const done = steps.at(-1)?.state as { current: Record<string, unknown> };
    const listed = choices({ state: done });
    expect(listed.items.map((v) => [v.id, v.label, v.status, v.shown])).toEqual(
      [
        ['1.d1', 'Direction 1', '', false],
        ['1.d2', 'Direction 2', 'Chosen', false],
        ['1.d3', 'Direction 3', '', false],
        ['1.r1', 'Revision 1', 'Kept', true],
        ['1.r2', 'Revision 2', '', false],
        ['h0', 'No head', '', false],
        ['1.h1', 'Head 1', '', true],
      ],
    );
    // each artwork has its word, and what the art director said of it:
    // the first pick, and the revision it kept over the later one
    expect(listed.note).toBeUndefined();
    expect(
      listed.items
        .slice(0, 5)
        .map((v) => [v.caption, (v.remarks ?? []).join(' ')]),
    ).toEqual([
      ['MEMORY', ''],
      ['LOSS', 'Art director: It is polite.'],
      ['SNOW', ''],
      ['LOSS', 'Art director: Worse.'],
      ['LOSS', ''],
    ]);
    expect(listed.items.at(-1)?.caption).toBeUndefined(); // a head has no word
    const lines = await draw(LINES);
    const strip = await draw(STRIP, { h: HEAD_H });
    expect(listed.items[0].image).toBe(toPng(lines));
    // the head is a set of its own, with its own size
    expect(listed.items.at(-1)).toMatchObject({
      group: 'Heads',
      height: HEAD_H,
      image: toPng(strip),
    });
    expect(listed.items[0].group).toBeUndefined();
    expect(listed.refine).toEqual([
      { id: 'art', label: 'Refine artwork' },
      { id: 'head', label: 'Refine head' },
    ]);

    // put the first direction on show: the print's data, and the mark moves
    const shown = await choose({ state: done, ctx, choice: '1.d1' });
    expect(shown.data).toEqual(
      bookmarkData({
        title: 'Norwegian Wood',
        author: 'Haruki Murakami',
        word: 'MEMORY',
        number: 1,
        front: lines,
        back: turned(lines),
        head: strip, // the head stays when another artwork goes on show
      }),
    );
    expect(
      choices({ state: shown.state }).items.map((v) => [
        v.id,
        v.status,
        v.shown,
      ]),
    ).toEqual([
      ['1.d1', '', true],
      ['1.d2', 'Chosen', false],
      ['1.d3', '', false],
      ['1.r1', 'Kept', false],
      ['1.r2', '', false],
      ['h0', '', false],
      ['1.h1', '', true],
    ]);
    // a version whose program draws its own back gets that back
    const both = await choose({ state: shown.state, ctx, choice: '1.r1' });
    expect(both.data.back_art).toBe(toPng(await draw(BOTH, { back: true })));
    // the piece that was kept is still the one the next Generate knows of
    expect(both.state.current).toMatchObject({
      best: 'r1',
      shown: '1.r1',
      word: 'LOSS',
    });

    await expect(choose({ state: done, ctx, choice: '1.r9' })).rejects.toThrow(
      'That version is not there.',
    );
    await expect(choose({ state: done, ctx, choice: '1.h9' })).rejects.toThrow(
      'That version is not there.',
    );
    await expect(
      choose({ state: steps[1].state, ctx, choice: '1.d1' }),
    ).rejects.toThrow('Wait until Generate is ready.');
  });

  it('keeps what each artwork starts from in the book and what the art director said of it', async () => {
    const sourced = [
      { ...DIRECTIONS[0], source: '  Toru hears the song on the plane.  ' },
      { ...DIRECTIONS[1], source: 'The well in the meadow.' },
      { ...DIRECTIONS[2], source: 'x'.repeat(400) },
    ];
    llm({
      directions: sourced,
      verdicts: [
        verdict(2, false, 'It is a diagram.', [
          'Lines with no reason.',
          'A blot.',
          '  Static.  ',
        ]),
        verdict(2, false, 'Still a diagram.', ['The blot again.', 'Sharper.']),
        verdict(1, false, 'It could serve any book.', [
          'Holds.',
          'x'.repeat(400),
        ]),
      ],
      revisions: [BOTH, DOTS],
    });
    const done = (await generate()).at(-1);

    // the designer must name a source for each direction: the rule is in
    // its brief, and the field comes first in its answer
    const [write] = calls('write');
    expect(write.prompt).toContain(
      'Start each direction from one particular thing in this book',
    );
    expect(BRIEF).toContain('has no source.');
    expect(HEAD_BRIEF).not.toContain('Start each direction');
    const directions = write.schema.shape.directions as z.ZodArray<z.ZodObject>;
    expect(Object.keys(directions.element.shape)).toEqual([
      'source',
      'word',
      'idea',
      'program',
    ]);

    // the art director is asked for a sentence on each picture, in the
    // schema and in words, and is told the word printed with each
    const [pick, judge] = calls('verdict');
    expect(Object.keys(pick.schema.shape)[0]).toBe('reviews');
    expect(pick.prompt).toContain(
      'You are told the one\nword that is printed with each piece, because the reader has it too.',
    );
    expect(pick.prompt).toContain(
      'Say in a sentence what is weak in each. Then choose the strongest.',
    );
    expect(pick.prompt).not.toMatch(/Toru|well in the meadow/); // not the source
    expect(judge.prompt).toContain(
      'The word printed with picture 1 is LOSS. Picture 2 keeps it.',
    );
    expect(judge.prompt).toContain(
      'Say in a sentence what is weak in each. Then choose the one to print.',
    );

    // the designer of the revision and of the head are told the source
    expect(calls('revise')[0].prompt).toContain(
      'It starts from this in the book: The well in the meadow.',
    );
    expect(calls('head')[0].prompt).toContain(
      '(A mass with a hole cut in it.). It starts from this in the book: The well in the meadow. The first picture is the piece',
    );

    // each artwork lists its source and the latest remark on it. Of the
    // one chosen, the remark is what was called weak: the status line and
    // the plate say the same. A revision keeps the source of its piece.
    const said = Object.fromEntries(
      choices({ state: done?.state })
        .items.filter((v) => v.caption)
        .map((v) => [v.id, v.remarks]),
    );
    expect(said).toEqual({
      '1.d1': [
        'From the book: Toru hears the song on the plane.',
        'Art director: Lines with no reason.',
      ],
      '1.d2': [
        'From the book: The well in the meadow.',
        'Art director: The blot again.', // seen again beside its revision
      ],
      '1.d3': [`From the book: ${'x'.repeat(300)}`, 'Art director: Static.'],
      '1.r1': [
        'From the book: The well in the meadow.',
        'Art director: It could serve any book.', // kept at the end
      ],
      '1.r2': [
        'From the book: The well in the meadow.',
        `Art director: ${'x'.repeat(300)}`,
      ],
    });
    expect(done?.note).toBe('Ready, with doubts: It could serve any book.');
    expect(choices({ state: done?.state }).note).toBeUndefined();
    expect(done?.state.current.pieces[3]).toMatchObject({
      id: 'r1',
      source: 'The well in the meadow.',
      review: 'It could serve any book.',
    });

    // a refinement was shown to no one: it has its word and its source,
    // and no remark of the art director's
    generateObject.mockReset();
    llm({ revisions: [LINES] });
    const refined = await prepare({
      config,
      state: done?.state,
      ctx,
      request: { part: 'art', note: '' },
    });
    expect(
      choices({ state: refined.state }).items.find((v) => v.id === '1.u1'),
    ).toMatchObject({
      caption: 'LOSS',
      label: 'Refinement 1',
      remarks: ['From the book: The well in the meadow.'],
    });

    // a piece from before sources and remarks were kept: the doubts are a
    // note, as they were, and nothing is listed
    const cur = done?.state.current as { pieces: Record<string, unknown>[] };
    const old = {
      ...done?.state,
      current: {
        ...cur,
        pieces: cur.pieces.map(
          ({ review: _review, source: _source, ...piece }) => piece,
        ),
      },
    };
    expect(choices({ state: old }).note).toBe(
      "The art director's doubts: It could serve any book.",
    );
    expect(choices({ state: old }).items[0].remarks).toBeUndefined();
  });

  it('lets a revision replace the idea, with its source and its word, when the idea is what was refused', async () => {
    // the revision comes back as another idea: the art director is told
    // that the word changed, and the piece that is kept prints its own
    llm({
      directions: [
        { ...DIRECTIONS[0], source: 'The song on the plane.' },
        DIRECTIONS[1],
        DIRECTIONS[2],
      ],
      verdicts: [
        verdict(1, false, 'It has nothing of this book.'),
        verdict(2, true, 'Nothing.'),
      ],
    });
    const answer = generateObject.getMockImplementation();
    generateObject.mockImplementation(async (req: Req) =>
      kind(req) === 'revise'
        ? {
            source: 'The well in the meadow.',
            word: 'well',
            idea: 'A shaft that darkens downward.',
            program: MASS,
          }
        : answer?.(req),
    );
    const done = (await generate()).at(-1);
    const [revise] = calls('revise');
    expect(Object.keys(revise.schema.shape)).toEqual([
      'source',
      'word',
      'idea',
      'program',
    ]);
    expect(revise.prompt).toContain(
      'If the objection is to the idea and not to the drawing, replace the idea: start from another particular thing in the book, and give its source, a new word and the new idea. If not, give the source, the word and the idea as they are.',
    );
    expect(calls('verdict')[1].prompt).toContain(
      'The word printed with picture 1 is MEMORY. The designer replaced the idea: the word with picture 2 is WELL.',
    );
    expect(done?.data).toMatchObject({ concept: 'WELL' });
    expect(done?.state.current).toMatchObject({
      best: 'r1',
      word: 'WELL',
      idea: 'A shaft that darkens downward.',
    });
    expect(done?.state.current.pieces.at(-1)).toMatchObject({
      id: 'r1',
      word: 'WELL',
      idea: 'A shaft that darkens downward.',
      source: 'The well in the meadow.',
    });
    const items = choices({ state: done?.state }).items;
    expect(items.slice(0, 4).map((v) => v.caption)).toEqual([
      'MEMORY',
      'LOSS',
      'SNOW',
      'WELL',
    ]);
    // the head is made for the piece that was kept, with its source
    expect(calls('head')[0].prompt).toContain(
      'The piece is WELL (A shaft that darkens downward.). It starts from this in the book: The well in the meadow.',
    );

    // the owner's Refine is a small step: it keeps the idea, the word and
    // the source, also when the designer sends others
    generateObject.mockReset();
    generateObject.mockImplementation(async () => ({
      source: 'The firefly on the roof.',
      word: 'Firefly',
      idea: 'One dot of light over the roofs.',
      program: DOTS,
    }));
    const refined = await prepare({
      config,
      state: done?.state,
      ctx,
      request: { part: 'art', note: 'Use the firefly.' },
    });
    expect(Object.keys(calls('revise')[0].schema.shape)).toEqual(['program']);
    expect(calls('revise')[0].prompt).not.toContain('replace the idea');
    expect(refined.data).toMatchObject({ concept: 'WELL' });
    expect(refined.state.current.pieces.at(-1)).toMatchObject({
      id: 'u1',
      word: 'WELL',
      idea: 'A shaft that darkens downward.',
      source: 'The well in the meadow.',
      program: DOTS,
    });
  });

  it('with the second look on, the designer sees its own drawings and its head and fixes them before they are judged', async () => {
    const looked = { ...config, look: 'on' };
    const FIXED =
      'for (var k = 0; k < 20; k++) line(20, 40 + k * 28, 228, 30 + k * 30, 3);';
    const HEAD_FIXED = `${STRIP} rect(150, 4, 40, 20);`;
    const seen: Req[] = [];
    generateObject.mockImplementation(async (req: Req) => {
      seen.push(req);
      const shape = Object.keys(req.schema.shape);
      if (shape.includes('directions')) return { directions: DIRECTIONS };
      if (shape.includes('fixes')) {
        return {
          fixes: [
            {
              direction: 1,
              seen: 'The lines run off the right edge.',
              program: FIXED,
            },
            { direction: 3, seen: 'Nothing wrong.', program: DOTS }, // the same: no change
            { direction: 2, seen: 'Broken.', program: BROKEN }, // cannot draw: undone
            { direction: 9, seen: 'No such.', program: LINES },
          ],
        };
      }
      if (shape.includes('changed')) {
        return {
          changed: true,
          seen: 'The sun is lost at the edge.',
          program: HEAD_FIXED,
        };
      }
      if (shape.includes('runs')) return { runs: false, program: STRIP };
      if (shape.includes('choice')) {
        return {
          reviews: ['a', 'b', 'c'],
          choice: 1,
          good: true,
          weak: 'Fine.',
          change: 'None.',
        };
      }
      return { source: '', word: '', idea: '', program: MASS };
    });
    const steps = await generate({}, looked);
    expect(steps.map((s) => s.note).slice(0, 3)).toEqual([
      'Drew 3 directions. Looking at them again.',
      'Drew 3 directions. Choosing one.',
      'Chose MEMORY. Revising it.',
    ]);
    expect(steps.map((s) => s.note)).toContain(
      'Made the head. Looking at it again.',
    );

    // the look: all three programs, the pictures, and the order to keep the idea
    const look = seen.find((r) => 'fixes' in r.schema.shape) as Req;
    expect(look.images).toHaveLength(3);
    expect(look.prompt).toContain(
      `Direction 1: MEMORY (Level lines that drift.) Picture 1.`,
    );
    expect(look.prompt).toContain(LINES);
    expect(look.prompt).toContain('Keep the idea and the word.');
    expect(look.thinking).toBe('medium');

    // the art director sees the fixed first direction, the others as they were
    const pick = seen.find((r) => 'choice' in r.schema.shape) as Req;
    expect(pick.images?.[0].data).toBe(
      toPng(await draw(FIXED), 2).split(',')[1],
    );
    expect(pick.images?.[1].data).toBe(
      toPng(await draw(MASS), 2).split(',')[1],
    );
    const pieces = steps.at(-1)?.state.current.pieces;
    expect(pieces[0]).toMatchObject({
      id: 'd1',
      program: FIXED,
      seen: 'The lines run off the right edge.',
    });
    expect(pieces[1]).toMatchObject({ id: 'd2', program: MASS });
    expect(pieces[1].seen).toBeUndefined();
    expect(pieces[2].seen).toBeUndefined();
    expect(choices({ state: steps.at(-1)?.state }).items[0].remarks).toContain(
      'Designer, on looking again: The lines run off the right edge.',
    );

    // the head: seen with the piece, fixed, and drawn again
    const headLook = seen.find((r) => 'changed' in r.schema.shape) as Req;
    expect(headLook.images).toHaveLength(2);
    expect(headLook.prompt).toContain(`This program draws it:\n\n${STRIP}`);
    expect(steps.at(-1)?.state.current.heads[0]).toMatchObject({
      program: HEAD_FIXED,
      seen: 'The sun is lost at the edge.',
    });
    expect(steps.at(-1)?.data?.back_head).toBe(
      toPng(mirrored(await draw(HEAD_FIXED, { h: HEAD_H }))),
    );

    // without the switch: no look, as before
    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    await generate();
    expect(
      calls().some(
        (r) => 'fixes' in r.schema.shape || 'changed' in r.schema.shape,
      ),
    ).toBe(false);
  });

  it('revises once even when the art director calls the first pick good', async () => {
    llm({
      verdicts: [verdict(3, true), verdict(1, true, 'Nothing.')],
      revisions: [LINES],
    });
    const steps = await generate();
    expect(steps.map((s) => s.note)).toEqual([
      'Drew 3 directions. Choosing one.',
      'Chose SNOW. Revising it.',
      'Revised. Judging the revision.',
      'Making the head.',
      undefined,
    ]);
    expect(generateObject).toHaveBeenCalledTimes(5); // the least a Generate makes
    // the art director kept the first pick over its revision
    expect(steps.at(-1)).toMatchObject({
      more: false,
      data: { concept: 'SNOW' },
    });
    expect(keptProgram(steps.at(-1)?.state.current)).toBe(DOTS);
    // a program that draws one face: the back is the front turned
    const dots = await draw(DOTS);
    expect(steps.at(-1)?.data?.back_art).toBe(toPng(turned(dots)));
    expect(steps.at(-1)?.data?.front_art).toBe(toPng(turned(dots)));
  });

  it('revises twice at most and says so when the art director still has doubts', async () => {
    llm({
      verdicts: [
        verdict(1, false),
        verdict(2, false, 'Still a pattern.'),
        verdict(2, false, 'It could serve any book.'),
      ],
      revisions: [MASS, BOTH],
    });
    const steps = await generate();
    expect(calls('verdict')).toHaveLength(3);
    expect(calls('revise')).toHaveLength(2);
    expect(calls('head')).toHaveLength(1);
    expect(generateObject).toHaveBeenCalledTimes(7); // the most, when nothing is mended
    expect(steps.at(-1)).toMatchObject({
      more: false,
      note: 'Ready, with doubts: It could serve any book.',
    });
    expect(steps.at(-1)?.state.current).toMatchObject({
      best: 'r2',
      verdict: { good: false },
    });
    expect(keptProgram(steps.at(-1)?.state.current)).toBe(BOTH);
    // the second revision answered the second verdict
    expect(calls('revise')[1].prompt).toContain(
      'What is weak: Still a pattern.',
    );
  });

  it('keeps the earlier piece when the art director prefers the first of the two', async () => {
    llm({
      verdicts: [
        verdict(1, false),
        verdict(1, false, 'The revision lost its nerve.'),
      ],
      revisions: [MASS],
    });
    const steps = await generate();
    expect(keptProgram(steps.at(-1)?.state.current)).toBe(LINES);
    expect(steps.at(-1)?.note).toBe(
      'Ready, with doubts: The revision lost its nerve.',
    );
    expect(calls('revise')).toHaveLength(1); // no second revision
  });

  it('sends a revision that does not run back to the designer once, with the fault', async () => {
    // mended at the second try: it is judged like any revision
    llm({
      verdicts: [verdict(1, false, 'Flat.'), verdict(2, true)],
      revisions: [BROKEN, MASS],
    });
    let steps = await generate();
    expect(steps.map((s) => s.note)).toEqual([
      'Drew 3 directions. Choosing one.',
      'Chose MEMORY. Revising it.',
      'Revised. Judging the revision.',
      'Chose MEMORY. Revising it.',
      'Revised. Judging the revision.',
      'Making the head.',
      undefined,
    ]);
    const [, mend] = calls('revise');
    expect(mend.prompt).toContain(
      `it could not be used: The program failed: SyntaxError: expecting ',' (line 1).\n\n${BROKEN}\n\nMend it`,
    );
    expect(mend.prompt).toContain('What is weak: Flat.');
    expect(keptProgram(steps.at(-1)?.state.current)).toBe(MASS);
    expect(steps.at(-1)?.state.current).toMatchObject({ best: 'r1' });
    expect(steps.at(-1)?.state.current.lost).toBeUndefined();
    expect(
      choices({ state: steps.at(-1)?.state }).items.map((v) => v.id),
    ).toEqual(['1.d1', '1.d2', '1.d3', '1.r1', 'h0', '1.h1']);

    // broken twice: the round is given up, and the page says why
    generateObject.mockReset();
    llm({
      verdicts: [verdict(1, false, 'Flat.')],
      revisions: [BROKEN, BROKEN],
    });
    steps = await generate();
    expect(calls('revise')).toHaveLength(2);
    expect(calls('verdict')).toHaveLength(1); // nothing to judge
    const fault =
      "Revision 1 could not be used: The program failed: SyntaxError: expecting ',' (line 1).";
    expect(steps.at(-1)).toMatchObject({
      more: false,
      note: `Ready, with doubts: Flat. ${fault}`,
    });
    expect(keptProgram(steps.at(-1)?.state.current)).toBe(LINES);
    // the page says why, and the doubt is the kept piece's remark
    const told = choices({ state: steps.at(-1)?.state });
    expect(told.note).toBe(fault);
    expect(told.items[0]).toMatchObject({
      status: 'Kept',
      remarks: ['Art director: Flat.'],
    });

    // a revision that prints worse, then one that changes nothing
    generateObject.mockReset();
    llm({
      verdicts: [verdict(1, false, 'Flat.')],
      revisions: ['rect(0, 0, W, 450);', LINES],
    });
    steps = await generate();
    expect(calls('revise')[1].prompt).toContain(
      'it could not be used: It prints worse than the piece it revises: 70% of the field is black.',
    );
    expect(steps.at(-1)?.note).toBe(
      'Ready, with doubts: Flat. Revision 1 could not be used: It is the same program as before.',
    );
  });

  it('leaves out a direction that does not draw, and fails when none does', async () => {
    const [first, second, third] = DIRECTIONS;
    llm({
      verdicts: [verdict(2, true), verdict(1, true)],
      revisions: [LINES],
      directions: [
        { ...first, program: BROKEN },
        { ...second, program: BLANK },
        third,
      ],
    });
    const steps = await generate();
    expect(steps[0].note).toBe('Drew 1 directions. Choosing one.');
    const [pick] = calls('verdict');
    expect(pick.images).toHaveLength(1);
    expect(pick.prompt).toContain('One picture follows: proposal 1');
    // the art director's 2 is out of range: the one picture there is wins
    expect(steps.at(-1)?.data).toMatchObject({ concept: 'SNOW' });
    // what did not draw is said on the page, not only in the log
    expect(steps.at(-1)?.note).toBe(
      "Ready. See the preview. Direction 1 did not draw: The program failed: SyntaxError: expecting ',' (line 1). Direction 2 did not draw: Almost nothing is drawn.",
    );
    expect(choices({ state: steps.at(-1)?.state }).note).toContain(
      'Direction 2 did not draw: Almost nothing is drawn.',
    );

    generateObject.mockReset();
    llm({
      directions: [
        { ...first, program: BROKEN },
        { ...second, program: BLANK },
        { ...third, program: 'throw 1' },
      ],
    });
    const written = await prepare({ config, state: {}, ctx });
    expect(written.more).toBe(true);
    expect(written.data).toBeUndefined();
    await expect(
      prepare({ config, state: written.state, ctx, resume: true }),
    ).rejects.toThrow(
      /^No direction could be drawn\. The program failed: SyntaxError/,
    );
  });

  it('tells the art director what cannot print, and such a piece is never called good', async () => {
    const HEAVY = 'rect(0, 0, W, 450);';
    llm({
      verdicts: [verdict(1, true), verdict(1, true)],
      revisions: [`${HEAVY} dot(1, 600);`],
      directions: [
        { ...DIRECTIONS[0], program: HEAVY },
        DIRECTIONS[1],
        DIRECTIONS[2],
      ],
    });
    const steps = await generate();
    expect(calls('verdict')[0].prompt).toContain(
      'Proposal 1: It cannot print as it is: 70% of the field is black.',
    );
    expect(calls('revise')[0].prompt).toContain(
      'It cannot print as it is: 70% of the field is black.',
    );
    expect(steps.at(-1)?.state.current).toMatchObject({
      verdict: { good: false },
    });
  });

  it('tries a slow stage again with less thinking, once', async () => {
    generateObject.mockRejectedValue(new Error('Gemini timed out after 45s'));
    const slow = await prepare({ config, state: {}, ctx });
    expect(slow).toMatchObject({
      more: true,
      note: 'Gemini was slow. Trying again with less thinking.',
    });
    expect(slow.data).toBeUndefined();
    expect(slow.state.current).toMatchObject({
      stage: 'write',
      thinking: 'low',
    });

    // a second timeout is the caller's to see
    await expect(
      prepare({ config, state: slow.state, ctx, resume: true }),
    ).rejects.toThrow('Gemini timed out');

    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(2, true)], revisions: [MASS] });
    const again = await prepare({
      config,
      state: slow.state,
      ctx,
      resume: true,
    });
    expect(again.note).toBe('Drew 3 directions. Choosing one.');
    let last = again;
    while (last.more) {
      last = await prepare({ config, state: last.state, ctx, resume: true });
    }
    expect(calls().map((req) => req.thinking)).toEqual([
      'low',
      'low',
      'low',
      'low',
      'low',
    ]);
  });

  it('asks again with the level in capitals, then with none, when the model refuses the thinking level', async () => {
    // this model takes the level only in capitals
    llm({ verdicts: [verdict(1, true), verdict(2, true)], revisions: [MASS] });
    let answer = generateObject.getMockImplementation();
    generateObject.mockImplementation(async (req: Req) => {
      if (req.thinking && req.thinking !== req.thinking.toUpperCase())
        throw new Error('Gemini 400: Invalid value at "thinking_level"');
      return answer?.(req);
    });
    let steps = await generate();
    // refused once, then capitals for the rest of the work: the same model
    // answered, so no other model was tried
    expect(calls().map((req) => [req.model, req.thinking])).toEqual([
      ['gemini-strong', 'medium'],
      ['gemini-strong', 'MEDIUM'],
      ['gemini-strong', 'LOW'],
      ['gemini-strong', 'MEDIUM'],
      ['gemini-strong', 'LOW'],
      ['gemini-strong', 'LOW'],
    ]);
    expect(steps.at(-1)?.note).toBeUndefined();

    // this one takes no level at all: twice refused, then none is sent,
    // and the page says that the thinking was not held down
    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(2, true)], revisions: [MASS] });
    answer = generateObject.getMockImplementation();
    generateObject.mockImplementation(async (req: Req) => {
      if (req.thinking)
        throw new Error('Gemini 400: Unknown name "thinkingLevel"');
      return answer?.(req);
    });
    steps = await generate();
    expect(calls().map((req) => req.thinking)).toEqual([
      'medium',
      'MEDIUM',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(steps.at(-1)?.note).toBe(
      'Ready. See the preview. Gemini did not take the thinking level, so it thought as much as it chose.',
    );

    // a 400 on a request with no level left to drop is the caller's to see
    generateObject.mockReset();
    generateObject.mockRejectedValue(new Error('Gemini 400: bad request'));
    await expect(prepare({ config, state: {}, ctx })).rejects.toThrow(
      'Gemini 400',
    );
    expect(generateObject).toHaveBeenCalledTimes(3);

    // the designer's level is the owner's setting; anything else is medium
    for (const [setting, level] of [
      ['high', 'high'],
      [' LOW ', 'low'],
      ['xhigh', 'medium'],
      ['', 'medium'],
    ]) {
      generateObject.mockReset();
      llm();
      await prepare({
        config: { ...config, thinking: setting },
        state: {},
        ctx,
      });
      expect(calls('write')[0].thinking).toBe(level);
    }

    // "default": no call names a level, and each model thinks as it does
    // by itself; only a slow call still asks for less
    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(2, true)], revisions: [MASS] });
    await generate({}, { ...config, thinking: ' Default ' });
    expect(calls().map((req) => req.thinking)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);

    // the slip's own list starts with the model that a free key can use
    const module = await import('@/plugins/bookmark.js');
    expect(module.defaults.config).toMatchObject({
      geminiModel: 'gemini-4-hydrogen',
      thinking: 'medium',
    });
  });

  it('counts the calls and the tokens of a Generate and of a Refine, and says them on the page', async () => {
    llm({
      verdicts: [verdict(1, false, 'Flat.'), verdict(2, true, 'Nothing.')],
      revisions: [MASS],
    });
    const answer = generateObject.getMockImplementation();
    // the provider reports what it billed for each reply
    type Counted = Req & { onUsage?: (used: object) => void };
    generateObject.mockImplementation(async (req: Counted) => {
      req.onUsage?.({ input: 2000, output: 500, thinking: 1500, cached: 0 });
      return answer?.(req);
    });
    const steps = await generate();
    expect(steps.at(-1)?.note).toBe(
      'Ready. See the preview. Used 5 calls and 20,000 tokens: 10,000 in, 2,500 out, 7,500 thinking.',
    );
    expect(steps.at(-1)?.state.current.spent).toEqual({
      calls: 5,
      input: 10_000,
      output: 2500,
      thinking: 7500,
    });
    // the count stays on the page after the status line is gone
    expect(choices({ state: steps.at(-1)?.state }).note).toBe(
      'Generate 1: Used 5 calls and 20,000 tokens: 10,000 in, 2,500 out, 7,500 thinking.',
    );

    // a Refine counts its own
    generateObject.mockImplementation(async (req: Counted) => {
      req.onUsage?.({ input: 2000, output: 500, thinking: 1500, cached: 0 });
      return { runs: false, program: BAND };
    });
    const refined = await prepare({
      config,
      state: steps.at(-1)?.state,
      ctx,
      request: { part: 'head', note: '' },
    });
    expect(refined.note).toMatch(
      /^Refined the head: \d+% of it changed\. See the preview\. Used 2 calls and 8,000 tokens: 4,000 in, 1,000 out, 3,000 thinking\.$/,
    );
    expect(refined.state.current.spent).toMatchObject({ calls: 5 }); // the Generate's

    // a call that was dropped as slow is counted, and said: it can be
    // billed though nothing came back
    generateObject.mockReset();
    generateObject.mockRejectedValueOnce(
      new Error('Gemini timed out after 45s'),
    );
    generateObject.mockImplementation(async (req: Counted) => {
      req.onUsage?.({ input: 100, output: 50, thinking: 0 });
      return { runs: false, program: BAND };
    });
    const slow = await prepare({
      config,
      state: steps.at(-1)?.state,
      ctx,
      request: { part: 'head', note: '' },
    });
    const again = await prepare({
      config,
      state: slow.state,
      ctx,
      resume: true,
    });
    expect(again.note).toMatch(
      /^Refined the head: \d+% of it changed\. See the preview\. Used 3 calls and 300 tokens: 200 in, 100 out, 0 thinking\. 1 slow call was dropped and can be billed too\.$/,
    );
  });

  it('passes over a model the key cannot use, for the rest of the Generate, and says who answered', async () => {
    llm({ verdicts: [verdict(1, true), verdict(2, true)], revisions: [MASS] });
    const answer = generateObject.getMockImplementation();
    generateObject.mockImplementation(async (req: Req) => {
      if (req.model === 'gemini-strong')
        throw new Error('Gemini 429: no quota');
      return answer?.(req);
    });
    let steps = await generate();
    // refused once, then not asked again
    expect(calls().map((r) => r.model)).toEqual([
      'gemini-strong',
      'gemini-quick',
      'gemini-quick',
      'gemini-quick',
      'gemini-quick',
      'gemini-quick',
    ]);
    expect(calls()[1].prompt).toBe(calls()[0].prompt);
    expect(steps.at(-1)?.note).toBe(
      'Ready. See the preview. Made by gemini-quick: gemini-strong did not answer.',
    );

    // every model of the slip refused: the account's default model answers
    generateObject.mockReset();
    llm({
      verdicts: [verdict(1, false, 'Flat.'), verdict(2, true)],
      revisions: [MASS],
    });
    const fallback = generateObject.getMockImplementation();
    generateObject.mockImplementation(async (req: Req) => {
      if (req.model) throw new Error(`Gemini 404: no model ${req.model}`);
      return fallback?.(req);
    });
    steps = await generate();
    expect(calls().map((r) => r.model)).toEqual([
      'gemini-strong',
      'gemini-quick',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(steps.at(-1)?.note).toBe(
      'Ready. See the preview. Made by the default model: gemini-strong and gemini-quick did not answer.',
    );

    // any other failure is the caller's to see
    generateObject.mockReset();
    generateObject.mockRejectedValue(new Error('Gemini 500: oops'));
    await expect(prepare({ config, state: {}, ctx })).rejects.toThrow(
      'Gemini 500',
    );
    expect(generateObject).toHaveBeenCalledTimes(1);
  });

  it('finishes with the piece in hand when a later stage fails', async () => {
    llm({ verdicts: [verdict(2, false, 'Timid.')] });
    const answer = generateObject.getMockImplementation();
    generateObject.mockImplementation(async (req: Req) => {
      if (kind(req) === 'revise') throw new Error('Gemini 500: oops');
      return answer?.(req);
    });
    const steps = await generate();
    expect(steps.at(-1)).toMatchObject({
      more: false,
      note: 'Ready, with doubts: Timid. The revision did not run: Gemini 500: oops',
    });
    expect(keptProgram(steps.at(-1)?.state.current)).toBe(MASS);
  });

  it('a new Generate for the same book asks for other directions, under the same number', async () => {
    llm({ verdicts: [verdict(2, true), verdict(1, true)], revisions: [LINES] });
    const done = (await generate()).at(-1);
    generateObject.mockClear();

    // resume after the end is a new Generate, not a step
    const again = await prepare({
      config,
      state: done?.state,
      ctx,
      resume: true,
    });
    expect(calls('write')[0].prompt).toContain(
      'Your last piece for this book was LOSS: A mass with a hole cut in it. Do not repeat it.',
    );
    expect(again.state.current).toMatchObject({ stage: 'pick', number: 1 });
    expect(again.state.count).toBe(1);

    // another book: the next number, and no mention of the last piece; a
    // Generate left half done for the first book does not carry over
    generateObject.mockClear();
    const other = await prepare({
      config: {
        ...config,
        title: 'Dune',
        direction: 'the desert, not the worm',
      },
      state: again.state,
      ctx,
      resume: true,
    });
    expect(other.state.current).toMatchObject({
      stage: 'pick',
      number: 2,
      title: 'Dune',
    });
    expect(calls('write')[0].prompt).not.toContain('Your last piece');
    expect(calls('write')[0].prompt).toContain(
      'The reader asks: the desert, not the worm',
    );
  });

  it('makes whatever the model sends safe to draw and to print', async () => {
    generateObject.mockImplementation(async (req: Req) => {
      if (kind(req) === 'write') {
        return {
          directions: [
            {
              word: 'inter <b>dependence</b> and more',
              idea: '  Lines.  ',
              program: `\`\`\`js\n${LINES}\n\`\`\``,
            },
            { word: 7, idea: 'No program.', program: '' },
            { idea: 'x'.repeat(900), program: 9 },
            { word: 'FOURTH', idea: 'One more.', program: MASS },
            { word: 'FIFTH', idea: 'One too many.', program: DOTS },
          ],
        };
      }
      if (kind(req) === 'verdict') {
        return { choice: 'the second', good: 'yes', weak: 9, change: null };
      }
      return { program: `\`\`\`\n${LINES}\n\`\`\`` };
    });
    const steps = await generate(
      {},
      { ...config, title: 'A <i>title</i> & more', author: '' },
    );
    // the directions with no program are dropped, three at most are
    // kept, and a choice that is not a number takes the first picture
    expect(calls('verdict')[0].images).toHaveLength(3);
    expect(steps.at(-1)?.data).toMatchObject({
      concept: 'INTERBDEPENDENCEBA',
      concept_size: 21,
      short: 'ITIM',
      // the title reaches the template escaped, so it prints as text
      title: 'A &lt;i&gt;title&lt;/i&gt; &amp; more',
    });
    expect(keptProgram(steps.at(-1)?.state.current)).toBe(LINES);
    expect(
      [
        'The Old Man and the Sea',
        'Dune',
        'Designing Data-Intensive Applications',
        '',
      ].map(shortOf),
    ).toEqual(['OMS', 'DUNE', 'DDIA', 'BOOK']);
  });

  it('keeps the versions of the last three Generates for the same book', async () => {
    type Listed = ReturnType<typeof choices>['items'];
    const sets = (items: Listed) => {
      const all: Record<string, string[]> = {};
      for (const v of items) {
        const name = v.group ?? '';
        all[name] = [
          ...(all[name] ?? []),
          `${v.id}${v.status ? ` ${v.status}` : ''}${v.shown ? ' shown' : ''}`,
        ];
      }
      return all;
    };

    // one Generate: one set, with no name
    llm({ verdicts: [verdict(2, true), verdict(1, true)], revisions: [BOTH] });
    const first = (await generate()).at(-1);
    expect(sets(choices({ state: first?.state }).items)).toEqual({
      '': ['1.d1', '1.d2 Kept shown', '1.d3', '1.r1'],
      Heads: ['h0', '1.h1 shown'],
    });

    // a second for the same book: both sets, the newest first
    generateObject.mockReset();
    llm({ verdicts: [verdict(3, false), verdict(2, true)], revisions: [BOTH] });
    const second = (await generate(first?.state)).at(-1);
    expect(second?.state.current).toMatchObject({ run: 2, number: 1 });
    expect(sets(choices({ state: second?.state }).items)).toEqual({
      'Generate 2': ['2.d1', '2.d2', '2.d3 Chosen', '2.r1 Kept shown'],
      'Generate 2, heads': ['h0', '2.h1 shown'],
      'Generate 1': ['1.d1', '1.d2 Kept', '1.d3', '1.r1'],
      'Generate 1, heads': ['1.h1'],
    });

    // a version of the first set goes on show, and prints as it was,
    // under the head that was on show
    const lines = await draw(LINES);
    const shown = await choose({ state: second?.state, ctx, choice: '1.d1' });
    expect(shown.data).toEqual(
      bookmarkData({
        title: 'Norwegian Wood',
        author: 'Haruki Murakami',
        word: 'MEMORY',
        number: 1,
        front: lines,
        back: turned(lines),
        head: await draw(STRIP, { h: HEAD_H }),
      }),
    );
    expect(shown.state.current).toMatchObject({ shown: '1.d1', head: '2.h1' });
    // a head of the first set goes on show too, and the artwork stays
    const headed = await choose({ state: shown.state, ctx, choice: '1.h1' });
    expect(headed.state.current).toMatchObject({ shown: '1.d1', head: '1.h1' });
    expect(headed.data.front_art).toBe(shown.data.front_art);
    expect(sets(choices({ state: shown.state }).items)['Generate 1']).toEqual([
      '1.d1 shown',
      '1.d2 Kept',
      '1.d3',
      '1.r1',
    ]);
    await expect(
      choose({ state: shown.state, ctx, choice: '3.d1' }),
    ).rejects.toThrow('That version is not there.');

    // while the third works, the earlier sets stay; its own has no Kept yet
    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    const working = await prepare({
      // the same book with another direction is still the same book
      config: { ...config, direction: 'more water' },
      state: shown.state,
      ctx,
      resume: true,
    });
    expect(working.state.current).toMatchObject({
      run: 3,
      number: 1,
      stage: 'pick',
    });
    expect(Object.keys(sets(choices({ state: working.state }).items))).toEqual([
      'Generate 3',
      'Generate 2',
      'Generate 2, heads',
      'Generate 1',
      'Generate 1, heads',
    ]);
    expect(calls('write')[0].prompt).toContain(
      'Your last piece for this book was SNOW',
    );

    // a fourth: three sets stay, the oldest goes
    const third = await prepare({
      config: { ...config, direction: 'more water' },
      state: working.state,
      ctx,
      resume: true,
    });
    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    const fourth = (await generate(third.state)).at(-1);
    // (the third was left before it had a head)
    expect(Object.keys(sets(choices({ state: fourth?.state }).items))).toEqual([
      'Generate 4',
      'Generate 4, heads',
      'Generate 3',
      'Generate 2',
      'Generate 2, heads',
    ]);

    // another book starts again
    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    const other = (
      await generate(fourth?.state, { ...config, title: 'Dune' })
    ).at(-1);
    expect(other?.state.current).toMatchObject({ run: 1, number: 2, past: [] });
    expect(sets(choices({ state: other?.state }).items)).toEqual({
      '': ['1.d1 Kept shown', '1.d2', '1.d3', '1.r1'],
      Heads: ['h0', '1.h1 shown'],
    });
  });

  it('takes versions saved before runs were numbered as the first run', async () => {
    llm({ verdicts: [verdict(2, true), verdict(1, true)], revisions: [BOTH] });
    const now = (await generate()).at(-1)?.state.current as Record<
      string,
      unknown
    >;
    // as an older version of this file left it: no book, no run, no head,
    // a bare id
    const {
      book: _book,
      run: _run,
      past: _past,
      heads: _heads,
      head: _head,
      ...old
    } = now;
    const state = { count: 1, current: { ...old, shown: 'd3' } };
    const listed = choices({ state });
    expect(
      listed.items.map((v) => `${v.id}${v.shown ? ' shown' : ''}`),
    ).toEqual(['1.d1', '1.d2', '1.d3 shown', '1.r1']);
    // a piece from before there were heads can be given one
    expect(listed.refine).toEqual([
      { id: 'art', label: 'Refine artwork' },
      { id: 'head', label: 'Make head' },
    ]);
    const shown = await choose({ state, ctx, choice: '1.d1' });
    expect(shown.state.current.shown).toBe('1.d1');
    expect(shown.data.front_head).toBeUndefined();

    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    const next = (await generate(state)).at(-1);
    expect(next?.state.current).toMatchObject({ run: 2, number: 1 });
    expect(choices({ state: next?.state }).items.map((v) => v.group)).toEqual([
      'Generate 2',
      'Generate 2',
      'Generate 2',
      'Generate 2',
      'Generate 2, heads',
      'Generate 2, heads',
      'Generate 1',
      'Generate 1',
      'Generate 1',
      'Generate 1',
    ]);
  });

  it('sends a head that does not draw back to the designer once, and the piece goes without one after that', async () => {
    // mended at the second try
    llm({
      verdicts: [verdict(1, true), verdict(1, true)],
      revisions: [MASS],
      heads: [BROKEN, BAND],
    });
    let steps = await generate();
    expect(steps.slice(-3).map((s) => s.note)).toEqual([
      'Making the head.',
      'The head did not draw. Mending it.',
      undefined,
    ]);
    const [, mend] = calls('head');
    expect(mend.prompt).toContain(
      `it could not be used: The program failed: SyntaxError: expecting ',' (line 1).\n\n${BROKEN}\n\nMend it`,
    );
    const band = await draw(BAND, { h: HEAD_H });
    expect(steps.at(-1)?.data?.back_head).toBe(toPng(mirrored(band)));
    expect(steps.at(-1)?.state.current).toMatchObject({
      heads: [{ id: 'h1', for: 'd1', program: BAND }],
      head: '1.h1',
    });
    expect(steps.at(-1)?.state.current.lost).toBeUndefined();

    // broken twice, or blank: the piece is ready without a head, the page
    // says why, and the owner can have one made
    generateObject.mockReset();
    llm({
      verdicts: [verdict(1, true), verdict(1, true)],
      revisions: [MASS],
      heads: [BROKEN, BLANK],
    });
    steps = await generate();
    expect(calls('head')).toHaveLength(2);
    expect(steps.at(-1)).toMatchObject({
      more: false,
      note: 'Ready. See the preview. The head could not be drawn: Almost nothing is drawn.',
    });
    expect(steps.at(-1)?.data).toMatchObject({ concept: 'MEMORY' });
    expect(steps.at(-1)?.data?.front_head).toBeUndefined();
    expect(steps.at(-1)?.state.current).toMatchObject({ heads: [] });
    expect(steps.at(-1)?.state.current.head).toBeUndefined();
    expect(choices({ state: steps.at(-1)?.state }).refine?.[1]).toEqual({
      id: 'head',
      label: 'Make head',
    });

    // the call for the head fails: the same
    generateObject.mockReset();
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    const answer = generateObject.getMockImplementation();
    generateObject.mockImplementation(async (req: Req) => {
      if (kind(req) === 'head') throw new Error('Gemini 500: oops');
      return answer?.(req);
    });
    steps = await generate();
    expect(steps.at(-1)).toMatchObject({
      more: false,
      note: 'Ready. See the preview. The head was not made: Gemini 500: oops',
    });
    expect(steps.at(-1)?.data?.front_head).toBeUndefined();
  });

  it('makes a head that runs on from the piece on a taller sheet, and checks that the piece is still there', async () => {
    const strands = [
      {
        word: 'RAIN',
        idea: 'Strands that come in over the top.',
        program: STRANDS,
      },
      DIRECTIONS[1],
      DIRECTIONS[2],
    ];
    llm({
      directions: strands,
      verdicts: [verdict(1, false), verdict(1, true)],
      revisions: [MASS],
      heads: [{ runs: true, program: RUNS }],
    });
    const last = (await generate()).at(-1);
    // the designer is told the two ways, and where the head is in the
    // piece's frame on each face
    const up = 1120 - 640 - (last?.data?.front_top as number);
    const down = last?.data?.back_top as number;
    const [asked] = calls('head');
    expect(asked.prompt).toContain('THE PIECE RUNNING ON (runs: true)');
    expect(asked.prompt).toContain(
      `In the piece's frame the head is the 56 rows from y = ${-up} on the front, and from y = ${-down} on the back.`,
    );
    expect('runs' in asked.schema.shape).toBe(true);

    // the head is the rows of the taller sheet that lie where the head is
    const sheet = await draw(RUNS, { up });
    const strip = sheet.slice(0, ART_W * HEAD_H);
    expect(count(strip)).toBeGreaterThan(400);
    expect(last?.state.current.heads).toEqual([
      { id: 'h1', for: 'd1', program: RUNS, bits: pack(strip), runs: true },
    ]);
    expect(last?.data?.front_head).toBe(toPng(turned(strip)));
    // this program never reads back: the back's head is mirrored
    expect(last?.data?.back_head).toBe(toPng(mirrored(strip)));
    expect(last?.data?.front_art).toBe(toPng(turned(await draw(STRANDS))));
    expect(choices({ state: last?.state }).items.at(-1)).toMatchObject({
      id: '1.h1',
      status: 'Runs on',
      shown: true,
    });

    // a program that reads back draws the back's head too, at the back's
    // own distance from its artwork
    const state = last?.state as { current: Record<string, unknown> };
    generateObject.mockReset();
    const BOTH_FACES = `${RUNS} rect(200, ${-up + 6}, 40, 24); if (back) rect(0, -400, 60, 400);`;
    llm({ heads: [{ runs: true, program: BOTH_FACES }] });
    const own = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: '' },
    });
    expect(calls('head')[0].prompt).toContain(
      `It is the piece running on. This program draws it:\n\n${RUNS}`,
    );
    expect(own.data?.back_head).toBe(
      toPng(
        (await draw(BOTH_FACES, { back: true, up: down })).slice(
          0,
          ART_W * HEAD_H,
        ),
      ),
    );
    expect(own.state.current).toMatchObject({ head: '1.h2' });

    // the piece is not in its field any more: back to the designer once,
    // who may then answer with a picture of its own
    generateObject.mockReset();
    llm({
      heads: [
        { runs: true, program: `${MASS} ink(true); rect(0, -300, W, 300);` },
        STRIP,
      ],
    });
    const first = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: '' },
    });
    expect(first.more).toBe(true);
    const mended = await prepare({
      config,
      state: first.state,
      ctx,
      resume: true,
    });
    expect(calls('head')[1].prompt).toMatch(
      /as the piece running on, and it could not be used: In its field the program does not draw the piece as it is: \d+% of the ink is in another place\./,
    );
    expect(mended.note).toMatch(
      /^Refined the head: \d+% of it changed\. See the preview\.$/,
    );
    expect(mended.state.current.heads.at(-1)).toEqual({
      id: 'h2',
      for: 'd1',
      program: STRIP,
      bits: pack(await draw(STRIP, { h: HEAD_H })),
    });

    // nothing reaches the head (the piece's program unchanged), and the
    // same answer again: the head is given up and what was on show stays
    generateObject.mockReset();
    const SAME = { runs: true, program: STRANDS };
    llm({ heads: [SAME, SAME] });
    const bare = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: '' },
    });
    await expect(
      prepare({ config, state: bare.state, ctx, resume: true }),
    ).rejects.toThrow(
      `The head was not refined: Nothing reaches the head: the rows from y = ${-up} to y = ${-up + 55} are bare.`,
    );

    // in a Generate, a head that cannot run on twice leaves the piece
    // without a head, and the page says why
    generateObject.mockReset();
    llm({
      directions: strands,
      verdicts: [verdict(1, false), verdict(1, true)],
      revisions: [MASS],
      heads: [SAME, SAME],
    });
    const none = (await generate()).at(-1);
    expect(none?.note).toContain(
      'The head could not be drawn: Nothing reaches the head',
    );
    expect(none?.data?.front_head).toBeUndefined();
  }, 60_000);

  // A finished Generate to refine: the art director kept the first
  // direction (LINES) and has doubts.
  async function finished(doubts = 'Too even.') {
    llm({
      verdicts: [verdict(1, false), verdict(1, !doubts, doubts || 'Nothing.')],
      revisions: [MASS],
    });
    const done = (await generate()).at(-1);
    generateObject.mockReset();
    return done?.state as { count: number; current: Record<string, unknown> };
  }
  const ids = (state: object) =>
    choices({ state }).items.map((v) => `${v.id}${v.shown ? ' shown' : ''}`);

  it('refines the artwork on show to the note, as one more version, and keeps the head', async () => {
    const state = await finished();
    llm({ revisions: [DOTS] });
    const out = await prepare({
      config,
      state,
      ctx,
      request: { part: 'art', note: 'Make it rain.' },
    });
    expect(out).toMatchObject({
      more: false,
      note: expect.stringMatching(
        /^Refined the artwork: \d+% of it changed\. See the preview\.$/,
      ),
    });
    expect(generateObject).toHaveBeenCalledTimes(2); // the designer, then the art director

    // the designer gets its program, the picture and the note
    const [req] = calls('revise');
    const lines = await draw(LINES);
    expect(req).toMatchObject({ model: 'gemini-strong', temperature: 1 });
    expect(req.prompt).toContain(BRIEF);
    expect(req.prompt).toContain(
      `This is your program for the piece MEMORY (Level lines that drift.):\n\n${LINES}`,
    );
    expect(req.prompt).toContain(
      'The reader who will use this bookmark has looked at the piece and asks:\nMake it rain.',
    );
    // with what the art director said of this version and would change,
    // and the order to keep the piece
    expect(req.prompt).toContain(
      "The art director, who saw the picture, the book's title and the word, said of it: Too even.\nWhat it would change: Make it risk something.",
    );
    expect(req.prompt).toContain(
      "Refine the piece. This is a small step, not a new piece: keep its idea, its word and its composition, and leave every part of the program that is not concerned as it is. The change itself must be plain to see at the bookmark's real size. Answer the reader first, and the art director where the two agree. Return the whole program.",
    );
    expect(req.prompt).not.toContain('as deeply as it needs');
    expect(req.thinking).toBe('medium');
    expect(req.images).toEqual([
      { mimeType: 'image/png', data: toPng(lines, 2).split(',')[1] },
    ]);

    // the new version is on show; every other version and the head stay
    const dots = await draw(DOTS);
    const strip = await draw(STRIP, { h: HEAD_H });
    expect(ids(out.state)).toEqual([
      '1.d1',
      '1.d2',
      '1.d3',
      '1.r1',
      '1.u1 shown',
      'h0',
      '1.h1 shown',
    ]);
    expect(choices({ state: out.state }).items[4]).toMatchObject({
      label: 'Refinement 1',
      status: '',
      image: toPng(dots),
    });
    expect(out.data).toEqual(
      bookmarkData({
        title: 'Norwegian Wood',
        author: 'Haruki Murakami',
        word: 'MEMORY',
        number: 1,
        front: dots,
        back: turned(dots),
        head: strip,
      }),
    );
    expect(out.state.current).toMatchObject({
      stage: 'done',
      best: 'd1', // the piece the next Generate knows of is the kept one
      shown: '1.u1',
      head: '1.h1',
    });
    expect(out.state.current.job).toBeUndefined();

    // a refinement can be refined again, and the first one stays
    generateObject.mockReset();
    llm({ revisions: [BOTH] });
    const again = await prepare({
      config,
      state: out.state,
      ctx,
      request: { part: 'art', note: '' },
    });
    expect(calls('revise')[0].prompt).toContain(`:\n\n${DOTS}`);
    expect(ids(again.state).slice(4)).toEqual([
      '1.u1',
      '1.u2 shown',
      'h0',
      '1.h1 shown',
    ]);
    // a version that draws its own back gets that back
    expect(again.data?.back_art).toBe(toPng(await draw(BOTH, { back: true })));
  });

  it('refines with no note to what the art director said of the version on show, or to one weakness the designer finds', async () => {
    // the kept piece: its remark, and what the art director would change
    let state = await finished('Too even.');
    llm({ revisions: [DOTS] });
    await prepare({ config, state, ctx, request: { part: 'art', note: '' } });
    expect(calls('revise')[0].prompt).toContain(
      'said of it: Too even.\nWhat it would change: Make it risk something.',
    );
    expect(calls('revise')[0].prompt).toContain('Answer the art director.');
    expect(calls('revise')[0].prompt).not.toContain('The reader who');

    // another version on show, of which nothing was said: the designer
    // finds the one thing itself, and still keeps the piece
    generateObject.mockReset();
    llm({ revisions: [DOTS] });
    const other = await choose({ state, ctx, choice: '1.d2' });
    await prepare({
      config,
      state: other.state,
      ctx,
      request: { part: 'art', note: '' },
    });
    expect(calls('revise')[0].prompt).toContain(
      'No one has said what to change. Look at the picture as an art director would',
    );
    expect(calls('revise')[0].prompt).toContain(
      'This is a small step, not a new piece',
    );
    expect(calls('revise')[0].prompt).toContain('Mend that one thing.');
    expect(calls('revise')[0].prompt).not.toContain('said of it');

    // a note and no remark: the reader alone
    generateObject.mockReset();
    llm({ revisions: [DOTS] });
    await prepare({
      config,
      state: other.state,
      ctx,
      request: { part: 'art', note: 'Thicker.' },
    });
    expect(calls('revise')[0].prompt).toContain('Answer the reader. Return');

    // a remark that belongs to another verdict brings no "would change"
    state = await finished('');
    const refined = await prepare({
      config,
      state: {
        ...state,
        current: {
          ...state.current,
          verdict: { good: false, weak: 'Other.', change: 'Other change.' },
        },
      },
      ctx,
      request: { part: 'art', note: '' },
    }).catch(() => null);
    expect(refined).toBeNull(); // the test LLM has no revision to give
    expect(calls('revise')[0].prompt).toContain('said of it: Nothing.');
    expect(calls('revise')[0].prompt).not.toContain('What it would change');
  });

  it('refines the head on show, or makes one for a piece that has none, and keeps the artwork', async () => {
    const state = await finished();
    llm({ heads: [BAND] });
    const out = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: 'Darker on the left.' },
    });
    expect(out).toMatchObject({
      more: false,
      note: expect.stringMatching(
        /^Refined the head: \d+% of it changed\. See the preview\.$/,
      ),
    });
    expect(generateObject).toHaveBeenCalledTimes(2); // the designer, then the art director

    // the designer gets the piece and the head as it is, each as a picture
    // and as its program, and the note
    const [req] = calls('head');
    const lines = await draw(LINES);
    const strip = await draw(STRIP, { h: HEAD_H });
    expect(req.prompt).toContain(HEAD_BRIEF);
    expect(req.prompt).toContain(`This program draws it:\n\n${LINES}`);
    expect(req.prompt).toContain(
      `The second picture is the head as it is now, at four pixels to a dot. It is a picture of its own. This program draws it:\n\n${STRIP}`,
    );
    expect(req.prompt).toContain(
      'has looked at the head and asks:\nDarker on the left.',
    );
    expect(req.images).toEqual([
      { mimeType: 'image/png', data: toPng(lines, 2).split(',')[1] },
      { mimeType: 'image/png', data: toPng(strip, 4).split(',')[1] },
    ]);

    const band = await draw(BAND, { h: HEAD_H });
    expect(ids(out.state)).toEqual([
      '1.d1 shown',
      '1.d2',
      '1.d3',
      '1.r1',
      'h0',
      '1.h1',
      '1.h2 shown',
    ]);
    expect(out.data?.front_head).toBe(toPng(turned(band)));
    expect(out.data?.front_art).toBe(toPng(turned(lines)));
    expect(out.state.current).toMatchObject({ shown: '1.d1', head: '1.h2' });
    expect(out.state.current.heads).toMatchObject([
      { id: 'h1', for: 'd1' },
      { id: 'h2', for: 'd1', program: BAND },
    ]);

    // another artwork goes on show and the head stays: the designer is told
    // that the head was made for another version, and makes it for this one
    generateObject.mockReset();
    llm({ heads: [BAND] });
    const other = await choose({ state, ctx, choice: '1.d2' });
    const fitted = await prepare({
      config,
      state: other.state,
      ctx,
      request: { part: 'head', note: 'Keep the sun.' },
    });
    const [foreign] = calls('head');
    expect(foreign.prompt).toContain(
      'It was made for another version of the artwork.',
    );
    expect(foreign.prompt).toContain('asks, of the head:\nKeep the sun.');
    expect(foreign.prompt).toContain(
      'Keep from the present head only what still answers the piece.',
    );
    expect(foreign.prompt).toContain(`This program draws it:\n\n${MASS}`);
    expect(fitted.state.current.heads).toMatchObject([
      { id: 'h1', for: 'd1' },
      { id: 'h2', for: 'd2' },
    ]);

    // no head: the owner can always have the plain rule back, and a head
    // again after that
    const none = await choose({ state: out.state, ctx, choice: 'h0' });
    expect(none.state.current).toMatchObject({ shown: '1.d1', head: '' });
    expect(none.data.front_head).toBeUndefined();
    expect(none.data.back_head).toBeUndefined();
    expect(none.data.front_art).toBe(toPng(turned(lines)));
    const plain = choices({ state: none.state });
    expect(ids(none.state).slice(4)).toEqual(['h0 shown', '1.h1', '1.h2']);
    expect(plain.items[4]).toMatchObject({
      label: 'No head',
      group: 'Heads',
      height: HEAD_H,
    });
    // its picture is what prints there: bare paper and the rule
    const rule = inkOf(plain.items[4].image);
    expect([rule.width, rule.height]).toEqual([ART_W, HEAD_H]);
    expect(count(rule.bits)).toBe(ART_W * 2);
    expect(plain.refine?.[1]).toEqual({ id: 'head', label: 'Make head' });
    const back = await choose({ state: none.state, ctx, choice: '1.h1' });
    expect(back.data.back_head).toBe(toPng(mirrored(strip)));

    // a head whose program draws the back itself gets that drawing on the
    // back; one that does not is mirrored there
    generateObject.mockReset();
    const OWN = `${STRIP} rect(120, 0, 30, 14); if (back) rect(200, 0, 48, 20);`;
    llm({ heads: [OWN] });
    const own = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: '' },
    });
    expect(calls('head')[0].prompt).toContain(
      "the back's head is the front's mirrored left to right",
    );
    expect(own.data?.front_head).toBe(
      toPng(turned(await draw(OWN, { h: HEAD_H }))),
    );
    expect(own.data?.back_head).toBe(
      toPng(await draw(OWN, { back: true, h: HEAD_H })),
    );
    expect(out.data?.back_head).toBe(toPng(mirrored(band)));

    // a piece with no head: the first one is made, to the note
    generateObject.mockReset();
    llm({ heads: [BAND] });
    const { heads: _heads, head: _head, ...bare } = state.current;
    const made = await prepare({
      config,
      state: { ...state, current: bare },
      ctx,
      request: { part: 'head', note: 'A horizon.' },
    });
    expect(made.note).toBe('Made the head. See the preview.');
    expect(calls('head')[0].prompt).toContain('asks, of the head:\nA horizon.');
    expect(calls('head')[0].prompt).toContain('Make the head for this piece');
    expect(calls('head')[0].images).toHaveLength(1);
    expect(made.state.current).toMatchObject({ head: '1.h1' });
    expect(made.data?.back_head).toBe(toPng(mirrored(band)));
  });

  it('sends a refinement that cannot be used back to the designer once, then gives it up', async () => {
    const state = await finished();
    llm({ revisions: [BROKEN, DOTS] });
    const first = await prepare({
      config,
      state,
      ctx,
      request: { part: 'art', note: 'More air.' },
    });
    expect(first).toMatchObject({
      more: true,
      note: 'The artwork did not draw. Mending it.',
    });
    expect(first.data).toBeUndefined();
    expect(ids(first.state)).toEqual(ids(state)); // nothing new yet
    const second = await prepare({
      config,
      state: first.state,
      ctx,
      resume: true,
    });
    expect(second).toMatchObject({
      more: false,
      note: expect.stringMatching(
        /^Refined the artwork: \d+% of it changed\. See the preview\.$/,
      ),
    });
    const [, mend] = calls('revise');
    expect(mend.prompt).toContain(`${BROKEN}\n\nMend it`);
    expect(mend.prompt).toContain('asks:\nMore air.');
    expect(second.state.current).toMatchObject({ shown: '1.u1' });

    // broken twice, and a program that changes nothing: the owner is told,
    // and what was on show stays
    for (const [answers, fault] of [
      [[BROKEN, BROKEN], 'The artwork was not refined: The program failed'],
      [[LINES, LINES], 'The artwork was not refined: It is the same program'],
    ] as const) {
      generateObject.mockReset();
      llm({ revisions: [...answers] });
      const one = await prepare({
        config,
        state,
        ctx,
        request: { part: 'art', note: '' },
      });
      await expect(
        prepare({ config, state: one.state, ctx, resume: true }),
      ).rejects.toThrow(fault);
    }

    // a version that draws but prints badly is kept, and the page says so
    generateObject.mockReset();
    llm({ revisions: ['rect(0, 0, W, 450);'] });
    const heavy = await prepare({
      config,
      state,
      ctx,
      request: { part: 'art', note: 'Blacker.' },
    });
    expect(heavy.note).toMatch(
      /^Refined the artwork: \d+% of it changed\. See the preview\. It may print badly: 70% of the field is black\. More than 60% scorches and curls the paper\. Open it up\.$/,
    );

    // a slow call is tried again with less thinking, once
    generateObject.mockReset();
    generateObject.mockRejectedValue(new Error('Gemini timed out after 45s'));
    const slow = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: '' },
    });
    expect(slow).toMatchObject({
      more: true,
      note: 'Gemini was slow. Trying again with less thinking.',
    });
    await expect(
      prepare({ config, state: slow.state, ctx, resume: true }),
    ).rejects.toThrow('Gemini timed out');
    generateObject.mockReset();
    llm({ heads: [BAND] });
    const retried = await prepare({
      config,
      state: slow.state,
      ctx,
      resume: true,
    });
    expect(retried.more).toBe(false);
    expect(calls('head')[0].thinking).toBe('low');
  });

  it('refuses a refinement that draws the same picture, and says how much of a real one changed', async () => {
    const state = await finished();
    // another program, the same dots: back to the designer once, with
    // the fault, and then given up. Nothing is added and nothing is shown
    const SAME = `${LINES} var unused = 1;`;
    llm({ revisions: [SAME, `${SAME} unused = 2;`] });
    const first = await prepare({
      config,
      state,
      ctx,
      request: { part: 'art', note: 'Bolder.' },
    });
    expect(first).toMatchObject({
      more: true,
      note: 'The artwork did not draw. Mending it.',
    });
    expect(first.data).toBeUndefined();
    await expect(
      prepare({ config, state: first.state, ctx, resume: true }),
    ).rejects.toThrow(
      'The artwork was not refined: It draws the same artwork as before, dot for dot.',
    );
    expect(calls('revise')[1].prompt).toContain(
      'it could not be used: It draws the same artwork as before, dot for dot. Make the change, and make it plain to see at the real size.',
    );
    expect(ids(first.state)).toEqual(ids(state));

    // a change that no one will see is the same picture too
    generateObject.mockReset();
    llm({ revisions: [`${LINES} dot(3, 3);`, MASS] });
    const faint = await prepare({
      config,
      state,
      ctx,
      request: { part: 'art', note: '' },
    });
    expect(faint.more).toBe(true);
    const mended = await prepare({
      config,
      state: faint.state,
      ctx,
      resume: true,
    });
    expect(calls('revise')[1].prompt).toMatch(
      /It draws almost the same artwork as before: 0\.\d% of the ink is in another place, which no one will see\./,
    );
    // the second answer is a real change: the page says how much moved
    expect(mended.note).toMatch(
      /^Refined the artwork: \d+% of it changed\. See the preview\.$/,
    );
    expect(Number(/(\d+)%/.exec(mended.note ?? '')?.[1])).toBeGreaterThan(50);

    // a head is held to the same rule
    generateObject.mockReset();
    llm({ heads: [`${STRIP} var unused = 1;`, BAND] });
    const head = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: '' },
    });
    expect(head.note).toBe('The head did not draw. Mending it.');
    expect(calls('head')[0].prompt).toContain(
      'The change itself must be plain to see at the real size.',
    );
    const headed = await prepare({
      config,
      state: head.state,
      ctx,
      resume: true,
    });
    expect(calls('head')[1].prompt).toContain(
      'It draws the same head as before, dot for dot.',
    );
    expect(headed.note).toMatch(/^Refined the head: \d+% of it changed\./);
  });

  it('has the art director review a refinement, and keeps the refinement when the review fails', async () => {
    const state = await finished();
    const answer = (review: unknown) =>
      generateObject.mockImplementation(async (req: Req) => {
        if ('review' in req.schema.shape) {
          if (review instanceof Error) throw review;
          return { review };
        }
        return kind(req) === 'head'
          ? { runs: false, program: BAND }
          : { program: DOTS };
      });

    // the artwork: the art director sees the piece as it was and the
    // refinement, with the word and the reader's request, and thinks least
    answer('  The dots are even, but better than the lines.  ');
    const art = await prepare({
      config,
      state,
      ctx,
      request: { part: 'art', note: 'Make it rain.' },
    });
    const review = calls().find((req) => 'review' in req.schema.shape) as Req;
    expect(review.prompt).toMatch(/^You are the art director/);
    expect(review.prompt).toContain(
      'Picture 1 is the piece as it was. Picture 2 is a refinement of it. It was made to answer this request of the reader: Make it rain. The word printed with both is MEMORY.',
    );
    expect(review.prompt).toContain(
      'Say what is weak in picture 2, and whether it is better than picture 1.',
    );
    expect(review.thinking).toBe('low');
    expect(review.images).toEqual(
      [await draw(LINES), await draw(DOTS)].map((dots) => ({
        mimeType: 'image/png',
        data: toPng(dots, 2).split(',')[1],
      })),
    );
    // its sentence is on the status line, with the refinement on the
    // plate, and in the state
    expect(art.note).toMatch(
      /^Refined the artwork: \d+% of it changed\. See the preview\. Art director: The dots are even, but better than the lines\.$/,
    );
    expect(
      choices({ state: art.state }).items.find((v) => v.id === '1.u1')?.remarks,
    ).toEqual(['Art director: The dots are even, but better than the lines.']);
    expect(art.state.current.pieces.at(-1)).toMatchObject({
      id: 'u1',
      review: 'The dots are even, but better than the lines.',
    });
    expect(art.state.current.job).toBeUndefined();

    // the next Refine of that version gets that sentence
    generateObject.mockClear();
    answer('Thin.');
    generateObject.mockImplementationOnce(async () => ({ program: MASS }));
    await prepare({
      config,
      state: art.state,
      ctx,
      request: { part: 'art', note: '' },
    });
    expect(calls('revise')[0].prompt).toContain(
      'said of it: The dots are even, but better than the lines.',
    );

    // a head: the art director sees the piece and the head, with the
    // head's own brief, and the head gets its sentence
    generateObject.mockClear();
    answer('It is a bar, not a picture.');
    const head = await prepare({
      config,
      state,
      ctx,
      request: { part: 'head', note: '' },
    });
    const headReview = calls().find(
      (req) => 'review' in req.schema.shape,
    ) as Req;
    expect(headReview.prompt).toContain('You\njudge the head of a bookmark');
    expect(headReview.prompt).toContain(
      'The second is the head, at four pixels to a dot. It is a refinement of the head that was there.',
    );
    expect(headReview.images).toEqual([
      {
        mimeType: 'image/png',
        data: toPng(await draw(LINES), 2).split(',')[1],
      },
      {
        mimeType: 'image/png',
        data: toPng(await draw(BAND, { h: HEAD_H }), 4).split(',')[1],
      },
    ]);
    expect(head.note).toMatch(/Art director: It is a bar, not a picture\.$/);
    expect(
      choices({ state: head.state }).items.find((v) => v.id === '1.h2')
        ?.remarks,
    ).toEqual(['Art director: It is a bar, not a picture.']);
    expect(head.state.current.heads.at(-1)).toMatchObject({
      id: 'h2',
      review: 'It is a bar, not a picture.',
    });

    // the review fails: the refinement stays on show and the page says
    // that no review came
    generateObject.mockClear();
    answer(new Error('Gemini 500: oops'));
    const lone = await prepare({
      config,
      state,
      ctx,
      request: { part: 'art', note: '' },
    });
    expect(lone).toMatchObject({ more: false });
    expect(lone.note).toMatch(
      /See the preview\. The art director did not answer: Gemini 500: oops$/,
    );
    expect(lone.state.current).toMatchObject({ shown: '1.u1' });
    expect(lone.data?.front_art).toBe(toPng(turned(await draw(DOTS))));
    expect(
      choices({ state: lone.state }).items.find((v) => v.id === '1.u1')
        ?.remarks,
    ).toBeUndefined();
  });

  it('shows a refinement at once and asks the art director in the next request, when the designer took its time', async () => {
    const state = await finished();
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // the designer's call takes twenty seconds: no time is left in this
      // request for another call
      generateObject.mockImplementation(async (req: Req) => {
        if ('review' in req.schema.shape) return { review: 'Still even.' };
        vi.setSystemTime(Date.now() + 20_000);
        return { program: DOTS };
      });
      const first = await prepare({
        config,
        state,
        ctx,
        request: { part: 'art', note: '' },
      });
      // the refinement is on show already, and the page calls again
      expect(first.more).toBe(true);
      expect(first.note).toMatch(
        /^Refined the artwork: \d+% of it changed\. See the preview\. Asking the art director\.$/,
      );
      expect(first.data?.front_art).toBe(toPng(turned(await draw(DOTS))));
      expect(first.state.current).toMatchObject({ shown: '1.u1' });
      expect(generateObject).toHaveBeenCalledTimes(1);

      // the next request is the art director's alone: nothing is drawn or
      // shown again
      const second = await prepare({
        config,
        state: first.state,
        ctx,
        resume: true,
      });
      expect(generateObject).toHaveBeenCalledTimes(2);
      expect(second.more).toBe(false);
      expect(second.data).toBeUndefined();
      expect(second.note).toMatch(/Art director: Still even\.$/);
      expect(second.state.current.pieces.at(-1)).toMatchObject({
        id: 'u1',
        review: 'Still even.',
      });
      expect(second.state.current.job).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('refines only after a Generate, keeps six refinements, and adds to the run of the version on show', async () => {
    await expect(
      prepare({ config, state: {}, ctx, request: { part: 'art', note: '' } }),
    ).rejects.toThrow('Generate a design first.');
    llm();
    const working = await prepare({ config, state: {}, ctx });
    await expect(
      prepare({
        config,
        state: working.state,
        ctx,
        request: { part: 'art', note: '' },
      }),
    ).rejects.toThrow('Generate a design first.');
    let state = await finished();
    await expect(
      prepare({ config, state, ctx, request: { part: 'tab', note: '' } }),
    ).rejects.toThrow('That cannot be refined.');
    expect(generateObject).not.toHaveBeenCalled();

    // seven refinements: the oldest goes
    for (let n = 1; n <= 7; n++) {
      generateObject.mockReset();
      llm({ revisions: [`${LINES} rect(0, ${n * 40}, 80, 30);`] });
      const out = await prepare({
        config,
        state,
        ctx,
        request: { part: 'art', note: '' },
      });
      state = out.state as typeof state;
    }
    expect(ids(state)).toEqual([
      '1.d1',
      '1.d2',
      '1.d3',
      '1.r1',
      '1.u2',
      '1.u3',
      '1.u4',
      '1.u5',
      '1.u6',
      '1.u7 shown',
      'h0',
      '1.h1 shown',
    ]);

    // a second Generate, then a version of the first goes on show and is
    // refined: the new version joins the first run, with the same title
    // even when the settings have moved on
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    const second = (await generate(state)).at(-1);
    const shown = await choose({ state: second?.state, ctx, choice: '1.d2' });
    generateObject.mockReset();
    llm({ revisions: [DOTS] });
    const out = await prepare({
      config: { ...config, title: 'Another Book' },
      state: shown.state,
      ctx,
      request: { part: 'art', note: '' },
    });
    expect(calls('revise')[0].prompt).toContain('The book: "Norwegian Wood"');
    expect(out.state.current).toMatchObject({ run: 2, shown: '1.u8' });
    expect(out.data).toMatchObject({
      title: 'Norwegian Wood',
      concept: 'LOSS',
    });
    const first = choices({ state: out.state }).items.filter(
      (v) => v.group === 'Generate 1',
    );
    expect(first.at(-1)).toMatchObject({ id: '1.u8', shown: true });
  });

  it('prepare fails without a title, before any LLM call', async () => {
    await expect(
      prepare({ config: { ...config, title: '  ' }, state: {}, ctx }),
    ).rejects.toThrow('Type a title');
    expect(generateObject).not.toHaveBeenCalled();
  });

  it('run prints the stored sample, with no LLM call', async () => {
    llm({ verdicts: [verdict(1, true), verdict(1, true)], revisions: [MASS] });
    const done = (await generate()).at(-1);
    generateObject.mockClear();

    // slips.prepare stored the data as the template's sample
    const { ctx, jobs } = fakeCtx({ ...reference, data: done?.data ?? {} });
    const { state } = await run({ config, state: done?.state, ctx });
    expect(generateObject).not.toHaveBeenCalled();
    expect(jobs).toEqual([
      {
        template: reference.template,
        data: done?.data,
        name: 'Bookmark: Norwegian Wood',
      },
    ]);
    expect(state).toEqual(done?.state);
  });

  it('run refuses before anything was generated', async () => {
    const { ctx, jobs } = fakeCtx();
    await expect(run({ config, state: {}, ctx })).rejects.toThrow(
      'Generate a design first.',
    );
    expect(jobs).toHaveLength(0);
  });
});

describe('the Bookmark template', () => {
  it('holds the sample the builder script writes', async () => {
    expect(reference.data).toEqual(await sampleData());
  });

  it('sets the title and the author on the front, and no count, series name, code or VERSO on a face', async () => {
    expect(reference.template).toContain('{{ author }}');
    expect(reference.template).not.toMatch(/FOLD|VERSO|\{\{ n \}\}/);
    // the code for the title is on the tab only
    expect(reference.template.match(/\{\{ short \}\}/g)).toHaveLength(1);
    // every line of small text is drawn twice, half a dot apart: plain, it
    // prints one dot thick and reads too light
    expect(
      reference.template.match(/text-shadow:0\.5px 0 0 #000/g),
    ).toHaveLength(3);
    expect(
      reference.template.match(/font-size:1[4-6]px(?![^"]*text-shadow)/g),
    ).toBeNull();
    // the text and the rules keep to the edges of the artwork's field
    expect(reference.template).not.toMatch(
      /left:0;top:\d+px;width:256px;height:2px/,
    );

    const dots = await draw(LINES);
    const face = { word: 'MEMORY', number: 3, front: dots, back: dots };
    // the author reaches the template escaped, and a long one is cut to
    // what two lines hold
    expect(
      bookmarkData({ ...face, title: 'Dune', author: ' A <b> & B ' }).author,
    ).toBe('A &lt;b&gt; &amp; B');
    const long = bookmarkData({
      ...face,
      title: 'Dune',
      author: 'x'.repeat(80),
    }).author;
    expect(long).toBe(`${'x'.repeat(55)}…`);
    expect(bookmarkData({ ...face, title: 'Dune' }).author).toBe('');
  });

  it('prints the head at the fold on both faces, and a rule where a piece has no head', async () => {
    const dots = await draw(LINES);
    const strip = await draw(STRIP, { h: HEAD_H });
    const face = {
      title: 'Dune',
      word: 'SAND',
      number: 3,
      front: dots,
      back: dots,
    };
    const headed = bookmarkData({ ...face, head: strip });
    const bare = bookmarkData(face);
    expect(bare.front_head).toBeUndefined();
    expect(bare.back_head).toBeUndefined();

    // rows of the print, read at the head's place on a face: the front's
    // head ends at the fold, upside down, and the back's starts there
    const rows = async (data: Record<string, unknown>) => {
      const out = await renderToEscpos(reference.template, data);
      expect(out.encoding.mode).toBe('raster');
      expect(out.height).toBeLessThanOrEqual(2400);
      const printed = PNG.sync.read(out.preview);
      return (top: number, y: number, x: number) =>
        printed.data[((top + y) * printed.width + 4 + x) * 4] === 0;
    };
    const differs = (
      ink: (top: number, y: number, x: number) => boolean,
      field: Uint8Array,
      top: number,
      from = 0,
    ) => {
      let n = 0;
      for (let y = from; y < HEAD_H - from; y++) {
        for (let x = 0; x < ART_W; x++) {
          if (ink(top, y, x) !== (field[y * ART_W + x] === 1)) n++;
        }
      }
      return n;
    };
    const withHead = await rows(headed);
    // (the two rows at the fold carry its dashes as well)
    expect(differs(withHead, turned(strip), 1120 - HEAD_H, 2)).toBe(0);
    expect(differs(withHead, mirrored(strip), 1120, 2)).toBe(0);

    // no head: the strip is bare but for the rule, on both faces
    const without = await rows(bare);
    const inked = (top: number) => {
      const lines = new Set<number>();
      for (let y = 2; y < HEAD_H - 2; y++) {
        for (let x = 0; x < ART_W; x++) if (without(top, y, x)) lines.add(y);
      }
      return [...lines];
    };
    expect(inked(1120)).toEqual([52, 53]);
    expect(inked(1120 - HEAD_H)).toEqual([2, 3]);
  }, 60_000);

  it('centres the artwork in the room between the text and the rule at the foot', async () => {
    const dots = await draw(LINES);
    const face = { word: 'MEMORY', number: 3, front: dots, back: dots };
    // a short title: the text ends at row 143 and the rule is at 961, so
    // the artwork's 640 rows start at 232, with 89 clear above and below.
    // On the strip the front is upside down: 1120 - (232 + 640).
    const short = bookmarkData({
      ...face,
      title: 'Dune',
      author: 'Frank Herbert',
    });
    expect([short.title_size, short.front_top, short.back_top]).toEqual([
      44, 248, 207,
    ]);
    // the longest text: the artwork keeps its least distance from it and
    // stays above the rule
    const tall = bookmarkData({
      ...face,
      title: 'One Hundred Years of Solitude and the Autumn of the Patriarch',
      author: 'Gabriel José de la Concordia García Márquez and others',
    });
    const top = 1120 - 640 - tall.front_top;
    expect(top).toBeGreaterThanOrEqual(64 + 22);
    expect(top + 640).toBeLessThanOrEqual(961 - 12);

    // through the renderer: the artwork is where the data places it, dot
    // for dot, so no text lies in its field. With the longest text, with a
    // title alone, and with data from before the artwork moved (which
    // prints it where it used to be).
    const { front_top: _f, back_top: _b, ...old } = short;
    const cases: [Record<string, unknown>, number, number][] = [
      [tall, tall.front_top, tall.back_top],
      [short, short.front_top, short.back_top],
      [old, 186, 294],
    ];
    const upside = turned(dots);
    for (const [data, frontTop, backTop] of cases) {
      const out = await renderToEscpos(reference.template, data);
      expect(out.encoding.mode).toBe('raster');
      const printed = PNG.sync.read(out.preview);
      const differs = (field: Uint8Array, at: number) => {
        let n = 0;
        for (let y = 0; y < ART_H; y++) {
          for (let x = 0; x < ART_W; x++) {
            const ink =
              printed.data[((at + y) * printed.width + 4 + x) * 4] === 0;
            if (ink !== (field[y * ART_W + x] === 1)) n++;
          }
        }
        return n;
      };
      expect(differs(upside, frontTop)).toBe(0);
      expect(differs(dots, 1120 + backTop)).toBe(0);
    }
  }, 60_000);
});

describe('slips.prepare and slips.run', () => {
  async function registered() {
    const id = `owner-${randomUUID()}`;
    const caller = userCaller({ userId: id, role: 'user' });
    await slipsRegister(caller);
    return { id, caller };
  }
  type Stored = { name: string; data: Record<string, unknown> };
  const stored = async (caller: ReturnType<typeof userCaller>) =>
    ((await templatesList(caller)) as Stored[]).find(
      (t) => t.name === reference.name,
    );

  it("prepare stores each stage's piece as the template's sample; run prints the last", async () => {
    const a = await registered();
    const { module } = await slipsGet(a.caller, { id: 'bookmark' });
    expect(module).toMatchObject({ onRequest: true, prepares: true });

    await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { title: 'Mere Christianity', author: 'C. S. Lewis' },
    });
    llm({ verdicts: [verdict(2, false), verdict(2, true)], revisions: [BOTH] });

    expect(await slipsPrepare(a.caller, { id: 'bookmark' })).toEqual({
      prepared: 'bookmark',
      more: true,
      note: 'Drew 3 directions. Choosing one.',
    });
    // nothing printed; the first direction is on show already
    expect(await jobsList(a.caller)).toHaveLength(0);
    expect((await stored(a.caller))?.data).toMatchObject({
      concept: 'MEMORY',
      short: 'MC',
      n: '01',
    });

    // the page calls again until the slip has no more to do
    const answers = [];
    for (let n = 0; n < 8 && (answers.at(-1)?.more ?? true); n++) {
      answers.push(
        await slipsPrepare(a.caller, { id: 'bookmark', resume: true }),
      );
    }
    expect(answers).toEqual([
      { prepared: 'bookmark', more: true, note: 'Chose LOSS. Revising it.' },
      {
        prepared: 'bookmark',
        more: true,
        note: 'Revised. Judging the revision.',
      },
      { prepared: 'bookmark', more: true, note: 'Making the head.' },
      { prepared: 'bookmark', more: false },
    ]);
    const both = await draw(BOTH);
    const strip = await draw(STRIP, { h: HEAD_H });
    expect((await stored(a.caller))?.data).toMatchObject({
      concept: 'LOSS',
      front_art: toPng(turned(both)),
      back_art: toPng(await draw(BOTH, { back: true })),
      front_head: toPng(turned(strip)),
      back_head: toPng(mirrored(strip)),
    });

    expect(await slipsRun(a.caller, { id: 'bookmark' })).toEqual({
      ran: 'bookmark',
    });
    expect(generateObject).toHaveBeenCalledTimes(5);
    expect(await jobsList(a.caller)).toMatchObject([
      {
        name: 'Bookmark: Mere Christianity',
        source: 'bookmark',
        status: 'queued',
      },
    ]);
    const record = await getPlugin(a.id, 'bookmark');
    expect(record.lastRunAt).toEqual(expect.any(String));
    expect(record.lastError).toBeNull();

    // the page gets every version, and the owner can put another on show
    const got = await slipsGet(a.caller, { id: 'bookmark' });
    expect(got.module).toMatchObject({ chooses: true });
    expect(
      got.choices.items.map(
        (v: { id: string; status: string; shown: boolean }) => [
          v.id,
          v.status,
          v.shown,
        ],
      ),
    ).toEqual([
      ['1.d1', '', false],
      ['1.d2', 'Chosen', false],
      ['1.d3', '', false],
      ['1.r1', 'Kept', true],
      ['h0', '', false],
      ['1.h1', '', true],
    ]);
    expect(got.choices.refine).toEqual([
      { id: 'art', label: 'Refine artwork' },
      { id: 'head', label: 'Refine head' },
    ]);
    expect(
      await slipsChoose(a.caller, { id: 'bookmark', choice: '1.d3' }),
    ).toEqual({ chosen: '1.d3' });
    const dots = await draw(DOTS);
    expect((await stored(a.caller))?.data).toMatchObject({
      concept: 'SNOW',
      front_art: toPng(turned(dots)),
    });
    const after = await slipsGet(a.caller, { id: 'bookmark' });
    expect(
      after.choices.items
        .filter((v: { shown: boolean }) => v.shown)
        .map((v: { id: string }) => v.id),
    ).toEqual(['1.d3', '1.h1']);
    await expect(
      slipsChoose(a.caller, { id: 'bookmark', choice: 'nope' }),
    ).rejects.toMatchObject({ code: 'invalid' });

    // Refine: the owner's request reaches the slip, the new version goes
    // on show and into the stored sample, and nothing prints
    generateObject.mockClear();
    llm({ revisions: [LINES], heads: [BAND] });
    expect(
      await slipsPrepare(a.caller, {
        id: 'bookmark',
        request: { part: 'art', note: '  Fewer dots.  ' },
      }),
    ).toEqual({
      prepared: 'bookmark',
      more: false,
      note: expect.stringMatching(
        /^Refined the artwork: \d+% of it changed\. See the preview\.$/,
      ),
    });
    expect(calls('revise')[0].prompt).toContain('asks:\nFewer dots.');
    expect(
      await slipsPrepare(a.caller, {
        id: 'bookmark',
        request: { part: 'head' },
      }),
    ).toMatchObject({
      more: false,
      // the head on show was made for another artwork: this one is new
      note: 'Made the head. See the preview.',
    });
    const band = await draw(BAND, { h: HEAD_H });
    expect((await stored(a.caller))?.data).toMatchObject({
      concept: 'SNOW',
      front_art: toPng(turned(await draw(LINES))),
      back_head: toPng(mirrored(band)),
    });
    const refined = await slipsGet(a.caller, { id: 'bookmark' });
    expect(
      refined.choices.items
        .filter((v: { shown: boolean }) => v.shown)
        .map((v: { id: string }) => v.id),
    ).toEqual(['1.u1', '1.h2']);
    expect(await jobsList(a.caller)).toHaveLength(1); // the one print above
    await expect(
      slipsPrepare(a.caller, { id: 'bookmark', request: { part: 'tab' } }),
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: 'That cannot be refined.',
    });
    // a slip with no versions has none to list or to choose
    expect((await slipsGet(a.caller, { id: 'morning-brief' })).choices).toEqual(
      { items: [] },
    );
    await expect(
      slipsChoose(a.caller, { id: 'morning-brief', choice: 'd1' }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('Print during Generate prints the piece on show and does not undo a step', async () => {
    const a = await registered();
    await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { title: 'Dune' },
    });
    // the art director answers only when the test lets it
    let answer = (_: object) => {};
    generateObject.mockImplementation(async (req: Req) => {
      if (kind(req) === 'write') return { directions: DIRECTIONS };
      return new Promise((resolve) => {
        answer = resolve;
      });
    });
    await slipsPrepare(a.caller, { id: 'bookmark' });

    // the pick is in flight when the owner prints: the first direction prints
    const pick = slipsPrepare(a.caller, { id: 'bookmark', resume: true });
    await vi.waitFor(() => expect(calls('verdict')).toHaveLength(1));
    await slipsRun(a.caller, { id: 'bookmark' });
    const lines = await draw(LINES);
    const [job] = (await jobsList(a.caller)) as { id: string }[];
    expect(job).toMatchObject({ name: 'Bookmark: Dune' });
    answer(verdict(2, true));
    expect(await pick).toEqual({
      prepared: 'bookmark',
      more: true,
      note: 'Chose LOSS. Revising it.',
    });

    // the step that finished after the print stands, and so does the print
    const record = await getPlugin(a.id, 'bookmark');
    expect(record.state.current).toMatchObject({ stage: 'revise', best: 'd2' });
    expect(record.lastRunAt).toEqual(expect.any(String));
    // the preview has moved on to the art director's pick
    expect((await stored(a.caller))?.data).toMatchObject({
      front_art: toPng(turned(await draw(MASS))),
    });
    expect(lines.length).toBe(ART_W * ART_H);
  });

  it('a step with nothing to show leaves the stored sample as it was', async () => {
    const a = await registered();
    await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { title: 'Dune' },
    });
    generateObject.mockRejectedValue(new Error('Gemini timed out after 45s'));
    expect(await slipsPrepare(a.caller, { id: 'bookmark' })).toEqual({
      prepared: 'bookmark',
      more: true,
      note: 'Gemini was slow. Trying again with less thinking.',
    });
    expect((await stored(a.caller))?.data).toEqual(reference.data);
  });

  it("answers with the slip's own failure and keeps it on the record", async () => {
    const a = await registered();
    await expect(slipsRun(a.caller, { id: 'bookmark' })).rejects.toMatchObject({
      code: 'unavailable',
      message: 'Generate a design first.',
    });
    await expect(
      slipsPrepare(a.caller, { id: 'bookmark' }),
    ).rejects.toMatchObject({
      code: 'unavailable',
      message: expect.stringContaining('Type a title'),
    });
    const record = await getPlugin(a.id, 'bookmark');
    expect(record.lastError).toContain('Type a title');
    expect(await jobsList(a.caller)).toHaveLength(0);
    // a failed prepare leaves the stored sample alone
    expect((await stored(a.caller))?.data).toEqual(reference.data);
  });

  it("offers the designer's thinking as a list of fixed values, and saves no other value", async () => {
    const a = await registered();
    const { module, record } = await slipsGet(a.caller, { id: 'bookmark' });
    expect(module.configOptions).toEqual({
      geminiModel: [
        'gemini-4-hydrogen',
        'gemini-3.8-flash',
        'gemini-3.6-flash',
        'gemini-3.1-flash-lite',
      ],
      thinking: ['low', 'medium', 'high', 'default'],
    });
    expect(record.config.thinking).toBe('medium');
    expect(record.config.geminiModel).toBe('gemini-4-hydrogen');
    expect(module.configLabels.geminiModel).toBe('gemini model');

    // the page builds a list for that key and a plain field for the others
    const fields = configFields(
      record.config,
      module.configLabels,
      module.configOptions,
    );
    expect(fields.find((f) => f.key === 'thinking')).toEqual({
      key: 'thinking',
      label: 'designer thinking',
      multiline: false,
      value: 'medium',
      options: ['low', 'medium', 'high', 'default'],
    });
    expect(fields.find((f) => f.key === 'title')?.options).toBeUndefined();

    const saved = await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { thinking: 'default' },
    });
    expect(saved.record.config.thinking).toBe('default');
    await expect(
      slipsSaveConfig(a.caller, {
        id: 'bookmark',
        config: { thinking: 'maximum' },
      }),
    ).rejects.toMatchObject({
      code: 'invalid',
      message:
        'thinking must be one of: low, medium, high, default (not saved)',
    });
    expect(
      (await slipsGet(a.caller, { id: 'bookmark' })).record.config.thinking,
    ).toBe('default');
    // the model is a list too
    expect(
      (
        await slipsSaveConfig(a.caller, {
          id: 'bookmark',
          config: { geminiModel: 'gemini-3.1-flash-lite' },
        })
      ).record.config.geminiModel,
    ).toBe('gemini-3.1-flash-lite');
    await expect(
      slipsSaveConfig(a.caller, {
        id: 'bookmark',
        config: { geminiModel: 'gemini-9-ultra' },
      }),
    ).rejects.toMatchObject({ code: 'invalid' });
    // a value from before the list (several models) stays when the owner
    // saves other settings, is offered on the page, and is still tried in
    // order; once another is picked it cannot be typed back
    const record2 = await getPlugin(a.id, 'bookmark');
    record2.config.geminiModel = 'gemini-strong, gemini-quick';
    const { upsertPlugin } = await import('@/lib/plugin-registry.js');
    await upsertPlugin(record2, { create: false });
    const kept = await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: {
        geminiModel: 'gemini-strong, gemini-quick',
        title: 'Dune',
      },
    });
    expect(kept.record.config).toMatchObject({
      geminiModel: 'gemini-strong, gemini-quick',
      title: 'Dune',
    });
    expect(
      configFields(
        kept.record.config,
        kept.module.configLabels,
        kept.module.configOptions,
      ).find((f) => f.key === 'geminiModel'),
    ).toMatchObject({
      value: 'gemini-strong, gemini-quick',
      options: expect.arrayContaining(['gemini-4-hydrogen']),
    });
    llm();
    await slipsPrepare(a.caller, { id: 'bookmark' });
    expect(calls('write')[0].model).toBe('gemini-strong');

    // a module with no fixed values offers none
    expect(
      (await slipsGet(a.caller, { id: 'morning-brief' })).module.configOptions,
    ).toEqual({});
  });

  it('refuses a slip that is off, a module without the step, and an unknown id', async () => {
    const a = await registered();
    await slipsSetEnabled(a.caller, { id: 'bookmark', enabled: false });
    for (const op of [slipsPrepare, slipsRun]) {
      await expect(op(a.caller, { id: 'bookmark' })).rejects.toMatchObject({
        code: 'invalid',
      });
      await expect(
        op(a.caller, { id: 'message-ingest' }),
      ).rejects.toMatchObject({
        code: 'not_found',
      });
      await expect(op(a.caller, { id: 'nope' })).rejects.toMatchObject({
        code: 'not_found',
      });
    }
    // a module with run but no prepare
    await expect(
      slipsPrepare(a.caller, { id: 'morning-brief' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(generateObject).not.toHaveBeenCalled();
  });
});
