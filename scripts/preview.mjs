// Local fallback for a demonstration when the Next.js package cannot be downloaded.
// Uses the same React screens, API, store and worker as the main Next.js app.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildPreview } from './build-preview.mjs';
import { handleApi } from '../lib/http.mjs';
const port = Number(process.env.PORT || 3000);
const output = join(process.cwd(), '.qatt', 'preview');
await buildPreview(output);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) { res.writeHead(403); res.end('Unknown host'); return; }
    if (url.pathname.startsWith('/api/')) {
      const buffers = []; let size = 0;
      for await (const chunk of req) { size += chunk.length; if (size > 100000) { res.writeHead(413); res.end('Too large'); return; } buffers.push(chunk); }
      const request = new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, ...(req.method === 'POST' ? { body: Buffer.concat(buffers) } : {}) });
      const response = await handleApi(request);
      res.writeHead(response.status, Object.fromEntries(response.headers.entries())); res.end(Buffer.from(await response.arrayBuffer())); return;
    }
    const asset = { '/assets/app.js': ['preview-entry.js', 'application/javascript'], '/assets/app.css': ['preview-entry.css', 'text/css'] }[url.pathname];
    if (asset) { res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-store' }); res.end(await readFile(join(output, asset[0]))); return; }
    if (url.pathname === '/favicon.ico') { res.writeHead(204); res.end(); return; }
    const known = url.pathname === '/' || url.pathname === '/projects' || url.pathname === '/runs' || /^\/demo\/(fixed|buggy)\/tasks$/.test(url.pathname);
    res.writeHead(known ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>qatt — QA workspace</title><link rel="stylesheet" href="/assets/app.css"></head><body><div id="root"></div><script defer src="/assets/app.js"></script></body></html>');
  } catch (error) { console.error(error); if (!res.headersSent) res.writeHead(500); res.end('Ошибка локального сервера'); }
});
server.listen(port, '127.0.0.1', () => console.log(`qatt local preview: http://127.0.0.1:${port}`));
