const postsRouter = require('express').Router();
const { mysqlPool } = require('../../config/mysql.pool');
const { requireSession, requireCompany, readSession } = require('../auth/session.middleware');
const { fail, textField } = require('../../shared/requestValidation');
const { createEventGuard } = require('../../shared/eventRateLimit');
const { materialPostBaseQuery, attachPostMetrics } = require('./material-post-query');

const CATEGORIES = ['포장재', '부품', '소모품', '원자재', '기타'];
const eventGuard = createEventGuard();

async function findViewerCompanyId(req) {
  const session = readSession(req);
  if (!session) return null;
  const [[company]] = await mysqlPool.execute('SELECT id FROM companies WHERE user_id=?', [session.userId]);
  return company?.id ?? null;
}

async function attachMyOfferStatus(items, companyId) {
  if (!companyId || !items.length) return items;
  const ids = items.map(item => item.id);
  const placeholders = ids.map(() => '?').join(',');
  const [rows] = await mysqlPool.execute(
    `SELECT post_id, status FROM offers WHERE company_id=? AND post_id IN (${placeholders})`,
    [companyId, ...ids]
  );
  const statusByPost = new Map(rows.map(row => [row.post_id, row.status]));
  return items.map(item => ({ ...item, myOfferStatus: statusByPost.get(item.id) || null }));
}

function parseNonNegativeInt(raw, fallback) {
  if (raw === undefined || raw === '') return fallback;
  if (!/^\d+$/.test(String(raw))) return null;
  return Number(raw);
}

postsRouter.get('/', async (req, res) => {
  const conditions = [];
  const params = [];
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  if (category && category !== '전체') {
    if (!CATEGORIES.includes(category)) fail(400, '분류 값을 확인해 주세요.');
    conditions.push('p.category=?');
    params.push(category);
  }
  const keyword = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (keyword) {
    const pattern = '%' + keyword.replace(/[\\%_]/g, '\\$&') + '%';
    conditions.push("(p.title LIKE ? ESCAPE '\\\\' OR c.company_name LIKE ? ESCAPE '\\\\' OR COALESCE(p.specification,'') LIKE ? ESCAPE '\\\\')");
    params.push(pattern, pattern, pattern);
  }
  const limit = parseNonNegativeInt(req.query.limit, 0);
  const offset = parseNonNegativeInt(req.query.offset, 0);
  if (limit === null || offset === null || (req.query.limit !== undefined && (limit < 1 || limit > 100))) {
    fail(400, '페이지 조건을 확인해 주세요.');
  }
  const whereClause = conditions.length ? ' WHERE ' + conditions.join(' AND ') : '';
  const limitClause = limit > 0 ? ` LIMIT ${limit + 1} OFFSET ${offset}` : '';
  const [rows] = await mysqlPool.execute(materialPostBaseQuery + whereClause + ' ORDER BY p.id DESC' + limitClause, params);
  const hasMore = limit > 0 && rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const withMetrics = await attachPostMetrics(mysqlPool, sliced);
  const viewerCompanyId = await findViewerCompanyId(req);
  const items = await attachMyOfferStatus(withMetrics, viewerCompanyId);
  res.json({ items, hasMore });
});

postsRouter.get('/mine', requireSession, requireCompany, async (req, res) => {
  const [rows] = await mysqlPool.execute(materialPostBaseQuery + ' WHERE p.company_id=? ORDER BY p.id DESC', [req.companyId]);
  const items = await attachPostMetrics(mysqlPool, rows);
  res.json({ items });
});

postsRouter.get('/:postId', async (req, res) => {
  if (!/^\d+$/.test(req.params.postId)) fail(404, '게시물이 없습니다.');
  const [rows] = await mysqlPool.execute(materialPostBaseQuery + ' WHERE p.id=?', [Number(req.params.postId)]);
  if (!rows.length) fail(404, '게시물이 없습니다.');
  const withMetrics = await attachPostMetrics(mysqlPool, rows);
  const viewerCompanyId = await findViewerCompanyId(req);
  const [post] = await attachMyOfferStatus(withMetrics, viewerCompanyId);
  res.json(post);
});

postsRouter.post('/', requireSession, requireCompany, async (req, res) => {
  const body = req.body || {};
  const { type, category, quantity, deadline } = body;
  if (!['REQUEST', 'SUPPLY'].includes(type) || !CATEGORIES.includes(category))
    fail(400, '거래 유형과 분류를 확인해 주세요.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 2147483647) fail(400, '수량은 양의 정수로 입력해 주세요.');
  if (deadline && (!/^\d{4}-\d{2}-\d{2}$/.test(deadline) || !Number.isFinite(Date.parse(deadline)) ||
      new Date(deadline).toISOString().slice(0, 10) !== deadline || deadline < '1000-01-01')) fail(400, '납기 날짜를 확인해 주세요.');
  const title = textField(body.title, 200, '품목명');
  const spec = textField(body.specification, 255, '규격');
  const [result] = await mysqlPool.execute(
    'INSERT INTO posts(company_id,post_type,category,title,specification,quantity,due_date) VALUES(?,?,?,?,?,?,?)',
    [req.companyId, type, category, title, spec, quantity, deadline || null]);
  res.status(201).json({ id: result.insertId });
});

postsRouter.patch('/:postId/close', requireSession, requireCompany, async (req, res) => {
  if (!/^\d+$/.test(req.params.postId)) fail(404, '게시물이 없습니다.');
  const postId = Number(req.params.postId);
  const db = await mysqlPool.getConnection();
  try {
    await db.beginTransaction();
    const [result] = await db.execute(
      "UPDATE posts SET status='CLOSED' WHERE id=? AND company_id=? AND status IN ('OPEN','NEGOTIATING')",
      [postId, req.companyId]);
    if (!result.affectedRows) fail(409, '모집 중이거나 협의 중인 내 게시물만 마감할 수 있습니다.');
    await db.execute("UPDATE offers SET status='REJECTED' WHERE post_id=? AND status='PENDING'", [postId]);
    await db.commit();
    res.sendStatus(204);
  } catch (error) {
    await db.rollback();
    throw error;
  } finally { db.release(); }
});

postsRouter.post('/:postId/events', async (req, res) => {
  if (!/^\d+$/.test(req.params.postId)) fail(404, '게시물이 없습니다.');
  const kind = req.body?.eventType;
  if (!['VIEW', 'CONTACT_CLICK'].includes(kind)) fail(400, '알 수 없는 이벤트입니다.');
  const postId = Number(req.params.postId);
  const session = readSession(req);
  const clientKey = session ? `u:${session.userId}` : `ip:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
  const verdict = eventGuard.check(clientKey, String(postId), kind);
  if (verdict === 'RATE_LIMITED') fail(429, '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  if (verdict === 'DUPLICATE') return res.sendStatus(204);
  const [result] = await mysqlPool.execute(
    'INSERT INTO post_events(post_id,user_id,event_type) SELECT id,?,? FROM posts WHERE id=?',
    [session?.userId ?? null, kind, postId]);
  if (!result.affectedRows) fail(404, '게시물이 없습니다.');
  res.sendStatus(201);
});

module.exports = { postsRouter, eventGuard };
