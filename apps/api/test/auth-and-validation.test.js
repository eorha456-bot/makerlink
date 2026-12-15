const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.APP_SESSION_SECRET = 'test-session-secret-0123456789abcdef';

const { createSessionToken, verifySessionToken } = require('../src/modules/auth/auth.service');
const { readCookie } = require('../src/modules/auth/session.middleware');
const { fail, textField } = require('../src/shared/requestValidation');
const { createEventGuard } = require('../src/shared/eventRateLimit');
const { resolveSslOption, buildPoolConfig } = require('../src/config/mysql.pool');
const { applyPlatformDefaults } = require('../src/server');

test('session token signing and verification handles valid, tampered, malformed, and expired tokens', () => {
  const token = createSessionToken({ id: 42 });
  const verified = verifySessionToken(token);
  assert.equal(verified?.userId, 42);

  // Tampered payload
  const [payload, sig] = token.split('.');
  const forgedPayload = Buffer.from(JSON.stringify({ userId: 99, issuedAt: Date.now() })).toString('base64url');
  assert.equal(verifySessionToken(`${forgedPayload}.${sig}`), null);

  // Tampered signature
  const badSig = sig.slice(0, -1) + (sig.endsWith('a') ? 'b' : 'a');
  assert.equal(verifySessionToken(`${payload}.${badSig}`), null);

  // Malformed tokens
  assert.equal(verifySessionToken(undefined), null);
  assert.equal(verifySessionToken('invalid-token'), null);

  // Expired (> 8 hours)
  const expiredPayload = Buffer.from(JSON.stringify({ userId: 42, issuedAt: Date.now() - 28800001 })).toString('base64url');
  const expiredSig = crypto.createHmac('sha256', process.env.APP_SESSION_SECRET).update(expiredPayload).digest('base64url');
  assert.equal(verifySessionToken(`${expiredPayload}.${expiredSig}`), null);
});

test('readCookie enforces exact cookie name boundaries', () => {
  assert.equal(readCookie({ headers: {} }, 'makerlink_session'), undefined);
  assert.equal(readCookie({ headers: { cookie: 'fake_makerlink_session=evil' } }, 'makerlink_session'), undefined);
  assert.equal(
    readCookie({ headers: { cookie: 'fake_makerlink_session=evil; makerlink_session=real123; other=1' } }, 'makerlink_session'),
    'real123'
  );
  assert.equal(readCookie({ headers: { cookie: 'makerlink_oauth_state=abc999' } }, 'makerlink_oauth_state'), 'abc999');
});

test('requestValidation trims text, enforces required/max limits, and attaches publicStatus', () => {
  assert.equal(textField('  메이커링크  ', 20, '회사명'), '메이커링크');
  assert.equal(textField('', 20, '지역', false), '');
  assert.equal(textField(null, 20, '지역', false), '');
  assert.throws(() => textField('   ', 20, '회사명'), err => err.publicStatus === 400);
  assert.throws(() => textField('abcdef', 5, '회사명'), err => err.publicStatus === 400);
  assert.throws(() => fail(409, '중복 오류'), err => err.publicStatus === 409 && err.message === '중복 오류');
});

test('eventRateLimit deduplicates within cooldown and enforces window rate limit', () => {
  const guard = createEventGuard({ maxPerWindow: 4, windowMs: 10000, viewCooldownMs: 5000, clickCooldownMs: 2000 });
  assert.equal(guard.check('u:1', '10', 'VIEW', 1000), 'ALLOW');
  assert.equal(guard.check('u:1', '10', 'VIEW', 3000), 'DUPLICATE');
  assert.equal(guard.check('u:1', '10', 'CONTACT_CLICK', 3500), 'ALLOW');
  assert.equal(guard.check('u:1', '10', 'VIEW', 6500), 'ALLOW');
  // 5th call within 10s window exceeds maxPerWindow=4
  assert.equal(guard.check('u:1', '11', 'VIEW', 7000), 'RATE_LIMITED');
  // After window slides past first timestamps
  assert.equal(guard.check('u:1', '11', 'VIEW', 12000), 'ALLOW');
});

test('resolveSslOption and buildPoolConfig enable TLS 1.2+ for TiDB Cloud while preserving local MySQL', () => {
  assert.equal(resolveSslOption({ MYSQL_HOST: 'localhost' }), undefined);
  assert.equal(resolveSslOption({ MYSQL_HOST: 'mysql.railway.internal' }), undefined);

  const tidbSsl = resolveSslOption({ MYSQL_HOST: 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com' });
  assert.deepEqual(tidbSsl, { minVersion: 'TLSv1.2', rejectUnauthorized: true });

  assert.equal(resolveSslOption({ MYSQL_HOST: 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com', MYSQL_SSL: 'false' }), undefined);

  const explicitSsl = resolveSslOption({ MYSQL_HOST: 'db.example.com', MYSQL_SSL: 'true', MYSQL_SSL_REJECT_UNAUTHORIZED: 'false' });
  assert.deepEqual(explicitSsl, { minVersion: 'TLSv1.2', rejectUnauthorized: false });

  const poolCfg = buildPoolConfig({ MYSQL_HOST: 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com', MYSQL_PORT: '4000' });
  assert.equal(poolCfg.port, 4000);
  assert.equal(poolCfg.enableKeepAlive, true);
  assert.equal(poolCfg.ssl.minVersion, 'TLSv1.2');
});

test('applyPlatformDefaults detects Render and Railway public URLs without overriding explicit WEB_ORIGIN', () => {
  const renderEnv = { NODE_ENV: 'production', RENDER_EXTERNAL_URL: 'https://makerlink.onrender.com/' };
  applyPlatformDefaults(renderEnv);
  assert.equal(renderEnv.WEB_ORIGIN, 'https://makerlink.onrender.com');
  assert.equal(renderEnv.KAKAO_REDIRECT_URI, 'https://makerlink.onrender.com/api/auth/kakao/callback');

  const railwayEnv = { NODE_ENV: 'production', RAILWAY_PUBLIC_DOMAIN: 'makerlink.up.railway.app' };
  applyPlatformDefaults(railwayEnv);
  assert.equal(railwayEnv.WEB_ORIGIN, 'https://makerlink.up.railway.app');
  assert.equal(railwayEnv.KAKAO_REDIRECT_URI, 'https://makerlink.up.railway.app/api/auth/kakao/callback');

  const explicitEnv = { NODE_ENV: 'production', WEB_ORIGIN: 'https://custom.example.com', RENDER_EXTERNAL_URL: 'https://makerlink.onrender.com' };
  applyPlatformDefaults(explicitEnv);
  assert.equal(explicitEnv.WEB_ORIGIN, 'https://custom.example.com');
  assert.equal(explicitEnv.KAKAO_REDIRECT_URI, 'https://custom.example.com/api/auth/kakao/callback');
});
