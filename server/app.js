const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');
const notify = require('./notify');
const plan = require('./plan');
const fx = require('./fx');

// ---------- helpers ----------
const today = () => new Date().toISOString().slice(0, 10);
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
const num = v => (v === '' || v === null || v === undefined ? null : Number(v));
const validTz = tz => { try { if (!tz) return null; new Intl.DateTimeFormat('en', { timeZone: tz }); return tz; } catch { return null; } };
const curCode = c => (/^[A-Z]{3}$/.test(String(c || '').toUpperCase()) ? String(c).toUpperCase() : null);
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const wrap = fn => (req, res, next) => { try { const r = fn(req, res, next); if (r !== undefined) res.json(r); } catch (e) { next(e); } };

function addPeriod(dateStr, freq) {
  const d = new Date(dateStr + 'T00:00:00Z');
  const day = d.getUTCDate();
  const addMonths = m => { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); };
  if (freq === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (freq === 'biweekly') d.setUTCDate(d.getUTCDate() + 14);
  else if (freq === 'quarterly') addMonths(3);
  else if (freq === 'yearly') addMonths(12);
  else addMonths(1);
  return d.toISOString().slice(0, 10);
}
function monthRange(ym) { // 'YYYY-MM'
  const [y, m] = ym.split('-').map(Number);
  const start = `${ym}-01`;
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { start, end };
}

const DEFAULT_CATEGORIES = [
  ['Salary', 'income', '#16a34a', 'briefcase'], ['Business', 'income', '#0d9488', 'building'], ['Investments', 'income', '#2563eb', 'trending'], ['Gifts', 'income', '#db2777', 'gift'], ['Other Income', 'income', '#65a30d', 'plusCircle'],
  ['Groceries', 'expense', '#ea580c', 'cart'], ['Dining Out', 'expense', '#f59e0b', 'utensils'], ['Rent & Housing', 'expense', '#7c3aed', 'home'], ['Utilities', 'expense', '#0891b2', 'zap'],
  ['Transport & Fuel', 'expense', '#475569', 'car'], ['Shopping', 'expense', '#e11d48', 'bag'], ['Health', 'expense', '#dc2626', 'heartPulse'], ['Education', 'expense', '#4f46e5', 'cap'],
  ['Entertainment', 'expense', '#c026d3', 'film'], ['Subscriptions', 'expense', '#9333ea', 'repeat'], ['Travel', 'expense', '#0284c7', 'plane'], ['Family Support', 'expense', '#be185d', 'users'],
  ['Charity', 'expense', '#059669', 'heart'], ['Insurance', 'expense', '#1d4ed8', 'shield'], ['Phone & Internet', 'expense', '#0e7490', 'wifi'], ['Fees & Charges', 'expense', '#78716c', 'receipt'], ['Other', 'expense', '#64748b', 'tagIcon']
];

const LEGACY_ICON_MAP = {"💼": "briefcase", "🏢": "building", "📈": "trending", "🎁": "gift", "➕": "plusCircle", "🛒": "cart", "🍽️": "utensils", "🏠": "home", "💡": "zap", "🚗": "car", "🛍️": "bag", "🩺": "heartPulse", "🎓": "cap", "🎬": "film", "🔁": "repeat", "✈️": "plane", "👪": "users", "🤲": "heart", "🛡️": "shield", "📶": "wifi", "🧾": "receipt", "•": "tagIcon"};
function migrateIcons() { try { Object.entries(LEGACY_ICON_MAP).forEach(([e, k]) => db.run('UPDATE categories SET icon=? WHERE icon=?', [k, e])); } catch (e) { console.warn('icon migration', e.message); } }

function balances(userId) {
  const rows = db.all(`
    SELECT a.*,
      a.opening_balance
      + COALESCE((SELECT SUM(amount) FROM transactions WHERE account_id=a.id AND type='income'),0)
      - COALESCE((SELECT SUM(amount) FROM transactions WHERE account_id=a.id AND type IN ('expense','transfer')),0)
      + COALESCE((SELECT SUM(COALESCE(to_amount, amount)) FROM transactions WHERE to_account_id=a.id AND type='transfer'),0) AS balance
    FROM accounts a WHERE a.user_id=? ORDER BY a.archived, a.name`, [userId]);
  const main = fx.mainCurrency(userId), r = fx.rates(userId);
  return rows.map(a => { const cur = a.currency || main; const bal = round2(a.balance); return { ...a, currency: cur, balance: bal, balance_main: round2(fx.convert(bal, cur, main, userId, r)) }; });
}

function owns(table, id, userId) {
  if (id === null || id === undefined || id === '') return null;
  const row = db.get(`SELECT id FROM ${table} WHERE id=? AND user_id=?`, [id, userId]);
  if (!row) throw new HttpError(400, `Invalid ${table.slice(0, -1)} reference`);
  return Number(id);
}

function validateTx(b, userId) {
  const type = b.type;
  if (!['income', 'expense', 'transfer'].includes(type)) throw new HttpError(400, 'type must be income, expense or transfer');
  const amount = round2(b.amount);
  if (!(amount > 0)) throw new HttpError(400, 'Amount must be greater than 0');
  const account_id = owns('accounts', b.account_id, userId);
  if (!account_id) throw new HttpError(400, 'Account is required');
  const to_account_id = type === 'transfer' ? owns('accounts', b.to_account_id, userId) : null;
  if (type === 'transfer' && (!to_account_id || to_account_id === account_id)) throw new HttpError(400, 'Choose a different destination account');
  const category_id = type === 'transfer' ? null : owns('categories', b.category_id, userId);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : today();
  return [type, amount, account_id, to_account_id, category_id, date, (b.payee || '').trim() || null, (b.note || '').trim() || null, (b.tags || '').trim() || null];
}

// ---------- app ----------
function createApp({ jwtSecret }) {
  migrateIcons();
  fx.backfill();
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));
  app.use(express.text({ type: 'text/csv', limit: '10mb' }));

  // static front end + vendored chart.js
  const IS_BROWSER = typeof window !== 'undefined'; // offline mobile build runs this same API inside the app
  if (!IS_BROWSER) {
    app.use('/vendor/chart.js', express.static(path.join(path.dirname(require.resolve('chart.js')), '..', 'dist')));
    app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html' }));
  }

  const sign = u => jwt.sign({ id: u.id }, jwtSecret, { expiresIn: '30d' });
  const publicUser = u => ({ id: u.id, name: u.name, email: u.email, currency: u.currency, month_start: u.month_start, tz: u.tz });

  // ---- auth ----
  app.post('/api/auth/register', wrap(req => {
    const { name, email, password, currency, tz } = req.body || {};
    if (!name || !email || !password) throw new HttpError(400, 'Name, email and password are required');
    if (password.length < 6) throw new HttpError(400, 'Password must be at least 6 characters');
    const em = String(email).trim().toLowerCase();
    if (db.get('SELECT id FROM users WHERE email=?', [em])) throw new HttpError(409, 'An account with this email already exists');
    const user = db.tx(() => {
      const { id } = db.run('INSERT INTO users(name,email,password_hash,currency,tz) VALUES(?,?,?,?,?)', [name.trim(), em, bcrypt.hashSync(password, 10), currency || 'SAR', validTz(tz) || 'Asia/Riyadh']);
      DEFAULT_CATEGORIES.forEach(c => db.run('INSERT INTO categories(user_id,name,kind,color,icon) VALUES(?,?,?,?,?)', [id, ...c]));
      db.run(`INSERT INTO accounts(user_id,name,type,opening_balance,color) VALUES(?,?,?,?,?)`, [id, 'Cash Wallet', 'cash', 0, '#16a34a']);
      return db.get('SELECT * FROM users WHERE id=?', [id]);
    });
    return { token: sign(user), user: publicUser(user) };
  }));

  app.post('/api/auth/login', wrap(req => {
    const { email, password } = req.body || {};
    const user = db.get('SELECT * FROM users WHERE email=?', [String(email || '').trim().toLowerCase()]);
    if (!user || !bcrypt.compareSync(password || '', user.password_hash)) throw new HttpError(401, 'Incorrect email or password');
    return { token: sign(user), user: publicUser(user) };
  }));

  // ---- recover sign-in: only on the device that holds the data (offline app, or the computer itself) ----
  const localOnly = req => typeof window !== 'undefined' || ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket?.remoteAddress || req.ip || '');
  app.get('/api/auth/local-accounts', wrap(req => localOnly(req) ? { allowed: true, accounts: db.all('SELECT name, email FROM users ORDER BY id') } : { allowed: false, accounts: [] }));
  app.post('/api/auth/local-reset', wrap(req => {
    if (!localOnly(req)) throw new HttpError(403, 'Password reset is only available on the device that stores the data');
    const { email, new_password } = req.body || {};
    if (!new_password || new_password.length < 6) throw new HttpError(400, 'New password must be at least 6 characters');
    const u = db.get('SELECT id FROM users WHERE email=?', [String(email || '').trim().toLowerCase()]);
    if (!u) throw new HttpError(404, 'Account not found');
    db.run('UPDATE users SET password_hash=? WHERE id=?', [bcrypt.hashSync(new_password, 10), u.id]);
    return { ok: true };
  }));

  // ---- auth guard ----
  app.use('/api', (req, res, next) => {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : req.query.token;
    try {
      const { id } = jwt.verify(token, jwtSecret);
      const user = db.get('SELECT * FROM users WHERE id=?', [id]);
      if (!user) throw new Error();
      req.user = user; next();
    } catch { res.status(401).json({ error: 'Please sign in again' }); }
  });
  const U = req => req.user.id;

  // re-run reminder checks after any change to budgets, goals or debts
  app.use(['/api/budgets', '/api/goals', '/api/debts'], (req, res, next) => { if (req.method !== 'GET') res.on('finish', () => { try { notify.checkUser(req.user.id); } catch {} }); next(); });

  app.get('/api/me', wrap(req => publicUser(req.user)));
  app.put('/api/me', wrap(req => {
    const { name, currency, month_start, current_password, new_password, tz } = req.body || {};
    if (new_password) {
      if (!bcrypt.compareSync(current_password || '', req.user.password_hash)) throw new HttpError(400, 'Current password is incorrect');
      if (new_password.length < 6) throw new HttpError(400, 'New password must be at least 6 characters');
      db.run('UPDATE users SET password_hash=? WHERE id=?', [bcrypt.hashSync(new_password, 10), U(req)]);
    }
    db.run('UPDATE users SET name=COALESCE(?,name), currency=COALESCE(?,currency), month_start=COALESCE(?,month_start), tz=COALESCE(?,tz) WHERE id=?',
      [name || null, currency || null, num(month_start), validTz(tz), U(req)]);
    if (currency && currency !== req.user.currency) {
      // accounts that silently followed the old main currency keep it explicitly, then history is re-valued
      db.run('UPDATE accounts SET currency=? WHERE user_id=? AND currency IS NULL', [req.user.currency, U(req)]);
      fx.recalc(U(req));
    }
    return publicUser(db.get('SELECT * FROM users WHERE id=?', [U(req)]));
  }));

  // ---- accounts ----
  app.get('/api/accounts', wrap(req => balances(U(req))));
  app.post('/api/accounts', wrap(req => {
    const b = req.body || {};
    if (!b.name) throw new HttpError(400, 'Account name is required');
    const { id } = db.run('INSERT INTO accounts(user_id,name,type,opening_balance,credit_limit,color,currency) VALUES(?,?,?,?,?,?,?)',
      [U(req), b.name.trim(), b.type || 'bank', round2(b.opening_balance), num(b.credit_limit), b.color || '#0f766e', curCode(b.currency) || req.user.currency]);
    return balances(U(req)).find(a => a.id === id);
  }));
  app.put('/api/accounts/:id', wrap(req => {
    const b = req.body || {}; owns('accounts', req.params.id, U(req));
    const before = db.get('SELECT currency FROM accounts WHERE id=?', [req.params.id]);
    const cur = curCode(b.currency) || before.currency || req.user.currency;
    db.run('UPDATE accounts SET name=?,type=?,opening_balance=?,credit_limit=?,color=?,archived=?,currency=? WHERE id=? AND user_id=?',
      [b.name, b.type, round2(b.opening_balance), num(b.credit_limit), b.color, b.archived ? 1 : 0, cur, req.params.id, U(req)]);
    if ((before.currency || req.user.currency) !== cur) fx.recalc(U(req));
    return balances(U(req)).find(a => a.id === Number(req.params.id));
  }));
  app.delete('/api/accounts/:id', wrap(req => {
    owns('accounts', req.params.id, U(req));
    db.tx(() => {
      db.run('DELETE FROM transactions WHERE user_id=? AND (account_id=? OR to_account_id=?)', [U(req), req.params.id, req.params.id]);
      db.run('UPDATE bills SET account_id=NULL WHERE account_id=?', [req.params.id]);
      db.run('DELETE FROM accounts WHERE id=? AND user_id=?', [req.params.id, U(req)]);
    });
    return { ok: true };
  }));

  // ---- categories ----
  app.get('/api/categories', wrap(req => db.all('SELECT * FROM categories WHERE user_id=? ORDER BY kind, name', [U(req)])));
  app.post('/api/categories', wrap(req => {
    const b = req.body || {};
    if (!b.name) throw new HttpError(400, 'Category name is required');
    const { id } = db.run('INSERT INTO categories(user_id,name,kind,color,icon) VALUES(?,?,?,?,?)', [U(req), b.name.trim(), b.kind === 'income' ? 'income' : 'expense', b.color || '#64748b', b.icon || '•']);
    return db.get('SELECT * FROM categories WHERE id=?', [id]);
  }));
  app.put('/api/categories/:id', wrap(req => {
    const b = req.body || {}; owns('categories', req.params.id, U(req));
    db.run('UPDATE categories SET name=?,kind=?,color=?,icon=? WHERE id=? AND user_id=?', [b.name, b.kind, b.color, b.icon, req.params.id, U(req)]);
    return db.get('SELECT * FROM categories WHERE id=?', [req.params.id]);
  }));
  app.delete('/api/categories/:id', wrap(req => {
    owns('categories', req.params.id, U(req));
    db.tx(() => {
      db.run('UPDATE transactions SET category_id=NULL WHERE category_id=?', [req.params.id]);
      db.run('UPDATE bills SET category_id=NULL WHERE category_id=?', [req.params.id]);
      db.run('DELETE FROM budgets WHERE category_id=?', [req.params.id]);
      db.run('DELETE FROM categories WHERE id=? AND user_id=?', [req.params.id, U(req)]);
    });
    return { ok: true };
  }));

  // ---- transactions ----
  const TX_SELECT = `SELECT t.*, c.name AS category_name, c.color AS category_color, c.icon AS category_icon,
      a.name AS account_name, ta.name AS to_account_name, COALESCE(a.currency, (SELECT currency FROM users WHERE id=t.user_id)) AS account_currency, COALESCE(ta.currency, (SELECT currency FROM users WHERE id=t.user_id)) AS to_account_currency
    FROM transactions t
    LEFT JOIN categories c ON c.id=t.category_id
    LEFT JOIN accounts a ON a.id=t.account_id
    LEFT JOIN accounts ta ON ta.id=t.to_account_id`;

  // month-by-month history for the current filter (ignores the date range)
  app.get('/api/transactions/history', wrap(req => {
    const q = req.query; const where = ['t.user_id=?']; const p = [U(req)];
    if (q.type) { where.push('t.type=?'); p.push(q.type); } else where.push("t.type IN ('income','expense')");
    if (q.account_id) { where.push('(t.account_id=? OR t.to_account_id=?)'); p.push(q.account_id, q.account_id); }
    if (q.category_id === 'none') where.push('t.category_id IS NULL');
    else if (q.category_id) { where.push('t.category_id=?'); p.push(q.category_id); }
    if (q.search) { where.push("(t.payee LIKE ? OR t.note LIKE ? OR t.tags LIKE ? OR c.name LIKE ?)"); const s = `%${q.search}%`; p.push(s, s, s, s); }
    const months = Math.min(Math.max(Number(q.months) || 12, 3), 36);
    const now = notify.localNow(req.user.tz).date; const [y, m] = now.split('-').map(Number);
    const keys = []; for (let i = months - 1; i >= 0; i--) keys.push(new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7));
    where.push('t.date>=?'); p.push(keys[0] + '-01');
    const rows = db.all(`SELECT substr(t.date,1,7) month,
        COALESCE(SUM(CASE WHEN t.type='income' THEN t.amount_main END),0) income,
        COALESCE(SUM(CASE WHEN t.type='expense' THEN t.amount_main END),0) expense, COUNT(*) count
      FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE ${where.join(' AND ')} GROUP BY month`, p);
    const byM = Object.fromEntries(rows.map(r => [r.month, r]));
    const first = db.get(`SELECT MIN(t.date) d FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE ${where.slice(0, -1).join(' AND ')}`, p.slice(0, -1));
    return { months: keys.map(k => ({ month: k, income: round2(byM[k]?.income), expense: round2(byM[k]?.expense), count: byM[k]?.count || 0 })), first: first?.d || null };
  }));

  app.get('/api/transactions', wrap(req => {
    const q = req.query; const where = ['t.user_id=?']; const p = [U(req)];
    if (q.from) { where.push('t.date>=?'); p.push(q.from); }
    if (q.to) { where.push('t.date<=?'); p.push(q.to); }
    if (q.type) { where.push('t.type=?'); p.push(q.type); }
    if (q.account_id) { where.push('(t.account_id=? OR t.to_account_id=?)'); p.push(q.account_id, q.account_id); }
    if (q.category_id === 'none') where.push('t.category_id IS NULL');
    else if (q.category_id) { where.push('t.category_id=?'); p.push(q.category_id); }
    if (q.search) { where.push("(t.payee LIKE ? OR t.note LIKE ? OR t.tags LIKE ? OR c.name LIKE ?)"); const s = `%${q.search}%`; p.push(s, s, s, s); }
    const limit = Math.min(Number(q.limit) || 500, 5000);
    const rows = db.all(`${TX_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.date DESC, t.id DESC LIMIT ${limit}`, p);
    const totals = db.get(`SELECT
        COALESCE(SUM(CASE WHEN t.type='income' THEN t.amount_main END),0) AS income,
        COALESCE(SUM(CASE WHEN t.type='expense' THEN t.amount_main END),0) AS expense, COUNT(*) AS count
      FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE ${where.join(' AND ')}`, p);
    return { rows, totals: { income: round2(totals.income), expense: round2(totals.expense), net: round2(totals.income - totals.expense), count: totals.count } };
  }));
  app.post('/api/transactions', wrap(req => {
    const v = validateTx(req.body || {}, U(req));
    const { id } = fx.insertTx(U(req), { type: v[0], amount: v[1], account_id: v[2], to_account_id: v[3], category_id: v[4], date: v[5], payee: v[6], note: v[7], tags: v[8], to_amount: req.body?.to_amount, orig_currency: req.body?.orig_currency, orig_amount: req.body?.orig_amount });
    const row = db.get(`${TX_SELECT} WHERE t.id=?`, [id]);
    notify.onTransaction(U(req), row);
    return row;
  }));
  app.put('/api/transactions/:id', wrap(req => {
    owns('transactions', req.params.id, U(req));
    const v = validateTx(req.body || {}, U(req));
    const m = fx.txAmounts(U(req), { type: v[0], amount: v[1], account_id: v[2], to_account_id: v[3], to_amount: req.body?.to_amount });
    const o = fx.origFields(U(req), { type: v[0], account_id: v[2], orig_currency: req.body?.orig_currency, orig_amount: req.body?.orig_amount });
    db.run('UPDATE transactions SET type=?,amount=?,account_id=?,to_account_id=?,category_id=?,date=?,payee=?,note=?,tags=?,amount_main=?,to_amount=?,orig_currency=?,orig_amount=? WHERE id=? AND user_id=?', [...v, m.amount_main, m.to_amount, o.orig_currency, o.orig_amount, req.params.id, U(req)]);
    return db.get(`${TX_SELECT} WHERE t.id=?`, [req.params.id]);
  }));
  app.delete('/api/transactions/:id', wrap(req => { owns('transactions', req.params.id, U(req)); db.run('DELETE FROM transactions WHERE id=? AND user_id=?', [req.params.id, U(req)]); return { ok: true }; }));

  // ---- budgets ----
  function budgetsFor(userId, ym) {
    const { start, end } = monthRange(ym);
    return db.all(`SELECT b.*, c.name AS category_name, c.color, c.icon,
        COALESCE((SELECT SUM(amount_main) FROM transactions WHERE user_id=b.user_id AND category_id=b.category_id AND type='expense' AND date BETWEEN ? AND ?),0) AS spent
      FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.user_id=? ORDER BY c.name`, [start, end, userId])
      .map(b => ({ ...b, spent: round2(b.spent), remaining: round2(b.amount - b.spent), pct: b.amount ? Math.round((b.spent / b.amount) * 100) : 0 }));
  }
  app.get('/api/budgets', wrap(req => budgetsFor(U(req), req.query.month || today().slice(0, 7))));
  app.post('/api/budgets', wrap(req => {
    const b = req.body || {}; const cat = owns('categories', b.category_id, U(req));
    if (!cat || !(Number(b.amount) > 0)) throw new HttpError(400, 'Choose a category and a positive amount');
    db.run('INSERT INTO budgets(user_id,category_id,amount) VALUES(?,?,?) ON CONFLICT(user_id,category_id) DO UPDATE SET amount=excluded.amount', [U(req), cat, round2(b.amount)]);
    return { ok: true };
  }));
  app.put('/api/budgets/:id', wrap(req => { owns('budgets', req.params.id, U(req)); db.run('UPDATE budgets SET amount=? WHERE id=? AND user_id=?', [round2(req.body.amount), req.params.id, U(req)]); return { ok: true }; }));
  app.delete('/api/budgets/:id', wrap(req => { owns('budgets', req.params.id, U(req)); db.run('DELETE FROM budgets WHERE id=? AND user_id=?', [req.params.id, U(req)]); return { ok: true }; }));

  // ---- bills & payments ----
  const BILL_SELECT = `SELECT b.*, c.name AS category_name, c.icon, c.color, a.name AS account_name, COALESCE(a.currency, (SELECT currency FROM users WHERE id=b.user_id)) AS currency,
      (SELECT MAX(date) FROM transactions WHERE bill_id=b.id) AS last_paid,
      (SELECT COUNT(*) FROM transactions WHERE bill_id=b.id) AS payments_count,
      (SELECT COUNT(*) FROM notifications WHERE ref_type='bill' AND ref_id=b.id AND read=0) AS unread_alerts
    FROM bills b LEFT JOIN categories c ON c.id=b.category_id LEFT JOIN accounts a ON a.id=b.account_id`;
  app.get('/api/bills', wrap(req => db.all(`${BILL_SELECT} WHERE b.user_id=? ORDER BY b.active DESC, b.next_due`, [U(req)])));
  const billParams = (b, userId) => {
    if (!b.name || !(Number(b.amount) > 0) || !b.next_due) throw new HttpError(400, 'Name, amount and next due date are required');
    if (!['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'].includes(b.frequency || 'monthly')) throw new HttpError(400, 'Invalid frequency');
    const autopay = b.autopay === true || b.autopay === 1 || b.autopay === 'on' || b.autopay === '1' ? 1 : 0;
    const account_id = owns('accounts', b.account_id, userId);
    if (autopay && !account_id) throw new HttpError(400, 'Auto-pay needs an account to pay from');
    const remind = b.remind_days === '' || b.remind_days === undefined || b.remind_days === null ? notify.getSettings(userId).default_remind_days : Math.max(0, Math.min(60, Number(b.remind_days) || 0));
    return [b.name.trim(), round2(b.amount), account_id, owns('categories', b.category_id, userId), b.frequency || 'monthly', b.next_due, b.active === false || b.active === 0 ? 0 : 1, remind, autopay, (b.notes || '').trim() || null, (b.payee || '').trim() || null];
  };
  app.post('/api/bills', wrap(req => {
    const { id } = db.run('INSERT INTO bills(name,amount,account_id,category_id,frequency,next_due,active,remind_days,autopay,notes,payee,user_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', [...billParams(req.body || {}, U(req)), U(req)]);
    notify.checkUser(U(req));
    return db.get(`${BILL_SELECT} WHERE b.id=?`, [id]);
  }));
  app.put('/api/bills/:id', wrap(req => {
    owns('bills', req.params.id, U(req));
    const before = db.get('SELECT next_due FROM bills WHERE id=?', [req.params.id]);
    const p = billParams(req.body || {}, U(req));
    db.run('UPDATE bills SET name=?,amount=?,account_id=?,category_id=?,frequency=?,next_due=?,active=?,remind_days=?,autopay=?,notes=?,payee=? WHERE id=? AND user_id=?', [...p, req.params.id, U(req)]);
    if (before.next_due !== p[5] || !p[6]) notify.markRefRead(U(req), 'bill', Number(req.params.id));
    notify.checkUser(U(req));
    return db.get(`${BILL_SELECT} WHERE b.id=?`, [req.params.id]);
  }));
  app.delete('/api/bills/:id', wrap(req => {
    owns('bills', req.params.id, U(req));
    db.tx(() => {
      db.run('UPDATE transactions SET bill_id=NULL WHERE bill_id=?', [req.params.id]);
      db.run("DELETE FROM notifications WHERE ref_type='bill' AND ref_id=? AND user_id=?", [req.params.id, U(req)]);
      db.run('DELETE FROM bills WHERE id=? AND user_id=?', [req.params.id, U(req)]);
    });
    return { ok: true };
  }));
  app.post('/api/bills/:id/pay', wrap(req => {
    owns('bills', req.params.id, U(req));
    const bill = db.get('SELECT * FROM bills WHERE id=?', [req.params.id]);
    db.tx(() => notify.recordBillPayment(U(req), bill, { amount: req.body?.amount, date: req.body?.date, account_id: req.body?.account_id }));
    notify.checkUser(U(req));
    return db.get(`${BILL_SELECT} WHERE b.id=?`, [bill.id]);
  }));
  app.post('/api/bills/:id/skip', wrap(req => {
    owns('bills', req.params.id, U(req));
    const bill = db.get('SELECT * FROM bills WHERE id=?', [req.params.id]);
    notify.skipBill(U(req), bill);
    return db.get(`${BILL_SELECT} WHERE b.id=?`, [bill.id]);
  }));
  app.get('/api/bills/:id/payments', wrap(req => {
    owns('bills', req.params.id, U(req));
    return db.all(`${TX_SELECT} WHERE t.bill_id=? AND t.user_id=? ORDER BY t.date DESC, t.id DESC`, [req.params.id, U(req)]);
  }));
  app.get('/api/bill-payments', wrap(req => {
    const where = ['t.user_id=?', 't.bill_id IS NOT NULL']; const p = [U(req)];
    if (req.query.from) { where.push('t.date>=?'); p.push(req.query.from); }
    if (req.query.to) { where.push('t.date<=?'); p.push(req.query.to); }
    return db.all(`SELECT t.*, b.name AS bill_name, c.icon AS category_icon, c.color AS category_color, a.name AS account_name, COALESCE(a.currency, (SELECT currency FROM users WHERE id=t.user_id)) AS account_currency FROM transactions t
      JOIN bills b ON b.id=t.bill_id LEFT JOIN categories c ON c.id=t.category_id LEFT JOIN accounts a ON a.id=t.account_id
      WHERE ${where.join(' AND ')} ORDER BY t.date DESC, t.id DESC LIMIT 500`, p);
  }));

  // ---- currencies & conversion ----
  app.get('/api/fx', wrap(req => ({ ...fx.ratesInfo(U(req)), main: req.user.currency })));
  app.put('/api/fx', wrap(req => { fx.saveRates(U(req), req.body?.rates || {}, req.body?.source || 'manual'); if (req.body?.recalc) fx.recalc(U(req)); return { ...fx.ratesInfo(U(req)), main: req.user.currency }; }));
  app.delete('/api/fx', wrap(req => { db.run('DELETE FROM fx_rates WHERE user_id=?', [U(req)]); return { ...fx.ratesInfo(U(req)), main: req.user.currency }; }));
  app.post('/api/fx/recalc', wrap(req => { fx.recalc(U(req)); return { ok: true }; }));

  // ---- advanced & master financial plan ----
  app.get('/api/plan', wrap(req => ({ profile: plan.getProfile(U(req)), defaults: plan.DEFAULTS, data: plan.planData(U(req), notify.localNow(req.user.tz).date, balances) })));
  app.put('/api/plan/profile', wrap(req => { const p = plan.saveProfile(U(req), req.body || {}); notify.checkUser(U(req)); return p; }));

  // ---- notifications & reminders ----
  app.get('/api/notifications', wrap(req => {
    const where = ['user_id=?']; const p = [U(req)];
    if (req.query.unread) where.push('read=0');
    if (req.query.type) { where.push('type LIKE ?'); p.push(req.query.type + '%'); }
    if (req.query.after) { where.push('id>?'); p.push(Number(req.query.after)); }
    const rows = db.all(`SELECT * FROM notifications WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ${Math.min(Number(req.query.limit) || 100, 500)}`, p);
    const unread = db.get('SELECT COUNT(*) n FROM notifications WHERE user_id=? AND read=0', [U(req)]).n;
    const latest = db.get('SELECT MAX(id) id FROM notifications WHERE user_id=?', [U(req)]).id || 0;
    return { rows, unread, latest };
  }));
  app.get('/api/notifications/summary', wrap(req => {
    const r = db.get('SELECT COUNT(*) n, MAX(id) latest FROM notifications WHERE user_id=? AND read=0', [U(req)]);
    return { unread: r.n, latest: db.get('SELECT MAX(id) id FROM notifications WHERE user_id=?', [U(req)]).id || 0 };
  }));
  app.post('/api/notifications/:id/read', wrap(req => { db.run('UPDATE notifications SET read=? WHERE id=? AND user_id=?', [req.body?.unread ? 0 : 1, req.params.id, U(req)]); return { ok: true }; }));
  app.post('/api/notifications/read-all', wrap(req => { db.run('UPDATE notifications SET read=1 WHERE user_id=? AND read=0', [U(req)]); return { ok: true }; }));
  app.delete('/api/notifications/:id', wrap(req => { db.run('DELETE FROM notifications WHERE id=? AND user_id=?', [req.params.id, U(req)]); return { ok: true }; }));
  app.delete('/api/notifications', wrap(req => { db.run('DELETE FROM notifications WHERE user_id=? AND read=1', [U(req)]); return { ok: true }; }));
  app.post('/api/notifications/check', wrap(req => { notify.checkUser(U(req)); return { ok: true }; }));
  app.post('/api/notifications/test', wrap(req => {
    const n = notify.create(U(req), { type: 'system', severity: 'success', title: 'Notifications are working', body: 'This is how MoneyDesk 360 reminders will appear.', link: 'notifications', ref_key: 'test:' + Date.now() });
    return n;
  }));
  app.get('/api/notification-settings', wrap(req => ({ settings: notify.getSettings(U(req)), defaults: notify.DEFAULTS, push: { available: !!notify.vapidPublicKey, publicKey: notify.vapidPublicKey, devices: db.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id=?', [U(req)]).n }, email: { available: notify.emailEnabled, address: req.user.email } })));
  app.put('/api/notification-settings', wrap(req => { const st = notify.saveSettings(U(req), req.body || {}); notify.checkUser(U(req)); return st; }));
  app.post('/api/push/subscribe', wrap(req => {
    const sub = req.body?.subscription; if (!sub?.endpoint) throw new HttpError(400, 'Invalid push subscription');
    db.run('INSERT INTO push_subscriptions(user_id,endpoint,json,device) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, json=excluded.json, device=excluded.device', [U(req), sub.endpoint, JSON.stringify(sub), String(req.body?.device || '').slice(0, 120)]);
    return { ok: true };
  }));
  app.post('/api/push/unsubscribe', wrap(req => { db.run('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?', [U(req), req.body?.endpoint || '']); return { ok: true }; }));

  // ---- goals ----
  app.get('/api/goals', wrap(req => db.all('SELECT * FROM goals WHERE user_id=? ORDER BY deadline IS NULL, deadline', [U(req)])));
  app.post('/api/goals', wrap(req => {
    const b = req.body || {}; if (!b.name || !(Number(b.target) > 0)) throw new HttpError(400, 'Name and a positive target are required');
    const { id } = db.run('INSERT INTO goals(user_id,name,target,saved,deadline,color) VALUES(?,?,?,?,?,?)', [U(req), b.name.trim(), round2(b.target), round2(b.saved), b.deadline || null, b.color || '#7c3aed']);
    return db.get('SELECT * FROM goals WHERE id=?', [id]);
  }));
  app.put('/api/goals/:id', wrap(req => { const b = req.body || {}; owns('goals', req.params.id, U(req)); db.run('UPDATE goals SET name=?,target=?,saved=?,deadline=?,color=? WHERE id=? AND user_id=?', [b.name, round2(b.target), round2(b.saved), b.deadline || null, b.color, req.params.id, U(req)]); return db.get('SELECT * FROM goals WHERE id=?', [req.params.id]); }));
  app.delete('/api/goals/:id', wrap(req => { owns('goals', req.params.id, U(req)); db.run('DELETE FROM goals WHERE id=? AND user_id=?', [req.params.id, U(req)]); return { ok: true }; }));
  app.post('/api/goals/:id/contribute', wrap(req => {
    owns('goals', req.params.id, U(req));
    const amount = round2(req.body?.amount); if (!amount) throw new HttpError(400, 'Enter an amount');
    const goal = db.get('SELECT * FROM goals WHERE id=?', [req.params.id]);
    db.tx(() => {
      db.run('UPDATE goals SET saved=MAX(0, saved+?) WHERE id=?', [amount, goal.id]);
      if (req.body?.account_id && amount > 0) {
        const acc = owns('accounts', req.body.account_id, U(req));
        fx.insertTx(U(req), { type: 'expense', amount: round2(fx.convert(amount, fx.mainCurrency(U(req)), fx.accountCurrency(acc, U(req)), U(req))), account_id: acc, date: today(), payee: goal.name, note: 'Savings goal contribution' });
      }
    });
    return db.get('SELECT * FROM goals WHERE id=?', [goal.id]);
  }));

  // ---- debts & loans ----
  app.get('/api/debts', wrap(req => db.all('SELECT * FROM debts WHERE user_id=? ORDER BY (principal-paid)<=0, due_date IS NULL, due_date', [U(req)])));
  const debtParams = b => { if (!b.name || !(Number(b.principal) > 0)) throw new HttpError(400, 'Name and a positive amount are required'); return [b.name.trim(), b.direction === 'owed' ? 'owed' : 'owe', round2(b.principal), round2(b.paid), num(b.interest_rate) || 0, b.due_date || null, b.note || null, num(b.min_payment)]; };
  app.post('/api/debts', wrap(req => { const { id } = db.run('INSERT INTO debts(name,direction,principal,paid,interest_rate,due_date,note,min_payment,user_id) VALUES(?,?,?,?,?,?,?,?,?)', [...debtParams(req.body || {}), U(req)]); return db.get('SELECT * FROM debts WHERE id=?', [id]); }));
  app.put('/api/debts/:id', wrap(req => { owns('debts', req.params.id, U(req)); db.run('UPDATE debts SET name=?,direction=?,principal=?,paid=?,interest_rate=?,due_date=?,note=?,min_payment=? WHERE id=? AND user_id=?', [...debtParams(req.body || {}), req.params.id, U(req)]); return db.get('SELECT * FROM debts WHERE id=?', [req.params.id]); }));
  app.delete('/api/debts/:id', wrap(req => { owns('debts', req.params.id, U(req)); db.run('DELETE FROM debts WHERE id=? AND user_id=?', [req.params.id, U(req)]); return { ok: true }; }));
  app.post('/api/debts/:id/payment', wrap(req => {
    owns('debts', req.params.id, U(req));
    const amount = round2(req.body?.amount); if (!(amount > 0)) throw new HttpError(400, 'Enter a positive amount');
    const debt = db.get('SELECT * FROM debts WHERE id=?', [req.params.id]);
    db.tx(() => {
      db.run('UPDATE debts SET paid=paid+? WHERE id=?', [amount, debt.id]);
      if (req.body?.account_id) {
        const acc = owns('accounts', req.body.account_id, U(req));
        fx.insertTx(U(req), { type: debt.direction === 'owe' ? 'expense' : 'income', amount: round2(fx.convert(amount, fx.mainCurrency(U(req)), fx.accountCurrency(acc, U(req)), U(req))), account_id: acc, date: today(), payee: debt.name, note: debt.direction === 'owe' ? 'Debt repayment' : 'Loan repayment received' });
      }
    });
    return db.get('SELECT * FROM debts WHERE id=?', [debt.id]);
  }));

  // ---- dashboard ----
  app.get('/api/dashboard', wrap(req => {
    const uid = U(req); const ym = req.query.month || today().slice(0, 7); const { start, end } = monthRange(ym);
    const accounts = balances(uid).filter(a => !a.archived);
    const assets = accounts.filter(a => a.balance_main > 0).reduce((s, a) => s + a.balance_main, 0);
    const liabilitiesAcc = accounts.filter(a => a.balance_main < 0).reduce((s, a) => s - a.balance_main, 0);
    const debts = db.all('SELECT * FROM debts WHERE user_id=?', [uid]);
    const owe = debts.filter(d => d.direction === 'owe').reduce((s, d) => s + Math.max(0, d.principal - d.paid), 0);
    const owed = debts.filter(d => d.direction === 'owed').reduce((s, d) => s + Math.max(0, d.principal - d.paid), 0);
    const m = db.get(`SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount_main END),0) inc, COALESCE(SUM(CASE WHEN type='expense' THEN amount_main END),0) exp
      FROM transactions WHERE user_id=? AND date BETWEEN ? AND ?`, [uid, start, end]);
    // 6-month cash flow
    const months = []; const [y, mo] = ym.split('-').map(Number);
    for (let i = 5; i >= 0; i--) { const d = new Date(Date.UTC(y, mo - 1 - i, 1)); months.push(d.toISOString().slice(0, 7)); }
    const flow = months.map(k => { const r = monthRange(k); const v = db.get(`SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount_main END),0) inc, COALESCE(SUM(CASE WHEN type='expense' THEN amount_main END),0) exp FROM transactions WHERE user_id=? AND date BETWEEN ? AND ?`, [uid, r.start, r.end]); return { month: k, income: round2(v.inc), expense: round2(v.exp) }; });
    // monthly summary: income / expenses / transfers for the last 12 months, per account currency and combined
    const sumMonths = []; for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(y, mo - 1 - i, 1)); sumMonths.push(d.toISOString().slice(0, 7)); }
    const sumRange = { start: monthRange(sumMonths[11]).start, end };
    const sumRows = db.all(`SELECT substr(t.date,1,7) month, COALESCE(a.currency, ?) cur, t.type, SUM(t.amount) amt, SUM(COALESCE(t.amount_main, t.amount)) amt_main, COUNT(*) n
      FROM transactions t LEFT JOIN accounts a ON a.id=t.account_id WHERE t.user_id=? AND t.date BETWEEN ? AND ? GROUP BY month, cur, t.type`, [req.user.currency, uid, sumRange.start, sumRange.end]);
    const blank = () => ({ income: 0, expense: 0, transfer: 0, count: 0 });
    const perCur = {}, combined = {};
    sumRows.forEach(r => {
      const c = (perCur[r.cur] = perCur[r.cur] || {}); const m = (c[r.month] = c[r.month] || blank()); m[r.type] += r.amt; m.count += r.n;
      const k = (combined[r.month] = combined[r.month] || blank()); k[r.type] += r.amt_main; k.count += r.n;
    });
    const tidy = (src) => sumMonths.map(k => { const v = src[k] || blank(); return { month: k, income: round2(v.income), expense: round2(v.expense), transfer: round2(v.transfer), net: round2(v.income - v.expense), count: v.count }; });
    const monthly = { months: sumMonths, combined: tidy(combined),
      byCurrency: Object.keys(perCur).sort((a, b) => (a === req.user.currency ? -1 : b === req.user.currency ? 1 : a.localeCompare(b))).map(c => ({ currency: c, rows: tidy(perCur[c]) })) };
    const byCategory = db.all(`SELECT t.category_id AS id, COALESCE(c.name,'Uncategorised') name, COALESCE(c.color,'#94a3b8') color, COALESCE(c.icon,'•') icon, SUM(t.amount_main) total
      FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.type='expense' AND t.date BETWEEN ? AND ? GROUP BY t.category_id ORDER BY total DESC`, [uid, start, end]).map(r => ({ ...r, total: round2(r.total) }));
    const in30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const upcoming = db.all(`${BILL_SELECT} WHERE b.user_id=? AND b.active=1 AND b.next_due<=? ORDER BY b.next_due LIMIT 8`, [uid, in30]);
    const recent = db.all(`${TX_SELECT} WHERE t.user_id=? ORDER BY t.date DESC, t.id DESC LIMIT 8`, [uid]);
    const goals = db.all('SELECT * FROM goals WHERE user_id=? ORDER BY deadline IS NULL, deadline LIMIT 4', [uid]);
    const daysInMonth = Number(end.slice(8)); const isCurrent = ym === today().slice(0, 7);
    const dayNow = isCurrent ? Number(today().slice(8)) : daysInMonth;
    // the same figures kept in each currency's own money (no conversion)
    const main = req.user.currency, byCur = {};
    const slot = c => (byCur[c] = byCur[c] || { currency: c, assets: 0, owed: 0, income: 0, expense: 0, lastExpense: 0, accounts: 0 });
    slot(main);
    accounts.forEach(a => { const b = slot(a.currency); b.accounts++; if (a.balance >= 0) b.assets += a.balance; else b.owed -= a.balance; });
    slot(main).assets += owed; slot(main).owed += owe; // debts & loans are recorded in the main currency
    const curSum = (from, to) => db.all(`SELECT COALESCE(a.currency, ?) cur, COALESCE(SUM(CASE WHEN t.type='income' THEN t.amount END),0) inc, COALESCE(SUM(CASE WHEN t.type='expense' THEN t.amount END),0) exp
      FROM transactions t LEFT JOIN accounts a ON a.id=t.account_id WHERE t.user_id=? AND t.date BETWEEN ? AND ? GROUP BY cur`, [main, uid, from, to]);
    curSum(start, end).forEach(r => { const b = slot(r.cur); b.income += r.inc; b.expense += r.exp; });
    if (months[4]) { const lr = monthRange(months[4]); curSum(lr.start, lr.end).forEach(r => { slot(r.cur).lastExpense += r.exp; }); }
    const byCurrency = Object.values(byCur).map(b => ({ ...b, assets: round2(b.assets), owed: round2(b.owed), income: round2(b.income), expense: round2(b.expense), lastExpense: round2(b.lastExpense),
      netWorth: round2(b.assets - b.owed), saved: round2(b.income - b.expense), savingsRate: b.income ? Math.round((b.income - b.expense) / b.income * 100) : 0 }))
      .filter(b => b.currency === main || b.accounts || b.income || b.expense)
      .sort((a, b) => (a.currency === main ? -1 : b.currency === main ? 1 : a.currency.localeCompare(b.currency)));
    return {
      currency: main, byCurrency, monthly,
      month: ym,
      netWorth: round2(assets - liabilitiesAcc - owe + owed), assets: round2(assets + owed), liabilities: round2(liabilitiesAcc + owe),
      income: round2(m.inc), expense: round2(m.exp), savingsRate: m.inc ? Math.round(((m.inc - m.exp) / m.inc) * 100) : 0,
      dailyAvg: round2(m.exp / Math.max(1, dayNow)), lastMonthExpense: flow[4] ? flow[4].expense : 0,
      accounts, flow, byCategory, budgets: budgetsFor(uid, ym), upcoming, recent, goals
    };
  }));

  // ---- reports ----
  app.get('/api/reports', wrap(req => {
    const uid = U(req); const to = req.query.to || today();
    const from = req.query.from || new Date(Date.UTC(Number(to.slice(0, 4)), Number(to.slice(5, 7)) - 12, 1)).toISOString().slice(0, 10);
    const monthly = db.all(`SELECT substr(date,1,7) month, COALESCE(SUM(CASE WHEN type='income' THEN amount_main END),0) income, COALESCE(SUM(CASE WHEN type='expense' THEN amount_main END),0) expense
      FROM transactions WHERE user_id=? AND date BETWEEN ? AND ? GROUP BY month ORDER BY month`, [uid, from, to]).map(r => ({ month: r.month, income: round2(r.income), expense: round2(r.expense), net: round2(r.income - r.expense) }));
    const cat = kind => db.all(`SELECT t.category_id AS id, COALESCE(c.name,'Uncategorised') name, COALESCE(c.color,'#94a3b8') color, COALESCE(c.icon,'•') icon, SUM(t.amount_main) total, COUNT(*) count
      FROM transactions t LEFT JOIN categories c ON c.id=t.category_id WHERE t.user_id=? AND t.type=? AND t.date BETWEEN ? AND ? GROUP BY t.category_id ORDER BY total DESC`, [uid, kind, from, to]).map(r => ({ ...r, total: round2(r.total) }));
    const payees = db.all(`SELECT payee, SUM(amount_main) total, COUNT(*) count FROM transactions WHERE user_id=? AND type='expense' AND payee IS NOT NULL AND date BETWEEN ? AND ? GROUP BY payee ORDER BY total DESC LIMIT 10`, [uid, from, to]).map(r => ({ ...r, total: round2(r.total) }));
    const income = monthly.reduce((s, r) => s + r.income, 0), expense = monthly.reduce((s, r) => s + r.expense, 0);
    return { from, to, monthly, expenseByCategory: cat('expense'), incomeByCategory: cat('income'), topPayees: payees, totals: { income: round2(income), expense: round2(expense), net: round2(income - expense), avgMonthlyExpense: round2(expense / Math.max(1, monthly.length)) } };
  }));

  // ---- CSV export / import ----
  const csvEsc = v => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  app.get('/api/export/transactions.csv', (req, res) => {
    const rows = db.all(`${TX_SELECT} WHERE t.user_id=? ORDER BY t.date`, [U(req)]);
    const head = ['date', 'type', 'amount', 'currency', 'account', 'to_account', 'to_amount', 'category', 'payee', 'note', 'tags', 'amount_' + req.user.currency.toLowerCase(), 'paid_currency', 'paid_amount'];
    const body = rows.map(r => [r.date, r.type, r.amount, r.account_currency, r.account_name, r.to_account_name, r.to_amount, r.category_name, r.payee, r.note, r.tags, r.amount_main, r.orig_currency, r.orig_amount].map(csvEsc).join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="moneydesk-transactions-${today()}.csv"`);
    res.send('﻿' + [head.join(','), ...body].join('\n'));
  });

  function parseCSV(text) {
    const rows = []; let row = [], field = '', q = false;
    text = text.replace(/^﻿/, '');
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(field); rows.push(row); row = []; field = ''; }
      else field += ch;
    }
    if (field || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(c => c.trim() !== ''));
  }
  app.post('/api/import/transactions', wrap(req => {
    const uid = U(req);
    const text = typeof req.body === 'string' ? req.body : req.body?.csv;
    if (!text) throw new HttpError(400, 'No CSV content received');
    const rows = parseCSV(text); if (rows.length < 2) throw new HttpError(400, 'CSV has no data rows');
    const head = rows[0].map(h => h.trim().toLowerCase());
    const col = n => head.indexOf(n);
    if (col('date') < 0 || col('amount') < 0) throw new HttpError(400, 'CSV needs at least "date" and "amount" columns');
    const defaultAccount = req.query.account_id ? owns('accounts', req.query.account_id, uid) : (db.get('SELECT id FROM accounts WHERE user_id=? ORDER BY id LIMIT 1', [uid]) || {}).id;
    const findOrCreate = (table, name, extra) => {
      if (!name) return null;
      const r = db.get(`SELECT id FROM ${table} WHERE user_id=? AND lower(name)=lower(?)`, [uid, name.trim()]);
      if (r) return r.id;
      return table === 'accounts' ? db.run('INSERT INTO accounts(user_id,name,type) VALUES(?,?,?)', [uid, name.trim(), 'bank']).id
        : db.run('INSERT INTO categories(user_id,name,kind) VALUES(?,?,?)', [uid, name.trim(), extra]).id;
    };
    let imported = 0; const errors = [];
    db.tx(() => {
      rows.slice(1).forEach((r, i) => {
        try {
          const g = n => (col(n) >= 0 ? (r[col(n)] || '').trim() : '');
          let amount = Number(g('amount').replace(/[^0-9.\-]/g, ''));
          let type = g('type').toLowerCase();
          if (!['income', 'expense', 'transfer'].includes(type)) type = amount < 0 ? 'expense' : 'income';
          amount = Math.abs(amount);
          const date = g('date'); const d = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : (isNaN(Date.parse(date)) ? null : new Date(date).toISOString().slice(0, 10));
          if (!d || !amount) throw new Error('invalid date or amount');
          const account_id = findOrCreate('accounts', g('account')) || defaultAccount;
          const to_account_id = type === 'transfer' ? findOrCreate('accounts', g('to_account')) : null;
          const category_id = type === 'transfer' ? null : findOrCreate('categories', g('category'), type);
          fx.insertTx(uid, { type, amount: round2(amount), account_id, to_account_id, category_id, date: d, payee: g('payee') || null, note: g('note') || null, tags: g('tags') || null });
          imported++;
        } catch (e) { errors.push(`Row ${i + 2}: ${e.message}`); }
      });
    });
    return { imported, skipped: errors.length, errors: errors.slice(0, 20) };
  }));

  // ---- full backup / restore (JSON) ----
  const TABLES = ['accounts', 'categories', 'transactions', 'budgets', 'bills', 'goals', 'debts'];
  app.get('/api/backup', (req, res) => {
    const data = { app: 'MoneyDesk 360', version: 1, exported_at: new Date().toISOString(), user: publicUser(req.user) };
    TABLES.forEach(t => { data[t] = db.all(`SELECT * FROM ${t} WHERE user_id=?`, [U(req)]); });
    data.plan_profile = plan.getProfile(U(req));
    data.fx_rates = Object.fromEntries(db.all('SELECT code, per_usd FROM fx_rates WHERE user_id=?', [U(req)]).map(r => [r.code, r.per_usd]));
    res.setHeader('Content-Disposition', `attachment; filename="moneydesk-backup-${today()}.json"`);
    res.json(data);
  });
  app.post('/api/restore', wrap(req => {
    const data = req.body; const uid = U(req);
    if (!data || data.app !== 'MoneyDesk 360') throw new HttpError(400, 'This is not a MoneyDesk 360 backup file');
    db.tx(() => {
      [...TABLES].reverse().forEach(t => db.run(`DELETE FROM ${t} WHERE user_id=?`, [uid]));
      db.run('DELETE FROM notifications WHERE user_id=?', [uid]);
      const map = { accounts: {}, categories: {} };
      const ins = (t, row, fields) => db.run(`INSERT INTO ${t}(user_id,${fields.join(',')}) VALUES(?,${fields.map(() => '?').join(',')})`, [uid, ...fields.map(f => row[f])]).id;
      (data.accounts || []).forEach(r => { map.accounts[r.id] = ins('accounts', r, ['name', 'type', 'opening_balance', 'credit_limit', 'color', 'archived', 'currency']); });
      (data.categories || []).forEach(r => { map.categories[r.id] = ins('categories', r, ['name', 'kind', 'color', 'icon']); });
      const A = id => map.accounts[id] ?? null, C = id => map.categories[id] ?? null;
      (data.transactions || []).forEach(r => ins('transactions', { ...r, account_id: A(r.account_id), to_account_id: A(r.to_account_id), category_id: C(r.category_id) }, ['type', 'amount', 'account_id', 'to_account_id', 'category_id', 'date', 'payee', 'note', 'tags', 'amount_main', 'to_amount', 'orig_currency', 'orig_amount']));
      (data.budgets || []).forEach(r => C(r.category_id) && ins('budgets', { ...r, category_id: C(r.category_id) }, ['category_id', 'amount']));
      (data.bills || []).forEach(r => ins('bills', { ...r, account_id: A(r.account_id), category_id: C(r.category_id) }, ['name', 'amount', 'account_id', 'category_id', 'frequency', 'next_due', 'active', 'remind_days', 'autopay', 'notes', 'payee']));
      (data.goals || []).forEach(r => ins('goals', r, ['name', 'target', 'saved', 'deadline', 'color']));
      (data.debts || []).forEach(r => ins('debts', r, ['name', 'direction', 'principal', 'paid', 'interest_rate', 'due_date', 'note', 'min_payment']));
      if (data.plan_profile) plan.saveProfile(uid, data.plan_profile);
      if (data.fx_rates) fx.saveRates(uid, data.fx_rates, 'backup');
    });
    return { ok: true };
  }));

  // ---- reset / remove sample data ----
  const SAMPLE = {
    accounts: ['Main Bank Account', 'Savings', 'Credit Card', 'Investment Portfolio (VWRA)'],
    bills: ['Rent', 'Electricity', 'Mobile & Internet', 'Netflix', 'Water Bill', 'Gym Membership', 'Car Insurance'],
    goals: ['Emergency Fund', 'Umrah Trip', 'New Laptop'],
    debts: ['Car Loan', 'Personal Finance', 'Loan to Ahmed'],
    payees: ['Employer', 'Landlord', 'SEC Electricity', 'STC', 'Panda', 'Tamimi Markets', 'Lulu', 'Al Baik', 'Cafe', 'Aldrees', 'Petromin', 'Amazon', 'Netflix', 'Family transfer', 'Ehsan', 'Monthly saving', 'Card payment', 'Freelance project'],
    budgets: [['Groceries', 1800], ['Dining Out', 700], ['Transport & Fuel', 700], ['Shopping', 800], ['Utilities', 450]]
  };
  const inList = a => a.map(() => '?').join(',');
  app.post('/api/reset', wrap(req => {
    const uid = U(req); const mode = req.body?.mode;
    if (mode === 'sample') {
      const counts = db.tx(() => {
        const accIds = db.all(`SELECT id FROM accounts WHERE user_id=? AND name IN (${inList(SAMPLE.accounts)})`, [uid, ...SAMPLE.accounts]).map(r => r.id);
        let tx = 0;
        if (accIds.length) tx += db.run(`DELETE FROM transactions WHERE user_id=? AND (account_id IN (${inList(accIds)}) OR to_account_id IN (${inList(accIds)}))`, [uid, ...accIds, ...accIds]).changes;
        tx += db.run(`DELETE FROM transactions WHERE user_id=? AND payee IN (${inList(SAMPLE.payees)})`, [uid, ...SAMPLE.payees]).changes;
        const bills = db.all(`SELECT id FROM bills WHERE user_id=? AND name IN (${inList(SAMPLE.bills)})`, [uid, ...SAMPLE.bills]).map(r => r.id);
        bills.forEach(id => { db.run('UPDATE transactions SET bill_id=NULL WHERE bill_id=?', [id]); db.run("DELETE FROM notifications WHERE ref_type='bill' AND ref_id=?", [id]); });
        const b = db.run(`DELETE FROM bills WHERE user_id=? AND name IN (${inList(SAMPLE.bills)})`, [uid, ...SAMPLE.bills]).changes;
        const g = db.run(`DELETE FROM goals WHERE user_id=? AND name IN (${inList(SAMPLE.goals)})`, [uid, ...SAMPLE.goals]).changes;
        const d = db.run(`DELETE FROM debts WHERE user_id=? AND name IN (${inList(SAMPLE.debts)})`, [uid, ...SAMPLE.debts]).changes;
        SAMPLE.budgets.forEach(([c, a]) => db.run('DELETE FROM budgets WHERE user_id=? AND amount=? AND category_id=(SELECT id FROM categories WHERE user_id=? AND name=?)', [uid, a, uid, c]));
        const a = accIds.length ? db.run(`DELETE FROM accounts WHERE id IN (${inList(accIds)})`, accIds).changes : 0;
        db.run("UPDATE accounts SET opening_balance=0 WHERE user_id=? AND type='cash' AND name='Cash Wallet' AND opening_balance=3000", [uid]);
        db.run('DELETE FROM notifications WHERE user_id=?', [uid]);
        return { accounts: a, transactions: tx, bills: b, goals: g, debts: d };
      });
      return { ok: true, removed: counts };
    }
    if (mode === 'all') {
      if (req.body?.confirm !== 'RESET') throw new HttpError(400, 'Type RESET to confirm');
      db.tx(() => {
        ['transactions', 'budgets', 'bills', 'goals', 'debts', 'notifications', 'push_subscriptions', 'plan_profiles', 'notification_settings', 'fx_rates'].forEach(t => db.run(`DELETE FROM ${t} WHERE user_id=?`, [uid]));
        db.run('DELETE FROM accounts WHERE user_id=?', [uid]);
        db.run('DELETE FROM categories WHERE user_id=?', [uid]);
        DEFAULT_CATEGORIES.forEach(c => db.run('INSERT INTO categories(user_id,name,kind,color,icon) VALUES(?,?,?,?,?)', [uid, ...c]));
        db.run('INSERT INTO accounts(user_id,name,type,opening_balance,color) VALUES(?,?,?,?,?)', [uid, 'Cash Wallet', 'cash', 0, '#16a34a']);
      });
      return { ok: true };
    }
    throw new HttpError(400, 'Unknown reset mode');
  }));
  app.delete('/api/me', wrap(req => {
    if (!bcrypt.compareSync(req.body?.password || '', req.user.password_hash)) throw new HttpError(400, 'Password is incorrect');
    const uid = U(req);
    db.tx(() => {
      ['transactions', 'budgets', 'bills', 'goals', 'debts', 'notifications', 'push_subscriptions', 'plan_profiles', 'notification_settings', 'fx_rates', 'accounts', 'categories'].forEach(t => db.run(`DELETE FROM ${t} WHERE user_id=?`, [uid]));
      db.run('DELETE FROM users WHERE id=?', [uid]);
    });
    return { ok: true };
  }));

  // ---- demo data ----
  app.post('/api/demo', wrap(req => {
    const uid = U(req);
    const cat = n => (db.get('SELECT id FROM categories WHERE user_id=? AND name=?', [uid, n]) || {}).id;
    db.tx(() => {
      const bank = db.run('INSERT INTO accounts(user_id,name,type,opening_balance,color) VALUES(?,?,?,?,?)', [uid, 'Main Bank Account', 'bank', 12000, '#0f766e']).id;
      const sav = db.run('INSERT INTO accounts(user_id,name,type,opening_balance,color) VALUES(?,?,?,?,?)', [uid, 'Savings', 'savings', 25000, '#7c3aed']).id;
      const cc = db.run('INSERT INTO accounts(user_id,name,type,opening_balance,credit_limit,color) VALUES(?,?,?,?,?,?)', [uid, 'Credit Card', 'credit', 0, 15000, '#dc2626']).id;
      const cash = (db.get("SELECT id FROM accounts WHERE user_id=? AND type='cash' LIMIT 1", [uid]) || {}).id || bank;
      db.run('UPDATE accounts SET opening_balance=3000 WHERE id=? AND opening_balance=0', [cash]);
      const now = new Date();
      for (let m = 5; m >= 0; m--) {
        const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
        const ds = day => { const d = new Date(base); d.setUTCDate(Math.min(day, 28)); const s = d.toISOString().slice(0, 10); return s > today() ? null : s; };
        const add = (type, amt, acc, c, day, payee, to) => { const d = ds(day); if (d) fx.insertTx(uid, { type, amount: amt, account_id: acc, to_account_id: to || null, category_id: c ? cat(c) : null, date: d, payee }); };
        const r = k => Math.round((0.8 + Math.random() * 0.4) * k);
        add('income', 14500, bank, 'Salary', 1, 'Employer');
        add('expense', 4200, bank, 'Rent & Housing', 2, 'Landlord');
        add('expense', r(380), bank, 'Utilities', 5, 'SEC Electricity');
        add('expense', 199, cc, 'Phone & Internet', 6, 'STC');
        add('expense', r(650), cc, 'Groceries', 4, 'Panda'); add('expense', r(540), cc, 'Groceries', 15, 'Tamimi Markets'); add('expense', r(420), cash, 'Groceries', 24, 'Lulu');
        add('expense', r(260), cc, 'Dining Out', 9, 'Al Baik'); add('expense', r(340), cc, 'Dining Out', 20, 'Cafe');
        add('expense', r(300), bank, 'Transport & Fuel', 7, 'Aldrees'); add('expense', r(280), bank, 'Transport & Fuel', 21, 'Petromin');
        add('expense', r(700), cc, 'Shopping', 12, 'Amazon'); add('expense', 55, cc, 'Subscriptions', 10, 'Netflix');
        add('expense', r(1500), bank, 'Family Support', 3, 'Family transfer'); add('expense', r(200), bank, 'Charity', 16, 'Ehsan');
        add('transfer', 2000, bank, null, 2, 'Monthly saving', sav);
        add('transfer', r(2200), bank, null, 25, 'Card payment', cc);
        if (m % 2 === 0) add('income', r(1200), bank, 'Business', 18, 'Freelance project');
      }
      [['Groceries', 1800], ['Dining Out', 700], ['Transport & Fuel', 700], ['Shopping', 800], ['Utilities', 450]].forEach(([c, a]) => db.run('INSERT OR REPLACE INTO budgets(user_id,category_id,amount) VALUES(?,?,?)', [uid, cat(c), a]));
      const nd = d => { const x = new Date(); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };
      [['Rent', 4200, 'Rent & Housing', 'monthly', nd(12), 5, 0, 'Landlord'], ['Electricity', 380, 'Utilities', 'monthly', nd(1), 3, 0, 'SEC'], ['Mobile & Internet', 199, 'Phone & Internet', 'monthly', nd(8), 3, 0, 'STC'],
       ['Netflix', 55, 'Subscriptions', 'monthly', nd(9), 1, 1, 'Netflix'], ['Water Bill', 120, 'Utilities', 'monthly', nd(-2), 3, 0, 'NWC'], ['Gym Membership', 300, 'Health', 'monthly', nd(0), 2, 0, 'Fitness Time'], ['Car Insurance', 2400, 'Insurance', 'yearly', nd(45), 14, 0, 'Tawuniya']]
        .forEach(([n, a, c, f, d, r, ap, py]) => db.run('INSERT INTO bills(user_id,name,amount,account_id,category_id,frequency,next_due,remind_days,autopay,payee) VALUES(?,?,?,?,?,?,?,?,?,?)', [uid, n, a, bank, cat(c), f, d, r, ap, py]));
      db.run('INSERT INTO goals(user_id,name,target,saved,deadline,color) VALUES(?,?,?,?,?,?)', [uid, 'Emergency Fund', 45000, 25000, nd(240), '#0f766e']);
      db.run('INSERT INTO goals(user_id,name,target,saved,deadline,color) VALUES(?,?,?,?,?,?)', [uid, 'Umrah Trip', 8000, 3500, nd(120), '#7c3aed']);
      db.run('INSERT INTO goals(user_id,name,target,saved,deadline,color) VALUES(?,?,?,?,?,?)', [uid, 'New Laptop', 6000, 1800, nd(90), '#ea580c']);
      db.run('INSERT INTO debts(user_id,name,direction,principal,paid,interest_rate,due_date,note,min_payment) VALUES(?,?,?,?,?,?,?,?,?)', [uid, 'Car Loan', 'owe', 60000, 22000, 3.5, nd(700), 'Bank auto financing', 1650]);
      db.run('INSERT INTO debts(user_id,name,direction,principal,paid,interest_rate,due_date,note,min_payment) VALUES(?,?,?,?,?,?,?,?,?)', [uid, 'Personal Finance', 'owe', 20000, 8000, 11, nd(500), 'Bank personal loan', 600]);
      db.run('INSERT INTO accounts(user_id,name,type,opening_balance,color) VALUES(?,?,?,?,?)', [uid, 'Investment Portfolio (VWRA)', 'investment', 18000, '#2563eb']);
      plan.saveProfile(uid, { age: 32, retirement_age: 60, gold_price: '', zakat_date: nd(40), gold_grams: 50 });
      db.run('INSERT INTO debts(user_id,name,direction,principal,paid,interest_rate,due_date,note) VALUES(?,?,?,?,?,?,?,?)', [uid, 'Loan to Ahmed', 'owed', 3000, 1000, 0, nd(6), 'Personal loan']);
      // link past rent/utility payments to their bills so payment history has data
      const rent = db.get("SELECT id FROM bills WHERE user_id=? AND name='Rent'", [uid]).id;
      db.run("UPDATE transactions SET bill_id=? WHERE user_id=? AND payee='Landlord'", [rent, uid]);
    });
    notify.checkUser(uid);
    return { ok: true };
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
  if (!IS_BROWSER) app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    const status = err.status || 500;
    if (status === 500) console.error(err);
    res.status(status).json({ error: status === 500 ? 'Something went wrong on the server' : err.message });
  });
  return app;
}

// ---------- start ----------
async function start({ port = 4360, host = '0.0.0.0', dataDir } = {}) {
  const dir = dataDir || process.env.MONEYDESK_DATA || path.join(__dirname, '..', 'data');
  fs.mkdirSync(dir, { recursive: true });
  await db.init(path.join(dir, 'moneydesk.sqlite'));
  const secretFile = path.join(dir, '.jwt-secret');
  const jwtSecret = process.env.JWT_SECRET || (fs.existsSync(secretFile) ? fs.readFileSync(secretFile, 'utf8') : (() => { const s = crypto.randomBytes(48).toString('hex'); fs.writeFileSync(secretFile, s); return s; })());
  notify.init({ dataDir: dir });
  const app = createApp({ jwtSecret });
  return new Promise((resolve, reject) => {
    const server = app.listen(port, host, () => resolve({ server, port: server.address().port }));
    server.on('error', reject);
  });
}

module.exports = { start, createApp, addPeriod, notify };
