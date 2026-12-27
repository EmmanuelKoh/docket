import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { claimDuePlugins, upsertPlugin } from '@/lib/plugin-registry.js';

await vi.hoisted(async () => {
  const { HOSTED_ENV } = await import('../helpers/fake-hosted');
  Object.assign(process.env, HOSTED_ENV, {
    DATA_DIR: `${process.env.DATA_DIR}/due-slips`,
  });
});
vi.mock('@upstash/redis', () => import('../helpers/fake-hosted'));
vi.mock('@vercel/blob', () => import('../helpers/fake-hosted'));

const NOW = Date.parse('2026-10-12T12:00:00Z');
const LEASE_SECONDS = 90;

async function accountWithSlips(dueAt: Record<string, number>) {
  const ownerId = `owner-${randomUUID()}`;
  for (const [id, nextDueAt] of Object.entries(dueAt)) {
    await upsertPlugin({ ownerId, id, enabled: true, nextDueAt });
  }
  return ownerId;
}

it('a due slip goes to one tick, and to another once its lease ends', async () => {
  const owner = await accountWithSlips({
    due: NOW,
    late: NOW - 3_600_000,
    later: NOW + 1,
  });
  const claim = (ms: number) => claimDuePlugins(owner, NOW + ms, LEASE_SECONDS);

  expect(await claim(0)).toEqual(['late', 'due']);
  expect(await claim(0)).toEqual([]);
  expect(await claim(1)).toEqual(['later']);
  expect(await claim(LEASE_SECONDS * 1000 - 1)).toEqual([]);
  expect(await claim(LEASE_SECONDS * 1000)).toEqual(['due', 'late']);
});

it('an account with no slip due gets none', async () => {
  const owner = await accountWithSlips({ later: NOW + 60_000 });
  expect(await claimDuePlugins(owner, NOW, LEASE_SECONDS)).toEqual([]);
});
