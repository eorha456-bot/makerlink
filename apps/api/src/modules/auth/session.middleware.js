const { verifySessionToken } = require('./auth.service');
const { mysqlPool } = require('../../config/mysql.pool');
const { fail } = require('../../shared/requestValidation');

function readCookie(req, name) {
  const header = req.headers?.cookie;
  if (!header) return undefined;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return header.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]+)`))?.[1];
}
function readSession(req) {
  return verifySessionToken(readCookie(req, 'makerlink_session'));
}
function requireSession(req, res, next) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ message: '카카오 로그인이 필요합니다.' });
  req.userId = session.userId;
  next();
}
async function requireCompany(req, res, next) {
  const [[company]] = await mysqlPool.execute('SELECT id FROM companies WHERE user_id=?', [req.userId]);
  if (!company) fail(409, '내 활동에서 기업 프로필을 등록해 주세요.');
  req.companyId = company.id;
  next();
}
module.exports = { readCookie, readSession, requireSession, requireCompany };
