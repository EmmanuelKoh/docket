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
import { configFields } from '@/app/_lib/slip-data';
import { job } from '@/db/schema.js';
import { getDb } from '@/lib/db.js';
import { deviceCaller, userCaller } from '@/lib/ops/caller.js';
import { runDue } from '@/lib/ops/device-service.js';
import { slipsGet, slipsSaveConfig, slipsSetEnabled } from '@/lib/ops/slips.js';
import { ensureRegistered } from '@/lib/plugin-setup.js';
import { imageDeps } from '@/render/image-guard.js';

vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/brief-run`;
});

const FEED = 'https://calendar.docket.test/work.ics';
const FAMILY_FEED = 'https://calendar.docket.test/family.ics';
let feeds: Record<string, string>;
let weather: () => Response;

const NEW_YORK = `BEGIN:VTIMEZONE
TZID:America/New_York
BEGIN:DAYLIGHT
DTSTART:20070311T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
TZOFFSETFROM:-0500
TZOFFSETTO:-0400
END:DAYLIGHT
BEGIN:STANDARD
DTSTART:20071104T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
TZOFFSETFROM:-0400
TZOFFSETTO:-0500
END:STANDARD
END:VTIMEZONE`;
const event = (uid: string, ...lines: string[]) =>
  [
    'BEGIN:VEVENT',
    `UID:${uid}@docket.test`,
    'DTSTAMP:20260101T000000Z',
    ...lines,
    'END:VEVENT',
  ].join('\n');
const calendar = (...events: string[]) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//docket test//EN',
    NEW_YORK,
    ...events,
    'END:VCALENDAR',
    '',
  ]
    .join('\n')
    .replaceAll('\n', '\r\n');
const local = (stamp: string) => `TZID=America/New_York:${stamp}`;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(imageDeps, 'lookup').mockResolvedValue([
    { address: '93.184.216.34', family: 4 },
  ]);
  vi.spyOn(imageDeps, 'request').mockImplementation(async (url: URL) => {
    const body = feeds[url.href];
    return body
      ? {
          status: 200,
          headers: { 'content-type': 'text/calendar' },
          body: Buffer.from(body),
        }
      : { status: 503, headers: {}, body: Buffer.alloc(0) };
  });
  vi.stubGlobal('fetch', async (input: unknown) => {
    if (!String(input).startsWith('https://api.open-meteo.com/'))
      throw new Error(`unexpected fetch: ${input}`);
    return weather();
  });
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
beforeEach(() => {
  feeds = { [FEED]: calendar() };
  weather = () =>
    Response.json({
      daily: {
        temperature_2m_max: [21.4],
        precipitation_probability_max: [30],
      },
    });
});

const BRIEF = 'morning-brief';
const at0630 = { at: '06:30', timezone: 'America/New_York' };

async function briefFrom(now: string, icsUrls = [FEED]) {
  vi.setSystemTime(now);
  const ownerId = `owner-${randomUUID()}`;
  await ensureRegistered(ownerId);
  const owner = userCaller({ userId: ownerId, role: 'user' });
  await slipsSaveConfig(owner, {
    id: BRIEF,
    schedule: at0630,
    config: { icsUrls, latitude: 42, longitude: -71, focus: 'Ship it' },
  });
  await slipsSetEnabled(owner, { id: BRIEF, enabled: true });
  const printer = deviceCaller({
    ownerId,
    deviceId: `device-${ownerId}`,
    owners: [ownerId],
  });
  let seen = 0;
  type Brief = {
    date: string;
    stats: { value: string; label: string }[];
    schedule: { at: string; title: string; tag: string }[];
  };
  return {
    save: (schedule: object) => slipsSaveConfig(owner, { id: BRIEF, schedule }),
    shown: () => slipsGet(owner, { id: BRIEF }),
    printedAt: async (time: string) => {
      vi.setSystemTime(time);
      await runDue(printer);
      const db = await getDb();
      const jobs = await db
        .select({ data: job.data })
        .from(job)
        .where(eq(job.ownerId, ownerId))
        .orderBy(asc(job.createdAt), asc(job.id));
      const printed = jobs
        .slice(seen)
        .map((j: { data: unknown }) => j.data as Brief);
      seen = jobs.length;
      return printed;
    },
  };
}
const meetings = ([brief]: { schedule: { at: string; title: string }[] }[]) =>
  brief.schedule.map((m) => `${m.at} ${m.title}`);

describe('the brief prints once a day', () => {
  it('at its time, and again the next day', async () => {
    const { printedAt } = await briefFrom('2026-10-12T12:00:00Z');
    expect(await printedAt('2026-10-13T10:29:40Z')).toEqual([]);
    expect(await printedAt('2026-10-13T10:30:10Z')).toMatchObject([
      { date: 'Oct 13 2026' },
    ]);
    expect(await printedAt('2026-10-13T10:30:40Z')).toEqual([]);
    expect(await printedAt('2026-10-14T10:30:10Z')).toMatchObject([
      { date: 'Oct 14 2026' },
    ]);
  });

  it('even when its time is moved to later the same day', async () => {
    const { printedAt, save } = await briefFrom('2026-10-12T12:00:00Z');
    expect(await printedAt('2026-10-13T10:30:10Z')).toHaveLength(1);
    await save({ ...at0630, at: '09:00' });
    expect(await printedAt('2026-10-13T13:00:10Z')).toEqual([]);
    expect(await printedAt('2026-10-14T13:00:10Z')).toHaveLength(1);
  });
});

describe('the meetings of the day', () => {
  it('come from every calendar, in order, each once, without all-day events', async () => {
    const dentist = event(
      'a',
      `DTSTART;${local('20261013T150000')}`,
      `DTEND;${local('20261013T153000')}`,
      'SUMMARY:Dentist',
    );
    feeds = {
      [FEED]: calendar(
        dentist,
        event(
          'b',
          'DTSTART:20261013T130000Z',
          'DTEND:20261013T143000Z',
          'SUMMARY:Review',
        ),
        event(
          'c',
          'DTSTART;VALUE=DATE:20261013',
          'DTEND;VALUE=DATE:20261014',
          'SUMMARY:Birthday',
        ),
        event(
          'd',
          'DTSTART:20261014T130000Z',
          'DTEND:20261014T140000Z',
          'SUMMARY:Tomorrow',
        ),
      ),
      [FAMILY_FEED]: calendar(dentist),
    };
    const { printedAt } = await briefFrom('2026-10-12T12:00:00Z', [
      FEED,
      FAMILY_FEED,
    ]);
    const [brief] = await printedAt('2026-10-13T10:30:10Z');
    expect(brief.schedule).toEqual([
      { at: '09:00', title: 'Review', tag: '1h30' },
      { at: '15:00', title: 'Dentist', tag: '30m' },
    ]);
    expect(brief.stats[0]).toEqual({ value: '2', label: 'MEETINGS' });
  });

  it('include a weekly meeting at its hour after the clocks change, except where it was cancelled or moved', async () => {
    feeds[FEED] = calendar(
      event(
        'standup',
        `DTSTART;${local('20261006T093000')}`,
        `DTEND;${local('20261006T094500')}`,
        'RRULE:FREQ=WEEKLY;BYDAY=TU',
        `EXDATE;${local('20261020T093000')}`,
        'SUMMARY:Standup',
      ),
      event(
        'standup',
        `RECURRENCE-ID;${local('20261027T093000')}`,
        `DTSTART;${local('20261027T110000')}`,
        `DTEND;${local('20261027T111500')}`,
        'SUMMARY:Standup',
      ),
    );
    const { printedAt } = await briefFrom('2026-10-12T12:00:00Z');
    expect(meetings(await printedAt('2026-10-13T10:30:10Z'))).toEqual([
      '09:30 Standup',
    ]);
    expect(meetings(await printedAt('2026-10-14T10:30:10Z'))).toEqual([]);
    expect(meetings(await printedAt('2026-10-20T10:30:10Z'))).toEqual([]);
    expect(meetings(await printedAt('2026-10-27T10:30:10Z'))).toEqual([
      '11:00 Standup',
    ]);
    expect(meetings(await printedAt('2026-11-03T11:30:10Z'))).toEqual([
      '09:30 Standup',
    ]);
  });

  it('include a repeating meeting in the evening, which is the next day in UTC', async () => {
    feeds[FEED] = calendar(
      event(
        'choir',
        `DTSTART;${local('20261005T203000')}`,
        `DTEND;${local('20261005T220000')}`,
        'RRULE:FREQ=WEEKLY;BYDAY=MO',
        `EXDATE;${local('20261019T203000')}`,
        'SUMMARY:Choir',
      ),
    );
    const { printedAt } = await briefFrom('2026-10-11T12:00:00Z');
    expect(meetings(await printedAt('2026-10-12T10:30:10Z'))).toEqual([
      '20:30 Choir',
    ]);
    expect(meetings(await printedAt('2026-10-13T10:30:10Z'))).toEqual([]);
    expect(meetings(await printedAt('2026-10-19T10:30:10Z'))).toEqual([]);
  });
});

it('its page names the calendar setting in words, not by its code name', async () => {
  const { shown } = await briefFrom('2026-10-12T12:00:00Z');
  const { module, record } = await shown();
  const calendars = configFields(record.config, module.configLabels).find(
    (field) => field.key === 'icsUrls',
  );
  expect(calendars?.label).not.toMatch(/ics|url/i);
});

describe('when a service is down', () => {
  it('the weather: the brief prints with a dash in its place', async () => {
    weather = () => new Response(null, { status: 503 });
    const { printedAt } = await briefFrom('2026-10-12T12:00:00Z');
    const [brief] = await printedAt('2026-10-13T10:30:10Z');
    expect(brief.stats[1]).toEqual({ value: '—', label: 'WEATHER' });
  });

  it('a calendar: nothing prints, the slip shows why, and the next try prints', async () => {
    const working = feeds[FEED];
    feeds = {};
    const { printedAt, shown } = await briefFrom('2026-10-12T12:00:00Z');
    expect(await printedAt('2026-10-13T10:30:10Z')).toEqual([]);
    expect((await shown()).record.lastError).toBe('calendar feed 503');
    feeds = { [FEED]: working };
    expect(await printedAt('2026-10-13T10:31:40Z')).toHaveLength(1);
    expect((await shown()).record.lastError).toBeNull();
  });
});
