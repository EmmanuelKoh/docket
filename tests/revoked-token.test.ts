import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { user } from '@/db/schema.js';
import { getDb } from '@/lib/db.js';
import { beginPairing, pollPairing } from '@/lib/devices.js';
import { userCaller } from '@/lib/ops/caller.js';
import { callerForDeviceToken } from '@/lib/ops/identity.js';
import {
  printersEnterCode,
  printersLeave,
  printersRemoveMember,
  printersRevoke,
  printersShare,
} from '@/lib/ops/printers.js';

await vi.hoisted(async () => {
  const { HOSTED_ENV } = await import('./helpers/fake-hosted');
  Object.assign(process.env, HOSTED_ENV);
});
vi.mock('@upstash/redis', () => import('./helpers/fake-hosted'));

afterEach(() => {
  vi.useRealTimers();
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
  return { owner, member, id: device.id, token: collected?.token as string };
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
