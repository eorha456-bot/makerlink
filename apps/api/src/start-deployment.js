const fs = require('node:fs/promises');
const path = require('node:path');
const { app } = require('./server');
const { mysqlPool } = require('./config/mysql.pool');
const { bootstrapDatabase } = require('./config/database-bootstrap');
const { seedDemoData } = require('./modules/demo/demo-seed');

async function start() {
  const demoEnabled = process.env.ENABLE_DEMO_LOGIN === 'true';
  const required = ['MYSQL_HOST', 'MYSQL_PORT', 'MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD', 'APP_SESSION_SECRET'];
  if (!demoEnabled) required.push('KAKAO_REST_API_KEY', 'KAKAO_CLIENT_SECRET');
  const missing = required.filter(name => !process.env[name]);
  if (missing.length) throw new Error('Missing variables: ' + missing.join(', '));
  if (demoEnabled && (!process.env.KAKAO_REST_API_KEY || !process.env.KAKAO_CLIENT_SECRET)) {
    console.warn('Kakao OAuth variables are not set; starting with demo login enabled.');
  }
  await fs.access(path.resolve(__dirname, '../../web/dist/index.html'));
  await bootstrapDatabase(mysqlPool);
  if (demoEnabled) {
    await seedDemoData(mysqlPool);
  }
  const server = app.listen(Number(process.env.PORT || 4000), '0.0.0.0', () => console.log('MakerLink is ready'));
  let shuttingDown = false;
  function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}; shutting down gracefully.`);
    server.close(async () => {
      try { await mysqlPool.end(); } catch {}
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
start().catch(async error => {
  console.error('MakerLink startup failed:', error.code || error.message);
  await mysqlPool.end();
  process.exitCode = 1;
});
