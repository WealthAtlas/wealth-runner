// Runs a program for a page and keeps what it said. It takes minutes at times, so the page gets a number and asks for the result:
// a reload of the page loses nothing.
import { randomUUID } from 'node:crypto';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, isAbsolute, join } from 'node:path';
import { Refused } from './errors.js';
import { run } from './process.js';

const AT_ONCE = 8; // of the same program; the rest wait
const KEPT_MS = 3_600_000;
const LONGEST_MS = 600_000;
// launchd gives a bare PATH; these are where programs usually are. This Node first, so that `node` is a new enough one.
const PLACES = [dirname(process.execPath), join(homedir(), '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
// Without `env` from the page a program gets these. Not the rest: an API key there would be billed, or a session joined.
const PASSED = ['HOME', 'USER', 'LOGNAME', 'SHELL', 'LANG', 'TMPDIR'];

function find(name, path) {
  const found = (isAbsolute(name) ? [name] : path.split(delimiter).map(folder => join(folder, name))).find(file => {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  if (!found) throw new Error(`There is no program ${name}. An alias works in a terminal, but not here`);
  return found;
}

/** In an empty folder of its own, without a shell. `{code, stdout, stderr, stopped}`; `stopped` is time, size or ''. */
export async function runProgram({ program, args, input, timeout, env }) {
  const path = [...PLACES, process.env.PATH].filter(Boolean).join(delimiter);
  const usual = Object.fromEntries(PASSED.filter(x => process.env[x]).map(x => [x, process.env[x]]));
  const file = find(program, path);
  const cwd = mkdtempSync(join(tmpdir(), 'wealth-runner-'));
  try {
    return await run(file, args, { input, timeout, env: env ?? { ...usual, PATH: path }, cwd });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

const isText = x => typeof x === 'string' && !x.includes('\0');

function checked({ program, args = [], input = '', timeout, env }) {
  if (!isText(program) || !/^([\w.-]+|\/.+)$/.test(program)) throw new Refused(400, 'program must be a name or a whole path');
  if (!Array.isArray(args) || !args.every(isText)) throw new Refused(400, 'args must be a list of texts');
  if (typeof input !== 'string') throw new Refused(400, 'input must be a text');
  if (!(Number.isSafeInteger(timeout) && timeout > 0 && timeout <= LONGEST_MS)) throw new Refused(400, `timeout must be 1 to ${LONGEST_MS} ms`);
  if (env !== undefined && (typeof env !== 'object' || !env || !Object.values(env).every(isText))) throw new Refused(400, 'env must be an object of texts');
  return { program, args, input, timeout, env };
}

export function createPrograms({ start = runProgram, now = Date.now } = {}) {
  const jobs = new Map();
  const waiting = [];
  const running = new Map(); // how many of each program

  function next() {
    const at = waiting.findIndex(x => (running.get(x.asked.program) ?? 0) < AT_ONCE);
    if (at < 0) return;
    const [{ job, asked }] = waiting.splice(at, 1);
    const count = by => running.set(asked.program, (running.get(asked.program) ?? 0) + by);
    count(1);
    start(asked)
      .then(
        result => Object.assign(job, { state: 'done', ...result }),
        error => Object.assign(job, { state: 'failed', error: error.message })
      )
      .finally(() => {
        job.at = now();
        count(-1);
        next();
      });
  }

  return {
    start(body) {
      const asked = checked(body);
      for (const [id, job] of jobs) if (job.at < now() - KEPT_MS) jobs.delete(id);
      const id = randomUUID();
      const job = { state: 'running' };
      jobs.set(id, job);
      waiting.push({ job, asked });
      next();
      return { job: id };
    },
    /** `state` is running, done (with what `runProgram` gives) or failed (with `error`: it did not start). */
    result(id) {
      const job = jobs.get(id);
      if (!job) throw new Refused(404, 'No such job. The runner was started again, or it is over an hour old');
      const { at, ...said } = job;
      return said;
    },
  };
}
