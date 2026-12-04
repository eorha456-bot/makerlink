const companyRouter = require('express').Router();
const { mysqlPool } = require('../../config/mysql.pool');
const { requireSession } = require('../auth/session.middleware');
const { textField } = require('../../shared/requestValidation');
companyRouter.use(requireSession);
companyRouter.get('/me', async (req, res) => {
  const [[company]] = await mysqlPool.execute(
    'SELECT id, company_name AS name, business_type AS industry, region, introduction FROM companies WHERE user_id=?', [req.userId]);
  res.json(company || null);
});
companyRouter.put('/me', async (req, res) => {
  const name = textField(req.body.name, 150, '회사명');
  const industry = textField(req.body.industry, 100, '업종');
  const region = textField(req.body.region, 100, '지역', false) || null;
  const introduction = textField(req.body.introduction, 1000, '기업 소개', false) || null;
  await mysqlPool.execute(
    'INSERT INTO companies(user_id,company_name,business_type,region,introduction) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE company_name=?,business_type=?,region=?,introduction=?',
    [req.userId, name, industry, region, introduction, name, industry, region, introduction]);
  res.sendStatus(204);
});
module.exports = { companyRouter };
