import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { commandFor, createOpen } from './open.js';
import { createRunner } from './runner.js';

const settings = JSON.parse(readFileSync(new URL('settings.json', import.meta.url), 'utf8'));
const WEALTH = 'https://wealthatlas.github.io';
const BASKETS = 'http://127.0.0.1:8770';
let opened, asked, clock, server, base;

before(async () => {
  const note = name => (...x) => (asked.push([name, ...x]), { ok: name });
  const jobs = {
    open: createOpen({ openTerminal: async launch => opened.push(launch), now: () => clock }),
    yahoo: note('yahoo'),
    script: note('script'),
    ask: { start: note('ask'), answer: note('answer') },
    backup: { save: note('save'), last: note('last') },
    unitPrice: { save: note('price'), read: note('read') },
  };
  server = createRunner({ readSettings: () => settings, jobs });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => {
  opened = [];
  asked = [];
  clock = (clock ?? 0) + 60_000;
});
after(() => server.close());

const post = (path, body, origin = BASKETS, headers = {}) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const get = (path, origin = BASKETS) => fetch(base + path, { headers: { Origin: origin } });

test('a task opens its folder with the command from the settings', async () => {
  const response = await post('/open', { task: 'wealth-review' }, WEALTH);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), WEALTH);
  assert.deepEqual(opened, [
    { title: 'wealth-review', folder: 'wealth-atlas', command: `${settings.command} '/wealth-review'` },
  ]);
});

test('a page adds nothing to a command but a number', () => {
  const { command } = commandFor(settings, { task: 'basket-review', id: 3 });
  assert.equal(command, `${settings.command} '/basket-review basket 3'`);
  for (const id of [undefined, 0, -1, 1.5, '3', "3'; ls", null]) {
    assert.throws(() => commandFor(settings, { task: 'basket-review', id }), /needs an id/);
  }
  const extra = commandFor(settings, { task: 'wealth-review', prompt: 'x', command: 'ls', folder: '/' });
  assert.deepEqual(extra, commandFor(settings, { task: 'wealth-review' }));
  const bad = { ...settings, tasks: { x: { folder: 'x', prompt: "it's" } } };
  assert.throws(() => commandFor(bad, { task: 'x' }), /quote/);
});

test('opening again at once opens nothing', async () => {
  assert.equal((await post('/open', { task: 'basket-review', id: 1 })).status, 200);
  assert.equal((await post('/open', { task: 'basket-review', id: 1 })).status, 429);
  assert.equal(opened.length, 1);
});

test('Wealth Atlas, which runs scripts in its page, may open its review and read a unit price, and nothing else', async () => {
  assert.equal((await get('/unit-price/1', WEALTH)).status, 200);
  asked = [];
  for (const path of ['/yahoo', '/script', '/ask', '/backup', '/unit-price']) {
    assert.equal((await post(path, {}, WEALTH)).status, 403, path);
  }
  for (const path of ['/ask/1', '/backup']) assert.equal((await get(path, WEALTH)).status, 403, path);
  assert.equal((await post('/open', { task: 'basket-review', id: 1 }, WEALTH)).status, 403);
  assert.deepEqual([asked, opened], [[], []]);
});

test('Stock Baskets reaches its jobs, each with what was sent', async () => {
  for (const path of ['/yahoo', '/script', '/ask', '/backup', '/unit-price']) {
    assert.equal((await post(path, { x: 1 })).status, 200, path);
  }
  for (const path of ['/ask/abc', '/backup', '/unit-price/2']) assert.equal((await get(path)).status, 200, path);
  assert.deepEqual(
    asked.map(([name]) => name),
    ['yahoo', 'script', 'ask', 'save', 'price', 'answer', 'last', 'read']
  );
  assert.deepEqual(asked[3], ['save', 'stock-baskets', { x: 1 }]); // the folder comes from the page's origin, not from what it sends
  assert.deepEqual([asked[5][1], asked[7][1]], ['abc', '2']);
});

test('a stranger gets nothing', async () => {
  for (const origin of ['https://example.com', 'null', 'http://127.0.0.1:9999']) {
    const response = await post('/yahoo', {}, origin);
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
  assert.equal((await fetch(`${base}/backup`)).status, 403); // no origin
  const preflight = await fetch(`${base}/ask`, { method: 'OPTIONS', headers: { Origin: 'https://example.com' } });
  assert.equal(preflight.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(asked, []);
});

test('nonsense is refused', async () => {
  assert.equal((await post('/yahoo', '{}', BASKETS, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('/yahoo', '{')).status, 400);
  assert.equal((await post('/yahoo', 'null')).status, 400);
  assert.equal((await post('/yahoo', '[]')).status, 400);
  assert.equal((await post('/yahoo', { x: 'x'.repeat(30_000) })).status, 413);
  for (const path of ['/', '/other', '/yahoo/more', '/constructor']) assert.equal((await post(path, {})).status, 404, path);
  assert.deepEqual(asked, []);
});
