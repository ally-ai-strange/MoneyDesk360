// Minimal Express-compatible router so the real MoneyDesk API runs inside the phone app (no server).
function compile(pattern, prefix) {
  if (pattern === '*') return { re: /^.*$/, keys: [] };
  const keys = [];
  const src = pattern.replace(/\/$/, '').replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; });
  return { re: new RegExp('^' + src + (prefix ? '(?:/.*)?$' : '/?$')), keys };
}
function express() {
  const stack = [];
  const add = (method, prefix) => (path, ...fns) => {
    if (typeof path === 'function') { fns.unshift(path); path = null; }
    const paths = path === null ? [null] : Array.isArray(path) ? path : [path];
    paths.forEach(p => stack.push({ method, matcher: p === null ? null : compile(p, prefix), fns }));
  };
  const app = { use: add(null, true), get: add('GET'), post: add('POST'), put: add('PUT'), delete: add('DELETE'), disable() {}, set() {}, listen() { throw new Error('listen() is not available offline'); } };
  app.handle = ({ method, url, headers = {}, body }) => new Promise(resolve => {
    const u = new URL(url, 'http://local'); const finish = [];
    const res = {
      statusCode: 200, headers: { 'content-type': 'application/json' }, done: false,
      status(c) { this.statusCode = c; return this; },
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      json(o) { this.headers['content-type'] = 'application/json'; return this.send(JSON.stringify(o)); },
      send(b) { if (this.done) return; this.done = true; if (typeof b === 'object' && !(b instanceof Blob) && !this.headers['content-type'].includes('json')) b = JSON.stringify(b); resolve({ status: this.statusCode, headers: this.headers, body: b }); finish.forEach(f => { try { f(); } catch {} }); return this; },
      sendFile() { this.status(404).send(''); },
      on(ev, cb) { if (ev === 'finish') finish.push(cb); }
    };
    let parsed = body;
    const ct = (headers['content-type'] || '').toLowerCase();
    if (typeof body === 'string' && ct.includes('json')) { try { parsed = JSON.parse(body); } catch { parsed = {}; } }
    const req = { method, url: u.pathname + u.search, path: u.pathname, originalUrl: u.pathname + u.search, headers, query: Object.fromEntries(u.searchParams), body: parsed ?? {}, params: {} };
    let i = 0;
    const next = err => {
      if (res.done) return;
      while (i < stack.length) {
        const layer = stack[i++];
        if (layer.method && layer.method !== method) continue;
        if (layer.matcher) { const m = layer.matcher.re.exec(req.path); if (!m) continue; layer.matcher.keys.forEach((k, j) => { req.params[k] = decodeURIComponent(m[j + 1]); }); }
        const fns = layer.fns.filter(f => (err ? f.length === 4 : f.length < 4));
        if (!fns.length) continue;
        let k = 0;
        const run = e => { if (e) err = e; if (k >= fns.length) return next(err); const f = fns[k++]; try { err && f.length === 4 ? f(err, req, res, run) : f(req, res, run); } catch (ex) { err = ex; next(ex); } };
        return run();
      }
      if (!res.done) res.status(err ? 500 : 404).json({ error: err ? String(err.message || err) : 'Not found' });
    };
    next();
  });
  return app;
}
const noop = () => (req, res, next) => next();
express.json = noop; express.text = noop; express.static = noop;
module.exports = express;
