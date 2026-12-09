// Builds the offline app into www/ (used by the Android APK and by the installable offline web app)
const fs = require('fs'), path = require('path'), esbuild = require('esbuild');
const DEMO = process.argv.includes('--demo');
const root = path.join(__dirname, '..'), out = path.join(root, DEMO ? 'www-demo' : 'www');
const shim = n => path.join(__dirname, 'shims', n);

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(path.join(root, 'public'), out, { recursive: true });
fs.mkdirSync(path.join(out, 'vendor'), { recursive: true });
fs.copyFileSync(path.join(root, 'node_modules', 'chart.js', 'dist', 'chart.umd.js'), path.join(out, 'vendor', 'chart.umd.js'));
fs.copyFileSync(path.join(root, 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm'), path.join(out, 'vendor', 'sql-wasm.wasm'));

const redirectDb = {
  name: 'redirect-db',
  setup(b) {
    b.onResolve({ filter: /^\.\/db$/ }, args => args.importer.includes(`${path.sep}server${path.sep}`) ? { path: path.join(__dirname, 'db-browser.js') } : undefined);
  }
};
esbuild.build({
  entryPoints: [path.join(__dirname, 'engine.js')], bundle: true, format: 'iife', platform: 'browser', target: ['chrome90', 'safari15'],
  outfile: path.join(out, 'engine.js'), minify: true, sourcemap: false, logLevel: 'warning',
  define: { 'process.env': '{}', 'process.browser': 'true' },
  alias: { express: shim('express.js'), jsonwebtoken: shim('jsonwebtoken.js'), events: shim('events.js'), path: shim('path.js'), fs: shim('empty.js'), crypto: shim('empty.js'), 'node:fs': shim('empty.js'), 'node:crypto': shim('empty.js'), 'node:path': shim('path.js'), 'web-push': shim('empty.js'), nodemailer: shim('empty.js') },
  plugins: [redirectDb]
}).then(() => {
  const ver = Date.now().toString(36);
  // make every path relative so the app works from the APK and from any web folder
  let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  html = html.replace(/(href|src)="\//g, '$1="').replace('vendor/chart.js/chart.umd.js', 'vendor/chart.umd.js')
    .replace('<script src="js/app.js"></script>', '<script src="engine.js"></script>\n  <script src="js/app.js"></script>')
    .replace(/(src|href)="(css\/app\.css|js\/app\.js|engine\.js|vendor\/chart\.umd\.js)"/g, `$1="$2?v=${ver}"`);
  if (DEMO) html = html.replace('<title>MoneyDesk 360</title>', '<title>MoneyDesk 360 Demo</title>\n  <meta name="claude:search" content="A live, clickable demo of MoneyDesk 360, a personal money management app. Browse a sample household with accounts in Saudi riyals, US dollars and Philippine pesos, budgets, bill reminders, savings goals, reports, a currency converter and a financial plan. Works like a budgeting app or personal finance dashboard.">')
    .replace('<script src="engine.js', '<script>window.MD_DEMO = 1;</script>\n  <script src="engine.js').replace(/<link rel="manifest"[^>]*>\n?/, '');
  fs.writeFileSync(path.join(out, 'index.html'), html);
  let js = fs.readFileSync(path.join(out, 'js', 'app.js'), 'utf8');
  js = js.replace(/(["'(=])\/icons\//g, '$1icons/').replace("register('/sw.js')", "register('sw.js')").replace("location.hostname === 'localhost'", "location.hostname === 'localhost'");
  fs.writeFileSync(path.join(out, 'js', 'app.js'), js);
  const man = JSON.parse(fs.readFileSync(path.join(out, 'manifest.webmanifest'), 'utf8'));
  man.start_url = './#/dashboard'; man.scope = './'; man.icons.forEach(i => { i.src = i.src.replace(/^\//, ''); });
  man.name = 'MoneyDesk 360'; man.description = 'Offline money manager – your data stays on this device.';
  fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(man, null, 2));
  // offline-first service worker (for the installable web version)
  const files = []; (function walk(d) { fs.readdirSync(d).forEach(f => { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : files.push(path.relative(out, p).split(path.sep).join('/')); }); })(out);
  fs.writeFileSync(path.join(out, 'sw.js'), `// Inside the Android app (https://localhost, no port) files come from the APK: switch this cache off for good.
if (self.location.hostname === 'localhost' && !self.location.port) {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', e => e.waitUntil((async () => {
    await self.clients.claim();
    for (const k of await caches.keys()) await caches.delete(k);
    const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    await self.registration.unregister();
    cs.forEach(c => { try { const u = new URL(c.url); u.search = '?fresh=' + Date.now(); c.navigate(u.href); } catch (e) {} });
  })()));
  self.addEventListener('fetch', () => {}); // never answer from a cache
} else {
const CACHE='moneydesk-offline-${ver}';const FILES=['./',${files.filter(f => f !== 'sw.js').map(f => `'${f}'`).join(',')}];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==CACHE).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).catch(()=>caches.match('index.html'))))});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(self.clients.matchAll({type:'window'}).then(l=>l.length?l[0].focus():self.clients.openWindow('./')))});
}`);
  console.log(`Offline app built in www/ (${files.length} files)`);
}).catch(e => { console.error(e); process.exit(1); });
