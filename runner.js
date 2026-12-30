// The web server: which page asks, what it may ask, and which job answers. The jobs are in the other files.
import { createServer } from 'node:http';
import { Refused } from './errors.js';

const KB = 1024;
const MB = 1024 * KB;

/**
 * Method and path of each job: what a page's `may` must have for it, the most it may send, and what does it.
 * `run` gets the page's name, the body, the rest of the path, and the settings.
 */
export function routes({ open, yahoo, script, ask, backup, unitPrice }) {
  return {
    'POST /open': { may: ({ task }) => `open ${task}`, most: KB, run: x => open(x) },
    'POST /yahoo': { may: 'yahoo', most: 20 * KB, run: x => yahoo(x.body) },
    'POST /script': { may: 'script', most: 200 * KB, run: x => script(x.body) },
    'POST /ask': { may: 'ask', most: MB, run: x => ask.start(x.body, x.settings) },
    'GET /ask': { may: 'ask', run: x => ask.answer(x.rest) },
    'POST /backup': { may: 'backup', most: 100 * MB, run: x => backup.save(x.page, x.body) },
    'GET /backup': { may: 'backup', run: x => backup.last(x.page) },
    'POST /unit-price': { may: 'write unit-price', most: KB, run: x => unitPrice.save(x.body) },
    'GET /unit-price': { may: 'read unit-price', run: x => unitPrice.read(x.rest) },
  };
}

/** `readSettings` is called for every request, so a change needs no restart. */
export function createRunner({ readSettings, jobs }) {
  const known = routes(jobs);

  async function answer(request, page, may, settings) {
    const [, first = '', ...others] = request.url.split('/');
    const rest = others.join('/');
    const route = Object.hasOwn(known, `${request.method} /${first}`) && known[`${request.method} /${first}`];
    if (!route || (request.method === 'POST' && rest)) throw new Refused(404, 'No such job');
    const body = request.method === 'POST' ? await readJson(request, route.most) : {};
    const needed = typeof route.may === 'function' ? route.may(body) : route.may;
    if (!may.includes(needed)) throw new Refused(403, `${page} may not ask for this`);
    return route.run({ page, body, rest, settings });
  }

  return createServer(async (request, response) => {
    const send = (status, body) => {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(body && JSON.stringify(body));
    };
    try {
      const settings = readSettings();
      const { host = '', origin } = request.headers;
      const [page, { may } = {}] =
        Object.entries(settings.pages).find(([, { origins }]) => origins.includes(origin)) ?? [];
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || !page) {
        throw new Refused(403, 'This page may not use the runner');
      }
      response.setHeader('Vary', 'Origin');
      response.setHeader('Access-Control-Allow-Origin', origin);
      if (request.method === 'OPTIONS') {
        response.setHeader('Access-Control-Allow-Methods', 'GET, POST');
        response.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        response.setHeader('Access-Control-Allow-Private-Network', 'true'); // Chrome asks, from a public page
        return send(204);
      }
      send(200, await answer(request, page, may, settings));
    } catch (error) {
      if (!(error instanceof Refused)) console.error(new Date().toISOString(), request.url, error);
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
