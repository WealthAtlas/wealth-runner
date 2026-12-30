import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setImmediate as turn } from 'node:timers/promises';
import { argumentsFor, askClaude, createAsk } from './ask.js';
import { runScript } from './script.js';
import { createBackup, createUnitPrice, tooOld } from './store.js';
import { terminalScript } from './terminal.js';
import { createYahoo } from './yahoo.js';

const home = mkdtempSync(join(tmpdir(), 'wealth-runner-test-'));
after(() => rmSync(home, { recursive: true }));

test("Terminal's script passes the command on whole", () => {
  const script = terminalScript({ folder: "/tmp/it's", command: "claude '/wealth-review'" }, '/bin/echo');
  const last = script.trim().split('\n').at(-1);
  assert.equal(execFileSync('/bin/sh', ['-c', last], { encoding: 'utf8' }), "-i -l -c claude '/wealth-review'\n");
});

// --- Yahoo

function fakeYahoo(statuses = {}) {
  const urls = [];
  let crumbs = 0;
  const get = async (url, options) => {
    urls.push({ url: String(url), ...options });
    if (url.includes('fc.yahoo.com')) return new Response('', { status: 404, headers: { 'set-cookie': 'A=1; Path=/' } });
    if (url.includes('getcrumb')) return new Response(`crumb${++crumbs}`);
    const status = statuses[urls.length] ?? 200;
    return new Response('{"fine":true}', { status });
  };
  return { yahoo: createYahoo(get), urls };
}

test('prices need no session, figures share one', async () => {
  const { yahoo, urls } = fakeYahoo();
  await yahoo({ call: 'chart', symbol: 'M&M.NS', from: 1, to: 2 });
  assert.equal(urls.length, 1);
  assert.match(urls[0].url, /^https:\/\/query1\.finance\.yahoo\.com\/v8\/finance\/chart\/M%26M\.NS\?period1=1&period2=2&/);
  await Promise.all(['AAPL', 'VOD.L', '^GSPC'].map(symbol => yahoo({ call: 'summary', symbol })));
  assert.equal(urls.filter(x => x.url.includes('getcrumb')).length, 1);
  assert.equal(urls.at(-1).headers.cookie, 'A=1');
  assert.match(urls.at(-1).url, /crumb=crumb1/);
});

test('a session that ran out is made again, once', async () => {
  const { yahoo, urls } = fakeYahoo({ 3: 401 });
  assert.deepEqual(await yahoo({ call: 'summary', symbol: 'AAPL' }), { fine: true });
  assert.match(urls.at(-1).url, /crumb=crumb2/);
  const always = fakeYahoo({ 3: 401, 6: 401 });
  await assert.rejects(always.yahoo({ call: 'summary', symbol: 'AAPL' }), { status: 502 });
});

test('nothing but the five calls, and no address from the page', async () => {
  const { yahoo, urls } = fakeYahoo();
  const bad = [
    { call: 'get', url: 'https://example.com' },
    { call: 'constructor' },
    { call: 'chart', symbol: '../../v1/x', from: 1, to: 2 },
    { call: 'chart', symbol: 'A?x=1', from: 1, to: 2 },
    { call: 'chart', symbol: 'AAPL', from: '1&x', to: 2 },
    { call: 'screen', query: {}, offset: 0, size: 5000 },
    { call: 'search', text: ' ' },
    { call: 'quote', symbols: ['AAPL', 'A,B&x=1'] },
    { call: 'quote', symbols: Array(101).fill('AAPL') },
  ];
  for (const x of bad) await assert.rejects(yahoo(x), { status: 400 }, JSON.stringify(x));
  assert.equal(urls.length, 0);
});

test('a symbol that Yahoo does not know, and a refusal, are told apart', async () => {
  await assert.rejects(fakeYahoo({ 1: 404 }).yahoo({ call: 'chart', symbol: 'X', from: 1, to: 2 }), { status: 404 });
  await assert.rejects(fakeYahoo({ 1: 429 }).yahoo({ call: 'chart', symbol: 'X', from: 1, to: 2 }), /answered 429/);
});

// --- price scripts

const days = { from: '2026-12-01', to: '2026-12-29' };

test('a script answers with prices, or with one value for the last day', async () => {
  const prices = await runScript({ ...days, script: 'exports.getPrices = async (from, to) => ({ prices: { [to]: 2 } })' });
  assert.deepEqual(prices, { ok: { prices: { '2026-12-29': 2 } } });
  const value = await runScript({ ...days, script: 'exports.getValue = async () => 3' });
  assert.deepEqual(value, { ok: { prices: { '2026-12-29': 3 } } });
});

test('a script reads no files, starts no programs and sees no settings', async () => {
  const read = module => `exports.getValue = async () => (await import('node:${module}'))`;
  const file = await runScript({ ...days, script: `${read('fs')}.readFileSync('/etc/hosts', 'utf8').length` });
  assert.match(file.error, /restricted|permission/i);
  const program = await runScript({ ...days, script: `${read('child_process')}.execSync('ls').length` });
  assert.match(program.error, /restricted|permission/i);
  const env = await runScript({ ...days, script: 'exports.getValue = async () => Object.keys(process.env).join()' });
  assert.doesNotMatch(JSON.stringify(env), /HOME|PATH/);
});

test('a script that is wrong or never ends gives an error', async () => {
  assert.match((await runScript({ ...days, script: 'nonsense(' })).error, /./);
  assert.match((await runScript({ ...days, script: 'exports.x = 1' })).error, /getPrices or exports.getValue/);
  assert.match((await runScript({ ...days, script: 'for (;;) {}' }, 500)).error, /did not finish in 0.5 seconds/);
  await assert.rejects(runScript({ script: '1', from: 'x', to: 'y' }), { status: 400 });
});

// --- questions to Claude

const question = { prompt: 'Hi', system: '-s', schema: { type: 'object' }, search: false, model: 'claude-x', effort: 'low' };

/** A program that stands in for the CLI: `body` is shell. */
function fakeClaude(name, body) {
  const file = join(home, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o700);
  return file;
}

test('Claude gets web search or no tool at all, whatever the page sends', () => {
  const args = argumentsFor({ ...question, tools: 'Bash', allowedTools: 'Bash' });
  assert.equal(args[args.indexOf('--tools') + 1], '');
  assert.ok(!args.includes('--allowedTools') && !args.join(' ').includes('Bash'));
  assert.ok(args.includes('--strict-mcp-config') && args.includes('--system-prompt=-s'));
  const searching = argumentsFor({ ...question, search: true });
  assert.equal(searching[searching.indexOf('--allowedTools') + 1], 'WebSearch');
  for (const bad of [{ model: '--x' }, { model: 'a b' }, { effort: 'more' }, { prompt: '' }, { schema: 'x' }, { system: 1 }]) {
    assert.throws(() => argumentsFor({ ...question, ...bad }), { status: 400 });
  }
});

test('an answer comes with its number of searches, and without the API key', async () => {
  process.env.ANTHROPIC_API_KEY = 'must-not-be-used';
  const command = fakeClaude(
    'fine',
    `[ -z "$ANTHROPIC_API_KEY" ] || exit 1
said=$(cat)
echo "{\\"structured_output\\":{\\"said\\":\\"$said\\",\\"first\\":\\"$1\\"},\\"modelUsage\\":{\\"a\\":{\\"webSearchRequests\\":2},\\"b\\":{}}}"`
  );
  const got = await askClaude(question, `${command} --provider`);
  delete process.env.ANTHROPIC_API_KEY;
  assert.deepEqual(got, { answer: { said: 'Hi', first: '--provider' }, searches: 2 });
});

test('a Claude that fails says why', async () => {
  const limit = fakeClaude('limit', `echo '{"is_error":true,"result":"limit reached"}'; exit 1`);
  await assert.rejects(askClaude(question, limit), /Claude failed: limit reached/);
  await assert.rejects(askClaude(question, fakeClaude('broken', 'echo oh no >&2; exit 1')), /Claude failed: oh no/);
  await assert.rejects(askClaude(question, fakeClaude('text', `echo '{"result":"hello"}'`)), /not in the shape/);
  await assert.rejects(askClaude(question, fakeClaude('slow', 'exec sleep 5'), 200), /longer than 0.2 seconds/);
  await assert.rejects(askClaude(question, 'no-such-claude'), /no program no-such-claude/);
});

test('8 questions at once, the rest wait, and an answer is kept an hour', async () => {
  const running = [];
  let clock = 0;
  const claude = () => new Promise((resolve, reject) => running.push({ resolve, reject }));
  const ask = createAsk({ claude, now: () => clock });
  const jobs = Array.from({ length: 10 }, () => ask.start(question, { command: 'x' }).job);
  assert.equal(running.length, 8);
  running[0].resolve({ answer: { a: 1 }, searches: 0 });
  running[1].reject(new Error('oh'));
  await turn();
  assert.equal(running.length, 10);
  assert.deepEqual(ask.answer(jobs[0]), { state: 'done', answer: { a: 1 }, searches: 0 });
  assert.deepEqual(ask.answer(jobs[1]), { state: 'failed', error: 'oh' });
  assert.deepEqual(ask.answer(jobs[2]), { state: 'running' });
  clock += 3_600_001;
  ask.start(question, { command: 'x' });
  assert.throws(() => ask.answer(jobs[0]), { status: 404 });
  assert.equal(ask.answer(jobs[2]).state, 'running'); // still being asked, however long it waited
});

test('100 questions an hour', () => {
  let clock = 0;
  const ask = createAsk({ claude: () => new Promise(() => {}), now: () => clock });
  for (let i = 0; i < 100; i++) ask.start(question, { command: 'x' });
  assert.throws(() => ask.start(question, { command: 'x' }), { status: 429 });
  clock += 3_600_001;
  assert.ok(ask.start(question, { command: 'x' }).job);
});

// --- what is kept on disk

test('the last backup comes back whole, each page has its own', () => {
  let now = new Date('2026-12-30T10:00:00.123Z');
  const backup = createBackup(home, () => now);
  assert.deepEqual(backup.last('a'), { at: null });
  backup.save('a', { n: 1 });
  now = new Date('2026-12-30T11:05:06.000Z');
  assert.deepEqual(backup.save('a', { n: 'é' }), { at: '2026-12-30T11:05:06.000Z' });
  assert.deepEqual(backup.last('a'), { at: '2026-12-30T11:05:06.000Z', backup: { n: 'é' } });
  assert.deepEqual(backup.last('b'), { at: null });
  assert.throws(() => backup.save('a', {}), { status: 400 });
  assert.equal(readdirSync(join(home, 'backups/a')).length, 2);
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

test('a unit price is read with its day, and nonsense is not saved', () => {
  const prices = createUnitPrice(home);
  assert.throws(() => prices.read('2'), { status: 404 });
  prices.save({ basket: 2, price: 99.8, currency: 'GBP', as_of: '2026-12-30' });
  prices.save({ basket: 3, price: 101, currency: 'INR', as_of: '2026-12-30' });
  assert.deepEqual(prices.read('2'), { price: 99.8, currency: 'GBP', as_of: '2026-12-30' });
  for (const bad of [{ price: 0 }, { price: null }, { price: '99' }, { basket: '__proto__' }, { as_of: 'today' }]) {
    const x = { basket: 2, price: 1, currency: 'GBP', as_of: '2026-12-30', ...bad };
    assert.throws(() => prices.save(x), { status: 400 });
  }
  assert.equal(prices.read('2').price, 99.8);
  assert.throws(() => prices.read('constructor'), { status: 404 });
});
