// Sundown Resort multiplayer server: a WebSocket relay for live island visits (room logic in rooms.mjs).
// Also serves the built game from ../dist if it exists, so one process can host everything.
//   npm run server            (PORT=8787 by default; the game connects to ws://<host>:8787)
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Rooms, MAX_MSG_BYTES } from './rooms.mjs';

const PORT = Number(process.env.PORT) || 8787;
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.png': 'image/png', '.hdr': 'application/octet-stream', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };

const http = createServer(async (req, res) => {
  if (req.url === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
  // Static files from dist/ (no directory traversal: normalize and keep inside DIST).
  let path;
  try { path = normalize(decodeURIComponent((req.url ?? '/').split('?')[0])).replace(/^(\.\.[/\\])+/, ''); } catch { res.writeHead(400); return res.end(); }
  let file = join(DIST, path === '/' || path === '\\' ? 'index.html' : path);
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found (run "npm run build" to serve the game from this server, or use "npm run dev").');
  }
});

const rooms = new Rooms();
const sockets = new Map(); // id -> ws
let nextId = 1;
const wss = new WebSocketServer({ server: http, maxPayload: MAX_MSG_BYTES });

function deliver(out) {
  for (const { to, msg } of out) {
    const data = JSON.stringify(msg);
    for (const id of to) { const ws = sockets.get(id); if (ws && ws.readyState === 1) ws.send(data); }
  }
}

wss.on('connection', (ws) => {
  const id = `p${nextId++}`;
  sockets.set(id, ws);
  let budget = 40, last = Date.now(); // ~40 messages/s burst, refilling continuously
  ws.on('message', (raw) => {
    const now = Date.now();
    budget = Math.min(40, budget + ((now - last) / 1000) * 30);
    last = now;
    if (--budget < 0) return; // flood: drop
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    deliver(rooms.handle(id, msg));
  });
  ws.on('close', () => { sockets.delete(id); deliver(rooms.leave(id)); });
  ws.on('error', () => ws.close());
});

http.listen(PORT, () => console.log(`Sundown Resort server on http://localhost:${PORT} (ws on the same port)`));
