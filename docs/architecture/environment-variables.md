# Server environment variables

Create `apps/api/.env`; do not commit it. Never put real values into `.env.example`.

```env
PORT=4000
WEB_ORIGIN=http://localhost:5173
MYSQL_HOST=localhost
MYSQL_PORT=3306
MYSQL_DATABASE=makerlink
MYSQL_USER=root
MYSQL_PASSWORD=
# 선택: TiDB Cloud 등 TLS 필수 원격 MySQL 사용 시 true (*.tidbcloud.com 호스트는 자동 활성화)
MYSQL_SSL=false
KAKAO_REST_API_KEY=replace_with_your_rest_api_key
KAKAO_CLIENT_SECRET=replace_with_your_kakao_login_client_secret
KAKAO_REDIRECT_URI=http://localhost:4000/api/auth/kakao/callback
APP_SESSION_SECRET=replace_with_a_long_random_value
# 선택: 포트폴리오 시연용 원클릭 체험 로그인 및 더미 데이터 자동 시드 활성화
ENABLE_DEMO_LOGIN=false
```

`APP_SESSION_SECRET` is a project-generated value, not a Kakao value. Generate it with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` and keep it secret.

- `ENABLE_DEMO_LOGIN=true`로 설정하면 카카오 로그인 없이 체험할 수 있는 시연 계정 2종(`구매기업`, `공급기업`) 전환 바와 샘플 데이터 시드가 활성화되며, 카카오 OAuth 키가 아직 설정되지 않았더라도 데모 전용으로 정상 기동합니다. 기본값은 비활성화(`false`)입니다.
- `MYSQL_SSL=true`를 지정하거나 `MYSQL_HOST`가 `.tidbcloud.com`으로 끝나면 TLS 1.2+ 보안 연결(`rejectUnauthorized: true`)이 자동으로 활성화됩니다.
- 운영 배포 시 `WEB_ORIGIN`을 명시하지 않으면 Render(`RENDER_EXTERNAL_URL`) 또는 Railway(`RAILWAY_PUBLIC_DOMAIN`) 공개 주소로부터 `WEB_ORIGIN`과 `KAKAO_REDIRECT_URI`를 자동 구성합니다.
