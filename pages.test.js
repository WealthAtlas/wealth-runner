import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createPages } from './pages.js';

let top, server;

/** As it is: `fetch` would tidy the path first. */
const ask = (path, { method = 'GET', host = '127.0.0.1' } = {}) =>
  new Promise((resolve, reject) => {
    const { port } = server.address();
    request({ port, host: '127.0.0.1', path, method, headers: { Host: host } }, r => {
      let text = '';
      r.on('data', x => (text += x)).on('end', () => resolve({ status: r.statusCode, text, headers: r.headers }));
    })
      .on('error', reject)
      .end();
  });

before(async () => {
  top = mkdtempSync(join(tmpdir(), 'pages-'));
  const folder = join(top, 'dist');
  mkdirSync(join(folder, 'assets'), { recursive: true });
  writeFileSync(join(folder, 'index.html'), 'the app');
  writeFileSync(join(folder, 'assets', 'a.js'), 'code');
  writeFileSync(join(top, 'secret'), 'secret');
  mkdirSync(join(top, 'dist2'));
  writeFileSync(join(top, 'dist2', 'secret'), 'secret');
  symlinkSync(join(top, 'secret'), join(folder, 'link'));
  server = createPages(folder);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
});
after(() => {
  server.close();
  rmSync(top, { recursive: true });
});

test('files, and the first page for every address of the app', async () => {
  const code = await ask('/assets/a.js');
  assert.deepEqual([code.text, code.headers['content-type']], ['code', 'text/javascript']);
  for (const path of ['/', '/baskets/1/stocks/VOD.L?x=1']) assert.equal((await ask(path)).text, 'the app');
  assert.equal((await ask('/assets/old.js')).status, 404);
});

test('nothing outside the folder, and nothing for another name', async () => {
  for (const path of ['/../secret', '/%2e%2e/secret', '/..%2fsecret', '/../dist2/secret', '/link', '//secret', '/%00', '/%'])
    assert.doesNotMatch((await ask(path)).text, /secret/, path);
  assert.equal((await ask('/', { host: 'evil.example' })).status, 403);
  assert.equal((await ask('/', { host: 'localhost:8770' })).status, 403);
  assert.equal((await ask('/', { method: 'POST' })).status, 405);
});
