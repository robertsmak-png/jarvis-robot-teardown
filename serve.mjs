// Static file server for the robot teardown page. Usage: node serve.mjs, then open http://localhost:8405
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT) || 8405;
const MIME = {
  html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', css: 'text/css',
  png: 'image/png', svg: 'image/svg+xml', glb: 'model/gltf-binary', wasm: 'application/wasm', wav: 'audio/wav',
};

createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const file = resolve(ROOT, '.' + (url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)));
  let ok = file.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep);
  try { ok = ok && statSync(file).isFile(); } catch { ok = false; }
  if (!ok) { res.writeHead(404).end('not found'); return; }
  res.writeHead(200, { 'Content-Type': MIME[extname(file).slice(1)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  createReadStream(file).pipe(res);
}).listen(PORT, '127.0.0.1', () => console.log(`Robot teardown at http://localhost:${PORT}`));
