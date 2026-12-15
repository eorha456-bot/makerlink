const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env'), quiet: true });

function applyPlatformDefaults(env = process.env) {
  if (!env.WEB_ORIGIN) {
    if (env.RENDER_EXTERNAL_URL) {
      env.WEB_ORIGIN = env.RENDER_EXTERNAL_URL.replace(/\/+$/, '');
    } else if (env.RAILWAY_PUBLIC_DOMAIN) {
      env.WEB_ORIGIN = 'https://' + env.RAILWAY_PUBLIC_DOMAIN;
    }
  }
  if (!env.KAKAO_REDIRECT_URI && env.WEB_ORIGIN && env.NODE_ENV === 'production') {
    env.KAKAO_REDIRECT_URI = new URL('/api/auth/kakao/callback', env.WEB_ORIGIN).href;
  }
}

applyPlatformDefaults();
const express = require('express');
const cors = require('cors');
const { authRouter } = require('./modules/auth/auth.router');
const { postsRouter } = require('./modules/posts/posts.router');
const { offersRouter } = require('./modules/offers/offers.router');
const { analyticsRouter } = require('./modules/analytics/analytics.router');

const app = express();
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
});
app.use(cors({ origin: process.env.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: '16kb' }));
app.use('/api/companies', require('./modules/companies/company-profile.router').companyRouter);
app.get('/api/health', (_request, response) => response.json({ status: 'ok', service: 'makerlink-api' }));
app.use('/api/auth', authRouter);
app.use('/api/posts', postsRouter);
app.use('/api/offers', offersRouter);
app.use('/api/analytics', analyticsRouter);
app.get('/api/ready', async (_req, res) => {
  try {
    await require('./config/mysql.pool').mysqlPool.query('SELECT id FROM users LIMIT 0');
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'database unavailable' });
  }
});
app.use('/api', (_req, res) => res.status(404).json({ message: 'Unknown API route' }));
const webDistDir = path.resolve(__dirname, '../../web/dist');
app.use('/assets', express.static(path.join(webDistDir, 'assets'), { maxAge: '1y', immutable: true }));
app.use(express.static(webDistDir, {
  setHeaders(res, filePath) {
    if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
  }
}));
app.get('/favicon.ico', (_req, res) => res.status(204).end());
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api') || path.extname(req.path)) return next();
  res.setHeader('Cache-Control', 'no-cache');
  res.sendFile(path.join(webDistDir, 'index.html'), err => {
    if (err) next();
  });
});
app.use((error, _request, response, _next) => {
  if (error.publicStatus) return response.status(error.publicStatus).json({ message: error.message });
  if (error.type === 'entity.parse.failed') return response.status(400).json({ message: '요청 형식을 확인해 주세요.' });
  if (error.type === 'entity.too.large') return response.status(413).json({ message: '요청 본문이 너무 큽니다.' });
  console.error(error.message);
  response.status(500).json({ message: 'The server could not complete the request.' });
});
if (require.main === module) {
  app.listen(process.env.PORT || 4000, () => console.log('MakerLink API is running'));
}
module.exports = { app, applyPlatformDefaults };
