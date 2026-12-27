import { createRequire } from 'node:module';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import nextConfig from '@/next.config.mjs';

vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/route-config`;
});

beforeAll(() => {
  vi.stubGlobal('fetch', () => {
    throw new Error('network access is disabled in tests');
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const RENDERS_FOR_A_MINUTE = {
  '/tick': () => import('@/app/tick/route'),
  '/ingest': () => import('@/app/ingest/route'),
  '/jobs': () => import('@/app/jobs/route'),
  '/preview': () => import('@/app/preview/route'),
  '/api/templates/thumb': () => import('@/app/api/templates/thumb/route'),
  '/api/slips/print-test': () => import('@/app/api/slips/print-test/route'),
  '/api/slips/run': () => import('@/app/api/slips/run/route'),
  '/api/slips/prepare': () => import('@/app/api/slips/prepare/route'),
  '/api/slips/choose': () => import('@/app/api/slips/choose/route'),
};
const NEVER_CACHED = {
  '/next': () => import('@/app/next/route'),
  '/users': () => import('@/app/(dashboard)/users/page'),
};

it.each(
  Object.entries(RENDERS_FOR_A_MINUTE),
)('%s may run for 60 seconds', async (_, load) => {
  expect((await load()).maxDuration).toBe(60);
});
it.each(Object.entries(NEVER_CACHED))('%s is never cached', async (_, load) => {
  expect((await load()).dynamic).toBe('force-dynamic');
});

// Next.js matches each key against the entry's app path, e.g.
// /app/slips/[slug] (node_modules/next/dist/build/collect-build-traces.js:
// picomatch with dot and contains, against normalizeAppPath of the entry).
const picomatch = createRequire(import.meta.url)(
  'next/dist/compiled/picomatch',
) as (glob: string, opts: object) => (s: string) => boolean;

it.each(
  Object.keys(nextConfig.outputFileTracingIncludes ?? {}),
)('tracing key %s matches the route it names', (key) => {
  const route = `/app${key.replace(/\\(.)/g, '$1')}`; // the key, unescaped
  expect(picomatch(key, { dot: true, contains: true })(route)).toBe(true);
});

// /tick runs due plugins and renders their jobs: it needs the fonts but
// never reads reference/ (registration and template seeding run on the
// Slips pages and /ingest, which do trace it).
it('traces fonts, not reference/, into /tick', () => {
  const includes = nextConfig.outputFileTracingIncludes ?? {};
  expect(includes['/tick']).toEqual(['./render/fonts/**']);
  for (const key of ['/ingest', '/slips', '/api/auth/\\[...all\\]']) {
    expect(includes[key]).toContain('./reference/**');
  }
});
