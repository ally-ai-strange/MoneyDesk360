// MoneyDesk 360 – offline engine. Runs the full MoneyDesk API on the phone and answers the app's /api calls locally.
const db = require('./db-browser');
const notify = require('../server/notify');
const { createApp } = require('../server/app');

window.MD_OFFLINE = true;
const Cap = window.Capacitor;
window.MD_NATIVE = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const plugin = n => (Cap && Cap.Plugins ? Cap.Plugins[n] : null);

const ready = (async () => {
  await db.init();
  try { notify.init({ dataDir: '/' }); } catch (e) { console.warn(e); }
  return createApp({ jwtSecret: 'on-device' });
})();
window.MD_READY = ready;

// ---- route the app's API calls to the on-device engine ----
const origFetch = window.fetch.bind(window);
let aheadTimer;
window.fetch = async (input, opts = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url, location.href);
  const at = url.pathname.indexOf('/api/');
  if (at < 0) return origFetch(input, opts);
  const app = await ready;
  const headers = {}; Object.entries(opts.headers || {}).forEach(([k, v]) => { headers[k.toLowerCase()] = v; });
  const method = (opts.method || 'GET').toUpperCase();
  const r = await app.handle({ method, url: url.pathname.slice(at) + url.search, headers, body: opts.body });
  if (method !== 'GET') { clearTimeout(aheadTimer); aheadTimer = setTimeout(scheduleAhead, 1500); }
  return new Response(r.body ?? '', { status: r.status, headers: r.headers });
};

// ---- native Android notifications ----
const LN = () => plugin('LocalNotifications');
const SCHEDULED_TYPES = ['bill_due', 'bill_overdue', 'zakat']; // these are pre-scheduled below
notify.events.on('created', ({ notification: n, desktop }) => {
  const ln = LN(); if (!ln || !desktop || SCHEDULED_TYPES.includes(n.type)) return;
  ln.schedule({ notifications: [{ id: 1 + (n.id % 90000), title: n.title, body: n.body || '', extra: { link: n.link || 'notifications' }, smallIcon: 'ic_stat_moneydesk' }] }).catch(() => {});
});

const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const atHour = (ds, h) => { const [y, m, d] = ds.split('-').map(Number); return new Date(y, m - 1, d, h || 9, 0, 0); };
const shift = (ds, days) => { const [y, m, d] = ds.split('-').map(Number); return ymd(new Date(y, m - 1, d + days)); };
const fmt = ds => atHour(ds, 12).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

// Schedule reminders ahead of time so they arrive even when the app is closed.
async function scheduleAhead() {
  const ln = LN(); if (!ln) return;
  try {
    await ready;
    const pending = await ln.getPending();
    const ours = (pending.notifications || []).filter(x => x.id >= 100000);
    if (ours.length) await ln.cancel({ notifications: ours.map(x => ({ id: x.id })) });
    const list = []; const now = Date.now(), horizon = now + 60 * 864e5;
    db.all('SELECT id, currency FROM users').forEach(u => {
      const s = notify.getSettings(u.id); if (!s.channel_desktop) return;
      const money = n => `${u.currency} ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const hour = s.reminder_hour || 9;
      if (s.bills || s.bill_overdue) db.all('SELECT * FROM bills WHERE user_id=? AND active=1 AND autopay=0', [u.id]).forEach(b => {
        const due = b.next_due, r = b.remind_days ?? s.default_remind_days, pts = [];
        if (s.bills) { if (r > 1) pts.push([shift(due, -r), `${b.name} due in ${r} days`, `${money(b.amount)} is due on ${fmt(due)}.`]); if (r >= 1) pts.push([shift(due, -1), `Due tomorrow: ${b.name}`, `${money(b.amount)} is due on ${fmt(due)}.`]); pts.push([due, `Due today: ${b.name}`, `${money(b.amount)} is due today.`]); }
        if (s.bill_overdue) [3, 6, 9, 12].forEach(k => pts.push([shift(due, k), `Overdue: ${b.name}`, `${money(b.amount)} was due on ${fmt(due)} — ${k} days ago.`]));
        pts.forEach(([ds, title, body], k) => { const at = atHour(ds, hour); if (at.getTime() > now + 60000 && at.getTime() < horizon) list.push({ id: 100000 + b.id * 20 + k, title, body, schedule: { at, allowWhileIdle: true }, extra: { link: 'bills' }, smallIcon: 'ic_stat_moneydesk' }); });
      });
      try {
        const p = require('../server/plan').getProfile(u.id);
        if (p.zakat_reminder && p.zakat_date) {
          const due = notify.nextZakatDate(p.zakat_date, ymd(new Date()));
          [[shift(due, -7), 'Zakat due in 7 days', `Your Zakat date is ${fmt(due)}.`], [due, 'Zakat is due today', 'Open the Zakat calculator in your Financial Plan.']].forEach(([ds, title, body], k) => { const at = atHour(ds, hour); if (at.getTime() > now + 60000) list.push({ id: 190000 + u.id * 10 + k, title, body, schedule: { at, allowWhileIdle: true }, extra: { link: 'plan' }, smallIcon: 'ic_stat_moneydesk' }); });
        }
      } catch {}
    });
    if (list.length) await ln.schedule({ notifications: list.slice(0, 60) });
  } catch (e) { console.warn('scheduleAhead failed', e); }
}

if (window.MD_NATIVE) {
  const ln = LN();
  if (ln) {
    ln.requestPermissions().then(() => scheduleAhead()).catch(() => {});
    ln.addListener('localNotificationActionPerformed', e => { location.hash = '#/' + ((e.notification.extra && e.notification.extra.link) || 'notifications'); });
    ln.createChannel && ln.createChannel({ id: 'default', name: 'Reminders', importance: 4 }).catch(() => {});
  }
  // the app was closed: catch up auto-pay and refresh the schedule each time it opens
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ready.then(() => { notify.checkAll(); scheduleAhead(); }); });
  const App = plugin('App'); if (App) App.addListener('backButton', () => { if (document.querySelector('#modal-root .overlay')) document.querySelector('#modal-root').innerHTML = ''; else if (location.hash !== '#/dashboard') history.back(); else App.minimizeApp(); });
}

// ---- saving files (backup, CSV, reports) on the phone ----
window.MD_SAVE_BLOB = async (blob, name) => {
  const FS = plugin('Filesystem'), Share = plugin('Share');
  if (!window.MD_NATIVE || !FS) return false;
  const data = await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
  const saved = await FS.writeFile({ path: name, data, directory: 'CACHE' });
  if (Share) await Share.share({ title: name, url: saved.uri, dialogTitle: 'Save or share ' + name });
  return true;
};
