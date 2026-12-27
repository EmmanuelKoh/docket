import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import * as config from '@/config.js';

vi.hoisted(() => {
  process.env.DATA_DIR = `${process.env.DATA_DIR}/repo-hygiene`;
});

beforeAll(() => {
  vi.stubGlobal('fetch', () => {
    throw new Error('network access is disabled in tests');
  });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

const ROOT = path.resolve(__dirname, '..');
const SOURCE_DIRS = [
  'app',
  'components',
  'lib',
  'plugins',
  'render',
  'scripts',
  'agent',
  'transport',
  'db',
];
const SOURCE_FILES = [
  'config.js',
  'middleware.ts',
  'next.config.mjs',
  'drizzle.config.ts',
];
const CODE = /\.(js|mjs|cjs|ts|tsx)$/;

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(p);
    return CODE.test(e.name) ? [p] : [];
  });
}

// Every non-test source file, as [repo-relative path, text].
const sources: Array<[string, string]> = [
  ...SOURCE_DIRS.flatMap((d) => walk(path.join(ROOT, d))),
  ...SOURCE_FILES.map((f) => path.join(ROOT, f)),
].map((p) => [path.relative(ROOT, p), fs.readFileSync(p, 'utf8')]);

const envExample = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');

function envReads(): Map<string, string> {
  const reads = new Map<string, string>(); // name -> first file reading it
  const pattern =
    /process\.env(?:\.([A-Z][A-Z0-9_]*)|\[['"]([A-Z][A-Z0-9_]*)['"]\])/g;
  for (const [file, text] of sources) {
    for (const m of text.matchAll(pattern)) {
      const name = m[1] ?? m[2];
      if (!reads.has(name)) reads.set(name, file);
    }
  }
  return reads;
}

describe('.env.example', () => {
  const reads = envReads();

  it('finds the variables the code reads', () => {
    // A sanity floor: the scan sees config.js, the agents and the eval.
    for (const name of ['DATABASE_URL', 'PRINT_SERVER', 'TAPE_DETUNE']) {
      expect(reads.has(name)).toBe(true);
    }
  });

  it.each([...reads.entries()])('mentions %s (read in %s)', (name) => {
    expect(envExample).toMatch(new RegExp(`\\b${name}\\b`));
  });

  it('assigns only variables the code reads', () => {
    const assigned = [...envExample.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map(
      (m) => m[1],
    );
    expect(assigned.length).toBeGreaterThan(0);
    expect(assigned.filter((name) => !reads.has(name))).toEqual([]);
  });
});

describe('config.js', () => {
  it.each(Object.keys(config))('export %s is imported somewhere', (name) => {
    const users = sources.filter(
      ([file, text]) =>
        file !== 'config.js' &&
        /config\.js['"]/.test(text) &&
        new RegExp(`\\b${name}\\b`).test(text),
    );
    expect(users.map(([file]) => file)).not.toEqual([]);
  });
});

describe('tracked tree', () => {
  // A copy with no .git (a source tarball) has no git to ask.
  const inGit =
    spawnSync('git', ['rev-parse', '--is-inside-work-tree'], { cwd: ROOT })
      .status === 0;

  // --no-index tests the patterns, so tracked and missing files count.
  const ignored = (file: string) =>
    spawnSync('git', ['check-ignore', '--no-index', '-q', file], { cwd: ROOT })
      .status === 0;

  it
    .skipIf(!inGit)
    .each([
      '.env',
      '.env.local',
      '.env.production',
      '.vercel/project.json',
      'data/pg/base',
      'firmware/docket-agent/secrets.h',
      'jobs/receipt.png',
      'jobs/sub/receipt.png',
      'tmp/scratch.png',
    ])('git ignores %s', (file) => {
    expect(ignored(file)).toBe(true);
  });

  it
    .skipIf(!inGit)
    .each([
      '.env.example',
      'app/jobs/new-route.ts',
      'app/api/jobs/new/route.ts',
    ])('git keeps %s', (file) => {
    expect(ignored(file)).toBe(false);
  });
});

describe('third-party files', () => {
  const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
  const notices = read('THIRD_PARTY_NOTICES.md');

  // Fonts, models and binaries in the folders that ship to the server or
  // the browser. Each came from another project.
  const SHIPPED = ['render', 'public', 'app', 'components'];
  const ASSET = /\.(ttf|otf|woff2?|wasm|bin|onnx|tflite)$/;
  function assets(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) return assets(p);
      return ASSET.test(e.name) ? [path.relative(ROOT, p)] : [];
    });
  }
  const found = SHIPPED.flatMap((d) => assets(path.join(ROOT, d))).sort();

  it('finds the vendored fonts, model and binaries', () => {
    expect(found).toEqual(
      expect.arrayContaining([
        'render/fonts/DejaVuSans.ttf',
        'public/basic-pitch/group1-shard1of1.bin',
        'public/tf-wasm/tfjs-backend-wasm.wasm',
        'public/tf-wasm/tfjs-backend-wasm-simd.wasm',
      ]),
    );
  });

  it.each(found)('%s has a LICENSE beside it and a notice', (file) => {
    expect(fs.existsSync(path.join(ROOT, path.dirname(file), 'LICENSE'))).toBe(
      true,
    );
    expect(notices).toContain(`\`${file}\``);
  });

  it('ships the DejaVu license with the fonts', () => {
    const text = read('render/fonts/LICENSE');
    expect(text).toContain('Copyright (c) 2003 by Bitstream, Inc.');
    expect(text).toContain('Copyright (c) 2006 by Tavmjong Bah.');
  });

  it('ships Apache-2.0 and the statically linked BSD notices with tf-wasm', () => {
    const text = read('public/tf-wasm/LICENSE');
    expect(text).toContain('Version 2.0, January 2004');
    expect(text).toContain('Copyright 2022 Google LLC. All Rights Reserved.');
    // XNNPACK (BSD-3-Clause), then pthreadpool (BSD-2-Clause).
    expect(text).toContain('For XNNPACK software');
    expect(text).toContain(
      'Copyright (c) 2015-2017 Georgia Institute of Technology',
    );
    expect(text.indexOf('For XNNPACK software')).toBeGreaterThan(
      text.indexOf('Version 2.0, January 2004'),
    );
  });

  it('ships the notices of the other code linked into tf-wasm', () => {
    const text = read('public/tf-wasm/LICENSE');
    // FXdiv, then Emscripten's runtime, musl and the LLVM libraries.
    for (const notice of [
      'Copyright (c) 2016-2017 Marat Dukhan',
      'Copyright (c) 2010-2014 Emscripten authors, see AUTHORS file.',
      'Copyright © 2005-2020 Rich Felker, et al.',
      'The LLVM Project is under the Apache License v2.0 with LLVM Exceptions:',
      // libc++abi's and compiler-rt's own texts, not a note on how they differ.
      'The libc++abi library is dual licensed under both the University of Illinois',
      'The compiler_rt library is dual licensed under both the University of Illinois',
      'Copyright (c) 2009-2015 by the contributors listed in CREDITS.TXT',
      // FP16.
      'Copyright (c) 2017 Georgia Institute of Technology\nCopyright 2019 Google LLC',
    ]) {
      expect(text).toContain(notice);
    }
    expect(notices).toContain('https://github.com/Maratyszcza/FP16');
  });

  it('lists the copied code with its license text', () => {
    expect(notices).toContain('`components/tape-renderer.js`');
    expect(notices).toContain('`scripts/tape-glyphs/gen-glyphs.mjs`');
    expect(notices).toContain('SIL OPEN FONT LICENSE Version 1.1');
    expect(notices).toContain('`components/utils.ts`');
    expect(notices).toContain('Copyright (c) 2023 shadcn');
  });

  it('links only to files that exist', () => {
    const links = [...notices.matchAll(/\]\(([^)#:]+)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((l) => !fs.existsSync(path.join(ROOT, l)))).toEqual([]);
  });

  it('README links to them', () => {
    expect(read('README.md')).toContain('](THIRD_PARTY_NOTICES.md)');
  });
});

describe('the docs', () => {
  const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8');
  const docs = ['README.md', 'CONTRIBUTING.md', 'CLAUDE.md'].concat(
    fs
      .readdirSync(path.join(ROOT, 'docs'))
      .filter((f) => f.endsWith('.md'))
      .map((f) => path.join('docs', f)),
  );
  const named = (pattern: RegExp) =>
    docs.flatMap((doc) =>
      [...read(doc).matchAll(pattern)].map((m) => ({ doc, name: m[1] })),
    );

  it('name only npm scripts that exist', () => {
    const { scripts } = JSON.parse(read('package.json'));
    const found = named(/npm run (?:-s )?([\w:-]+)/g);
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter(({ name }) => !(name in scripts))).toEqual([]);
  });

  it('name only script files that exist', () => {
    const found = named(/node ((?:scripts|agent)\/[\w/.-]+\.m?js)/g);
    expect(found.length).toBeGreaterThan(0);
    expect(
      found.filter(({ name }) => !fs.existsSync(path.join(ROOT, name))),
    ).toEqual([]);
  });

  it('name only firmware settings that exist', () => {
    const secrets = read('firmware/docket-agent/secrets.h.example');
    const found = named(/\b(SECRET_[A-Z_]+)\b/g);
    expect(found.length).toBeGreaterThan(0);
    expect(
      found.filter(({ name }) => !secrets.includes(`#define ${name}`)),
    ).toEqual([]);
  });
});

describe('the Node version', () => {
  // Limit (Vercel): an engines range in package.json overrides the version
  // in the project's settings.
  // https://vercel.com/docs/functions/runtimes/node-js/node-js-versions
  it('is not pinned in package.json, so the Vercel project decides', () => {
    const read = (file: string) =>
      JSON.parse(fs.readFileSync(path.join(ROOT, file), 'utf8'));
    expect(read('package.json')).not.toHaveProperty('engines');
    expect(read('package-lock.json').packages['']).not.toHaveProperty(
      'engines',
    );
  });
});
