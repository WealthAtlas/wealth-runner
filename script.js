// Runs a price script, JavaScript that the user or Claude wrote, in its own Node process. It may use the network and nothing else:
// no files, no other programs, nothing of this service. What it answers is checked by the page, which knows the basket.
import { fileURLToPath } from 'node:url';
import { Refused } from './errors.js';
import { run } from './process.js';

const CHILD = fileURLToPath(new URL('script-child.mjs', import.meta.url));
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** `{ok: what the script gave}`, or `{error}` for the user. */
export async function runScript({ script, from, to }, timeout = 120_000) {
  if (typeof script !== 'string' || !DAY.test(from) || !DAY.test(to)) throw new Refused(400, 'Send script, from and to');
  const args = ['--permission', '--allow-net', `--allow-fs-read=${CHILD}`, CHILD];
  const input = JSON.stringify({ script, from, to });
  const { stdout, stderr, stopped } = await run(process.execPath, args, { input, timeout, env: {}, cwd: '/' });
  if (stopped === 'time') return { error: `The script did not finish in ${timeout / 1000} seconds` };
  if (stopped) return { error: 'The script gave too much' };
  try {
    return JSON.parse(stdout);
  } catch {
    return { error: `The script stopped without an answer. ${stderr.trim().slice(-300)}` };
  }
}
