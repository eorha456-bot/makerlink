# Railway 배포 및 운영 가이드

MakerLink는 운영 환경에서 Express 서버가 React 정적 빌드 결과물(`apps/web/dist`)과 API(`/api/*`)를 단일 HTTPS 출처에서 함께 제공합니다. [Dockerfile](../../Dockerfile)과 [railway.json](../../railway.json)이 멀티스테이지 빌드·실행·헬스체크(`/api/ready`)를 자동으로 구성합니다.

## 1. Railway 프로젝트 및 MySQL 생성

1. Railway에서 새 프로젝트를 만들고 **New → Database → MySQL**을 추가합니다.
2. 생성된 MySQL 서비스 이름(기본값: `MySQL`)과 실행 상태를 확인합니다.
3. 같은 프로젝트·환경에서 **New → GitHub Repo**로 저장소를 연결합니다.
   - **Root Directory**는 저장소 루트(`/`)를 유지합니다.
   - 환경변수를 입력하기 전에 시작된 첫 배포가 실패하면, 아래 변수 설정 후 재배포(Redeploy)합니다.

## 2. 환경변수 설정

앱 서비스의 **Variables → RAW Editor**에 아래 값을 입력합니다. MySQL 서비스 이름이 다르면 참조식의 `MySQL`을 실제 서비스 이름으로 변경합니다.

```env
MYSQL_HOST=${{MySQL.MYSQLHOST}}
MYSQL_PORT=${{MySQL.MYSQLPORT}}
MYSQL_USER=${{MySQL.MYSQLUSER}}
MYSQL_PASSWORD=${{MySQL.MYSQLPASSWORD}}
MYSQL_DATABASE=${{MySQL.MYSQLDATABASE}}
PORT=8080
KAKAO_REST_API_KEY=<카카오 REST API 키>
KAKAO_CLIENT_SECRET=<카카오 로그인용 클라이언트 시크릿>
APP_SESSION_SECRET=<직접 생성한 32바이트 무작위 값>
# 선택: 포트폴리오 체험용 원클릭 데모 로그인 및 시연 데이터 자동 시드 활성화
ENABLE_DEMO_LOGIN=true
```

세션 서명 키(`APP_SESSION_SECRET`)는 로컬 터미널에서 한 번 생성해 두고 재배포 시에도 동일한 값을 유지합니다.

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

> 기본 설정에서는 Railway가 주입하는 `RAILWAY_PUBLIC_DOMAIN`으로 `WEB_ORIGIN`과 `KAKAO_REDIRECT_URI`를 자동 생성합니다. 로컬 `.env`의 `WEB_ORIGIN`이나 `KAKAO_REDIRECT_URI`를 그대로 복사해 넣으면 로컬 주소가 우선하므로 위 변수만 입력하세요.
> `ENABLE_DEMO_LOGIN=true`를 추가하면 배포 기동 시 시연용 제조기업 3곳·게시물 6건·제안 2건이 멱등(중복 없이 1회) 생성되며, 방문자가 카카오 계정 없이도 구매기업/공급기업으로 즉시 전환 체험할 수 있습니다.

## 3. 공개 도메인 및 헬스체크 확인

1. 앱 서비스의 **Settings → Networking → Public Networking → Generate Domain**에서 공개 도메인을 생성합니다(대상 포트: `8080`).
2. 도메인 생성 전 이미 배포가 완료된 상태였다면 **Redeploy**를 실행합니다.
3. 배포 로그에 `MakerLink is ready`가 출력되면 `https://<실제도메인>/api/ready`에 접속해 `{"status":"ready"}` 응답을 확인합니다.
   - 기동 시 [start-deployment.js](../../apps/api/src/start-deployment.js)와 [database-bootstrap.js](../../apps/api/src/config/database-bootstrap.js)가 [001-create-makerlink-schema.sql](../database/001-create-makerlink-schema.sql)로 테이블을 생성하고, 기존 DB에도 누락된 `companies.contact` 컬럼 및 복합/유니크 인덱스를 멱등하게 보강합니다.

## 4. 카카오디벨로퍼스 설정

1. 카카오디벨로퍼스 콘솔에서 **앱 → 플랫폼 키 → 사용 중인 REST API 키 → 카카오 로그인 리다이렉트 URI**에 아래 주소를 등록합니다.
   ```text
   https://<실제도메인>/api/auth/kakao/callback
   ```
2. **카카오 로그인 활성화 설정**이 `ON`인지, `KAKAO_CLIENT_SECRET`이 카카오 로그인용 시크릿과 일치하는지 확인합니다.
3. 테스트 앱으로 운영하는 경우 시연 계정이 앱 멤버로 등록되어 있는지 확인합니다.

## 5. 배포 후 시연 점검 시나리오

1. 모바일 Chrome/Safari에서 공개 도메인에 접속해 비로그인 피드 검색·분류 필터·상세 조회 동작을 확인합니다.
2. 기업 A·B가 각각 카카오 로그인 후 **내 활동**에서 기업 프로필을 등록합니다.
3. 기업 A가 자재 요청 게시물을 등록하면, 기업 B가 피드에서 상세 조회 후 공급 제안을 전송합니다.
4. 기업 A가 **내 활동**에서 제안을 채택하면, 기업 B의 **보낸 제안·문의**와 기업 A의 **성과** 대시보드에서 매칭 결과를 확인합니다.

## 6. 트러블슈팅

| 증상 / 오류 | 점검 항목 |
| --- | --- |
| `Missing variables: ...` | 로그에 표시된 환경변수 이름이 앱 서비스 **Variables**에 정확히 입력되었는지 확인합니다. |
| `ER_ACCESS_DENIED_ERROR` 또는 `ENOTFOUND` | 앱과 MySQL이 같은 Railway 환경에 있는지, 변수 참조식(`${{MySQL.*}}`)의 서비스 이름이 정확한지 확인합니다. |
| 카카오 `KOE006` 오류 | 실제 HTTPS 도메인과 카카오디벨로퍼스에 등록한 콜백 URI(`/api/auth/kakao/callback`)를 끝 슬래시 유무까지 비교합니다. |
| 로그인 후 `localhost`로 리다이렉트됨 | 앱 서비스 변수에 `WEB_ORIGIN` 또는 `KAKAO_REDIRECT_URI`가 남아 있지 않은지 확인하고 공개 도메인 설정 후 재배포합니다. |

## 참고 문서

- [환경변수 명세](../architecture/environment-variables.md)
- [Railway MySQL 공식 문서](https://docs.railway.com/databases/mysql)
- [Railway 변수 참조](https://docs.railway.com/variables)
- [Railway 공개 도메인](https://docs.railway.com/networking/public-networking)
- [카카오 앱 설정 가이드](https://developers.kakao.com/docs/ko/app-setting/app)
