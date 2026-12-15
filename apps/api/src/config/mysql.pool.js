const fs = require('node:fs');
const mysql = require('mysql2/promise');

function resolveSslOption(env = process.env) {
  const raw = (env.MYSQL_SSL || '').trim().toLowerCase();
  if (['false', '0', 'off', 'disable'].includes(raw)) return undefined;
  const host = (env.MYSQL_HOST || '').trim().toLowerCase();
  const enabled = ['true', '1', 'on', 'require', 'required'].includes(raw) || host.endsWith('.tidbcloud.com');
  if (!enabled) return undefined;
  const ssl = {
    minVersion: 'TLSv1.2',
    rejectUnauthorized: (env.MYSQL_SSL_REJECT_UNAUTHORIZED || '').trim().toLowerCase() !== 'false'
  };
  if (env.MYSQL_SSL_CA) {
    ssl.ca = env.MYSQL_SSL_CA.includes('-----BEGIN')
      ? env.MYSQL_SSL_CA.replace(/\\n/g, '\n')
      : fs.readFileSync(env.MYSQL_SSL_CA, 'utf8');
  }
  return ssl;
}

function buildPoolConfig(env = process.env) {
  const config = {
    host: env.MYSQL_HOST,
    port: Number(env.MYSQL_PORT || 3306),
    user: env.MYSQL_USER,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
    waitForConnections: true,
    connectionLimit: Math.max(1, Number(env.MYSQL_CONNECTION_LIMIT) || 10),
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000
  };
  const ssl = resolveSslOption(env);
  if (ssl) config.ssl = ssl;
  return config;
}

const mysqlPool = mysql.createPool(buildPoolConfig());

module.exports = { mysqlPool, resolveSslOption, buildPoolConfig };
