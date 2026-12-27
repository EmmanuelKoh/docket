import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  device,
  deviceMember,
  job,
  pluginConfig,
  tapeTake,
  template,
  user,
} from '@/db/schema.js';
import { getDb } from '@/lib/db.js';
import { beginPairing } from '@/lib/devices.js';
import { userCaller } from '@/lib/ops/caller.js';
import { OPERATIONS } from '@/lib/ops/index.js';
import { listPlugins } from '@/lib/plugin-registry.js';
import { getTakeAudio, getTakePayload } from '@/lib/tape-store.js';

vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/other-account`;
});

beforeAll(() => {
  vi.stubGlobal('fetch', () => {
    throw new Error('network access is disabled in tests');
  });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Answer = {
  id: string;
  code: string;
  take: { id: string };
  device: { id: string };
};
type Op = (caller: unknown, input?: unknown) => Promise<Answer>;
const op = (name: string) => (OPERATIONS as Record<string, Op>)[name];

async function account() {
  const id = `owner-${randomUUID()}`;
  const db = await getDb();
  await db.insert(user).values({ id, name: id, email: `${id}@docket.test` });
  return userCaller({ userId: id, role: 'user' });
}
type Account = Awaited<ReturnType<typeof account>>;

const TEMPLATE = {
  name: 'Budget',
  template: '<div style="display:flex">{{ owner }}</div>',
};
const wav = (body: string) => ({
  contentType: 'audio/wav',
  body: Buffer.from(body),
});

async function withThings(caller: Account) {
  await op('slips.register')(caller);
  const mine = { ...TEMPLATE, data: { owner: caller.ownerId } };
  await op('templates.save')(caller, mine);
  const job = await op('jobs.create')(caller, { ...mine, source: 'studio' });
  const doc = { notes: [1] };
  const { take } = await op('tape.create')(caller, { name: 'Mine', doc });
  await op('tape.putAudio')(caller, { id: take.id, audio: wav('RIFF mine') });
  const deleted = (await op('tape.create')(caller, { name: 'Old', doc })).take;
  await op('tape.delete')(caller, { id: deleted.id });
  const { code } = await beginPairing(`hw-${randomUUID()}`);
  const { device } = await op('printers.enterCode')(caller, { code });
  const member = await account();
  const share = await op('printers.share')(caller, { id: device.id });
  await op('printers.enterCode')(member, { code: share.code });
  return {
    caller,
    member,
    job: job.id,
    take: take.id,
    deletedTake: deleted.id,
    printer: device.id,
  };
}
type Things = Awaited<ReturnType<typeof withThings>>;

type OwnedTable =
  | typeof template
  | typeof job
  | typeof tapeTake
  | typeof pluginConfig
  | typeof device;

async function everythingOf({ caller, take, printer }: Things) {
  const db = await getDb();
  const mine = (table: OwnedTable) =>
    db.select().from(table).where(eq(table.ownerId, caller.ownerId));
  return {
    templates: await mine(template),
    jobs: await mine(job),
    takes: await mine(tapeTake),
    takeDocument: await getTakePayload(caller.ownerId, take),
    recording: await getTakeAudio(caller.ownerId, take),
    slipSettings: await mine(pluginConfig),
    slips: await listPlugins(caller.ownerId),
    printers: await mine(device),
    members: await db
      .select()
      .from(deviceMember)
      .where(eq(deviceMember.deviceId, printer)),
  };
}

const refused = (code: string) => ({ refused: code });
const NOT_FOUND = refused('not_found');
const slip = { id: 'message-ingest' };
const bookmark = { id: 'bookmark' };

const THEIR_OWN = 'acts on the thing of that name in the account that asks';
type Row = {
  input: (theirs: Things) => object;
  answer: object | typeof THEIR_OWN;
  allowed?: (theirs: Things) => Account;
};
const FINDS_BY_ID: Record<string, Row> = {
  'jobs.image': { input: ({ job }) => ({ id: job }), answer: NOT_FOUND },
  'jobs.detail': { input: ({ job }) => ({ id: job }), answer: NOT_FOUND },
  'jobs.reprint': { input: ({ job }) => ({ id: job }), answer: NOT_FOUND },
  'jobs.cancel': {
    input: ({ job }) => ({ id: job }),
    answer: { canceled: false },
  },
  'jobs.requeue': {
    input: ({ job }) => ({ id: job }),
    answer: { requeued: false },
  },
  'printers.share': {
    input: ({ printer }) => ({ id: printer }),
    answer: NOT_FOUND,
  },
  'printers.leave': {
    input: ({ printer }) => ({ id: printer }),
    answer: NOT_FOUND,
    allowed: ({ member }) => member,
  },
  'printers.removeMember': {
    input: ({ printer, member }) => ({ id: printer, member: member.ownerId }),
    answer: NOT_FOUND,
  },
  'printers.revoke': {
    input: ({ printer }) => ({ id: printer }),
    answer: NOT_FOUND,
  },
  'tape.get': { input: ({ take }) => ({ id: take }), answer: NOT_FOUND },
  'tape.update': {
    input: ({ take }) => ({ id: take, name: 'Taken', doc: { notes: [2] } }),
    answer: NOT_FOUND,
  },
  'tape.putAudio': {
    input: ({ take }) => ({ id: take, audio: wav('RIFF another') }),
    answer: NOT_FOUND,
  },
  'tape.getAudio': { input: ({ take }) => ({ id: take }), answer: NOT_FOUND },
  'tape.delete': { input: ({ take }) => ({ id: take }), answer: { ok: true } },
  'tape.restore': {
    input: ({ deletedTake }) => ({ id: deletedTake }),
    answer: NOT_FOUND,
  },
  'templates.save': {
    input: () => ({ ...TEMPLATE, template: '<div>Other</div>' }),
    answer: THEIR_OWN,
  },
  'templates.delete': {
    input: () => ({ name: TEMPLATE.name }),
    answer: THEIR_OWN,
  },
  'templates.thumb': {
    input: () => ({ name: TEMPLATE.name }),
    answer: NOT_FOUND,
  },
  'slips.get': { input: () => slip, answer: THEIR_OWN },
  'slips.setEnabled': {
    input: () => ({ ...slip, enabled: false }),
    answer: THEIR_OWN,
  },
  'slips.saveConfig': {
    input: () => ({ ...slip, config: { minConfidence: 0.9 } }),
    answer: THEIR_OWN,
  },
  'slips.prepare': { input: () => bookmark, answer: THEIR_OWN },
  'slips.choose': {
    input: () => ({ ...bookmark, choice: 'v1' }),
    answer: THEIR_OWN,
  },
  'slips.run': { input: () => bookmark, answer: THEIR_OWN },
  'slips.printTest': { input: () => ({ slug: slip.id }), answer: THEIR_OWN },
};

const HOSTED_ONLY = {
  'tape.attachAudio': 'tests/ops/tape.test.ts',
  'tape.authorizeUpload': 'tests/ops/tape.test.ts',
};
const NAMES_SOMETHING_NEW = [
  'jobs.create',
  'jobs.createRaw',
  'printers.enterCode',
  'tape.create',
];

const answerOf = (run: Promise<unknown>) =>
  run.catch((err: { code?: string }) => ({ refused: err.code ?? String(err) }));

describe.each(Object.entries(FINDS_BY_ID))('%s', (name, row) => {
  const { input, answer, allowed = (theirs) => theirs.caller } = row;

  it("with another account's id finds nothing and changes nothing there", async () => {
    const theirs = await withThings(await account());
    const before = await everythingOf(theirs);

    const answered = await answerOf(op(name)(await account(), input(theirs)));

    if (answer !== THEIR_OWN) expect(answered).toEqual(answer);
    expect(await everythingOf(theirs)).toEqual(before);

    if (answer !== THEIR_OWN) {
      const permitted = allowed(theirs);
      expect(await answerOf(op(name)(permitted, input(theirs)))).not.toEqual(
        name === 'tape.delete' ? NOT_FOUND : answer,
      );
    }
  });

  it('acts on its own thing when both accounts have one of that name', async () => {
    const theirs = await withThings(await account());
    const mine = await withThings(await account());
    const before = await everythingOf(theirs);

    const answered = await answerOf(op(name)(mine.caller, input(theirs)));

    expect(JSON.stringify(answered)).not.toContain(theirs.caller.ownerId);
    expect(await everythingOf(theirs)).toEqual(before);
  });
});

type Spec = { permission: string[]; input: { shape: object } };

it('every operation that takes an id or a name has a row above', () => {
  const identifies = ['id', 'slug', 'name', 'pathname', 'member'];
  const missing = Object.entries(OPERATIONS)
    .map(([name, { spec }]) => ({ name, spec: spec as Spec }))
    .filter(({ spec }) => spec.permission.includes('owner'))
    .filter(({ spec }) => identifies.some((key) => key in spec.input.shape))
    .map(({ name }) => name)
    .filter(
      (name) =>
        !(name in FINDS_BY_ID) &&
        !(name in HOSTED_ONLY) &&
        !NAMES_SOMETHING_NEW.includes(name),
    );
  expect(
    missing,
    'Add each to FINDS_BY_ID, so another account cannot reach it',
  ).toEqual([]);
});
