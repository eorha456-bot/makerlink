const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.APP_SESSION_SECRET = 'test-session-secret-0123456789abcdef';
process.env.WEB_ORIGIN = 'http://localhost:5173';
process.env.KAKAO_REST_API_KEY = 'dummy-key';
process.env.KAKAO_CLIENT_SECRET = 'dummy-secret';
process.env.KAKAO_REDIRECT_URI = 'http://localhost:4000/api/auth/kakao/callback';
delete process.env.ENABLE_DEMO_LOGIN;

const { mysqlPool } = require('../src/config/mysql.pool');
const { createSessionToken } = require('../src/modules/auth/auth.service');
const { ensureSchemaUpToDate } = require('../src/config/database-bootstrap');
const { eventGuard } = require('../src/modules/posts/posts.router');
const { app } = require('../src/server');

let server;
let baseUrl;
let queryQueue = [];
let executedSql = [];
let lastTxState = null;

function setMockResponses(responses) {
  queryQueue = [...responses];
  executedSql = [];
  lastTxState = null;
}

function nextMockResult(sql, params) {
  executedSql.push({ sql, params });
  if (!queryQueue.length) throw new Error(`Unexpected SQL call: ${sql}`);
  const next = queryQueue.shift();
  return typeof next === 'function' ? next(sql, params) : next;
}

mysqlPool.execute = async (sql, params) => nextMockResult(sql, params);
mysqlPool.query = async (sql, params) => nextMockResult(sql, params);
mysqlPool.getConnection = async () => {
  const tx = { begun: false, committed: false, rolledBack: false, released: false };
  lastTxState = tx;
  return {
    async beginTransaction() { tx.begun = true; },
    async execute(sql, params) { return nextMockResult(sql, params); },
    async commit() { tx.committed = true; },
    async rollback() { tx.rolledBack = true; },
    release() { tx.released = true; }
  };
};

test.before(async () => {
  await new Promise(resolve => {
    server = app.listen(0, '127.0.0.1', () => {
      baseUrl = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});

test.after(async () => {
  await new Promise(resolve => server.close(resolve));
});

test.beforeEach(() => {
  eventGuard.reset();
  delete process.env.ENABLE_DEMO_LOGIN;
});

async function api(path, { method = 'GET', body, cookie } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  const response = await fetch(baseUrl + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const text = await response.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  return { status: response.status, json, headers: response.headers };
}

test('GET /api/health and unknown route 404', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.status, 'ok');

  const missing = await api('/api/does-not-exist');
  assert.equal(missing.status, 404);
});

test('GET /api/auth/session enforces exact cookie boundary and POST /logout clears session', async () => {
  const token = createSessionToken({ id: 7 });
  const forged = await api('/api/auth/session', { cookie: `evil_makerlink_session=${token}` });
  assert.equal(forged.status, 401);

  const valid = await api('/api/auth/session', { cookie: `makerlink_session=${token}` });
  assert.equal(valid.status, 200);
  assert.equal(valid.json.userId, 7);

  const logout = await api('/api/auth/logout', { method: 'POST', cookie: `makerlink_session=${token}` });
  assert.equal(logout.status, 204);
  assert.match(logout.headers.get('set-cookie') || '', /makerlink_session=;/);
});

test('Demo login is opt-in via ENABLE_DEMO_LOGIN, handles TiDB-style insertId=0 upserts, and reflects Kakao config', async () => {
  const cfgOff = await api('/api/auth/config');
  assert.equal(cfgOff.status, 200);
  assert.equal(cfgOff.json.demoLoginEnabled, false);
  assert.equal(cfgOff.json.kakaoLoginEnabled, true);

  const savedKakaoKey = process.env.KAKAO_REST_API_KEY;
  delete process.env.KAKAO_REST_API_KEY;
  try {
    const cfgNoKakao = await api('/api/auth/config');
    assert.equal(cfgNoKakao.json.kakaoLoginEnabled, false);
    const kakaoUnavailable = await api('/api/auth/kakao');
    assert.equal(kakaoUnavailable.status, 503);
  } finally {
    process.env.KAKAO_REST_API_KEY = savedKakaoKey;
  }

  const disabled = await api('/api/auth/demo', { method: 'POST', body: { role: 'buyer' } });
  assert.equal(disabled.status, 404);

  process.env.ENABLE_DEMO_LOGIN = 'true';
  const cfgOn = await api('/api/auth/config');
  assert.equal(cfgOn.json.demoLoginEnabled, true);

  const invalidRole = await api('/api/auth/demo', { method: 'POST', body: { role: 'admin' } });
  assert.equal(invalidRole.status, 400);

  // Mock idempotent seedDemoData with insertId=0 (TiDB update behavior) + explicit SELECT id lookups
  setMockResponses([
    [{ insertId: 0 }], [[{ id: 101 }]], [{ insertId: 0 }], [[{ id: 201 }]],
    [{ insertId: 0 }], [[{ id: 102 }]], [{ insertId: 0 }], [[{ id: 202 }]],
    [{ insertId: 0 }], [[{ id: 103 }]], [{ insertId: 0 }], [[{ id: 203 }]],
    [[{ count: 6 }]]
  ]);
  const okDemo = await api('/api/auth/demo', { method: 'POST', body: { role: 'buyer' } });
  assert.equal(okDemo.status, 200);
  assert.equal(okDemo.json.userId, 101);
  assert.match(okDemo.headers.get('set-cookie') || '', /makerlink_session=/);
});

test('GET/PUT /api/companies/me supports contact and introduction fields and validates length', async () => {
  const cookie = `makerlink_session=${createSessionToken({ id: 3 })}`;
  setMockResponses([
    [[{ id: 10, name: '한빛정밀', industry: '금속가공', region: '시흥', contact: '031-492-1180', introduction: 'CNC 정밀 부품 전문' }]]
  ]);
  const getRes = await api('/api/companies/me', { cookie });
  assert.equal(getRes.status, 200);
  assert.equal(getRes.json.contact, '031-492-1180');
  assert.equal(getRes.json.introduction, 'CNC 정밀 부품 전문');

  setMockResponses([[{ affectedRows: 1 }]]);
  const putRes = await api('/api/companies/me', {
    method: 'PUT',
    cookie,
    body: { name: '한빛정밀', industry: '금속가공', region: '시흥', contact: 'sales@hanbit.kr', introduction: '소량 다품종 대응' }
  });
  assert.equal(putRes.status, 204);
  assert.equal(executedSql[0].params[4], 'sales@hanbit.kr');
  assert.equal(executedSql[0].params[5], '소량 다품종 대응');

  const badRes = await api('/api/companies/me', {
    method: 'PUT',
    cookie,
    body: { name: '한빛정밀', industry: '금속가공', introduction: 'x'.repeat(1001) }
  });
  assert.equal(badRes.status, 400);
});

test('GET /api/posts supports pagination, filtering, ID-scoped metrics, and myOfferStatus attachment', async () => {
  const cookie = `makerlink_session=${createSessionToken({ id: 5 })}`;
  setMockResponses([
    [[
      { id: 12, companyId: 2, company: '대성포장', type: 'REQUEST', title: '골판지 박스', category: '포장재', specification: '400x300', quantity: 500, deadline: '2026-12-10', status: 'OPEN' },
      { id: 11, companyId: 3, company: '삼진수지', type: 'SUPPLY', title: 'PE 필름', category: '포장재', specification: '0.05T', quantity: 200, deadline: null, status: 'OPEN' },
      { id: 10, companyId: 4, company: '유성박스', type: 'REQUEST', title: '초과행', category: '포장재', specification: 'A', quantity: 10, deadline: null, status: 'OPEN' }
    ]],
    [[{ post_id: 12, views: 5, clicks: 2 }, { post_id: 11, views: 2, clicks: 0 }]], // scoped post_events
    [[{ post_id: 12, offers: 1, matched: 0 }]], // scoped offers
    [[{ id: 99 }]], // viewer company lookup
    [[{ post_id: 12, status: 'PENDING' }]] // my offers status lookup
  ]);
  const res = await api('/api/posts?category=%ED%8F%AC%EC%9E%A5%EC%9E%AC&q=%EB%B0%95%EC%8A%A4&limit=2&offset=0', { cookie });
  assert.equal(res.status, 200);
  assert.equal(res.json.items.length, 2);
  assert.equal(res.json.hasMore, true);
  assert.equal(res.json.items[0].views, 5);
  assert.equal(res.json.items[0].offers, 1);
  assert.equal(res.json.items[0].myOfferStatus, 'PENDING');
  assert.equal(res.json.items[1].offers, 0);
  assert.equal(res.json.items[1].myOfferStatus, null);
  assert.match(executedSql[1].sql, /WHERE post_id IN \(\?,\?\)/);

  const badLimit = await api('/api/posts?limit=500');
  assert.equal(badLimit.status, 400);
});

test('POST /api/posts validates calendar dates and PATCH /:postId/close runs transactionally', async () => {
  const cookie = `makerlink_session=${createSessionToken({ id: 5 })}`;
  setMockResponses([[[{ id: 20 }]]]);
  const badDate = await api('/api/posts', {
    method: 'POST',
    cookie,
    body: { type: 'REQUEST', category: '부품', title: '볼트', specification: 'M8', quantity: 100, deadline: '2026-02-30' }
  });
  assert.equal(badDate.status, 400);

  setMockResponses([
    [[{ id: 20 }]],
    [{ affectedRows: 1 }],
    [{ affectedRows: 2 }]
  ]);
  const closed = await api('/api/posts/12/close', { method: 'PATCH', cookie });
  assert.equal(closed.status, 204);
  assert.equal(lastTxState.committed, true);
  assert.equal(lastTxState.released, true);

  setMockResponses([
    [[{ id: 20 }]],
    [{ affectedRows: 0 }]
  ]);
  const conflict = await api('/api/posts/12/close', { method: 'PATCH', cookie });
  assert.equal(conflict.status, 409);
  assert.equal(lastTxState.rolledBack, true);
  assert.equal(lastTxState.released, true);
});

test('POST /api/posts/:postId/events suppresses duplicates silently and validates existence', async () => {
  const cookie = `makerlink_session=${createSessionToken({ id: 8 })}`;
  setMockResponses([[{ affectedRows: 1 }]]);
  const first = await api('/api/posts/77/events', { method: 'POST', cookie, body: { eventType: 'VIEW' } });
  assert.equal(first.status, 201);

  setMockResponses([]);
  const dup = await api('/api/posts/77/events', { method: 'POST', cookie, body: { eventType: 'VIEW' } });
  assert.equal(dup.status, 204);

  setMockResponses([[{ affectedRows: 0 }]]);
  const missing = await api('/api/posts/999/events', { method: 'POST', cookie, body: { eventType: 'CONTACT_CLICK' } });
  assert.equal(missing.status, 404);
});

test('Offers lifecycle enforces ownership, ER_DUP_ENTRY -> 409, acceptance, rejection rollback, and matched contact', async () => {
  const buyerCookie = `makerlink_session=${createSessionToken({ id: 1 })}`;
  const supplierCookie = `makerlink_session=${createSessionToken({ id: 2 })}`;

  // Supplier cannot offer on own post -> 403
  setMockResponses([
    [[{ id: 50 }]],
    [[{ id: 100, status: 'OPEN', company_id: 50 }]]
  ]);
  const ownOffer = await api('/api/offers', { method: 'POST', cookie: supplierCookie, body: { postId: 100, message: '자사 제안' } });
  assert.equal(ownOffer.status, 403);
  assert.equal(lastTxState.rolledBack, true);

  // Race-condition ER_DUP_ENTRY maps cleanly to 409
  setMockResponses([
    [[{ id: 50 }]],
    [[{ id: 100, status: 'OPEN', company_id: 10 }]],
    [[]],
    () => { throw Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' }); }
  ]);
  const dupRace = await api('/api/offers', { method: 'POST', cookie: supplierCookie, body: { postId: 100, message: '중복 제안' } });
  assert.equal(dupRace.status, 409);
  assert.equal(lastTxState.rolledBack, true);

  // Valid offer transitions post to NEGOTIATING
  setMockResponses([
    [[{ id: 50 }]],
    [[{ id: 100, status: 'OPEN', company_id: 10 }]],
    [[]],
    [{ insertId: 501 }],
    [{ affectedRows: 1 }]
  ]);
  const createdOffer = await api('/api/offers', { method: 'POST', cookie: supplierCookie, body: { postId: 100, message: '납기 준수 가능합니다.' } });
  assert.equal(createdOffer.status, 201);
  assert.equal(createdOffer.json.id, 501);
  assert.equal(lastTxState.committed, true);

  // Buyer accepts offer -> rejects other pending offers and sets post to MATCHED
  setMockResponses([
    [[{ id: 10 }]],
    [[{ post_id: 100 }]],
    [[{ company_id: 10, status: 'NEGOTIATING' }]],
    [[{ status: 'PENDING' }]],
    [{ affectedRows: 1 }],
    [{ affectedRows: 1 }],
    [{ affectedRows: 1 }]
  ]);
  const accepted = await api('/api/offers/501/status', { method: 'PATCH', cookie: buyerCookie, body: { status: 'ACCEPTED' } });
  assert.equal(accepted.status, 204);
  assert.equal(lastTxState.committed, true);
  assert.match(executedSql[6].sql, /status='MATCHED'/);

  // GET /api/offers/mine conditionally exposes counterpartyContact only for ACCEPTED rows
  setMockResponses([
    [[{ id: 10 }]],
    [[
      { id: 501, status: 'ACCEPTED', message: '납품 가능', title: '박스', ownerId: 10, sender: '대성', recipient: '한빛', counterpartyContact: '032-814-7720' },
      { id: 502, status: 'PENDING', message: '문의', title: '볼트', ownerId: 10, sender: '삼진', recipient: '한빛', counterpartyContact: null }
    ]]
  ]);
  const mine = await api('/api/offers/mine', { cookie: buyerCookie });
  assert.equal(mine.status, 200);
  assert.equal(mine.json.items[0].counterpartyContact, '032-814-7720');
  assert.equal(mine.json.items[1].counterpartyContact, null);
  assert.match(executedSql[1].sql, /WHEN o\.status='ACCEPTED'/);

  // Buyer rejects offer -> attempts to revert post to OPEN when no pending offers remain
  setMockResponses([
    [[{ id: 10 }]],
    [[{ post_id: 101 }]],
    [[{ company_id: 10, status: 'NEGOTIATING' }]],
    [[{ status: 'PENDING' }]],
    [{ affectedRows: 1 }],
    [{ affectedRows: 1 }]
  ]);
  const rejected = await api('/api/offers/502/status', { method: 'PATCH', cookie: buyerCookie, body: { status: 'REJECTED' } });
  assert.equal(rejected.status, 204);
  assert.match(executedSql[5].sql, /status='OPEN'/);
});

test('GET /api/analytics/dashboard aggregates ID-scoped metrics across company posts', async () => {
  const cookie = `makerlink_session=${createSessionToken({ id: 1 })}`;
  setMockResponses([
    [[{ id: 10 }]],
    [[
      { id: 1, title: '박스' },
      { id: 2, title: '볼트' }
    ]],
    [[{ post_id: 1, views: 10, clicks: 4 }, { post_id: 2, views: 5, clicks: 1 }]],
    [[{ post_id: 1, offers: 2, matched: 1 }, { post_id: 2, offers: 1, matched: 0 }]]
  ]);
  const res = await api('/api/analytics/dashboard', { cookie });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json.totals, { views: 15, clicks: 5, offers: 3, matched: 1 });
});

test('ensureSchemaUpToDate applies missing contact column and indexes idempotently', async () => {
  setMockResponses([
    [[]], // contact column missing
    [{ affectedRows: 0 }], // ALTER TABLE companies ADD COLUMN contact
    [[]], // idx_post_events_post_type missing
    [{ affectedRows: 0 }], // CREATE INDEX idx_post_events_post_type
    [[{ 1: 1 }]], // idx_offers_post_status already exists
    [[]], // uq_offers_post_company missing
    [[]], // no legacy duplicates
    [{ affectedRows: 0 }] // ALTER TABLE offers ADD CONSTRAINT uq_offers_post_company
  ]);
  await ensureSchemaUpToDate(mysqlPool);
  const queries = executedSql.map(entry => entry.sql);
  assert.ok(queries.some(sql => /ADD COLUMN contact/.test(sql)));
  assert.ok(queries.some(sql => /CREATE INDEX idx_post_events_post_type/.test(sql)));
  assert.ok(!queries.some(sql => /CREATE INDEX idx_offers_post_status/.test(sql)));
  assert.ok(queries.some(sql => /ADD CONSTRAINT uq_offers_post_company/.test(sql)));
});

test('Security headers and malformed/oversized JSON handling return safe responses', async () => {
  const health = await api('/api/health');
  assert.equal(health.headers.get('x-powered-by'), null);
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-frame-options'), 'DENY');
  assert.equal(health.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

  const malformed = await fetch(baseUrl + '/api/posts/1/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{"eventType":'
  });
  assert.equal(malformed.status, 400);

  const oversized = await fetch(baseUrl + '/api/posts/1/events', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventType: 'VIEW', pad: 'a'.repeat(20 * 1024) })
  });
  assert.equal(oversized.status, 413);
});

test('Routes validate numeric IDs, tolerate missing bodies, and reject offer decisions on CLOSED posts', async () => {
  const cookie = `makerlink_session=${createSessionToken({ id: 1 })}`;

  const emptyEvent = await api('/api/posts/1/events', { method: 'POST' });
  assert.equal(emptyEvent.status, 400);

  const badEventPostId = await api('/api/posts/abc/events', { method: 'POST', body: { eventType: 'VIEW' } });
  assert.equal(badEventPostId.status, 404);

  setMockResponses([[[{ id: 10 }]]]);
  const badClosePostId = await api('/api/posts/abc/close', { method: 'PATCH', cookie });
  assert.equal(badClosePostId.status, 404);

  setMockResponses([[[{ id: 10 }]]]);
  const badOfferId = await api('/api/offers/abc/status', { method: 'PATCH', cookie, body: { status: 'ACCEPTED' } });
  assert.equal(badOfferId.status, 404);

  setMockResponses([[[{ id: 10 }]]]);
  const emptyOffer = await api('/api/offers', { method: 'POST', cookie });
  assert.equal(emptyOffer.status, 400);

  const emptyCompany = await api('/api/companies/me', { method: 'PUT', cookie });
  assert.equal(emptyCompany.status, 400);

  // Offer status update on a CLOSED post must return 409
  setMockResponses([
    [[{ id: 10 }]],
    [[{ post_id: 100 }]],
    [[{ company_id: 10, status: 'CLOSED' }]],
    [[{ status: 'PENDING' }]]
  ]);
  const closedPostDecision = await api('/api/offers/501/status', { method: 'PATCH', cookie, body: { status: 'ACCEPTED' } });
  assert.equal(closedPostDecision.status, 409);
  assert.equal(lastTxState.rolledBack, true);
});

test('Static serving suppresses /favicon.ico 404 and applies cache headers and SPA fallback when built', async () => {
  const fav = await fetch(baseUrl + '/favicon.ico');
  assert.equal(fav.status, 204);

  const missingAsset = await fetch(baseUrl + '/assets/does-not-exist.js');
  assert.equal(missingAsset.status, 404);

  const distIndex = path.resolve(__dirname, '../../web/dist/index.html');
  if (fs.existsSync(distIndex)) {
    const spa = await fetch(baseUrl + '/unknown-page');
    assert.equal(spa.status, 200);
    assert.equal(spa.headers.get('cache-control'), 'no-cache');
    assert.match(await spa.text(), /<div id="root">/);

    const svgFav = await fetch(baseUrl + '/favicon.svg');
    assert.equal(svgFav.status, 200);
    assert.match(svgFav.headers.get('content-type') || '', /image\/svg\+xml/);
  }
});

