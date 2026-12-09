// MoneyDesk 360 – currencies & exchange rates. Rates are stored as "units per 1 USD".
const db = require('./db');

// Approximate starting rates (Gulf currencies are fixed pegs). Users can edit them or update online.
const FX_DEFAULT = {
  USD: 1, SAR: 3.75, AED: 3.6725, QAR: 3.64, KWD: 0.307, BHD: 0.376, OMR: 0.3845, EGP: 49, EUR: 0.87, GBP: 0.75,
  PHP: 61, INR: 90, PKR: 280, JPY: 155, CNY: 7.0, AUD: 1.5, CAD: 1.38, SGD: 1.3, MYR: 4.3, IDR: 16500, TRY: 42, ZAR: 17.5, NGN: 1500
};
const CURRENCY_NAMES = {
  SAR: 'Saudi Riyal', USD: 'US Dollar', PHP: 'Philippine Peso', AED: 'UAE Dirham', QAR: 'Qatari Riyal', KWD: 'Kuwaiti Dinar', BHD: 'Bahraini Dinar',
  OMR: 'Omani Rial', EGP: 'Egyptian Pound', EUR: 'Euro', GBP: 'British Pound', INR: 'Indian Rupee', PKR: 'Pakistani Rupee', JPY: 'Japanese Yen',
  CNY: 'Chinese Yuan', AUD: 'Australian Dollar', CAD: 'Canadian Dollar', SGD: 'Singapore Dollar', MYR: 'Malaysian Ringgit', IDR: 'Indonesian Rupiah',
  TRY: 'Turkish Lira', ZAR: 'South African Rand', NGN: 'Nigerian Naira'
};
const r2 = n => Math.round((Number(n) || 0) * 100) / 100;

function rates(userId) {
  const out = { ...FX_DEFAULT };
  db.all('SELECT code, per_usd FROM fx_rates WHERE user_id=?', [userId]).forEach(r => { if (r.per_usd > 0) out[r.code] = r.per_usd; });
  return out;
}
function ratesInfo(userId) {
  const custom = db.all('SELECT code, per_usd, updated_at, source FROM fx_rates WHERE user_id=?', [userId]);
  const last = custom.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '');
  return { rates: rates(userId), names: CURRENCY_NAMES, updated_at: last || null, source: custom[0]?.source || 'default', defaults: FX_DEFAULT };
}
function saveRates(userId, map, source = 'manual') {
  const now = new Date().toISOString();
  db.tx(() => Object.entries(map || {}).forEach(([code, v]) => {
    code = String(code).toUpperCase(); const n = Number(v);
    if (!/^[A-Z]{3}$/.test(code) || !(n > 0)) return;
    db.run('INSERT INTO fx_rates(user_id,code,per_usd,updated_at,source) VALUES(?,?,?,?,?) ON CONFLICT(user_id,code) DO UPDATE SET per_usd=excluded.per_usd, updated_at=excluded.updated_at, source=excluded.source', [userId, code, n, now, source]);
  }));
}
function convert(amount, from, to, userId, rateMap) {
  if (!from || !to || from === to) return Number(amount) || 0;
  const r = rateMap || rates(userId);
  if (!r[from] || !r[to]) return Number(amount) || 0;
  return (Number(amount) || 0) / r[from] * r[to];
}
const mainCurrency = userId => (db.get('SELECT currency FROM users WHERE id=?', [userId]) || {}).currency || 'SAR';
const accountCurrency = (accountId, userId) => {
  if (!accountId) return mainCurrency(userId);
  const a = db.get('SELECT currency FROM accounts WHERE id=?', [accountId]);
  return (a && a.currency) || mainCurrency(userId);
};

/** amount is in the source account's currency; returns the converted fields for the transactions table */
function txAmounts(userId, { type, amount, account_id, to_account_id, to_amount }) {
  const main = mainCurrency(userId), r = rates(userId);
  const fromCur = accountCurrency(account_id, userId);
  const amount_main = r2(convert(amount, fromCur, main, userId, r));
  let toAmt = null;
  if (type === 'transfer' && to_account_id) {
    const toCur = accountCurrency(to_account_id, userId);
    toAmt = to_amount !== undefined && to_amount !== null && to_amount !== '' && Number(to_amount) > 0 ? r2(to_amount) : r2(convert(amount, fromCur, toCur, userId, r));
  }
  return { amount_main, to_amount: toAmt };
}
/** a purchase made in another currency (e.g. USD paid from a SAR account): keep what was originally paid */
function origFields(userId, t) {
  const code = String(t.orig_currency || '').toUpperCase();
  if (t.type === 'transfer' || !/^[A-Z]{3}$/.test(code) || !(Number(t.orig_amount) > 0) || code === accountCurrency(t.account_id, userId)) return { orig_currency: null, orig_amount: null };
  return { orig_currency: code, orig_amount: r2(t.orig_amount) };
}
/** insert a transaction, computing amount_main / to_amount automatically */
function insertTx(userId, t) {
  const { amount_main, to_amount } = txAmounts(userId, t);
  const orig = origFields(userId, t);
  return db.run('INSERT INTO transactions(user_id,type,amount,account_id,to_account_id,category_id,date,payee,note,tags,bill_id,amount_main,to_amount,orig_currency,orig_amount) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
    [userId, t.type, r2(t.amount), t.account_id || null, t.to_account_id || null, t.category_id || null, t.date, t.payee || null, t.note || null, t.tags || null, t.bill_id || null, amount_main, to_amount, orig.orig_currency, orig.orig_amount]);
}
/** re-value every transaction in the user's main currency at today's rates (after changing main currency) */
function recalc(userId) {
  const main = mainCurrency(userId), r = rates(userId);
  const acc = {}; db.all('SELECT id, currency FROM accounts WHERE user_id=?', [userId]).forEach(a => { acc[a.id] = a.currency || main; });
  db.tx(() => db.all('SELECT id, amount, account_id FROM transactions WHERE user_id=?', [userId]).forEach(t => {
    db.run('UPDATE transactions SET amount_main=? WHERE id=?', [r2(convert(t.amount, acc[t.account_id] || main, main, userId, r)), t.id]);
  }));
}
function backfill() {
  try { db.run('UPDATE transactions SET amount_main=amount WHERE amount_main IS NULL'); } catch (e) { console.warn('fx backfill', e.message); }
}

module.exports = { origFields, FX_DEFAULT, CURRENCY_NAMES, rates, ratesInfo, saveRates, convert, mainCurrency, accountCurrency, txAmounts, insertTx, recalc, backfill };
