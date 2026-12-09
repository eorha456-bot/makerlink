const companyRouter = require('express').Router();
const { mysqlPool } = require('../../config/mysql.pool');
const { requireSession } = require('../auth/session.middleware');
const { textField } = require('../../shared/requestValidation');
companyRouter.use(requireSession);
companyRouter.get('/me', async (req, res) => {
  const [[company]] = await mysqlPool.execute(
    'SELECT id, company_name AS name, business_type AS industry, region, contact, introduction FROM companies WHERE user_id=?', [req.userId]);
  res.json(company || null);
});
companyRouter.put('/me', async (req, res) => {
  const body = req.body || {};
  const name = textField(body.name, 150, '회사명');
  const industry = textField(body.industry, 100, '업종');
  const region = textField(body.region, 100, '지역', false) || null;
  const contact = textField(body.contact, 150, '담당자 연락처', false) || null;
  const introduction = textField(body.introduction, 1000, '기업 소개', false) || null;
  await mysqlPool.execute(
    'INSERT INTO companies(user_id,company_name,business_type,region,contact,introduction) VALUES(?,?,?,?,?,?) ON DUPLICATE KEY UPDATE company_name=?,business_type=?,region=?,contact=?,introduction=?',
    [req.userId, name, industry, region, contact, introduction, name, industry, region, contact, introduction]);
  res.sendStatus(204);
});
module.exports = { companyRouter };
