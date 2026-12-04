const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');

process.env.APP_SESSION_SECRET = 'test-session-secret-0123456789abcdef';

const { createSessionToken, verifySessionToken } = require('../src/modules/auth/auth.service');
const { readCookie } = require('../src/modules/auth/session.middleware');
const { fail, textField } = require('../src/shared/requestValidation');
const { createEventGuard } = require('../src/shared/eventRateLimit');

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
