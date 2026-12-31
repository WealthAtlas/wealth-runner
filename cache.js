// Keeps what an address said, for a page that asks for it. The page names it and says for how long: nothing here knows what goes stale.
import { Refused } from './errors.js';

const MOST = 100_000_000; // characters of all that is kept

/** `get` is the call of fetch.js. `cache: {key, ttl, refresh}`, with `ttl` in seconds; without it every request is a call. */
export function createCache(get, { now = Date.now, most = MOST } = {}) {
  const kept = new Map(); // the oldest first
  const asking = new Map(); // so that the same question twice at once is one call
  let size = 0;

  function drop(key) {
    size -= kept.get(key)?.answer.text.length ?? 0;
    kept.delete(key);
  }

  async function ask(key, ttl, request, mine) {
    const answer = await get(request);
    // a refusal must not stay. After a refresh, what an earlier call says late is older than what is kept
    if (answer.status >= 200 && answer.status < 300 && asking.get(key) === mine) {
      drop(key);
      for (const [old, x] of kept) if (now() - x.at >= x.ttl * 1000) drop(old);
      kept.set(key, { at: now(), ttl, answer });
      size += answer.text.length;
      for (const old of kept.keys()) {
        if (size <= most) break;
        drop(old);
      }
    }
    return answer;
  }

  return async ({ cache, ...request }) => {
    if (cache === undefined) return get(request);
    const { key, ttl, refresh = false } = cache ?? {};
    if (typeof key !== 'string' || !key) throw new Refused(400, 'cache.key must be a text');
    if (!Number.isFinite(ttl) || ttl <= 0) throw new Refused(400, 'cache.ttl must be a number of seconds above 0');
    if (typeof refresh !== 'boolean') throw new Refused(400, 'cache.refresh must be true or false');
    if (!refresh) {
      const x = kept.get(key);
      // the shorter of the two: who saved it knows how long it is good for, who asks how old it may be
      if (x && now() - x.at < Math.min(x.ttl, ttl) * 1000) return x.answer;
      if (asking.has(key)) return asking.get(key).answer;
    }
    const mine = {};
    asking.set(key, mine);
    mine.answer = ask(key, ttl, request, mine);
    try {
      return await mine.answer;
    } finally {
      if (asking.get(key) === mine) asking.delete(key);
    }
  };
}
