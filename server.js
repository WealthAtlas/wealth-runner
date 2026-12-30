import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAsk } from './ask.js';
import { createOpen } from './open.js';
import { createPages } from './pages.js';
import { createRunner } from './runner.js';
import { runScript } from './script.js';
import { createBackup, createUnitPrice } from './store.js';
import { openTerminal } from './terminal.js';
import { createYahoo } from './yahoo.js';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = dirname(here); // the repos are cloned side by side
const file = process.env.WEALTH_RUNNER_SETTINGS ?? join(here, 'settings.json');
const port = Number(process.env.WEALTH_RUNNER_PORT ?? 8771);
const home = process.env.WEALTH_RUNNER_HOME ?? join(homedir(), 'Library/Application Support/wealth-runner');

const open = createOpen({
  openTerminal: launch => {
    const folder = join(workspace, launch.folder);
    if (!existsSync(folder)) throw new Error(`There is no folder ${folder}`);
    return openTerminal({ ...launch, folder });
  },
});
const readSettings = () => JSON.parse(readFileSync(file, 'utf8'));
const server = createRunner({
  readSettings,
  jobs: {
    open,
    yahoo: createYahoo(),
    script: body => runScript(body),
    ask: createAsk(),
    backup: createBackup(home),
    unitPrice: createUnitPrice(home),
  },
});
server.listen(port, '127.0.0.1', () => console.log(`Wealth runner on http://127.0.0.1:${port}`));

// a new address needs a restart: ./install.sh
for (const [at, folder] of Object.entries(process.env.WEALTH_RUNNER_PORT ? {} : (readSettings().serve ?? {}))) {
  createPages(join(workspace, folder))
    .on('error', error => console.error(`Port ${at} is not free: ${error.message}`))
    .listen(Number(at), '127.0.0.1', () => console.log(`${folder} on http://127.0.0.1:${at}`));
}
