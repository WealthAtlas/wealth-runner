import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLauncher } from './launcher.js';
import { openTerminal } from './terminal.js';

const here = dirname(fileURLToPath(import.meta.url));
const workspace = dirname(here); // the repos are cloned side by side
const file = process.env.CLAUDE_LAUNCHER_SETTINGS ?? join(here, 'settings.json');
const port = Number(process.env.CLAUDE_LAUNCHER_PORT ?? 8771);

const server = createLauncher({
  readSettings: () => JSON.parse(readFileSync(file, 'utf8')),
  open: launch => {
    const folder = join(workspace, launch.folder);
    if (!existsSync(folder)) throw new Error(`There is no folder ${folder}`);
    return openTerminal({ ...launch, folder });
  },
});
server.listen(port, '127.0.0.1', () => console.log(`Claude launcher on http://127.0.0.1:${port}`));
