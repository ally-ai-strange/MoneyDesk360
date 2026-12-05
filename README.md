# MoneyDesk 360

A full-stack, integrated money management app that runs on **desktop (Windows / macOS / Linux)** and **mobile (Android & iPhone, as an installable app)** from one codebase.

## Features

| Module | What it does |
|---|---|
| **Dashboard** | Net worth, monthly income / expenses / savings rate, 6-month cash-flow chart, spending by category, budget progress, upcoming bills, goals, recent activity, month switcher |
| **Accounts** | Bank, cash, savings, credit cards (with limit usage), e-wallets, investments. Live balances, archive without losing history |
| **Transactions** | Income, expense and transfers between accounts. Search, filter by date / type / account / category, quick ranges, tags, notes, grouped by day |
| **Budgets** | Monthly limit per category, % used vs % of month passed, "per day left" guidance, over-budget warnings |
| **Bills & Payments** | Weekly → yearly bills, per-bill reminder lead time, auto-pay, skip a cycle, payment history per bill, bills calendar, overdue / due-this-week / paid-this-month summary |
| **Notifications & Reminders** | Notification centre with unread badge; bill reminders (X days before, day before, due day), overdue alerts every 3 days, auto-pay confirmations, budget warnings, low balance, large expenses, goal & debt due dates. Delivered in-app, as Windows/Mac desktop notifications, phone push and email |
| **Savings Goals** | Target, deadline, monthly amount needed, add / withdraw money (optionally recorded against an account) |
| **Debts & Loans** | What you owe and what others owe you, repayments, interest rate, due dates |
| **Financial Plan (Advanced & Master)** | Financial health score (0–100) across savings rate, emergency fund, debt load, budget control and retirement readiness · 8-step master roadmap with your current focus · monthly allocation plan for your surplus · goals feasibility · 50/30/20 (or custom) budget planner with category classification and one-click suggested budgets · debt payoff simulator (avalanche vs snowball vs minimums, payoff order & dates, interest saved) · retirement & FI planner (FI number, required monthly investing, portfolio-by-age chart, what-if retire ages) · net worth forecast with conservative/base/optimistic scenarios · Zakat calculator (gold/silver nisab, auto-filled assets, reminders on your hawl date) · printable Master Plan report (PDF) |
| **Reports** | Any date range: income vs expenses by month, category breakdowns, top payees, monthly table, CSV export |
| **Data** | CSV import (auto-creates accounts & categories), CSV export, full JSON backup & restore, sample data |
| **General** | Multi-user sign-in (JWT, bcrypt-hashed passwords), 23 currencies (default SAR), light & dark theme, works offline-first shell |

## Tech stack

- **Backend:** Node.js + Express REST API, SQLite (via `sql.js`, pure WebAssembly — no Visual Studio / build tools needed on Windows)
- **Front end:** Vanilla JavaScript single-page app, Chart.js, responsive CSS (sidebar on desktop, bottom tab bar + bottom-sheet forms on phones)
- **Mobile:** Progressive Web App (manifest + service worker) — "Add to Home Screen" installs it like a native app
- **Desktop:** Electron wrapper with the server built in; `electron-builder` makes a Windows installer (.exe)

```
moneydesk360/
├─ server/        index.js (start), app.js (API), db.js (SQLite)
├─ public/        index.html, css/, js/app.js, sw.js, manifest, icons/
├─ electron/      main.js (desktop app)
├─ start-windows.bat
└─ package.json
```

## 1. Run it (any computer)

Requires **Node.js 18+** (https://nodejs.org — choose the LTS installer).

**Windows:** double-click `start-windows.bat`.
**Any OS:**
```bash
npm install
npm start
```
Open **http://localhost:4360**, create an account, and click **Load sample data** to explore.

Your data is saved in `data/moneydesk.sqlite`.

## 2. Desktop app

```bash
npm install            # installs Electron too
npm run desktop        # opens MoneyDesk 360 in its own window
npm run dist:win       # builds an installer in dist/  (MoneyDesk 360 Setup 1.0.0.exe)
```
The desktop app stores data in your user profile (`File → Open data folder`).

## 3. Phone

**Same Wi-Fi (quickest):** while the server or desktop app is running, the console (or `Phone → Use on my phone…` in the desktop app) shows an address like `http://192.168.1.20:4360`. Open it in your phone's browser and sign in with the same account — the phone and PC share the same data.

**Install as an app on the home screen:** browsers only allow installing from a secure (**https**) address. Host the server online (see below), open it on your phone, then:
- Android (Chrome): menu ⋮ → **Install app**
- iPhone (Safari): Share → **Add to Home Screen**

## 3b. Android app – fully offline (no PC or server needed)

The `mobile/` folder turns MoneyDesk 360 into a standalone Android app: the complete API and SQLite database run **inside the app**, and data is stored only on the phone.

- **Easiest:** push this project to GitHub. The workflow in `.github/workflows/android.yml` builds `MoneyDesk360.apk` automatically and publishes it under **Releases**. Open that page on your phone, download the APK, and install it (allow "Install unknown apps" when asked).
- **Build yourself** (needs Android Studio / Android SDK + Java 21): `npm install`, then `npm run android:apk`. The APK is in `android/app/build/outputs/apk/release/`.
- Bill, overdue and Zakat reminders are scheduled as **native Android notifications** and arrive even when the app is closed.
- Backups, CSV and the Master Plan report open the Android share sheet (save to Files, Drive, WhatsApp…).
- Move data between PC and phone with **Settings → Backup (JSON)** on one device and **Restore** on the other.
- The APK is signed with `android/app/moneydesk.keystore` so updates install over the old version and keep your data. Use your own private key before publishing to Google Play.

**Offline web version:** `npm run build:mobile` creates `www/`, which can be hosted on any https static host (GitHub Pages is set up in the workflow). Open it in Chrome on Android → **Install app**; it then works offline.

## 4. Put it online (access from anywhere)

Any Node host works (Render, Railway, Fly.io, a VPS…):
- Start command: `npm start`
- Set environment variables: `PORT` (usually provided by the host), `JWT_SECRET` (any long random text), `MONEYDESK_DATA` (a persistent disk path, e.g. `/var/data`)
- Make sure the data folder is on a **persistent disk**, otherwise data is lost on redeploy.

## Notifications & reminders

- The server checks for reminders **every 10 minutes** (and immediately after you change a bill, budget, goal or debt), using your device's time zone. Reminders start from the hour set in *Settings → Notifications* (default 09:00).
- Each reminder is sent once (no duplicates). Overdue bills repeat every 3 days until you tap **Mark paid** or **Skip cycle**.
- **Auto-pay bills** are recorded automatically on their due date from the chosen account.
- **Desktop app:** closing the window keeps MoneyDesk 360 running in the system tray so Windows notifications keep arriving. Use the tray menu → *Start with Windows* to launch it at login, and *Quit* to exit fully.
- **Phone push:** open the hosted (https) app on your phone → *Settings → Notifications → Enable on this device*. On iPhone, add it to the Home Screen first (iOS 16.4+).
- **Email (optional):** set these environment variables before starting the server: `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, optional `SMTP_SECURE=true`. Then tick *Email* in notification settings.
- `REMINDER_INTERVAL_MIN` changes how often checks run (default 10).

## CSV import format

```csv
date,type,amount,account,category,payee,note,tags
2026-12-01,expense,245.50,Main Bank Account,Groceries,Panda,,weekly
2026-12-01,income,14500,Main Bank Account,Salary,Employer,,
```
Only `date` and `amount` are required. Without a `type`, negative amounts become expenses and positive amounts become income.

## API (for integrations)

All endpoints are under `/api` and need `Authorization: Bearer <token>` (from `/api/auth/login`).

`POST /auth/register` · `POST /auth/login` · `GET|PUT /me` ·
`/accounts` · `/categories` · `/transactions` · `/budgets?month=YYYY-MM` · `/bills` (+ `POST /bills/:id/pay`, `POST /bills/:id/skip`, `GET /bills/:id/payments`, `GET /bill-payments`) · `/notifications` (+ `/summary`, `/:id/read`, `/read-all`, `/check`, `/test`) · `GET|PUT /notification-settings` · `POST /push/subscribe` · `/goals` (+ `POST /goals/:id/contribute`) · `/debts` (+ `POST /debts/:id/payment`) ·
`GET /dashboard?month=` · `GET /reports?from=&to=` · `GET /export/transactions.csv` · `POST /import/transactions` · `GET /backup` · `POST /restore` · `POST /demo`
