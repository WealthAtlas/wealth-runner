// What a page may ask for: a task by its name, never a command or a prompt. The rest comes from settings.json.
import { createServer } from 'node:http';

const MAX_BODY = 1000;
const AGAIN_MS = 3000; // a page that asks in a loop must not fill the screen with sessions

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** The folder and the shell command of a task. The one thing a page adds to it is a number. */
export function commandFor(settings, { task, id } = {}) {
  if (typeof task !== 'string' || !Object.hasOwn(settings.tasks, task)) {
    throw new Refused(404, 'No such task');
  }
  const { folder, prompt } = settings.tasks[task];
  const needsId = prompt.includes('{id}');
  if (needsId && !(Number.isSafeInteger(id) && id > 0)) throw new Refused(400, `${task} needs an id`);
  const text = needsId ? prompt.replaceAll('{id}', String(id)) : prompt;
  // Quoted for any shell, fish included: these are the only characters that could end or change the quoting.
  if (/['\\\n\r]/.test(text)) throw new Refused(500, `The prompt of ${task} has a quote, a backslash or a line break`);
  return { title: task, folder, command: `${settings.command} '${text}'` };
}

/** `readSettings` is called for every request, so a change needs no restart. `open` starts the terminal. */
export function createLauncher({ readSettings, open, now = Date.now }) {
  let last = -Infinity;

  async function answer(request, settings) {
    if (request.method !== 'POST' || request.url !== '/open') throw new Refused(404, 'Only POST /open');
    // A page can't send JSON to another origin without asking first (the OPTIONS below).
    if (!request.headers['content-type']?.startsWith('application/json')) throw new Refused(415, 'Send JSON');
    const launch = commandFor(settings, await readJson(request));
    if (now() - last < AGAIN_MS) throw new Refused(429, 'Claude was opened a moment ago');
    last = now();
    await open(launch);
    console.log(`${new Date().toISOString()} opened ${launch.title}`);
  }

  return createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(body && JSON.stringify(body));
    };
    try {
      const settings = readSettings();
      const { host = '', origin } = request.headers;
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || !settings.origins.includes(origin)) {
        throw new Refused(403, 'This page may not open Claude');
      }
      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Origin', origin);
      if (request.method === 'OPTIONS') {
        response.setHeader('Access-Control-Allow-Methods', 'POST');
        response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        response.setHeader('Access-Control-Allow-Private-Network', 'true'); // Chrome asks, from a public page
        return send(204);
      }
      await answer(request, settings);
      send(200, { opened: true });
    } catch (error) {
      if (!(error instanceof Refused)) console.error(new Date().toISOString(), error);
      send(error.status ?? 500, { error: error.message });
    }
  });
}

async function readJson(request) {
  let body = '';
  for await (const part of request) {
    body += part;
    if (body.length > MAX_BODY) throw new Refused(413, 'Too long');
  }
  try {
    return JSON.parse(body) ?? undefined;
  } catch {
    throw new Refused(400, 'Not JSON');
  }
}
