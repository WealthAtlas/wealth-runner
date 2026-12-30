// Yahoo Finance, as it answers: the page reads the figures. Not an official API. Five addresses and no other: this is not a proxy.
import { Refused } from './errors.js';

const HOST = 'https://query1.finance.yahoo.com';
const HEADERS = { 'User-Agent': 'Mozilla/5.0' }; // a longer one, as a browser sends, got 429 on 30 December 2026
const TIMEOUT_MS = 20_000;
const MODULES = [
  'price',
  'summaryDetail',
  'defaultKeyStatistics',
  'financialData',
  'assetProfile',
  'calendarEvents',
];

const whole = (x, most) => Number.isSafeInteger(x) && x >= 0 && x <= most;
const symbolOf = ({ symbol }) => {
  if (typeof symbol !== 'string' || !/^[\w.^=&-]{1,30}$/.test(symbol)) throw new Refused(400, 'No such symbol');
  return encodeURIComponent(symbol);
};

/** What each call asks of Yahoo. `crumb`: it needs the session token. */
const CALLS = {
  /** Daily closes with splits and dividends. `from` and `to` are seconds. */
  chart(x) {
    if (!whole(x.from, 1e11) || !whole(x.to, 1e11)) throw new Refused(400, 'from and to must be seconds');
    const query = { period1: x.from, period2: x.to, interval: '1d', events: 'div,split' };
    return { path: `/v8/finance/chart/${symbolOf(x)}`, query };
  },
  /** The figures of one company or fund. */
  summary: x => ({
    path: `/v10/finance/quoteSummary/${symbolOf(x)}`,
    query: { modules: MODULES.join(',') },
    crumb: true,
  }),
  /** What `summary` lacks or has in pence: the next results, the price to book of London. Many at once. */
  quote(x) {
    if (!Array.isArray(x.symbols) || !x.symbols.length || x.symbols.length > 100) throw new Refused(400, 'Send 1 to 100 symbols');
    x.symbols.forEach(symbol => symbolOf({ symbol }));
    return { path: '/v7/finance/quote', query: { symbols: x.symbols.join(','), formatted: 'false' }, crumb: true };
  },
  /** Stocks by name, symbol or ISIN. */
  search(x) {
    if (typeof x.text !== 'string' || !x.text.trim() || x.text.length > 100) throw new Refused(400, 'Nothing to search');
    return { path: '/v1/finance/search', query: { q: x.text, quotesCount: 20, newsCount: 0 } };
  },
  /** Stocks that pass filters: `query` is Yahoo's own tree of operators. */
  screen(x) {
    if (typeof x.query !== 'object' || !x.query) throw new Refused(400, 'No query');
    if (!whole(x.offset, 1e5) || !whole(x.size, 250)) throw new Refused(400, 'offset or size is wrong');
    const body = {
      offset: x.offset,
      size: x.size,
      sortField: 'intradaymarketcap',
      sortType: 'DESC',
      quoteType: 'EQUITY',
      userId: '',
      userIdType: 'guid',
      query: x.query,
    };
    return { path: '/v1/finance/screener', query: { lang: 'en-US', region: 'US' }, crumb: true, body };
  },
};

export function createYahoo(get = fetch) {
  let session; // a promise, so that questions side by side share one

  async function newSession() {
    const options = { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'manual' };
    const first = await get('https://fc.yahoo.com', options); // answers 404, with the cookie
    const cookie = first.headers.getSetCookie().map(x => x.split(';')[0]).join('; ');
    const second = await get(`${HOST}/v1/test/getcrumb`, { ...options, headers: { ...HEADERS, cookie } });
    const crumb = await second.text();
    if (!second.ok || !crumb || crumb.length > 40) throw new Refused(502, `Yahoo gave no session (${second.status})`);
    return { cookie, crumb };
  }

  async function send({ path, query, crumb, body }) {
    const headers = { ...HEADERS };
    if (crumb) {
      session ??= newSession().catch(error => {
        session = undefined;
        throw error;
      });
      const now = await session;
      headers.cookie = now.cookie;
      query = { ...query, crumb: now.crumb };
    }
    if (body) headers['Content-Type'] = 'application/json';
    return get(`${HOST}${path}?${new URLSearchParams(query)}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  return async asked => {
    if (!Object.hasOwn(CALLS, asked.call)) throw new Refused(400, `There is: ${Object.keys(CALLS).join(', ')}`);
    const wanted = CALLS[asked.call](asked);
    try {
      let answer = await send(wanted);
      if (answer.status === 401 && wanted.crumb) {
        session = undefined; // it ran out
        answer = await send(wanted);
      }
      if (answer.status === 404) throw new Refused(404, 'Yahoo does not know it');
      if (!answer.ok) throw new Refused(502, `Yahoo answered ${answer.status}`);
      return await answer.json();
    } catch (error) {
      if (error instanceof Refused) throw error;
      throw new Refused(502, `Yahoo can't be reached: ${error.cause?.code ?? error.message}`);
    }
  };
}
