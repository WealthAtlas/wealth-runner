// Keeps what a page saves, on the disk.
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

/** One folder for each name, such as `backup` or `unit-price/2`. Every save is a new file, so a wrong one takes nothing away. */
export function createStore(home, now = () => new Date()) {
  const folderOf = name => {
    if (!/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(name)) throw new Refused(400, 'A name is of a-z, 0-9 and -, with one / at most');
    return join(home, 'backups', name);
  };
  const namesIn = folder => {
    try {
      return readdirSync(folder).filter(name => name.endsWith('.json'));
    } catch (error) {
      if (error.code === 'ENOENT') return [];
      throw error;
    }
  };
  return {
    save(name, value) {
      const folder = folderOf(name);
      const at = now().toISOString();
      write(folder, `${at.replaceAll(':', '-')}.json`, JSON.stringify(value));
      for (const old of tooOld(namesIn(folder))) rmSync(join(folder, old));
      return { at };
    },
    last(name) {
      const folder = folderOf(name);
      const file = namesIn(folder).sort().at(-1);
      if (!file) throw new Refused(404, `Nothing is saved as ${name}`);
      const at = file.slice(0, -5).replace(/T(\d\d)-(\d\d)-/, 'T$1:$2:');
      return { at, value: JSON.parse(readFileSync(join(folder, file), 'utf8')) };
    },
  };
}
