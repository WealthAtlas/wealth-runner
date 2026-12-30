// Runs one price script: {script, from, to} on stdin, its answer on stdout. Started by script.js, which locks Node down to the network.
import { readFileSync } from 'node:fs';

const { script, from, to } = JSON.parse(readFileSync(0, 'utf8'));
const say = (...x) => console.error(...x); // stdout carries only the answer
const reply = x => process.stdout.write(JSON.stringify(x), () => process.exit(0));
try {
  const exports = {};
  new Function('exports', 'console', `"use strict";\n${script}`)(exports, {
    log: say,
    info: say,
    warn: say,
    error: say,
  });
  if (typeof exports.getPrices === 'function') reply({ ok: await exports.getPrices(from, to) });
  else if (typeof exports.getValue === 'function')
    reply({ ok: { prices: { [to]: await exports.getValue() } } });
  else throw new Error('The script must set exports.getPrices or exports.getValue');
} catch (e) {
  reply({ error: [e?.message ?? String(e), e?.cause?.code].filter(Boolean).join(': ') });
}
