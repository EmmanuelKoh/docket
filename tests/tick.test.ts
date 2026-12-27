import { randomUUID } from 'node:crypto';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { deviceCaller, userCaller } from '@/lib/ops/caller.js';
import { runDue } from '@/lib/ops/device-service.js';
import { slipsGet, slipsSetEnabled } from '@/lib/ops/slips.js';
import { ensureRegistered } from '@/lib/plugin-setup.js';
import { calls, fetchStub } from './helpers/fake-hosted';

await vi.hoisted(async () => {
  const { HOSTED_ENV } = await import('./helpers/fake-hosted');
  Object.assign(process.env, HOSTED_ENV, {
    DATA_DIR: `${process.env.DATA_DIR}/tick`,
  });
});
vi.mock('@upstash/redis', () => import('./helpers/fake-hosted'));
vi.mock('@vercel/blob', () => import('./helpers/fake-hosted'));

type Run = (input: {
  state: { runs?: number };
}) => Promise<{ state: { runs?: number } }>;
const slips = vi.hoisted(() => {
  const slip = (id: string, schedule: object) => ({
    id,
    meta: { title: id, description: '', category: 'test' },
    defaults: { enabled: false, schedule, config: {} },
    templates: [],
    run: vi.fn<Run>(),
  });
  return {
    minutely: slip('minutely', { every: 60 }),
    alsoMinutely: slip('also-minutely', { every: 60 }),
    daily: slip('daily', { at: '06:30', timezone: 'America/New_York' }),
  };
});
vi.mock('@/plugins/index.js', async (importOriginal) => {
  const PLUGINS = Object.values(slips);
  return {
    ...(await importOriginal<object>()),
    PLUGINS,
    findModule: (id: string) => PLUGINS.find((m) => m.id === id) ?? null,
  };
});

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const at = (time: string | number) => vi.setSystemTime(new Date(time));

beforeAll(() => {
  vi.stubGlobal('fetch', fetchStub);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
beforeEach(() => {
  for (const { run } of Object.values(slips)) {
    run.mockReset();
    run.mockImplementation(async ({ state }) => ({
      state: { runs: (state.runs ?? 0) + 1 },
    }));
  }
});

async function accountWith(...enabled: { id: string }[]) {
  const ownerId = `owner-${randomUUID()}`;
  await ensureRegistered(ownerId);
  const owner = userCaller({ userId: ownerId, role: 'user' });
  for (const { id } of enabled) {
    await slipsSetEnabled(owner, { id, enabled: true });
  }
  const printer = deviceCaller({
    ownerId,
    deviceId: `device-${ownerId}`,
    owners: [ownerId],
  });
  return {
    owner,
    tick: () => runDue(printer),
    record: async ({ id }: { id: string }) =>
      (await slipsGet(owner, { id })).record,
  };
}

const START = Date.parse('2026-10-12T12:00:00Z');

describe('a slip that runs every minute', () => {
  it('runs once when it is due, and again a minute later', async () => {
    at(START);
    const { tick } = await accountWith(slips.minutely);
    const runs: number[] = [];
    for (let s = 0; s <= 180; s += 30) {
      at(START + s * SECOND);
      await tick();
      runs.push(slips.minutely.run.mock.calls.length);
    }
    expect(runs).toEqual([0, 0, 1, 1, 2, 2, 3]);
  });

  it('gets the state that its last run returned', async () => {
    at(START);
    const { tick, record } = await accountWith(slips.minutely);
    for (const minute of [1, 2, 3]) {
      at(START + minute * MINUTE);
      await tick();
    }
    expect(slips.minutely.run.mock.calls.map(([{ state }]) => state)).toEqual([
      {},
      { runs: 1 },
      { runs: 2 },
    ]);
    expect(await record(slips.minutely)).toMatchObject({
      state: { runs: 3 },
      lastRunAt: new Date(START + 3 * MINUTE).toISOString(),
      lastError: null,
    });
  });

  it('runs once when two ticks arrive together', async () => {
    at(START);
    const { tick } = await accountWith(slips.minutely);
    at(START + MINUTE);
    await Promise.all([tick(), tick()]);
    expect(slips.minutely.run).toHaveBeenCalledTimes(1);
  });

  it('does not run once it is switched off', async () => {
    at(START);
    const { owner, tick } = await accountWith(slips.minutely);
    await slipsSetEnabled(owner, { id: slips.minutely.id, enabled: false });
    at(START + MINUTE);
    await tick();
    expect(slips.minutely.run).not.toHaveBeenCalled();
  });

  it('writes its tick flag once, not after each run', async () => {
    at(START);
    const { tick } = await accountWith(slips.minutely);
    const before = calls.length;
    for (let s = 30; s <= 20 * 60; s += 30) {
      at(START + s * SECOND);
      await tick();
    }
    expect(slips.minutely.run).toHaveBeenCalledTimes(20);
    const flagWrites = calls
      .slice(before)
      .filter(
        (c) => c.meter === 'blob-write' && c.key.startsWith('tick-flag/'),
      );
    expect(flagWrites.length).toBeLessThanOrEqual(1);
  });
});

describe('a slip whose run fails', () => {
  it('shows its error, lets the others run, and runs again after 90 seconds', async () => {
    at(START);
    const { tick, record } = await accountWith(
      slips.minutely,
      slips.alsoMinutely,
    );
    slips.minutely.run.mockRejectedValueOnce(new Error('the feed is down'));

    at(START + MINUTE);
    await tick();
    expect(slips.alsoMinutely.run).toHaveBeenCalledTimes(1);
    expect(await record(slips.minutely)).toMatchObject({
      lastError: 'the feed is down',
      lastErrorAt: new Date(START + MINUTE).toISOString(),
    });

    at(START + MINUTE + 60 * SECOND);
    await tick();
    expect(slips.minutely.run).toHaveBeenCalledTimes(1);

    at(START + MINUTE + 90 * SECOND);
    await tick();
    expect(slips.minutely.run).toHaveBeenCalledTimes(2);
    expect(await record(slips.minutely)).toMatchObject({
      lastError: null,
      lastErrorAt: null,
    });
  });
});

describe('a slip with a daily time', () => {
  it('runs once a day at that time', async () => {
    at('2026-10-12T12:00:00Z');
    const { tick } = await accountWith(slips.daily);
    const ranAt: string[] = [];
    slips.daily.run.mockImplementation(async ({ state }) => {
      ranAt.push(new Date().toISOString());
      return { state };
    });
    for (const day of ['13', '14', '15']) {
      for (const time of ['10:29:40', '10:30:10', '10:30:40', '16:00:00']) {
        at(`2026-10-${day}T${time}Z`);
        await tick();
      }
    }
    expect(ranAt).toEqual([
      '2026-10-13T10:30:10.000Z',
      '2026-10-14T10:30:10.000Z',
      '2026-10-15T10:30:10.000Z',
    ]);
  });

  it('runs late, once, after the printer was off for two days', async () => {
    at('2026-10-12T12:00:00Z');
    const { tick, record } = await accountWith(slips.daily);
    at('2026-10-15T15:00:00Z');
    await tick();
    at('2026-10-15T15:00:30Z');
    await tick();
    expect(slips.daily.run).toHaveBeenCalledTimes(1);
    expect((await record(slips.daily)).nextDueAt).toBe(
      Date.parse('2026-10-16T10:30:00Z'),
    );
  });
});
