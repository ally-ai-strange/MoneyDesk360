// MoneyDesk 360 – Advanced & Master Financial Plan: profile storage + data aggregation
const db = require('./db');

const DEFAULTS = {
  age: 30, retirement_age: 60, life_expectancy: 85,
  expected_return: 7, inflation: 2.5, savings_return: 3, withdrawal_rate: 4,
  retirement_spending: '', current_investments: '', monthly_investing: '',
  income_override: '', expense_override: '',
  emergency_months: 6, high_interest_rate: 8,
  rule_needs: 50, rule_wants: 30, rule_savings: 20, category_map: {},
  debt_strategy: 'avalanche', extra_debt_payment: 0, card_apr: 30, card_min_pct: 5,
  forecast_years: 15,
  zakat_date: '', nisab_basis: 'gold', gold_price: '', silver_price: '', gold_grams: 0, silver_grams: 0,
  zakat_other_assets: 0, zakat_liabilities: 0, include_receivables: true, deduct_card_debt: true, zakat_reminder: true
};

function getProfile(userId) {
  const row = db.get('SELECT json FROM plan_profiles WHERE user_id=?', [userId]);
  let saved = {}; try { saved = JSON.parse(row?.json || '{}'); } catch {}
  return { ...DEFAULTS, ...saved, category_map: { ...(saved.category_map || {}) } };
}
function saveProfile(userId, patch) {
  const cur = getProfile(userId);
  for (const [k, def] of Object.entries(DEFAULTS)) {
    if (patch[k] === undefined) continue;
    const v = patch[k];
    if (k === 'category_map') { cur.category_map = {}; Object.entries(v || {}).forEach(([id, b]) => { if (['needs', 'wants', 'savings'].includes(b)) cur.category_map[String(Number(id))] = b; }); }
    else if (typeof def === 'boolean') cur[k] = !!v;
    else if (k === 'debt_strategy') cur[k] = ['avalanche', 'snowball'].includes(v) ? v : 'avalanche';
    else if (k === 'nisab_basis') cur[k] = v === 'silver' ? 'silver' : 'gold';
    else if (k === 'zakat_date') cur[k] = /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : '';
    else if (def === '') cur[k] = v === '' || v === null ? '' : Math.max(0, Number(v) || 0);
    else cur[k] = Math.max(0, Number(v) || 0);
  }
  db.run('INSERT INTO plan_profiles(user_id,json) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET json=excluded.json', [userId, JSON.stringify(cur)]);
  return cur;
}

const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
const monthKey = (y, m) => { const d = new Date(Date.UTC(y, m, 1)); return d.toISOString().slice(0, 7); };
const monthEnd = ym => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).toISOString().slice(0, 10);

function planData(userId, today, balancesFn) {
  const [y, m] = today.split('-').map(Number);
  // last 3 complete months; fall back to the current month when there is no history yet
  const full = [3, 2, 1].map(i => monthKey(y, m - 1 - i));
  const withData = full.filter(ym => db.get('SELECT COUNT(*) n FROM transactions WHERE user_id=? AND date BETWEEN ? AND ? AND type IN (\'income\',\'expense\')', [userId, ym + '-01', monthEnd(ym)]).n > 0);
  const months = withData.length ? withData : [today.slice(0, 7)];
  const ranges = months.map(ym => [ym + '-01', ym === today.slice(0, 7) ? today : monthEnd(ym)]);
  const inRange = ranges.map(() => '(t.date BETWEEN ? AND ?)').join(' OR ');
  const rp = ranges.flat();
  const tot = db.get(`SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount_main END),0) inc, COALESCE(SUM(CASE WHEN type='expense' THEN amount_main END),0) exp FROM transactions t WHERE user_id=? AND (${inRange})`, [userId, ...rp]);
  const n = months.length;
  const categories = db.all(`SELECT c.id, c.name, c.icon, c.color, c.kind, COALESCE((SELECT SUM(t.amount_main) FROM transactions t WHERE t.user_id=c.user_id AND t.category_id=c.id AND t.type='expense' AND (${inRange})),0)/? AS monthly
    FROM categories c WHERE c.user_id=? AND c.kind='expense' ORDER BY monthly DESC`, [...rp, n, userId]).map(c => ({ ...c, monthly: r2(c.monthly) }));
  const uncategorised = r2(db.get(`SELECT COALESCE(SUM(amount_main),0) s FROM transactions t WHERE user_id=? AND type='expense' AND category_id IS NULL AND (${inRange})`, [userId, ...rp]).s / n);

  // net worth trend (accounts only) – transfers between own accounts cancel out
  const fx = require('./fx'); const mainCur = fx.mainCurrency(userId), rmap = fx.rates(userId);
  const opening = db.all('SELECT opening_balance, currency FROM accounts WHERE user_id=?', [userId]).reduce((t, a) => t + fx.convert(a.opening_balance, a.currency || mainCur, mainCur, userId, rmap), 0);
  const nwHistory = [];
  for (let i = 11; i >= 0; i--) {
    const ym = monthKey(y, m - 1 - i); const end = i === 0 ? today : monthEnd(ym);
    const r = db.get(`SELECT COALESCE(SUM(CASE WHEN type='income' THEN amount_main WHEN type='expense' THEN -amount_main END),0) s FROM transactions WHERE user_id=? AND date<=?`, [userId, end]);
    nwHistory.push({ month: ym, value: r2(opening + r.s) });
  }

  const lm = monthKey(y, m - 2);
  const budgets = db.all(`SELECT b.amount, COALESCE((SELECT SUM(amount_main) FROM transactions WHERE user_id=b.user_id AND category_id=b.category_id AND type='expense' AND date BETWEEN ? AND ?),0) spent FROM budgets b WHERE b.user_id=?`, [lm + '-01', monthEnd(lm), userId]);
  const bills = db.all('SELECT name, amount, frequency FROM bills WHERE user_id=? AND active=1', [userId]);
  const perMonth = { weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

  return {
    today, months, monthsCounted: n,
    avgIncome: r2(tot.inc / n), avgExpense: r2(tot.exp / n),
    categories, uncategorised,
    accounts: balancesFn(userId).filter(a => !a.archived),
    debts: db.all('SELECT * FROM debts WHERE user_id=?', [userId]),
    goals: db.all('SELECT * FROM goals WHERE user_id=?', [userId]),
    billsMonthly: r2(bills.reduce((s, b) => s + b.amount * (perMonth[b.frequency] || 1), 0)),
    budgetsLastMonth: { total: budgets.length, within: budgets.filter(b => b.spent <= b.amount).length },
    nwHistory
  };
}

module.exports = { DEFAULTS, getProfile, saveProfile, planData };
