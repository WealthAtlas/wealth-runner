// Opens a terminal in a folder and runs a command there, in the user's own shell with its aliases and functions.
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const CMUX = '/Applications/cmux.app/Contents/Resources/bin/cmux';

/** A new cmux workspace. When cmux is not running or refuses, a Terminal window. */
export async function openTerminal({ title, folder, command }) {
  try {
    const place = ['--name', title, '--cwd', folder, '--focus', 'true'];
    await run(CMUX, ['new-workspace', ...place, '--command', command], { timeout: 10_000 });
  } catch (error) {
    console.error(`cmux did not open it, Terminal will: ${error.message}`);
    return openInTerminal({ folder, command });
  }
  await run('/usr/bin/open', ['-a', 'cmux']); // to the front
}

const quote = text => `'${text.replaceAll("'", `'\\''`)}'`;

/** What Terminal runs. It deletes itself first. */
export function terminalScript({ folder, command }, shell = userInfo().shell) {
  return `#!/bin/sh
rm -rf "$(dirname "$0")"
cd ${quote(folder)} || exit 1
exec ${quote(shell)} -i -l -c ${quote(command)}
`;
}

async function openInTerminal(launch) {
  const file = join(mkdtempSync(join(tmpdir(), 'claude-launcher-')), 'claude.command');
  writeFileSync(file, terminalScript(launch), { mode: 0o700 });
  await run('/usr/bin/open', ['-a', 'Terminal', file]);
}
