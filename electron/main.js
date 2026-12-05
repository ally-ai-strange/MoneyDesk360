// MoneyDesk 360 – desktop app. Runs the full server inside the app and opens it in a native window.
const { app, BrowserWindow, Menu, shell, dialog, Tray, Notification, nativeImage } = require('electron');
const path = require('path');
const os = require('os');

let win, port, tray, quitting = false;
const ICON = path.join(__dirname, '..', 'public', 'icons', 'icon-512.png');
if (process.platform === 'win32') app.setAppUserModelId('com.moneydesk360.app');

if (!app.requestSingleInstanceLock()) app.quit();
function showWindow(hash) {
  if (!win) return;
  if (hash) win.loadURL(`http://127.0.0.1:${port}/#/${hash}`);
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
}
app.on('second-instance', () => showWindow());

async function boot() {
  process.env.MONEYDESK_DATA = path.join(app.getPath('userData'), 'data');
  const { start, notify } = require('../server/app');
  // Try the standard port (so phones on the same Wi-Fi can use the same address); fall back to any free port.
  try { ({ port } = await start({ port: 4360, host: '0.0.0.0' })); }
  catch { ({ port } = await start({ port: 0, host: '127.0.0.1' })); }

  win = new BrowserWindow({
    width: 1360, height: 880, minWidth: 380, minHeight: 600,
    title: 'MoneyDesk 360', backgroundColor: '#0f766e',
    icon: ICON,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadURL(`http://127.0.0.1:${port}/#/dashboard`);
  // Close = hide to tray, so bill reminders keep arriving
  win.on('close', e => {
    if (quitting) return;
    e.preventDefault(); win.hide();
    if (!app._trayHintShown && Notification.isSupported()) { app._trayHintShown = true; new Notification({ title: 'MoneyDesk 360 is still running', body: 'Reminders will keep coming. Right-click the tray icon to quit.', icon: ICON }).show(); }
  });

  // Native desktop notifications for every new reminder / alert
  notify.events.on('created', ({ notification: n, desktop }) => {
    if (!desktop || !Notification.isSupported()) return;
    const toast = new Notification({ title: n.title, body: n.body || '', icon: ICON, urgency: n.severity === 'danger' ? 'critical' : 'normal', timeoutType: n.severity === 'danger' ? 'never' : 'default' });
    toast.on('click', () => showWindow(n.link || 'notifications'));
    toast.show();
    updateTray();
  });

  // System tray
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip('MoneyDesk 360');
  tray.on('click', () => showWindow());
  const updateTray = () => tray && tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open MoneyDesk 360', click: () => showWindow() },
    { label: 'Bills & Payments', click: () => showWindow('bills') },
    { label: 'Notifications', click: () => showWindow('notifications') },
    { label: 'Check reminders now', click: () => notify.checkAll() },
    { type: 'separator' },
    { label: 'Start with Windows / at login', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: i => app.setLoginItemSettings({ openAtLogin: i.checked, args: ['--hidden'] }) },
    { type: 'separator' },
    { label: 'Quit', click: () => { quitting = true; app.quit(); } }
  ]));
  updateTray();
  if (process.argv.includes('--hidden')) win.hide();

  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });

  const lanUrls = () => Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => `http://${i.address}:${port}`);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Open data folder', click: () => shell.openPath(process.env.MONEYDESK_DATA) },
      { type: 'separator' }, { label: 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => { quitting = true; app.quit(); } }] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { type: 'separator' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'toggleDevTools' }] },
    { label: 'Phone', submenu: [{ label: 'Use on my phone…', click: () => {
      const urls = lanUrls();
      dialog.showMessageBox(win, { type: 'info', title: 'Use MoneyDesk 360 on your phone',
        message: urls.length && port === 4360 ? 'Connect your phone to the same Wi-Fi, then open:' : 'Phone access is not available right now.',
        detail: urls.length && port === 4360 ? urls.join('\n') + '\n\nSign in with the same account to see the same data. Keep this app open while using your phone.' : 'Port 4360 is busy or this computer is not on a network. Close other copies of MoneyDesk and restart.' });
    } }] },
    { role: 'help', submenu: [{ label: 'About MoneyDesk 360', click: () => dialog.showMessageBox(win, { title: 'MoneyDesk 360', message: `MoneyDesk 360 v${app.getVersion()}`, detail: `Your data is stored in:\n${process.env.MONEYDESK_DATA}` }) }] }
  ]));
}

app.whenReady().then(boot).catch(err => { dialog.showErrorBox('MoneyDesk 360 failed to start', String(err && err.stack || err)); app.quit(); });
app.on('window-all-closed', () => { /* keep running in the tray */ });
app.on('activate', () => showWindow());
app.on('before-quit', () => { quitting = true; try { require('../server/db').persistNow(); } catch {} });
