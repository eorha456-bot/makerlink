const express = require('express');
const { createOAuthState, createSessionToken, exchangeAuthorizationCode, fetchKakaoUser, upsertKakaoUser } = require('./auth.service');
const { readCookie, readSession } = require('./session.middleware');
const { mysqlPool } = require('../../config/mysql.pool');
const { ensureDemoAccount } = require('../demo/demo-seed');
const authRouter = express.Router();
const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' };

function isKakaoConfigured() {
  return Boolean(
    process.env.KAKAO_REST_API_KEY &&
    process.env.KAKAO_CLIENT_SECRET &&
    process.env.KAKAO_REDIRECT_URI &&
    process.env.WEB_ORIGIN
  );
}

authRouter.get('/config', (_request, response) => {
  response.json({
    demoLoginEnabled: process.env.ENABLE_DEMO_LOGIN === 'true',
    kakaoLoginEnabled: isKakaoConfigured()
  });
});
authRouter.get('/kakao', (_request, response) => {
  if (!isKakaoConfigured()) {
    return response.status(503).json({ message: '카카오 로그인 설정이 완료되지 않았습니다.' });
  }
  const state = createOAuthState();
  response.cookie('makerlink_oauth_state', state, { ...cookieOptions, maxAge: 600000 });
  const query = new URLSearchParams({ client_id: process.env.KAKAO_REST_API_KEY, redirect_uri: process.env.KAKAO_REDIRECT_URI, response_type: 'code', state, prompt: 'login' });
  response.redirect(`https://kauth.kakao.com/oauth/authorize?${query}`);
});
authRouter.get('/kakao/callback', async (request, response, next) => {
  try {
    if (!isKakaoConfigured()) {
      return response.status(503).json({ message: '카카오 로그인 설정이 완료되지 않았습니다.' });
    }
    const stateFromCookie = readCookie(request, 'makerlink_oauth_state');
    if (request.query.error || !request.query.code || !stateFromCookie || request.query.state !== stateFromCookie) return response.status(401).json({ message: 'Kakao login verification failed.' });
    const tokens = await exchangeAuthorizationCode(request.query.code);
    const kakaoUser = await fetchKakaoUser(tokens.access_token);
    const user = await upsertKakaoUser(kakaoUser);
    response.clearCookie('makerlink_oauth_state', cookieOptions);
    response.cookie('makerlink_session', createSessionToken(user), { ...cookieOptions, maxAge: 28800000 });
    response.redirect(`${process.env.WEB_ORIGIN}/?login=success`);
  } catch (error) { next(error); }
});
authRouter.post('/demo', async (request, response) => {
  if (process.env.ENABLE_DEMO_LOGIN !== 'true') {
    return response.status(404).json({ message: '체험 로그인 기능이 비활성화되어 있습니다.' });
  }
  const role = request.body?.role;
  if (!['buyer', 'supplier'].includes(role)) {
    return response.status(400).json({ message: '체험 계정 유형을 확인해 주세요.' });
  }
  const user = await ensureDemoAccount(mysqlPool, role);
  response.cookie('makerlink_session', createSessionToken(user), { ...cookieOptions, maxAge: 28800000 });
  response.json({ userId: user.id, role: user.role, companyName: user.companyName });
});
authRouter.get('/session', (request, response) => {
  const session = readSession(request);
  if (!session) return response.status(401).json({ message: 'No active session.' });
  response.json({ userId: session.userId });
});
authRouter.post('/logout', (_request, response) => {
  response.clearCookie('makerlink_session', cookieOptions);
  response.status(204).end();
});
module.exports = { authRouter };
