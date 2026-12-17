// Small order server for the pitch: serves the built shop and keeps orders in one JSON file.
// No dependencies, only Node's standard library.
//
//   PORT            port to listen on (default 8080)
//   DATA_DIR        where orders.json lives (default ./data)
//   ADMIN_PASSWORD  needed to list, change or delete orders; without it the admin API is open
//
// API (all JSON):
//   GET    /api/health                 → { ok: true }
//   POST   /api/orders                 a customer places an order (public)
//   GET    /api/orders                 all orders, newest first (admin)
//   PUT    /api/orders/:number         create or replace one order, used for the demo orders (admin)
//   PATCH  /api/orders/:number         change fields, e.g. { status: "done" } (admin)
//   DELETE /api/orders/:number         (admin)
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const HERE = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8080);
const DIST = resolve(process.env.DIST_DIR ?? join(HERE, '..', 'dist'));
const DATA = resolve(process.env.DATA_DIR ?? join(HERE, '..', 'data'));
const FILE = join(DATA, 'orders.json');
const PASSWORD = process.env.ADMIN_PASSWORD ?? '';
// Uploaded photos travel inside the order as data URLs, so orders can be a few MB.
const MAX_BODY = 25 * 1024 * 1024;
const MAX_ORDERS = 1000;
const NUMBER = /^PL-\d{4}-\d{4}$/;
const STATUSES = new Set(['new', 'plotting', 'done']);

// --- Storage: everything in memory, written to disk after each change. ---
mkdirSync(DATA, { recursive: true });
let orders = [];
if (existsSync(FILE)) {
  orders = JSON.parse(readFileSync(FILE, 'utf8'));
  if (!Array.isArray(orders)) throw new Error(`${FILE} does not hold a list of orders`);
}
function persist() {
  // Write a temp file and rename it, so a crash never leaves half a file behind.
  writeFileSync(FILE + '.tmp', JSON.stringify(orders));
  renameSync(FILE + '.tmp', FILE);
}
const sorted = () => [...orders].sort((a, b) => b.placedAt - a.placedAt);
const isOrder = (o) => o && typeof o === 'object' && NUMBER.test(o.number) && typeof o.placedAt === 'number' && o.customer && Array.isArray(o.items);

// --- HTTP helpers. ---
function send(res, status, body, headers = {}) {
  const data = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(data);
}
function readJson(req) {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(Object.assign(new Error('Order too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        ok(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        fail(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', fail);
  });
}
function isAdmin(req) {
  if (!PASSWORD) return true;
  const given = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''));
  const want = Buffer.from(PASSWORD);
  return given.length === want.length && timingSafeEqual(given, want);
}

async function api(req, res, path) {
  if (path === '/api/health') return send(res, 200, { ok: true });

  if (path === '/api/orders') {
    if (req.method === 'POST') {
      const order = await readJson(req);
      if (!isOrder(order)) return send(res, 400, { error: 'Not an order' });
      if (orders.some((o) => o.number === order.number)) return send(res, 409, { error: 'Order number already used' });
      if (orders.length >= MAX_ORDERS) return send(res, 507, { error: 'Order store is full' });
      // A customer can't mark their own order as done or as a demo.
      orders.push({ ...order, status: 'new', demo: undefined, receivedAt: Date.now() });
      persist();
      return send(res, 201, { number: order.number });
    }
    if (req.method === 'GET') {
      if (!isAdmin(req)) return send(res, 401, { error: 'Password needed' });
      return send(res, 200, sorted());
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  const m = path.match(/^\/api\/orders\/([^/]+)$/);
  if (m) {
    const number = decodeURIComponent(m[1]);
    if (!isAdmin(req)) return send(res, 401, { error: 'Password needed' });
    const i = orders.findIndex((o) => o.number === number);
    if (req.method === 'PUT') {
      const order = await readJson(req);
      if (!isOrder(order) || order.number !== number) return send(res, 400, { error: 'Not an order' });
      if (i >= 0) orders[i] = order;
      else orders.push(order);
      persist();
      return send(res, 200, order);
    }
    if (i < 0) return send(res, 404, { error: 'No such order' });
    if (req.method === 'PATCH') {
      const patch = await readJson(req);
      if (patch.status !== undefined && !STATUSES.has(patch.status)) return send(res, 400, { error: 'Unknown status' });
      orders[i] = { ...orders[i], ...patch, number };
      persist();
      return send(res, 200, orders[i]);
    }
    if (req.method === 'DELETE') {
      orders.splice(i, 1);
      persist();
      return send(res, 204);
    }
    return send(res, 405, { error: 'Method not allowed' });
  }

  return send(res, 404, { error: 'Not found' });
}

// --- Static files: the built shop. ---
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.stl': 'model/stl',
  '.webmanifest': 'application/manifest+json',
};
const COMPRESS = new Set(['.html', '.js', '.css', '.svg', '.json']);
const gzCache = new Map();

function serveFile(req, res, path) {
  let file = normalize(join(DIST, decodeURIComponent(path)));
  if (file !== DIST && !file.startsWith(DIST + sep)) return send(res, 403, { error: 'Forbidden' });
  let st = existsSync(file) ? statSync(file) : null;
  if (st?.isDirectory()) {
    file = join(file, 'index.html');
    st = existsSync(file) ? statSync(file) : null;
  }
  if (!st) {
    // The shop uses #/ routes, so anything unknown is a missing file, not a page.
    res.writeHead(404, { 'content-type': 'text/plain' });
    return res.end('Not found');
  }
  const ext = extname(file);
  const headers = {
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    // Vite puts a content hash in every asset name, so those never change; index.html must.
    'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    'x-content-type-options': 'nosniff',
  };
  if (COMPRESS.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
    let gz = gzCache.get(file);
    if (!gz || gz.mtime !== st.mtimeMs) {
      gz = { mtime: st.mtimeMs, data: gzipSync(readFileSync(file)) };
      gzCache.set(file, gz);
    }
    res.writeHead(200, { ...headers, 'content-encoding': 'gzip', 'content-length': gz.data.length, vary: 'accept-encoding' });
    return res.end(req.method === 'HEAD' ? undefined : gz.data);
  }
  res.writeHead(200, { ...headers, 'content-length': st.size });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  try {
    if (path.startsWith('/api/')) return await api(req, res, path);
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
    serveFile(req, res, path);
  } catch (err) {
    if (!res.headersSent) send(res, err.status ?? 500, { error: err.status ? err.message : 'Server error' });
    if (!err.status) console.error(err);
  }
});

server.listen(PORT, () => {
  console.log(`plotter shop on http://localhost:${PORT} · ${orders.length} orders in ${FILE}`);
  if (!PASSWORD) console.warn('ADMIN_PASSWORD is not set: anyone can read and change orders.');
});
// Writes are synchronous, so nothing is lost by stopping right away (docker stop sends SIGTERM).
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
