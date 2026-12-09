// MoneyDesk 360 – Notifications & Reminders engine
// Creates in-app notifications (deduplicated), then delivers them to desktop (Electron), phone (Web Push) and email.
const fs = require('fs');
const path = require('path');
const EventEmitter = require('events');
const db = require('./db');

const events = new EventEmitter();
let webpush = null, vapid = null, mailer = null, timer = null;

const DEFAULTS = {
  bills: true,              // reminders before a bill is due
  bill_overdue: true,       // overdue alerts (repeated every 3 days until paid)
  autopay_notify: true,     // tell me when an auto-pay bill was recorded
  default_remind_days: 3,
  reminder_hour: 9,         // local hour from which reminders are sent (0 = any time)
  budgets: true, budget_warn_pct: 80,
  low_balance: true, low_balance_amount: 500,
  large_tx: true, large_tx_amount: 2000,
  goals: true,
  debts: true,
  channel_desktop: true,    // desktop / browser pop-ups
  channel_push: true,       // phone push (needs https)
  channel_email: false      // email (needs SMTP configured on the server)
};

// ---------- helpers ----------
const round2 = n => Math.round((Number(n) || 0) * 100) / 100;
function localNow(tz) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
    const g = t => parts.find(p => p.type === t).value;
    return { date: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) % 24 };
  } catch { const d = new Date(); return { date: d.toISOString().slice(0, 10), hour: d.getUTCHours() }; }
}
const dayDiff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5); // a - b in days
function addPeriod(dateStr, freq) {
  const d = new Date(dateStr + 'T00:00:00Z'); const day = d.getUTCDate();
  const addMonths = m => { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); };
  if (freq === 'weekly') d.setUTCDate(d.getUTCDate() + 7);
  else if (freq === 'biweekly') d.setUTCDate(d.getUTCDate() + 14);
  else if (freq === 'quarterly') addMonths(3);
  else if (freq === 'yearly') addMonths(12);
  else addMonths(1);
  return d.toISOString().slice(0, 10);
}
const fmtMoney = (n, cur) => `${cur || 'SAR'} ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDate = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- settings ----------
function getSettings(userId) {
  const row = db.get('SELECT json FROM notification_settings WHERE user_id=?', [userId]);
  let saved = {}; try { saved = JSON.parse(row?.json || '{}'); } catch {}
  return { ...DEFAULTS, ...saved };
}
function saveSettings(userId, patch) {
  const next = { ...getSettings(userId) };
  for (const k of Object.keys(DEFAULTS)) {
    if (patch[k] === undefined) continue;
    next[k] = typeof DEFAULTS[k] === 'boolean' ? !!patch[k] : Math.max(0, Number(patch[k]) || 0);
  }
  next.reminder_hour = Math.min(23, next.reminder_hour);
  db.run('INSERT INTO notification_settings(user_id,json) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET json=excluded.json', [userId, JSON.stringify(next)]);
  return next;
}

// ---------- create + deliver ----------
function create(userId, n) {
  const r = db.run(`INSERT OR IGNORE INTO notifications(user_id,type,severity,title,body,link,ref_type,ref_id,ref_key) VALUES(?,?,?,?,?,?,?,?,?)`,
    [userId, n.type, n.severity || 'info', n.title, n.body || null, n.link || null, n.ref_type || null, n.ref_id || null, n.ref_key || null]);
  if (!r.changes) return null; // already sent
  const row = db.get('SELECT * FROM notifications WHERE user_id=? AND id=(SELECT MAX(id) FROM notifications WHERE user_id=?)', [userId, userId]);
  deliver(userId, row);
  return row;
}

function deliver(userId, row) {
  const s = getSettings(userId);
  events.emit('created', { userId, notification: row, desktop: s.channel_desktop });
  if (s.channel_push && webpush) {
    const payload = JSON.stringify({ title: row.title, body: row.body || '', url: '/#/' + (row.link || 'notifications'), tag: row.ref_key || 'md-' + row.id, id: row.id });
    db.all('SELECT * FROM push_subscriptions WHERE user_id=?', [userId]).forEach(sub => {
      webpush.sendNotification(JSON.parse(sub.json), payload, { TTL: 86400 }).catch(err => {
        if (err.statusCode === 404 || err.statusCode === 410) db.run('DELETE FROM push_subscriptions WHERE id=?', [sub.id]);
      });
    });
  }
  if (s.channel_email && mailer) {
    const user = db.get('SELECT email,name FROM users WHERE id=?', [userId]);
    mailer.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER, to: user.email,
      subject: `MoneyDesk 360 · ${row.title}`,
      text: `Hi ${user.name},\n\n${row.title}\n${row.body || ''}\n\n— MoneyDesk 360`,
      html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px"><h2 style="color:#0f766e;margin:0 0 6px">MoneyDesk 360</h2><p>Hi ${escapeHtml(user.name)},</p><div style="border-left:4px solid ${row.severity === 'danger' ? '#dc2626' : row.severity === 'warning' ? '#d97706' : '#0f766e'};padding:8px 14px;background:#f8fafc"><strong>${escapeHtml(row.title)}</strong><br>${escapeHtml(row.body || '')}</div></div>`
    }).catch(e => console.warn('Email failed:', e.message));
  }
}
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function markRefRead(userId, refType, refId) {
  db.run('UPDATE notifications SET read=1 WHERE user_id=? AND ref_type=? AND ref_id=? AND read=0', [userId, refType, refId]);
}

// ---------- bill payments (shared by "Paid" button and auto-pay) ----------
function recordBillPayment(userId, bill, { amount, date, account_id, auto } = {}) {
  const acc = account_id || bill.account_id;
  if (!acc) throw Object.assign(new Error('Choose an account to pay this bill from'), { status: 400 });
  if (!db.get('SELECT id FROM accounts WHERE id=? AND user_id=?', [acc, userId])) throw Object.assign(new Error('Invalid account'), { status: 400 });
  const paidDate = date || localNow(db.get('SELECT tz FROM users WHERE id=?', [userId])?.tz).date;
  const next = addPeriod(bill.next_due, bill.frequency);
  require('./fx').insertTx(userId, { type: 'expense', amount: round2(amount || bill.amount), account_id: acc, category_id: bill.category_id, date: paidDate, payee: bill.payee || bill.name, note: `${auto ? 'Auto-pay' : 'Bill payment'} · due ${bill.next_due}`, bill_id: bill.id });
  db.run('UPDATE bills SET next_due=? WHERE id=?', [next, bill.id]);
  markRefRead(userId, 'bill', bill.id);
  return next;
}
function skipBill(userId, bill) {
  const next = addPeriod(bill.next_due, bill.frequency);
  db.run('UPDATE bills SET next_due=? WHERE id=?', [next, bill.id]);
  markRefRead(userId, 'bill', bill.id);
  return next;
}

// ---------- the checks ----------
function checkUser(userId) {
  const user = db.get('SELECT * FROM users WHERE id=?', [userId]);
  if (!user) return;
  const s = getSettings(userId);
  const { date: today, hour } = localNow(user.tz);
  const cur = user.currency;
  const remindNow = hour >= (s.reminder_hour || 0);

  // --- Bills ---
  db.all(`SELECT b.*, a.name AS account_name FROM bills b LEFT JOIN accounts a ON a.id=b.account_id WHERE b.user_id=? AND b.active=1`, [userId]).forEach(bill => {
    // Auto-pay: record every cycle that has come due (catch-up capped at 24 cycles)
    if (bill.autopay && bill.account_id && bill.next_due <= today) {
      let guard = 0;
      while (bill.next_due <= today && guard++ < 24) {
        const due = bill.next_due;
        bill.next_due = recordBillPayment(userId, bill, { date: due, auto: true });
        if (s.autopay_notify) create(userId, { type: 'bill_autopaid', severity: 'success', title: `Auto-paid: ${bill.name}`, body: `${fmtMoney(bill.amount, cur)} recorded from ${bill.account_name} (due ${fmtDate(due)}). Next due ${fmtDate(bill.next_due)}.`, link: 'bills', ref_type: 'bill_paid', ref_id: bill.id, ref_key: `bill:${bill.id}:${due}:autopaid` });
      }
      return;
    }
    if (!remindNow) return;
    const days = dayDiff(bill.next_due, today);
    const remind = bill.remind_days ?? s.default_remind_days;
    const base = { link: 'bills', ref_type: 'bill', ref_id: bill.id };
    const amt = fmtMoney(bill.amount, cur);
    if (days < 0) {
      if (!s.bill_overdue) return;
      const n = -days;
      create(userId, { ...base, type: 'bill_overdue', severity: 'danger', title: `Overdue: ${bill.name}`, body: `${amt} was due on ${fmtDate(bill.next_due)} — ${plural(n, 'day')} ago. Mark it paid or skip this cycle.`, ref_key: `bill:${bill.id}:${bill.next_due}:overdue:${Math.floor((n - 1) / 3)}` });
    } else if (!s.bills) {
      return;
    } else if (days === 0) {
      create(userId, { ...base, type: 'bill_due', severity: 'warning', title: `Due today: ${bill.name}`, body: `${amt} is due today${bill.account_name ? ` from ${bill.account_name}` : ''}.`, ref_key: `bill:${bill.id}:${bill.next_due}:today` });
    } else if (days === 1 && remind >= 1) {
      create(userId, { ...base, type: 'bill_due', severity: 'warning', title: `Due tomorrow: ${bill.name}`, body: `${amt} is due on ${fmtDate(bill.next_due)}.`, ref_key: `bill:${bill.id}:${bill.next_due}:tomorrow` });
    } else if (days > 1 && days <= remind) {
      create(userId, { ...base, type: 'bill_due', severity: 'info', title: `${bill.name} due in ${days} days`, body: `${amt} is due on ${fmtDate(bill.next_due)}.`, ref_key: `bill:${bill.id}:${bill.next_due}:upcoming` });
    }
  });

  if (!remindNow) return;
  const ym = today.slice(0, 7);
  const monthEnd = new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);

  // --- Budgets ---
  if (s.budgets) {
    db.all(`SELECT b.*, c.name AS category_name, COALESCE((SELECT SUM(amount_main) FROM transactions WHERE user_id=b.user_id AND category_id=b.category_id AND type='expense' AND date BETWEEN ? AND ?),0) AS spent
      FROM budgets b JOIN categories c ON c.id=b.category_id WHERE b.user_id=?`, [ym + '-01', monthEnd, userId]).forEach(b => {
      const pct = b.amount ? Math.round(b.spent / b.amount * 100) : 0;
      if (pct >= 100) create(userId, { type: 'budget', severity: 'danger', title: `Over budget: ${b.category_name}`, body: `You've spent ${fmtMoney(b.spent, cur)} of your ${fmtMoney(b.amount, cur)} budget (${pct}%).`, link: 'budgets', ref_type: 'budget', ref_id: b.id, ref_key: `budget:${b.id}:${ym}:over` });
      else if (pct >= s.budget_warn_pct) create(userId, { type: 'budget', severity: 'warning', title: `${b.category_name} budget at ${pct}%`, body: `${fmtMoney(b.amount - b.spent, cur)} left for the rest of the month.`, link: 'budgets', ref_type: 'budget', ref_id: b.id, ref_key: `budget:${b.id}:${ym}:warn` });
    });
  }

  // --- Low balance (once a week per account while it stays low) ---
  if (s.low_balance && s.low_balance_amount > 0) {
    db.all(`SELECT a.*, a.opening_balance
      + COALESCE((SELECT SUM(amount) FROM transactions WHERE account_id=a.id AND type='income'),0)
      - COALESCE((SELECT SUM(amount) FROM transactions WHERE account_id=a.id AND type IN ('expense','transfer')),0)
      + COALESCE((SELECT SUM(COALESCE(to_amount, amount)) FROM transactions WHERE to_account_id=a.id AND type='transfer'),0) AS balance
      FROM accounts a WHERE a.user_id=? AND a.archived=0 AND a.type NOT IN ('credit','investment')`, [userId]).forEach(a => {
      const fxm = require('./fx'); const acur = a.currency || cur; const balMain = fxm.convert(a.balance, acur, cur, userId);
      if (balMain < s.low_balance_amount) create(userId, { type: 'low_balance', severity: 'warning', title: `Low balance: ${a.name}`, body: `Balance is ${fmtMoney(a.balance, acur)}, below your ${fmtMoney(s.low_balance_amount, cur)} alert level.`, link: 'accounts', ref_type: 'account', ref_id: a.id, ref_key: `low:${a.id}:${ym}-w${Math.ceil(+today.slice(8) / 7)}` });
    });
  }

  // --- Goals ---
  if (s.goals) {
    db.all('SELECT * FROM goals WHERE user_id=?', [userId]).forEach(g => {
      if (g.saved >= g.target) return create(userId, { type: 'goal', severity: 'success', title: `Goal reached: ${g.name}`, body: `You've saved ${fmtMoney(g.saved, cur)} — target achieved!`, link: 'goals', ref_type: 'goal', ref_id: g.id, ref_key: `goal:${g.id}:reached:${g.target}` });
      if (g.deadline) { const d = dayDiff(g.deadline, today); if (d >= 0 && d <= 7) create(userId, { type: 'goal', severity: 'info', title: `${g.name}: deadline in ${plural(d, 'day')}`, body: `${fmtMoney(g.target - g.saved, cur)} still to go.`, link: 'goals', ref_type: 'goal', ref_id: g.id, ref_key: `goal:${g.id}:${g.deadline}:soon` }); }
    });
  }

  checkZakat(userId, today);

  // --- Debts & loans ---
  if (s.debts) {
    db.all('SELECT * FROM debts WHERE user_id=? AND due_date IS NOT NULL AND principal>paid', [userId]).forEach(d => {
      const days = dayDiff(d.due_date, today); const left = fmtMoney(d.principal - d.paid, cur);
      const owe = d.direction === 'owe';
      if (days < 0) create(userId, { type: 'debt', severity: 'danger', title: owe ? `Overdue debt: ${d.name}` : `Loan overdue: ${d.name}`, body: `${left} ${owe ? 'still to repay' : 'still owed to you'} — was due ${fmtDate(d.due_date)}.`, link: 'debts', ref_type: 'debt', ref_id: d.id, ref_key: `debt:${d.id}:${d.due_date}:overdue` });
      else if (days <= 7) create(userId, { type: 'debt', severity: 'warning', title: owe ? `${d.name} due in ${plural(days, 'day')}` : `${d.name}: repayment due in ${plural(days, 'day')}`, body: `${left} ${owe ? 'to repay' : 'owed to you'} by ${fmtDate(d.due_date)}.`, link: 'debts', ref_type: 'debt', ref_id: d.id, ref_key: `debt:${d.id}:${d.due_date}:soon` });
    });
  }
}

function nextZakatDate(start, today) { // Hijri (lunar) year ≈ 354 days
  if (!start) return null; let d = start, g = 0;
  while (d < today && g++ < 200) d = new Date(Date.parse(d + 'T00:00:00Z') + 354 * 864e5).toISOString().slice(0, 10);
  return d;
}
function checkZakat(userId, today) {
  let p; try { p = require('./plan').getProfile(userId); } catch { return; }
  if (!p.zakat_reminder || !p.zakat_date) return;
  const due = nextZakatDate(p.zakat_date, today); const days = dayDiff(due, today);
  if (days === 0) create(userId, { type: 'zakat', severity: 'warning', title: 'Zakat is due today', body: `Your Zakat year (hawl) completes today, ${fmtDate(due)}. Open the Zakat calculator to see the amount.`, link: 'plan', ref_type: 'zakat', ref_key: `zakat:${due}:today` });
  else if (days > 0 && days <= 7) create(userId, { type: 'zakat', severity: 'info', title: `Zakat due in ${plural(days, 'day')}`, body: `Your Zakat date is ${fmtDate(due)}. Review your zakatable assets in the Financial Plan.`, link: 'plan', ref_type: 'zakat', ref_key: `zakat:${due}:soon` });
}

function onTransaction(userId, tx) {
  const s = getSettings(userId);
  if (s.large_tx && s.large_tx_amount > 0 && tx.type === 'expense' && (tx.amount_main ?? tx.amount) >= s.large_tx_amount) {
    const cur = db.get('SELECT currency FROM users WHERE id=?', [userId]).currency;
    create(userId, { type: 'large_tx', severity: 'info', title: `Large expense: ${fmtMoney(tx.amount, tx.account_currency || cur)}`, body: `${tx.payee || tx.category_name || 'Expense'} from ${tx.account_name} on ${fmtDate(tx.date)}.`, link: 'transactions', ref_type: 'transaction', ref_id: tx.id, ref_key: `tx:${tx.id}:large` });
  }
  try { checkUser(userId); } catch (e) { console.warn('check failed', e.message); }
}

function checkAll() {
  db.all('SELECT id FROM users').forEach(u => { try { checkUser(u.id); } catch (e) { console.warn('Reminder check failed for user', u.id, e.message); } });
}

// ---------- setup ----------
function init({ dataDir }) {
  try {
    webpush = require('web-push');
    const f = path.join(dataDir, 'vapid.json');
    vapid = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : (() => { const k = webpush.generateVAPIDKeys(); fs.writeFileSync(f, JSON.stringify(k)); return k; })();
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:admin@moneydesk360.local', vapid.publicKey, vapid.privateKey);
  } catch (e) { if (typeof window === 'undefined') console.warn('Push notifications disabled:', e.message); webpush = null; }
  if (process.env.SMTP_HOST) {
    try {
      mailer = require('nodemailer').createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT) || 587, secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
    } catch (e) { console.warn('Email disabled:', e.message); }
  }
  clearInterval(timer);
  setTimeout(checkAll, 3000);
  timer = setInterval(checkAll, (Number(process.env.REMINDER_INTERVAL_MIN) || 10) * 60 * 1000);
}

module.exports = {
  init, events, DEFAULTS, getSettings, saveSettings, create, checkUser, checkAll, onTransaction,
  recordBillPayment, skipBill, markRefRead, localNow, nextZakatDate,
  get vapidPublicKey() { return vapid ? vapid.publicKey : null; },
  get emailEnabled() { return !!mailer; }
};
