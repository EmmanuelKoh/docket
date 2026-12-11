// tests/bookmark-slip.test.ts — the Bookmark slip (plugins/bookmark.js),
// its drawing language (plugins/bookmark-draw.js) and the operations that
// work it (slips.prepare, slips.run). A formula is arithmetic and nothing
// else. A drawing is measured, and what is wrong with it is said in words.
// Generate has the LLM draft a design, then look at it drawn and revise
// it, one call a request. Whatever the model sends is made safe to draw.
// A drawing is strict black and white that the renderer prints dot for
// dot, inside the height limit. slips.prepare stores what a module
// prepared as its template's sample, and slips.run prints it.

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
import { toGeminiSchema } from '@/lib/llm/gemini.js';
import { userCaller } from '@/lib/ops/caller.js';
import { jobsList } from '@/lib/ops/jobs.js';
import {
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
  prepare,
  run,
  sample,
} from '@/plugins/bookmark.js';
import {
  compile,
  EXAMPLES,
  FUNCTION_NAMES,
  render,
  VARIABLES,
} from '@/plugins/bookmark-draw.js';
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

// Drawings that are fit to print, and ones that are not.
const FAN = { lines: 18, x: 'c*0.9*(0.3 + 0.7*t)', y: 't' };
const WAVES = {
  lines: 20,
  x: '2*t - 1',
  y: '0.05 + 0.9*u + 0.012*sin(7*t + 6*u)',
};
const BAR = { lines: 60, x: 'c*0.3', y: 't', heavy: '1' };
const SMALL = { lines: 20, x: 'c*0.2', y: '0.4 + 0.2*t' };

const design = (over: Record<string, unknown> = {}) => ({
  idea: 'What is remembered spreads from one point.',
  concept: 'MEMORY',
  short: 'WOOD',
  families: [FAN],
  marks: [],
  ...over,
});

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

describe('a formula', () => {
  const env = { i: 2, n: 5, u: 0.5, c: 0, t: 0.25, v: 1, pi: Math.PI };
  const value = (source: string) => compile(source)(env);

  it('is arithmetic in the listed names', () => {
    expect(value('2 + 3*4')).toBe(14);
    expect(value('(2 + 3)*4')).toBe(20);
    expect(value('-2^2')).toBe(-4);
    expect(value('2^3^2')).toBe(512);
    expect(value('2^-1')).toBe(0.5);
    expect(value('10 - 4 - 3')).toBe(3);
    expect(value('1.5e1 + .5')).toBe(15.5);
    expect(value('i + n + u + c + t + v')).toBe(8.75);
    expect(value('SIN(PI/2)')).toBe(1);
    expect(value('mod(-1, 3)')).toBe(2);
    expect(value('mix(0, 10, t)')).toBe(2.5);
    expect(value('clamp(7, 0, 1) + step(0.5, t)')).toBe(1);
    expect(value('noise(3.7)')).toBe(value('noise(3.7)'));
    expect(Math.abs(value('noise(i*0.37 + t)'))).toBeLessThanOrEqual(1);
    expect([...compile('c*sin(t) + v').uses].sort()).toEqual(['c', 't', 'v']);
  });

  it.each([
    'constructor',
    'constructor(1)',
    'toString()',
    '__proto__',
    'process.exit(1)',
    't.constructor',
    'globalThis',
    'x => x',
    't; t',
    't = 1',
    '"t"',
    't[0]',
    '`t`',
    'sin',
    'sin(1, 2)',
    'pow(2)',
    'foo(1)',
    '(t',
    't)',
    '1 +',
    '2 3',
    '',
    `${'t+'.repeat(200)}t`,
  ])('refuses %j', (source) => {
    expect(() => compile(source)).toThrow();
  });

  it('the brief names every variable and function, and no book', () => {
    for (const name of [...VARIABLES, ...FUNCTION_NAMES]) {
      expect(BRIEF).toMatch(new RegExp(`\\b${name}\\b`));
    }
    expect(BRIEF).not.toMatch(
      /Mere Christianity|Data-Intensive|Norwegian|Into the Quiet/,
    );
    // every formula it shows is one the parser reads
    for (const { families } of EXAMPLES) {
      for (const f of families) {
        for (const source of [f.x, f.y, f.heavy, f.show]) {
          if (source) expect(BRIEF).toContain(source);
        }
      }
    }
  });
});

describe('a drawing', () => {
  const drawn = (...families: object[]) => render({ families, marks: [] });

  it('each example is fit to print, in strict black and white, and its two faces differ', () => {
    for (const example of EXAMPLES) {
      const art = render(example);
      expect(art.problems, example.about).toEqual([]);
      const front = inkOf(art.look);
      const back = inkOf(art.back_art);
      for (const face of [front, back]) {
        expect([face.width, face.height]).toEqual([248, 640]);
        expect(face.gray).toBe(0);
        expect(face.bits.reduce((n, b) => n + b, 0)).toBeGreaterThan(2000);
      }
      expect(Buffer.compare(front.bits, back.bits)).not.toBe(0);
      // the printed front is the looked-at front turned upside down
      const printed = inkOf(art.front_art);
      expect(Buffer.compare(printed.bits, front.bits.slice().reverse())).toBe(
        0,
      );
    }
  });

  it('designs a model wrote from the brief all draw, and the ones it kept are fit to print', () => {
    type Trial = { title: string; kept: number; versions: object[] };
    const trials: Trial[] = JSON.parse(
      fs.readFileSync(
        path.join(ROOT, 'scripts', 'bookmark-examples.json'),
        'utf8',
      ),
    );
    expect(trials.length).toBeGreaterThanOrEqual(12);
    for (const trial of trials) {
      trial.versions.forEach((version, n) => {
        const art = render(version);
        const name = `${trial.title}, version ${n + 1}`;
        expect(art.facts.ink, name).toBeGreaterThan(0);
        expect(art.problems.join(' '), name).not.toContain('cannot be read');
      });
      expect(
        render(trial.versions[trial.kept - 1]).problems,
        trial.title,
      ).toEqual([]);
    }
  });

  it('says what is wrong with a drawing that cannot print', () => {
    expect(drawn(FAN).problems).toEqual([]);
    expect(drawn(BAR).problems.join(' ')).toMatch(
      /too black.*solid black.*on top of each other/,
    );
    expect(drawn(SMALL).problems.join(' ')).toMatch(
      /too faint.*20% of the face's width.*20% of the face's height/,
    );
    expect(
      drawn({
        lines: 30,
        x: '0.5*cos(2*pi*t)',
        y: '0.5 + 0.3*sin(2*pi*t)',
      }).problems.join(' '),
    ).toMatch(/on top of each other/);
    expect(
      drawn({ lines: 12, x: 'c/t', y: 'log(t - 0.5)' }).problems.join(' '),
    ).toMatch(/50% of the points have no number/);
    expect(
      drawn({
        lines: 18,
        x: 'c*0.95*pow(t, 1.6)',
        y: 't',
        heavy: '1',
      }).problems.join(' '),
    ).toMatch(/solid black/);
  });

  it('draws what it can read and names the formula it cannot', () => {
    const partly = drawn(FAN, { lines: 5, x: 'window.alert(1)', y: 't' });
    expect(partly.facts.lines).toBe(18);
    expect(partly.problems).toEqual([expect.stringContaining('x of family 2')]);

    const none = drawn({ lines: 5, x: 'fetch(1)', y: '' });
    expect(none.facts.ink).toBe(0);
    expect(none.problems).toEqual([
      expect.stringContaining('"fetch" is not a function'),
      expect.stringContaining('y of family 1: the formula is empty'),
      'Nothing is drawn.',
    ]);
    expect(render({}).problems).toEqual(['Nothing is drawn.']);
  });

  it('shrinks a drawing that runs past the face to fit it', () => {
    const art = drawn({ lines: 12, x: 'c*5', y: 't*3 - 1' });
    expect(art.problems).toEqual([]);
    expect(art.facts.width).toBeGreaterThan(0.9);
    expect(art.facts.height).toBeGreaterThan(0.9);
  });

  it('keeps to its limits: three families, sixty lines each', () => {
    const many = { lines: 500, x: 'c', y: 't' };
    const art = render({
      families: [many, WAVES, FAN, { lines: 9, x: 'c*0.5', y: '0.5' }],
      marks: [],
    });
    expect(art.facts.lines).toBe(60 + 20 + 18);
  });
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
    geminiModel: 'gemini-strong',
  };
  const { ctx } = fakeCtx();
  // The first request of a Generate, answered with `reply`.
  async function drafted(reply: object = design(), state = {}) {
    generateObject.mockResolvedValueOnce(reply);
    return prepare({ config, state, ctx });
  }
  const call = (n: number) => generateObject.mock.calls[n][0];

  it('works on request, in two steps: prepare, then run with no schedule', async () => {
    const module = await import('@/plugins/bookmark.js');
    expect(runsOnRequest(module)).toBe(true);
    expect(typeof module.prepare).toBe('function');
    expect(module.templates).toEqual([reference.name]);
  });

  it('the first request drafts a design with the slip own model and prints nothing', async () => {
    const { ctx, jobs } = fakeCtx();
    generateObject.mockResolvedValueOnce(design());
    const first = await prepare({ config, state: {}, ctx });

    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(call(0)).toMatchObject({ model: 'gemini-strong', temperature: 1 });
    expect(call(0).images).toBeUndefined();
    expect(call(0).prompt).toContain(BRIEF);
    expect(call(0).prompt).toContain('"Norwegian Wood" by Haruki Murakami');
    // the only book the prompt names is the one asked for
    expect(call(0).prompt.split('Norwegian Wood')).toHaveLength(2);

    expect(first.more).toBe(true);
    expect(first.note).toBeUndefined();
    expect(first.data).toMatchObject({
      n: '01',
      short: 'WOOD',
      concept: 'MEMORY',
    });
    expect(first.data.front_art).toBe(render(design()).front_art);
    expect(first.state.current).toMatchObject({
      title: 'Norwegian Wood',
      number: 1,
      design: design(),
      looks: 0,
      settled: false,
    });
    expect(jobs).toHaveLength(0);
  });

  it('the schemas it asks with are ones the provider takes', async () => {
    const first = await drafted();
    generateObject.mockResolvedValueOnce({
      good: true,
      why: 'It parts.',
      design: design(),
    });
    await prepare({ config, state: first.state, ctx, resume: true });
    for (const n of [0, 1]) {
      const schema = toGeminiSchema(
        z.toJSONSchema(call(n).schema, { io: 'input' }),
      );
      expect(schema.type).toBe('OBJECT');
    }
    expect(
      call(1).schema.safeParse({ good: true, why: '', design: design() }),
    ).toMatchObject({ success: true });
  });

  it('a later request shows the model its drawing, measured; good settles it', async () => {
    const first = await drafted();
    generateObject.mockResolvedValueOnce({
      good: true,
      why: 'The lines part as the idea says.',
      design: design(),
    });
    const second = await prepare({
      config,
      state: first.state,
      ctx,
      resume: true,
    });

    const look = call(1);
    expect(look).toMatchObject({ model: 'gemini-strong', temperature: 1 });
    // the picture is the front face, upright, as a PNG
    expect(look.images).toEqual([
      { mimeType: 'image/png', data: render(design()).look.split(',')[1] },
    ]);
    expect(look.prompt).toContain(BRIEF);
    expect(look.prompt).toContain(JSON.stringify(design()));
    expect(look.prompt).toContain(
      'Measured: 18 strokes drawn (a line that show breaks counts once for each piece), ink on 15% of the face',
    );
    expect(look.prompt).toContain('It is fit to print.');

    expect(second.more).toBe(false);
    expect(second.data).toEqual(first.data);
    expect(second.state.current).toMatchObject({ looks: 1, settled: true });

    // settled: a further resume is a new Generate, not another look
    generateObject.mockResolvedValueOnce(design({ concept: 'LOSS' }));
    const third = await prepare({
      config,
      state: second.state,
      ctx,
      resume: true,
    });
    expect(call(2).images).toBeUndefined();
    expect(third.data).toMatchObject({ n: '01', concept: 'LOSS' });
  });

  it('takes a revision that is no worse, twice at most, then has the model choose between the last two', async () => {
    const first = await drafted(design({ families: [SMALL] }));
    generateObject.mockResolvedValueOnce({
      good: false,
      why: 'It sat small in the middle. The lines now run the whole face.',
      design: design({ families: [FAN] }),
    });
    const second = await prepare({
      config,
      state: first.state,
      ctx,
      resume: true,
    });
    // the model was told what the measurements found
    expect(call(1).prompt).toContain('It cannot print like this:');
    expect(call(1).prompt).toContain("only 20% of the face's width");
    expect(second.more).toBe(true);
    expect(second.state.current.design.families).toEqual([FAN]);
    expect(second.data.front_art).toBe(render(design()).front_art);

    generateObject.mockResolvedValueOnce({
      good: false,
      why: 'Waves say it better.',
      design: design({ families: [WAVES] }),
    });
    const third = await prepare({
      config,
      state: second.state,
      ctx,
      resume: true,
    });
    // the second look revised: that revision is on show but has not been
    // seen, so the model chooses between it and the design it replaced
    expect(third.state.current).toMatchObject({
      looks: 2,
      settled: false,
      design: design({ families: [WAVES] }),
      before: design({ families: [FAN] }),
    });
    expect(third.more).toBe(true);

    generateObject.mockResolvedValueOnce({
      keep: 'first',
      why: 'The fan says it more plainly.',
    });
    const fourth = await prepare({
      config,
      state: third.state,
      ctx,
      resume: true,
    });
    expect(call(3).images).toEqual([
      { mimeType: 'image/png', data: render(design()).look.split(',')[1] },
      {
        mimeType: 'image/png',
        data: render(design({ families: [WAVES] })).look.split(',')[1],
      },
    ]);
    expect(call(3).prompt).toContain('Picture 1 is the design you had');
    expect(
      toGeminiSchema(z.toJSONSchema(call(3).schema, { io: 'input' })).type,
    ).toBe('OBJECT');
    expect(fourth.more).toBe(false);
    expect(fourth.state.current).toEqual({
      ...second.state.current,
      looks: 2,
      settled: true,
    });
    expect(fourth.data).toEqual(second.data);
  });

  it('the choice can keep the revision, and a choice that fails keeps it too', async () => {
    const waves = design({ families: [WAVES] });
    const unseen = {
      count: 1,
      current: {
        key: 'norwegian wood|haruki murakami|',
        title: 'Norwegian Wood',
        number: 1,
        design: waves,
        looks: 2,
        settled: false,
        before: design(),
      },
    };
    generateObject.mockResolvedValueOnce({ keep: 'second', why: 'Calmer.' });
    const chosen = await prepare({ config, state: unseen, ctx, resume: true });
    expect(chosen.more).toBe(false);
    expect(chosen.state.current.design).toEqual(waves);
    expect(chosen.state.current.before).toBeUndefined();
    expect(chosen.data.front_art).toBe(render(waves).front_art);

    generateObject.mockRejectedValueOnce(
      new Error('Gemini timed out after 45s'),
    );
    const kept = await prepare({ config, state: unseen, ctx, resume: true });
    expect(kept.more).toBe(false);
    expect(kept.state.current).toMatchObject({ design: waves, settled: true });
    expect(kept.data).toEqual(chosen.data);
  });

  it('keeps the design on show when the revision is worse or the look fails', async () => {
    const first = await drafted();
    generateObject.mockResolvedValueOnce({
      good: false,
      why: 'Bolder.',
      design: design({ families: [BAR] }),
    });
    const second = await prepare({
      config,
      state: first.state,
      ctx,
      resume: true,
    });
    expect(second.state.current.design.families).toEqual([FAN]);
    expect(second.data).toEqual(first.data);
    expect(second.more).toBe(true);

    generateObject.mockRejectedValueOnce(
      new Error('Gemini timed out after 45s'),
    );
    const third = await prepare({
      config,
      state: second.state,
      ctx,
      resume: true,
    });
    expect(third.more).toBe(false);
    expect(third.data).toEqual(first.data);
    expect(third.state.current.design.families).toEqual([FAN]);
  });

  it('a revision that changes no line is not a revision', async () => {
    const first = await drafted();
    const same = {
      good: false,
      why: 'Reworded.',
      design: design({ idea: 'Said another way.' }),
    };
    generateObject.mockResolvedValueOnce(same).mockResolvedValueOnce(same);
    const second = await prepare({
      config,
      state: first.state,
      ctx,
      resume: true,
    });
    const third = await prepare({
      config,
      state: second.state,
      ctx,
      resume: true,
    });
    expect(third.more).toBe(false);
    expect(third.state.current).toMatchObject({ looks: 2, settled: true });
    expect(third.state.current.before).toBeUndefined();
    expect(third.data).toEqual(first.data);
  });

  it('tells the model when it sent back an example', async () => {
    const first = await drafted(design({ families: EXAMPLES[1].families }));
    generateObject.mockResolvedValueOnce({
      good: true,
      why: '',
      design: design({ families: EXAMPLES[1].families }),
    });
    await prepare({ config, state: first.state, ctx, resume: true });
    expect(call(1).prompt).toContain('This is one of the examples');
  });

  it('a new Generate for the same book asks for a different design, under the same number', async () => {
    const first = await drafted();
    const again = await drafted(
      design({ concept: 'LOSS', families: [WAVES] }),
      first.state,
    );
    expect(call(1).prompt).toContain(
      'Your last design for this book was MEMORY: What is remembered spreads from one point. Make a different one',
    );
    expect(again.data).toMatchObject({ n: '01', concept: 'LOSS' });
    expect(again.data.front_art).not.toBe(first.data.front_art);
    expect(again.state.current).toMatchObject({ looks: 0, settled: false });

    // another book: the next number, no mention of the last design, and a
    // resume left over from the first book starts over
    generateObject.mockResolvedValueOnce(design());
    const other = await prepare({
      config: { ...config, title: 'Dune' },
      state: again.state,
      ctx,
      resume: true,
    });
    expect(other.data).toMatchObject({ n: '02' });
    expect(call(2).prompt).not.toContain('Your last design');
    expect(call(2).images).toBeUndefined();
  });

  it('falls back to the default model when the provider refuses the slip model, and says so', async () => {
    generateObject
      .mockRejectedValueOnce(new Error('Gemini 404: model not found'))
      .mockResolvedValueOnce(design());
    const first = await prepare({ config, state: {}, ctx });
    expect(call(0).model).toBe('gemini-strong');
    expect(call(1).model).toBeUndefined();
    expect(call(1).prompt).toBe(call(0).prompt);
    expect(first.note).toBe(
      'The model gemini-strong did not answer. The default model made this design.',
    );

    // any other failure is the caller's to see
    generateObject.mockRejectedValueOnce(new Error('Gemini 500: oops'));
    await expect(prepare({ config, state: {}, ctx })).rejects.toThrow(
      'Gemini 500',
    );
    // and with no model of its own there is nothing to fall back to
    generateObject.mockRejectedValueOnce(new Error('Gemini 404: gone'));
    await expect(
      prepare({ config: { ...config, geminiModel: '' }, state: {}, ctx }),
    ).rejects.toThrow('Gemini 404');
  });

  it('refuses a draft that draws nothing', async () => {
    await expect(
      drafted(design({ families: [{ lines: 9, x: 'draw()', y: 't' }] })),
    ).rejects.toThrow('The design did not draw. Generate again.');
  });

  it('makes whatever the model sends safe to draw and to print', async () => {
    generateObject.mockResolvedValueOnce({
      idea: 7,
      concept: 'inter <b>dependence</b>',
      short: 'dd-ia!extra',
      families: [
        { ...FAN, lines: 4000, heavy: '', show: 9 },
        { lines: Number.NaN, x: 'require("fs")', y: 't' },
        WAVES,
        FAN,
      ],
      marks: [
        { shape: 'star', x: 0, y: 0.5 },
        { shape: 'ring', x: -7, y: 3 },
        { shape: 'dot', x: 'left', y: 0 },
      ],
    });
    const { state, data } = await prepare({
      config: { ...config, title: 'A <i>title</i> & more', author: '' },
      state: {},
      ctx,
    });
    expect(state.current.design).toEqual({
      idea: '',
      concept: 'INTERBDEPENDENCEB',
      short: 'DDIAE',
      families: [
        { ...FAN, lines: 60 },
        { lines: 1, x: 'require("fs")', y: 't' },
        WAVES,
      ],
      marks: [{ shape: 'ring', x: -1, y: 1 }],
    });
    // the title reaches the template escaped, so it prints as text
    expect(data.title).toBe('A &lt;i&gt;title&lt;/i&gt; &amp; more');
  });

  it('prepare fails without a title, before any LLM call', async () => {
    await expect(
      prepare({ config: { ...config, title: '  ' }, state: {}, ctx }),
    ).rejects.toThrow('Type a title');
    expect(generateObject).not.toHaveBeenCalled();
  });

  it('run prints the stored sample, with no LLM call', async () => {
    const prepared = await drafted();
    generateObject.mockClear();

    // slips.prepare stored the data as the template's sample
    const { ctx, jobs } = fakeCtx({ ...reference, data: prepared.data });
    const { state } = await run({ config, state: prepared.state, ctx });
    expect(generateObject).not.toHaveBeenCalled();
    expect(jobs).toEqual([
      {
        template: reference.template,
        data: prepared.data,
        name: 'Bookmark: Norwegian Wood',
      },
    ]);
    expect(state).toEqual(prepared.state);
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
  it('holds the sample the builder script writes', () => {
    expect(reference.data).toEqual(bookmarkData(sample));
  });

  it.each(EXAMPLES.map((e, n) => [n + 1, e] as const))(
    'example %i: printed dot for dot inside the height limit',
    {
      timeout: 60_000,
    },
    async (_n, example) => {
      const data = bookmarkData({
        title: 'Designing Data-Intensive Applications',
        number: 7,
        design: design({ ...example, concept: 'INTERDEPENDENCE' }),
      });
      const front = inkOf(data.front_art);
      const back = inkOf(data.back_art);

      const out = await renderToEscpos(reference.template, data);
      expect(out.encoding.mode).toBe('raster');
      expect(out.height).toBeLessThanOrEqual(2400);
      expect(out.height).toBeGreaterThan(2368); // the tab's foot is on the print

      // each drawing where the template places it: the front at the head of
      // the strip, the back 294 rows into the second face
      const printed = PNG.sync.read(out.preview);
      const differs = (art: typeof front, left: number, top: number) => {
        let n = 0;
        for (let y = 0; y < art.height; y++) {
          for (let x = 0; x < art.width; x++) {
            const ink =
              printed.data[((top + y) * printed.width + left + x) * 4] === 0;
            if (ink !== (art.bits[y * art.width + x] === 1)) n++;
          }
        }
        return n;
      };
      expect(differs(front, 4, 186)).toBe(0);
      expect(differs(back, 4, 1120 + 294)).toBe(0);
    },
  );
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

  it("prepare stores the design as the template's sample, step by step; run prints that sample", async () => {
    const a = await registered();
    const { module } = await slipsGet(a.caller, { id: 'bookmark' });
    expect(module).toMatchObject({ onRequest: true, prepares: true });

    await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { title: 'Mere Christianity', author: 'C. S. Lewis' },
    });
    generateObject.mockResolvedValueOnce(design({ families: [SMALL] }));
    expect(await slipsPrepare(a.caller, { id: 'bookmark' })).toEqual({
      prepared: 'bookmark',
      more: true,
    });
    // nothing printed; the slip's preview now shows the draft
    expect(await jobsList(a.caller)).toHaveLength(0);
    const draft = (await stored(a.caller))?.data;
    expect(draft).toMatchObject({ concept: 'MEMORY', short: 'WOOD', n: '01' });
    expect(draft).not.toEqual(reference.data);

    // the page calls again: the model looks, revises, then calls it good
    generateObject.mockResolvedValueOnce({
      good: false,
      why: 'It sat small.',
      design: design(),
    });
    expect(
      await slipsPrepare(a.caller, { id: 'bookmark', resume: true }),
    ).toEqual({ prepared: 'bookmark', more: true });
    const revised = (await stored(a.caller))?.data;
    expect(revised?.front_art).toBe(render(design()).front_art);
    expect(revised?.front_art).not.toBe(draft?.front_art);

    generateObject.mockResolvedValueOnce({
      good: true,
      why: 'It parts.',
      design: design(),
    });
    expect(
      await slipsPrepare(a.caller, { id: 'bookmark', resume: true }),
    ).toEqual({ prepared: 'bookmark', more: false });
    expect((await stored(a.caller))?.data).toEqual(revised);

    expect(await slipsRun(a.caller, { id: 'bookmark' })).toEqual({
      ran: 'bookmark',
    });
    expect(generateObject).toHaveBeenCalledTimes(3);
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
  });

  it("passes on the slip's note about a step", async () => {
    const a = await registered();
    await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { title: 'Dune', geminiModel: 'gemini-gone' },
    });
    generateObject
      .mockRejectedValueOnce(new Error('Gemini 404: no such model'))
      .mockResolvedValueOnce(design());
    expect(await slipsPrepare(a.caller, { id: 'bookmark' })).toEqual({
      prepared: 'bookmark',
      more: true,
      note: 'The model gemini-gone did not answer. The default model made this design.',
    });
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
