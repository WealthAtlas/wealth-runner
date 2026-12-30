// Opens a terminal in a folder on a command.
import { Refused } from './errors.js';

const AGAIN_MS = 3000; // a page that asks in a loop must not fill the screen with terminals

export function createOpen({ openTerminal, now = Date.now }) {
  let last = -Infinity;
  return async ({ title, folder, command }) => {
    for (const x of [title, folder, command])
      if (typeof x !== 'string' || !x.trim() || /[\0\r\n]/.test(x)) throw new Refused(400, 'Send title, folder and command, each of one line');
    if (now() - last < AGAIN_MS) throw new Refused(429, 'A terminal was opened a moment ago');
    last = now();
    await openTerminal({ title, folder, command });
    return { opened: true };
  };
}
