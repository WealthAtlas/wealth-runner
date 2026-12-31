import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createCache } from './cache.js';
import { Refused } from './errors.js';
import { call } from './fetch.js';
import { createOpen } from './open.js';
import { createPages } from './pages.js';
import { createPrograms } from './programs.js';
import { createRunner } from './runner.js';
import { createStore } from './store.js';
import { openTerminal } from './terminal.js';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = dirname(here); // the repos are cloned side by side
const file = process.env.WEALTH_RUNNER_SETTINGS ?? join(here, 'settings.json');
const port = Number(process.env.WEALTH_RUNNER_PORT ?? 8771);
const home = process.env.WEALTH_RUNNER_HOME ?? join(homedir(), 'Library/Application Support/wealth-runner');

/** Made once. Who has it can run anything as the user. */
function readCode() {
  const place = join(home, 'code');
  if (!existsSync(place)) {
    mkdirSync(home, { recursive: true, mode: 0o700 });
    writeFileSync(place, randomBytes(24).toString('hex'), { mode: 0o600, flag: 'wx' });
  }
  return readFileSync(place, 'utf8').trim();
}

const open = createOpen({
  openTerminal: launch => {
    const folder = resolve(workspace, launch.folder);
    if (!existsSync(folder)) throw new Refused(400, `There is no folder ${folder}`);
    return openTerminal({ ...launch, folder });
  },
});
const readSettings = () => JSON.parse(readFileSync(file, 'utf8'));
const server = createRunner({
  readSettings,
  code: readCode(),
  jobs: { programs: createPrograms(), call: createCache(body => call(body)), open, store: createStore(home) },
});
server.listen(port, '127.0.0.1', () => console.log(`Wealth runner on http://127.0.0.1:${port}`));

// a new address needs a restart: ./install.sh
for (const [at, folder] of Object.entries(process.env.WEALTH_RUNNER_PORT ? {} : (readSettings().serve ?? {}))) {
  createPages(join(workspace, folder))
    .on('error', error => console.error(`Port ${at} is not free: ${error.message}`))
    .listen(Number(at), '127.0.0.1', () => console.log(`${folder} on http://127.0.0.1:${at}`));
}
