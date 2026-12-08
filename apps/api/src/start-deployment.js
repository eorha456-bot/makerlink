const fs = require('node:fs/promises');
const path = require('node:path');
const { app } = require('./server');
const { mysqlPool } = require('./config/mysql.pool');
const { bootstrapDatabase } = require('./config/database-bootstrap');
const { seedDemoData } = require('./modules/demo/demo-seed');

async function start() {
  const required = ['MYSQL_HOST', 'MYSQL_PORT', 'MYSQL_DATABASE', 'MYSQL_USER', 'MYSQL_PASSWORD',
    'APP_SESSION_SECRET', 'KAKAO_REST_API_KEY', 'KAKAO_CLIENT_SECRET'];
  const missing = required.filter(name => !process.env[name]);
  if (missing.length) throw new Error('Missing variables: ' + missing.join(', '));
  await fs.access(path.resolve(__dirname, '../../web/dist/index.html'));
  await bootstrapDatabase(mysqlPool);
  if (process.env.ENABLE_DEMO_LOGIN === 'true') {
    await seedDemoData(mysqlPool);
  }
  app.listen(Number(process.env.PORT || 4000), '0.0.0.0', () => console.log('MakerLink is ready'));
}
start().catch(async error => {
  console.error('MakerLink startup failed:', error.code || error.message);
  await mysqlPool.end();
  process.exitCode = 1;
});
