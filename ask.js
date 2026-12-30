// Asks Claude one question through the Claude Code CLI, on the user's subscription.
// Locked down: web search is its only tool, no settings, hooks, plugins or MCP servers, no saved session, in an empty folder.
import { randomUUID } from 'node:crypto';
import { accessSync, constants, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { Refused } from './errors.js';
import { run } from './process.js';

const AT_ONCE = 8;
const AN_HOUR = 100; // a scan of a basket asks about 25
const HOUR_MS = 3_600_000;
const TIMEOUT_MS = 300_000;
const MAX_TURNS = 10; // searches and thinking per question
// Not passed on: the key would bill the API instead of the subscription; the others belong to a session this was started from.
const DROP = ['ANTHROPIC_API_KEY', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CONFIG_DIR'];
// launchd gives a bare PATH; these are where claude and its wrappers usually are.
const PLACES = [join(homedir(), '.local/bin'), join(homedir(), '.claude/local'), '/opt/homebrew/bin', '/usr/local/bin'];

/** The arguments of the CLI for a question. Everything from the page is checked, or a value of its own flag. */
export function argumentsFor({ prompt, system, schema, search, model, effort }) {
  if (typeof prompt !== 'string' || !prompt || typeof system !== 'string') throw new Refused(400, 'Send prompt and system');
  if (typeof schema !== 'object' || !schema) throw new Refused(400, 'Send the schema of the answer');
  if (typeof model !== 'string' || !/^[A-Za-z0-9][\w.[\]-]*$/.test(model)) throw new Refused(400, 'No such model');
  if (!['low', 'medium', 'high', 'xhigh', 'max'].includes(effort)) throw new Refused(400, 'No such effort');
  const tools = search === true ? 'WebSearch' : '';
  return [
    ...['-p', '--output-format', 'json', '--model', model, '--effort', effort],
    `--system-prompt=${system}`, // with "=", so that a text that starts with a dash stays a value
    ...['--json-schema', JSON.stringify(schema), '--tools', tools],
    ...(tools ? ['--allowedTools', tools] : []),
    ...['--permission-mode', 'dontAsk', '--setting-sources', '', '--strict-mcp-config'],
    ...['--no-session-persistence', '--max-turns', String(MAX_TURNS)],
  ];
}

/** `{answer, searches}`: the answer in the shape of the schema, and how many web searches it took. */
export async function askClaude(question, command, timeout = TIMEOUT_MS) {
  const args = argumentsFor(question);
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !DROP.includes(name)));
  env.PATH = [env.PATH, ...PLACES].filter(Boolean).join(delimiter);
  const [name, ...own] = command.trim().split(/\s+/);
  const program = find(name, env.PATH);
  const cwd = mkdtempSync(join(tmpdir(), 'wealth-runner-claude-'));
  try {
    const got = await run(program, [...own, ...args], { input: question.prompt, timeout, env, cwd });
    if (got.stopped) throw new Error(`Claude took longer than ${timeout / 1000} seconds`);
    let said;
    try {
      said = JSON.parse(got.stdout);
    } catch {
      throw new Error(`Claude failed: ${(got.stderr || got.stdout).trim().slice(-300)}`);
    }
    if (got.code || said.is_error) {
      throw new Error(`Claude failed: ${String(said.result || got.stderr).trim().slice(-300)}`);
    }
    const answer = said.structured_output;
    if (typeof answer !== 'object' || !answer) throw new Error("Claude's answer was not in the shape asked for");
    // The CLI searches through a helper model: only its own count per model has those.
    const searches = Object.values(said.modelUsage ?? {}).reduce((sum, x) => sum + (x.webSearchRequests || 0), 0);
    return { answer, searches };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

function find(name, path) {
  const found = (name.includes('/') ? [name] : path.split(delimiter).map(folder => join(folder, name))).find(file => {
    try {
      accessSync(file, constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  if (!found) throw new Error(`There is no program ${name}. An alias works for opening a terminal, but not here`);
  return found;
}

/** A question takes minutes, so the page gets a job number and asks for its answer. An answer waits an hour. */
export function createAsk({ claude = askClaude, now = Date.now } = {}) {
  const jobs = new Map();
  const waiting = [];
  let running = 0;
  let started = []; // when, in the last hour

  function next() {
    if (running >= AT_ONCE || !waiting.length) return;
    const { job, question, command } = waiting.shift();
    running++;
    claude(question, command)
      .then(
        result => Object.assign(job, { state: 'done', ...result }),
        error => {
          console.error(new Date().toISOString(), 'ask:', error.message);
          Object.assign(job, { state: 'failed', error: error.message });
        }
      )
      .finally(() => {
        job.at = now();
        running--;
        next();
      });
  }

  return {
    start(question, { command }) {
      argumentsFor(question); // a question that can't be asked is told now
      const hourAgo = now() - HOUR_MS;
      for (const [id, job] of jobs) if (job.at < hourAgo) jobs.delete(id);
      started = started.filter(at => at > hourAgo);
      if (started.length >= AN_HOUR) throw new Refused(429, `Claude was asked ${AN_HOUR} times in the last hour`);
      started.push(now());
      const id = randomUUID();
      const job = { state: 'running' };
      jobs.set(id, job);
      waiting.push({ job, question, command });
      next();
      return { job: id };
    },
    /** `state` is running, done (with `answer` and `searches`) or failed (with `error`). */
    answer(id) {
      const job = jobs.get(id);
      if (!job) throw new Refused(404, 'No such question. The runner was started again, or it is over an hour old');
      const { at, ...said } = job;
      return said;
    },
  };
}
