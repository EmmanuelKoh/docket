import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { OPERATIONS } from '@/lib/ops/index.js';
import { toJsonSchema } from '@/lib/ops/schema.js';

vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/ops-registry`;
});

beforeAll(() => {
  vi.stubGlobal('fetch', () => {
    throw new Error('network access is disabled in tests');
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

it('holds every operation that a file in lib/ops exports', async () => {
  const folder = path.resolve(__dirname, '../../lib/ops');
  const declared: string[] = [];
  for (const file of fs.readdirSync(folder)) {
    if (!file.endsWith('.js') || file === 'index.js') continue;
    const module = await import(path.join(folder, file));
    for (const op of Object.values(module) as { spec?: { name: string } }[]) {
      if (op?.spec?.name) declared.push(op.spec.name);
    }
  }
  expect(declared.length).toBeGreaterThan(0);
  expect(Object.keys(OPERATIONS).sort()).toEqual(declared.sort());
});

it('renders every registered input as JSON Schema', () => {
  for (const [name, op] of Object.entries(OPERATIONS)) {
    expect(op.spec.name).toBe(name);
    expect(() => toJsonSchema(op.spec.input), name).not.toThrow();
  }
});
