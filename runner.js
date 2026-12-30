// The web server: who asks, whether they may, and which job answers. The jobs are in the other files.
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { Refused } from './errors.js';

const MB = 1024 * 1024;

/** `run` gets the body and the rest of the path. All of these need the code. */
export const routes = ({ programs, call, open, store }) => ({
  'GET /check': { run: () => ({ ok: true }) },
  'POST /run': { run: body => programs.start(body) },
  'GET /run': { run: (_, rest) => programs.result(rest) },
  'POST /fetch': { run: body => call(body) },
  'POST /open': { run: body => open(body) },
  'POST /store': { most: 100 * MB, run: (body, rest) => store.save(rest, body) },
  'GET /store': { run: (_, rest) => store.last(rest) },
});

/** What a page without the code can do: read some of what is saved, and open what is written in the settings. */
export const guestRoutes = ({ open, store }, guests) => ({
  'GET /store': {
    run(_, rest) {
      if (!guests.read.some(start => rest.startsWith(start))) throw new Refused(403, 'This page may not read that');
      return store.last(rest);
    },
  },
  'POST /open': {
    run({ task }) {
      if (typeof task !== 'string' || !Object.hasOwn(guests.open, task)) throw new Refused(403, 'This page may not open that');
      return open({ title: task, ...guests.open[task] });
    },
  },
});

const digest = text => createHash('sha256').update(text).digest();

/** `readSettings` is called for every request, so a change needs no restart. */
export function createRunner({ readSettings, code, jobs }) {
  const right = digest(`Bearer ${code}`);

  async function answer(request, known) {
    const [, first = '', ...others] = request.url.split('/');
    const name = `${request.method} /${first}`;
    if (!Object.hasOwn(known, name)) throw new Refused(404, 'No such job');
    const { run, most = MB } = known[name];
    return run(request.method === 'POST' ? await readJson(request, most) : {}, others.join('/'));
  }

  return createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(body && JSON.stringify(body));
    };
    try {
      const { origins, guests } = readSettings();
      const { host = '', origin, authorization = '' } = request.headers;
      const known = origins.includes(origin);
      const guest = guests.origins.includes(origin);
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || !(known || guest)) {
        throw new Refused(403, 'This page may not use the runner');
      }
      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Origin', origin);
      if (request.method === 'OPTIONS') {
        response.setHeader('Access-Control-Allow-Methods', 'GET, POST');
        response.setHeader('Access-Control-Allow-Headers', known ? 'Content-Type, Authorization' : 'Content-Type');
        response.setHeader('Access-Control-Allow-Private-Network', 'true'); // Chrome asks, from a public page
        return send(204);
      }
      // two apps can share an origin: the one that sends no code is the guest
      const full = known && (authorization !== '' || !guest);
      // a program can write any origin, so this is what counts
      if (full && !timingSafeEqual(digest(authorization), right)) throw new Refused(401, 'The code of the runner is missing or wrong');
      send(200, await answer(request, full ? routes(jobs) : guestRoutes(jobs, guests)));
    } catch (error) {
      if (!(error instanceof Refused)) console.error(new Date().toISOString(), request.method, request.url, error);
      send(error.status ?? 500, { error: error.message });
    }
  });
}

async function readJson(request, most) {
  // A page can't send JSON to another origin without asking first (the OPTIONS above).
  if (!request.headers['content-type']?.startsWith('application/json')) throw new Refused(415, 'Send JSON');
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size > most) throw new Refused(413, 'Too long');
    parts.push(part);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new Refused(400, 'Not JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new Refused(400, 'Send an object');
  return body;
}
