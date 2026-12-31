import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setImmediate as turn } from 'node:timers/promises';
import { createCache } from './cache.js';
import { call } from './fetch.js';
import { createPrograms, runProgram } from './programs.js';
import { createStore, tooOld } from './store.js';
import { terminalScript } from './terminal.js';

const home = mkdtempSync(join(tmpdir(), 'wealth-runner-test-'));
after(() => rmSync(home, { recursive: true }));

test("Terminal's script passes the command on whole", () => {
  const script = terminalScript({ folder: "/tmp/it's", command: "claude '/wealth-review'" }, '/bin/echo');
  const last = script.trim().split('\n').at(-1);
  assert.equal(execFileSync('/bin/sh', ['-c', last], { encoding: 'utf8' }), "-i -l -c claude '/wealth-review'\n");
});

// --- addresses

test('an address gives its status, headers and text, also when it refuses', async () => {
  const seen = [];
  const get = async (url, options) => {
    seen.push([url, options.method, options.headers, options.body]);
    const headers = new Headers([['set-cookie', 'A=1'], ['set-cookie', 'B=2']]);
    return new Response('no', { status: 404, headers });
  };
  const asked = { url: 'https://a.example/x', method: 'POST', headers: { cookie: 'C=3' }, body: '{}' };
  const { status, headers, text } = await call(asked, get);
  assert.deepEqual([status, text, headers.filter(([k]) => k === 'set-cookie').map(([, v]) => v)], [404, 'no', ['A=1', 'B=2']]);
  assert.deepEqual(seen, [['https://a.example/x', 'POST', { cookie: 'C=3' }, '{}']]);
  for (const url of ['file:///etc/hosts', '/x', 5]) await assert.rejects(call({ url }, get), { status: 400 });
  await assert.rejects(call({ url: 'https://a.example' }, () => Promise.reject(new Error('down'))), /a\.example can't be reached: down/);
});

/** A source that counts its calls and says the number, and a clock. */
function source(more) {
  const it = { calls: 0, time: 0, status: 200 };
  const get = async () => ({ status: it.status, headers: [], text: String(++it.calls) });
  const ask = createCache(get, { now: () => it.time, ...more });
  it.ask = async (key, ttl = 60, refresh) => (await ask({ url: 'https://a.example', cache: { key, ttl, refresh } })).text;
  it.plain = async () => (await ask({ url: 'https://a.example' })).text;
  return it;
}

test('an answer is kept under its key, as long as both who saved it and who asks allow', async () => {
  const it = source();
  assert.deepEqual([await it.ask('a'), await it.ask('a'), await it.ask('b')], ['1', '1', '2']);
  assert.equal(await it.plain(), '3');
  it.time = 30_000;
  assert.equal(await it.ask('a', 20), '4'); // too old for this one
  it.time = 89_999;
  assert.equal(await it.ask('a', 1000), '5'); // it was good for 20 seconds
  assert.equal(await it.ask('b', 1000), '6');
});

test('a refresh calls again and takes the place of what was kept', async () => {
  const it = source();
  await it.ask('a');
  assert.deepEqual([await it.ask('a', 60, true), await it.ask('a')], ['2', '2']);
});

test('a refusal is not kept, and does not push out a good answer', async () => {
  const it = source();
  it.status = 429;
  assert.deepEqual([await it.ask('a'), await it.ask('a')], ['1', '2']);
  it.status = 200;
  await it.ask('a');
  it.status = 429;
  assert.deepEqual([await it.ask('a', 60, true), await it.ask('a')], ['4', '3']);
});

test('the same question at once is one call, and a late answer does not undo a refresh', async () => {
  const it = source();
  assert.deepEqual(await Promise.all([it.ask('a'), it.ask('a')]), ['1', '1']);
  const waiting = [];
  const ask = createCache(() => new Promise(done => waiting.push(text => done({ status: 200, headers: [], text }))));
  const [slow, fresh] = [false, true].map(refresh => ask({ cache: { key: 'a', ttl: 60, refresh } }));
  waiting[1]('new');
  await fresh;
  waiting[0]('old');
  await slow;
  assert.equal((await ask({ cache: { key: 'a', ttl: 60 } })).text, 'new');
});

test('the oldest goes when there is too much, and a wrong cache is refused', async () => {
  const it = source({ most: 2 });
  for (const key of ['a', 'b', 'c']) await it.ask(key);
  assert.deepEqual([await it.ask('b'), await it.ask('c'), await it.ask('a')], ['2', '3', '4']);
  for (const [key, ttl] of [['', 1], [5, 1], ['a', 0], ['a', '9']]) await assert.rejects(it.ask(key, ttl), { status: 400 });
});

// --- programs

const usual = { args: [], input: '', timeout: 5000 };

test('a program gets its arguments as they are, its input, and no keys of this service', async () => {
  process.env.ANTHROPIC_API_KEY = 'must-not-be-used';
  const text = "console.log(JSON.stringify([process.argv.slice(1), require('fs').readFileSync(0, 'utf8'), process.env, process.cwd()]))";
  const { code, stdout } = await runProgram({ ...usual, program: 'node', args: ['-e', text, "$(ls) 'a' ;"], input: 'é' });
  delete process.env.ANTHROPIC_API_KEY;
  const [args, input, env, cwd] = JSON.parse(stdout);
  assert.deepEqual([code, args, input, env.HOME], [0, ["$(ls) 'a' ;"], 'é', process.env.HOME]);
  assert.equal(env.ANTHROPIC_API_KEY, undefined);
  assert.match(cwd, /wealth-runner-/);
  const bare = await runProgram({ ...usual, program: 'node', args: ['-p', 'Object.keys(process.env).join()'], env: {} });
  assert.doesNotMatch(bare.stdout, /HOME|PATH/);
});

test('a program that fails, never ends or is not there says so', async () => {
  const failed = await runProgram({ ...usual, program: '/bin/sh', args: ['-c', 'echo oh no >&2; exit 3'] });
  assert.deepEqual([failed.code, failed.stderr], [3, 'oh no\n']);
  assert.equal((await runProgram({ ...usual, program: '/bin/sleep', args: ['5'], timeout: 200 })).stopped, 'time');
  await assert.rejects(runProgram({ ...usual, program: 'no-such-program' }), /no program no-such-program/);
});

test('8 of one program at once, the rest wait, others go past them, and a result is kept an hour', async () => {
  const running = [];
  let clock = 0;
  const programs = createPrograms({
    start: x => new Promise((resolve, reject) => running.push({ name: x.program, resolve, reject })),
    now: () => clock,
  });
  const jobs = Array.from({ length: 10 }, () => programs.start({ ...usual, program: 'a' }).job);
  programs.start({ ...usual, program: 'b' });
  assert.deepEqual(running.map(x => x.name).join(''), 'aaaaaaaab');
  running[0].resolve({ code: 0, stdout: 'x' });
  running[1].reject(new Error('oh'));
  await turn();
  assert.equal(running.length, 11);
  assert.deepEqual(programs.result(jobs[0]), { state: 'done', code: 0, stdout: 'x' });
  assert.deepEqual(programs.result(jobs[1]), { state: 'failed', error: 'oh' });
  clock += 3_600_001;
  programs.start({ ...usual, program: 'a' });
  assert.throws(() => programs.result(jobs[0]), { status: 404 });
  assert.equal(programs.result(jobs[2]).state, 'running'); // however long it takes
});

test('what is no program is refused', () => {
  const programs = createPrograms({ start: () => assert.fail() });
  for (const bad of [{ program: '' }, { program: './a' }, { program: 'a b' }, { args: 'x' }, { args: [1] }, { input: 1 }, { timeout: 0 }, { timeout: 1e9 }, { env: 'x' }, { env: { A: 1 } }])
    assert.throws(() => programs.start({ ...usual, program: 'a', ...bad }), { status: 400 }, JSON.stringify(bad));
});

// --- what is kept on disk

test('the last one comes back whole, each name has its own', () => {
  let now = new Date('2026-12-30T10:00:00.123Z');
  const store = createStore(home, () => now);
  assert.throws(() => store.last('a'), { status: 404 });
  store.save('a', { n: 1 });
  now = new Date('2026-12-30T11:05:06.000Z');
  assert.deepEqual(store.save('a', { n: 'é' }), { at: '2026-12-30T11:05:06.000Z' });
  store.save('a/2', { n: 2 });
  assert.deepEqual(store.last('a'), { at: '2026-12-30T11:05:06.000Z', value: { n: 'é' } });
  assert.deepEqual(store.last('a/2').value, { n: 2 });
  assert.equal(readdirSync(join(home, 'backups/a')).filter(x => x.endsWith('.json')).length, 2);
  for (const name of ['', '..', '../x', 'a/../b', 'a/b/c', '/a', 'A', 'a%2f..']) {
    assert.throws(() => store.save(name, {}), { status: 400 }, name);
    assert.throws(() => store.last(name), { status: 400 }, name);
  }
});

test('kept: the latest 10, and the last of each of 30 days', () => {
  const hourly = Array.from({ length: 24 }, (_, h) => `2026-12-30T${String(h).padStart(2, '0')}`);
  const old = Array.from({ length: 40 }, (_, d) => new Date(Date.UTC(2026, 11, 29 - d)).toISOString().slice(0, 10));
  const names = [...hourly, ...old.flatMap(day => [`${day}T09`, `${day}T18`])];
  const gone = new Set(tooOld(names));
  const kept = names.filter(name => !gone.has(name));
  assert.deepEqual(kept.filter(name => name.startsWith('2026-12-30')), hourly.slice(-10));
  assert.deepEqual(kept.slice(10), old.slice(0, 29).map(day => `${day}T18`));
});
