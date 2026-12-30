// Serves the built pages of an app that has no server of its own. Each address has one folder, from the settings.
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';

const TYPES = {
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

/** The file in the folder, or the app's first page for an address that the app itself knows. Null: there is none. */
function fileFor(folder, url) {
  const find = path => {
    try {
      const file = realpathSync(join(folder, path));
      return file.startsWith(realpathSync(folder) + sep) && statSync(file).isFile() ? file : null;
    } catch {
      return null;
    }
  };
  let path;
  try {
    path = decodeURIComponent(new URL(url, 'http://x').pathname);
  } catch {
    return null;
  }
  return find(path) ?? (path.startsWith('/assets/') ? null : find('index.html'));
}

export function createPages(folder) {
  return createServer((request, response) => {
    const end = (status, text) => response.writeHead(status, { 'Content-Type': 'text/plain' }).end(text);
    // only under this name: a browser keeps an app's data by address, and another site must not get in through its own name
    if (!/^127\.0\.0\.1(:\d+)?$/.test(request.headers.host ?? '')) return end(403, 'Use http://127.0.0.1');
    if (request.method !== 'GET' && request.method !== 'HEAD') return end(405, 'Only GET');
    const file = fileFor(folder, request.url);
    if (!file) return end(404, 'There is no such file. Are the pages built?');
    const built = file.includes(`${sep}assets${sep}`); // the name changes with the content
    response.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': built ? 'public, max-age=31536000, immutable' : 'no-cache',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') return response.end();
    createReadStream(file)
      .on('error', () => response.destroy())
      .pipe(response);
  });
}
