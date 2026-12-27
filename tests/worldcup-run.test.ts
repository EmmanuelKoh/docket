import { randomUUID } from 'node:crypto';
import { asc, eq } from 'drizzle-orm';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { job } from '@/db/schema.js';
import { getDb } from '@/lib/db.js';
import { deviceCaller, userCaller } from '@/lib/ops/caller.js';
import { runDue } from '@/lib/ops/device-service.js';
import { slipsSaveConfig, slipsSetEnabled } from '@/lib/ops/slips.js';
import { ensureRegistered } from '@/lib/plugin-setup.js';

vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/worldcup-run`;
});

type Goal = {
  side: 'home' | 'away';
  scorer: string;
  minute: string;
  own?: boolean;
};
type Match = {
  state: 'pre' | 'in' | 'post';
  home: number;
  away: number;
  goals?: Goal[];
};
let espn: { match: Match; summaryDown?: boolean; down?: boolean };

const scoreboard = ({ state, home, away }: Match) => ({
  events: [
    {
      id: 'match-1',
      date: '2026-06-20T19:00Z',
      status: {
        type: { state, completed: state === 'post' },
        displayClock: "63'",
      },
      competitions: [
        {
          competitors: [
            {
              homeAway: 'home',
              team: { displayName: 'Ghana', abbreviation: 'GHA' },
              score: String(home),
            },
            {
              homeAway: 'away',
              team: { displayName: 'Japan', abbreviation: 'JPN' },
              score: String(away),
            },
          ],
          venue: { fullName: 'Accra Stadium' },
        },
      ],
    },
  ],
});
const summary = ({ goals = [] }: Match) => ({
  rosters: (['home', 'away'] as const).map((side) => ({
    homeAway: side,
    team:
      side === 'home'
        ? { displayName: 'Ghana', abbreviation: 'GHA' }
        : { displayName: 'Japan', abbreviation: 'JPN' },
    roster: goals
      .filter((g) => g.side === side)
      .map((g) => ({
        athlete: { id: g.scorer, displayName: g.scorer },
        plays: [
          {
            didScore: true,
            scoringPlay: true,
            ownGoal: !!g.own,
            clock: { displayValue: g.minute },
          },
        ],
      })),
  })),
});

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-06-20T18:00:00Z');
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', async (input: unknown) => {
    const url = String(input);
    if (espn.down) throw new Error('ESPN is down');
    if (url.endsWith('/scoreboard'))
      return Response.json(scoreboard(espn.match));
    if (!url.includes('/summary?event=match-1'))
      throw new Error(`unexpected fetch: ${url}`);
    return espn.summaryDown
      ? new Response(null, { status: 503 })
      : Response.json(summary(espn.match));
  });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
beforeEach(() => {
  espn = { match: { state: 'pre', home: 0, away: 0 } };
});

async function watching(watchTeams: string[] = []) {
  const ownerId = `owner-${randomUUID()}`;
  await ensureRegistered(ownerId);
  const owner = userCaller({ userId: ownerId, role: 'user' });
  await slipsSaveConfig(owner, { id: 'espn-worldcup', config: { watchTeams } });
  await slipsSetEnabled(owner, { id: 'espn-worldcup', enabled: true });
  const printer = deviceCaller({
    ownerId,
    deviceId: `device-${ownerId}`,
    owners: [ownerId],
  });
  let seen = 0;
  return async (next: Partial<typeof espn> = {}) => {
    Object.assign(espn, next);
    vi.setSystemTime(Date.now() + 60_000);
    expect((await runDue(printer)).results).toEqual([
      { id: 'espn-worldcup', status: 'ran' },
    ]);
    const db = await getDb();
    const jobs = await db
      .select({ name: job.name, data: job.data })
      .from(job)
      .where(eq(job.ownerId, ownerId))
      .orderBy(asc(job.createdAt), asc(job.id));
    const printed = jobs.slice(seen);
    seen = jobs.length;
    return printed as { name: string; data: Record<string, string> }[];
  };
}

const AMA = { side: 'home', scorer: 'Ama', minute: "12'" } as const;
const KEN = { side: 'away', scorer: 'Ken', minute: "40'" } as const;
const scores = (jobs: { name: string; data: Record<string, string> }[]) =>
  jobs.map(
    ({ name, data }) =>
      `${name} ${data.homeScore}-${data.awayScore} ${data.scorer}`,
  );

describe('a match from start to end', () => {
  it('prints the kickoff, each goal and full time once', async () => {
    const minute = await watching();
    expect(await minute()).toEqual([]);

    expect(
      await minute({ match: { state: 'in', home: 0, away: 0 } }),
    ).toMatchObject([
      {
        name: 'WC Kickoff',
        data: { home: 'Ghana', away: 'Japan', venue: 'Accra Stadium' },
      },
    ]);
    expect(await minute()).toEqual([]);

    expect(
      await minute({ match: { state: 'in', home: 1, away: 0, goals: [AMA] } }),
    ).toMatchObject([
      {
        name: 'WC Goal',
        data: {
          scoringTeam: 'Ghana',
          scorer: 'Ama',
          homeScore: '1',
          awayScore: '0',
        },
      },
    ]);
    expect(await minute()).toEqual([]);

    expect(
      scores(
        await minute({
          match: { state: 'in', home: 1, away: 1, goals: [AMA, KEN] },
        }),
      ),
    ).toEqual(['WC Goal 1-1 Ken']);

    expect(
      await minute({
        match: { state: 'post', home: 1, away: 1, goals: [AMA, KEN] },
      }),
    ).toMatchObject([
      {
        name: 'WC Full Time',
        data: { homeScore: '1', awayScore: '1', result: 'Draw' },
      },
    ]);
    expect(await minute()).toEqual([]);
  });

  it('prints a goal and full time that come in the same minute', async () => {
    const minute = await watching();
    await minute();
    await minute({ match: { state: 'in', home: 0, away: 0 } });
    const last = await minute({
      match: { state: 'post', home: 1, away: 0, goals: [AMA] },
    });
    expect(last.map((j) => j.name)).toEqual(['WC Goal', 'WC Full Time']);
    expect(last[1].data.result).toBe('Ghana win');
  });
});

describe('a goal', () => {
  const live = async () => {
    const minute = await watching();
    await minute();
    await minute({ match: { state: 'in', home: 0, away: 0 } });
    return minute;
  };

  it('that is taken back prints nothing, and the next one prints once', async () => {
    const minute = await live();
    expect(
      scores(
        await minute({
          match: { state: 'in', home: 1, away: 0, goals: [AMA] },
        }),
      ),
    ).toEqual(['WC Goal 1-0 Ama']);
    expect(await minute({ match: { state: 'in', home: 0, away: 0 } })).toEqual(
      [],
    );
    const again = { ...AMA, scorer: 'Kofi', minute: "30'" };
    expect(
      scores(
        await minute({
          match: { state: 'in', home: 1, away: 0, goals: [again] },
        }),
      ),
    ).toEqual(['WC Goal 1-0 Kofi']);
    expect(await minute()).toEqual([]);
  });

  it('that is an own goal goes to the other team', async () => {
    const minute = await live();
    const own = { ...AMA, own: true };
    expect(
      await minute({ match: { state: 'in', home: 0, away: 1, goals: [own] } }),
    ).toMatchObject([
      {
        name: 'WC Goal',
        data: {
          scoringTeam: 'Japan',
          scorer: 'Ama (OG)',
          homeScore: '0',
          awayScore: '1',
        },
      },
    ]);
  });

  it('prints without its scorer when ESPN has no summary', async () => {
    const minute = await live();
    expect(
      await minute({
        summaryDown: true,
        match: { state: 'in', home: 2, away: 0 },
      }),
    ).toMatchObject([
      {
        name: 'WC Goal',
        data: { scoringTeam: 'Ghana', scorer: '', minute: '63&#39;' },
      },
      { name: 'WC Goal', data: { scoringTeam: 'Ghana', scorer: '' } },
    ]);
  });

  it('that falls while ESPN is down prints when it answers again', async () => {
    const minute = await live();
    expect(await minute({ down: true })).toEqual([]);
    expect(
      scores(
        await minute({
          down: false,
          match: { state: 'in', home: 1, away: 0, goals: [AMA] },
        }),
      ),
    ).toEqual(['WC Goal 1-0 Ama']);
  });
});

describe('a slip switched on', () => {
  it('during a match prints nothing for what came before', async () => {
    espn.match = { state: 'in', home: 2, away: 1 };
    const minute = await watching();
    expect(await minute()).toEqual([]);
    expect(await minute()).toEqual([]);
  });

  it('for other teams prints nothing', async () => {
    const minute = await watching(['BRA']);
    await minute();
    expect(
      await minute({ match: { state: 'in', home: 1, away: 0, goals: [AMA] } }),
    ).toEqual([]);
  });
});
