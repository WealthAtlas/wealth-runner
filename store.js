// What the runner keeps on disk for the pages: backups, and the last unit price of each basket.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Refused } from './errors.js';

const LATEST = 10;
const DAYS = 30;

function write(folder, name, text) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const part = join(folder, `${name}.part`);
  writeFileSync(part, text, { mode: 0o600 });
  renameSync(part, join(folder, name)); // whole or not at all
}

/** Of names that start with a moment, oldest first: the latest ones, and the last of each day. The rest can go. */
export function tooOld(names) {
  const newest = [...names].sort().reverse();
  const days = new Set();
  return newest.filter((name, i) => {
    const day = name.slice(0, 10);
    const lastOfDay = !days.has(day);
    days.add(day);
    return i >= LATEST && !(lastOfDay && days.size <= DAYS);
  });
}

/** One folder for each page. The page decides when; the runner decides where and how many. */
export function createBackup(home, now = () => new Date()) {
  const folderOf = page => join(home, 'backups', page);
  const namesIn = folder => {
    try {
      return readdirSync(folder).filter(name => name.endsWith('.json'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  };
  return {
    save(page, body) {
      if (!Object.keys(body).length) throw new Refused(400, 'An empty backup is not kept');
      const folder = folderOf(page);
      const at = now().toISOString();
      write(folder, `${at.replaceAll(':', '-')}.json`, JSON.stringify(body));
      for (const name of tooOld(namesIn(folder))) rmSync(join(folder, name));
      return { at };
    },
    /** The last one, or `{at: null}`. */
    last(page) {
      const name = namesIn(folderOf(page)).sort().at(-1);
      if (!name) return { at: null };
      const at = name.slice(0, -5).replace(/T(\d\d)-(\d\d)-/, 'T$1:$2:');
      return { at, backup: JSON.parse(readFileSync(join(folderOf(page), name), 'utf8')) };
    },
  };
}

/** For Wealth Atlas, also when Stock Baskets is closed: so each price has its day. */
export function createUnitPrice(home) {
  const read = () => {
    try {
      return JSON.parse(readFileSync(join(home, 'unit-prices.json'), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return {};
      throw error;
    }
  };
  return {
    save({ basket, price, currency, as_of }) {
      const right =
        Number.isSafeInteger(basket) &&
        basket > 0 &&
        Number.isFinite(price) &&
        price > 0 &&
        /^[A-Z]{3}$/.test(currency) &&
        /^\d{4}-\d{2}-\d{2}$/.test(as_of);
      if (!right) throw new Refused(400, 'Send basket, price, currency and as_of');
      write(home, 'unit-prices.json', JSON.stringify({ ...read(), [basket]: { price, currency, as_of } }));
      return { saved: true };
    },
    read(basket) {
      const all = read();
      if (!Object.hasOwn(all, basket)) throw new Refused(404, 'There is no price of this basket');
      return all[basket];
    },
  };
}
