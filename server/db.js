// SQLite via sql.js (pure WebAssembly – no native build needed on Windows, Mac, Linux or Electron)
const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');

let db = null;
let dbFile = null;
let saveTimer = null;

const { SCHEMA, MIGRATIONS } = require('./schema');

function migrate() {
  for (const [table, col, def] of MIGRATIONS) {
    const cols = all(`PRAGMA table_info(${table})`).map(c => c.name);
    if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
  }
}

const clean = (params = []) => params.map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

async function init(file) {
  const SQL = await initSqlJs({ locateFile: f => path.join(path.dirname(require.resolve('sql.js')), f) });
  dbFile = file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  db = fs.existsSync(file) ? new SQL.Database(fs.readFileSync(file)) : new SQL.Database();
  db.exec(SCHEMA);
  migrate();
  persistNow();
}

function all(sql, params) {
  const st = db.prepare(sql);
  st.bind(clean(params));
  const rows = [];
  while (st.step()) rows.push(st.getAsObject());
  st.free();
  return rows;
}
const get = (sql, params) => all(sql, params)[0];

function run(sql, params) {
  db.run(sql, clean(params));
  const id = get('SELECT last_insert_rowid() AS id').id;
  const changes = db.getRowsModified();
  scheduleSave();
  return { id, changes };
}

function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); scheduleSave(); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(persistNow, 250); }
function persistNow() {
  if (!db) return;
  const tmp = dbFile + '.tmp';
  fs.writeFileSync(tmp, Buffer.from(db.export()));
  fs.renameSync(tmp, dbFile);
  db.exec('PRAGMA foreign_keys = ON'); // sql.js export() resets pragmas
}
process.on('exit', () => { try { clearTimeout(saveTimer); persistNow(); } catch {} });

module.exports = { init, all, get, run, tx, persistNow };
