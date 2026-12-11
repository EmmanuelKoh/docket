// tests/bookmark-slip.test.ts — the Bookmark slip (plugins/bookmark.js)
// and the operation that runs it (slips.run). The module asks the LLM for
// a design once per book and keeps it; whatever the model sends is made
// safe to draw; each drawing family rasterises to strict black and white
// that the renderer prints dot for dot, inside the height limit. slips.run
// runs any module's run() on request and records the run on its record.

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
  slipsRegister,
  slipsRun,
  slipsSaveConfig,
  slipsSetEnabled,
} from '@/lib/ops/slips.js';
import { getPlugin } from '@/lib/plugin-registry.js';
import { bookmarkData, FAMILIES, run, sample } from '@/plugins/bookmark.js';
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
  function fakeCtx() {
    const jobs: {
      template: string;
      data: Record<string, unknown>;
      name: string;
    }[] = [];
    const ctx = {
      createJob: vi.fn(async (job) => {
        jobs.push(job);
        return { id: `job-${jobs.length}` };
      }),
      getTemplate: vi.fn(async () => reference),
      llm: { generateObject },
      log: () => {},
    };
    return { ctx, jobs };
  }

  it('prints on request: run with no schedule', async () => {
    const module = await import('@/plugins/bookmark.js');
    expect(runsOnRequest(module)).toBe(true);
    expect(module.templates).toEqual([reference.name]);
  });

  it('asks for a design once per book, keeps it, and prints one strip each run', async () => {
    generateObject.mockResolvedValue(design('rings'));
    const { ctx, jobs } = fakeCtx();
    const config = {
      title: 'Norwegian Wood',
      author: 'Haruki Murakami',
      direction: '',
    };

    const first = await run({ config, state: {}, ctx });
    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(generateObject.mock.calls[0][0].prompt).toContain(
      '"Norwegian Wood" by Haruki Murakami',
    );
    expect(jobs).toHaveLength(1);
    expect(jobs[0].name).toBe('Bookmark: Norwegian Wood');
    expect(jobs[0].data).toMatchObject({
      n: '01',
      short: 'WOOD',
      concept: 'MEMORY',
    });

    // the same book again: no LLM call, the same drawing
    const second = await run({ config, state: first.state, ctx });
    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(jobs[1].data).toEqual(jobs[0].data);
    expect(second.state).toEqual(first.state);

    // another book: a new design with the next number
    generateObject.mockResolvedValue(design('strands'));
    await run({
      config: { ...config, title: 'Dune' },
      state: second.state,
      ctx,
    });
    expect(generateObject).toHaveBeenCalledTimes(2);
    expect(jobs[2].data).toMatchObject({ n: '02' });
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
    const { ctx, jobs } = fakeCtx();
    const { state } = await run({
      config: { title: 'A <i>title</i> & more', author: '', direction: '' },
      state: {},
      ctx,
    });
    expect((state.designs as { design: unknown }[])[0].design).toEqual({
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
    expect(jobs[0].data.title).toBe('A &lt;i&gt;title&lt;/i&gt; &amp; more');
  });

  it('fails without a title, before any LLM call', async () => {
    const { ctx, jobs } = fakeCtx();
    await expect(
      run({
        config: { title: '  ', author: '', direction: '' },
        state: {},
        ctx,
      }),
    ).rejects.toThrow('Type a title');
    expect(generateObject).not.toHaveBeenCalled();
    expect(jobs).toHaveLength(0);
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

describe('slips.run', () => {
  async function registered() {
    const id = `owner-${randomUUID()}`;
    const caller = userCaller({ userId: id, role: 'user' });
    await slipsRegister(caller);
    return { id, caller };
  }

  it('runs a slip that prints on request with its saved settings, and records the run', async () => {
    const a = await registered();
    const { module } = await slipsGet(a.caller, { id: 'bookmark' });
    expect(module.onRequest).toBe(true);

    await slipsSaveConfig(a.caller, {
      id: 'bookmark',
      config: { title: 'Mere Christianity', author: 'C. S. Lewis' },
    });
    generateObject.mockResolvedValue(design('converge'));

    expect(await slipsRun(a.caller, { id: 'bookmark' })).toEqual({
      ran: 'bookmark',
    });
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
    expect(record.state.designs).toHaveLength(1);

    // a reprint: the kept design, no second LLM call
    await slipsRun(a.caller, { id: 'bookmark' });
    expect(generateObject).toHaveBeenCalledTimes(1);
    expect(await jobsList(a.caller)).toHaveLength(2);
  });

  it("answers with the slip's own failure and keeps it on the record", async () => {
    const a = await registered();
    await expect(slipsRun(a.caller, { id: 'bookmark' })).rejects.toMatchObject({
      code: 'unavailable',
      message: expect.stringContaining('Type a title'),
    });
    const record = await getPlugin(a.id, 'bookmark');
    expect(record.lastError).toContain('Type a title');
    expect(await jobsList(a.caller)).toHaveLength(0);
  });

  it('refuses a slip that is off, a module with no run, and an unknown id', async () => {
    const a = await registered();
    await slipsSetEnabled(a.caller, { id: 'bookmark', enabled: false });
    await expect(slipsRun(a.caller, { id: 'bookmark' })).rejects.toMatchObject({
      code: 'invalid',
    });
    await expect(
      slipsRun(a.caller, { id: 'message-ingest' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(slipsRun(a.caller, { id: 'nope' })).rejects.toMatchObject({
      code: 'not_found',
    });
    expect(generateObject).not.toHaveBeenCalled();
  });
});
