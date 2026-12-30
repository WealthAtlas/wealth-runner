// Calls an address that a browser doesn't let a page read, and gives back what it said, also when that is an error.
import { Refused } from './errors.js';

const TIMEOUT_MS = 20_000;

/** `{status, headers, text}`. `headers` is a list of pairs: there can be several `set-cookie`. */
export async function call({ url, method = 'GET', headers = {}, body, redirect = 'follow' }, get = fetch) {
  if (typeof url !== 'string' || !/^https?:\/\//.test(url)) throw new Refused(400, 'url must be a web address');
  if (body !== undefined && typeof body !== 'string') throw new Refused(400, 'body must be a text');
  try {
    const answer = await get(url, { method, headers, body, redirect, signal: AbortSignal.timeout(TIMEOUT_MS) });
    return { status: answer.status, headers: [...answer.headers], text: await answer.text() };
  } catch (error) {
    throw new Refused(502, `${URL.parse(url)?.host ?? url} can't be reached: ${error.cause?.code ?? error.message}`);
  }
}
