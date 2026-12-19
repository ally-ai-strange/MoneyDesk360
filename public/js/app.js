/* MoneyDesk 360 – front end (vanilla JS SPA, no build step) */
(() => {
'use strict';

// ================= core =================
const S = { token: localStorage.getItem('md-token'), user: JSON.parse(localStorage.getItem('md-user') || 'null'), accounts: [], categories: [], charts: [] };
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const thisMonth = () => today().slice(0, 7);

async function api(method, url, body, raw) {
  const opts = { method, headers: {} };
  const tok = (raw && typeof raw === 'object' && raw.token) || S.token;
  if (raw && typeof raw === 'object') raw = raw.raw;
  if (tok) opts.headers.Authorization = 'Bearer ' + tok;
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  const res = await fetch('/api' + url, opts);
  if (res.status === 401 && S.token && tok === S.token) { logout(); throw new Error('Session expired – please sign in again'); }
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const money = (n, opts = {}) => {
  const cur = opts.cur || S.user?.currency || 'SAR';
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, minimumFractionDigits: opts.whole ? 0 : 2, maximumFractionDigits: opts.whole ? 0 : 2 }).format(n || 0); }
  catch { return `${cur} ${(n || 0).toFixed(2)}`; }
};
const signed = (n, type, cur) => type === 'income' ? `+${money(n, { cur })}` : type === 'expense' ? `−${money(n, { cur })}` : money(n, { cur });
const isMain = cur => !cur || cur === S.user?.currency;
const approx = (n, cur) => isMain(cur) ? '' : `≈ ${money(n, { whole: Math.abs(n) >= 1000 })}`;
const fmtDate = d => d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const fmtMonth = ym => new Date(ym + '-01T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
const shortMonth = ym => new Date(ym + '-01T00:00:00').toLocaleDateString(undefined, { month: 'short' });
const daysUntil = d => Math.round((new Date(d + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 864e5);
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

function toast(msg, err) { const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg; $('#toast-root').appendChild(t); setTimeout(() => t.remove(), 3200); }
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

// ================= icons =================
const P = {
  dashboard: 'M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z',
  tx: 'M7 10l-4 4 4 4M3 14h14M17 4l4 4-4 4M21 8H7',
  accounts: 'M3 10h18M5 6h14a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2zM7 15h3',
  budgets: 'M12 2a10 10 0 1010 10H12V2zM15 2.5A10 10 0 0121.5 9H15V2.5z',
  bills: 'M6 2h12v20l-3-2-3 2-3-2-3 2V2zM9 7h6M9 11h6M9 15h4',
  goals: 'M12 22a10 10 0 110-20 10 10 0 010 20zm0-4a6 6 0 110-12 6 6 0 010 12zm0-4a2 2 0 110-4 2 2 0 010 4z',
  debts: 'M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6',
  reports: 'M3 3v18h18M7 15l4-4 3 3 5-6',
  settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
  plus: 'M12 5v14M5 12h14', x: 'M18 6L6 18M6 6l12 12', edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6', chevL: 'M15 18l-6-6 6-6', chevR: 'M9 18l6-6-6-6', more: 'M4 6h16M4 12h16M4 18h16',
  moon: 'M21 12.8A9 9 0 1111.2 3 7 7 0 0021 12.8z', sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  download: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3', upload: 'M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12',
  bell: 'M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0', alert: 'M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0zM12 9v4M12 17h.01',
  clock: 'M12 22a10 10 0 110-20 10 10 0 010 20zM12 6v6l4 2', skip: 'M5 4l10 8-10 8V4zM19 5v14',
  plan: 'M9 20l-6-3V4l6 3 6-3 6 3v13l-6-3-6 3zM9 7v13M15 4v13',
  logout: 'M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9', check: 'M20 6L9 17l-5-5', tag: 'M20.6 13.4l-7.2 7.2a2 2 0 01-2.8 0L2 12V2h10l8.6 8.6a2 2 0 010 2.8zM7 7h.01'
};
const ic = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${P[n] ? `<path d="${P[n]}"/>` : (typeof I !== 'undefined' && I[n]) || ''}</svg>`;

// ================= professional line-icon set (Lucide-style, ISC) =================
const I = {
  mic: '<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 10v1a7 7 0 0 0 14 0v-1"/><path d="M12 18v4"/><path d="M8 22h8"/>',
  wallet: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
  building: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 9h.01M15 9h.01M9 13h.01M15 13h.01M9 17h.01M15 17h.01"/>',
  trending: '<path d="M23 6l-9.5 9.5-5-5L1 18"/><path d="M17 6h6v6"/>',
  trendingDown: '<path d="M23 18l-9.5-9.5-5 5L1 6"/><path d="M17 18h6v-6"/>',
  gift: '<path d="M20 12v10H4V12"/><path d="M2 7h20v5H2z"/><path d="M12 22V7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7zM12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/>',
  plusCircle: '<circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8"/>',
  cart: '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>',
  utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3zm0 0v7"/>',
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  zap: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
  car: '<path d="M5 17H3v-5l2.5-5h13L21 12v5h-2"/><path d="M3 12h18"/><circle cx="7.5" cy="17" r="2"/><circle cx="16.5" cy="17" r="2"/><path d="M9.5 17h5"/>',
  bag: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  heartPulse: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/><path d="M3.5 12h5l1.5-3 3 6 1.5-3h5.5"/>',
  cap: '<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/><path d="M22 10v6"/>',
  film: '<rect x="2" y="2" width="20" height="20" rx="2.18"/><path d="M7 2v20M17 2v20M2 12h20M2 7h5M2 17h5M17 17h5M17 7h5"/>',
  repeat: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  plane: '<path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78z"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  tagIcon: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><path d="M7 7h.01"/>',
  landmark: '<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7"/><path d="M12 2l9 5H3z"/>',
  banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/>',
  piggy: '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/><path d="M16 11h.01"/>',
  card: '<rect x="1" y="4" width="22" height="16" rx="2"/><path d="M1 10h22M5 15h4"/>',
  phone: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 14l4-4 4 4 5-5"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18M7 6h1v4M16.71 13.88l.7.71-2.82 2.82"/>',
  coffee: '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z"/><path d="M6 2v2M10 2v2M14 2v2"/>',
  fuel: '<path d="M3 22h12M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
  droplet: '<path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/>',
  tv: '<rect x="2" y="7" width="20" height="15" rx="2"/><path d="M17 2l-5 5-5-5"/>',
  bus: '<rect x="3" y="3" width="18" height="15" rx="2"/><path d="M3 10h18M7 21v-3M17 21v-3M7 14h.01M17 14h.01"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  percent: '<path d="M19 5L5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
  award: '<circle cx="12" cy="8" r="6"/><path d="M15.48 12.89L17 22l-5-3-5 3 1.52-9.11"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/>',
  checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="M22 4L12 14.01l-3-3"/>',
  alertTri: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/>',
  bellIcon: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>',
  bellOff: '<path d="M13.73 21a2 2 0 0 1-3.46 0M18.63 13A17.89 17.89 0 0 1 18 8M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14M18 8a6 6 0 0 0-9.33-5M1 1l22 22"/>',
  moonIcon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
  hand: '<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  waveHand: '<path d="M18 11V6a2 2 0 0 0-4 0v5M14 10V4a2 2 0 0 0-4 0v6M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
  lightbulb: '<path d="M9 18h6M10 22h4"/><path d="M15.09 14c.18-.98.65-1.74 1.41-2.5A4.65 4.65 0 0 0 18 8 6 6 0 0 0 6 8c0 1 .23 2.23 1.5 3.5A4.61 4.61 0 0 1 8.91 14"/>',
  store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/><path d="M5 12v9h14v-9M10 21v-5h4v5"/>',
  transfer: '<path d="M7 10l-4 4 4 4M3 14h14M17 4l4 4-4 4M21 8H7"/>',
  sparkles: '<path d="M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2z"/><path d="M19 3v4M17 5h4"/>',
  baby: '<circle cx="12" cy="8" r="4"/><path d="M8 20c0-2.2 1.8-4 4-4s4 1.8 4 4M10 8h.01M14 8h.01"/>',
  paw: '<circle cx="11" cy="4" r="2"/><circle cx="18" cy="8" r="2"/><circle cx="20" cy="16" r="2"/><path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.05Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10z"/>'
};
I.eye = '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>';
I.eyeOff = '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/>';
// ---- show / hide password on every password field ----
function enhancePasswords(root = document) {
  root.querySelectorAll('input[type=password]:not([data-pw])').forEach(inp => {
    inp.dataset.pw = '1';
    const wrap = document.createElement('div'); wrap.className = 'pw-wrap';
    inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp);
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'pw-eye'; btn.setAttribute('aria-label', 'Show password'); btn.title = 'Show password';
    btn.innerHTML = svgIcon('eye', 19);
    btn.onclick = () => { const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; btn.innerHTML = svgIcon(show ? 'eyeOff' : 'eye', 19); btn.title = show ? 'Hide password' : 'Show password'; btn.setAttribute('aria-label', btn.title); inp.focus(); };
    wrap.appendChild(btn);
  });
}
new MutationObserver(() => enhancePasswords()).observe(document.documentElement, { childList: true, subtree: true });
const LEGACY_ICONS = { '💼': 'briefcase', '🏢': 'building', '📈': 'trending', '🎁': 'gift', '➕': 'plusCircle', '🛒': 'cart', '🍽️': 'utensils', '🏠': 'home', '💡': 'zap', '🚗': 'car', '🛍️': 'bag', '🩺': 'heartPulse', '🎓': 'cap', '🎬': 'film', '🔁': 'repeat', '✈️': 'plane', '👪': 'users', '🤲': 'heart', '🛡️': 'shield', '📶': 'wifi', '🧾': 'receipt', '•': 'tagIcon', '🏦': 'landmark', '💵': 'banknote', '🐖': 'piggy', '💳': 'card', '📱': 'phone', '⇄': 'transfer', '✓': 'checkCircle' };
const PICKER_ICONS = ['wallet', 'briefcase', 'building', 'trending', 'gift', 'coins', 'cart', 'utensils', 'coffee', 'home', 'zap', 'droplet', 'car', 'fuel', 'bus', 'plane', 'bag', 'store', 'heartPulse', 'activity', 'cap', 'book', 'film', 'music', 'tv', 'repeat', 'users', 'baby', 'paw', 'heart', 'shield', 'wifi', 'phone', 'receipt', 'wrench', 'globe', 'percent', 'landmark', 'card', 'piggy', 'target', 'tagIcon'];
const iconKey = k => (I[k] ? k : LEGACY_ICONS[k] || null);
const svgIcon = (k, size = 18, sw = 1.9) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
const catIcon = (k, size = 16) => { const key = iconKey(k); return key ? `<span class="ci">${svgIcon(key, size)}</span>` : (k ? `<span>${esc(k)}</span>` : ''); };

const NAV = [
  ['dashboard', 'Dashboard'], ['transactions', 'Transactions', 'tx'], ['accounts', 'Accounts'], ['budgets', 'Budgets'],
  ['bills', 'Bills & Payments'], ['notifications', 'Notifications', 'bell'], ['goals', 'Savings Goals'], ['debts', 'Debts & Loans'], ['reports', 'Reports'], ['plan', 'Financial Plan'], ['currency', 'Currency Converter', 'coins'], ['settings', 'Settings']
];
const ACCOUNT_TYPES = { bank: 'Bank account', cash: 'Cash', savings: 'Savings', credit: 'Credit card', wallet: 'E-wallet', investment: 'Investment', other: 'Other' };
const ACCOUNT_ICONS = { bank: 'landmark', cash: 'banknote', savings: 'piggy', credit: 'card', wallet: 'phone', investment: 'chart', other: 'briefcase' };
const CURRENCY_NAMES = { SAR: 'Saudi Riyal', USD: 'US Dollar', PHP: 'Philippine Peso', AED: 'UAE Dirham', QAR: 'Qatari Riyal', KWD: 'Kuwaiti Dinar', BHD: 'Bahraini Dinar', OMR: 'Omani Rial', EGP: 'Egyptian Pound', EUR: 'Euro', GBP: 'British Pound', INR: 'Indian Rupee', PKR: 'Pakistani Rupee', JPY: 'Japanese Yen', CNY: 'Chinese Yuan', AUD: 'Australian Dollar', CAD: 'Canadian Dollar', SGD: 'Singapore Dollar', MYR: 'Malaysian Ringgit', IDR: 'Indonesian Rupiah', TRY: 'Turkish Lira', ZAR: 'South African Rand', NGN: 'Nigerian Naira' };
const curLabel = c => `${c} — ${CURRENCY_NAMES[c] || c}`;
const currencyOptions = sel => CURRENCIES.map(c => opt(c, curLabel(c), sel)).join('');
const CURRENCIES = ['SAR', 'AED', 'QAR', 'KWD', 'BHD', 'OMR', 'EGP', 'USD', 'EUR', 'GBP', 'PHP', 'INR', 'PKR', 'JPY', 'CNY', 'AUD', 'CAD', 'SGD', 'MYR', 'IDR', 'TRY', 'ZAR', 'NGN'];

// ================= auth =================
// ---- several users on one device: each keeps its own data; switch without signing out ----
const getProfiles = () => { try { return JSON.parse(localStorage.getItem('md-profiles') || '[]'); } catch { return []; } };
const setProfiles = list => localStorage.setItem('md-profiles', JSON.stringify(list));
function rememberProfile(token, user) { const list = getProfiles().filter(p => p.id !== user.id); list.push({ id: user.id, name: user.name, email: user.email, currency: user.currency, token }); setProfiles(list); }
function saveSession(d) { S.token = d.token; S.user = d.user; localStorage.setItem('md-token', d.token); localStorage.setItem('md-user', JSON.stringify(d.user)); rememberProfile(d.token, d.user); }
function clearViewState() { S.dashMonth = S.txFilter = S.budgetMonth = S.reportRange = S.plan = S.fx = null; S.accounts = []; S.categories = []; S.unread = 0; }
function switchProfile(id) {
  const p = getProfiles().find(x => x.id === id); if (!p) return;
  closeModal(); clearViewState();
  saveSession({ token: p.token, user: { id: p.id, name: p.name, email: p.email, currency: p.currency } });
  api('GET', '/me').then(u => { S.user = u; localStorage.setItem('md-user', JSON.stringify(u)); rememberProfile(S.token, u); }).catch(() => {});
  toast(`Switched to ${p.name}`); location.hash = '#/dashboard'; route(); setTimeout(pollNotifications, 600);
}
function addAnotherUser() { closeModal(); S.addingProfile = true; renderAuth('login'); }
function logout() {
  const cur = S.user && S.user.id; const rest = getProfiles().filter(p => p.id !== cur); setProfiles(rest);
  if (rest.length) return switchProfile(rest[rest.length - 1].id);
  S.token = null; S.user = null; clearViewState(); localStorage.removeItem('md-token'); localStorage.removeItem('md-user'); location.hash = '#/login'; render();
}
function profileMenu() {
  const list = getProfiles(); const me = S.user.id;
  const initialsOf = n => (n || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  modal({ title: 'Users on this device', foot: false,
    body: `<p class="muted" style="margin-top:0;font-size:13.5px">Each user has separate accounts, budgets and settings. Switch any time without signing out.</p>
      <div class="list">${list.map(p => `<div class="item click" data-prof="${p.id}"><div class="avatar" style="${p.id === me ? '' : 'background:var(--surface-2);color:var(--text);border:1px solid var(--border)'}">${esc(initialsOf(p.name))}</div><div class="grow"><div class="title">${esc(p.name)}</div><div class="meta">${esc(p.email)} · ${esc(p.currency)}</div></div>${p.id === me ? '<span class="tag green">Active</span>' : `<span class="btn sm">Switch</span>`}</div>`).join('')}</div>
      <div class="row wrap" style="gap:8px;margin-top:14px"><button class="btn primary" id="p-add">${svgIcon('users', 17)} Add another user</button><button class="btn" id="p-out">${ic('logout')} Sign out ${esc(S.user.name.split(' ')[0])}</button></div>`,
    onOpen: m => {
      $$('[data-prof]', m).forEach(r => r.onclick = () => { if (+r.dataset.prof !== me) switchProfile(+r.dataset.prof); });
      $('#p-add', m).onclick = addAnotherUser;
      $('#p-out', m).onclick = () => { closeModal(); logout(); };
    } });
}

function renderAuth(mode = 'login') {
  const reg = mode === 'register';
  $('#app').innerHTML = `
  <div class="auth">
    <div class="auth-art">
      <div class="logo" style="color:#fff"><img src="/icons/icon.svg" alt=""><div>MoneyDesk 360<small style="color:rgba(255,255,255,.7)">MONEY MANAGEMENT</small></div></div>
      <div>
        <h2>Every riyal, every account, one clear picture.</h2>
        <ul><li>Track bank, cash, cards and e-wallets together</li><li>Monthly budgets with live progress</li><li>Bills and subscriptions that never sneak up on you</li><li>Savings goals, debts and loans in one place</li><li>Reports, CSV import/export and full backups</li></ul>
      </div>
      <div style="opacity:.6;font-size:13px">Works on desktop, tablet and phone · Your data stays with you</div>
    </div>
    <div class="auth-form"><form class="box" id="auth-form">
      <div class="logo show-sm" style="padding:0 0 22px"><img src="/icons/icon.svg" alt=""><div>MoneyDesk 360<small>MONEY MANAGEMENT</small></div></div>
      ${S.addingProfile ? '' : iosInstallHint()}
      <h1>${S.addingProfile ? (reg ? 'Add a new user' : 'Add another user') : (reg ? 'Create your account' : 'Welcome back')}</h1>
      <p class="muted" style="margin:0 0 22px">${S.addingProfile ? `Create a new profile, or sign in to an existing one. ${esc(S.user ? S.user.name : 'You')} stays signed in — switch any time from the profile menu.` : (reg ? 'Start managing your money in under a minute.' : 'Sign in to continue to your dashboard.')}</p>
      ${reg ? `<div class="field"><label>Full name</label><input class="input" name="name" required autocomplete="name"></div>` : ''}
      <div class="field"><label>Email</label><input class="input" type="email" name="email" required autocomplete="email" value="${reg || S.addingProfile ? '' : esc(localStorage.getItem('md-last-email') || '')}"></div>
      <div class="field"><label>Password</label><input class="input" type="password" name="password" required minlength="6" autocomplete="${reg ? 'new-password' : 'current-password'}"></div>
      ${reg ? `<div class="field"><label>Main currency</label><select class="input" name="currency">${currencyOptions(S.user ? S.user.currency : 'SAR')}</select></div>` : ''}
      ${reg ? '' : '<div style="text-align:right;margin:-6px 0 14px"><a href="#" id="forgot">Forgot email or password?</a></div>'}
      <button class="btn primary" style="width:100%;padding:12px">${reg ? 'Create account' : 'Sign in'}</button>
      ${S.addingProfile ? `<p style="text-align:center;margin-top:14px"><a href="#" id="add-cancel">Cancel — back to ${esc(S.user ? S.user.name : 'dashboard')}</a></p>` : ''}
      <p class="muted" style="text-align:center;margin-top:18px">${reg ? 'Already have an account?' : 'New here?'} <a href="#/${reg ? 'login' : 'register'}" data-auth-switch="${reg ? 'login' : 'register'}">${reg ? 'Sign in' : 'Create an account'}</a></p>
    </form></div>
  </div>`;
  const fg = $('#forgot'); if (fg) fg.onclick = e => { e.preventDefault(); forgotModal(); };
  if (S.addingProfile) {
    $$('[data-auth-switch]').forEach(a => a.onclick = e => { e.preventDefault(); renderAuth(a.dataset.authSwitch); });
    $('#add-cancel').onclick = e => { e.preventDefault(); S.addingProfile = false; route(); };
  }
  $('#auth-form').onsubmit = guard(async e => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    try { body.tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
    const wasAdding = S.addingProfile;
    const d = await api('POST', reg ? '/auth/register' : '/auth/login', body, { token: 'none', raw: false });
    S.addingProfile = false; clearViewState(); saveSession(d);
    try { localStorage.setItem('md-last-email', body.email.trim().toLowerCase()); } catch {}
    setTimeout(pollNotifications, 800);
    if (wasAdding) toast(`${d.user.name} added — you can switch users from the profile menu`);
    location.hash = '#/dashboard'; route();
  });
}

const forgotModal = guard(async () => {
  const r = await api('GET', '/auth/local-accounts');
  if (!r.allowed) return modal({ title: 'Forgot email or password', foot: false, body: `<p class="muted" style="margin-top:0">For security, sign-in details can only be recovered on the device that stores the data — the computer running MoneyDesk 360 or the phone with the offline app. Open MoneyDesk 360 there and tap <strong>Forgot email or password?</strong>.</p>` });
  if (!r.accounts.length) return modal({ title: 'Forgot email or password', foot: false, body: `<p class="muted" style="margin-top:0">There are no accounts on this ${window.MD_OFFLINE ? 'phone' : 'computer'} yet. Tap <strong>Create an account</strong> to start.</p>` });
  modal({ title: 'Recover your sign-in', submitLabel: 'Set new password',
    body: `<p class="muted" style="margin-top:0">These accounts are saved on this ${window.MD_OFFLINE ? 'phone' : 'computer'}. Choose yours to see its email and set a new password. Your data is kept.</p>
      <div class="list" id="acc-pick">${r.accounts.map((a, i) => `<label class="item click" style="gap:12px"><input type="radio" name="email" value="${esc(a.email)}" ${i === 0 ? 'checked' : ''} style="accent-color:var(--brand);width:18px;height:18px"><div class="avatar">${esc((a.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase())}</div><div class="grow"><div class="title">${esc(a.name)}</div><div class="meta">${esc(a.email)}</div></div></label>`).join('')}</div>
      <div class="field" style="margin-top:14px"><label>New password</label><input class="input" type="password" name="new_password" required minlength="6" autocomplete="new-password"></div>
      <div class="field"><label>Confirm new password</label><input class="input" type="password" name="confirm" required minlength="6" autocomplete="new-password"></div>`,
    onSubmit: async d => {
      if (d.new_password !== d.confirm) throw new Error('The two passwords do not match');
      await api('POST', '/auth/local-reset', { email: d.email, new_password: d.new_password });
      try { localStorage.setItem('md-last-email', d.email); } catch {}
      toast('Password changed — sign in with your new password'); closeModal(); renderAuth('login'); return true;
    } });
});

// ================= layout =================
function renderShell(active) {
  const initials = (S.user?.name || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const dark = document.documentElement.dataset.theme === 'dark';
  $('#app').innerHTML = `
  <div class="mobile-header">
    <div class="logo"><img src="/icons/icon.svg" alt="">MoneyDesk 360</div>
    <button class="avatar m-avatar" id="prof-m" title="Users">${esc(initials)}</button>
    <a class="icon-btn bell-btn" href="#/notifications" title="Notifications">${ic('bell')}<span class="notif-badge hidden"></span></a>
    <button class="icon-btn" id="theme-m" title="Theme">${ic(dark ? 'sun' : 'moon')}</button>
  </div>
  <div class="shell">
    <aside class="sidebar">
      <div class="logo"><img src="/icons/icon.svg" alt=""><div>MoneyDesk 360<small>${window.MD_DEMO ? 'LIVE DEMO · SAMPLE DATA' : 'MONEY MANAGEMENT'}</small></div></div>
      ${NAV.map(([k, label, icon]) => `<a class="nav-link ${active === k ? 'active' : ''}" href="#/${k}">${ic(icon || k)}<span class="grow">${label}</span>${k === 'notifications' ? '<span class="notif-badge hidden"></span>' : ''}</a>`).join('')}
      <div class="spacer"></div>
      <div class="user-chip"><button class="chip-btn" id="prof" title="Switch user or add another user"><div class="avatar">${esc(initials)}</div><div style="min-width:0;flex:1;text-align:left"><div style="font-weight:600;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(S.user?.name)}</div><div class="muted" style="font-size:12px">${getProfiles().length > 1 ? `${getProfiles().length} users · switch` : `${esc(S.user?.currency)} · add user`}</div></div></button>
        <button class="icon-btn" id="theme" title="Toggle theme">${ic(dark ? 'sun' : 'moon')}</button><button class="icon-btn" id="logout" title="Sign out">${ic('logout')}</button></div>
    </aside>
    <main class="main" id="view"><div class="empty">Loading…</div></main>
  </div>
  <button class="fab" id="fab" title="Add transaction">${ic('plus')}</button>
  <button class="voice-fab" id="vfab" title="Voice assistant – speak to add or ask" aria-label="Voice assistant">${svgIcon('mic', 22)}</button>
  <nav class="bottom-nav">
    <a href="#/dashboard" class="${active === 'dashboard' ? 'active' : ''}">${ic('dashboard')}Home</a>
    <a href="#/transactions" class="${active === 'transactions' ? 'active' : ''}">${ic('tx')}Activity</a>
    <button class="add" id="fab-m" aria-label="Add transaction"><span>${ic('plus')}</span></button>
    <a href="#/budgets" class="${active === 'budgets' ? 'active' : ''}">${ic('budgets')}Budgets</a>
    <button id="more-m" class="${['accounts', 'bills', 'goals', 'debts', 'reports', 'settings', 'notifications', 'plan', 'currency'].includes(active) ? 'active' : ''}">${ic('more')}More</button>
  </nav>`;
  const toggleTheme = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('md-theme', t); route(); };
  $('#theme').onclick = toggleTheme; $('#theme-m').onclick = toggleTheme;
  $('#logout').onclick = logout;
  $('#prof').onclick = profileMenu; $('#prof-m').onclick = profileMenu;
  $('#fab').onclick = $('#fab-m').onclick = () => txModal();
  $('#vfab').onclick = () => voiceAssistant({ listenNow: true });
  $('#more-m').onclick = () => modal({ title: 'More', body: `<div class="sheet-menu">${NAV.filter(([k]) => !['dashboard', 'transactions', 'budgets'].includes(k)).map(([k, l, i]) => `<a href="#/${k}" data-close>${ic(i || k)}${l}</a>`).join('')}<a href="#" id="m-users">${svgIcon('users', 20)}Switch / add user</a><a href="#" id="m-logout">${ic('logout')}Sign out</a></div>`, foot: false, onOpen: m => { $$('[data-close]', m).forEach(a => a.addEventListener('click', () => closeModal())); $('#m-logout', m).onclick = e => { e.preventDefault(); closeModal(); logout(); }; $('#m-users', m).onclick = e => { e.preventDefault(); profileMenu(); }; } });
}

const topbar = (title, sub, actions = '') => `<div class="topbar"><h1>${title}${sub ? `<span class="sub">${sub}</span>` : ''}</h1>${actions}</div>`;
const EMPTY_MAP = { '👋': 'waveHand', '🧾': 'receipt', '🎯': 'target', '📭': 'inbox', '🐖': 'piggy', '🏦': 'landmark', '🔍': 'search', '📊': 'chart', '🏪': 'store', '⚠️': 'alertTri', '✅': 'checkCircle', '🎉': 'award', '🙌': 'checkCircle', '🤝': 'users', '🕓': 'calendar', '🔕': 'bellOff' };
const emptyState = (emoji, text, action = '') => `<div class="empty"><div class="big">${(EMPTY_MAP[emoji] || I[emoji]) ? `<span class="empty-ic">${svgIcon(EMPTY_MAP[emoji] || emoji, 28, 1.7)}</span>` : emoji}</div><div>${text}</div>${action ? `<div style="margin-top:14px">${action}</div>` : ''}</div>`;
const progressBar = (pct, color) => `<div class="progress"><i style="width:${Math.min(100, Math.max(0, pct))}%;background:${color || (pct > 100 ? 'var(--red)' : pct > 85 ? 'var(--amber)' : 'var(--brand)')}"></i></div>`;
const catBadge = (icon, color) => { const c = color || '#64748b'; const key = iconKey(icon || 'tagIcon'); return `<div class="badge-ic" style="background:${c}1a;color:${c}">${key ? svgIcon(key, 19) : esc(icon)}</div>`; };

// ================= modal =================
function modal({ title, body, foot, onOpen, onSubmit, submitLabel = 'Save', onDelete, deleteConfirm = 'Delete this item? This cannot be undone.' }) {
  const root = $('#modal-root');
  root.innerHTML = `<div class="overlay"><form class="modal" novalidate>
    <div class="modal-head"><h3>${title}</h3><button type="button" class="icon-btn" data-x>${ic('x')}</button></div>
    <div class="modal-body">${body}</div>
    ${foot === false ? '' : `<div class="modal-foot">${onDelete ? `<button type="button" class="btn danger left" data-del>${ic('trash')}Delete</button>` : ''}<button type="button" class="btn" data-x>Cancel</button><button class="btn primary">${submitLabel}</button></div>`}
  </form></div>`;
  const form = $('form', root);
  $$('[data-x]', root).forEach(b => b.onclick = closeModal);
  $('.overlay', root).addEventListener('mousedown', e => { if (e.target.classList.contains('overlay')) closeModal(); });
  if (onDelete) $('[data-del]', root).onclick = guard(async () => { if (confirm(deleteConfirm)) { await onDelete(); closeModal(); route(); } });
  form.onsubmit = guard(async e => {
    e.preventDefault();
    if (!onSubmit) return closeModal();
    const btn = $('.btn.primary', form); btn.disabled = true;
    try { const data = Object.fromEntries(new FormData(form)); const keep = await onSubmit(data, form); if (!keep) { closeModal(); route(); } }
    finally { btn.disabled = false; }
  });
  onOpen && onOpen(form);
  setTimeout(() => { const f = $('input:not([type=hidden]):not([type=color]),select', form); if (f && matchMedia('(min-width:761px)').matches) f.focus(); }, 50);
}
function closeModal() { $('#modal-root').innerHTML = ''; }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
const accountOptions = (sel, blank) => (blank ? opt('', blank, sel) : '') + S.accounts.filter(a => !a.archived || String(a.id) === String(sel)).map(a => opt(a.id, isMain(a.currency) ? a.name : `${a.name} (${a.currency})`, sel)).join('');
const categoryOptions = (kind, sel, blank = 'Uncategorised') => opt('', blank, sel) + S.categories.filter(c => !kind || c.kind === kind).map(c => opt(c.id, c.name, sel)).join('');
async function loadRefs() { [S.accounts, S.categories, S.fx] = await Promise.all([api('GET', '/accounts'), api('GET', '/categories'), api('GET', '/fx')]); }
const fxConvert = (n, from, to) => { const r = (S.fx && S.fx.rates) || {}; if (!from || !to || from === to || !r[from] || !r[to]) return Number(n) || 0; return (Number(n) || 0) / r[from] * r[to]; };

// ================= transaction form =================
async function txModal(tx = null, preset = {}) {
  if (!S.accounts.length) await loadRefs();
  if (!S.accounts.length) { toast('Add an account first', true); location.hash = '#/accounts'; return; }
  let type = tx?.type || preset.type || 'expense';
  const v = { amount: tx?.amount ?? preset.amount ?? '', account_id: tx?.account_id ?? preset.account_id ?? S.accounts.find(a => !a.archived)?.id, to_account_id: tx?.to_account_id ?? preset.to_account_id ?? '', category_id: tx?.category_id ?? preset.category_id ?? '', date: tx?.date ?? preset.date ?? today(), payee: tx?.payee ?? preset.payee ?? '', note: tx?.note ?? preset.note ?? '', tags: tx?.tags ?? '' };
  modal({
    title: tx ? 'Edit transaction' : 'New transaction',
    body: `
      ${tx ? '' : `<button type="button" class="va-open" id="tx-voice">${svgIcon('mic', 16)} Say it instead</button>`}
      <div class="seg" id="tx-type" style="margin-bottom:16px">${['expense', 'income', 'transfer'].map(t => `<button type="button" data-t="${t}" class="${t} ${t === type ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div>
      <div class="field"><label>Amount</label>
        <div class="amt-row"><select class="input cur-pick" name="pay_currency" id="pay-cur" aria-label="Currency" title="Change the currency of this amount">${CURRENCIES.map(c => opt(c, c, tx?.orig_currency || preset.pay_currency || '')).join('')}</select>
        <input class="input num" name="amount" type="number" step="0.01" min="0.01" inputmode="decimal" value="${esc(tx?.orig_currency ? tx.orig_amount : v.amount)}" required style="font-size:22px;font-weight:700"></div>
        <span class="faint num" id="fx-hint" style="font-size:12.5px"></span></div>
      <div class="field hidden" id="f-charged"><label>Charged to account (<span id="charged-cur"></span>)</label><input class="input num" name="charged" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(tx?.orig_currency ? tx.amount : '')}"><span class="faint" style="font-size:12px">Converted with your exchange rate — change it to match your bank or card statement.</span></div>
      <div class="form-row">
        <div class="field"><label id="acc-label">From account</label><select class="input" name="account_id">${accountOptions(v.account_id)}</select></div>
        <div class="field" id="f-to"><label>To account</label><select class="input" name="to_account_id">${accountOptions(v.to_account_id, 'Choose…')}</select></div>
        <div class="field hidden" id="f-toamt"><label>Amount received (<span id="to-cur"></span>)</label><input class="input num" name="to_amount" type="number" step="0.01" min="0" inputmode="decimal" value="${esc(tx?.to_amount ?? '')}"><span class="faint" style="font-size:12px">Filled in from the exchange rate — change it to match what you actually received.</span></div>
        <div class="field" id="f-cat"><label>Category</label><select class="input" name="category_id"></select></div>
      </div>
      <div class="form-row">
        <div class="field"><label>Date</label><input class="input" type="date" name="date" value="${esc(v.date)}" required></div>
        <div class="field"><label id="payee-label">Payee</label><input class="input" name="payee" value="${esc(v.payee)}" placeholder="e.g. Panda, Employer" list="payees"></div>
      </div>
      <div class="field"><label>Note</label><input class="input" name="note" value="${esc(v.note)}" placeholder="Optional"></div>
      <div class="field"><label>Tags</label><input class="input" name="tags" value="${esc(v.tags)}" placeholder="comma separated, e.g. work, trip"></div>`,
    onOpen: f => {
      const vb = $('#tx-voice', f); if (vb) vb.onclick = () => { closeModal(); voiceAssistant({ listenNow: true }); };
      const sync = () => {
        $$('#tx-type button', f).forEach(b => b.classList.toggle('on', b.dataset.t === type));
        $('#f-to', f).classList.toggle('hidden', type !== 'transfer');
        $('#f-cat', f).classList.toggle('hidden', type === 'transfer');
        $('#acc-label', f).textContent = type === 'income' ? 'To account' : 'From account';
        $('#payee-label', f).textContent = type === 'income' ? 'Source' : type === 'transfer' ? 'Description' : 'Payee';
        const cur = $('[name=category_id]', f).value || v.category_id;
        $('[name=category_id]', f).innerHTML = categoryOptions(type, cur);
        fxSync();
      };
      let toTouched = !!(tx && tx.to_amount), chargedTouched = !!(tx && tx.orig_currency), curPicked = !!(tx && tx.orig_currency);
      const accCur = id => (S.accounts.find(a => String(a.id) === String(id)) || {}).currency || S.user.currency;
      const curSel = $('#pay-cur', f);
      if (!curPicked) curSel.value = accCur($('[name=account_id]', f).value);
      const fxSync = () => {
        const fromC = accCur($('[name=account_id]', f).value);
        if (type === 'transfer' || !curPicked) curSel.value = fromC;
        curSel.disabled = type === 'transfer';
        const payC = curSel.value, amt = Number($('[name=amount]', f).value) || 0, foreign = payC !== fromC;
        $('#f-charged', f).classList.toggle('hidden', !foreign);
        let inAcc = amt;
        if (foreign) {
          $('#charged-cur', f).textContent = fromC;
          if (!chargedTouched) $('[name=charged]', f).value = amt ? (Math.round(fxConvert(amt, payC, fromC) * 100) / 100) : '';
          inAcc = Number($('[name=charged]', f).value) || 0;
        }
        const hints = [];
        if (foreign && amt) hints.push(`1 ${payC} = ${fxConvert(1, payC, fromC).toFixed(4)} ${fromC}`);
        if (!isMain(fromC) && inAcc) hints.push(`≈ ${money(fxConvert(inAcc, fromC, S.user.currency))}`);
        $('#fx-hint', f).textContent = hints.join(' · ');
        const toC = accCur($('[name=to_account_id]', f).value);
        const cross = type === 'transfer' && $('[name=to_account_id]', f).value && toC !== fromC;
        $('#f-toamt', f).classList.toggle('hidden', !cross);
        if (cross) { $('#to-cur', f).textContent = toC; if (!toTouched) $('[name=to_amount]', f).value = amt ? (Math.round(fxConvert(amt, fromC, toC) * 100) / 100) : ''; }
        else if (!toTouched) $('[name=to_amount]', f).value = '';
      };
      curSel.addEventListener('change', () => { curPicked = true; chargedTouched = false; fxSync(); });
      $('[name=charged]', f).addEventListener('input', () => { chargedTouched = true; fxSync(); });
      ['account_id', 'to_account_id', 'amount'].forEach(n => $(`[name=${n}]`, f).addEventListener('input', () => { if (n === 'amount') chargedTouched = false; fxSync(); }));
      ['account_id', 'to_account_id'].forEach(n => $(`[name=${n}]`, f).addEventListener('change', fxSync));
      $('[name=to_amount]', f).addEventListener('input', () => { toTouched = true; });
      $$('#tx-type button', f).forEach(b => b.onclick = () => { type = b.dataset.t; sync(); });
      sync();
    },
    onSubmit: async d => {
      d.type = type; if (!d.to_amount) delete d.to_amount;
      const accC = (S.accounts.find(a => String(a.id) === String(d.account_id)) || {}).currency || S.user.currency;
      const payC = $('#pay-cur', document).value || accC;
      if (type !== 'transfer' && payC !== accC) {
        if (!(Number(d.charged) > 0)) throw new Error(`Enter the amount charged in ${accC}`);
        d.orig_currency = payC; d.orig_amount = d.amount; d.amount = d.charged;
      } else { d.orig_currency = null; d.orig_amount = null; }
      delete d.charged; delete d.pay_currency;
      await api(tx ? 'PUT' : 'POST', tx ? `/transactions/${tx.id}` : '/transactions', d);
      toast(tx ? 'Transaction updated' : 'Transaction added');
    },
    onDelete: tx ? () => api('DELETE', `/transactions/${tx.id}`) : null
  });
}

function txRow(t, click = true) {
  const isT = t.type === 'transfer';
  const title = t.payee || (isT ? 'Transfer' : t.category_name || 'Uncategorised');
  const meta = isT ? `${esc(t.account_name)} → ${esc(t.to_account_name)}` : `${esc(t.category_name || 'Uncategorised')} · ${esc(t.account_name)}`;
  return `<div class="item ${click ? 'click' : ''}" data-tx="${t.id}">
    ${isT ? catBadge('transfer', '#2563eb') : catBadge(t.category_icon, t.category_color)}
    <div class="grow"><div class="title">${esc(title)}</div><div class="meta">${meta} · ${fmtDate(t.date)}</div></div>
    <div style="text-align:right"><div class="amt num ${t.type === 'income' ? 'pos' : t.type === 'expense' ? '' : 'muted'}">${signed(t.amount, t.type, t.account_currency)}</div>${isT && t.to_account_currency && t.to_account_currency !== t.account_currency && t.to_amount ? `<div class="faint num" style="font-size:12px">→ ${money(t.to_amount, { cur: t.to_account_currency })}</div>` : !isT && t.orig_currency ? `<div class="faint num" style="font-size:12px">paid ${money(t.orig_amount, { cur: t.orig_currency })}</div>` : !isT && !isMain(t.account_currency) && t.amount_main != null ? `<div class="faint num" style="font-size:12px">${approx(t.amount_main, t.account_currency)}</div>` : ''}</div></div>`;
}
function bindTxRows(el, rows) { $$('[data-tx]', el).forEach(r => r.onclick = () => txModal(rows.find(t => t.id === Number(r.dataset.tx)))); }

// ================= charts =================
function destroyCharts() { S.charts.forEach(c => c.destroy()); S.charts = []; }
function chartTheme() {
  const cs = getComputedStyle(document.documentElement);
  return { text: cs.getPropertyValue('--muted').trim(), grid: cs.getPropertyValue('--border').trim(), green: cs.getPropertyValue('--green').trim(), red: cs.getPropertyValue('--red').trim(), brand: cs.getPropertyValue('--brand').trim() };
}
function makeChart(canvas, cfg) {
  if (!window.Chart || !canvas) return;
  const th = chartTheme();
  Chart.defaults.color = th.text; Chart.defaults.borderColor = th.grid; Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
  S.charts.push(new Chart(canvas, cfg));
}
const moneyTick = v => Math.abs(v) >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : v;
// ---- clickable charts & names: open the matching transactions ----
const monthBounds = ym => ({ from: `${ym}-01`, to: new Date(+ym.slice(0, 4), +ym.slice(5, 7), 0).toLocaleDateString('en-CA') });
const txLink = (label, f, cls = '') => `<a href="#/transactions" class="lnk ${cls}" data-txf="${esc(JSON.stringify(f))}" title="Show these transactions">${label}</a>`;
function openTx(f) {
  if (location.hash !== '#/transactions') S.txBack = location.hash;
  S.txFilter = { from: '', to: '', type: '', account_id: '', category_id: '', search: '', ...f };
  if (location.hash === '#/transactions') route(); else location.hash = '#/transactions';
}
document.addEventListener('click', e => {
  const a = e.target.closest('[data-txf]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  try { openTx(JSON.parse(a.dataset.txf)); } catch (x) {}
}, true);
const clickable = onPick => onPick ? {
  onClick: (evt, els) => { if (els && els.length) onPick(els[0].index, els[0].datasetIndex); },
  onHover: (evt, els) => { const t = evt.native && evt.native.target; if (t) t.style.cursor = els && els.length ? 'pointer' : 'default'; }
} : {};
function cashflowChart(canvas, rows, onPick) {
  const th = chartTheme();
  makeChart(canvas, { type: 'bar', data: { labels: rows.map(r => shortMonth(r.month)), datasets: [
    { label: 'Income', data: rows.map(r => r.income), backgroundColor: th.green, borderRadius: 6, maxBarThickness: 28 },
    { label: 'Expenses', data: rows.map(r => r.expense), backgroundColor: th.red, borderRadius: 6, maxBarThickness: 28 }] },
    options: { responsive: true, maintainAspectRatio: false, ...clickable(onPick), plugins: { legend: { position: 'bottom', labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${money(c.raw)}`, footer: () => onPick ? 'Tap to see these transactions' : '' } } },
      scales: { x: { grid: { display: false } }, y: { ticks: { callback: moneyTick }, border: { display: false } } } } });
}
function donutChart(canvas, rows, onPick) {
  makeChart(canvas, { type: 'doughnut', data: { labels: rows.map(r => r.name), datasets: [{ data: rows.map(r => r.total), backgroundColor: rows.map(r => r.color), borderWidth: 2, borderColor: getComputedStyle(document.documentElement).getPropertyValue('--surface').trim() }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '68%', ...clickable(onPick), plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.label}: ${money(c.raw)}`, footer: () => onPick ? 'Tap to see these transactions' : '' } } } } });
}

// ================= views =================
const views = {};

const SAMPLE_ACCOUNTS = ['Main Bank Account', 'Savings', 'Credit Card', 'Investment Portfolio (VWRA)'];
const removeSampleData = guard(async () => {
  if (!confirm('Remove all sample data? Only the demo accounts, transactions, bills, goals, debts and budgets are deleted — anything you added yourself stays.')) return;
  const r = await api('POST', '/reset', { mode: 'sample' });
  toast(`Sample data removed (${r.removed.transactions} transactions, ${r.removed.accounts} accounts)`);
  S.dashMonth = null; S.txFilter = null; location.hash = '#/dashboard'; route();
});
// ---- per-currency cards (not converted) vs combined ----
const curMode = () => { try { return localStorage.getItem('md-cur-mode') || 'split'; } catch { return 'split'; } };
const curModeSwitch = () => `<div class="row between wrap cur-switch-row"><span class="muted" style="font-size:13px">Totals</span><div class="seg cur-switch">
  <button type="button" data-cm="split" class="${curMode() === 'split' ? 'on' : ''}">By currency</button>
  <button type="button" data-cm="combined" class="${curMode() === 'combined' ? 'on' : ''}">Combined in ${esc(S.user.currency)}</button></div></div>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-cm]'); if (!b) return; try { localStorage.setItem('md-cur-mode', b.dataset.cm); } catch {} route(); });
function curCard(c, isMainCard) {
  const m = n => money(n, { cur: c.currency, whole: true });
  const diff = c.lastExpense ? Math.round((c.expense - c.lastExpense) / c.lastExpense * 100) : null;
  return `<div class="card cur-card ${isMainCard ? 'main' : ''}">
    <div class="cur-card-head"><span class="cur-badge">${esc(c.currency)}</span><div class="grow"><strong>${esc(CURRENCY_NAMES[c.currency] || c.currency)}</strong><div class="faint" style="font-size:12px">${c.accounts} account${c.accounts === 1 ? '' : 's'}${isMainCard ? ' · main currency' : ''}</div></div></div>
    <div class="cur-grid">
      <div class="cur-nw"><span>Net worth</span><strong class="num ${c.netWorth < 0 ? 'neg' : ''}">${money(c.netWorth, { cur: c.currency })}</strong><em>${money(c.assets, { cur: c.currency, whole: true })} assets · ${money(c.owed, { cur: c.currency, whole: true })} owed</em></div>
      <div><span>Income</span><strong class="num pos">${m(c.income)}</strong></div>
      <div><span>Expenses</span><strong class="num neg">${m(c.expense)}</strong><em>${diff === null ? '' : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)}% vs last month`}</em></div>
      <div><span>Saved</span><strong class="num ${c.saved < 0 ? 'neg' : ''}">${m(c.saved)}</strong><em>${c.income ? `Savings rate ${c.savingsRate}%` : ''}</em></div>
    </div></div>`;
}
// ---- Monthly summary: total income / expenses / transfers per month ----
// every income / expense / transfer of one month, day 1 to the last day, in one currency
async function openMonthList(ym, type, cur, people) {
  const { from, to } = monthBounds(ym);
  const label = { income: 'Income', expense: 'Expenses', transfer: 'Transfers' }[type];
  const title = `${label} · ${new Date(ym + '-01T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })} · ${cur}`;
  modal({ title, foot: false, body: '<div class="muted">Loading…</div>' });
  const lists = await Promise.all(people.map(async p => { try { const r = await api('GET', `/transactions?type=${type}&from=${from}&to=${to}&limit=5000`, undefined, { token: p.token }); return r.rows.map(t => ({ ...t, _who: p })); } catch { return []; } }));
  const rows = lists.flat().filter(t => (t.account_currency || S.user.currency) === cur).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const fm = n => money(n, { cur });
  const total = rows.reduce((s, t) => s + t.amount, 0);
  const days = {}; rows.forEach(t => (days[t.date] = days[t.date] || []).push(t));
  const many = people.length > 1;
  const body = document.querySelector('.modal-body') || document.querySelector('.modal .body') || document.querySelector('.modal');
  if (!body) return;
  const dayName = d => new Date(d + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  body.innerHTML = `<div class="ml-sum"><div><span>Total ${label.toLowerCase()}</span><strong class="num ${type === 'income' ? 'pos' : type === 'expense' ? 'neg' : 'xfer'}">${fm(total)}</strong></div>
      <div><span>Transactions</span><strong>${rows.length}</strong></div><div><span>Days</span><strong>${Object.keys(days).length}</strong></div></div>
    ${rows.length ? Object.keys(days).sort().map(d => { const list = days[d]; const sub = list.reduce((s, t) => s + t.amount, 0);
      return `<div class="ml-day"><div class="ml-dayhead"><b>${dayName(d)}</b><span class="num">${fm(sub)}</span></div>
        ${list.map(t => `<div class="ml-row ${t._who.id === S.user.id ? 'mine' : ''}" ${t._who.id === S.user.id ? `data-mltx="${t.id}"` : ''}>
          ${catBadge(type === 'transfer' ? 'transfer' : t.category_icon, type === 'transfer' ? '#3b82f6' : t.category_color)}
          <div class="grow" style="min-width:0"><div class="ml-name">${esc(t.payee || (type === 'transfer' ? `${t.account_name || ''} → ${t.to_account_name || ''}` : t.category_name || 'Uncategorised'))}</div>
            <div class="faint ml-meta">${esc([type === 'transfer' ? '' : t.category_name, t.account_name, many ? (t._who.id === S.user.id ? 'You' : t._who.name.split(' ')[0]) : '', t.note].filter(Boolean).join(' · '))}</div></div>
          <strong class="num">${fm(t.amount)}</strong></div>`).join('')}</div>`; }).join('') : '<div class="muted" style="padding:20px 0;text-align:center">Nothing recorded in this month.</div>'}`;
  body.querySelectorAll('[data-mltx]').forEach(el => el.onclick = () => { closeModal(); openTx({ from, to, type, search: '' }); });
}
async function renderMonthlySummary(box, mine, month, dash) {
  if (!box || !mine) return;
  const multi = getProfiles().length > 1;
  let scope = multi ? (S.msumScope || 'household') : 'me';
  let m = mine, who = {}, failed = [], members = [{ p: { id: S.user.id, name: S.user.name, token: S.token }, d: dash }];
  const zeroRows = () => mine.months.map(k => ({ month: k, income: 0, expense: 0, transfer: 0, net: 0, count: 0 }));
  // a tab for every currency you hold an account in, even before it has transactions
  const withHeld = (mm, dashes) => { const have = new Set(mm.byCurrency.map(c => c.currency)); const extra = [];
    dashes.forEach(({ d, p }) => (d && d.byCurrency || []).forEach(c => { if (c.accounts && !have.has(c.currency)) { have.add(c.currency); extra.push({ currency: c.currency, rows: zeroRows() }); } if (c.accounts) (who[c.currency] = who[c.currency] || new Set()).add(p.id === S.user.id ? 'me' : p.name.split(' ')[0]); }));
    const all = [...mm.byCurrency, ...extra].sort((a, b) => (a.currency === S.user.currency ? -1 : b.currency === S.user.currency ? 1 : a.currency.localeCompare(b.currency)));
    return { ...mm, byCurrency: all }; };
  if (scope === 'household') {
    box.innerHTML = '<div class="muted">Loading monthly summary…</div>';
    if (!S.fx) S.fx = await api('GET', '/fx').catch(() => null);
    const all = await householdData(month);
    failed = all.filter(r => r.err).map(r => r.p);
    const ok = all.filter(r => !r.err && r.d.monthly); members = ok;
    const add = (a, b, f = 1) => a.map((r, i) => { const o = b[i]; return o ? { ...r, income: r.income + o.income * f, expense: r.expense + o.expense * f, transfer: r.transfer + o.transfer * f, net: r.net + o.net * f, count: r.count + o.count } : r; });
    const zero = mine.months.map(k => ({ month: k, income: 0, expense: 0, transfer: 0, net: 0, count: 0 }));
    const byCur = {}; let combined = zero;
    ok.forEach(r => {
      const byMonth = rows => mine.months.map(k => rows.find(x => x.month === k));
      r.d.monthly.byCurrency.forEach(c => { byCur[c.currency] = add(byCur[c.currency] || zero, byMonth(c.rows)); (who[c.currency] = who[c.currency] || new Set()).add(r.p.id === S.user.id ? 'me' : r.p.name.split(' ')[0]); });
      combined = add(combined, byMonth(r.d.monthly.combined), fxConvert(1, r.d.currency || r.p.currency, S.user.currency) || 1);
    });
    m = { months: mine.months, combined, byCurrency: Object.keys(byCur).sort((a, b) => (a === S.user.currency ? -1 : b === S.user.currency ? 1 : a.localeCompare(b))).map(c => ({ currency: c, rows: byCur[c] })) };
  }
  if (scope === 'me') who = {};
  m = withHeld(m, members);
  const onlyMine = c => scope === 'me' || (who[c] && who[c].size === 1 && who[c].has('me'));
  const split = curMode() === 'split' && m.byCurrency.length > 1;
  const curs = split ? m.byCurrency.map(c => c.currency) : [];
  let cur = S.msumCur && curs.includes(S.msumCur) ? S.msumCur : curs[0];
  let showAll = !!S.msumAll;
  const draw = () => {
    const rows = split ? m.byCurrency.find(c => c.currency === cur).rows : m.combined;
    const c = split ? cur : S.user.currency;
    const fm = n => money(n, { cur: c, whole: true });
    const list = showAll ? rows : rows.slice(0, 6);
    const used = list.filter(r => r.count);
    const tot = k => used.reduce((s, r) => s + r[k], 0);
    const avg = k => used.length ? tot(k) / used.length : 0;
    const mb = k => monthBounds(k);
    const linkable = onlyMine(c);
    const cell = (label, val, cls, f) => `<div class="ms-fig"><span>${label}</span>${f ? `<button type="button" class="ms-open lnk" data-msm="${f.month}" data-mst="${f.type}"><strong class="num ${cls}">${val}</strong></button>` : `<strong class="num ${cls}">${val}</strong>`}</div>`;
    const whoTxt = scope === 'household' && who[c] ? [...who[c]].map(x => x === 'me' ? 'You' : x).join(', ') : '';
    box.innerHTML = `<div class="card-head"><h3>Monthly summary</h3>${split ? '' : `<span class="faint" style="font-size:12.5px">${esc(c)}${m.byCurrency.length > 1 ? ' · combined' : ''}</span>`}</div>
      ${multi ? `<div class="seg ms-scope"><button type="button" data-msscope="household" class="${scope === 'household' ? 'on' : ''}">Household</button><button type="button" data-msscope="me" class="${scope === 'me' ? 'on' : ''}">Only me</button></div>` : ''}
      ${split ? `<div class="seg ms-tabs">${curs.map(x => `<button type="button" data-mscur="${esc(x)}" class="${x === cur ? 'on' : ''}">${esc(x)}</button>`).join('')}</div>` : ''}
      ${failed.length ? `<div class="ms-warn">${svgIcon('alertTri', 15)} <span>Couldn't load ${failed.map(f => `<b>${esc(f.name)}</b>`).join(', ')}'s money, so it is missing here. <button type="button" class="lnk" data-msrelogin="${esc(failed[0].id)}">Sign in to ${esc(failed[0].name.split(' ')[0])} again</button></span></div>` : ''}
      ${whoTxt ? `<div class="faint ms-who">${esc(c)} money of: ${esc(whoTxt)}</div>` : ''}
      <div class="ms-head"><span>Month</span><span>Income</span><span>Expenses</span><span>Transfers</span><span>Net</span></div>
      <div class="ms-list">${list.map(r => `<div class="ms-row ${r.count ? '' : 'empty'}">
        <div class="ms-month">${(t => linkable ? txLink(t, mb(r.month)) : t)(`<b>${new Date(r.month + '-01T00:00:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}</b>`)}<em>${r.count} transaction${r.count === 1 ? '' : 's'}</em></div>
        ${cell('Income', fm(r.income), 'pos', r.income ? { month: r.month, type: 'income' } : null)}
        ${cell('Expenses', fm(r.expense), 'neg', r.expense ? { month: r.month, type: 'expense' } : null)}
        ${cell('Transfers', fm(r.transfer), 'xfer', r.transfer ? { month: r.month, type: 'transfer' } : null)}
        ${cell('Net', (r.net > 0 ? '+' : '') + fm(r.net), r.net < 0 ? 'neg' : 'pos', null)}
      </div>`).join('')}</div>
      <div class="ms-row ms-total"><div class="ms-month"><b>Total · last ${list.length} months</b></div>
        ${cell('Income', fm(tot('income')), 'pos')}${cell('Expenses', fm(tot('expense')), 'neg')}${cell('Transfers', fm(tot('transfer')), 'xfer')}${cell('Net', fm(tot('net')), tot('net') < 0 ? 'neg' : 'pos')}</div>
      <div class="ms-row ms-avg"><div class="ms-month"><b>Monthly average</b><em>${used.length} active month${used.length === 1 ? '' : 's'}</em></div>
        ${cell('Income', fm(avg('income')), '')}${cell('Expenses', fm(avg('expense')), '')}${cell('Transfers', fm(avg('transfer')), '')}${cell('Net', fm(avg('net')), '')}</div>
      <button type="button" class="btn sm ghost ms-more">${showAll ? 'Show last 6 months' : 'Show last 12 months'}</button>`;
    box.querySelectorAll('[data-mscur]').forEach(b => b.onclick = () => { cur = S.msumCur = b.dataset.mscur; draw(); });
    box.querySelector('.ms-more').onclick = () => { showAll = S.msumAll = !showAll; draw(); };
    box.querySelectorAll('[data-msm]').forEach(b => b.onclick = () => openMonthList(b.dataset.msm, b.dataset.mst, c, scope === 'household' ? members.map(x => x.p) : [{ id: S.user.id, name: S.user.name, token: S.token }]));
    box.querySelectorAll('[data-msrelogin]').forEach(b => b.onclick = () => switchProfile(b.dataset.msrelogin));
    box.querySelectorAll('[data-msscope]').forEach(b => b.onclick = () => { S.msumScope = b.dataset.msscope; renderMonthlySummary(box, mine, month); });
  };
  draw();
}
function householdData(month) {
  const key = month + '|' + getProfiles().map(p => p.token).join(',');
  if (!S.hh || S.hh.key !== key || Date.now() - S.hh.at > 4000) S.hh = { key, at: Date.now(), p: Promise.all(getProfiles().map(async p => {
    try { const d = p.id === S.user.id && S.lastDash && S.lastDash.month === month ? S.lastDash : await api('GET', `/dashboard?month=${month}`, undefined, { token: p.token }); return { p, d }; }
    catch { return { p, err: true }; }
  })) };
  return S.hh.p;
}
async function renderHousehold(box, month) {
  if (!S.fx) S.fx = await api('GET', '/fx').catch(() => null);
  const rows = await householdData(month);
  const conv = (n, cur) => fxConvert(n, cur, S.user.currency);
  const ok = rows.filter(r => !r.err);
  const tot = k => ok.reduce((t, r) => t + conv(r.d[k], r.p.currency), 0);
  const initialsOf = n => (n || '?').split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();
  const curList = r => (r.d.byCurrency && r.d.byCurrency.length ? r.d.byCurrency : [{ currency: r.p.currency, netWorth: r.d.netWorth, income: r.d.income, expense: r.d.expense }]);
  const split = curMode() === 'split';
  const perCur = {};
  ok.forEach(r => curList(r).forEach(c => { const t = perCur[c.currency] = perCur[c.currency] || { netWorth: 0, income: 0, expense: 0, members: new Set() }; t.netWorth += c.netWorth; t.income += c.income; t.expense += c.expense; t.members.add(r.p.name.split(' ')[0]); }));
  const curOrder = Object.keys(perCur).sort((a, b) => (a === S.user.currency ? -1 : b === S.user.currency ? 1 : a.localeCompare(b)));
  const totalsHtml = split ? `<div class="hh-curs">${curOrder.map(c => { const t = perCur[c]; const m = n => money(n, { cur: c, whole: true }); return `<div class="hh-cur"><div class="cur-card-head"><span class="cur-badge">${esc(c)}</span><div class="grow"><strong>${esc(CURRENCY_NAMES[c] || c)}</strong><div class="faint" style="font-size:12px">${esc([...t.members].join(', '))}</div></div></div>
      <div class="hh-cur-figs"><div><span>Net worth</span><strong class="num">${money(t.netWorth, { cur: c })}</strong></div><div><span>Income</span><strong class="num pos">${m(t.income)}</strong></div><div><span>Spending</span><strong class="num neg">${m(t.expense)}</strong></div></div></div>`; }).join('')}</div>` : '';
  box.innerHTML = `<div class="card-head"><h3 class="row" style="gap:8px">${svgIcon('users', 18)} Household · ${fmtMonth(month)}</h3><button class="btn sm ghost" id="hh-manage">Manage users</button></div>
    ${curOrder.length > 1 ? curModeSwitch() : ''}
    ${split && curOrder.length > 1 ? totalsHtml : `<div class="hh-total"><div><div class="muted" style="font-size:13px">Combined net worth</div><div class="num" style="font-size:26px;font-weight:800">${money(tot('netWorth'))}</div></div>
      <div><div class="muted" style="font-size:13px">Income</div><div class="num pos" style="font-size:18px;font-weight:700">${money(tot('income'), { whole: true })}</div></div>
      <div><div class="muted" style="font-size:13px">Spending</div><div class="num neg" style="font-size:18px;font-weight:700">${money(tot('expense'), { whole: true })}</div></div></div>`}
    <div class="hh-grid">${rows.map(r => r.err ? `<div class="hh-member"><div class="avatar">${esc(initialsOf(r.p.name))}</div><div class="grow"><div class="title">${esc(r.p.name)}</div><div class="meta">Sign in again to include this user</div></div></div>` : `
      <button class="hh-member ${r.p.id === S.user.id ? 'me' : ''}" data-hh="${r.p.id}" title="${r.p.id === S.user.id ? 'You' : 'Switch to ' + esc(r.p.name)}">
        <div class="avatar">${esc(initialsOf(r.p.name))}</div>
        <div class="grow" style="text-align:left;min-width:0"><div class="title">${esc(r.p.name)}${r.p.id === S.user.id ? ' <span class="faint">(you)</span>' : ''}</div>
          ${split && curList(r).length > 1 ? curList(r).map(c => `<div class="meta num"><b>${esc(c.currency)}</b> ${money(c.netWorth, { cur: c.currency, whole: true })} · <span class="pos">+${money(c.income, { cur: c.currency, whole: true })}</span> <span class="neg">−${money(c.expense, { cur: c.currency, whole: true })}</span></div>`).join('') : `
          <div class="meta num">Net worth ${money(r.d.netWorth, { cur: r.p.currency, whole: true })}${!split && r.p.currency !== S.user.currency ? ` · ${approx(conv(r.d.netWorth, r.p.currency), r.p.currency)}` : ''}</div>
          <div class="meta num"><span class="pos">+${money(r.d.income, { cur: r.p.currency, whole: true })}</span> · <span class="neg">−${money(r.d.expense, { cur: r.p.currency, whole: true })}</span></div>`}</div>
      </button>`).join('')}</div>`;
  $('#hh-manage', box).onclick = profileMenu;
  $$('[data-hh]', box).forEach(b => b.onclick = () => { if (+b.dataset.hh !== S.user.id) switchProfile(+b.dataset.hh); });
}
// second-currency summary card: the same totals shown in another currency (e.g. SAR next to PHP)
function dashAltCurrency(accounts) {
  const main = S.user.currency, rates = (S.fx && S.fx.rates) || {};
  let saved = null; try { saved = localStorage.getItem('md-alt-cur-' + S.user.id); } catch {}
  if (saved === 'none') return null;
  if (saved && saved !== main && rates[saved]) return saved;
  // default: the currency most of your other-currency money is held in, else SAR (or USD if SAR is main)
  const held = {}; (accounts || []).forEach(a => { if (a.currency && a.currency !== main) held[a.currency] = (held[a.currency] || 0) + Math.abs(a.balance_main || 0); });
  const top = Object.entries(held).sort((a, b) => b[1] - a[1])[0];
  if (top && rates[top[0]]) return top[0];
  return main === 'SAR' ? 'USD' : 'SAR';
}
function altCurrencyCard(d, cur, month) {
  const main = S.user.currency, c = n => fxConvert(n, main, cur);
  const names = (S.fx && S.fx.names) || {}, codes = Object.keys((S.fx && S.fx.rates) || {}).filter(k => k !== main).sort();
  const rate = fxConvert(1, cur, main), saved = d.income - d.expense;
  const rateTxt = rate >= 1 ? `1 ${cur} = ${money(rate, { cur: main })}` : `1 ${main} = ${money(c(1), { cur })}`;
  const cell = (label, v, hint, cls = '') => `<div class="alt-cell"><div class="label">${label}</div><div class="value num ${cls}">${money(v, { cur })}</div>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;
  return `<div class="card alt-cur-card" style="margin-top:16px">
    <div class="card-head"><h3 class="row" style="gap:8px">${svgIcon('globe', 18)} In ${esc(names[cur] || cur)}</h3>
      <select class="input alt-select" id="alt-cur" aria-label="Second currency">${codes.map(k => `<option value="${k}" ${k === cur ? 'selected' : ''}>${k}</option>`).join('')}<option value="none">Hide card</option></select></div>
    <div class="alt-grid">
      ${cell('Net worth', c(d.netWorth), `${money(c(d.assets), { cur, whole: true })} assets · ${money(c(d.liabilities), { cur, whole: true })} owed`)}
      ${cell('Income', c(d.income), fmtMonth(month), 'pos')}
      ${cell('Expenses', c(d.expense), `${money(c(d.dailyAvg), { cur })} / day`, 'neg')}
      ${cell('Saved this month', c(saved), `Savings rate ${d.savingsRate}%`, saved >= 0 ? '' : 'neg')}
    </div>
    <div class="faint" style="font-size:12px;margin-top:10px">${rateTxt} · <a class="lnk" href="#/currency">exchange rates</a></div>
  </div>`;
}
views.dashboard = async el => {
  const month = S.dashMonth || thisMonth();
  const d = await api('GET', `/dashboard?month=${month}`);
  if (!d.recent.length && month === thisMonth()) {
    el.innerHTML = topbar(`Hello, ${esc(S.user.name.split(' ')[0])}`) + `<div class="card">${emptyState('👋', 'No transactions yet. Add your accounts and record your first income or expense — or load sample data to explore.', `<a class="btn primary" href="#/accounts">${ic('plus')}Set up accounts</a> <button class="btn" id="demo">Load sample data</button>`)}</div>`;
    $('#demo', el).onclick = guard(async () => { await api('POST', '/demo'); toast('Sample data loaded'); route(); });
    return;
  }
  if (!S.fx) S.fx = await api('GET', '/fx').catch(() => null);
  const altCur = dashAltCurrency(d.accounts);
  const catTotal = d.byCategory.reduce((s, c) => s + c.total, 0);
  const diff = d.lastMonthExpense ? Math.round(((d.expense - d.lastMonthExpense) / d.lastMonthExpense) * 100) : null;
  const overdueBills = d.upcoming.filter(b => daysUntil(b.next_due) < 0), todayBills = d.upcoming.filter(b => daysUntil(b.next_due) === 0);
  const alertBanner = overdueBills.length || todayBills.length ? `<a class="banner ${overdueBills.length ? 'danger' : 'warn'}" href="#/bills">${ic(overdueBills.length ? 'alert' : 'bell')}<div class="grow">${overdueBills.length ? `<strong>${overdueBills.length} overdue ${overdueBills.length === 1 ? 'bill' : 'bills'}</strong> (${overdueBills.map(b => esc(b.name)).join(', ')})` : ''}${overdueBills.length && todayBills.length ? ' · ' : ''}${todayBills.length ? `<strong>Due today:</strong> ${todayBills.map(b => `${esc(b.name)} ${money(b.amount, { cur: b.currency })}`).join(', ')}` : ''}</div><span class="hide-sm">Review ${ic('chevR', 'ic-sm')}</span></a>` : '';
  el.innerHTML = topbar(`Hello, ${esc(S.user.name.split(' ')[0])}`, 'Here’s where your money stands',
    `<div class="row"><button class="icon-btn" id="m-prev">${ic('chevL')}</button><strong style="min-width:130px;text-align:center">${fmtMonth(month)}</strong><button class="icon-btn" id="m-next" ${month >= thisMonth() ? 'disabled style="opacity:.3"' : ''}>${ic('chevR')}</button></div>`) + `
  ${d.accounts.some(a => SAMPLE_ACCOUNTS.includes(a.name)) ? `<div class="banner info-b">${svgIcon('sparkles', 20)}<div class="grow"><strong>You're viewing sample data.</strong> Explore freely, then remove it to start with your own numbers.</div><button class="btn sm" id="rm-sample-d">Remove sample data</button></div>` : ''}
  ${iosInstallHint()}
  ${alertBanner}
  ${getProfiles().length > 1 ? '<div id="household" class="card household" style="margin-bottom:16px"><div class="muted">Loading household…</div></div>' : ''}
  ${d.byCurrency && d.byCurrency.length > 1 ? curModeSwitch() : ''}
  ${d.byCurrency && d.byCurrency.length > 1 && curMode() === 'split' ? `<div class="cur-cards">${d.byCurrency.map((c, i) => curCard(c, i === 0)).join('')}</div>` : `  <div class="grid g-4">
    <div class="card stat hero"><div class="label">Net worth</div><div class="value num">${money(d.netWorth)}</div><div class="hint">${money(d.assets, { whole: true })} assets · ${money(d.liabilities, { whole: true })} owed</div></div>
    <div class="card stat"><div class="label">Income</div><div class="value num pos">${money(d.income)}</div><div class="hint">${fmtMonth(month)}</div></div>
    <div class="card stat"><div class="label">Expenses</div><div class="value num neg">${money(d.expense)}</div><div class="hint">${diff === null ? `${money(d.dailyAvg)} / day` : `${diff > 0 ? '▲' : '▼'} ${Math.abs(diff)}% vs last month`}</div></div>
    <div class="card stat"><div class="label">Saved this month</div><div class="value num ${d.income - d.expense >= 0 ? '' : 'neg'}">${money(d.income - d.expense)}</div><div class="hint">Savings rate ${d.savingsRate}%</div></div>
  </div>`}
  ${altCur && !(d.byCurrency && d.byCurrency.length > 1 && curMode() === 'split') ? altCurrencyCard(d, altCur, month) : ''}
  <div class="grid g-main" style="margin-top:16px">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Cash flow · last 6 months</h3><a href="#/reports" class="btn sm ghost">Reports</a></div><div class="chart-box"><canvas id="c-flow"></canvas></div></div>
      ${d.monthly ? '<div class="card" id="msum"></div>' : ''}
      <div class="grid g-2">
        <div class="card"><div class="card-head"><h3>Spending by category</h3></div>
          ${d.byCategory.length ? `<div class="chart-box sm"><canvas id="c-cat"></canvas></div><div class="list" style="margin-top:10px">${d.byCategory.slice(0, 5).map(c => `<div class="row between" style="padding:5px 0;font-size:14px"><span class="row" style="gap:8px"><i style="width:10px;height:10px;border-radius:3px;background:${c.color}"></i>${txLink(esc(c.name), { ...monthBounds(month), type: 'expense', category_id: c.id ?? 'none' })}</span><span class="num">${money(c.total, { whole: true })} <span class="faint">${Math.round(c.total / catTotal * 100)}%</span></span></div>`).join('')}</div>` : emptyState('🧾', 'No spending this month')}
        </div>
        <div class="card"><div class="card-head"><h3>Budgets</h3><a href="#/budgets" class="btn sm ghost">Manage</a></div>
          ${d.budgets.length ? d.budgets.slice(0, 6).map(b => `<div style="margin-bottom:13px"><div class="row between" style="font-size:14px;margin-bottom:6px"><span class="row" style="gap:6px">${catIcon(b.icon)} ${txLink(esc(b.category_name), { ...monthBounds(month), type: 'expense', category_id: b.category_id })}</span><span class="num ${b.pct > 100 ? 'neg' : 'muted'}">${money(b.spent, { whole: true })} / ${money(b.amount, { whole: true })}</span></div>${progressBar(b.pct)}</div>`).join('') : emptyState('🎯', 'No budgets yet', '<a class="btn sm" href="#/budgets">Set a budget</a>')}
        </div>
      </div>
      <div class="card"><div class="card-head"><h3>Recent transactions</h3><a href="#/transactions" class="btn sm ghost">View all</a></div><div class="list" id="recent">${d.recent.map(t => txRow(t)).join('') || emptyState('📭', 'No transactions yet')}</div></div>
    </div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Accounts</h3><a href="#/accounts" class="btn sm ghost">Manage</a></div><div class="list">${d.accounts.map(a => `<div class="item"><div class="badge-ic" style="background:${a.color}1a;color:${a.color}">${svgIcon(ACCOUNT_ICONS[a.type] || 'briefcase', 19)}</div><div class="grow"><div class="title">${txLink(esc(a.name), { account_id: String(a.id) })}</div><div class="meta">${ACCOUNT_TYPES[a.type] || a.type}</div></div><div style="text-align:right"><div class="amt num ${a.balance < 0 ? 'neg' : ''}">${money(a.balance, { cur: a.currency })}</div>${isMain(a.currency) ? '' : `<div class="faint num" style="font-size:12px">${approx(a.balance_main, a.currency)}</div>`}</div></div>`).join('')}</div></div>
      <div class="card"><div class="card-head"><h3>Upcoming bills · 30 days</h3><a href="#/bills" class="btn sm ghost">All bills</a></div><div class="list">${d.upcoming.map(b => { const n = daysUntil(b.next_due); return `<div class="item">${catBadge(b.icon || '🧾', b.color)}<div class="grow"><div class="title"><a class="lnk" href="#/bills" title="Open Bills & Payments">${esc(b.name)}</a></div><div class="meta">${fmtDate(b.next_due)}</div></div><div style="text-align:right"><div class="amt num">${money(b.amount, { cur: b.currency })}</div><span class="tag ${n < 0 ? 'red' : n <= 3 ? 'amber' : ''}">${n < 0 ? `${-n}d overdue` : n === 0 ? 'Today' : `in ${n}d`}</span></div></div>`; }).join('') || emptyState('✅', 'Nothing due soon')}</div></div>
      <div class="card"><div class="card-head"><h3>Savings goals</h3><a href="#/goals" class="btn sm ghost">All goals</a></div>${d.goals.map(g => { const p = Math.round(g.saved / g.target * 100); return `<div style="margin-bottom:14px"><div class="row between" style="font-size:14px;margin-bottom:6px"><a class="lnk" href="#/goals" title="Open Savings Goals"><strong>${esc(g.name)}</strong></a><span class="muted num">${p}%</span></div>${progressBar(p, g.color)}<div class="faint num" style="font-size:12.5px;margin-top:4px">${money(g.saved, { whole: true })} of ${money(g.target, { whole: true })}</div></div>`; }).join('') || emptyState('🐖', 'No goals yet', '<a class="btn sm" href="#/goals">Create a goal</a>')}</div>
    </div>
  </div>`;
  const altSel = $('#alt-cur', el); if (altSel) altSel.onchange = () => { try { localStorage.setItem('md-alt-cur-' + S.user.id, altSel.value); } catch {} route(); };
  const rmS = $('#rm-sample-d', el); if (rmS) rmS.onclick = () => removeSampleData();
  if ($('#household', el)) renderHousehold($('#household', el), month);
  S.lastDash = d;
  renderMonthlySummary($('#msum', el), d.monthly, month, d);
  cashflowChart($('#c-flow', el), d.flow, (i, ds) => openTx({ ...monthBounds(d.flow[i].month), type: ds === 0 ? 'income' : 'expense' }));
  if (d.byCategory.length) donutChart($('#c-cat', el), d.byCategory, i => openTx({ ...monthBounds(month), type: 'expense', category_id: d.byCategory[i].id ?? 'none' }));
  bindTxRows($('#recent', el), d.recent);
  $('#m-prev', el).onclick = () => { S.dashMonth = shiftMonth(month, -1); route(); };
  $('#m-next', el).onclick = () => { if (month < thisMonth()) { S.dashMonth = shiftMonth(month, 1); route(); } };
};

views.transactions = async el => {
  await loadRefs();
  const f = S.txFilter || (S.txFilter = { from: thisMonth() + '-01', to: today(), type: '', account_id: '', category_id: '', search: '' });
  const backTo = S.txBack && S.txBack !== '#/transactions' ? S.txBack : null;
  const backName = backTo ? ((NAV.find(([k]) => '#/' + k === backTo) || [])[1] || 'previous screen') : '';
  el.innerHTML = (backTo ? `<a href="${esc(backTo)}" class="back-link" id="tx-back">${ic('chevL')} Back to ${esc(backName)}</a>` : '') + topbar('Transactions', 'Search, filter and edit every movement of money',
    `<div class="row wrap"><button class="btn hide-sm" id="imp">${ic('upload')}Import CSV</button><button class="btn hide-sm" id="exp">${ic('download')}Export</button><button class="btn primary" id="add">${ic('plus')}Add</button></div>`) + `
  <div class="card">
    <div class="filters">
      <input class="input" id="f-search" placeholder="Search payee, note, tag…" value="${esc(f.search)}" style="flex:2;min-width:180px">
      <input class="input" type="date" id="f-from" value="${esc(f.from)}">
      <input class="input" type="date" id="f-to" value="${esc(f.to)}">
      <select class="input" id="f-type">${opt('', 'All types', f.type)}${opt('expense', 'Expenses', f.type)}${opt('income', 'Income', f.type)}${opt('transfer', 'Transfers', f.type)}</select>
      <select class="input" id="f-acc">${accountOptions(f.account_id, 'All accounts')}</select>
      <select class="input" id="f-cat">${categoryOptions('', f.category_id, 'All categories')}${opt('none', 'Uncategorised', f.category_id)}</select>
    </div>
    <div class="row wrap" id="quick" style="gap:6px;margin:-4px 0 14px">${[['This month', 0], ['Last month', 1], ['3 months', 3], ['This year', 'y'], ['All time', 'all']].map(([l, k]) => `<button class="btn sm" data-q="${k}">${l}</button>`).join('')}</div>
    <div class="grid g-3 keep" id="tx-totals" style="margin-bottom:12px"></div>
    <div class="hist-card" id="tx-hist"></div>
    <div id="tx-list"></div>
  </div>`;
  const load = guard(async () => {
    const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();
    const { rows, totals } = await api('GET', `/transactions?${qs}`);
    $('#tx-totals', el).innerHTML = `<div class="card stat" style="box-shadow:none;background:var(--surface-2)"><div class="label">Income</div><div class="value num pos" style="font-size:20px">${money(totals.income)}</div></div>
      <div class="card stat" style="box-shadow:none;background:var(--surface-2)"><div class="label">Expenses</div><div class="value num neg" style="font-size:20px">${money(totals.expense)}</div></div>
      <div class="card stat" style="box-shadow:none;background:var(--surface-2)"><div class="label">Net · ${totals.count}</div><div class="value num" style="font-size:20px">${money(totals.net)}</div></div>`;
    const list = $('#tx-list', el);
    if (!rows.length) { list.innerHTML = emptyState('🔍', 'No transactions match these filters'); return; }
    // group by date
    const groups = {}; rows.forEach(r => (groups[r.date] = groups[r.date] || []).push(r));
    list.innerHTML = Object.entries(groups).map(([d, rs]) => `<div class="row between" style="padding:14px 4px 4px;font-size:12.5px;font-weight:600;color:var(--muted)"><span>${fmtDate(d)}</span><span class="num">${money(rs.reduce((s, r) => s + (r.type === 'income' ? (r.amount_main ?? r.amount) : r.type === 'expense' ? -(r.amount_main ?? r.amount) : 0), 0))}</span></div><div class="list">${rs.map(t => txRow(t)).join('')}</div>`).join('');
    bindTxRows(list, rows);
    drawHistory();
  });
  let histChart = null;
  const drawHistory = guard(async () => {
    const box = $('#tx-hist', el); if (!box) return;
    const qs = new URLSearchParams(Object.entries({ type: f.type, account_id: f.account_id, category_id: f.category_id, search: f.search, months: S.histMonths || 12 }).filter(([, v]) => v)).toString();
    const h = await api('GET', `/transactions/history?${qs}`);
    const cat = f.category_id === 'none' ? 'Uncategorised' : (S.categories.find(c => String(c.id) === String(f.category_id)) || {}).name;
    const acc = (S.accounts.find(a => String(a.id) === String(f.account_id)) || {}).name;
    const label = [cat, acc, f.search ? `“${f.search}”` : '', f.type === 'income' ? 'income' : f.type === 'expense' ? 'expenses' : ''].filter(Boolean).join(' · ') || 'All income and expenses';
    const kind = f.type === 'income' ? 'income' : 'expense';
    const vals = h.months.map(m => m[kind]);
    const active = h.months.filter(m => m.count);
    const avg = active.length ? vals.reduce((a, b) => a + b, 0) / h.months.length : 0;
    const maxI = vals.indexOf(Math.max(...vals));
    const cur = vals[vals.length - 1], prev = vals[vals.length - 2] || 0;
    const chg = prev ? Math.round((cur - prev) / prev * 100) : null;
    const sel = m => f.from && f.to && f.from <= `${m}-31` && f.to >= `${m}-01`;
    if (histChart) { histChart.destroy(); S.charts = S.charts.filter(c => c !== histChart); histChart = null; }
    if (!active.length) { box.innerHTML = `<div class="hist-head"><h3>${svgIcon('calendar', 16)} History</h3><span class="muted">${esc(label)}</span></div><div class="muted" style="font-size:13.5px;padding:8px 0">No history yet for this selection.</div>`; return; }
    box.innerHTML = `<div class="hist-head"><h3>${svgIcon('calendar', 16)} History <span class="muted" style="font-weight:500">· ${esc(label)}</span></h3>
        <div class="seg hist-range">${[6, 12, 24].map(n => `<button type="button" data-hm="${n}" class="${(S.histMonths || 12) === n ? 'on' : ''}">${n}m</button>`).join('')}</div></div>
      <div class="hist-stats">
        <div><span>Avg / month</span><strong class="num">${money(avg, { whole: true })}</strong></div>
        <div><span>Highest</span><strong class="num">${money(vals[maxI], { whole: true })}</strong><em>${shortMonth(h.months[maxI].month)} ${h.months[maxI].month.slice(0, 4)}</em></div>
        <div><span>This month</span><strong class="num">${money(cur, { whole: true })}</strong><em class="${chg === null ? '' : (kind === 'expense' ? (chg > 0 ? 'neg' : 'pos') : (chg >= 0 ? 'pos' : 'neg'))}">${chg === null ? '—' : `${chg > 0 ? '▲' : '▼'} ${Math.abs(chg)}% vs last month`}</em></div>
        <div><span>Total ${h.months.length} months</span><strong class="num">${money(vals.reduce((a, b) => a + b, 0), { whole: true })}</strong>${h.first ? `<em>since ${fmtDate(h.first)}</em>` : ''}</div>
      </div>
      <div class="chart-box hist-chart"><canvas id="hist-c"></canvas></div>
      <div class="faint" style="font-size:12px">Tap a month to see its transactions · <a href="#" class="lnk" id="hist-all">show all months</a></div>`;
    const th = chartTheme(); const base = kind === 'income' ? th.green : th.red;
    makeChart($('#hist-c', box), { type: 'bar', data: { labels: h.months.map(m => shortMonth(m.month) + (m.month.endsWith('-01') ? ` ${m.month.slice(2, 4)}` : '')), datasets: [
        { label: kind === 'income' ? 'Income' : 'Expenses', data: vals, backgroundColor: h.months.map(m => sel(m.month) ? base : base + '66'), borderRadius: 5, maxBarThickness: 26 },
        { type: 'line', label: 'Average', data: vals.map(() => avg), borderColor: th.text, borderDash: [4, 4], borderWidth: 1.5, pointRadius: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, ...clickable(i => { const b = monthBounds(h.months[i].month); f.from = b.from; f.to = b.to; $('#f-from', el).value = f.from; $('#f-to', el).value = f.to; load(); }),
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${money(c.raw)}`, afterLabel: c => c.datasetIndex === 0 ? `${h.months[c.dataIndex].count} transactions` : '' } } },
        scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true } }, y: { ticks: { callback: moneyTick }, border: { display: false } } } } });
    histChart = S.charts[S.charts.length - 1];
    $$('[data-hm]', box).forEach(b => b.onclick = () => { S.histMonths = +b.dataset.hm; drawHistory(); });
    $('#hist-all', box).onclick = e => { e.preventDefault(); f.from = ''; f.to = ''; $('#f-from', el).value = ''; $('#f-to', el).value = ''; load(); };
  });
  let timer;
  $('#f-search', el).oninput = e => { clearTimeout(timer); timer = setTimeout(() => { f.search = e.target.value; load(); }, 250); };
  [['#f-from', 'from'], ['#f-to', 'to'], ['#f-type', 'type'], ['#f-acc', 'account_id'], ['#f-cat', 'category_id']].forEach(([s, k]) => $(s, el).onchange = e => { f[k] = e.target.value; load(); });
  $$('#quick [data-q]', el).forEach(b => b.onclick = () => {
    const k = b.dataset.q; const t = today();
    if (k === '0') { f.from = thisMonth() + '-01'; f.to = t; }
    else if (k === '1') { const m = shiftMonth(thisMonth(), -1); f.from = m + '-01'; f.to = new Date(+m.slice(0, 4), +m.slice(5), 0).toLocaleDateString('en-CA'); }
    else if (k === '3') { f.from = shiftMonth(thisMonth(), -2) + '-01'; f.to = t; }
    else if (k === 'y') { f.from = t.slice(0, 4) + '-01-01'; f.to = t; }
    else { f.from = ''; f.to = ''; }
    $('#f-from', el).value = f.from; $('#f-to', el).value = f.to; load();
  });
  $('#add', el).onclick = () => txModal();
  $('#exp', el).onclick = () => downloadFile('/export/transactions.csv', `moneydesk-transactions-${today()}.csv`);
  $('#imp', el).onclick = importModal;
  load();
};

views.accounts = async el => {
  await loadRefs();
  const active = S.accounts.filter(a => !a.archived), archived = S.accounts.filter(a => a.archived);
  const assets = active.filter(a => a.balance_main > 0).reduce((s, a) => s + a.balance_main, 0), debt = active.filter(a => a.balance_main < 0).reduce((s, a) => s - a.balance_main, 0);
  const card = a => {
    const used = a.type === 'credit' && a.credit_limit ? Math.round(Math.max(0, -a.balance) / a.credit_limit * 100) : null;
    return `<div class="card click" data-acc="${a.id}" style="cursor:pointer;border-top:4px solid ${a.color}">
      <div class="row between"><div class="row"><div class="badge-ic" style="background:${a.color}1a;color:${a.color}">${svgIcon(ACCOUNT_ICONS[a.type] || 'briefcase', 19)}</div><div><div style="font-weight:600">${esc(a.name)}</div><div class="muted" style="font-size:13px">${ACCOUNT_TYPES[a.type] || a.type} · ${esc(a.currency)}${a.archived ? ' · archived' : ''}</div></div></div><button class="icon-btn" data-edit="${a.id}">${ic('edit')}</button></div>
      <div class="num ${a.balance < 0 ? 'neg' : ''}" style="font-size:24px;font-weight:700;margin-top:16px">${money(a.balance, { cur: a.currency })}</div>
      ${isMain(a.currency) ? '' : `<div class="faint num" style="font-size:13px;margin-top:2px">${approx(a.balance_main, a.currency)}</div>`}
      ${used !== null ? `<div style="margin-top:10px">${progressBar(used)}<div class="faint" style="font-size:12.5px;margin-top:4px">${used}% of ${money(a.credit_limit, { whole: true, cur: a.currency })} limit used</div></div>` : ''}
      <div class="row" style="margin-top:14px;gap:6px"><button class="btn sm" data-q="expense" data-a="${a.id}">− Expense</button><button class="btn sm" data-q="income" data-a="${a.id}">+ Income</button><button class="btn sm" data-q="transfer" data-a="${a.id}">⇄</button></div>
    </div>`;
  };
  el.innerHTML = topbar('Accounts', `${money(assets)} in assets · ${money(debt)} on cards & overdrafts`, `<button class="btn primary" id="add">${ic('plus')}Add account</button>`) +
    (active.length ? `<div class="grid g-3">${active.map(card).join('')}</div>` : `<div class="card">${emptyState('🏦', 'No accounts yet. Add your bank accounts, cash, cards and e-wallets.')}</div>`) +
    (archived.length ? `<h3 style="margin:26px 0 12px;font-size:15px" class="muted">Archived</h3><div class="grid g-3">${archived.map(card).join('')}</div>` : '');
  $('#add', el).onclick = () => accountModal();
  $$('[data-edit]', el).forEach(b => b.onclick = e => { e.stopPropagation(); accountModal(S.accounts.find(a => a.id === +b.dataset.edit)); });
  $$('[data-q]', el).forEach(b => b.onclick = e => { e.stopPropagation(); txModal(null, { type: b.dataset.q, account_id: +b.dataset.a }); });
  $$('[data-acc]', el).forEach(c => c.onclick = () => { S.txFilter = { from: '', to: '', type: '', category_id: '', search: '', account_id: c.dataset.acc }; location.hash = '#/transactions'; });
};
function accountModal(a = null) {
  modal({
    title: a ? 'Edit account' : 'New account',
    body: `<div class="field"><label>Name</label><input class="input" name="name" value="${esc(a?.name || '')}" required placeholder="e.g. Al Rajhi Current"></div>
      <div class="form-row"><div class="field"><label>Type</label><select class="input" name="type">${Object.entries(ACCOUNT_TYPES).map(([k, l]) => opt(k, l, a?.type || 'bank')).join('')}</select></div>
      <div class="field"><label>Currency</label><select class="input" name="currency">${currencyOptions(a?.currency || S.user.currency)}</select></div></div>
      <div class="form-row"><div class="field"><label>Colour</label><input class="input" type="color" name="color" value="${esc(a?.color || '#0f766e')}" style="padding:4px"></div></div>
      <div class="form-row"><div class="field"><label>Opening balance</label><input class="input num" type="number" step="0.01" name="opening_balance" value="${esc(a?.opening_balance ?? 0)}"><span class="faint" style="font-size:12px">In the account's own currency. Use a negative number for money owed on a card.</span></div>
      <div class="field"><label>Credit limit (cards)</label><input class="input num" type="number" step="0.01" name="credit_limit" value="${esc(a?.credit_limit ?? '')}" placeholder="Optional"></div></div>
      ${a ? `<label class="row" style="gap:8px;font-size:14px"><input type="checkbox" name="archived" ${a.archived ? 'checked' : ''}> Archive this account (hide from lists, keep history)</label>` : ''}`,
    onSubmit: async d => { d.archived = !!d.archived; await api(a ? 'PUT' : 'POST', a ? `/accounts/${a.id}` : '/accounts', d); toast(a ? 'Account updated' : 'Account added'); },
    deleteConfirm: 'Deleting an account also deletes ALL of its transactions. Tip: archive it instead to keep history. Delete anyway?',
    onDelete: a ? () => api('DELETE', `/accounts/${a.id}`) : null
  });
}

views.budgets = async el => {
  await loadRefs();
  const month = S.budgetMonth || thisMonth();
  const rows = await api('GET', `/budgets?month=${month}`);
  const total = rows.reduce((s, b) => s + b.amount, 0), spent = rows.reduce((s, b) => s + b.spent, 0);
  const isCur = month === thisMonth(); const dim = new Date(+month.slice(0, 4), +month.slice(5), 0).getDate(); const day = isCur ? new Date().getDate() : dim;
  el.innerHTML = topbar('Budgets', 'Monthly spending limits per category',
    `<div class="row"><button class="icon-btn" id="m-prev">${ic('chevL')}</button><strong style="min-width:120px;text-align:center">${fmtMonth(month)}</strong><button class="icon-btn" id="m-next">${ic('chevR')}</button><button class="btn primary" id="add">${ic('plus')}<span class="hide-sm">Add budget</span></button></div>`) +
    (rows.length ? `
    <div class="grid g-3" style="margin-bottom:16px">
      <div class="card stat"><div class="label">Total budget</div><div class="value num">${money(total)}</div></div>
      <div class="card stat"><div class="label">Spent</div><div class="value num ${spent > total ? 'neg' : ''}">${money(spent)}</div><div class="hint">${Math.round(spent / (total || 1) * 100)}% used · ${Math.round(day / dim * 100)}% of month passed</div></div>
      <div class="card stat"><div class="label">Left to spend</div><div class="value num ${total - spent < 0 ? 'neg' : 'pos'}">${money(total - spent)}</div><div class="hint">${isCur && dim - day + 1 > 0 ? `${money(Math.max(0, total - spent) / (dim - day + 1))} per day for ${dim - day + 1} days` : ''}</div></div>
    </div>
    <div class="grid g-2">${rows.map(b => `<div class="card click" data-b="${b.id}" style="cursor:pointer">
      <div class="row between"><div class="row">${catBadge(b.icon, b.color)}<div><div style="font-weight:600">${txLink(esc(b.category_name), { ...monthBounds(month), type: 'expense', category_id: b.category_id })}</div><div class="muted num" style="font-size:13px">${money(b.spent)} of ${money(b.amount)}</div></div></div>
      <span class="tag ${b.pct > 100 ? 'red' : b.pct > 85 ? 'amber' : 'green'}">${b.pct > 100 ? 'Over budget' : b.pct > 85 ? 'Almost there' : 'On track'}</span></div>
      <div style="margin-top:14px">${progressBar(b.pct)}</div>
      <div class="row between" style="margin-top:8px;font-size:13px"><span class="muted">${b.pct}% used</span><span class="num ${b.remaining < 0 ? 'neg' : 'muted'}">${b.remaining < 0 ? `${money(-b.remaining)} over` : `${money(b.remaining)} left`}</span></div>
    </div>`).join('')}</div>` : `<div class="card">${emptyState('🎯', 'No budgets yet. Set a monthly limit for the categories you want to control.')}</div>`);
  $('#add', el).onclick = () => budgetModal();
  $('#m-prev', el).onclick = () => { S.budgetMonth = shiftMonth(month, -1); route(); };
  $('#m-next', el).onclick = () => { S.budgetMonth = shiftMonth(month, 1); route(); };
  $$('[data-b]', el).forEach(c => c.onclick = () => budgetModal(rows.find(b => b.id === +c.dataset.b)));
};
function budgetModal(b = null) {
  modal({
    title: b ? `Budget · ${esc(b.category_name)}` : 'New budget',
    body: `${b ? `<input type="hidden" name="category_id" value="${b.category_id}">` : `<div class="field"><label>Category</label><select class="input" name="category_id" required>${categoryOptions('expense', '', 'Choose a category…')}</select></div>`}
      <div class="field"><label>Monthly limit (${esc(S.user.currency)})</label><input class="input num" type="number" step="0.01" min="1" name="amount" value="${esc(b?.amount || '')}" required></div>`,
    onSubmit: async d => { await api('POST', '/budgets', d); toast('Budget saved'); },
    onDelete: b ? () => api('DELETE', `/budgets/${b.id}`) : null
  });
}

views.bills = async el => {
  await loadRefs();
  const [rows, payments] = await Promise.all([api('GET', '/bills'), api('GET', `/bill-payments?from=${shiftMonth(thisMonth(), -11)}-01`)]);
  const tab = S.billTab || 'upcoming';
  const active = rows.filter(b => b.active);
  const perMonth = active.reduce((s, b) => s + fxConvert(b.amount, b.currency, S.user.currency) * FREQ_PER_MONTH[b.frequency], 0);
  const overdue = active.filter(b => daysUntil(b.next_due) < 0), week = active.filter(b => { const n = daysUntil(b.next_due); return n >= 0 && n <= 7; });
  const paidThisMonth = payments.filter(p => p.date.startsWith(thisMonth()));
  const sum = a => a.reduce((t, b) => t + (b.amount_main != null ? b.amount_main : fxConvert(b.amount, b.currency || b.account_currency, S.user.currency)), 0);
  el.innerHTML = topbar('Bills & Payments', `${active.length} active bills · about ${money(perMonth)} per month`,
    `<div class="row"><a class="btn hide-sm" href="#/notifications">${ic('bell')}Alerts${S.unread ? ` <span class="pill">${S.unread}</span>` : ''}</a><button class="btn primary" id="add">${ic('plus')}Add bill</button></div>`) + `
  ${overdue.length ? `<div class="banner danger">${ic('alert')}<div class="grow"><strong>${overdue.length} overdue ${overdue.length === 1 ? 'bill' : 'bills'}</strong> · ${money(sum(overdue))} — ${overdue.map(b => esc(b.name)).join(', ')}</div></div>` : ''}
  <div class="grid g-4">
    <div class="card stat"><div class="label">${ic('alert', 'ic-sm')}Overdue</div><div class="value num ${overdue.length ? 'neg' : ''}">${money(sum(overdue))}</div><div class="hint">${overdue.length} ${overdue.length === 1 ? 'bill' : 'bills'}</div></div>
    <div class="card stat"><div class="label">${ic('clock', 'ic-sm')}Due in 7 days</div><div class="value num">${money(sum(week))}</div><div class="hint">${week.length} ${week.length === 1 ? 'bill' : 'bills'}</div></div>
    <div class="card stat"><div class="label">${ic('check', 'ic-sm')}Paid this month</div><div class="value num pos">${money(sum(paidThisMonth))}</div><div class="hint">${paidThisMonth.length} payments</div></div>
    <div class="card stat"><div class="label">${ic('bills', 'ic-sm')}Monthly commitment</div><div class="value num">${money(perMonth)}</div><div class="hint">${active.filter(b => b.autopay).length} on auto-pay</div></div>
  </div>
  <div class="tabs" style="margin:18px 0 14px">${[['upcoming', 'Upcoming'], ['calendar', 'Calendar'], ['history', 'Payment history'], ['all', 'All bills']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div id="bill-tab"></div>`;

  const billItem = b => {
    const n = daysUntil(b.next_due);
    const status = !b.active ? '<span class="tag">Paused</span>' : n < 0 ? `<span class="tag red">${-n}d overdue</span>` : n === 0 ? '<span class="tag amber">Due today</span>' : n === 1 ? '<span class="tag amber">Tomorrow</span>' : `<span class="tag">in ${n}d</span>`;
    return `<div class="item bill-item" style="${b.active ? '' : 'opacity:.55'}">
      ${catBadge(b.icon || '🧾', b.color)}
      <div class="grow"><div class="title"><a href="#" class="lnk" data-hist="${b.id}" title="Payment history">${esc(b.name)}</a> ${b.autopay ? '<span class="tag green" title="Recorded automatically on the due date">Auto-pay</span>' : ''} ${b.unread_alerts ? `<span class="dot-red" title="${b.unread_alerts} unread alert(s)"></span>` : ''}</div>
        <div class="meta">${FREQ_LABEL[b.frequency]} · ${fmtDate(b.next_due)} · ${esc(b.account_name || 'No account')}</div>
        <div class="meta faint">${ic('bell', 'ic-xs')} ${b.remind_days ? `${b.remind_days}d before` : 'on due date'}${b.last_paid ? ` · last paid ${fmtDate(b.last_paid)}` : ''}</div></div>
      <div style="text-align:right"><div class="amt num">${money(b.amount, { cur: b.currency })}</div>${status}</div>
      <div class="bill-actions">${b.active ? `<button class="btn sm primary" data-pay="${b.id}" title="Mark as paid">${ic('check')}<span class="hide-sm">Paid</span></button><button class="icon-btn" data-skip="${b.id}" title="Skip this cycle">${ic('skip')}</button>` : ''}<button class="icon-btn" data-hist="${b.id}" title="Payment history">${ic('clock')}</button><button class="icon-btn" data-edit="${b.id}" title="Edit">${ic('edit')}</button></div></div>`;
  };
  const group = (title, list, cls = '') => list.length ? `<div class="group-title ${cls}">${title} <span class="faint num">· ${money(sum(list))}</span></div><div class="list">${list.map(billItem).join('')}</div>` : '';
  const body = $('#bill-tab', el);

  if (tab === 'upcoming' || tab === 'all') {
    if (!rows.length) body.innerHTML = `<div class="card">${emptyState('🧾', 'Add rent, utilities, subscriptions and other recurring payments. You\'ll get reminders before each one is due.', `<button class="btn primary" data-addbill>${ic('plus')}Add your first bill</button>`)}</div>`;
    else if (tab === 'upcoming') {
      const later = active.filter(b => daysUntil(b.next_due) > 7 && daysUntil(b.next_due) <= 31);
      const html = group('Overdue', overdue, 'neg') + group('Due in the next 7 days', week) + group('Later this month', later);
      body.innerHTML = `<div class="card">${html || emptyState('✅', 'Nothing due in the next 30 days.')}</div>`;
    } else {
      body.innerHTML = `<div class="card">${group('Active', active)}${group('Paused', rows.filter(b => !b.active))}</div>`;
    }
  } else if (tab === 'calendar') {
    const m = S.billCalMonth || thisMonth();
    const [y, mo] = m.split('-').map(Number); const first = new Date(y, mo - 1, 1); const dim = new Date(y, mo, 0).getDate();
    const lead = (first.getDay() + 6) % 7; // Monday first
    const occ = {}; // day -> [{bill, paid}]
    active.forEach(b => { projectDates(b, m).forEach(d => (occ[d] = occ[d] || []).push({ b })); });
    payments.filter(p => p.date.startsWith(m)).forEach(p => (occ[p.date] = occ[p.date] || []).push({ p }));
    const monthTotal = Object.values(occ).flat().filter(x => x.b).reduce((s, x) => s + x.b.amount, 0);
    let cells = '';
    for (let i = 0; i < lead; i++) cells += '<div class="cal-cell empty"></div>';
    for (let d = 1; d <= dim; d++) {
      const ds = `${m}-${String(d).padStart(2, '0')}`; const list = occ[ds] || [];
      cells += `<div class="cal-cell ${ds === today() ? 'today' : ''}" data-day="${ds}"><div class="cal-day">${d}</div>${list.slice(0, 3).map(x => x.p ? `<div class="cal-chip paid" title="Paid ${esc(x.p.bill_name)}">✓ ${esc(x.p.bill_name)}</div>` : `<div class="cal-chip ${ds < today() ? 'over' : ''}" style="--c:${x.b.color || '#0f766e'}" title="${esc(x.b.name)} ${money(x.b.amount)}">${esc(x.b.name)}</div>`).join('')}${list.length > 3 ? `<div class="faint" style="font-size:11px">+${list.length - 3} more</div>` : ''}</div>`;
    }
    body.innerHTML = `<div class="card"><div class="card-head"><div class="row"><button class="icon-btn" id="c-prev">${ic('chevL')}</button><h3 style="min-width:140px;text-align:center">${fmtMonth(m)}</h3><button class="icon-btn" id="c-next">${ic('chevR')}</button></div><span class="muted num" style="font-size:13px">Due: ${money(monthTotal)}</span></div>
      <div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="cal-head">${d}</div>`).join('')}${cells}</div>
      <div class="row wrap faint" style="gap:14px;font-size:12px;margin-top:10px"><span><i class="cal-key" style="background:var(--brand)"></i>Due</span><span><i class="cal-key" style="background:var(--red)"></i>Past due date</span><span><i class="cal-key" style="background:var(--green)"></i>Paid</span></div></div>`;
    $('#c-prev', body).onclick = () => { S.billCalMonth = shiftMonth(m, -1); route(); };
    $('#c-next', body).onclick = () => { S.billCalMonth = shiftMonth(m, 1); route(); };
    $$('[data-day]', body).forEach(c => c.onclick = () => {
      const list = occ[c.dataset.day]; if (!list) return;
      modal({ title: fmtDate(c.dataset.day), foot: false, body: `<div class="list">${list.map(x => x.p ? `<div class="item">${catBadge('checkCircle', '#059669')}<div class="grow"><div class="title">${esc(x.p.bill_name)}</div><div class="meta">Paid from ${esc(x.p.account_name)}</div></div><div class="amt num">${money(x.p.amount)}</div></div>` : `<div class="item">${catBadge(x.b.icon || '🧾', x.b.color)}<div class="grow"><div class="title">${esc(x.b.name)}</div><div class="meta">${FREQ_LABEL[x.b.frequency]}${x.b.autopay ? ' · Auto-pay' : ''}</div></div><div class="amt num">${money(x.b.amount)}</div></div>`).join('')}</div>` });
    });
  } else if (tab === 'history') {
    const byMonth = {}; payments.forEach(p => (byMonth[p.date.slice(0, 7)] = byMonth[p.date.slice(0, 7)] || []).push(p));
    body.innerHTML = `<div class="card">${payments.length ? Object.entries(byMonth).map(([mm, ps]) => `<div class="group-title">${fmtMonth(mm)} <span class="faint num">· ${money(sum(ps))}</span></div><div class="list">${ps.map(p => `<div class="item">${catBadge(p.category_icon || 'receipt', p.category_color)}<div class="grow"><div class="title">${esc(p.bill_name)} ${p.note && p.note.startsWith('Auto-pay') ? '<span class="tag green">Auto</span>' : ''}</div><div class="meta">${fmtDate(p.date)} · ${esc(p.account_name)}${p.note ? ` · ${esc(p.note.split('·')[1] || '').trim()}` : ''}</div></div><div class="amt num">−${money(p.amount, { cur: p.account_currency })}</div></div>`).join('')}</div>`).join('') : emptyState('🧾', 'No bill payments recorded in the last 12 months.')}</div>`;
  }

  $('#add', el).onclick = () => billModal();
  $$('[data-addbill]', el).forEach(b => b.onclick = () => billModal());
  $$('[data-tab]', el).forEach(b => b.onclick = () => { S.billTab = b.dataset.tab; route(); });
  const find = id => rows.find(x => x.id === +id);
  $$('[data-edit]', el).forEach(b => b.onclick = () => billModal(find(b.dataset.edit)));
  $$('[data-pay]', el).forEach(b => b.onclick = () => payBillModal(find(b.dataset.pay)));
  $$('[data-skip]', el).forEach(b => b.onclick = () => skipBill(find(b.dataset.skip)));
  $$('[data-hist]', el).forEach(b => b.onclick = e => { e.preventDefault(); billHistoryModal(find(b.dataset.hist)); });
};
const FREQ_LABEL = { weekly: 'Weekly', biweekly: 'Every 2 weeks', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' };
const FREQ_PER_MONTH = { weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };
function nextDate(ds, freq) { // same rules as the server
  const d = new Date(ds + 'T00:00:00Z'); const day = d.getUTCDate();
  const addM = m => { d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); };
  if (freq === 'weekly') d.setUTCDate(d.getUTCDate() + 7); else if (freq === 'biweekly') d.setUTCDate(d.getUTCDate() + 14); else if (freq === 'quarterly') addM(3); else if (freq === 'yearly') addM(12); else addM(1);
  return d.toISOString().slice(0, 10);
}
function projectDates(bill, ym) { const out = []; let d = bill.next_due, guard = 0; while (d.slice(0, 7) <= ym && guard++ < 120) { if (d.slice(0, 7) === ym) out.push(d); d = nextDate(d, bill.frequency); } return out; }

function payBillModal(bill, after) {
  modal({ title: `Pay ${esc(bill.name)}`, submitLabel: 'Record payment',
    body: `<p class="muted" style="margin-top:0">Records the expense, clears this bill's reminders and moves the due date to <strong>${fmtDate(nextDate(bill.next_due, bill.frequency))}</strong>.</p>
      <div class="form-row"><div class="field"><label>Amount</label><input class="input num" type="number" step="0.01" name="amount" value="${bill.amount}"></div><div class="field"><label>Date paid</label><input class="input" type="date" name="date" value="${today()}"></div></div>
      <div class="field"><label>Paid from</label><select class="input" name="account_id">${accountOptions(bill.account_id || S.accounts[0]?.id)}</select></div>`,
    onSubmit: async d => { await api('POST', `/bills/${bill.id}/pay`, d); toast(`${bill.name} marked as paid`); refreshBadge(); after && after(); } });
}
const skipBill = guard(async bill => {
  if (!confirm(`Skip the ${fmtDate(bill.next_due)} payment of ${bill.name}? No transaction is recorded; the next due date becomes ${fmtDate(nextDate(bill.next_due, bill.frequency))}.`)) return;
  await api('POST', `/bills/${bill.id}/skip`); toast('Cycle skipped'); refreshBadge(); route();
});
const billHistoryModal = guard(async bill => {
  const rows = await api('GET', `/bills/${bill.id}/payments`);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  modal({ title: `${esc(bill.name)} · history`, foot: false,
    body: `<div class="row between" style="margin-bottom:8px"><span class="muted">${rows.length} payments</span><strong class="num">${money(total)}</strong></div>
      <div class="list">${rows.map(r => `<div class="item"><div class="grow"><div class="title">${fmtDate(r.date)}</div><div class="meta">${esc(r.account_name)} · ${esc(r.note || '')}</div></div><div class="amt num">${money(r.amount)}</div></div>`).join('') || emptyState('🕓', 'No payments recorded yet')}</div>` });
});
function billModal(b = null) {
  modal({
    title: b ? 'Edit bill' : 'New bill',
    body: `<div class="form-row"><div class="field"><label>Bill name</label><input class="input" name="name" value="${esc(b?.name || '')}" required placeholder="e.g. Rent, Electricity, Netflix"></div>
      <div class="field"><label>Payee (optional)</label><input class="input" name="payee" value="${esc(b?.payee || '')}" placeholder="e.g. SEC, STC, Landlord"></div></div>
      <div class="form-row"><div class="field"><label>Amount</label><input class="input num" type="number" step="0.01" name="amount" value="${esc(b?.amount || '')}" required></div>
      <div class="field"><label>Repeats</label><select class="input" name="frequency">${Object.entries(FREQ_LABEL).map(([k, l]) => opt(k, l, b?.frequency || 'monthly')).join('')}</select></div></div>
      <div class="form-row"><div class="field"><label>Next due date</label><input class="input" type="date" name="next_due" value="${esc(b?.next_due || today())}" required></div>
      <div class="field"><label>Category</label><select class="input" name="category_id">${categoryOptions('expense', b?.category_id)}</select></div></div>
      <div class="field"><label>Pay from account</label><select class="input" name="account_id">${accountOptions(b?.account_id, 'Choose when paying')}</select></div>
      <div class="notify-box">
        <div class="row" style="gap:8px;font-weight:600;margin-bottom:10px">${ic('bell')}Reminders</div>
        <div class="field" style="margin-bottom:10px"><label>Remind me</label><select class="input" name="remind_days">${[[0, 'On the due date only'], [1, '1 day before'], [2, '2 days before'], [3, '3 days before'], [5, '5 days before'], [7, '1 week before'], [14, '2 weeks before'], [30, '1 month before']].map(([v, l]) => opt(v, l, b?.remind_days ?? 3)).join('')}</select>
          <span class="faint" style="font-size:12px">You'll also get a reminder the day before, on the due date, and every 3 days while it's overdue.</span></div>
        <label class="switch-row"><input type="checkbox" name="autopay" ${b?.autopay ? 'checked' : ''}><span><strong>Auto-pay</strong><br><span class="faint" style="font-size:12px">Record the payment automatically on the due date (for direct debits and card subscriptions).</span></span></label>
      </div>
      <div class="field" style="margin-top:14px"><label>Notes</label><input class="input" name="notes" value="${esc(b?.notes || '')}" placeholder="Account number, reference, how to pay…"></div>
      ${b ? `<label class="row" style="gap:8px;font-size:14px"><input type="checkbox" name="active" ${b.active ? 'checked' : ''}> Active (untick to pause reminders)</label>` : ''}`,
    onSubmit: async d => { d.active = b ? !!d.active : true; d.autopay = !!d.autopay; await api(b ? 'PUT' : 'POST', b ? `/bills/${b.id}` : '/bills', d); toast('Bill saved'); refreshBadge(); },
    onDelete: b ? () => api('DELETE', `/bills/${b.id}`) : null
  });
}

// ================= notifications =================
const SEV = { danger: ['var(--red)', 'alertTri'], warning: ['var(--amber)', 'bellIcon'], success: ['var(--green)', 'checkCircle'], info: ['var(--blue)', 'bellIcon'] };
const TYPE_ICON = { bill_due: 'receipt', bill_overdue: 'alertTri', bill_autopaid: 'repeat', budget: 'target', low_balance: 'landmark', large_tx: 'trendingDown', goal: 'piggy', debt: 'users', system: 'bellIcon', zakat: 'moonIcon' };
const timeAgo = ts => { const s = (Date.now() - Date.parse(ts.replace(' ', 'T') + 'Z')) / 1000; if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`; if (s < 604800) return `${Math.floor(s / 86400)}d ago`; return new Date(ts.replace(' ', 'T') + 'Z').toLocaleDateString(); };

views.notifications = async el => {
  const f = S.notifFilter || 'all';
  const q = f === 'unread' ? '?unread=1' : f === 'bills' ? '?type=bill' : f === 'budgets' ? '?type=budget' : '';
  const [{ rows, unread }, bills] = await Promise.all([api('GET', '/notifications' + q), api('GET', '/bills')]);
  S.unread = unread; paintBadge();
  el.innerHTML = topbar('Notifications', unread ? `${unread} unread` : 'You\'re all caught up',
    `<div class="row wrap"><button class="btn" id="n-check" title="Check for reminders now">${ic('clock')}<span class="hide-sm">Check now</span></button><button class="btn" id="n-all">${ic('check')}<span class="hide-sm">Mark all read</span></button><button class="btn" id="n-clear">${ic('trash')}<span class="hide-sm">Clear read</span></button><a class="btn" href="#/settings" title="Notification settings">${ic('settings')}</a></div>`) + `
  <div class="tabs" style="margin-bottom:14px">${[['all', 'All'], ['unread', `Unread${unread ? ` (${unread})` : ''}`], ['bills', 'Bills'], ['budgets', 'Budgets']].map(([k, l]) => `<button data-f="${k}" class="${f === k ? 'on' : ''}">${l}</button>`).join('')}</div>
  <div class="card">${rows.length ? `<div class="list">${rows.map(n => {
    const bill = n.ref_type === 'bill' ? bills.find(b => b.id === n.ref_id) : null;
    const stillDue = bill && !n.read && bill.active;
    return `<div class="notif ${n.read ? '' : 'unread'}" data-n="${n.id}" style="--sev:${SEV[n.severity]?.[0] || 'var(--blue)'}">
      <div class="notif-ic">${svgIcon(TYPE_ICON[n.type] || SEV[n.severity]?.[1] || 'bellIcon', 19)}</div>
      <div class="grow"><div class="row between" style="align-items:flex-start"><div class="title">${esc(n.title)}</div><span class="faint" style="font-size:12px;white-space:nowrap">${timeAgo(n.created_at)}</span></div>
        <div class="meta" style="white-space:normal">${esc(n.body || '')}</div>
        <div class="row wrap" style="gap:6px;margin-top:8px">
          ${stillDue ? `<button class="btn sm primary" data-pay="${bill.id}">${ic('check')}Mark paid</button><button class="btn sm" data-skip="${bill.id}">Skip cycle</button>` : ''}
          ${n.link ? `<a class="btn sm" href="#/${esc(n.link)}" data-open="${n.id}">Open</a>` : ''}
          <button class="btn sm ghost" data-toggle="${n.id}" data-read="${n.read}">${n.read ? 'Mark unread' : 'Mark read'}</button>
          <button class="icon-btn" data-del="${n.id}" title="Delete">${ic('x')}</button>
        </div></div></div>`; }).join('')}</div>` : emptyState('🔕', f === 'all' ? 'No notifications yet. Bill reminders, budget alerts and more will show up here.' : 'Nothing here.')}</div>`;
  $$('[data-f]', el).forEach(b => b.onclick = () => { S.notifFilter = b.dataset.f; route(); });
  $('#n-all', el).onclick = guard(async () => { await api('POST', '/notifications/read-all'); route(); });
  $('#n-clear', el).onclick = guard(async () => { await api('DELETE', '/notifications'); toast('Read notifications cleared'); route(); });
  $('#n-check', el).onclick = guard(async () => { await api('POST', '/notifications/check'); await pollNotifications(); route(); });
  $$('[data-toggle]', el).forEach(b => b.onclick = guard(async () => { await api('POST', `/notifications/${b.dataset.toggle}/read`, { unread: b.dataset.read === '1' }); route(); }));
  $$('[data-del]', el).forEach(b => b.onclick = guard(async () => { await api('DELETE', `/notifications/${b.dataset.del}`); route(); }));
  $$('[data-open]', el).forEach(a => a.addEventListener('click', () => api('POST', `/notifications/${a.dataset.open}/read`).catch(() => {})));
  $$('[data-pay]', el).forEach(b => b.onclick = () => payBillModal(bills.find(x => x.id === +b.dataset.pay)));
  $$('[data-skip]', el).forEach(b => b.onclick = () => skipBill(bills.find(x => x.id === +b.dataset.skip)));
};

// badge + polling + OS notifications
const IS_ELECTRON = /Electron/i.test(navigator.userAgent);
function paintBadge() {
  $$('.notif-badge').forEach(b => { b.textContent = S.unread > 99 ? '99+' : S.unread; b.classList.toggle('hidden', !S.unread); });
  try { if (navigator.setAppBadge) S.unread ? navigator.setAppBadge(S.unread) : navigator.clearAppBadge(); } catch {}
}
async function pollNotifications() {
  if (!S.token) return;
  try {
    const { unread, latest } = await api('GET', '/notifications/summary');
    S.unread = unread; paintBadge();
    const key = 'md-last-notif-' + S.user.id; const seen = Number(localStorage.getItem(key));
    if (!localStorage.getItem(key)) { localStorage.setItem(key, latest); return; } // first run: don't replay history
    if (latest > seen) {
      localStorage.setItem(key, latest);
      const { rows } = await api('GET', `/notifications?after=${seen}&limit=5`);
      if (rows.length > 2) toast(`${rows.length} new reminders — tap the bell to see them`); else rows.forEach(n => toast(n.title));
      rows.reverse().forEach(n => {
        if (!IS_ELECTRON && S.notifDesktop !== false && 'Notification' in window && Notification.permission === 'granted') {
          navigator.serviceWorker?.getRegistration().then(reg => {
            const opts = { body: n.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: n.ref_key || 'md-' + n.id, data: { url: '/#/' + (n.link || 'notifications') } };
            if (reg) reg.showNotification(n.title, opts); else new Notification(n.title, opts);
          }).catch(() => {});
        }
      });
    }
  } catch {}
}
const refreshBadge = () => setTimeout(pollNotifications, 300);
setInterval(pollNotifications, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pollNotifications(); });

function urlB64ToUint8Array(b64) { const pad = '='.repeat((4 - b64.length % 4) % 4); const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map(c => c.charCodeAt(0))); }
async function enablePush(publicKey) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) throw new Error('This browser does not support push notifications');
  if (!window.isSecureContext) throw new Error('Phone push needs the app to be opened over https (host it online)');
  const perm = await Notification.requestPermission(); if (perm !== 'granted') throw new Error('Notification permission was not granted');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(publicKey) });
  await api('POST', '/push/subscribe', { subscription: sub.toJSON(), device: navigator.userAgent });
}

views.goals = async el => {
  await loadRefs();
  const rows = await api('GET', '/goals');
  const saved = rows.reduce((s, g) => s + g.saved, 0), target = rows.reduce((s, g) => s + g.target, 0);
  el.innerHTML = topbar('Savings Goals', rows.length ? `${money(saved)} saved of ${money(target)}` : 'Put money aside for what matters', `<button class="btn primary" id="add">${ic('plus')}New goal</button>`) +
    (rows.length ? `<div class="grid g-3">${rows.map(g => {
      const p = Math.round(g.saved / g.target * 100); const left = Math.max(0, g.target - g.saved);
      const days = g.deadline ? daysUntil(g.deadline) : null; const months = days !== null ? Math.max(1, Math.ceil(days / 30.4)) : null;
      return `<div class="card">
        <div class="row between"><div style="font-weight:600;font-size:16px">${esc(g.name)}</div><button class="icon-btn" data-edit="${g.id}">${ic('edit')}</button></div>
        <div class="row" style="gap:18px;margin:16px 0">
          <div style="width:84px;height:84px;border-radius:50%;background:conic-gradient(${g.color} ${Math.min(100, p) * 3.6}deg, var(--surface-2) 0);display:grid;place-items:center;flex:none"><div style="width:66px;height:66px;border-radius:50%;background:var(--surface);display:grid;place-items:center;font-weight:700">${p}%</div></div>
          <div><div class="num" style="font-size:20px;font-weight:700">${money(g.saved, { whole: true })}</div><div class="muted num" style="font-size:13px">of ${money(g.target, { whole: true })}</div>
          ${p >= 100 ? '<span class="tag green" style="margin-top:6px">Goal reached</span>' : g.deadline ? `<div class="faint" style="font-size:12.5px;margin-top:6px">${days < 0 ? 'Deadline passed' : `${money(left / months, { whole: true })}/month to hit ${fmtDate(g.deadline)}`}</div>` : ''}</div>
        </div>
        <div class="row" style="gap:8px"><button class="btn sm primary" data-add="${g.id}">+ Add money</button><button class="btn sm" data-wd="${g.id}">Withdraw</button></div>
      </div>`; }).join('')}</div>` : `<div class="card">${emptyState('🐖', 'Create goals like an emergency fund, a trip or a new car and track your progress.')}</div>`);
  $('#add', el).onclick = () => goalModal();
  $$('[data-edit]', el).forEach(b => b.onclick = () => goalModal(rows.find(g => g.id === +b.dataset.edit)));
  const contrib = (g, sign) => modal({ title: `${sign > 0 ? 'Add to' : 'Withdraw from'} ${esc(g.name)}`, submitLabel: sign > 0 ? 'Add money' : 'Withdraw',
    body: `<div class="field"><label>Amount</label><input class="input num" type="number" step="0.01" min="0.01" name="amount" required></div>
      ${sign > 0 ? `<div class="field"><label>Take from account (optional)</label><select class="input" name="account_id">${accountOptions('', 'Don’t record a transaction')}</select><span class="faint" style="font-size:12px">If chosen, an expense is recorded so your account balance stays accurate.</span></div>` : ''}`,
    onSubmit: async d => { d.amount = sign * Number(d.amount); await api('POST', `/goals/${g.id}/contribute`, d); toast('Goal updated'); } });
  $$('[data-add]', el).forEach(b => b.onclick = () => contrib(rows.find(g => g.id === +b.dataset.add), 1));
  $$('[data-wd]', el).forEach(b => b.onclick = () => contrib(rows.find(g => g.id === +b.dataset.wd), -1));
};
function goalModal(g = null) {
  modal({
    title: g ? 'Edit goal' : 'New savings goal',
    body: `<div class="field"><label>Goal name</label><input class="input" name="name" value="${esc(g?.name || '')}" required placeholder="e.g. Emergency fund"></div>
      <div class="form-row"><div class="field"><label>Target amount</label><input class="input num" type="number" step="0.01" name="target" value="${esc(g?.target || '')}" required></div>
      <div class="field"><label>Already saved</label><input class="input num" type="number" step="0.01" name="saved" value="${esc(g?.saved ?? 0)}"></div></div>
      <div class="form-row"><div class="field"><label>Target date</label><input class="input" type="date" name="deadline" value="${esc(g?.deadline || '')}"></div>
      <div class="field"><label>Colour</label><input class="input" type="color" name="color" value="${esc(g?.color || '#7c3aed')}" style="padding:4px"></div></div>`,
    onSubmit: async d => { await api(g ? 'PUT' : 'POST', g ? `/goals/${g.id}` : '/goals', d); toast('Goal saved'); },
    onDelete: g ? () => api('DELETE', `/goals/${g.id}`) : null
  });
}

views.debts = async el => {
  await loadRefs();
  const rows = await api('GET', '/debts');
  const owe = rows.filter(d => d.direction === 'owe'), owed = rows.filter(d => d.direction === 'owed');
  const rem = d => Math.max(0, d.principal - d.paid);
  const section = (title, list, color) => `<div class="card"><div class="card-head"><h3>${title}</h3><span class="num" style="font-weight:600;color:${color}">${money(list.reduce((s, d) => s + rem(d), 0))}</span></div>
    ${list.length ? list.map(d => { const p = Math.round(d.paid / d.principal * 100); return `<div style="padding:12px 0;border-bottom:1px solid var(--border)">
      <div class="row between"><div><div style="font-weight:600">${esc(d.name)}</div><div class="muted" style="font-size:12.5px">${d.interest_rate ? `${d.interest_rate}% interest · ` : ''}${d.due_date ? `due ${fmtDate(d.due_date)}` : 'no due date'}${d.note ? ` · ${esc(d.note)}` : ''}</div></div>
      <div class="row" style="gap:4px">${rem(d) > 0 ? `<button class="btn sm" data-pay="${d.id}">${d.direction === 'owe' ? 'Pay' : 'Receive'}</button>` : '<span class="tag green">Settled</span>'}<button class="icon-btn" data-edit="${d.id}">${ic('edit')}</button></div></div>
      <div style="margin-top:10px">${progressBar(p, color)}</div><div class="row between faint num" style="font-size:12.5px;margin-top:4px"><span>${money(d.paid, { whole: true })} paid</span><span>${money(rem(d), { whole: true })} left of ${money(d.principal, { whole: true })}</span></div></div>`; }).join('') : emptyState(title.includes('owe') ? '🙌' : '🤝', 'Nothing here')}</div>`;
  el.innerHTML = topbar('Debts & Loans', 'What you owe and what others owe you', `<button class="btn primary" id="add">${ic('plus')}Add</button>`) +
    `<div class="grid g-2">${section('I owe', owe, 'var(--red)')}${section('Owed to me', owed, 'var(--green)')}</div>`;
  $('#add', el).onclick = () => debtModal();
  $$('[data-edit]', el).forEach(b => b.onclick = () => debtModal(rows.find(d => d.id === +b.dataset.edit)));
  $$('[data-pay]', el).forEach(b => b.onclick = () => {
    const d = rows.find(x => x.id === +b.dataset.pay);
    modal({ title: `${d.direction === 'owe' ? 'Repay' : 'Receive from'} ${esc(d.name)}`, submitLabel: 'Record',
      body: `<div class="field"><label>Amount (remaining ${money(rem(d))})</label><input class="input num" type="number" step="0.01" min="0.01" name="amount" value="${rem(d)}" required></div>
        <div class="field"><label>${d.direction === 'owe' ? 'Paid from' : 'Received into'} (optional)</label><select class="input" name="account_id">${accountOptions('', 'Don’t record a transaction')}</select></div>`,
      onSubmit: async x => { await api('POST', `/debts/${d.id}/payment`, x); toast('Payment recorded'); } });
  });
};
function debtModal(d = null) {
  modal({
    title: d ? 'Edit debt / loan' : 'New debt or loan',
    body: `<div class="seg" style="margin-bottom:16px" id="dir">${[['owe', 'I owe'], ['owed', 'Owed to me']].map(([k, l]) => `<button type="button" data-d="${k}" class="${(d?.direction || 'owe') === k ? 'on' : ''}">${l}</button>`).join('')}</div><input type="hidden" name="direction" value="${d?.direction || 'owe'}">
      <div class="field"><label>Name</label><input class="input" name="name" value="${esc(d?.name || '')}" required placeholder="e.g. Car loan, Loan to Ahmed"></div>
      <div class="form-row"><div class="field"><label>Total amount</label><input class="input num" type="number" step="0.01" name="principal" value="${esc(d?.principal || '')}" required></div>
      <div class="field"><label>Already paid</label><input class="input num" type="number" step="0.01" name="paid" value="${esc(d?.paid ?? 0)}"></div></div>
      <div class="form-row"><div class="field"><label>Interest rate % (optional)</label><input class="input num" type="number" step="0.01" name="interest_rate" value="${esc(d?.interest_rate || '')}"></div>
      <div class="field"><label>Due date</label><input class="input" type="date" name="due_date" value="${esc(d?.due_date || '')}"></div></div>
      <div class="form-row"><div class="field"><label>Minimum monthly payment</label><input class="input num" type="number" step="0.01" name="min_payment" value="${esc(d?.min_payment ?? '')}" placeholder="Optional – used by the payoff planner"></div>
      <div class="field"><label>Note</label><input class="input" name="note" value="${esc(d?.note || '')}"></div></div>`,
    onOpen: f => $$('#dir button', f).forEach(b => b.onclick = () => { $$('#dir button', f).forEach(x => x.classList.toggle('on', x === b)); $('[name=direction]', f).value = b.dataset.d; }),
    onSubmit: async x => { await api(d ? 'PUT' : 'POST', d ? `/debts/${d.id}` : '/debts', x); toast('Saved'); },
    onDelete: d ? () => api('DELETE', `/debts/${d.id}`) : null
  });
}

views.reports = async el => {
  const r0 = S.reportRange || { from: shiftMonth(thisMonth(), -11) + '-01', to: today() };
  const r = await api('GET', `/reports?from=${r0.from}&to=${r0.to}`);
  const catTable = (rows, total, kind) => rows.length ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>Category</th><th class="r">Count</th><th class="r">Total</th><th class="r">Share</th></tr></thead><tbody>${rows.map(c => `<tr><td><span class="row" style="gap:8px">${catIcon(c.icon, 15)} ${txLink(esc(c.name), { from: r.from, to: r.to, type: kind, category_id: c.id ?? 'none' })}</span></td><td class="r num">${c.count}</td><td class="r num">${money(c.total)}</td><td class="r num">${Math.round(c.total / (total || 1) * 100)}%</td></tr>`).join('')}</tbody></table></div>` : emptyState('📊', 'No data in this period');
  el.innerHTML = topbar('Reports', `${fmtDate(r.from)} – ${fmtDate(r.to)}`,
    `<div class="row wrap"><input class="input" type="date" id="r-from" value="${r.from}" style="width:auto"><input class="input" type="date" id="r-to" value="${r.to}" style="width:auto"><button class="btn" id="r-csv">${ic('download')}<span class="hide-sm">CSV</span></button></div>`) + `
  <div class="grid g-4">
    <div class="card stat"><div class="label">Total income</div><div class="value num pos">${money(r.totals.income)}</div></div>
    <div class="card stat"><div class="label">Total expenses</div><div class="value num neg">${money(r.totals.expense)}</div></div>
    <div class="card stat"><div class="label">Net savings</div><div class="value num">${money(r.totals.net)}</div><div class="hint">${r.totals.income ? Math.round(r.totals.net / r.totals.income * 100) : 0}% of income</div></div>
    <div class="card stat"><div class="label">Avg. monthly spend</div><div class="value num">${money(r.totals.avgMonthlyExpense)}</div></div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Income vs expenses by month</h3></div><div class="chart-box"><canvas id="c-m"></canvas></div></div>
  <div class="grid g-2" style="margin-top:16px">
    <div class="card"><div class="card-head"><h3>Expenses by category</h3></div>${r.expenseByCategory.length ? '<div class="chart-box sm" style="margin-bottom:12px"><canvas id="c-e"></canvas></div>' : ''}${catTable(r.expenseByCategory, r.totals.expense, 'expense')}</div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Income by category</h3></div>${catTable(r.incomeByCategory, r.totals.income, 'income')}</div>
      <div class="card"><div class="card-head"><h3>Top payees</h3></div>${r.topPayees.length ? `<div class="list">${r.topPayees.map((p, i) => `<div class="item"><span class="faint num" style="width:18px">${i + 1}</span><div class="grow"><div class="title">${txLink(esc(p.payee), { from: r.from, to: r.to, type: 'expense', search: p.payee })}</div><div class="meta">${p.count} transactions</div></div><div class="amt num">${money(p.total)}</div></div>`).join('')}</div>` : emptyState('🏪', 'No payees yet')}</div>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Monthly breakdown</h3></div><div class="table-wrap"><table class="tbl"><thead><tr><th>Month</th><th class="r">Income</th><th class="r">Expenses</th><th class="r">Net</th><th class="r">Savings rate</th></tr></thead><tbody>${r.monthly.slice().reverse().map(m => `<tr><td>${txLink(fmtMonth(m.month), monthBounds(m.month))}</td><td class="r num pos">${money(m.income)}</td><td class="r num neg">${money(m.expense)}</td><td class="r num">${money(m.net)}</td><td class="r num">${m.income ? Math.round(m.net / m.income * 100) : 0}%</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No data</td></tr>'}</tbody></table></div></div>`;
  cashflowChart($('#c-m', el), r.monthly, (i, ds) => openTx({ ...monthBounds(r.monthly[i].month), type: ds === 0 ? 'income' : 'expense' }));
  if (r.expenseByCategory.length) donutChart($('#c-e', el), r.expenseByCategory, i => openTx({ from: r.from, to: r.to, type: 'expense', category_id: r.expenseByCategory[i].id ?? 'none' }));
  const upd = () => { S.reportRange = { from: $('#r-from', el).value, to: $('#r-to', el).value }; route(); };
  $('#r-from', el).onchange = upd; $('#r-to', el).onchange = upd;
  $('#r-csv', el).onclick = () => {
    const lines = ['month,income,expense,net', ...r.monthly.map(m => [m.month, m.income, m.expense, m.net].join(',')), '', 'category,type,count,total', ...r.expenseByCategory.map(c => `"${c.name}",expense,${c.count},${c.total}`), ...r.incomeByCategory.map(c => `"${c.name}",income,${c.count},${c.total}`)];
    saveBlob(new Blob(['﻿' + lines.join('\n')], { type: 'text/csv' }), `moneydesk-report-${r.from}-to-${r.to}.csv`);
  };
};

views.settings = async el => {
  await loadRefs();
  el.innerHTML = topbar('Settings', 'Profile, categories and your data') + `
  <div class="grid g-2">
    <div class="stack">
      <form class="card" id="profile"><div class="card-head"><h3>Profile</h3></div>
        <div class="field"><label>Name</label><input class="input" name="name" value="${esc(S.user.name)}"></div>
        <div class="field"><label>Email</label><input class="input" value="${esc(S.user.email)}" disabled></div>
        <div class="field"><label>Main currency</label><select class="input" name="currency">${currencyOptions(S.user.currency)}</select><span class="faint" style="font-size:12px">Totals, budgets and reports are shown in this currency. Each account can still have its own currency — see Currency Converter for rates.</span></div>
        <button class="btn primary">Save profile</button></form>
      <form class="card" id="notif-settings"><div class="card-head"><h3>${ic('bell', 'ic-sm')} Notifications & reminders</h3><button type="button" class="btn sm" id="n-test">Send test</button></div><div id="ns-body" class="muted">Loading…</div></form>
      <form class="card" id="pw"><div class="card-head"><h3>Change password</h3></div>
        <div class="field"><label>Current password</label><input class="input" type="password" name="current_password" required autocomplete="current-password"></div>
        <div class="field"><label>New password</label><input class="input" type="password" name="new_password" required minlength="6" autocomplete="new-password"></div>
        <button class="btn">Update password</button></form>
      <div class="card"><div class="card-head"><h3>Your data</h3></div>
        <p class="muted" style="margin-top:0;font-size:14px">Back up everything to a file, restore from a backup, or move transactions in and out via CSV.</p>
        <div class="row wrap"><button class="btn" id="bk">${ic('download')}Backup (JSON)</button><label class="btn">${ic('upload')}Restore<input type="file" id="rs" accept=".json" hidden></label><button class="btn" id="csv-out">${ic('download')}Export CSV</button><button class="btn" id="csv-in">${ic('upload')}Import CSV</button></div>
        <div class="row wrap" style="margin-top:12px"><button class="btn sm" id="demo">Load sample data</button></div>
      </div>
      <div class="card danger-zone"><div class="card-head"><h3 class="row" style="gap:8px">${svgIcon('alertTri', 17)} Reset & clean up</h3></div>
        <div class="channel"><div class="grow"><strong>Remove sample data</strong><div class="faint" style="font-size:12px">Deletes only the demo accounts, transactions, bills, goals, debts and budgets. Your own entries stay.</div></div><button type="button" class="btn sm" id="rm-sample">Remove</button></div>
        <div class="channel"><div class="grow"><strong>Reset all data</strong><div class="faint" style="font-size:12px">Start fresh: deletes every account, transaction, budget, bill, goal, debt and plan setting. Your login stays.</div></div><button type="button" class="btn sm danger" id="reset-all">Reset</button></div>
        <div class="channel" style="border-bottom:none"><div class="grow"><strong>Delete my account</strong><div class="faint" style="font-size:12px">Permanently removes this profile and all its data${window.MD_OFFLINE ? ' from this device' : ''}.</div></div><button type="button" class="btn sm danger" id="del-acc">Delete</button></div>
        <div class="faint" style="font-size:12px;margin-top:8px">Tip: make a Backup first — you can restore it at any time.</div>
      </div>
    </div>
    <div class="card"><div class="card-head"><h3>Categories</h3><button class="btn sm primary" id="add-cat">${ic('plus')}Add</button></div>
      ${['expense', 'income'].map(k => `<div class="faint" style="font-size:12px;font-weight:600;letter-spacing:.05em;margin:10px 0 4px">${k.toUpperCase()}</div><div class="list">${S.categories.filter(c => c.kind === k).map(c => `<div class="item click" data-cat="${c.id}">${catBadge(c.icon, c.color)}<div class="grow title">${esc(c.name)}</div>${ic('edit', 'ic-sm faint')}</div>`).join('')}</div>`).join('')}
    </div>
  </div>
  <p class="faint" style="text-align:center;font-size:12.5px;margin-top:28px">MoneyDesk 360 · v1.0</p>`;
  $('#profile', el).onsubmit = guard(async e => { e.preventDefault(); const u = await api('PUT', '/me', Object.fromEntries(new FormData(e.target))); S.user = u; localStorage.setItem('md-user', JSON.stringify(u)); rememberProfile(S.token, u); S.fx = null; toast('Profile saved'); render(); });
  $('#pw', el).onsubmit = guard(async e => { e.preventDefault(); await api('PUT', '/me', Object.fromEntries(new FormData(e.target))); e.target.reset(); toast('Password changed'); });
  $('#bk', el).onclick = () => downloadFile('/backup', `moneydesk-backup-${today()}.json`);
  $('#rs', el).onchange = guard(async e => {
    const file = e.target.files[0]; if (!file) return;
    if (!confirm('Restoring replaces ALL your current data with the backup. Continue?')) return;
    await api('POST', '/restore', JSON.parse(await file.text())); toast('Backup restored'); route();
  });
  $('#csv-out', el).onclick = () => downloadFile('/export/transactions.csv', `moneydesk-transactions-${today()}.csv`);
  $('#csv-in', el).onclick = importModal;
  $('#demo', el).onclick = guard(async () => { if (confirm('Add sample accounts, transactions, budgets, bills, goals and debts?')) { await api('POST', '/demo'); toast('Sample data loaded'); location.hash = '#/dashboard'; } });
  $('#add-cat', el).onclick = () => categoryModal();
  $('#rm-sample', el).onclick = () => removeSampleData();
  $('#reset-all', el).onclick = () => modal({ title: 'Reset all data', submitLabel: 'Reset everything',
    body: `<p class="muted" style="margin-top:0">This permanently deletes all accounts, transactions, budgets, bills, goals, debts, notifications and plan settings, and restores the default categories. Your sign-in stays.</p><div class="field"><label>Type <strong>RESET</strong> to confirm</label><input class="input" name="confirm" autocomplete="off" required></div>`,
    onSubmit: async d => { if (d.confirm !== 'RESET') throw new Error('Type RESET in capital letters to confirm'); await api('POST', '/reset', { mode: 'all', confirm: 'RESET' }); toast('All data has been reset'); S.dashMonth = null; S.txFilter = null; location.hash = '#/dashboard'; } });
  $('#del-acc', el).onclick = () => modal({ title: 'Delete my account', submitLabel: 'Delete permanently',
    body: `<p class="muted" style="margin-top:0">This removes your profile <strong>${esc(S.user.email)}</strong> and all of its data. This cannot be undone.</p><div class="field"><label>Enter your password to confirm</label><input class="input" type="password" name="password" required autocomplete="current-password"></div>`,
    onSubmit: async d => { await api('DELETE', '/me', { password: d.password }); toast('Account deleted'); logout(); return true; } });
  renderNotifSettings(el);
  $$('[data-cat]', el).forEach(r => r.onclick = () => categoryModal(S.categories.find(c => c.id === +r.dataset.cat)));
};
async function renderNotifSettings(el) {
  const box = $('#ns-body', el); const form = $('#notif-settings', el);
  const { settings: st, push, email } = await api('GET', '/notification-settings');
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const tg = (k, label, hint = '') => `<label class="switch-row"><input type="checkbox" name="${k}" ${st[k] ? 'checked' : ''}><span>${label}${hint ? `<br><span class="faint" style="font-size:12px">${hint}</span>` : ''}</span></label>`;
  const numIn = (k, label, suffix = '') => `<div class="field" style="margin:0"><label>${label}</label><div class="row" style="gap:6px"><input class="input num" type="number" min="0" name="${k}" value="${st[k]}">${suffix ? `<span class="muted" style="font-size:13px">${suffix}</span>` : ''}</div></div>`;
  box.className = '';
  box.innerHTML = `
    <div class="ns-section">Bills & payments</div>
    ${tg('bills', 'Bill reminders', 'Before the due date, the day before and on the day')}
    ${tg('bill_overdue', 'Overdue alerts', 'Repeated every 3 days until paid or skipped')}
    ${tg('autopay_notify', 'Auto-pay confirmations')}
    <div class="form-row" style="margin-top:6px">
      <div class="field" style="margin:0"><label>Default reminder for new bills</label><select class="input" name="default_remind_days">${[0, 1, 2, 3, 5, 7, 14].map(v => opt(v, v ? `${v} day${v > 1 ? 's' : ''} before` : 'On due date', st.default_remind_days)).join('')}</select></div>
      <div class="field" style="margin:0"><label>Send reminders from</label><select class="input" name="reminder_hour">${Array.from({ length: 24 }, (_, h) => opt(h, h === 0 ? 'Any time (midnight)' : `${String(h).padStart(2, '0')}:00`, st.reminder_hour)).join('')}</select></div>
    </div>
    <div class="ns-section">Money alerts</div>
    ${tg('budgets', 'Budget alerts')}
    ${tg('low_balance', 'Low balance alerts', 'Bank, cash, savings and wallet accounts')}
    ${tg('large_tx', 'Large expense alerts')}
    <div class="form-row" style="margin-top:6px">${numIn('budget_warn_pct', 'Warn at budget used', '%')}${numIn('low_balance_amount', 'Low balance below', esc(S.user.currency))}</div>
    <div class="form-row" style="margin-top:10px">${numIn('large_tx_amount', 'Large expense from', esc(S.user.currency))}<div></div></div>
    ${tg('goals', 'Savings goal milestones & deadlines')}
    ${tg('debts', 'Debt & loan due dates')}
    <div class="ns-section">Where to notify me</div>
    <div class="channel"><div class="grow"><strong>In the app</strong><div class="faint" style="font-size:12px">Bell icon and notification centre. Always on.</div></div><span class="tag green">On</span></div>
    ${window.MD_OFFLINE ? `<div class="channel"><div class="grow"><strong>Phone notifications</strong><div class="faint" style="font-size:12px">${window.MD_NATIVE ? 'Reminders are scheduled on this phone and arrive even when the app is closed.' : 'Shown while the app is open.'}</div></div><input type="checkbox" name="channel_desktop" ${st.channel_desktop ? 'checked' : ''}></div><input type="hidden" name="x"><button class="btn primary" style="margin-top:14px">Save notification settings</button>` : `
    <div class="channel"><div class="grow"><strong>${IS_ELECTRON ? 'Desktop notifications' : 'Browser / desktop pop-ups'}</strong><div class="faint" style="font-size:12px">${IS_ELECTRON ? 'Windows/Mac notifications, even when the app is minimised to the tray.' : perm === 'granted' ? 'Allowed in this browser.' : perm === 'denied' ? 'Blocked — allow notifications for this site in your browser settings.' : 'Shown while MoneyDesk is open in a tab.'}</div></div>
      ${!IS_ELECTRON && perm === 'default' ? '<button type="button" class="btn sm" id="ask-perm">Allow</button>' : ''}<input type="checkbox" name="channel_desktop" ${st.channel_desktop ? 'checked' : ''}></div>
    <div class="channel"><div class="grow"><strong>Phone push notifications</strong><div class="faint" style="font-size:12px">${push.available ? `${push.devices} device${push.devices === 1 ? '' : 's'} registered. ${window.isSecureContext && location.hostname !== 'localhost' ? 'Works even when the app is closed.' : 'Open the app on your phone over https to register it.'}` : 'Not available on this server.'}</div></div>
      ${push.available && !IS_ELECTRON ? '<button type="button" class="btn sm" id="push-on">Enable on this device</button>' : ''}<input type="checkbox" name="channel_push" ${st.channel_push ? 'checked' : ''}></div>
    <div class="channel"><div class="grow"><strong>Email</strong><div class="faint" style="font-size:12px">${email.available ? `Sent to ${esc(email.address)}` : 'Needs SMTP settings on the server (see README).'}</div></div><input type="checkbox" name="channel_email" ${st.channel_email ? 'checked' : ''} ${email.available ? '' : 'disabled'}></div>
    <button class="btn primary" style="margin-top:14px">Save notification settings</button>`}`;
  form.onsubmit = guard(async e => {
    e.preventDefault();
    const fd = new FormData(form); const body = {};
    Object.keys(st).forEach(k => { body[k] = typeof st[k] === 'boolean' ? fd.has(k) : Number(fd.get(k) ?? st[k]); });
    await api('PUT', '/notification-settings', body); S.notifDesktop = body.channel_desktop; toast('Notification settings saved'); refreshBadge();
  });
  $('#n-test', el).onclick = guard(async () => {
    if (!IS_ELECTRON && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    await api('POST', '/notifications/test'); await pollNotifications();
  });
  const ask = $('#ask-perm', el); if (ask) ask.onclick = guard(async () => { await Notification.requestPermission(); renderNotifSettings(el); });
  const pushBtn = $('#push-on', el); if (pushBtn) pushBtn.onclick = guard(async () => { await enablePush(push.publicKey); toast('Push notifications enabled on this device'); renderNotifSettings(el); });
}

function categoryModal(c = null) {
  modal({
    title: c ? 'Edit category' : 'New category',
    body: `<div class="form-row"><div class="field"><label>Name</label><input class="input" name="name" value="${esc(c?.name || '')}" required></div>
      <div class="field"><label>Type</label><select class="input" name="kind">${opt('expense', 'Expense', c?.kind || 'expense')}${opt('income', 'Income', c?.kind)}</select></div></div>
      <div class="field"><label>Colour</label><input class="input" type="color" name="color" value="${esc(c?.color || '#64748b')}" style="padding:4px;max-width:120px"></div>
      <input type="hidden" name="icon" value="${esc(iconKey(c?.icon) || 'tagIcon')}">
      <div class="field"><label>Icon</label><div class="icon-picker">${PICKER_ICONS.map(k => `<button type="button" data-ico="${k}" class="${(iconKey(c?.icon) || 'tagIcon') === k ? 'on' : ''}" title="${k}">${svgIcon(k, 20)}</button>`).join('')}</div></div>`,
    onOpen: f => { const sync = () => f.style.setProperty('--pick', $('[name=color]', f).value); sync(); $('[name=color]', f).oninput = sync; $$('[data-ico]', f).forEach(b => b.onclick = () => { $$('[data-ico]', f).forEach(x => x.classList.toggle('on', x === b)); $('[name=icon]', f).value = b.dataset.ico; }); },
    onSubmit: async d => { await api(c ? 'PUT' : 'POST', c ? `/categories/${c.id}` : '/categories', d); toast('Category saved'); },
    onDelete: c ? () => api('DELETE', `/categories/${c.id}`) : null
  });
}

function importModal() {
  modal({
    title: 'Import transactions (CSV)', submitLabel: 'Import',
    body: `<p class="muted" style="margin-top:0;font-size:14px">Required columns: <b>date</b>, <b>amount</b>. Optional: type, account, to_account, category, payee, note, tags. Negative amounts are treated as expenses when no type is given. New accounts and categories are created automatically.</p>
      <div class="field"><label>CSV file</label><input class="input" type="file" name="file" accept=".csv,text/csv" required></div>
      <div class="field"><label>Default account (when the CSV has no account column)</label><select class="input" name="account_id">${accountOptions(S.accounts[0]?.id)}</select></div>
      <div id="imp-result"></div>`,
    onSubmit: async (d, form) => {
      const file = $('[name=file]', form).files[0]; if (!file) throw new Error('Choose a CSV file');
      const r = await api('POST', `/import/transactions?account_id=${d.account_id || ''}`, { csv: await file.text() });
      toast(`Imported ${r.imported} transactions`);
      if (r.skipped) { $('#imp-result', form).innerHTML = `<div class="tag amber" style="white-space:normal">${r.skipped} rows skipped: ${esc(r.errors.join('; '))}</div>`; return true; }
    }
  });
}

// ================= currency converter & exchange rates =================
async function updateRatesOnline() {
  let data;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD', { cache: 'no-store' });
    data = await res.json();
  } catch { throw new Error('Could not reach the exchange-rate service. Check your internet connection, or enter rates manually.'); }
  if (!data || data.result !== 'success' || !data.rates) throw new Error('The exchange-rate service did not return rates. Try again later.');
  const pick = {}; CURRENCIES.forEach(c => { if (data.rates[c]) pick[c] = data.rates[c]; });
  S.fx = { ...(await api('PUT', '/fx', { rates: pick, source: 'online' })), fetched: data.time_last_update_utc };
  return S.fx;
}
views.currency = async el => {
  S.fx = await api('GET', '/fx');
  const main = S.user.currency;
  const st = S.convState || (S.convState = { amount: 1000, from: main === 'SAR' ? 'SAR' : main, to: main === 'PHP' ? 'SAR' : 'PHP' });
  const updated = S.fx.updated_at ? new Date(S.fx.updated_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : null;
  el.innerHTML = topbar('Currency Converter', `Main currency: ${curLabel(main)}`,
    `<div class="row wrap"><button class="btn primary" id="fx-online">${svgIcon('globe', 17)}Update rates online</button></div>`) + `
  <div class="grid g-main">
    <div class="stack">
      <div class="card">
        <div class="card-head"><h3>Convert</h3></div>
        <div class="conv">
          <div class="field"><label>Amount</label><input class="input num" id="c-amt" type="number" step="any" min="0" inputmode="decimal" value="${esc(st.amount)}" style="font-size:22px;font-weight:700"></div>
          <div class="conv-row">
            <div class="field" style="flex:1"><label>From</label><select class="input" id="c-from">${currencyOptions(st.from)}</select></div>
            <button class="icon-btn conv-swap" id="c-swap" title="Swap currencies">${svgIcon('transfer', 20)}</button>
            <div class="field" style="flex:1"><label>To</label><select class="input" id="c-to">${currencyOptions(st.to)}</select></div>
          </div>
          <div class="conv-result" id="c-res"></div>
          <div class="row wrap" id="c-quick" style="gap:6px;margin-top:12px">${['SAR', 'USD', 'PHP', 'AED', 'EUR'].map(c => `<button class="btn sm" data-qc="${c}">${c}</button>`).join('')}</div>
        </div>
      </div>
      <div class="card"><div class="card-head"><h3>Quick table</h3><span class="muted" style="font-size:13px" id="qt-title"></span></div><div class="table-wrap"><table class="tbl" id="qt"></table></div></div>
    </div>
    <div class="card" style="align-self:start">
      <div class="card-head"><h3>Exchange rates</h3><span class="tag ${S.fx.source === 'online' ? 'green' : ''}">${S.fx.source === 'online' ? 'Online' : S.fx.source === 'manual' ? 'Edited' : 'Default'}</span></div>
      <p class="muted" style="margin-top:0;font-size:13px">${updated ? `Last updated ${esc(updated)}.` : 'Using approximate built-in rates.'} Tap <strong>Update rates online</strong> when you have internet, or type your own rate (for example your bank's or remittance rate).</p>
      <div class="list rates">${CURRENCIES.filter(c => c !== main).map(c => `<div class="item" style="gap:10px"><div class="cur-badge">${c}</div><div class="grow"><div class="title" style="font-size:14px">${esc(CURRENCY_NAMES[c] || c)}</div><div class="meta">1 ${c} = <span class="num">${fxConvert(1, c, main).toFixed(4)}</span> ${main}</div></div>
        <input class="input num rate-in" data-rate="${c}" type="number" step="any" min="0" value="${+fxConvert(1, c, main).toPrecision(6)}" title="${main} per 1 ${c}" style="width:120px;min-height:36px;padding:6px 8px"></div>`).join('')}</div>
      <div class="row wrap" style="gap:8px;margin-top:12px"><button class="btn primary" id="fx-save">Save rates</button><button class="btn" id="fx-reset">Reset to defaults</button><button class="btn" id="fx-recalc" title="Re-value all past transactions at today's rates">Re-value history</button></div>
      <div class="field" style="margin-top:16px"><label>Dashboard second-currency card</label><select class="input" id="alt-cur-set"><option value="auto">Automatic</option>${CURRENCIES.filter(c => c !== main).map(c => `<option value="${c}">${c} · ${esc(CURRENCY_NAMES[c] || c)}</option>`).join('')}<option value="none">Don't show</option></select></div>
      <div class="faint" style="font-size:12px;margin-top:8px">New transactions use the rate of the day they are recorded. "Re-value history" converts all past transactions again with the current rates.</div>
    </div>
  </div>`;
  const draw = () => {
    st.amount = Number($('#c-amt', el).value) || 0; st.from = $('#c-from', el).value; st.to = $('#c-to', el).value;
    const out = fxConvert(st.amount, st.from, st.to), rate = fxConvert(1, st.from, st.to);
    $('#c-res', el).innerHTML = `<div class="muted num" style="font-size:15px">${money(st.amount, { cur: st.from })} =</div><div class="num" style="font-size:34px;font-weight:800;letter-spacing:-.02em">${money(out, { cur: st.to })}</div><div class="faint num" style="font-size:13px">1 ${st.from} = ${rate.toFixed(4)} ${st.to} · 1 ${st.to} = ${(1 / (rate || 1)).toFixed(4)} ${st.from}</div>`;
    $('#qt-title', el).textContent = `${st.from} → ${st.to}`;
    $('#qt', el).innerHTML = `<thead><tr><th>${st.from}</th><th class="r">${st.to}</th></tr></thead><tbody>${[1, 10, 50, 100, 500, 1000, 5000, 10000].map(v => `<tr><td class="num">${money(v, { cur: st.from, whole: true })}</td><td class="r num">${money(fxConvert(v, st.from, st.to), { cur: st.to })}</td></tr>`).join('')}</tbody>`;
  };
  ['#c-amt', '#c-from', '#c-to'].forEach(sel => $(sel, el).addEventListener('input', draw));
  const altSet = $('#alt-cur-set', el); if (altSet) { let v = null; try { v = localStorage.getItem('md-alt-cur-' + S.user.id); } catch {} altSet.value = v || 'auto'; if (altSet.selectedIndex < 0) altSet.value = 'auto';
    altSet.onchange = () => { try { altSet.value === 'auto' ? localStorage.removeItem('md-alt-cur-' + S.user.id) : localStorage.setItem('md-alt-cur-' + S.user.id, altSet.value); } catch {} toast(altSet.value === 'none' ? 'Second-currency card hidden' : 'Dashboard updated'); }; }
  $('#c-swap', el).onclick = () => { const a = $('#c-from', el).value; $('#c-from', el).value = $('#c-to', el).value; $('#c-to', el).value = a; draw(); };
  $$('[data-qc]', el).forEach(b => b.onclick = () => { $('#c-to', el).value = b.dataset.qc; draw(); });
  $('#fx-online', el).onclick = guard(async () => { const b = $('#fx-online', el); b.disabled = true; b.textContent = 'Updating…'; try { await updateRatesOnline(); toast('Exchange rates updated'); route(); } finally { b.disabled = false; } });
  $('#fx-save', el).onclick = guard(async () => {
    const mainPerUsd = S.fx.rates[main]; const rates = {};
    $$('[data-rate]', el).forEach(i => { const v = Number(i.value); if (v > 0) rates[i.dataset.rate] = mainPerUsd / v; });
    S.fx = await api('PUT', '/fx', { rates, source: 'manual' }); toast('Rates saved'); route();
  });
  $('#fx-reset', el).onclick = guard(async () => { if (!confirm('Go back to the built-in approximate rates?')) return; S.fx = await api('DELETE', '/fx'); toast('Rates reset'); route(); });
  $('#fx-recalc', el).onclick = guard(async () => { if (!confirm(`Convert all past transactions into ${main} again using the current rates? Totals and reports will change to match today's rates.`)) return; await api('POST', '/fx/recalc'); toast('History re-valued'); });
  draw();
};

// ================= Advanced & Master Financial Plan =================
const NEED_NAMES = ['groceries', 'rent & housing', 'utilities', 'transport & fuel', 'health', 'education', 'insurance', 'phone & internet', 'fees & charges', 'family support', 'charity'];
const fv = (pv, pmt, rate, months) => { const r = rate / 1200; if (!r) return pv + pmt * months; const g = Math.pow(1 + r, months); return pv * g + pmt * (g - 1) / r; };
const pmtFor = (target, pv, rate, months) => { if (months <= 0) return Infinity; const r = rate / 1200; if (!r) return Math.max(0, (target - pv) / months); const g = Math.pow(1 + r, months); return Math.max(0, (target - pv * g) * r / (g - 1)); };
const realRate = (nominal, infl) => ((1 + nominal / 100) / (1 + infl / 100) - 1) * 100;
const numOr = (v, d) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? d : Number(v));
const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
const yrs = m => { if (!isFinite(m)) return 'never'; const y = Math.floor(m / 12), mo = Math.round(m % 12); return `${y ? `${y}y ` : ''}${mo}m`.trim(); };
const addMonthsLabel = m => { if (!isFinite(m)) return '—'; const d = new Date(); d.setMonth(d.getMonth() + Math.round(m)); return d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); };

function bucketOf(c, p) { return p.category_map[c.id] || (NEED_NAMES.includes(c.name.toLowerCase()) ? 'needs' : 'wants'); }

function simulateDebts(debts, extra, strategy) {
  const ds = debts.map(d => ({ ...d })); const totalMin = ds.reduce((s, d) => s + d.min, 0);
  let month = 0, interest = 0; const series = [ds.reduce((s, d) => s + d.balance, 0)]; const order = [];
  while (ds.some(d => d.balance > 0.01) && month < 600) {
    month++;
    ds.forEach(d => { if (d.balance > 0.01) { const i = d.balance * d.rate / 1200; d.balance += i; interest += i; } });
    let budget = strategy === 'minimum' ? 0 : totalMin + extra;
    ds.forEach(d => { if (d.balance > 0.01) { const p = Math.min(d.min, d.balance); d.balance -= p; budget -= p; } });
    if (strategy !== 'minimum') {
      const active = ds.filter(d => d.balance > 0.01).sort(strategy === 'snowball' ? (a, b) => a.balance - b.balance : (a, b) => b.rate - a.rate || a.balance - b.balance);
      for (const d of active) { if (budget <= 0) break; const p = Math.min(budget, d.balance); d.balance -= p; budget -= p; }
    }
    ds.forEach(d => { if (d.balance <= 0.01 && !d.done) { d.done = month; order.push({ name: d.name, month }); } });
    series.push(Math.max(0, ds.reduce((s, d) => s + Math.max(0, d.balance), 0)));
  }
  const never = ds.some(d => d.balance > 0.01);
  return { months: never ? Infinity : month, interest, series, order, never };
}

function planModel(d, p) {
  const cur = S.user.currency;
  const income = numOr(p.income_override, d.avgIncome), expense = numOr(p.expense_override, d.avgExpense);
  const surplus = income - expense;
  const acc = d.accounts;
  const liquid = acc.filter(a => ['bank', 'cash', 'wallet', 'savings', 'other'].includes(a.type) && (a.balance_main ?? a.balance) > 0).reduce((s, a) => s + (a.balance_main ?? a.balance), 0);
  const investAcc = acc.filter(a => a.type === 'investment').reduce((s, a) => s + (a.balance_main ?? a.balance), 0);
  const invest = numOr(p.current_investments, investAcc);
  const cards = acc.filter(a => (a.balance_main ?? a.balance) < 0).map(a => ({ name: a.name, balance: -(a.balance_main ?? a.balance), rate: p.card_apr, min: Math.max(-(a.balance_main ?? a.balance) * p.card_min_pct / 100, Math.min(100, -(a.balance_main ?? a.balance))), card: true }));
  const loans = d.debts.filter(x => x.direction === 'owe' && x.principal > x.paid).map(x => { const bal = x.principal - x.paid; return { name: x.name, balance: bal, rate: x.interest_rate || 0, min: x.min_payment || Math.max(bal * 0.03, Math.min(100, bal)) }; });
  const debts = [...cards, ...loans];
  const debtTotal = debts.reduce((s, x) => s + x.balance, 0);
  const debtMin = debts.reduce((s, x) => s + x.min, 0);
  const highDebts = debts.filter(x => x.card || x.rate >= p.high_interest_rate);
  const highTotal = highDebts.reduce((s, x) => s + x.balance, 0);
  const receivable = d.debts.filter(x => x.direction === 'owed').reduce((s, x) => s + Math.max(0, x.principal - x.paid), 0);
  const netWorth = liquid + invest - debtTotal + receivable - acc.filter(a => (a.balance_main ?? a.balance) < 0 && a.type !== 'credit').reduce((s, a) => s - (a.balance_main ?? a.balance), 0) * 0;
  const efMonths = expense ? liquid / expense : 0;
  const efTarget = expense * p.emergency_months;
  const savingsRate = income ? surplus / income * 100 : 0;
  const dti = income ? debtMin / income * 100 : 0;
  // retirement / FI
  const retSpend = numOr(p.retirement_spending, expense);
  const fiNumber = p.withdrawal_rate ? retSpend * 12 / (p.withdrawal_rate / 100) : 0;
  const yearsToRet = Math.max(0, p.retirement_age - p.age);
  const rr = realRate(p.expected_return, p.inflation);
  const monthlyInvest = numOr(p.monthly_investing, Math.max(0, surplus * 0.5));
  const projected = fv(invest, monthlyInvest, rr, yearsToRet * 12);
  const requiredInvest = pmtFor(fiNumber, invest, rr, yearsToRet * 12);
  let monthsToFI = Infinity; { let v = invest; for (let mth = 0; mth <= 720; mth++) { if (v >= fiNumber && fiNumber > 0) { monthsToFI = mth; break; } v = v * (1 + rr / 1200) + monthlyInvest; } }
  // goals
  const goals = d.goals.map(g => { const left = Math.max(0, g.target - g.saved); const months = g.deadline ? Math.max(1, Math.round((new Date(g.deadline) - new Date()) / 2.63e9)) : 12; return { ...g, left, months, monthly: left / months, done: left <= 0 }; });
  const goalsMonthly = goals.reduce((s, g) => s + (g.done ? 0 : g.monthly), 0);
  // 50/30/20
  const cats = d.categories.filter(c => c.monthly > 0).map(c => ({ ...c, bucket: bucketOf(c, p) }));
  const needs = cats.filter(c => c.bucket === 'needs').reduce((s, c) => s + c.monthly, 0) + d.uncategorised;
  const wants = cats.filter(c => c.bucket === 'wants').reduce((s, c) => s + c.monthly, 0);
  const savingsCat = cats.filter(c => c.bucket === 'savings').reduce((s, c) => s + c.monthly, 0);
  const savingsActual = income - needs - wants;
  // health score (5 × 20)
  const lin = (v, lo, hi) => Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  const comps = [
    { key: 'Savings rate', score: Math.round(20 * lin(savingsRate, 0, 20)), value: `${Math.round(savingsRate)}%`, tip: savingsRate >= 20 ? 'Excellent — you save at least 20% of income.' : `Aim for 20%: save ${money(Math.max(0, income * 0.2 - surplus), { whole: true })} more per month.` },
    { key: 'Emergency fund', score: Math.round(20 * lin(efMonths, 0, p.emergency_months)), value: `${efMonths.toFixed(1)} months`, tip: efMonths >= p.emergency_months ? `Fully funded (${p.emergency_months} months of expenses).` : `Build to ${p.emergency_months} months: ${money(Math.max(0, efTarget - liquid), { whole: true })} to go.` },
    { key: 'Debt load', score: debtTotal ? Math.round(20 * (1 - lin(dti, 10, 45)) * (highTotal ? 0.75 : 1)) : 20, value: debtTotal ? `${Math.round(dti)}% of income` : 'Debt-free', tip: !debtTotal ? 'No debt — great position.' : highTotal ? `Clear ${money(highTotal, { whole: true })} of high-interest debt first.` : dti <= 20 ? 'Debt payments are manageable.' : 'Debt repayments take a large share of income.' },
    { key: 'Budget control', score: d.budgetsLastMonth.total ? Math.round(20 * d.budgetsLastMonth.within / d.budgetsLastMonth.total) : (surplus > 0 ? 10 : 0), value: d.budgetsLastMonth.total ? `${d.budgetsLastMonth.within}/${d.budgetsLastMonth.total} on budget` : 'No budgets', tip: d.budgetsLastMonth.total ? (d.budgetsLastMonth.within === d.budgetsLastMonth.total ? 'All budgets kept last month.' : 'Some budgets were exceeded last month.') : 'Set budgets for your main categories (use the Budget Planner tab).' },
    { key: 'Retirement readiness', score: Math.round(20 * lin(fiNumber ? projected / fiNumber : 0, 0, 1)), value: `${pct(projected, fiNumber)}% of target`, tip: projected >= fiNumber ? 'On track for financial independence by your retirement age.' : `Invest ${money(requiredInvest, { whole: true })}/month to reach your target by age ${p.retirement_age}.` }
  ];
  const score = comps.reduce((s, c) => s + c.score, 0);
  const grade = score >= 80 ? ['Excellent', 'var(--green)'] : score >= 60 ? ['Good', 'var(--brand)'] : score >= 40 ? ['Fair', 'var(--amber)'] : ['Needs attention', 'var(--red)'];

  // master roadmap
  const starter = Math.min(expense, efTarget);
  const otherDebt = debtTotal - highTotal;
  const ms = [
    { t: 'Know your numbers', d: 'Track income and spending and keep a monthly budget.', done: d.budgetsLastMonth.total > 0 && surplus >= 0, prog: d.budgetsLastMonth.total ? 100 : 50, act: surplus < 0 ? `You spend ${money(-surplus, { whole: true })} more than you earn — cut expenses first.` : 'Set budgets from the Budget Planner tab.' },
    { t: 'Starter emergency fund', d: '1 month of expenses in cash or savings.', done: liquid >= starter, prog: pct(Math.min(liquid, starter), starter), act: `Save ${money(Math.max(0, starter - liquid), { whole: true })} into a savings account.` },
    { t: 'Clear high-interest debt', d: `Credit cards and loans at ${p.high_interest_rate}%+ interest.`, done: highTotal <= 0, prog: highTotal ? 0 : 100, act: `Pay off ${money(highTotal, { whole: true })} using the ${p.debt_strategy} method (Debt Payoff tab).` },
    { t: 'Full emergency fund', d: `${p.emergency_months} months of expenses (${money(efTarget, { whole: true })}).`, done: liquid >= efTarget, prog: pct(Math.min(liquid, efTarget), efTarget), act: `Add ${money(Math.max(0, efTarget - liquid), { whole: true })} to reach ${p.emergency_months} months.` },
    { t: 'Invest for retirement', d: `Reach ${money(fiNumber, { whole: true })} by age ${p.retirement_age}.`, done: projected >= fiNumber && monthlyInvest > 0, prog: pct(Math.min(projected, fiNumber), fiNumber), act: `Invest ${money(requiredInvest, { whole: true })} every month (now ${money(monthlyInvest, { whole: true })}).` },
    { t: 'Fund your goals', d: `${goals.filter(g => !g.done).length} active savings goals.`, done: goals.every(g => g.done), prog: pct(goals.reduce((s, g) => s + Math.min(g.saved, g.target), 0), goals.reduce((s, g) => s + g.target, 0) || 1), act: `Put ${money(goalsMonthly, { whole: true })}/month towards goals.` },
    { t: 'Become debt-free', d: 'Pay off remaining loans and financing.', done: otherDebt <= 0 && highTotal <= 0, prog: debtTotal ? 0 : 100, act: `${money(debtTotal, { whole: true })} of debt remaining.` },
    { t: 'Financial independence', d: 'Investments cover your living costs for life.', done: invest >= fiNumber && fiNumber > 0, prog: pct(Math.min(invest, fiNumber), fiNumber), act: isFinite(monthsToFI) ? `At your current pace: ${yrs(monthsToFI)} (${addMonthsLabel(monthsToFI)}).` : 'Increase monthly investing to get on a path to independence.' }
  ];
  const currentIdx = ms.findIndex(x => !x.done);

  // monthly allocation waterfall
  let rem = Math.max(0, surplus); const alloc = [];
  const take = (label, want, color, note) => { const a = Math.min(rem, Math.max(0, want)); if (want > 0) alloc.push({ label, amount: a, want, color, note }); rem -= a; };
  take('Starter emergency fund', liquid < starter ? (starter - liquid) / 3 : 0, '#0d9488', 'Reach 1 month of expenses within ~3 months');
  take('High-interest debt (extra)', highTotal ? Math.min(highTotal, rem * 0.6) : 0, '#dc2626', 'On top of minimum payments');
  take('Full emergency fund', liquid < efTarget ? (efTarget - Math.max(liquid, starter)) / 12 : 0, '#14b8a6', `Reach ${p.emergency_months} months within ~12 months`);
  take('Savings goals', goalsMonthly, '#7c3aed', 'Keeps each goal on schedule');
  take('Retirement investing', Math.max(requiredInvest, income * 0.1), '#2563eb', `Needed to hit target by ${p.retirement_age}`);
  if (rem > 0) alloc.push({ label: 'Flexible / extra investing', amount: rem, want: rem, color: '#64748b', note: 'Extra debt payoff, investing or lifestyle' });
  const shortfall = alloc.reduce((s, a) => s + (a.want - a.amount), 0);

  return { cur, income, expense, surplus, liquid, invest, investAcc, debts, debtTotal, debtMin, highTotal, receivable, netWorth: liquid + invest + receivable - debtTotal, efMonths, efTarget, savingsRate, dti, retSpend, fiNumber, yearsToRet, rr, monthlyInvest, projected, requiredInvest, monthsToFI, goals, goalsMonthly, cats, needs, wants, savingsCat, savingsActual, comps, score, grade, ms, currentIdx, alloc, shortfall };
}

// ---- view ----
const PLAN_TABS = [['overview', 'Master Plan'], ['budget', 'Budget Planner'], ['debt', 'Debt Payoff'], ['retire', 'Retirement & FI'], ['forecast', 'Net Worth Forecast'], ['zakat', 'Zakat'], ['assumptions', 'Assumptions']];
let planSaveTimer;
function savePlan(patch) {
  Object.assign(S.plan.profile, patch);
  clearTimeout(planSaveTimer);
  planSaveTimer = setTimeout(() => api('PUT', '/plan/profile', S.plan.profile).catch(e => toast(e.message, true)), 500);
}
const pin = (k, label, opts = {}) => `<div class="field" style="margin-bottom:10px"><label>${label}</label><div class="row" style="gap:6px"><input class="input num" data-p="${k}" type="${opts.type || 'number'}" ${opts.step ? `step="${opts.step}"` : 'step="any"'} min="0" value="${esc(S.plan.profile[k])}" placeholder="${esc(opts.ph ?? '')}">${opts.suffix ? `<span class="muted" style="font-size:13px;white-space:nowrap">${opts.suffix}</span>` : ''}</div>${opts.hint ? `<span class="faint" style="font-size:12px">${opts.hint}</span>` : ''}</div>`;
function bindPlanInputs(root, rerender) {
  $$('[data-p]', root).forEach(i => i.addEventListener(i.type === 'checkbox' || i.tagName === 'SELECT' ? 'change' : 'input', () => {
    const v = i.type === 'checkbox' ? i.checked : i.type === 'number' ? (i.value === '' ? '' : Number(i.value)) : i.value;
    savePlan({ [i.dataset.p]: v }); rerender();
  }));
}
const kpi = (label, value, hint = '', cls = '') => `<div class="card stat"><div class="label">${label}</div><div class="value num ${cls}" style="font-size:21px">${value}</div>${hint ? `<div class="hint">${hint}</div>` : ''}</div>`;

views.plan = async el => {
  await loadRefs();
  S.plan = await api('GET', '/plan');
  const tab = S.planTab || 'overview';
  el.innerHTML = topbar('Financial Plan', 'Advanced & master plan built from your real numbers',
    `<a class="btn" href="#/plan-report">${ic('download')}<span class="hide-sm">Master Plan report</span></a>`) + `
    <div class="tabs" style="margin-bottom:16px">${PLAN_TABS.map(([k, l]) => `<button data-ptab="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div id="ptab"></div>
    <p class="faint" style="font-size:12px;margin-top:22px;text-align:center">Projections are estimates based on your averages and assumptions — not financial or religious advice. Review with a licensed adviser or scholar for major decisions.</p>`;
  $$('[data-ptab]', el).forEach(b => b.onclick = () => { S.planTab = b.dataset.ptab; route(); });
  PLAN_RENDER[tab]($('#ptab', el));
};

const PLAN_RENDER = {};
PLAN_RENDER.overview = root => {
  const m = planModel(S.plan.data, S.plan.profile);
  const d = S.plan.data;
  root.innerHTML = `
  <div class="grid g-main">
    <div class="card" style="display:flex;gap:22px;align-items:center;flex-wrap:wrap">
      <div class="gauge" style="--v:${m.score};--c:${m.grade[1]}"><div><div class="num" style="font-size:34px;font-weight:800">${m.score}</div><div class="faint" style="font-size:12px">of 100</div></div></div>
      <div style="flex:1;min-width:220px"><div class="muted" style="font-size:13px">Financial health score</div><div style="font-size:24px;font-weight:700;color:${m.grade[1]}">${m.grade[0]}</div>
        <div class="muted" style="font-size:13.5px;margin-top:4px">Based on ${d.monthsCounted} month${d.monthsCounted > 1 ? 's' : ''} of data (${d.months.map(shortMonth).join(', ')}).</div>
        <div style="margin-top:12px">${m.comps.map(c => `<div style="margin-bottom:9px"><div class="row between" style="font-size:13.5px"><span>${c.key} <span class="faint">· ${c.value}</span></span><span class="num muted">${c.score}/20</span></div>${progressBar(c.score * 5, c.score >= 15 ? 'var(--green)' : c.score >= 8 ? 'var(--amber)' : 'var(--red)')}<div class="faint" style="font-size:12px;margin-top:3px">${c.tip}</div></div>`).join('')}</div></div>
    </div>
    <div class="grid g-2" style="align-content:start">
      ${kpi('Avg. monthly income', money(m.income, { whole: true }), 'last 3 months', 'pos')}
      ${kpi('Avg. monthly spending', money(m.expense, { whole: true }), `${money(d.billsMonthly, { whole: true })} in fixed bills`, 'neg')}
      ${kpi('Monthly surplus', money(m.surplus, { whole: true }), `Savings rate ${Math.round(m.savingsRate)}%`, m.surplus < 0 ? 'neg' : '')}
      ${kpi('Net worth', money(m.netWorth, { whole: true }), `${money(m.debtTotal, { whole: true })} debt`)}
      ${kpi('Emergency fund', `${m.efMonths.toFixed(1)} mo`, `target ${S.plan.profile.emergency_months} months`)}
      ${kpi('Financial independence', isFinite(m.monthsToFI) ? yrs(m.monthsToFI) : '—', `FI number ${money(m.fiNumber, { whole: true })}`)}
    </div>
  </div>
  <div class="grid g-2" style="margin-top:16px">
    <div class="card"><div class="card-head"><h3>Your master roadmap</h3><span class="muted" style="font-size:13px">${m.ms.filter(x => x.done).length}/${m.ms.length} complete</span></div>
      <div class="roadmap">${m.ms.map((s, i) => `<div class="step ${s.done ? 'done' : i === m.currentIdx ? 'current' : ''}"><div class="step-dot">${s.done ? '✓' : i + 1}</div><div class="grow"><div class="row between"><strong>${s.t}</strong>${i === m.currentIdx ? '<span class="tag amber">Focus now</span>' : s.done ? '<span class="tag green">Done</span>' : ''}</div><div class="muted" style="font-size:13px">${s.d}</div>${!s.done ? `<div style="margin:7px 0 4px">${progressBar(s.prog)}</div><div style="font-size:13px">➜ ${s.act}</div>` : ''}</div></div>`).join('')}</div></div>
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Monthly allocation plan</h3><span class="num muted" style="font-size:13px">${money(Math.max(0, m.surplus), { whole: true })}/month</span></div>
        ${m.surplus <= 0 ? `<div class="banner danger">${ic('alert')}<div>You're spending more than you earn. Use the Budget Planner to free up money before allocating.</div></div>` : `
        <div class="stackbar">${m.alloc.filter(a => a.amount > 0).map(a => `<i style="flex:${a.amount};background:${a.color}" title="${esc(a.label)}"></i>`).join('')}</div>
        <div class="list" style="margin-top:10px">${m.alloc.map(a => `<div class="item"><i style="width:12px;height:12px;border-radius:4px;background:${a.color};flex:none"></i><div class="grow"><div class="title">${a.label}</div><div class="meta">${a.note}${a.amount < a.want - 1 ? ` · needs ${money(a.want, { whole: true })}` : ''}</div></div><div class="amt num">${money(a.amount, { whole: true })}</div></div>`).join('')}</div>
        ${m.shortfall > 1 ? `<div class="faint" style="font-size:12.5px;margin-top:8px">Shortfall of ${money(m.shortfall, { whole: true })}/month to fully fund every priority — later steps will catch up as earlier ones complete.</div>` : ''}`}
      </div>
      <div class="card"><div class="card-head"><h3>Goals feasibility</h3><a class="btn sm ghost" href="#/goals">Goals</a></div>
        ${m.goals.length ? m.goals.map(g => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--border);font-size:14px"><div><strong>${esc(g.name)}</strong><div class="faint" style="font-size:12px">${g.done ? 'Reached' : `${money(g.left, { whole: true })} left · ${g.months} months`}</div></div><div class="num" style="text-align:right">${g.done ? '' : `${money(g.monthly, { whole: true })}/mo`}</div></div>`).join('') + `<div class="row between" style="padding-top:10px;font-size:14px"><span class="muted">Total needed</span><strong class="num ${m.goalsMonthly > Math.max(0, m.surplus) ? 'neg' : 'pos'}">${money(m.goalsMonthly, { whole: true })}/mo</strong></div>` : emptyState('🐖', 'No goals yet', '<a class="btn sm" href="#/goals">Create a goal</a>')}
      </div>
    </div>
  </div>
  <div class="card" style="margin-top:16px"><div class="card-head"><h3>Net worth trend · last 12 months</h3></div><div class="chart-box sm"><canvas id="nw-hist"></canvas></div></div>`;
  const th = chartTheme();
  makeChart($('#nw-hist', root), { type: 'line', data: { labels: d.nwHistory.map(x => shortMonth(x.month)), datasets: [{ data: d.nwHistory.map(x => x.value), borderColor: th.brand, backgroundColor: th.brand + '22', fill: true, tension: .35, pointRadius: 2 }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => money(c.raw) } } }, scales: { x: { grid: { display: false } }, y: { ticks: { callback: moneyTick }, border: { display: false } } } } });
};

PLAN_RENDER.budget = root => {
  const p = S.plan.profile;
  root.innerHTML = `<div class="grid g-main"><div id="b-res" class="stack"></div>
    <div class="card" style="align-self:start"><div class="card-head"><h3>Your rule</h3></div>
      <div class="form-row">${pin('rule_needs', 'Needs', { suffix: '%' })}${pin('rule_wants', 'Wants', { suffix: '%' })}</div>
      ${pin('rule_savings', 'Savings & debt payoff', { suffix: '%' })}
      ${pin('income_override', 'Monthly income', { suffix: esc(S.user.currency), ph: String(S.plan.data.avgIncome), hint: 'Leave empty to use your 3-month average' })}
      <div class="row wrap" style="gap:6px">${[[50, 30, 20], [60, 20, 20], [70, 20, 10], [40, 30, 30]].map(r => `<button class="btn sm" data-rule="${r}">${r.join('/')}</button>`).join('')}</div>
    </div></div>`;
  const draw = () => {
    const m = planModel(S.plan.data, S.plan.profile);
    const tgt = { needs: m.income * p.rule_needs / 100, wants: m.income * p.rule_wants / 100, savings: m.income * p.rule_savings / 100 };
    const act = { needs: m.needs, wants: m.wants, savings: m.savingsActual };
    const sumRule = Number(p.rule_needs) + Number(p.rule_wants) + Number(p.rule_savings);
    const card = (k, label, color) => { const over = k === 'savings' ? act[k] < tgt[k] : act[k] > tgt[k]; return `<div class="card stat" style="border-top:4px solid ${color}"><div class="label">${label} · target ${p['rule_' + k]}%</div><div class="value num" style="font-size:21px">${money(act[k], { whole: true })}</div><div class="hint">${pct(act[k], m.income)}% of income · target ${money(tgt[k], { whole: true })}</div><div style="margin-top:8px">${progressBar(pct(act[k], tgt[k] || 1), over ? (k === 'savings' ? 'var(--amber)' : 'var(--red)') : color)}</div><div style="font-size:12.5px;margin-top:6px" class="${over ? 'neg' : 'pos'}">${k === 'savings' ? (over ? `${money(tgt[k] - act[k], { whole: true })} below target` : 'On target ✓') : over ? `${money(act[k] - tgt[k], { whole: true })} over target` : `${money(tgt[k] - act[k], { whole: true })} under target ✓`}</div></div>`; };
    const topWants = m.cats.filter(c => c.bucket === 'wants').slice(0, 3);
    $('#b-res', root).innerHTML = `${sumRule !== 100 ? `<div class="banner warn">${ic('alert')}<div>Your rule adds up to ${sumRule}% — it should total 100%.</div></div>` : ''}
      <div class="grid g-3">${card('needs', 'Needs', '#0d9488')}${card('wants', 'Wants', '#ea580c')}${card('savings', 'Savings', '#2563eb')}</div>
      ${act.wants > tgt.wants && topWants.length ? `<div class="card"><strong class="row" style="gap:6px">${svgIcon('lightbulb', 17)} Where to cut</strong><div class="muted" style="font-size:13.5px;margin-top:4px">Reducing ${topWants.map(c => `${esc(c.name)} (${money(c.monthly, { whole: true })})`).join(', ')} by ${pct(act.wants - tgt.wants, topWants.reduce((s, c) => s + c.monthly, 0))}% would bring wants back to target.</div></div>` : ''}
      <div class="card"><div class="card-head"><h3>Classify categories & set budgets</h3><button class="btn sm primary" id="auto-b">${ic('check')}Create suggested budgets</button></div>
        <div class="table-wrap"><table class="tbl"><thead><tr><th>Category</th><th>Bucket</th><th class="r">Avg / month</th><th class="r">Suggested budget</th></tr></thead><tbody>
        ${m.cats.map(c => { const bk = c.bucket; const scale = bk === 'savings' ? 1 : act[bk] > tgt[bk] ? tgt[bk] / act[bk] : 1; c.suggest = Math.ceil(c.monthly * scale / 10) * 10; return `<tr><td><span class="row" style="gap:8px">${catIcon(c.icon, 15)} ${esc(c.name)}</span></td><td><select class="input" data-cat="${c.id}" style="min-height:32px;padding:4px 8px;width:auto">${['needs', 'wants', 'savings'].map(b => `<option value="${b}" ${bk === b ? 'selected' : ''}>${b[0].toUpperCase() + b.slice(1)}</option>`).join('')}</select></td><td class="r num">${money(c.monthly, { whole: true })}</td><td class="r num ${c.suggest < c.monthly ? 'neg' : ''}">${money(c.suggest, { whole: true })}</td></tr>`; }).join('') || '<tr><td colspan="4" class="muted">No spending recorded yet.</td></tr>'}
        </tbody></table></div><div class="faint" style="font-size:12px;margin-top:8px">Suggested budgets scale each bucket down to its target when you're over. Creating them overwrites existing budgets for these categories.</div></div>`;
    $$('[data-cat]', root).forEach(s => s.onchange = () => { const map = { ...S.plan.profile.category_map, [s.dataset.cat]: s.value }; savePlan({ category_map: map }); draw(); });
    $('#auto-b', root).onclick = guard(async () => {
      const list = m.cats.filter(c => c.bucket !== 'savings' && c.suggest > 0);
      if (!list.length || !confirm(`Create ${list.length} monthly budgets from the suggestions?`)) return;
      for (const c of list) await api('POST', '/budgets', { category_id: c.id, amount: c.suggest });
      toast(`${list.length} budgets created`);
    });
  };
  bindPlanInputs(root, draw);
  $$('[data-rule]', root).forEach(b => b.onclick = () => { const [n, w, s] = b.dataset.rule.split(',').map(Number); savePlan({ rule_needs: n, rule_wants: w, rule_savings: s }); PLAN_RENDER.budget(root); });
  draw();
};

PLAN_RENDER.debt = root => {
  const p = S.plan.profile;
  root.innerHTML = `<div class="grid g-main"><div id="d-res" class="stack"></div>
    <div class="card" style="align-self:start"><div class="card-head"><h3>Payoff settings</h3></div>
      <div class="field"><label>Strategy</label><select class="input" data-p="debt_strategy">${opt('avalanche', 'Avalanche — highest interest first', p.debt_strategy)}${opt('snowball', 'Snowball — smallest balance first', p.debt_strategy)}</select></div>
      ${pin('extra_debt_payment', 'Extra payment per month', { suffix: esc(S.user.currency), hint: 'On top of all minimum payments' })}
      <div class="form-row">${pin('card_apr', 'Credit card APR', { suffix: '%' })}${pin('card_min_pct', 'Card minimum', { suffix: '% of bal.' })}</div>
      ${pin('high_interest_rate', 'High-interest threshold', { suffix: '% APR' })}
      <a class="btn sm" href="#/debts">Edit debts & minimum payments</a>
    </div></div>`;
  const draw = () => {
    const m = planModel(S.plan.data, S.plan.profile);
    const box = $('#d-res', root); destroyCharts();
    if (!m.debts.length) { box.innerHTML = `<div class="card">${emptyState('🎉', 'You have no debts to pay off. Add loans in Debts & Loans or credit card balances will appear here automatically.')}</div>`; return; }
    const extra = Number(p.extra_debt_payment) || 0;
    const av = simulateDebts(m.debts, extra, 'avalanche'), sb = simulateDebts(m.debts, extra, 'snowball'), mn = simulateDebts(m.debts, 0, 'minimum');
    const chosen = p.debt_strategy === 'snowball' ? sb : av; const other = p.debt_strategy === 'snowball' ? av : sb;
    box.innerHTML = `<div class="grid g-3">
        ${kpi('Total debt', money(m.debtTotal, { whole: true }), `${m.debts.length} debts · ${money(m.debtMin, { whole: true })}/mo minimums`, 'neg')}
        ${kpi('Debt-free in', yrs(chosen.months), addMonthsLabel(chosen.months))}
        ${kpi('Interest you\'ll pay', money(chosen.interest, { whole: true }), mn.never ? 'Minimum-only never pays off!' : `saves ${money(Math.max(0, mn.interest - chosen.interest), { whole: true })} vs minimums`, 'neg')}
      </div>
      <div class="card"><div class="card-head"><h3>Compare strategies</h3></div><div class="table-wrap"><table class="tbl"><thead><tr><th>Strategy</th><th class="r">Monthly</th><th class="r">Debt-free</th><th class="r">Total interest</th></tr></thead><tbody>
        ${[['Avalanche', av, m.debtMin + extra], ['Snowball', sb, m.debtMin + extra], ['Minimum payments only', mn, m.debtMin]].map(([n, r, mo]) => `<tr ${n.toLowerCase().startsWith(p.debt_strategy) ? 'style="font-weight:600"' : ''}><td>${n}${n.toLowerCase().startsWith(p.debt_strategy) ? ' ✓' : ''}</td><td class="r num">${money(mo, { whole: true })}</td><td class="r">${r.never ? '<span class="neg">Never</span>' : `${yrs(r.months)} · ${addMonthsLabel(r.months)}`}</td><td class="r num">${r.never ? '—' : money(r.interest, { whole: true })}</td></tr>`).join('')}
      </tbody></table></div>
      ${!other.never && Math.abs(other.interest - chosen.interest) > 1 ? `<div class="faint" style="font-size:12.5px;margin-top:8px">${p.debt_strategy === 'avalanche' ? 'Snowball' : 'Avalanche'} would ${other.interest > chosen.interest ? 'cost' : 'save'} ${money(Math.abs(other.interest - chosen.interest), { whole: true })} ${other.interest > chosen.interest ? 'more' : ''} in interest.</div>` : ''}</div>
      <div class="card"><div class="card-head"><h3>Balance over time</h3></div><div class="chart-box"><canvas id="d-chart"></canvas></div></div>
      <div class="card"><div class="card-head"><h3>Payoff order (${p.debt_strategy})</h3></div><div class="list">${chosen.order.map((o, i) => { const dd = m.debts.find(x => x.name === o.name); return `<div class="item"><div class="step-dot" style="width:28px;height:28px;font-size:13px">${i + 1}</div><div class="grow"><div class="title">${esc(o.name)}</div><div class="meta">${money(dd.balance, { whole: true })} · ${dd.rate}% APR · min ${money(dd.min, { whole: true })}/mo</div></div><div style="text-align:right"><div class="amt">${addMonthsLabel(o.month)}</div><div class="faint" style="font-size:12px">${yrs(o.month)}</div></div></div>`; }).join('')}</div></div>`;
    const th = chartTheme(); const len = Math.min(Math.max(av.series.length, sb.series.length, Math.min(mn.series.length, 361)), 361);
    const lab = Array.from({ length: len }, (_, i) => i % 12 === 0 ? `Y${i / 12}` : '');
    const pad = s => Array.from({ length: len }, (_, i) => s[i] ?? 0);
    makeChart($('#d-chart', root), { type: 'line', data: { labels: lab, datasets: [
      { label: 'Avalanche', data: pad(av.series), borderColor: th.brand, pointRadius: 0, tension: .2 },
      { label: 'Snowball', data: pad(sb.series), borderColor: '#7c3aed', pointRadius: 0, tension: .2, borderDash: [5, 4] },
      { label: 'Minimum only', data: pad(mn.series), borderColor: th.red, pointRadius: 0, tension: .2 }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { title: c => `Month ${c[0].dataIndex}`, label: c => `${c.dataset.label}: ${money(c.raw, { whole: true })}` } } }, scales: { x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 0 } }, y: { ticks: { callback: moneyTick }, border: { display: false } } } } });
  };
  bindPlanInputs(root, draw); draw();
};

PLAN_RENDER.retire = root => {
  const d = S.plan.data, m0 = planModel(d, S.plan.profile);
  root.innerHTML = `<div class="grid g-main"><div id="r-res" class="stack"></div>
    <div class="card" style="align-self:start"><div class="card-head"><h3>Your details</h3></div>
      <div class="form-row">${pin('age', 'Current age')}${pin('retirement_age', 'Retire at')}</div>
      ${pin('life_expectancy', 'Plan until age')}
      ${pin('current_investments', 'Current investments', { suffix: esc(S.user.currency), ph: String(m0.investAcc), hint: 'Empty = balance of your investment accounts' })}
      ${pin('monthly_investing', 'Monthly investing', { suffix: esc(S.user.currency), ph: String(Math.round(m0.monthlyInvest)), hint: 'Empty = half of your monthly surplus' })}
      ${pin('retirement_spending', 'Monthly spending in retirement', { suffix: esc(S.user.currency), ph: String(Math.round(m0.expense)), hint: "In today's money. Empty = your current spending" })}
      <div class="form-row">${pin('expected_return', 'Expected return', { suffix: '%/yr' })}${pin('inflation', 'Inflation', { suffix: '%/yr' })}</div>
      ${pin('withdrawal_rate', 'Safe withdrawal rate', { suffix: '%', hint: '4% is the classic "rule of 25"' })}
    </div></div>`;
  const draw = () => {
    const p = S.plan.profile; const m = planModel(d, p); destroyCharts();
    const ages = [], port = [], target = []; let v = m.invest; let depleted = null;
    for (let a = p.age; a <= Math.max(p.life_expectancy, p.retirement_age + 1); a++) {
      ages.push(a); port.push(Math.max(0, Math.round(v))); target.push(Math.round(m.fiNumber));
      for (let k = 0; k < 12; k++) v = v * (1 + m.rr / 1200) + (a < p.retirement_age ? m.monthlyInvest : -m.retSpend);
      if (v <= 0 && depleted === null && a >= p.retirement_age) depleted = a + 1;
    }
    const onTrack = m.projected >= m.fiNumber;
    $('#r-res', root).innerHTML = `<div class="grid g-3">
        ${kpi('Your FI number', money(m.fiNumber, { whole: true }), `${money(m.retSpend, { whole: true })}/mo ÷ ${p.withdrawal_rate}%`)}
        ${kpi(`Projected at ${p.retirement_age}`, money(m.projected, { whole: true }), `${pct(m.projected, m.fiNumber)}% of target · today's money`, onTrack ? 'pos' : 'neg')}
        ${kpi('Needed per month', money(m.requiredInvest, { whole: true }), `you invest ${money(m.monthlyInvest, { whole: true })}`, m.monthlyInvest >= m.requiredInvest ? 'pos' : '')}
      </div>
      <div class="banner ${onTrack ? 'ok' : 'warn'}">${ic(onTrack ? 'check' : 'alert')}<div>${onTrack ? `On track: you could reach financial independence in <strong>${yrs(m.monthsToFI)}</strong> (age ${p.age + Math.floor(m.monthsToFI / 12)}).` : `To retire at ${p.retirement_age}, invest <strong>${money(m.requiredInvest - m.monthlyInvest, { whole: true })} more per month</strong>${isFinite(m.monthsToFI) ? `, or keep your current pace and reach FI at age ${p.age + Math.floor(m.monthsToFI / 12)}` : ''}.`}${depleted ? ` At this level, savings would run out around age ${depleted}.` : ''}</div></div>
      <div class="card"><div class="card-head"><h3>Portfolio by age (today's money, real return ${m.rr.toFixed(1)}%)</h3></div><div class="chart-box"><canvas id="r-chart"></canvas></div></div>
      <div class="card"><div class="card-head"><h3>What-if: retire at a different age</h3></div><div class="table-wrap"><table class="tbl"><thead><tr><th>Retire at</th><th class="r">Projected</th><th class="r">Needed / month</th><th class="r">Status</th></tr></thead><tbody>
        ${[-5, 0, 5, 10].map(dlt => { const ra = p.retirement_age + dlt; if (ra <= p.age) return ''; const n = (ra - p.age) * 12; const pr = fv(m.invest, m.monthlyInvest, m.rr, n); const need = pmtFor(m.fiNumber, m.invest, m.rr, n); return `<tr ${dlt === 0 ? 'style="font-weight:600"' : ''}><td>${ra}</td><td class="r num">${money(pr, { whole: true })}</td><td class="r num">${money(need, { whole: true })}</td><td class="r">${pr >= m.fiNumber ? '<span class="tag green">On track</span>' : `<span class="tag amber">${pct(pr, m.fiNumber)}%</span>`}</td></tr>`; }).join('')}
      </tbody></table></div></div>`;
    const th = chartTheme();
    makeChart($('#r-chart', root), { type: 'line', data: { labels: ages, datasets: [
      { label: 'Projected portfolio', data: port, borderColor: th.brand, backgroundColor: th.brand + '22', fill: true, pointRadius: 0, tension: .25 },
      { label: 'FI target', data: target, borderColor: th.green, borderDash: [6, 5], pointRadius: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { title: c => `Age ${c[0].label}`, label: c => `${c.dataset.label}: ${money(c.raw, { whole: true })}` } } }, scales: { x: { grid: { display: false } }, y: { ticks: { callback: moneyTick }, border: { display: false } } } } });
  };
  bindPlanInputs(root, draw); draw();
};

PLAN_RENDER.forecast = root => {
  const d = S.plan.data;
  root.innerHTML = `<div class="grid g-main"><div id="f-res" class="stack"></div>
    <div class="card" style="align-self:start"><div class="card-head"><h3>Forecast settings</h3></div>
      ${pin('forecast_years', 'Years ahead', { step: 1 })}
      ${pin('expense_override', 'Monthly spending', { suffix: esc(S.user.currency), ph: String(d.avgExpense), hint: 'Empty = 3-month average' })}
      ${pin('income_override', 'Monthly income', { suffix: esc(S.user.currency), ph: String(d.avgIncome) })}
      <div class="form-row">${pin('expected_return', 'Investment return', { suffix: '%' })}${pin('savings_return', 'Cash/savings return', { suffix: '%' })}</div>
    </div></div>`;
  const draw = () => {
    const p = S.plan.profile; const m = planModel(d, p); destroyCharts();
    const years = Math.max(1, Math.min(40, Number(p.forecast_years) || 10));
    const run = (sMul, rAdd) => { let inv = m.invest, cash = m.liquid + m.receivable, debt = m.debtTotal; const out = [Math.round(inv + cash - debt)]; const save = m.surplus * sMul; const invPart = Math.min(Math.max(0, save), m.monthlyInvest);
      for (let y = 1; y <= years; y++) { for (let k = 0; k < 12; k++) { inv = inv * (1 + (p.expected_return + rAdd) / 1200) + invPart; const pay = Math.min(debt, m.debtMin); debt -= pay; cash = cash * (1 + p.savings_return / 1200) + (save - invPart) - 0; } out.push(Math.round(inv + cash - debt)); } return out; };
    const base = run(1, 0), low = run(0.8, -2), high = run(1.2, 2);
    const labels = Array.from({ length: years + 1 }, (_, i) => i === 0 ? 'Now' : String(new Date().getFullYear() + i));
    const mile = [1e5, 2.5e5, 5e5, 1e6, 2e6, 5e6].filter(x => x > base[0]).slice(0, 3).map(t => { const i = base.findIndex(v => v >= t); return { t, year: i > 0 ? labels[i] : null }; });
    $('#f-res', root).innerHTML = `<div class="grid g-3">
        ${kpi('Net worth today', money(base[0], { whole: true }))}
        ${kpi(`In ${years} years (base)`, money(base[years], { whole: true }), `range ${money(low[years], { whole: true })} – ${money(high[years], { whole: true })}`, 'pos')}
        ${kpi('Monthly savings', money(m.surplus, { whole: true }), `${money(Math.min(Math.max(0, m.surplus), m.monthlyInvest), { whole: true })} invested`)}
      </div>
      <div class="card"><div class="card-head"><h3>Net worth forecast</h3></div><div class="chart-box"><canvas id="f-chart"></canvas></div>
        <div class="faint" style="font-size:12px;margin-top:8px">Conservative: 20% less saved, returns −2%. Optimistic: 20% more saved, returns +2%. Debts are reduced by their minimum payments.</div></div>
      <div class="card"><div class="card-head"><h3>Milestones (base case)</h3></div>${mile.map(x => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--border)"><span>${money(x.t, { whole: true })}</span><strong>${x.year || `beyond ${labels[years]}`}</strong></div>`).join('') || '<div class="muted">You have passed every milestone in range 🎉</div>'}</div>`;
    const th = chartTheme();
    makeChart($('#f-chart', root), { type: 'line', data: { labels, datasets: [
      { label: 'Optimistic', data: high, borderColor: th.green, pointRadius: 0, tension: .3, borderDash: [4, 4] },
      { label: 'Base', data: base, borderColor: th.brand, backgroundColor: th.brand + '22', fill: true, pointRadius: 2, tension: .3 },
      { label: 'Conservative', data: low, borderColor: th.red, pointRadius: 0, tension: .3, borderDash: [4, 4] }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } }, tooltip: { callbacks: { label: c => `${c.dataset.label}: ${money(c.raw, { whole: true })}` } } }, scales: { x: { grid: { display: false } }, y: { ticks: { callback: moneyTick }, border: { display: false } } } } });
  };
  bindPlanInputs(root, draw); draw();
};

function zakatModel(d, p, m) {
  const cash = m.liquid, inv = m.invest, rec = p.include_receivables ? m.receivable : 0;
  const goldVal = (Number(p.gold_grams) || 0) * (Number(p.gold_price) || 0), silverVal = (Number(p.silver_grams) || 0) * (Number(p.silver_price) || 0);
  const card = p.deduct_card_debt ? d.accounts.filter(a => (a.balance_main ?? a.balance) < 0).reduce((s, a) => s - (a.balance_main ?? a.balance), 0) : 0;
  const assets = cash + inv + rec + goldVal + silverVal + (Number(p.zakat_other_assets) || 0);
  const liab = card + (Number(p.zakat_liabilities) || 0);
  const net = Math.max(0, assets - liab);
  const nisab = p.nisab_basis === 'silver' ? 595 * (Number(p.silver_price) || 0) : 85 * (Number(p.gold_price) || 0);
  const priceSet = p.nisab_basis === 'silver' ? !!Number(p.silver_price) : !!Number(p.gold_price);
  return { cash, inv, rec, goldVal, silverVal, card, assets, liab, net, nisab, priceSet, due: priceSet && net >= nisab ? net * 0.025 : 0 };
}
function nextZakat(start) { if (!start) return null; let d = start, g = 0; const t = today(); while (d < t && g++ < 200) d = new Date(Date.parse(d + 'T00:00:00Z') + 354 * 864e5).toISOString().slice(0, 10); return d; }

PLAN_RENDER.zakat = root => {
  const p = S.plan.profile, d = S.plan.data;
  root.innerHTML = `<div class="grid g-main"><div id="z-res" class="stack"></div>
    <div class="card" style="align-self:start"><div class="card-head"><h3>Zakat details</h3></div>
      <div class="field"><label>Nisab based on</label><select class="input" data-p="nisab_basis">${opt('gold', 'Gold — 85 g', p.nisab_basis)}${opt('silver', 'Silver — 595 g', p.nisab_basis)}</select></div>
      <div class="form-row">${pin('gold_price', 'Gold price (24k) per gram', { suffix: esc(S.user.currency), ph: 'today\'s price' })}${pin('silver_price', 'Silver price per gram', { suffix: esc(S.user.currency), ph: 'today\'s price' })}</div>
      <div class="form-row">${pin('gold_grams', 'Gold owned (24k equiv.)', { suffix: 'g' })}${pin('silver_grams', 'Silver owned', { suffix: 'g' })}</div>
      ${pin('zakat_other_assets', 'Other zakatable assets', { suffix: esc(S.user.currency), hint: 'Business stock, cash held elsewhere, etc.' })}
      ${pin('zakat_liabilities', 'Debts due now', { suffix: esc(S.user.currency), hint: 'Immediate liabilities to deduct' })}
      <label class="switch-row"><input type="checkbox" data-p="include_receivables" ${p.include_receivables ? 'checked' : ''}><span>Include money owed to me</span></label>
      <label class="switch-row"><input type="checkbox" data-p="deduct_card_debt" ${p.deduct_card_debt ? 'checked' : ''}><span>Deduct credit card balances</span></label>
      <div class="field" style="margin-top:8px"><label>Zakat year (hawl) date</label><input class="input" type="date" data-p="zakat_date" value="${esc(p.zakat_date)}"><span class="faint" style="font-size:12px">Repeats every lunar year (354 days).</span></div>
      <label class="switch-row"><input type="checkbox" data-p="zakat_reminder" ${p.zakat_reminder ? 'checked' : ''}><span>Remind me 7 days before and on the day</span></label>
    </div></div>`;
  const draw = () => {
    const m = planModel(d, S.plan.profile), z = zakatModel(d, S.plan.profile, m), nz = nextZakat(S.plan.profile.zakat_date);
    const row = (l, v, neg) => `<div class="row between" style="padding:8px 0;border-bottom:1px solid var(--border);font-size:14px"><span>${l}</span><span class="num ${neg ? 'neg' : ''}">${neg ? '−' : ''}${money(v)}</span></div>`;
    $('#z-res', root).innerHTML = `
      ${!z.priceSet ? `<div class="banner warn">${ic('alert')}<div>Enter today's <strong>${S.plan.profile.nisab_basis} price per gram</strong> to calculate the nisab and your Zakat.</div></div>` : ''}
      <div class="grid g-3">
        ${kpi('Zakatable wealth', money(z.net, { whole: true }), 'assets minus liabilities')}
        ${kpi('Nisab threshold', z.priceSet ? money(z.nisab, { whole: true }) : '—', S.plan.profile.nisab_basis === 'silver' ? '595 g of silver' : '85 g of gold')}
        ${kpi('Zakat due (2.5%)', money(z.due), z.priceSet ? (z.net >= z.nisab ? 'Above nisab' : 'Below nisab — no Zakat due') : 'set metal price', z.due ? 'pos' : '')}
      </div>
      <div class="card"><div class="card-head"><h3>Breakdown</h3>${nz ? `<span class="tag ${daysUntil(nz) <= 7 ? 'amber' : ''}">Next due ${fmtDate(nz)} · ${daysUntil(nz) === 0 ? 'today' : `in ${daysUntil(nz)} days`}</span>` : ''}</div>
        ${row('Cash, bank & savings accounts', z.cash)}${row('Investments', z.inv)}${S.plan.profile.include_receivables ? row('Money owed to me', z.rec) : ''}${row('Gold', z.goldVal)}${row('Silver', z.silverVal)}${row('Other assets', Number(S.plan.profile.zakat_other_assets) || 0)}
        ${z.card ? row('Credit card balances', z.card, true) : ''}${Number(S.plan.profile.zakat_liabilities) ? row('Debts due now', Number(S.plan.profile.zakat_liabilities), true) : ''}
        <div class="row between" style="padding:12px 0 0;font-weight:700"><span>Net zakatable wealth</span><span class="num">${money(z.net)}</span></div>
        ${z.due ? `<button class="btn primary" id="pay-z" style="margin-top:14px">${ic('check')}Record Zakat payment of ${money(z.due)}</button>` : ''}
      </div>
      <div class="faint" style="font-size:12px">Investments are counted at full value; some scholars count only the zakatable portion of shares. Long-term loans are not deducted here. Please confirm your calculation with a trusted scholar.</div>`;
    const btn = $('#pay-z', root); if (btn) btn.onclick = () => { const cat = S.categories.find(c => c.name === 'Charity'); txModal(null, { type: 'expense', amount: Math.round(z.due * 100) / 100, category_id: cat?.id, payee: 'Zakat' }); };
  };
  bindPlanInputs(root, draw); draw();
};

PLAN_RENDER.assumptions = root => {
  const d = S.plan.data;
  root.innerHTML = `<div class="grid g-2">
    <div class="card"><div class="card-head"><h3>Personal</h3></div><div class="form-row">${pin('age', 'Current age')}${pin('retirement_age', 'Retirement age')}</div>${pin('life_expectancy', 'Plan until age')}
      ${pin('emergency_months', 'Emergency fund target', { suffix: 'months' })}</div>
    <div class="card"><div class="card-head"><h3>Income & spending</h3></div>
      ${pin('income_override', 'Monthly income', { suffix: esc(S.user.currency), ph: String(d.avgIncome), hint: `3-month average: ${money(d.avgIncome)}` })}
      ${pin('expense_override', 'Monthly spending', { suffix: esc(S.user.currency), ph: String(d.avgExpense), hint: `3-month average: ${money(d.avgExpense)}` })}
      ${pin('monthly_investing', 'Monthly investing', { suffix: esc(S.user.currency), ph: 'half of surplus' })}</div>
    <div class="card"><div class="card-head"><h3>Market assumptions</h3></div><div class="form-row">${pin('expected_return', 'Investment return', { suffix: '%/yr' })}${pin('savings_return', 'Savings return', { suffix: '%/yr' })}</div>
      <div class="form-row">${pin('inflation', 'Inflation', { suffix: '%/yr' })}${pin('withdrawal_rate', 'Withdrawal rate', { suffix: '%' })}</div></div>
    <div class="card"><div class="card-head"><h3>Debt</h3></div><div class="form-row">${pin('card_apr', 'Credit card APR', { suffix: '%' })}${pin('card_min_pct', 'Card minimum payment', { suffix: '%' })}</div>${pin('high_interest_rate', 'High-interest threshold', { suffix: '%' })}</div>
  </div><div class="faint" style="font-size:12.5px;margin-top:12px">Changes save automatically and update every tab.</div>`;
  bindPlanInputs(root, () => {});
};

// ---- printable Master Plan report ----
async function shareReport(el) {
  const css = await (await fetch('css/app.css')).text();
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Master Financial Plan</title><style>${css}</style></head><body style="padding:16px">${$('.report', el).outerHTML}</body></html>`;
  saveBlob(new Blob([html], { type: 'text/html' }), `MoneyDesk Master Plan ${today()}.html`);
}
views['plan-report'] = async el => {
  await loadRefs();
  S.plan = await api('GET', '/plan');
  const d = S.plan.data, p = S.plan.profile, m = planModel(d, p);
  const av = m.debts.length ? simulateDebts(m.debts, Number(p.extra_debt_payment) || 0, p.debt_strategy) : null;
  const z = zakatModel(d, p, m);
  const row = (a, b) => `<tr><td>${a}</td><td class="r num">${b}</td></tr>`;
  el.innerHTML = `<div class="row between no-print" style="margin-bottom:16px"><a class="btn" href="#/plan">${ic('chevL')}Back to plan</a><button class="btn primary" id="rep-print">${ic('download')}${window.MD_NATIVE ? 'Share report' : 'Print / Save as PDF'}</button></div>
  <div class="report card">
    <div class="row between wrap" style="border-bottom:3px solid var(--brand);padding-bottom:14px;margin-bottom:18px"><div><div class="logo" style="padding:0"><img src="/icons/icon.svg" alt="">MoneyDesk 360</div><h1 style="font-size:26px;margin-top:10px">Master Financial Plan</h1><div class="muted">${esc(S.user.name)} · ${fmtDate(today())}</div></div>
      <div style="text-align:center"><div class="gauge sm" style="--v:${m.score};--c:${m.grade[1]}"><div class="num" style="font-size:24px;font-weight:800">${m.score}</div></div><div style="font-weight:700;color:${m.grade[1]};margin-top:4px">${m.grade[0]}</div></div></div>
    <h2>1. Where you stand</h2>
    <table class="tbl"><tbody>${row('Average monthly income', money(m.income))}${row('Average monthly spending', money(m.expense))}${row('Monthly surplus · savings rate', `${money(m.surplus)} · ${Math.round(m.savingsRate)}%`)}${row('Net worth', money(m.netWorth))}${row('Cash & savings · investments', `${money(m.liquid)} · ${money(m.invest)}`)}${row('Total debt · monthly minimums', `${money(m.debtTotal)} · ${money(m.debtMin)}`)}${row('Emergency fund', `${m.efMonths.toFixed(1)} months (target ${p.emergency_months})`)}</tbody></table>
    <h2>2. Health check</h2>
    <table class="tbl"><thead><tr><th>Area</th><th>Status</th><th class="r">Score</th></tr></thead><tbody>${m.comps.map(c => `<tr><td>${c.key}</td><td style="white-space:normal">${c.value} — ${c.tip}</td><td class="r num">${c.score}/20</td></tr>`).join('')}</tbody></table>
    <h2>3. Master roadmap</h2>
    <ol class="report-steps">${m.ms.map((s, i) => `<li class="${s.done ? 'done' : ''}"><strong>${s.t}</strong> ${s.done ? '— ✓ complete' : i === m.currentIdx ? '— <em>current focus</em>' : ''}<br><span class="muted">${s.done ? s.d : s.act}</span></li>`).join('')}</ol>
    <h2>4. Monthly action plan</h2>
    ${m.surplus > 0 ? `<table class="tbl"><thead><tr><th>Allocate</th><th>Purpose</th><th class="r">Amount</th></tr></thead><tbody>${m.alloc.map(a => `<tr><td>${a.label}</td><td style="white-space:normal">${a.note}</td><td class="r num">${money(a.amount)}</td></tr>`).join('')}</tbody></table>` : `<p class="neg">Spending exceeds income by ${money(-m.surplus)}. Priority: reduce spending (see budget plan).</p>`}
    <h2>5. Budget plan (${p.rule_needs}/${p.rule_wants}/${p.rule_savings})</h2>
    <table class="tbl"><thead><tr><th>Bucket</th><th class="r">Actual</th><th class="r">Target</th></tr></thead><tbody>${[['Needs', m.needs, p.rule_needs], ['Wants', m.wants, p.rule_wants], ['Savings', m.savingsActual, p.rule_savings]].map(([l, v, r]) => `<tr><td>${l}</td><td class="r num">${money(v)} (${pct(v, m.income)}%)</td><td class="r num">${money(m.income * r / 100)} (${r}%)</td></tr>`).join('')}</tbody></table>
    <h2>6. Debt payoff</h2>
    ${av ? `<p>Using the <strong>${p.debt_strategy}</strong> method with ${money(m.debtMin + (Number(p.extra_debt_payment) || 0))}/month you are debt-free in <strong>${yrs(av.months)}</strong> (${addMonthsLabel(av.months)}), paying about ${money(av.interest)} in interest.</p><table class="tbl"><thead><tr><th>Order</th><th class="r">Paid off</th></tr></thead><tbody>${av.order.map((o, i) => row(`${i + 1}. ${esc(o.name)}`, addMonthsLabel(o.month))).join('')}</tbody></table>` : '<p>No debts. ✓</p>'}
    <h2>7. Retirement & financial independence</h2>
    <p>FI number: <strong>${money(m.fiNumber)}</strong> (${money(m.retSpend)}/month at ${p.withdrawal_rate}%). Investing ${money(m.monthlyInvest)}/month at ${p.expected_return}% (${m.rr.toFixed(1)}% after inflation), your portfolio reaches about <strong>${money(m.projected)}</strong> by age ${p.retirement_age} — ${pct(m.projected, m.fiNumber)}% of target. ${m.projected >= m.fiNumber ? 'You are on track.' : `To close the gap, invest ${money(m.requiredInvest)}/month.`}</p>
    <h2>8. Savings goals</h2>
    ${m.goals.length ? `<table class="tbl"><thead><tr><th>Goal</th><th class="r">Remaining</th><th class="r">Per month</th></tr></thead><tbody>${m.goals.map(g => `<tr><td>${esc(g.name)}</td><td class="r num">${money(g.left)}</td><td class="r num">${g.done ? '✓' : money(g.monthly)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No goals set.</p>'}
    <h2>9. Zakat</h2>
    <p>${z.priceSet ? `Net zakatable wealth ${money(z.net)} vs nisab ${money(z.nisab)} → Zakat due <strong>${money(z.due)}</strong>${p.zakat_date ? `, next on ${fmtDate(nextZakat(p.zakat_date))}` : ''}.` : 'Enter the gold/silver price in the Zakat tab to calculate.'}</p>
    <h2>Assumptions</h2>
    <p class="muted" style="font-size:13px" data-last>Age ${p.age}, retirement ${p.retirement_age}, return ${p.expected_return}%, inflation ${p.inflation}%, savings return ${p.savings_return}%, card APR ${p.card_apr}%. Averages from ${d.months.map(fmtMonth).join(', ')}. This plan is an estimate for personal planning, not financial or religious advice.</p>
  </div>`;
  $('#rep-print', el).onclick = () => window.MD_NATIVE ? shareReport(el) : window.print();
};

// ================= downloads =================
function saveBlob(blob, name) { if (window.MD_SAVE_BLOB) { window.MD_SAVE_BLOB(blob, name).then(done => { if (!done) saveBlobWeb(blob, name); }).catch(e => toast(e.message, true)); return; } saveBlobWeb(blob, name); }
async function saveBlobWeb(blob, name) {
  // iPhone / iPad: open the Share sheet so the file can go to Files, iCloud Drive, Mail or WhatsApp
  if (IS_IOS && navigator.canShare) { try { const f = new File([blob], name, { type: blob.type || 'application/octet-stream' }); if (navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: name }); return; } } catch (e) { if (e && e.name === 'AbortError') return; } }
 const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
// ==VOICE-PARSE==
// Voice / typed sentence → transaction draft or question. Pure function (no DOM), English.
const VOICE_CUR = [
  [/\b(saudi\s+)?riyals?\b|\bsar\b|\bsr\b|﷼/, 'SAR'], [/\bpesos?\b|\bphp\b|₱|\bphilippine\b/, 'PHP'], [/\b(us\s+)?dollars?\b|\busd\b|\bbucks?\b|\$/, 'USD'],
  [/\bdirhams?\b|\baed\b/, 'AED'], [/\beuros?\b|\beur\b|€/, 'EUR'], [/\bpounds?\b|\bgbp\b|£/, 'GBP'], [/\brupees?\b|\binr\b|₹/, 'INR'],
  [/\bdinars?\b|\bkwd\b/, 'KWD'], [/\bqar\b|\bqatari\b/, 'QAR'], [/\byen\b|\bjpy\b/, 'JPY'], [/\byuan\b|\bcny\b|\brmb\b/, 'CNY']];
const VOICE_CAT_WORDS = [ // category name pattern → words people say
  [/grocer|supermarket|market/, 'grocery groceries supermarket market panda danube lulu othaim tamimi carrefour hyper bindawood nesto puregold sm savemore vegetables fruits'],
  [/dining|restaurant|food|eat/, 'restaurant lunch dinner breakfast coffee cafe food eat ate meal snack albaik al baik mcdonalds mcdonald kfc starbucks jollibee pizza burger shawarma barbeque bbq takeaway delivery hungerstation jahez talabat'],
  [/transport|fuel|car|travel/, 'fuel gas petrol diesel taxi uber careem bus metro train parking aldrees sasco toll car wash'],
  [/utilit|electric|bill/, 'electricity electric water sewage sec utility utilities meralco'],
  [/phone|internet|mobile|telecom/, 'phone internet wifi mobile stc mobily zain globe smart load prepaid data'],
  [/rent|housing|home/, 'rent housing landlord apartment flat house'],
  [/health|medical|pharm/, 'doctor pharmacy medicine hospital clinic dental dentist nahdi aldawaa health lab'],
  [/shop|cloth|apparel/, 'shopping clothes shoes amazon noon shein mall dress shirt'],
  [/entertain|fun|leisure/, 'movie cinema game games concert entertainment'],
  [/educat|school|tuition/, 'school tuition books course education university'],
  [/family|support|remit/, 'family mom mother mum dad father wife husband kids children son daughter remittance padala sibling brother sister parents'],
  [/charity|donat|zakat|sadaq/, 'charity donation zakat sadaqah church tithe'],
  [/insur/, 'insurance premium'],
  [/subscri/, 'subscription membership netflix spotify shahid youtube icloud'],
  [/salary|payroll|wage/, 'salary payroll wage paycheck sahod pay day payday'],
  [/freelanc|side|business/, 'freelance client project gig commission sideline'],
  [/invest|dividend|interest/, 'dividend dividends interest investment stocks'],
  [/gift/, 'gift present birthday'],
];
const VOICE_NUM = { zero: 0, oh: 0, one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const VOICE_MULT = { hundred: 100, thousand: 1000, k: 1000, million: 1e6, m: 1e6 };
const VOICE_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const VOICE_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

function voiceWordsToDigits(s) {
  // "two thousand five hundred and fifty" → "2550", "1.5k" → "1500", "2,500" → "2500"
  s = s.replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(\d+(?:\.\d+)?)\s?(k|thousand)\b/g, (m, n) => String(Math.round(parseFloat(n) * 1000 * 100) / 100))
       .replace(/(\d+(?:\.\d+)?)\s?(m|million)\b/g, (m, n) => String(parseFloat(n) * 1e6)).replace(/(\d+)\s+hundred\b/g, (m, n) => String(+n * 100));
  const toks = s.split(/(\s+)/); const out = []; let cur = null, total = 0, seen = false;
  const flush = () => { if (seen) { out.push(String(total + (cur || 0))); out.push(' '); } cur = null; total = 0; seen = false; };
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i]; if (/^\s+$/.test(w)) { if (!seen) out.push(w); continue; }
    const lw = w.toLowerCase();
    if (lw in VOICE_NUM && !((lw === 'a' || lw === 'an' || lw === 'oh') && !(toks[i + 2] && /^(hundred|thousand|million)$/i.test(toks[i + 2])))) { cur = (cur || 0) + VOICE_NUM[lw]; seen = true; continue; }
    if (seen && (lw === 'hundred')) { cur = (cur || 1) * 100; continue; }
    if (seen && (lw === 'thousand' || lw === 'million')) { total += (cur || 1) * VOICE_MULT[lw]; cur = 0; continue; }
    if (seen && lw === 'and' && toks[i + 2] && toks[i + 2].toLowerCase() in VOICE_NUM) continue;
    if (seen && (lw === 'point') && toks[i + 2] && /^\d|^(zero|one|two|three|four|five|six|seven|eight|nine)$/.test(toks[i + 2])) { // "twelve point five"
      const d = toks[i + 2].toLowerCase(); const dv = /^\d+$/.test(d) ? d : String(VOICE_NUM[d]); out.push(String(total + (cur || 0)) + '.' + dv); out.push(' '); cur = null; total = 0; seen = false; i += 2; continue; }
    flush(); out.push(w);
  }
  flush();
  return out.join('').replace(/\s+/g, ' ').trim();
}

function voiceDate(t, todayStr) {
  const base = new Date(todayStr + 'T12:00:00Z'); const iso = d => d.toISOString().slice(0, 10);
  const add = n => { const d = new Date(base); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  if (/\bday before yesterday\b/.test(t)) return { date: add(-2), m: /\b(the )?day before yesterday\b/ };
  if (/\byesterday\b|\bkahapon\b/.test(t)) return { date: add(-1), m: /\byesterday\b|\bkahapon\b/ };
  if (/\btoday\b|\bthis morning\b|\btonight\b|\bngayon\b/.test(t)) return { date: iso(base), m: /\btoday\b|\bthis morning\b|\btonight\b|\bngayon\b/ };
  let m = t.match(/\b(?:last|on|this past)\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/);
  if (m) { const want = VOICE_DAYS.indexOf(m[1]); let diff = (base.getUTCDay() - want + 7) % 7; if (diff === 0) diff = 7; return { date: add(-diff), m: new RegExp(m[0]) }; }
  m = t.match(/\b(\d{1,2})\s+days?\s+ago\b/); if (m) return { date: add(-+m[1]), m: new RegExp(m[0]) };
  const mo = VOICE_MONTHS.join('|'), short = VOICE_MONTHS.map(x => x.slice(0, 3)).join('|');
  m = t.match(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${mo}|${short})\\b`)) || null;
  let day, month;
  if (m) { day = +m[1]; month = m[2]; }
  else { m = t.match(new RegExp(`\\b(?:on\\s+)?(${mo}|${short})\\.?\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\b`)); if (m) { month = m[1]; day = +m[2]; } }
  if (m && day >= 1 && day <= 31) {
    const mi = VOICE_MONTHS.findIndex(x => x.startsWith(month.slice(0, 3)));
    let y = base.getUTCFullYear(); const d = new Date(Date.UTC(y, mi, day, 12)); if (d > base) d.setUTCFullYear(y - 1);
    return { date: iso(d), m: new RegExp(m[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) };
  }
  m = t.match(/\bon\s+the\s+(\d{1,2})(?:st|nd|rd|th)?\b|\bon\s+(\d{1,2})(?:st|nd|rd|th)\b/);
  if (m) { const dd = +(m[1] || m[2]); if (dd >= 1 && dd <= 31) { const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), dd, 12)); if (d > base) d.setUTCMonth(d.getUTCMonth() - 1); return { date: iso(d), m: new RegExp(m[0]) }; } }
  return null;
}

const voiceNorm = s => s.replace(/(\d),(?=\d{3}\b)/g, '$1').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}$€£₹₱﷼.\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
const VOICE_STOP = new Set(['my', 'the', 'a', 'an', 'account', 'acct', 'card', 'and', 'of', 'to', 'from', 'in', 'on', 'for']);

// best account by name; generic words ("card", "cash", "bank", "savings", "wallet") fall back to account type
function voiceFindAccount(phrase, accounts, preferCur) {
  if (!phrase) return null; const p = ' ' + voiceNorm(phrase) + ' ';
  let best = null, bestScore = 0;
  accounts.filter(a => !a.archived).forEach(a => {
    const n = voiceNorm(a.name); let score = 0;
    if (p.includes(' ' + n + ' ')) score = 10 + n.length;
    else if (n.replace(/\s/g, '').length > 3 && p.replace(/\s/g, '').includes(n.replace(/\s/g, ''))) score = 11 + n.length;
    else { const words = n.split(' ').filter(w => w.length > 1 && !VOICE_STOP.has(w)); const hit = words.filter(w => p.includes(' ' + w + ' ') || p.includes(' ' + w.replace(/s$/, '') + ' ')).length; if (hit) score = hit * 3 + (hit === words.length ? 3 : 0); }
    const typeWords = { credit: /\b(credit|card|visa|mastercard|amex)\b/, cash: /\b(cash|wallet|pocket)\b/, savings: /\b(savings?|ipon)\b/, bank: /\b(bank|debit|checking|current)\b/, ewallet: /\b(gcash|maya|stc pay|wallet|e-?wallet)\b/, investment: /\b(invest\w*|broker\w*|stocks?)\b/, loan: /\bloan\b/ };
    if (!score && typeWords[a.type] && typeWords[a.type].test(p)) score = 2;
    if (score && preferCur && a.currency === preferCur) score += 0.5;
    if (score > bestScore) { bestScore = score; best = a; }
  });
  return best;
}
function voiceFindCategory(text, categories, type) {
  const t = ' ' + voiceNorm(text) + ' '; let best = null, bestScore = 0;
  categories.filter(c => !type || (c.kind || c.type) === type).forEach(c => {
    const n = voiceNorm(c.name); let score = 0;
    if (t.includes(' ' + n + ' ')) score = 20 + n.length;
    else n.split(/[\s&,/-]+/).filter(w => w.length > 2 && w !== 'and').forEach(w => { const stem = w.replace(/(ies|es|s)$/, ''); if (t.includes(' ' + w + ' ') || (stem.length > 3 && t.includes(' ' + stem))) score += 8; });
    VOICE_CAT_WORDS.forEach(([re, words]) => { if (re.test(n)) words.split(' ').forEach(w => { if (w.length > 1 && t.includes(' ' + w + ' ')) score += w.length > 3 ? 4 : 2; }); });
    if (score > bestScore) { bestScore = score; best = c; }
  });
  return best;
}
function voiceStoreName(text) { // a known shop or brand said in the sentence, for the payee
  const t = ' ' + voiceNorm(text) + ' ';
  const brands = 'panda danube lulu othaim tamimi carrefour bindawood nesto puregold albaik al-baik mcdonalds kfc starbucks jollibee hungerstation jahez talabat uber careem aldrees sasco stc mobily zain globe smart netflix spotify amazon noon shein nahdi aldawaa meralco ikea extra jarir'.split(' ');
  const hit = brands.find(b => t.includes(' ' + b + ' ')); if (!hit) return '';
  return hit === 'albaik' || hit === 'al-baik' ? 'Al Baik' : hit === 'mcdonalds' ? "McDonald's" : hit === 'kfc' || hit === 'stc' ? hit.toUpperCase() : hit[0].toUpperCase() + hit.slice(1);
}
const voiceTitle = s => s.replace(/\b\w/g, c => c.toUpperCase());

// ctx: { accounts, categories, currency (main), today, currencies }
function voiceParse(raw, ctx) {
  const original = (raw || '').trim();
  let t = voiceWordsToDigits(voiceNorm(original));
  const r = { text: original };
  // questions
  if (/^(how much|what( i)?s|what is|what are|whats|show( me)?|tell me|do i have|how many|magkano)\b/.test(t) || /\?\s*$/.test(original)) {
    r.intent = 'question';
    r.metric = /\b(balance|have|left in|in my|net worth|worth)\b/.test(t) && !/\bspen[dt]\b/.test(t) ? 'balance' : /\b(income|earn|earned|received|salary|made)\b/.test(t) ? 'income' : /\btransfer/.test(t) ? 'transfer' : /\bbudget/.test(t) ? 'budget' : 'expense';
    r.period = /\blast month\b/.test(t) ? 'last-month' : /\btoday\b/.test(t) ? 'today' : /\byesterday\b/.test(t) ? 'yesterday' : /\b(this|the) week\b|\bthis past week\b/.test(t) ? 'week' : /\blast week\b/.test(t) ? 'last-week' : /\b(this )?year\b/.test(t) ? 'year' : 'month';
    const cat = voiceFindCategory(t, ctx.categories, r.metric === 'income' ? 'income' : 'expense');
    const catByName = cat && (' ' + t + ' ').includes(' ' + voiceNorm(cat.name).split(' ')[0].replace(/s$/, '')) ? cat : null;
    const cWords = cat ? VOICE_CAT_WORDS.find(([re]) => re.test(voiceNorm(cat.name))) : null;
    if (cat && (catByName || (cWords && cWords[1].split(' ').some(w => w.length > 3 && (' ' + t + ' ').includes(' ' + w + ' '))))) r.category = cat;
    r.account = voiceFindAccount(t.replace(/^.*?\b(in|on|of|for)\s+(my\s+)?/, ''), ctx.accounts);
    if (r.account && !(' ' + t + ' ').match(/\b(account|card|cash|bank|wallet|savings)\b/) && !(' ' + t + ' ').includes(' ' + voiceNorm(r.account.name) + ' ')) r.account = null;
    const cur = VOICE_CUR.find(([re]) => re.test(t)); if (cur) r.currency = cur[1];
    return r;
  }
  if (/^(cancel|stop|never mind|nevermind|close|exit|quit)\b/.test(t)) return { ...r, intent: 'cancel' };
  r.intent = 'record';
  // type
  if (/\b(transfer(red)?|move[ds]?|moving)\b/.test(t) || /\b(withdr[ae]w|withdrawal)\b/.test(t)) r.type = 'transfer';
  else if (/\b(received|receive|got paid|earned|earn|income|salary|payroll|sahod|bonus|refund|dividends?|interest earned|sold|deposit(ed)? (my )?(salary|pay))\b/.test(t)) r.type = 'income';
  else if (/\b(spent|spend|spending|paid|pay|bought|buy|purchased?|expense|cost|gastos|bayad|gave|sent|send|donated?|charged)\b/.test(t)) r.type = 'expense';
  // date
  const d = voiceDate(t, ctx.today); if (d) { r.date = d.date; t = t.replace(d.m, ' '); }
  // currency
  const cur = VOICE_CUR.find(([re]) => re.test(t)); if (cur) r.currency = cur[1];
  // amount: a number next to a currency word wins, else the first number that is not a day of month already used
  const am = t.match(/(?:\$|€|£|₹|₱)\s?(\d+(?:\.\d{1,2})?)/) || t.match(/(\d+(?:\.\d{1,2})?)\s?(?:riyals?|sar|sr|pesos?|php|dollars?|usd|bucks?|dirhams?|aed|euros?|eur|pounds?|gbp|rupees?|inr|dinars?|kwd|qar|yen|jpy|yuan|cny)\b/) || t.match(/\b(\d+(?:\.\d{1,2})?)\b/);
  if (am) r.amount = Math.round(parseFloat(am[1]) * 100) / 100;
  // accounts
  const acctPhrase = re => { const m = t.match(re); return m ? m[1] : ''; };
  const fromP = acctPhrase(/\b(?:from|using|with|via|through|by|on|charged to|out of|paid with|paid by)\s+(?:my\s+|the\s+|our\s+)?([\p{L}\p{N} -]{2,40}?)(?=\s+(?:to|into|for|at|on|from|yesterday|today|and)\b|$)/u);
  const toP = acctPhrase(/\b(?:to|into|in)\s+(?:my\s+|the\s+|our\s+)?([\p{L}\p{N} -]{2,40}?)(?=\s+(?:from|for|at|on|yesterday|today|and)\b|$)/u);
  if (r.type === 'transfer') {
    r.account = voiceFindAccount(fromP, ctx.accounts, r.currency);
    r.to_account = voiceFindAccount(toP, ctx.accounts.filter(a => !r.account || a.id !== r.account.id), null);
    if (!r.to_account && /\bwithdr/.test(t)) r.to_account = r.to_account || ctx.accounts.find(a => a.type === 'cash' && !a.archived) || null;
  } else if (r.type === 'income') {
    r.account = voiceFindAccount(toP, ctx.accounts, r.currency) || voiceFindAccount(fromP.match(/\b(card|cash|bank|account|wallet|savings)\b/) ? fromP : '', ctx.accounts, r.currency);
  } else {
    r.account = voiceFindAccount(fromP, ctx.accounts, r.currency) || (/\b(cash|card|credit card|bank|debit)\b/.test(t) ? voiceFindAccount(t, ctx.accounts, r.currency) : null);
  }
  // category (of the right kind)
  if (r.type !== 'transfer') {
    const ty = r.type || 'expense'; const cat = voiceFindCategory(t, ctx.categories, ty);
    if (cat) r.category = cat;
    if (!r.type && !cat) { const inc = voiceFindCategory(t, ctx.categories, 'income'); if (inc) { r.category = inc; r.type = 'income'; } }
    if (!r.type && r.category) r.type = r.category.kind || r.category.type;
  }
  // payee: "at X", "from X" (income), "to X" (a person), or a known brand
  const stopW = '(?=\\s+(?:for|from|on|using|with|via|by|to|into|yesterday|today|and|paid|in|last)\\b|$)';
  let pm = t.match(new RegExp(`\\bat\\s+(?:the\\s+)?([\\p{L}\\p{N}' -]{2,40}?)${stopW}`, 'u'));
  if (!pm && r.type === 'income') pm = t.match(new RegExp(`\\bfrom\\s+(?:my\\s+)?([\\p{L}\\p{N}' -]{2,40}?)${stopW}`, 'u'));
  if (!pm && r.type === 'expense') pm = t.match(new RegExp(`\\b(?:to|for)\\s+(?:my\\s+)?([\\p{L}\\p{N}' -]{2,40}?)${stopW}`, 'u'));
  let payee = pm ? pm[1].replace(/\b\d+(\.\d+)?\b.*$/, '').replace(/^(a|an|the|my|our)\s+/, '').trim() : '';
  const isAcct = payee && voiceFindAccount(payee, ctx.accounts) && voiceNorm(payee).split(' ').every(w => VOICE_STOP.has(w) || ctx.accounts.some(a => voiceNorm(a.name).includes(w)) || /^(card|cash|bank|wallet)$/.test(w));
  const isCat = payee && r.category && voiceNorm(r.category.name).includes(voiceNorm(payee).replace(/s$/, ''));
  if (payee && !isAcct && !isCat && !/^(the|a|my|it|that|this|work)$/.test(payee)) r.payee = voiceTitle(payee);
  if (!r.payee) { const b = voiceStoreName(t); if (b) r.payee = b; }
  const nm = original.match(/\b(?:note|memo)\s*[:,-]?\s+(.+)$/i); if (nm) r.note = nm[1].trim();
  return r;
}

// one answer to one question of the assistant
function voiceAnswer(field, raw, ctx, draft) {
  const t = voiceWordsToDigits(voiceNorm(raw || ''));
  if (/^(cancel|stop|never mind|nevermind|close|exit|quit)\b/.test(t)) return { cancel: true };
  if (field === 'confirm') {
    if (/^(yes|yeah|yep|yup|sure|ok|okay|correct|right|save|save it|confirm|go ahead|do it|oo|opo|sige|tama|naam|yes please|thats right|that is right|perfect|good)\b/.test(t)) return { yes: true };
    if (/^(no|nope|wrong|not right|hindi)\b$/.test(t)) return { no: true };
    if (/\b(form|edit|open)\b/.test(t) && !/\b(amount|account|category)\b/.test(t)) return { form: true };
    const p = voiceParse(raw, ctx); const fix = {};
    const tt = ' ' + t + ' ';
    if (/\b(amount|make it|change it to|should be|it was|actually)\b/.test(tt) && p.amount) fix.amount = p.amount;
    if (p.currency && p.currency !== draft.currency) fix.currency = p.currency;
    const acc = voiceFindAccount(t.replace(/\b(change|account|to|make it|use|the|from)\b/g, ' '), ctx.accounts); if (acc && /\b(account|card|cash|bank|wallet|from|savings|use)\b/.test(tt)) fix.account = acc;
    const cat = voiceFindCategory(t, ctx.categories, draft.type === 'income' ? 'income' : 'expense'); if (cat && /\b(category|for|it was|its|is)\b/.test(tt)) fix.category = cat;
    if (p.date && p.date !== draft.date) fix.date = p.date;
    if (/\b(income|expense|transfer)\b/.test(tt) && /\b(its|it is|make it|change|type)\b/.test(tt)) fix.type = /income/.test(tt) ? 'income' : /transfer/.test(tt) ? 'transfer' : 'expense';
    const pay = t.match(/\b(?:payee|at|shop|store)\s+(?:is\s+|to\s+)?([\p{L}\p{N} '-]{2,40})$/u); if (pay) fix.payee = voiceTitle(pay[1].trim());
    if (!Object.keys(fix).length && p.amount && !p.type) fix.amount = p.amount;
    return Object.keys(fix).length ? { fix } : { unknown: true };
  }
  if (field === 'type') {
    if (/\b(expense|spent|spend|paid|pay|bought|cost|out|gastos)\b/.test(t)) return { value: 'expense' };
    if (/\b(income|received|earned|salary|in|got)\b/.test(t)) return { value: 'income' };
    if (/\b(transfer|moved|move)\b/.test(t)) return { value: 'transfer' };
    return { unknown: true };
  }
  if (field === 'amount') {
    const m = t.match(/(\d+(?:\.\d{1,2})?)/); const cur = VOICE_CUR.find(([re]) => re.test(t));
    return m && +m[1] > 0 ? { value: Math.round(parseFloat(m[1]) * 100) / 100, currency: cur ? cur[1] : undefined } : { unknown: true };
  }
  if (field === 'account' || field === 'to_account') {
    const list = field === 'to_account' && draft.account ? ctx.accounts.filter(a => a.id !== draft.account.id) : ctx.accounts;
    const ord = t.match(/\b(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|number (\d))\b/);
    if (ord) { const i = ord[2] ? +ord[2] - 1 : { first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2, fourth: 3, '4th': 3, fifth: 4, '5th': 4 }[ord[1]]; const active = list.filter(a => !a.archived); if (i >= 0 && active[i]) return { value: active[i] }; }
    const a = voiceFindAccount(t, list, draft.currency); return a ? { value: a } : { unknown: true };
  }
  if (field === 'category') {
    if (/^(skip|none|no category|uncategori[sz]ed|other|nothing|no)\b/.test(t)) { const other = ctx.categories.find(c => (c.kind || c.type) === (draft.type || 'expense') && /^other/i.test(c.name)); return { value: other || null, skip: !other }; }
    const c = voiceFindCategory(t, ctx.categories, draft.type || 'expense'); return c ? { value: c } : { unknown: true };
  }
  return { unknown: true };
}
// ==/VOICE-PARSE==

// ================= Voice assistant: speak or type, the app asks for what is missing =================
const VOICE_LANGS = [['en-US', 'English (US)'], ['en-GB', 'English (UK)'], ['en-PH', 'English (Philippines)'], ['en-IN', 'English (India)'], ['en-AU', 'English (Australia)']];
const voiceLang = () => { try { return localStorage.getItem('md-voice-lang') || (VOICE_LANGS.some(l => l[0] === navigator.language) ? navigator.language : 'en-US'); } catch { return 'en-US'; } };
const voiceTalks = () => { try { return localStorage.getItem('md-voice-talk') !== 'off'; } catch { return true; } };
const VoiceIO = {
  plug: n => (window.MD_NATIVE && window.Capacitor && window.Capacitor.Plugins ? window.Capacitor.Plugins[n] : null),
  canListen() { return !!(this.plug('SpeechRecognition') || window.SpeechRecognition || window.webkitSpeechRecognition); },
  _rec: null,
  async listen(onPartial) {
    const SR = this.plug('SpeechRecognition');
    if (SR) {
      const av = await SR.available().catch(() => ({ available: false }));
      if (!av.available) throw Object.assign(new Error('Speech recognition is not available on this phone. Install or update the Google app, then try again.'), { code: 'unavailable' });
      let p = await SR.checkPermissions().catch(() => ({}));
      if (p.speechRecognition !== 'granted') p = await SR.requestPermissions().catch(() => ({}));
      if (p.speechRecognition !== 'granted') throw Object.assign(new Error('Microphone permission was not given. Allow it in your phone Settings → Apps → MoneyDesk → Permissions.'), { code: 'denied' });
      const r = await SR.start({ language: voiceLang(), maxResults: 3, partialResults: false, popup: false, prompt: 'Speak now' });
      return (r && r.matches && r.matches[0]) || '';
    }
    const W = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!W) throw Object.assign(new Error('This browser cannot listen. Type your answer instead, or use Chrome / Safari.'), { code: 'unavailable' });
    return new Promise((resolve, reject) => {
      const rec = new W(); this._rec = rec; let done = false, last = '';
      rec.lang = voiceLang(); rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
      rec.onresult = e => { let fin = '', tmp = ''; for (let i = e.resultIndex; i < e.results.length; i++) { (e.results[i].isFinal ? (fin += e.results[i][0].transcript) : (tmp += e.results[i][0].transcript)); } last = fin || tmp || last; onPartial && onPartial(last); if (fin) { done = true; resolve(fin); try { rec.stop(); } catch {} } };
      rec.onerror = e => { if (done) return; done = true; if (e.error === 'no-speech' || e.error === 'aborted') resolve(''); else reject(Object.assign(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'Microphone permission was not given. Allow the microphone for this app in your browser settings.' : e.error === 'network' ? 'Voice needs an internet connection in this browser. Type instead, or try again.' : 'Could not listen: ' + e.error), { code: e.error })); };
      rec.onend = () => { this._rec = null; if (!done) { done = true; resolve(last); } };
      try { rec.start(); } catch (e) { done = true; reject(e); }
    });
  },
  stop() { const SR = this.plug('SpeechRecognition'); if (SR) SR.stop().catch(() => {}); if (this._rec) try { this._rec.abort(); } catch {} this.hush(); },
  async speak(text) {
    if (!voiceTalks() || !text) return;
    const TTS = this.plug('TextToSpeech');
    if (TTS) { try { await TTS.speak({ text, lang: voiceLang(), rate: 1.0, pitch: 1.0, volume: 1.0, category: 'playback' }); } catch {} return; }
    if (!window.speechSynthesis) return;
    await new Promise(res => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = voiceLang(); u.rate = 1.02; u.onend = u.onerror = res; speechSynthesis.speak(u); setTimeout(res, 1200 + text.length * 90); } catch { res(); } });
  },
  hush() { const TTS = this.plug('TextToSpeech'); if (TTS) TTS.stop().catch(() => {}); try { window.speechSynthesis && speechSynthesis.cancel(); } catch {} },
};

async function voiceAssistant({ listenNow = false } = {}) {
  if (!S.accounts.length || !S.categories.length || !S.fx) await loadRefs();
  if (!S.accounts.filter(a => !a.archived).length) { toast('Add an account first', true); location.hash = '#/accounts'; return; }
  const ctx = () => ({ accounts: S.accounts.filter(a => !a.archived), categories: S.categories, currency: S.user.currency, today: today() });
  let draft = {}, pending = null, auto = listenNow && VoiceIO.canListen(), busy = false, quiet = 0, open = true, changed = false;
  const examples = ['Spent 45 riyals on groceries at Panda with my credit card', 'Received my salary 14,500 into Main Bank Account', 'Transfer 2,000 from bank to savings', 'How much did I spend this month?'];
  modal({ title: `${svgIcon('mic', 20)} Voice assistant`, foot: false, body: `
    <div class="va-log" id="va-log"></div>
    <div class="va-chips" id="va-chips"></div>
    <div class="va-bar">
      <button type="button" class="va-mic" id="va-mic" aria-label="Talk">${svgIcon('mic', 26)}</button>
      <div class="va-type"><input class="input" id="va-in" placeholder="Or type here…" autocomplete="off" enterkeyhint="send"><button type="button" class="btn primary sm" id="va-send">Send</button></div>
    </div>
    <div class="va-status faint" id="va-status"></div>
    <details class="va-set"><summary>Voice settings</summary>
      <div class="row wrap" style="gap:10px;margin-top:8px"><select class="input" id="va-lang" style="max-width:220px">${VOICE_LANGS.map(([v, l]) => opt(v, l, voiceLang())).join('')}</select>
      <label class="row" style="gap:6px;font-size:14px"><input type="checkbox" id="va-talk" ${voiceTalks() ? 'checked' : ''}> Read questions and answers aloud</label></div></details>`,
    onOpen: root => {
      root.classList.add('va-modal');
      root.querySelector('.modal-head [data-x]').addEventListener('click', () => { open = false; VoiceIO.stop(); });
    } });
  const $l = () => document.getElementById('va-log'); if (!$l()) return;
  const overlay = document.querySelector('#modal-root .overlay');
  const stillOpen = () => open && document.getElementById('va-log');
  new MutationObserver((m, obs) => { if (!document.getElementById('va-log')) { open = false; VoiceIO.stop(); obs.disconnect(); if (changed && !document.querySelector('#modal-root .modal')) route(); } }).observe(document.getElementById('modal-root'), { childList: true });
  overlay && overlay.addEventListener('mousedown', e => { if (e.target === overlay) { open = false; VoiceIO.stop(); } });
  const bubble = (who, html) => { const d = document.createElement('div'); d.className = 'va-msg ' + who; d.innerHTML = html; $l().appendChild(d); $l().scrollTop = 1e6; d.scrollIntoView({ block: 'nearest' }); return d; };
  const status = t => { const s = document.getElementById('va-status'); if (s) s.textContent = t || ''; };
  const chips = list => { const c = document.getElementById('va-chips'); if (!c) return; c.innerHTML = (list || []).map((x, i) => `<button type="button" class="va-chip ${x.cls || ''}" data-i="${i}">${x.html || esc(x.label)}</button>`).join(''); $$('[data-i]', c).forEach(b => b.onclick = () => { const x = list[+b.dataset.i]; VoiceIO.stop(); x.act ? x.act() : handle(x.say || x.label, true); }); };
  const fm = (n, cur) => money(n, { cur });
  const accLabel = a => a ? (isMain(a.currency) ? a.name : `${a.name} (${a.currency})`) : '';
  async function say(text, html) { bubble('bot', html || esc(text)); if (!stillOpen()) return; status(''); await VoiceIO.speak(text.replace(/[₱$€£₹]/g, m => ({ '₱': ' pesos ', '$': ' dollars ', '€': ' euros ', '£': ' pounds ', '₹': ' rupees ' }[m]))); }
  async function listenLoop() {
    if (!auto || !stillOpen() || busy) return;
    busy = true; const mic = document.getElementById('va-mic'); mic && mic.classList.add('on'); status('Listening… speak now');
    let heard = '';
    try { heard = await VoiceIO.listen(p => status('“' + p + '”')); }
    catch (e) { auto = false; status(''); busy = false; mic && mic.classList.remove('on'); bubble('bot warn', esc(e.message || 'Could not listen.')); return; }
    busy = false; mic && mic.classList.remove('on'); status('');
    if (!stillOpen()) return;
    if (!heard.trim()) { quiet++; if (quiet >= 2) { auto = false; status('Tap the microphone to talk.'); return; } status('I didn’t hear anything — listening again…'); return listenLoop(); }
    quiet = 0; handle(heard);
  }
  const typeWord = t => ({ expense: 'expense', income: 'income', transfer: 'transfer' }[t]);
  const accCur = a => (a && a.currency) || S.user.currency;
  function summary() {
    const d = draft, c = d.currency || accCur(d.account);
    const amt = fm(d.amount, c);
    const parts = d.type === 'transfer' ? `Transfer of ${amt} from ${d.account.name} to ${d.to_account.name}` :
      `${d.type === 'income' ? 'Income' : 'Expense'} of ${amt}${d.category ? (d.type === 'income' ? ` (${d.category.name})` : ` for ${d.category.name}`) : ''}${d.payee ? (d.type === 'income' ? ` from ${d.payee}` : ` at ${d.payee}`) : ''}, ${d.type === 'income' ? 'into' : 'from'} ${d.account.name}`;
    const when = d.date && d.date !== today() ? `on ${new Date(d.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}` : 'today';
    const conv = d.currency && d.currency !== accCur(d.account) ? ` That is about ${fm(fxConvert(d.amount, d.currency, accCur(d.account)), accCur(d.account))} in ${d.account.name}.` : '';
    return { text: `${parts}, ${when}.${conv}`, card: `<div class="va-card"><div class="va-card-top"><span class="pill ${d.type}">${typeWord(d.type)}</span><strong class="num ${d.type === 'income' ? 'pos' : d.type === 'expense' ? 'neg' : 'xfer'}">${amt}</strong></div>
      <dl>${d.type === 'transfer' ? `<dt>From</dt><dd>${esc(accLabel(d.account))}</dd><dt>To</dt><dd>${esc(accLabel(d.to_account))}</dd>` : `<dt>${d.type === 'income' ? 'Into' : 'Account'}</dt><dd>${esc(accLabel(d.account))}</dd><dt>Category</dt><dd>${esc(d.category ? d.category.name : 'Uncategorised')}</dd>${d.payee ? `<dt>${d.type === 'income' ? 'From' : 'Payee'}</dt><dd>${esc(d.payee)}</dd>` : ''}`}
      <dt>Date</dt><dd>${esc(new Date((d.date || today()) + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }))}</dd>${d.note ? `<dt>Note</dt><dd>${esc(d.note)}</dd>` : ''}${conv ? `<dt>Charged</dt><dd>≈ ${esc(fm(fxConvert(d.amount, d.currency, accCur(d.account)), accCur(d.account)))}</dd>` : ''}</dl></div>` };
  }
  function pickAccountAuto(list) {
    const act = S.accounts.filter(a => !a.archived && (!list || list.includes(a)));
    if (act.length === 1) return act[0];
    if (draft.currency) { const same = act.filter(a => accCur(a) === draft.currency); if (same.length === 1) return same[0]; }
    return null;
  }
  async function next() {
    const d = draft;
    if (!d.type) { pending = 'type'; chips([{ label: 'Expense', say: 'expense' }, { label: 'Income', say: 'income' }, { label: 'Transfer', say: 'transfer' }]); await say('Is this an expense, income, or a transfer?'); return listenLoop(); }
    if (!d.amount) { pending = 'amount'; chips([]); await say(d.type === 'income' ? 'How much did you receive?' : d.type === 'transfer' ? 'How much did you transfer?' : 'How much was it?'); return listenLoop(); }
    if (!d.account) { const a = pickAccountAuto(); if (a) d.account = a; }
    if (!d.account) { pending = 'account'; const act = S.accounts.filter(a => !a.archived).sort((a, b) => (d.currency ? (accCur(b) === d.currency) - (accCur(a) === d.currency) : 0)); chips(act.map(a => ({ label: accLabel(a), act: () => { bubble('me', esc(a.name)); d.account = a; next(); } })));
      await say(d.type === 'income' ? 'Which account did it go into?' : d.type === 'transfer' ? 'Which account is it from?' : 'Which account did you pay from?'); return listenLoop(); }
    if (d.type === 'transfer' && !d.to_account) { const others = S.accounts.filter(a => !a.archived && a.id !== d.account.id); if (others.length === 1) d.to_account = others[0]; else { pending = 'to_account'; chips(others.map(a => ({ label: accLabel(a), act: () => { bubble('me', esc(a.name)); d.to_account = a; next(); } }))); await say('Which account is it going to?'); return listenLoop(); } }
    if (d.type !== 'transfer' && d.category === undefined) { pending = 'category'; const kind = d.type; const cats = S.categories.filter(c => c.kind === kind);
      chips([...cats.map(c => ({ html: `${catIcon(c.icon, 14)} ${esc(c.name)}`, act: () => { bubble('me', esc(c.name)); d.category = c; next(); } })), { label: 'Skip', cls: 'ghost', act: () => { bubble('me', 'Skip'); d.category = null; next(); } }]);
      await say(kind === 'income' ? 'What kind of income is it? For example, salary.' : 'What was it for? For example, groceries or fuel.'); return listenLoop(); }
    pending = 'confirm';
    const s = summary();
    chips([{ label: 'Save', cls: 'primary', act: () => { bubble('me', 'Save'); save(); } }, { label: 'Open in form', act: () => toForm() }, { label: 'Start over', cls: 'ghost', act: () => { bubble('me', 'Start over'); draft = {}; pending = null; chips(examples.map(e => ({ label: e }))); say('Okay. What would you like to record?').then(listenLoop); } }]);
    await say(s.text + ' Shall I save it?', esc(s.text) + s.card + '<div class="va-q">Shall I save it? Say “yes”, or tell me what to change — for example “amount 60” or “account cash”.</div>');
    return listenLoop();
  }
  function bodyOf() {
    const d = draft, ac = accCur(d.account), cur = d.currency || ac;
    const b = { type: d.type, amount: d.amount, account_id: d.account.id, date: d.date || today(), payee: d.payee || '', note: d.note || '', category_id: d.type === 'transfer' ? null : (d.category ? d.category.id : null) };
    if (cur !== ac) { b.orig_currency = cur; b.orig_amount = d.amount; b.amount = Math.round(fxConvert(d.amount, cur, ac) * 100) / 100; }
    if (d.type === 'transfer') { b.to_account_id = d.to_account.id; const tc = accCur(d.to_account); if (tc !== ac) b.to_amount = Math.round(fxConvert(b.amount, ac, tc) * 100) / 100; }
    return b;
  }
  async function save() {
    pending = null; chips([]);
    try { await api('POST', '/transactions', bodyOf()); }
    catch (e) { await say('Sorry, I could not save it. ' + (e.message || '')); pending = 'confirm'; return next(); }
    const what = `${fm(draft.amount, draft.currency || accCur(draft.account))} ${typeWord(draft.type)}`;
    toast('Saved ' + what); draft = {};
    if (!stillOpen()) return;
    changed = true;
    chips([{ label: 'Record another' , act: () => { bubble('me', 'Record another'); say('Okay, go ahead.').then(() => { auto = auto || false; listenLoop(); }); } }, { label: 'Done', cls: 'ghost', act: () => { open = false; VoiceIO.stop(); closeModal(); } }]);
    await say(`Saved: ${what}. Anything else?`); return listenLoop();
  }
  function toForm() {
    const d = draft; const ac = accCur(d.account || {}); open = false; VoiceIO.stop(); closeModal();
    txModal(null, { type: d.type || 'expense', amount: d.amount || '', account_id: d.account && d.account.id, to_account_id: d.to_account && d.to_account.id, category_id: d.category ? d.category.id : '', payee: d.payee || '', date: d.date, note: d.note, pay_currency: d.currency && d.account && d.currency !== ac ? d.currency : '' });
  }
  function periodRange(p) {
    const t = today(), dt = s => new Date(s + 'T12:00:00Z'), iso = x => x.toISOString().slice(0, 10), shift = (s, n) => { const x = dt(s); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
    if (p === 'today') return [t, t, 'today'];
    if (p === 'yesterday') { const y = shift(t, -1); return [y, y, 'yesterday']; }
    if (p === 'week') { const wd = (dt(t).getUTCDay() + 6) % 7; return [shift(t, -wd), t, 'this week']; }
    if (p === 'last-week') { const wd = (dt(t).getUTCDay() + 6) % 7; return [shift(t, -wd - 7), shift(t, -wd - 1), 'last week']; }
    if (p === 'year') return [t.slice(0, 4) + '-01-01', t, 'this year'];
    if (p === 'last-month') { const x = dt(t.slice(0, 7) + '-01'); x.setUTCMonth(x.getUTCMonth() - 1); const b = monthBounds(iso(x).slice(0, 7)); return [b.from, b.to, 'last month']; }
    const b = monthBounds(t.slice(0, 7)); return [b.from, t, 'this month'];
  }
  const joinAnd = arr => arr.length <= 1 ? (arr[0] || '') : arr.slice(0, -1).join(', ') + ' and ' + arr[arr.length - 1];
  async function answer(q) {
    pending = null; chips([]);
    try {
      if (q.metric === 'balance') {
        const accs = (await api('GET', '/accounts')).filter(a => !a.archived);
        if (q.account) { const a = accs.find(x => x.id === q.account.id); await say(`${a.name} has ${fm(a.balance, a.currency)}.`); }
        else {
          const by = {}; accs.forEach(a => { (by[a.currency] = by[a.currency] || { sum: 0, n: 0 }); by[a.currency].sum += a.balance; by[a.currency].n++; });
          const list = Object.entries(by).filter(([c]) => !q.currency || c === q.currency).map(([c, v]) => `${fm(v.sum, c)} in ${v.n} account${v.n === 1 ? '' : 's'}`);
          await say(`You have ${joinAnd(list)}.`, esc(`You have ${joinAnd(list)}.`) + `<div class="va-card"><dl>${accs.filter(a => !q.currency || a.currency === q.currency).map(a => `<dt>${esc(a.name)}</dt><dd class="num ${a.balance < 0 ? 'neg' : ''}">${esc(fm(a.balance, a.currency))}</dd>`).join('')}</dl></div>`);
        }
      } else if (q.metric === 'budget') {
        const bs = await api('GET', `/budgets?month=${today().slice(0, 7)}`);
        const list = (q.category ? bs.filter(b => b.category_id === q.category.id) : bs);
        if (!list.length) await say(q.category ? `You have no budget for ${q.category.name} this month.` : 'You have no budgets set for this month.');
        else await say(list.slice(0, 4).map(b => `${b.category_name}: ${fm(b.spent)} of ${fm(b.amount)} spent, ${b.amount - b.spent >= 0 ? fm(b.amount - b.spent) + ' left' : fm(b.spent - b.amount) + ' over'}`).join('. ') + '.');
      } else {
        const [from, to, label] = periodRange(q.period);
        const qs = new URLSearchParams({ type: q.metric, from, to, limit: '5000' }); if (q.category) qs.set('category_id', q.category.id); if (q.account) qs.set('account_id', q.account.id);
        const r = await api('GET', '/transactions?' + qs);
        const by = {}; r.rows.filter(t => !q.account || t.account_id === q.account.id).forEach(t => { const c = t.account_currency || S.user.currency; by[c] = (by[c] || 0) + t.amount; });
        const list = Object.entries(by).filter(([c]) => !q.currency || c === q.currency).map(([c, v]) => fm(v, c));
        const verb = q.metric === 'income' ? 'received' : q.metric === 'transfer' ? 'transferred' : 'spent';
        const what = q.category ? ` on ${q.category.name}` : '';
        const n = r.rows.length;
        await say(list.length ? `You ${verb} ${joinAnd(list)}${q.metric === 'income' && q.category ? ` from ${q.category.name}` : what} ${label}, in ${n} transaction${n === 1 ? '' : 's'}.` : `You have not ${verb} anything${what} ${label}.`);
        if (n) chips([{ label: 'Show these transactions', act: () => { open = false; VoiceIO.stop(); closeModal(); openTx({ from, to, type: q.metric, category_id: q.category ? q.category.id : '' }); } }]);
      }
    } catch (e) { await say('Sorry, I could not look that up.'); }
    if (stillOpen()) { await say('Anything else?'); listenLoop(); }
  }
  function merge(p) {
    ['type', 'amount', 'currency', 'account', 'to_account', 'payee', 'date', 'note'].forEach(k => { if (p[k] != null && p[k] !== '') draft[k] = p[k]; });
    if (p.category) draft.category = p.category;
    if (draft.type === 'transfer') delete draft.category;
    if (draft.category && draft.type && draft.category.kind !== draft.type) delete draft.category;
  }
  async function handle(text, fromChip) {
    text = (text || '').trim(); if (!text || !stillOpen()) return;
    bubble('me', esc(text));
    const c = ctx();
    if (/^(no|nope|nothing|that'?s all|thats it|that is all|done|no thanks|wala na)\b\.?$/i.test(text) && !pending) { await say('Okay. Bye for now!'); open = false; VoiceIO.stop(); return setTimeout(closeModal, 600); }
    if (pending && pending !== 'confirm') {
      const a = voiceAnswer(pending, text, c, draft);
      if (a.cancel) { await say('Cancelled.'); open = false; return setTimeout(closeModal, 500); }
      if (!a.unknown) {
        if (pending === 'type') draft.type = a.value;
        if (pending === 'amount') { draft.amount = a.value; if (a.currency) draft.currency = a.currency; }
        if (pending === 'account') draft.account = a.value;
        if (pending === 'to_account') draft.to_account = a.value;
        if (pending === 'category') draft.category = a.value || null;
        return next();
      }
      const p = voiceParse(text, c);
      if (p.intent === 'question') return answer(p);
      if (p.intent === 'record' && (p.amount || p.account || p.category)) { merge(p); return next(); }
      await say("Sorry, I didn't catch that."); return next();
    }
    if (pending === 'confirm') {
      const a = voiceAnswer('confirm', text, c, draft);
      if (a.yes) return save();
      if (a.cancel) { await say('Okay, I did not save it.'); open = false; return setTimeout(closeModal, 600); }
      if (a.form) return toForm();
      if (a.no) { chips([]); await say('What should I change? You can say the amount, account, category or date.'); return listenLoop(); }
      if (a.fix) { Object.assign(draft, a.fix); if (a.fix.type) { delete draft.category; if (a.fix.type !== 'transfer') delete draft.to_account; } return next(); }
      await say("Sorry, I didn't understand. Say yes to save, or tell me what to change."); return listenLoop();
    }
    const p = voiceParse(text, c);
    if (p.intent === 'cancel') { open = false; VoiceIO.stop(); return closeModal(); }
    if (p.intent === 'question') return answer(p);
    if (!p.type && !p.amount && !p.category) { await say("Sorry, I didn't get that. Try something like: spent 45 riyals on groceries."); return listenLoop(); }
    merge(p);
    return next();
  }
  // wire controls
  const inp = document.getElementById('va-in');
  const sendTyped = () => { const v = inp.value; inp.value = ''; VoiceIO.stop(); busy = false; handle(v); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendTyped(); } });
  document.getElementById('va-send').onclick = sendTyped;
  document.getElementById('va-mic').onclick = () => { if (!VoiceIO.canListen()) { bubble('bot warn', 'Voice input is not available here. Type instead — I understand the same sentences.'); return; } if (busy) { VoiceIO.stop(); busy = false; auto = false; document.getElementById('va-mic').classList.remove('on'); status(''); return; } VoiceIO.hush(); auto = true; quiet = 0; listenLoop(); };
  document.getElementById('va-lang').onchange = e => { try { localStorage.setItem('md-voice-lang', e.target.value); } catch {} };
  document.getElementById('va-talk').onchange = e => { try { localStorage.setItem('md-voice-talk', e.target.checked ? 'on' : 'off'); } catch {} if (!e.target.checked) VoiceIO.hush(); };
  if (!VoiceIO.canListen()) status('Voice input is not available in this browser — type instead.');
  chips(examples.map(e => ({ label: e })));
  await say(auto ? 'Hi! What would you like to record?' : 'Hi! Tell me what to record, or ask me a question.',
    `<b>Hi! What would you like to record?</b><div class="faint" style="font-size:13px;margin-top:4px">Say it in one sentence — amount, what it was for, the shop and the account. I'll ask for anything missing. You can also ask things like “How much did I spend on groceries this month?”</div>`);
  listenLoop();
}

// ---- iPhone / iPad support ----
const IS_IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
if (IS_IOS) document.documentElement.classList.add('ios');
const IS_STANDALONE = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
// ask the browser to keep the on-device data (Safari can otherwise clear website data that is not used for a while)
if (window.MD_OFFLINE && !window.MD_NATIVE && navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => p || navigator.storage.persist()).catch(() => {});
function iosInstallHint() {
  if (!IS_IOS || IS_STANDALONE || window.MD_NATIVE || window.MD_DEMO || !window.MD_OFFLINE) return '';
  try { if (localStorage.getItem('md-ios-hint') === 'off') return ''; } catch {}
  return `<div class="card ios-hint" id="ios-hint"><div class="row" style="gap:12px;align-items:flex-start"><img src="icons/apple-touch-icon.png" alt="" width="44" height="44" style="border-radius:11px;flex:none">
    <div class="grow"><strong>Install MoneyDesk on your iPhone</strong><div class="muted" style="font-size:13.5px;margin-top:3px">Tap <b>Share</b> <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:-2px"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg> in Safari, then <b>Add to Home Screen</b>. It then opens full-screen, works offline and keeps your data on this iPhone.</div></div>
    <button class="btn sm ghost" id="ios-hint-x" aria-label="Hide">✕</button></div></div>`;
}
document.addEventListener('click', e => { if (e.target.closest('#ios-hint-x')) { try { localStorage.setItem('md-ios-hint', 'off'); } catch {} document.getElementById('ios-hint')?.remove(); } });
const downloadFile = guard(async (url, name) => { const res = await api('GET', url, undefined, true); if (!res.ok) throw new Error('Download failed'); saveBlob(await res.blob(), name); });

// ================= router =================
async function route() {
  const name = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('?')[0];
  if (!S.token) return renderAuth(name === 'register' ? 'register' : 'login');
  if (S.addingProfile) return;
  if (name === 'login' || name === 'register') { location.hash = '#/dashboard'; return; }
  const view = views[name] ? name : 'dashboard';
  const navKey = view === 'plan-report' ? 'plan' : view;
  if (view !== 'transactions') S.txBack = null;
  destroyCharts(); closeModal();
  renderShell(navKey);
  paintBadge();
  const el = $('#view');
  try { await views[view](el); } catch (e) { el.innerHTML = `<div class="card">${emptyState('⚠️', esc(e.message), '<button class="btn" onclick="location.reload()">Retry</button>')}</div>`; }
  window.scrollTo(0, 0);
}
function render() { route(); }
window.addEventListener('hashchange', route);
if (S.token && S.user && !getProfiles().some(p => p.id === S.user.id)) rememberProfile(S.token, S.user);
async function demoBoot() {
  // Live demo: build a sample household on first open (data stays in this browser)
  $('#app').innerHTML = `<div class="empty" style="padding-top:30vh"><div class="big"><span class="empty-ic">${svgIcon('sparkles', 28, 1.7)}</span></div><div style="font-weight:600;font-size:17px;color:var(--text)">Preparing the MoneyDesk 360 demo…</div><div>Creating sample accounts, bills, goals and a second user</div></div>`;
  const reg = async (name, email, currency) => { try { return await api('POST', '/auth/register', { name, email, password: 'demo1234', currency }, { token: 'none' }); } catch { return api('POST', '/auth/login', { email, password: 'demo1234' }, { token: 'none' }); } };
  const ana = await reg('Ana Santos', 'ana@demo.moneydesk360.app', 'PHP'); saveSession(ana); await api('POST', '/demo');
  const me = await reg('Marlon Santos', 'marlon@demo.moneydesk360.app', 'SAR'); saveSession(me); await api('POST', '/demo');
  const usd = await api('POST', '/accounts', { name: 'USD Savings', type: 'savings', opening_balance: 2500, currency: 'USD', color: '#2563eb' });
  const php = await api('POST', '/accounts', { name: 'GCash (Philippines)', type: 'wallet', opening_balance: 4200, currency: 'PHP', color: '#0891b2' });
  const bank = (await api('GET', '/accounts')).find(a => a.name === 'Main Bank Account');
  if (bank) await api('POST', '/transactions', { type: 'transfer', amount: 1500, account_id: bank.id, to_account_id: php.id, payee: 'Send money home', date: today() });
  await api('POST', '/transactions', { type: 'expense', amount: 45, account_id: usd.id, payee: 'Online course (USD)', date: today() });
  localStorage.setItem('md-last-email', 'marlon@demo.moneydesk360.app');
  location.hash = '#/dashboard'; route(); setTimeout(pollNotifications, 800);
}
if (window.MD_DEMO) { window.confirm = () => true; window.alert = () => {}; }
if (window.MD_DEMO && !S.token && location.hash !== '#/register') demoBoot().catch(e => { console.error(e); route(); }); else route();
if (S.token) {
  pollNotifications();
  try { const tz = Intl.DateTimeFormat().resolvedOptions().timeZone; if (tz && S.user && S.user.tz !== tz) api('PUT', '/me', { tz }).then(u => { S.user = u; localStorage.setItem('md-user', JSON.stringify(u)); }).catch(() => {}); } catch {}
}

if ((window.MD_NATIVE || (location.hostname === 'localhost' && !location.port)) && 'serviceWorker' in navigator) {
  // the Android app loads its files from the APK – an old offline cache would serve outdated code after updates
  navigator.serviceWorker.getRegistrations().then(regs => {
    if (!regs.length) return;
    Promise.all(regs.map(r => r.unregister())).then(() => (window.caches ? caches.keys().then(k => Promise.all(k.map(x => caches.delete(x)))) : null))
      .then(() => { if (!sessionStorage.getItem('md-sw-cleared')) { sessionStorage.setItem('md-sw-cleared', '1'); location.reload(); } });
  }).catch(() => {});
} else if ('serviceWorker' in navigator && !(location.hostname === 'localhost' && !location.port) && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
})();
