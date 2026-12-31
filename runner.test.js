import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { createOpen } from './open.js';
import { createRunner } from './runner.js';

const settings = JSON.parse(readFileSync(new URL('settings.json', import.meta.url), 'utf8'));
const WEALTH = 'https://wealthatlas.github.io';
const BASKETS = 'http://127.0.0.1:8770';
const GUEST = 'http://localhost:3000';
const CODE = 'c0de';
let opened, asked, clock, server, base;

before(async () => {
  const note = name => (...x) => (asked.push([name, ...x]), { ok: name });
  const jobs = {
    open: createOpen({ openTerminal: async launch => opened.push(launch), now: () => clock }),
    call: note('call'),
    programs: { start: note('start'), result: note('result') },
    store: { save: note('save'), last: note('last') },
  };
  server = createRunner({ readSettings: () => settings, code: CODE, jobs });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
beforeEach(() => {
  opened = [];
  asked = [];
  clock = (clock ?? 0) + 60_000;
});
after(() => server.close());

const headersOf = (origin, code) => ({ Origin: origin, ...(code === null ? {} : { Authorization: `Bearer ${code}` }) });
const post = (path, body, { origin = BASKETS, code = CODE, headers = {} } = {}) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headersOf(origin, code), ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const get = (path, { origin = BASKETS, code = CODE } = {}) => fetch(base + path, { headers: headersOf(origin, code) });
const PATHS = ['/run', '/fetch', '/open', '/store/a'];
const READS = ['/check', '/run/1', '/store/unit-price/2', '/store/stock-baskets'];
const launch = { title: 't', folder: 'stock-baskets', command: "claude '/x 1'" };

test('with the code a page reaches every job, each with what was sent', async () => {
  for (const path of ['/run', '/fetch', '/store/a/b']) assert.equal((await post(path, { x: 1 })).status, 200, path);
  for (const path of READS) assert.equal((await get(path)).status, 200, path);
  assert.deepEqual(asked, [['start', { x: 1 }], ['call', { x: 1 }], ['save', 'a/b', { x: 1 }], ['result', '1'], ['last', 'unit-price/2'], ['last', 'stock-baskets']]);
  assert.equal((await post('/open', launch)).status, 200);
  assert.deepEqual(opened, [launch]);
});

test('without the right code its address counts for nothing', async () => {
  for (const code of [null, '', 'wrong', `${CODE}x`, CODE.slice(1)]) {
    for (const path of PATHS) assert.equal((await post(path, launch, { code })).status, 401, path);
    for (const path of READS) assert.equal((await get(path, { code })).status, 401, path);
  }
  const none = await fetch(`${base}/store/unit-price/2`, { headers: { Origin: BASKETS } });
  assert.equal(none.status, 401);
  assert.deepEqual([asked, opened], [[], []]);
});

test('a guest may open its review and read a unit price: nothing else', async () => {
  for (const [origin, code] of [[GUEST, null], [WEALTH, null]]) {
    asked = [];
    opened = [];
    clock += 60_000;
    assert.equal((await get('/store/unit-price/2', { origin, code })).status, 200);
    assert.equal((await post('/open', { task: 'wealth-review', command: 'ls', folder: '/' }, { origin, code })).status, 200);
    assert.deepEqual([asked, opened], [[['last', 'unit-price/2']], [{ title: 'wealth-review', ...settings.guests.open['wealth-review'] }]]);
    clock += 60_000;
    for (const body of [launch, { task: 'other' }, { task: 'constructor' }]) assert.equal((await post('/open', body, { origin, code })).status, 403);
    for (const path of ['/run', '/fetch', '/store/unit-price/2']) assert.equal((await post(path, {}, { origin, code })).status, 404, path);
    for (const path of ['/run/1', '/check']) assert.equal((await get(path, { origin, code })).status, 404, path);
    assert.equal((await get('/store/stock-baskets', { origin, code })).status, 403);
    assert.deepEqual([asked.length, opened.length], [1, 1]);
  }
});

test('at an address that guests use too, the code gives everything and a wrong one nothing', async () => {
  assert.equal((await post('/run', { x: 1 }, { origin: GUEST })).status, 200);
  assert.equal((await get('/check', { origin: GUEST, code: 'wrong' })).status, 401);
  asked = [];
  const origin = WEALTH;
  assert.equal((await post('/run', { x: 1 }, { origin })).status, 200);
  assert.equal((await get('/store/stock-baskets', { origin })).status, 200);
  assert.equal(asked.length, 2);
  for (const path of READS) assert.equal((await get(path, { origin, code: 'wrong' })).status, 401, path);
  const preflight = await fetch(`${base}/run`, { method: 'OPTIONS', headers: { Origin: origin } });
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
  assert.equal(asked.length, 2);
});

test('opening again at once opens nothing, nor does a command of two lines', async () => {
  assert.equal((await post('/open', { ...launch, command: 'a\nb' })).status, 400);
  assert.equal((await post('/open', launch)).status, 200);
  assert.equal((await post('/open', launch)).status, 429);
  assert.equal(opened.length, 1);
});

test('a stranger gets nothing, with the code too', async () => {
  for (const origin of ['https://example.com', 'null', 'http://127.0.0.1:9999']) {
    const response = await post('/run', {}, { origin });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
  assert.equal((await fetch(`${base}/store/a`, { headers: { Authorization: `Bearer ${CODE}` } })).status, 403); // no origin
  const preflight = await fetch(`${base}/run`, { method: 'OPTIONS', headers: { Origin: 'https://example.com' } });
  assert.equal(preflight.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(asked, []);
});

test('nonsense is refused', async () => {
  assert.equal((await post('/run', '{}', { headers: { 'Content-Type': 'text/plain' } })).status, 415);
  for (const body of ['{', 'null', '[]']) assert.equal((await post('/run', body)).status, 400);
  assert.equal((await post('/run', { x: 'x'.repeat(1_100_000) })).status, 413);
  for (const path of ['/', '/other', '/constructor']) assert.equal((await post(path, {})).status, 404, path);
  assert.deepEqual(asked, []);
});
