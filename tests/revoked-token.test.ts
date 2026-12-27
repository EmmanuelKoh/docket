import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DELETE } from '@/app/api/devices/route';
import { user } from '@/db/schema.js';
import { getDb } from '@/lib/db.js';
import { beginPairing, pollPairing } from '@/lib/devices.js';
import { userCaller } from '@/lib/ops/caller.js';
import { callerForDeviceToken } from '@/lib/ops/identity.js';
import {
  printersEnterCode,
  printersLeave,
  printersList,
  printersRemoveMember,
  printersRevoke,
  printersShare,
} from '@/lib/ops/printers.js';

const stores = vi.hoisted(() => ({
  beforeCall: null as ((store: 'redis' | 'postgres') => Promise<void>) | null,
}));
await vi.hoisted(async () => {
  const { HOSTED_ENV } = await import('./helpers/fake-hosted');
  Object.assign(process.env, HOSTED_ENV);
});
vi.mock('@/lib/auth-server.js', () => import('./helpers/fake-auth'));
vi.mock('@upstash/redis', async () => {
  const { Redis } = await import('./helpers/fake-hosted');
  type Client = Record<string, (...args: unknown[]) => Promise<unknown>>;
  return {
    Redis: function PausableRedis(opts: { url: string; token: string }) {
      const client = Redis(opts) as Client;
      return new Proxy(client, {
        get: (_, op) =>
          op === 'then'
            ? undefined
            : async (...args: unknown[]) => {
                await stores.beforeCall?.('redis');
                return client[String(op)](...args);
              },
      });
    },
  };
});

beforeAll(async () => {
  const { $client } = (await getDb()) as {
    $client: { query: (...args: unknown[]) => Promise<unknown> };
  };
  const query = $client.query.bind($client);
  $client.query = async (...args) => {
    await stores.beforeCall?.('postgres');
    return query(...args);
  };
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function account() {
  const id = `owner-${randomUUID()}`;
  const db = await getDb();
  await db.insert(user).values({ id, name: id, email: `${id}@docket.test` });
  return userCaller({ userId: id, role: 'user' });
}

async function sharedPrinter() {
  const owner = await account();
  const member = await account();
  const hardwareId = `hw-${randomUUID()}`;
  const { code } = await beginPairing(hardwareId);
  const { device } = await printersEnterCode(owner, { code });
  const collected = await pollPairing(hardwareId, code);
  const share = await printersShare(owner, { id: device.id });
  await printersEnterCode(member, { code: share.code });
  return {
    owner,
    member,
    id: device.id,
    hardwareId,
    token: collected?.token as string,
  };
}
type SharedPrinter = Awaited<ReturnType<typeof sharedPrinter>>;

async function ownersServedBy(token: string) {
  const caller = await callerForDeviceToken(token);
  return (caller?.actor as { owners: string[] } | undefined)?.owners ?? null;
}

function skipPastMemoryCaches() {
  vi.useFakeTimers({ now: Date.now() + 60 * 60 * 1000, toFake: ['Date'] });
}

describe.each([
  {
    change: 'the member leaves',
    endMembership: ({ member, id }: SharedPrinter) =>
      printersLeave(member, { id }),
  },
  {
    change: 'the owner removes the member',
    endMembership: ({ owner, member, id }: SharedPrinter) =>
      printersRemoveMember(owner, { id, member: member.ownerId }),
  },
])('when $change', ({ endMembership }) => {
  it('a revoked token stays refused', async () => {
    const printer = await sharedPrinter();
    const { owner, member, id, token } = printer;
    expect(await ownersServedBy(token)).toEqual([
      owner.ownerId,
      member.ownerId,
    ]);
    await printersRevoke(owner, { id });
    expect(await ownersServedBy(token)).toBeNull();

    await endMembership(printer);

    expect(await ownersServedBy(token)).toBeNull();
    skipPastMemoryCaches();
    expect(await ownersServedBy(token)).toBeNull();
  });

  it('a paired printer goes on serving its owner alone', async () => {
    const printer = await sharedPrinter();
    const { owner, token } = printer;

    await endMembership(printer);

    expect(await ownersServedBy(token)).toEqual([owner.ownerId]);
    skipPastMemoryCaches();
    expect(await ownersServedBy(token)).toEqual([owner.ownerId]);
  });
});

async function pollAnotherInstance(token: string) {
  vi.resetModules();
  const identity = await import('@/lib/ops/identity.js');
  const caller = await identity.callerForDeviceToken(token);
  return (caller?.actor as { owners: string[] } | undefined)?.owners ?? null;
}

async function flushRedis() {
  const { kv } = await import('./helpers/fake-hosted');
  kv.clear();
}

async function runWithAnotherBeforeCall(
  call: number,
  request: () => Promise<unknown>,
  another: () => Promise<unknown>,
) {
  let made = 0;
  let crossed = false;
  const pause = async () => {
    if (made++ !== call) return;
    crossed = true;
    stores.beforeCall = null;
    await another();
    stores.beforeCall = pause;
  };
  stores.beforeCall = pause;
  try {
    await request();
  } finally {
    stores.beforeCall = null;
  }
  return crossed;
}

const requests = {
  poll: ({ token }: SharedPrinter) => pollAnotherInstance(token),
  revoke: ({ owner, id }: SharedPrinter) => printersRevoke(owner, { id }),
  leave: ({ member, id }: SharedPrinter) => printersLeave(member, { id }),
  remove: ({ owner, member, id }: SharedPrinter) =>
    printersRemoveMember(owner, { id, member: member.ownerId }),
  're-pair': async ({ owner, hardwareId }: SharedPrinter) => {
    const { code } = await beginPairing(hardwareId);
    await printersEnterCode(owner, { code });
  },
};
type RequestName = keyof typeof requests;

const nobody = () => null;
const ownerAlone = ({ owner }: SharedPrinter) => [owner.ownerId];
const crossings: [
  RequestName,
  RequestName,
  (printer: SharedPrinter) => string[] | null,
][] = [
  ['revoke', 'poll', nobody],
  ['revoke', 'leave', nobody],
  ['revoke', 'remove', nobody],
  ['re-pair', 'poll', nobody],
  ['leave', 'poll', ownerAlone],
  ['remove', 'poll', ownerAlone],
];
const bothWays = crossings.flatMap(([a, b, served]) => [
  { paused: a, inBetween: b, served },
  { paused: b, inBetween: a, served },
]);

describe.each(bothWays)('a $inBetween in the middle of a $paused', ({
  paused,
  inBetween,
  served,
}) => {
  it.each([
    { mirror: 'holds the token', prepare: requests.poll },
    { mirror: 'is empty', prepare: flushRedis },
  ])('leaves no stale token when Redis $mirror', async ({ prepare }) => {
    for (let call = 0, crossed = true; crossed; call++) {
      const printer = await sharedPrinter();
      await prepare(printer);
      crossed = await runWithAnotherBeforeCall(
        call,
        () => requests[paused](printer),
        () => requests[inBetween](printer),
      );
      if (!crossed) await requests[inBetween](printer);
      expect(
        await pollAnotherInstance(printer.token),
        `crossed before store call ${call}`,
      ).toEqual(served(printer));
    }
  });
});

describe('when Redis fails during a revoke', () => {
  const revokeFromThePage = ({ owner, id }: SharedPrinter) =>
    DELETE(
      new Request(`http://docket.test/api/devices?id=${id}`, {
        method: 'DELETE',
        headers: { 'x-test-user': `${owner.ownerId}:user` },
      }),
    );
  const isListed = async ({ owner }: SharedPrinter) =>
    (await printersList(owner)).length === 1;

  it('a Redis that never answers leaves the printer on the page', async () => {
    const printer = await sharedPrinter();
    await new Promise<void>((reached) => {
      stores.beforeCall = async (store) => {
        if (store === 'postgres') return;
        reached();
        await new Promise(() => {});
      };
      void printersRevoke(printer.owner, { id: printer.id });
    });
    stores.beforeCall = null;

    expect(await isListed(printer)).toBe(true);
  });

  it('the printer stays on the page and can be revoked again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { kv } = await import('./helpers/fake-hosted');
    const redisDelete = vi.spyOn(kv, 'delete');
    const failedCalls: number[] = [];
    for (let call = 0, crossed = true; crossed; call++) {
      const printer = await sharedPrinter();
      await pollAnotherInstance(printer.token);
      let status = 0;
      crossed = await runWithAnotherBeforeCall(
        call,
        async () => {
          status = (await revokeFromThePage(printer)).status;
        },
        async () => {
          await pollAnotherInstance(printer.token);
          redisDelete.mockImplementation(() => {
            throw new Error('Redis is down');
          });
        },
      );
      redisDelete.mockReset();
      if (status !== 200) {
        failedCalls.push(call);
        expect(status).toBe(500);
        expect(await isListed(printer), `failed at ${call}`).toBe(true);
        expect((await revokeFromThePage(printer)).status).toBe(200);
      }
      expect(await isListed(printer)).toBe(false);
      expect(await pollAnotherInstance(printer.token)).toBeNull();
    }
    expect(failedCalls.length).toBeGreaterThan(0);
  });
});
