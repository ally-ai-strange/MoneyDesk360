const os = require('os');
const { start } = require('./app');

const port = Number(process.env.PORT) || 4360;
start({ port }).then(({ port }) => {
  const lan = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
  console.log('\n  MoneyDesk 360 is running');
  console.log(`  ➜ This computer:  http://localhost:${port}`);
  lan.forEach(ip => console.log(`  ➜ Phone (same Wi-Fi): http://${ip}:${port}`));
  console.log('\n  Press Ctrl+C to stop.\n');
}).catch(err => { console.error('Failed to start:', err.message); process.exit(1); });

const shutdown = () => { require('./db').persistNow(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
