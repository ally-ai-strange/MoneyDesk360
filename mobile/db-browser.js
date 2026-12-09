// Same interface as server/db.js, but SQLite runs in the app (WebAssembly) and is saved in IndexedDB on the phone.
const initSqlJs = require('sql.js/dist/sql-wasm.js');
let db = null, saveTimer = null, SCHEMA_SQL = null, MIGRATIONS = null;
const IDB = 'moneydesk360', STORE = 'db', KEY = 'main';
const idb = () => new Promise((res, rej) => { const r = indexedDB.open(IDB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function load() { let d; try { d = await idb(); } catch { return null; } return new Promise(res => { const t = d.transaction(STORE).objectStore(STORE).get(KEY); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); }); }
async function store(bytes) { let d; try { d = await idb(); } catch { return; } return new Promise((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(bytes, KEY); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
const clean = (params = []) => params.map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

const { SCHEMA, MIGRATIONS: MIG } = require('../server/schema');
async function init() {
  SCHEMA_SQL = SCHEMA; MIGRATIONS = MIG;
  const SQL = await initSqlJs({ locateFile: f => 'vendor/' + f });
  let saved = null; try { saved = await load(); } catch {}
  db = saved ? new SQL.Database(new Uint8Array(saved)) : new SQL.Database();
  db.exec(SCHEMA_SQL);
  for (const [table, col, def] of MIGRATIONS) { const cols = all(`PRAGMA table_info(${table})`).map(c => c.name); if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`); }
  try { await persistNow(); } catch {}
  document.addEventListener('visibilitychange', () => { if (document.hidden) persistNow(); });
  window.addEventListener('pagehide', () => persistNow());
}
function all(sql, params) { const st = db.prepare(sql); st.bind(clean(params)); const rows = []; while (st.step()) rows.push(st.getAsObject()); st.free(); return rows; }
const get = (sql, params) => all(sql, params)[0];
function run(sql, params) { db.run(sql, clean(params)); const id = get('SELECT last_insert_rowid() AS id').id; const changes = db.getRowsModified(); scheduleSave(); return { id, changes }; }
function tx(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); scheduleSave(); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(persistNow, 400); }
async function persistNow() { if (!db) return; clearTimeout(saveTimer); const bytes = db.export(); db.exec('PRAGMA foreign_keys = ON'); try { await store(bytes); } catch {} }
module.exports = { init, all, get, run, tx, persistNow, exportBytes: () => db.export() };
