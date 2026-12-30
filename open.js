// Opens a terminal with Claude Code on a task. A page names the task, never a command or a prompt.
import { Refused } from './errors.js';

const AGAIN_MS = 3000; // a page that asks in a loop must not fill the screen with sessions

/** The folder and the shell command of a task. The one thing a page adds to it is a number. */
export function commandFor(settings, { task, id }) {
  if (typeof task !== 'string' || !Object.hasOwn(settings.tasks, task)) throw new Refused(404, 'No such task');
  const { folder, prompt } = settings.tasks[task];
  const needsId = prompt.includes('{id}');
  if (needsId && !(Number.isSafeInteger(id) && id > 0)) throw new Refused(400, `${task} needs an id`);
  const text = needsId ? prompt.replaceAll('{id}', String(id)) : prompt;
  // Quoted for any shell, fish included: these are the only characters that could end or change the quoting.
  if (/['\\\n\r]/.test(text)) throw new Error(`The prompt of ${task} has a quote, a backslash or a line break`);
  return { title: task, folder, command: `${settings.command} '${text}'` };
}

export function createOpen({ openTerminal, now = Date.now }) {
  let last = -Infinity;
  return async ({ body, settings }) => {
    const launch = commandFor(settings, body);
    if (now() - last < AGAIN_MS) throw new Refused(429, 'Claude was opened a moment ago');
    last = now();
    await openTerminal(launch);
    console.log(`${new Date().toISOString()} opened ${launch.title}`);
    return { opened: true };
  };
}
