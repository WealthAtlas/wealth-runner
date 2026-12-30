import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { after, before, beforeEach, test } from 'node:test';
import { commandFor, createLauncher } from './launcher.js';
import { terminalScript } from './terminal.js';

const settings = JSON.parse(readFileSync(new URL('settings.json', import.meta.url), 'utf8'));
const PAGE = 'https://wealthatlas.github.io';
let opened, clock, server, url;

before(async () => {
  const open = async launch => opened.push(launch);
  server = createLauncher({ readSettings: () => settings, open, now: () => clock });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${server.address().port}/open`;
});
beforeEach(() => {
  opened = [];
  clock = (clock ?? 0) + 60_000;
});
after(() => server.close());

const ask = (body, headers = {}) =>
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: PAGE, ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('a task opens its folder with the command from the settings', async () => {
  const response = await ask({ task: 'wealth-review' });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), PAGE);
  assert.deepEqual(opened, [
    { title: 'wealth-review', folder: 'wealth-atlas', command: `${settings.command} '/wealth-review'` },
  ]);
});

test('a page adds nothing but a number', () => {
  const { command } = commandFor(settings, { task: 'basket-review', id: 3 });
  assert.equal(command, `${settings.command} '/basket-review basket 3'`);
  for (const id of [undefined, 0, -1, 1.5, '3', "3'; ls", null]) {
    assert.throws(() => commandFor(settings, { task: 'basket-review', id }), /needs an id/);
  }
  const extra = commandFor(settings, { task: 'wealth-review', prompt: 'x', command: 'ls', folder: '/' });
  assert.deepEqual(extra, commandFor(settings, { task: 'wealth-review' }));
});

test('unknown tasks and nonsense are refused', async () => {
  assert.equal((await ask({ task: 'other' })).status, 404);
  assert.equal((await ask({ task: 'constructor' })).status, 404);
  assert.equal((await ask('null')).status, 404);
  assert.equal((await ask('{')).status, 400);
  assert.equal((await ask('x'.repeat(2000))).status, 413);
  assert.deepEqual(opened, []);
});

test('only the known pages may ask, and only with JSON', async () => {
  const task = { task: 'wealth-review' };
  assert.equal((await ask(task, { Origin: 'https://example.com' })).status, 403);
  assert.equal((await ask(task, { Origin: 'null' })).status, 403);
  assert.equal((await fetch(url, { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await ask(task, { 'Content-Type': 'text/plain' })).status, 415);
  const preflight = await fetch(url, { method: 'OPTIONS', headers: { Origin: 'https://example.com' } });
  assert.equal(preflight.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(opened, []);
});

test('asking again at once opens nothing', async () => {
  assert.equal((await ask({ task: 'wealth-review' })).status, 200);
  assert.equal((await ask({ task: 'wealth-review' })).status, 429);
  assert.equal(opened.length, 1);
});

test('a prompt that could break out of its quotes is refused', () => {
  const bad = { ...settings, tasks: { x: { folder: 'x', prompt: "it's" } } };
  assert.throws(() => commandFor(bad, { task: 'x' }), /quote/);
});

test("Terminal's script passes the command on whole", () => {
  const script = terminalScript({ folder: "/tmp/it's", command: "claude '/wealth-review'" }, '/bin/echo');
  const last = script.trim().split('\n').at(-1);
  assert.equal(execFileSync('/bin/sh', ['-c', last], { encoding: 'utf8' }), "-i -l -c claude '/wealth-review'\n");
});
