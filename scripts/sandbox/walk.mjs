// npm run sandbox:walk: uses every tool of the running sandbox in a real
// browser, the way a person would, and checks what each action did. Then
// it checks every page against the page grammar (grammar.mjs). Exits 1 and
// leaves a screenshot in data/sandbox/ for each step that fails.
//
//   npm run sandbox:walk              every step
//   npm run sandbox:walk -- bookmark  the steps whose name has this word

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { STORE, readState, signIn, signedInPage } from './lib.mjs';

const state = readState();
const cookie = await signIn(state);
const wanted = process.argv.slice(2).map((word) => word.toLowerCase());

const ANSWER = 15_000;
const PRINTED = 30_000;
const CLOSED = 5_000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(what, check, timeout = ANSWER) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const found = await check();
    if (found) return found;
    await wait(200);
  }
  throw new Error(`waited ${timeout / 1000}s for ${what}`);
}
function same(what, got, expected) {
  const [a, b] = [got, expected].map((v) => JSON.stringify(v));
  if (a !== b) throw new Error(`${what}: got ${a}, expected ${b}`);
}

async function jobs() {
  const r = await fetch(`${state.base}/jobs?limit=50`, { headers: { Cookie: cookie } });
  return r.json();
}
/** Does `act`, then waits until the jobs it queued have printed. */
async function prints(count, act) {
  const before = new Set((await jobs()).map((j) => j.id));
  await act();
  const mine = async () => (await jobs()).filter((j) => !before.has(j.id));
  const queued = await until(`${count} new job(s)`, async () => {
    const list = await mine();
    return list.length >= count && list;
  });
  same('jobs queued', queued.length, count);
  await until('the print', async () => (await mine()).every((j) => j.status === 'done'), PRINTED);
  return queued;
}

const key = (page, name) => page.getByRole('main').getByRole('button', { name, exact: true });
const says = (page, text) => page.getByRole('status').filter({ hasText: text }).first().waitFor();

function photo() {
  const png = new PNG({ width: 640, height: 480 });
  for (let y = 0; y < 480; y++) {
    for (let x = 0; x < 640; x++) {
      const at = (y * 640 + x) * 4;
      png.data.fill(Math.round((x / 640) * 255), at, at + 3);
      png.data[at + 3] = 255;
    }
  }
  return { name: 'grey.png', mimeType: 'image/png', buffer: PNG.sync.write(png) };
}

async function studio(page, go) {
  await go('/studio?template=Grocery%20List');
  await page.getByRole('switch', { name: /data/i }).click();
  const data = page.locator('textarea');
  const list = JSON.parse(await data.inputValue());
  const edited = JSON.stringify({ ...list, store: `Market ${Date.now()}` }, null, 2);
  await data.fill(edited);
  await page.getByText('· edited').waitFor();
  await key(page, 'Save').click();
  await says(page, 'Saved Grocery List');

  await go('/studio?template=Grocery%20List');
  await page.getByRole('switch', { name: /data/i }).click();
  same('the data after a reload', await data.inputValue(), edited);

  const [job] = await prints(1, () => key(page, 'Print').click());
  same('the job', [job.name, job.source], ['Grocery List', 'studio']);
  await says(page, 'Printed');
}

async function photoTool(page, go) {
  await go('/photo');
  await page.locator('#photoInput').setInputFiles(photo());
  const preview = page.locator('#photoRoll img');
  await preview.waitFor();
  const height = () => preview.evaluate((img) => (img.naturalWidth === 576 ? img.naturalHeight : 0));
  const whole = await until('a preview 576 dots wide', height);
  await page.locator('#cropPresets button[data-a="1"]').dispatchEvent('click');
  await until('a square crop, 144 rows taller', async () => (await height()) === whole + 144);
  const [job] = await prints(1, () => key(page, 'Print').click());
  same('the job', [job.name, job.source], ['Photo Print', 'photo']);
}

async function tape(page, go) {
  const sent = [];
  page.on('request', (r) => {
    if (!r.url().endsWith('/api/tape/print')) return;
    sent.push(crypto.createHash('sha1').update(r.postDataJSON().bytes).digest('hex'));
  });
  const print = async (keyName, count) => {
    sent.length = 0;
    await prints(count, () => key(page, keyName).click());
    same('receipts sent', sent.length, count);
    return [...sent];
  };
  await go('/tape');
  await key(page, 'Demo').click();
  await until('the transcription', () => key(page, 'Print take').isEnabled(), 60_000);
  const [asPlayed] = await print('Print take', 1);

  await key(page, 'Next note').click();
  await key(page, 'Pitch up a semitone').click();
  const [edited] = await print('Print take', 1);
  if (edited === asPlayed) throw new Error('an edited note printed the same bytes');
  await key(page, 'Undo, 1 edits').click();
  same('the bytes after Undo', await print('Print take', 1), [asPlayed]);

  for (let i = 0; i < 3; i++) await key(page, 'Next note').click();
  await key(page, 'Cut before').click();
  const phrases = await print('Print 2 phrases', 2);
  same('different phrases', new Set(phrases).size, 2);
}

async function slipSettings(page, go) {
  await go('/slips/message-ingest');
  const field = page.getByLabel(/min confidence/i);
  const value = (await field.inputValue()) === '0.75' ? '0.65' : '0.75';
  await field.fill(value);
  await key(page, 'Save').click();
  await says(page, /saved/i);
  const power = page.getByRole('main').getByRole('switch').first();
  same('the switch', await power.getAttribute('aria-checked'), 'true');
  const flip = async () => {
    const saved = page.waitForResponse((r) => r.url().includes('/api/slips/toggle'));
    await power.click();
    same('the switch route', (await saved).status(), 200);
  };
  await flip();

  await go('/slips/message-ingest');
  same('the setting after a reload', await field.inputValue(), value);
  same('the switch after a reload', await power.getAttribute('aria-checked'), 'false');
  await flip();
}

async function bookmark(page, go) {
  await go('/slips/bookmark');
  await page.getByLabel('Title').fill('Middlemarch');
  await page.getByLabel('Author').fill('George Eliot');
  await key(page, 'Save').click();
  await says(page, /saved/i);

  await key(page, 'Generate').click();
  await says(page, 'Ready. See the preview.');
  const versions = page.locator('.sl-version');
  const shown = page.locator('.sl-version[aria-pressed="true"]');
  const other = page.locator('.sl-version[aria-pressed="false"]').first();
  const name = (await other.innerText()).split('\n')[0];
  await other.click();
  await says(page, 'Shown. See the preview.');
  await until(`${name} to be shown`, async () => (await shown.allInnerTexts()).some((t) => t.startsWith(name)));

  const heads = versions.filter({ hasText: /^head/i });
  const artworks = versions.filter({ hasNotText: /head/i });
  for (const [part, made] of [
    ['Refine artwork', artworks],
    ['Refine head', heads],
  ]) {
    const before = await made.count();
    await page.getByLabel('Note').fill('Make it heavier');
    await key(page, part).click();
    await until(`a new version from ${part}`, async () => (await made.count()) > before);
    await until(`${part} to end`, () => key(page, part).isEnabled());
  }
  const [job] = await prints(1, () => key(page, 'Print').click());
  same('the job', job.source, 'bookmark');
  await says(page, 'Sent to the printer.');
}

async function reprint(page, go) {
  await go('/history');
  await page.getByRole('main').getByRole('button', { name: /Grocery List/ }).first().click();
  const [job] = await prints(1, () => key(page, 'Reprint').click());
  same('the job', [job.name, job.source], ['Grocery List', 'reprint']);
  await says(page, 'Sent to the printer.');
}

async function newAccount(page, go) {
  const invite = await fetch(`${state.base}/api/users/invites`, {
    method: 'POST',
    headers: { Origin: state.base, Cookie: cookie, 'Content-Type': 'application/json' },
    body: '{}',
  }).then((r) => r.json());
  const email = `robin-${Date.now()}@example.test`;
  const password = 'a-long-password-1';
  await go(`/invite/${invite.token}`);
  await page.getByLabel('Name').fill('Robin Vale');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await key(page, 'Create account').click();
  await page.waitForURL((url) => url.pathname === '/');

  await go('/slips');
  await page.getByRole('link', { name: 'Morning brief', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Sign out' }).click();
  await page.waitForURL((url) => url.pathname === '/login');
  await go('/slips');
  same('the page once signed out', new URL(page.url()).pathname, '/login');
  await go(`/invite/${invite.token}`);
  await page.getByText('This invite link does not work.').waitFor();

  await go('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await key(page, 'Sign in').click();
  await page.waitForURL((url) => url.pathname !== '/login');
}

const STEPS = [
  { name: 'Studio: change a template, save it, print it', run: studio },
  { name: 'Photo: load a picture, crop it, print it', run: photoTool },
  { name: 'Tape: demo, edit a note, cut, print the take and its phrases', run: tape },
  { name: 'Slips: save a setting, switch a slip off and on', run: slipSettings },
  { name: 'Bookmark: generate, choose, refine, print', run: bookmark },
  { name: 'History: reprint', run: reprint },
  { name: 'Accounts: join by invite, sign out, sign in', run: newAccount, signedIn: false },
];

let failed = 0;
for (const { name, run, signedIn = true } of STEPS) {
  if (wanted.length && !wanted.some((word) => name.toLowerCase().includes(word))) continue;
  const { browser, page, errors } = await signedInPage(
    { ...state, cookie },
    { width: 1280, height: 1000, dpr: 1, signedIn },
  );
  page.setDefaultTimeout(ANSWER);
  const go = (route) => page.goto(state.base + route, { waitUntil: 'networkidle', timeout: 60_000 });
  const started = Date.now();
  try {
    await run(page, go);
    if (errors.length) throw new Error(`the page logged: ${errors.join(' | ')}`);
    console.log(`ok    ${name} (${Math.round((Date.now() - started) / 1000)}s)`);
  } catch (err) {
    failed++;
    const shot = path.join(STORE, `walk-${name.split(':')[0].toLowerCase()}.png`);
    await page.screenshot({ path: shot, fullPage: true }).catch(() => {});
    console.log(`FAIL  ${name} (${Math.round((Date.now() - started) / 1000)}s)\n      ${String(err.message).split('\n').slice(0, 3).join('\n      ')}\n      ${shot}`);
  }
  await Promise.race([browser.close(), wait(CLOSED)]);
}
if (!wanted.length) {
  const grammar = fileURLToPath(new URL('./grammar.mjs', import.meta.url));
  const { status, stdout, stderr } = spawnSync(process.execPath, [grammar], { encoding: 'utf8' });
  const broken = stdout.split('\n').filter((line) => line.includes('FAIL'));
  if (status !== 0) failed++;
  console.log(status === 0 ? 'ok    Every page: the page grammar' : `FAIL  Every page: the page grammar\n${broken.join('\n') || stderr}`);
}
console.log(failed ? `${failed} step(s) failed` : 'every step passed');
process.exit(failed ? 1 : 0);
