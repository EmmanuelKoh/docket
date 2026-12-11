// tests/bookmark-slip.test.ts — the Bookmark slip (plugins/bookmark.js)
// and the operations that work it (slips.prepare, slips.run). Generate
// asks the LLM for a design and returns the drawn strip; whatever the
// model sends is made safe to draw; each drawing family rasterises to
// strict black and white that the renderer prints dot for dot, inside the
// height limit. slips.prepare stores what a module prepared as its
// template's sample, and slips.run prints it.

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
  bookmarkData,
  FAMILIES,
  prepare,
  run,
  sample,
} from '@/plugins/bookmark.js';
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

const design = (family: string) => ({
  concept: 'MEMORY',
  short: 'WOOD',
  family,
  count: 0.5,
  turn: 0.5,
  sway: 0.5,
  taper: 0.5,
  mark: 'cross',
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
  };

  it('works on request, in two steps: prepare, then run with no schedule', async () => {
    const module = await import('@/plugins/bookmark.js');
    expect(runsOnRequest(module)).toBe(true);
    expect(typeof module.prepare).toBe('function');
    expect(module.templates).toEqual([reference.name]);
  });

  it('prepare asks for a design each time and prints nothing', async () => {
    generateObject.mockResolvedValue(design('rings'));
    const { ctx, jobs } = fakeCtx();

    const first = await prepare({ config, state: {}, ctx });
    expect(generateObject).toHaveBeenCalledTimes(1);
    const prompt: string = generateObject.mock.calls[0][0].prompt;
    expect(prompt).toContain('"Norwegian Wood" by Haruki Murakami');
    // the prompt holds no worked example for any book, so no book can get
    // a ready-made answer back: the only title in it is the one asked for
    expect(prompt.split('Norwegian Wood')).toHaveLength(2);
    expect(prompt).not.toMatch(
      /Mere Christianity|Data-Intensive|Into the Quiet/,
    );
    expect(first.data).toMatchObject({
      n: '01',
      short: 'WOOD',
      concept: 'MEMORY',
    });
    expect(first.state.current).toMatchObject({
      title: 'Norwegian Wood',
      number: 1,
    });
    expect(jobs).toHaveLength(0);

    // again for the same book: a new call that asks for a different
    // design, under the same number
    generateObject.mockResolvedValue({
      ...design('horizons'),
      concept: 'LOSS',
    });
    const second = await prepare({ config, state: first.state, ctx });
    expect(generateObject).toHaveBeenCalledTimes(2);
    expect(generateObject.mock.calls[1][0].prompt).toContain(
      'Your last design for this book was MEMORY with the rings drawing',
    );
    expect(second.data).toMatchObject({ n: '01', concept: 'LOSS' });
    expect(second.data.front_art).not.toBe(first.data.front_art);

    // another book: the next number, and no mention of the last design
    const third = await prepare({
      config: { ...config, title: 'Dune' },
      state: second.state,
      ctx,
    });
    expect(third.data).toMatchObject({ n: '02' });
    expect(generateObject.mock.calls[2][0].prompt).not.toContain(
      'Your last design',
    );
  });

  it('run prints the stored sample, with no LLM call', async () => {
    generateObject.mockResolvedValue(design('rings'));
    const prepared = await prepare({ config, state: {}, ctx: fakeCtx().ctx });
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

  it('makes whatever the model sends safe to draw and to print', async () => {
    generateObject.mockResolvedValue({
      concept: 'inter <b>dependence</b>',
      short: 'dd-ia!extra',
      family: 'spirals',
      count: 40,
      turn: -3,
      sway: Number.NaN,
      taper: 0.25,
      mark: 'star',
    });
    const { ctx } = fakeCtx();
    const { state, data } = await prepare({
      config: { title: 'A <i>title</i> & more', author: '', direction: '' },
      state: {},
      ctx,
    });
    expect(state.current.design).toEqual({
      concept: 'INTERBDEPENDENCEB',
      short: 'DDIAE',
      family: 'strands',
      count: 1,
      turn: 0,
      sway: 0.5,
      taper: 0.25,
      mark: 'none',
    });
    // the title reaches the template escaped, so it prints as text
    expect(data.title).toBe('A &lt;i&gt;title&lt;/i&gt; &amp; more');
  });

  it('prepare fails without a title, before any LLM call', async () => {
    const { ctx } = fakeCtx();
    await expect(
      prepare({
        config: { title: '  ', author: '', direction: '' },
        state: {},
        ctx,
      }),
    ).rejects.toThrow('Type a title');
    expect(generateObject).not.toHaveBeenCalled();
  });
});

describe('the Bookmark template', () => {
  it('holds the sample the builder script writes', () => {
    expect(reference.data).toEqual(bookmarkData(sample));
  });

  it.each(
    FAMILIES,
  )('%s: strict black and white, printed dot for dot inside the height limit', {
    timeout: 60_000,
  }, async (family) => {
    const data = bookmarkData({
      title: 'Designing Data-Intensive Applications',
      number: 7,
      design: { ...design(family), concept: 'INTERDEPENDENCE' },
    });
    const front = inkOf(data.front_art);
    const back = inkOf(data.back_art);
    for (const art of [front, back]) {
      expect([art.width, art.height]).toEqual([248, 640]);
      expect(art.gray).toBe(0);
      expect(art.bits.reduce((n, b) => n + b, 0)).toBeGreaterThan(2000);
    }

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
  });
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

  it("prepare stores the design as the template's sample; run prints that sample", async () => {
    const a = await registered();
    const { module } = await slipsGet(a.caller, { id: 'bookmark' });
    expect(module).toMatchObject({ onRequest: true, prepares: true });

    await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { title: 'Mere Christianity', author: 'C. S. Lewis' },
    });
    generateObject.mockResolvedValue(design('converge'));

    expect(await slipsPrepare(a.caller, { id: 'bookmark' })).toEqual({
      prepared: 'bookmark',
    });
    // nothing printed; the slip's preview now shows the design
    expect(await jobsList(a.caller)).toHaveLength(0);
    const sampleNow = (await stored(a.caller))?.data;
    expect(sampleNow).toMatchObject({
      concept: 'MEMORY',
      short: 'WOOD',
      n: '01',
    });
    expect(sampleNow).not.toEqual(reference.data);

    expect(await slipsRun(a.caller, { id: 'bookmark' })).toEqual({
      ran: 'bookmark',
    });
    expect(generateObject).toHaveBeenCalledTimes(1);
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
