# MakerLink

[![CI](https://github.com/eorha456-bot/makerlink/actions/workflows/ci.yml/badge.svg)](https://github.com/eorha456-bot/makerlink/actions/workflows/ci.yml)

제조기업이 모바일·PC 웹 환경에서 **자재 요청(`REQUEST`)**과 **공급 가능 품목(`SUPPLY`)**을 등록하고, 기업 간 제안·문의 교환부터 **매칭 완료 시 상호 연락처 공개** 및 홍보(전환) 성과 집계까지 한 번에 처리하는 B2B 자재 매칭 웹 서비스입니다.

- **Live Demo (영구 주소)**: [https://makerlink.onrender.com/](https://makerlink.onrender.com/) *(Render 무료 서버 특성상 15분 이상 미접속 후 첫 방문 시 기동에 30~50초가 소요될 수 있습니다.)*
- **Health Check**: [`/api/ready`](https://makerlink.onrender.com/api/ready)
- **체험 안내**: 비로그인 상태에서도 피드 검색·카테고리 필터·상세 조회를 바로 확인할 수 있습니다. 상단 **체험 계정 전환 바(구매기업 한빛정밀 / 공급기업 대성패키징)**를 통해 카카오 계정 연동 없이도 등록·제안·채택·연락처 공개·성과 대시보드 전 과정을 즉시 체험할 수 있습니다.

## 주요 화면

### PC 반응형 대시보드 (`840px~`)

| 자재 매칭 피드 (2열 그리드 · 상단 메뉴바) | 기업 홍보 성과 대시보드 (4열 KPI) |
| :---: | :---: |
| ![PC 자재 매칭 피드](docs/assets/screen-pc-feed.png) | ![PC 기업 홍보 성과 대시보드](docs/assets/screen-pc-analytics.png) |

### 모바일 앱 뷰 (`~839px`)

| 자재 매칭 피드 | 내 활동 (제안 채택 · 연락처 공개) | 기업 홍보 성과 대시보드 |
| :---: | :---: | :---: |
| ![자재 매칭 피드](docs/assets/screen-feed.png) | ![내 활동 및 매칭 연락처 공개](docs/assets/screen-activity.png) | ![기업 홍보 성과 대시보드](docs/assets/screen-analytics.png) |

---

## 핵심 기능 및 사용자 흐름

```text
카카오 로그인 (또는 체험 계정 전환) ─▶ 기업 프로필 등록(회사명·업종·지역·담당자 연락처·기업 소개)
      │
      ▼
자재 요청 / 공급 품목 등록 ─▶ 피드 검색·분류 필터·페이징 조회
      │
      ▼
상세 조회(VIEW) ─▶ 문의 버튼 클릭(CONTACT_CLICK) ─▶ 공급 제안·문의 발송
      │
      ▼
제안 채택(상호 연락처 공개) / 거절 · 모집 마감 ─▶ 우리 기업 홍보 성과 대시보드(조회·클릭·접수·매칭·전환율)
```

### 상태 전이 및 접근 제어 규칙
- **게시물(`posts.status`)**: `OPEN`(모집 중) → 첫 제안 접수 시 `NEGOTIATING`(협의 중) → 제안 채택 시 `MATCHED`(매칭 완료) 또는 소유 기업 마감 시 `CLOSED`(종료). 협의 중 마지막 대기 제안이 거절되면 자동으로 `OPEN`으로 복귀합니다.
- **제안(`offers.status`)**: `PENDING`(검토 대기) → `ACCEPTED`(채택, 동일 게시물의 나머지 대기 제안은 자동 `REJECTED`) 또는 `REJECTED`(미채택).
- **매칭 후 연락처 공개**: `companies.contact`는 `GET /api/offers/mine` SQL `CASE` 조건으로 `status = 'ACCEPTED'`인 당사자 간에만 `counterpartyContact`로 반환되며, `PENDING`/`REJECTED` 상태에서는 응답에 포함되지 않습니다.

---

## 주요 기술적 의사결정

1. **트랜잭션 동시성 제어 및 데이터 무결성**
   - 제안 생성(`POST /api/offers`), 제안 채택·거절(`PATCH /api/offers/:offerId/status`), 게시물 마감(`PATCH /api/posts/:postId/close`)을 모두 MySQL 트랜잭션으로 처리합니다.
   - 부모 레코드(`posts`)를 먼저 `SELECT ... FOR UPDATE`로 잠그는 일관된 락 순서, `offers(post_id, company_id)` DB 유니크 제약, 그리고 `ER_DUP_ENTRY` → `HTTP 409` 예외 매핑으로 동시 중복 제안·중복 채택·데드락을 방지했습니다.
2. **페이지 ID 기반 집계 쿼리 최적화 및 이벤트 트래픽 보호**
   - 게시물 목록·단건·대시보드 조회 시 대상 게시물 ID를 먼저 조회한 뒤 `WHERE post_id IN (...) GROUP BY post_id`로 해당 페이지 분량만 `post_events`·`offers`에서 집계(`attachPostMetrics`)하여 대용량 이벤트 테이블 풀스캔을 방지했습니다.
   - 복합 인덱스(`idx_post_events_post_type`, `idx_offers_post_status`)와 서버 측 검색·필터·`limit`/`offset` 페이징, 내 게시물 전용 API(`GET /api/posts/mine`)를 분리했습니다.
   - 공개 이벤트 API(`POST /api/posts/:postId/events`)에 쿨다운 기반 중복 억제(`VIEW` 60초, `CONTACT_CLICK` 10초)와 슬라이딩 윈도우 레이트 리밋(분당 60회)을 적용했습니다.
3. **Stateless 인증, Opt-in 체험 로그인 및 보안 설계**
   - 외부 세션 저장소 없이 `HMAC-SHA256` 서명 쿠키(`HttpOnly`, `SameSite=Lax`, 운영 `Secure`)로 8시간 세션을 관리하며, `crypto.timingSafeEqual` 비교, 경계 일치 쿠키 파서(`readCookie`), Kakao OAuth `state` 쿠키 검증을 적용했습니다.
   - 포트폴리오 체험용 `POST /api/auth/demo`는 기본 비활성화(`ENABLE_DEMO_LOGIN=true`일 때만 허용)되며, 허용 목록(`buyer`/`supplier`) 계정만 발급합니다.
4. **모듈화된 경량 반응형 UX (모바일·PC) 및 WCAG 2.1 접근성**
   - React 19 + 순수 CSS 경량 번들(gzip 기준 CSS ~3.1 kB, JS ~76 kB)을 유지하면서 라우팅(`useHashRoute`)과 피드 상태(`useMarketplaceFeed`)를 커스텀 훅으로 분리했습니다.
   - 모바일(`~839px`)에서는 하단 탭 기반 앱 셸을 유지하고, PC(`840px~`)에서는 상단 헤더 내비게이션·2열 피드 그리드·4열 성과 KPI·좌우 2열 활동 내역으로 확장되는 반응형 레이아웃을 적용했습니다.
   - 텍스트(6.04:1~14.38:1) 및 비텍스트(입력 테두리 3.12:1, 다크 헤더 포커스 8.87:1) 명도 대비를 검증하고, 거래 유형·상태 시맨틱 배지와 380px 소형 모바일 대응을 적용했습니다.
5. **멱등 DB 마이그레이션, 자동화 테스트 및 CI/CD**
   - [database-bootstrap.js](apps/api/src/config/database-bootstrap.js)가 신규 DB 생성뿐 아니라 기존 운영 DB에도 누락된 컬럼(`companies.contact`)과 인덱스를 `information_schema` 점검 후 멱등하게 보강합니다.
   - Node 내장 `node:test` 기반 API 단위·HTTP 통합 테스트 19건을 작성하고, [GitHub Actions CI](.github/workflows/ci.yml)로 `main` 푸시·PR마다 `npm ci → npm test → npm run build`를 자동 검증합니다.

---

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| **Frontend** | React 19, Vite 8, 커스텀 훅(`useHashRoute`, `useMarketplaceFeed`), 순수 CSS (WCAG 2.1) |
| **Backend** | Node.js 24, Express 5, `mysql2/promise`, `cors`, `dotenv`, Node `crypto` / `fetch` |
| **Database** | MySQL 8 / TiDB Cloud Serverless (`utf8mb4_unicode_ci`, TLS 1.2+, 5개 정규화 테이블 + 멱등 스키마 마이그레이션) |
| **Auth** | Kakao OAuth 2.0 + HMAC-SHA256 Signed Cookie Session (+ Opt-in Demo Login) |
| **Test & Infra** | `node:test` (19건), GitHub Actions CI, Multi-stage Docker (`USER node`), Render + TiDB Cloud / Railway |

---

## 프로젝트 구조

```text
makerlink/
├── .github/workflows/ci.yml        # GitHub Actions CI (npm ci → npm test → npm run build)
├── apps/
│   ├── api/                        # @makerlink/api (Express 5 + MySQL)
│   │   ├── src/
│   │   │   ├── config/             # MySQL 커넥션 풀, 멱등 DB 부트스트랩·마이그레이션
│   │   │   ├── modules/            # auth, demo, companies, posts, offers, analytics
│   │   │   ├── shared/             # 입력 검증, 이벤트 중복/레이트 리밋 가드
│   │   │   ├── server.js           # Express 앱 및 정적 빌드 서빙
│   │   │   └── start-deployment.js # 배포 진입점(환경변수 검증 + DB 마이그레이션 + 선택 시드)
│   │   └── test/                   # 단위·HTTP 통합 테스트 (19건)
│   └── web/                        # @makerlink/web (React 19 + Vite 8)
│       └── src/
│           ├── app/                # MakerLinkApp, useHashRoute, useMarketplaceFeed, 레이아웃 CSS
│           ├── features/           # marketplace, companies, offers, analytics
│           └── shared/             # API 클라이언트, 헤더/하단 탭, 글로벌 CSS
├── docs/
│   ├── architecture/               # 기능 경계, 서버 환경변수 명세
│   ├── assets/                     # 실제 PC·모바일 화면 스크린샷 5종
│   ├── database/                   # 초기 스키마(001) 및 증분 마이그레이션(002) SQL
│   └── deployment/                 # Render+TiDB / Railway 운영 배포 및 트러블슈팅 가이드
├── Dockerfile
├── render.yaml
├── railway.json
└── package.json                    # npm workspaces 루트
```

---

## 데이터 모델 및 주요 API

### 데이터베이스 (5개 테이블)
`users (1) ─ (1) companies (1) ─ (N) posts (1) ─ (N) post_events / offers`

| 테이블 | 핵심 역할 |
| --- | --- |
| `users` | 카카오 사용자 식별자(`kakao_id` UNIQUE) 및 닉네임 |
| `companies` | 사용자 1:1 소속 기업 프로필(`company_name`, `business_type`, `region`, `contact`, `introduction`) |
| `posts` | 자재 요청(`REQUEST`)·공급(`SUPPLY`) 게시물 및 매칭 상태(`OPEN`/`NEGOTIATING`/`MATCHED`/`CLOSED`) |
| `post_events` | 상세 조회(`VIEW`) 및 문의 클릭(`CONTACT_CLICK`) 퍼널 이벤트 (`idx_post_events_post_type`) |
| `offers` | 기업 간 공급 제안·문의 및 처리 상태 (`uq_offers_post_company`, `idx_offers_post_status`) |

### 주요 API 엔드포인트

| 도메인 | 엔드포인트 | 설명 |
| --- | --- | --- |
| **Auth** | `GET /api/auth/config`, `GET /api/auth/kakao`, `GET /api/auth/kakao/callback`, `POST /api/auth/demo`, `GET /api/auth/session`, `POST /api/auth/logout` | 인증 설정, 카카오 OAuth, 선택적 체험 로그인, 세션 조회 및 로그아웃 |
| **Companies** | `GET /api/companies/me`, `PUT /api/companies/me` | 내 기업 프로필(담당자 연락처·소개 포함) 조회 및 등록/수정 |
| **Posts** | `GET /api/posts`, `GET /api/posts/mine`, `GET /api/posts/:postId`, `POST /api/posts`, `PATCH /api/posts/:postId/close`, `POST /api/posts/:postId/events` | 게시물 검색·필터·페이징, 내 게시물/단건 조회, 등록, 마감 및 퍼널 이벤트 기록 |
| **Offers** | `GET /api/offers/mine`, `POST /api/offers`, `PATCH /api/offers/:offerId/status` | 받은/보낸 제안 조회(채택 건 한정 상호 연락처 포함), 제안 발송, 채택·거절 트랜잭션 |
| **Analytics** | `GET /api/analytics/dashboard` | 기업별 게시물 성과 및 전체 합계(조회·클릭·접수·매칭) 조회 |
| **Health** | `GET /api/health`, `GET /api/ready` | 프로세스 생존 및 DB 테이블 준비 상태 확인 |

---

## 로컬 개발 및 테스트

### 사전 준비
- Node.js 20+ (권장: Node.js 24) 및 로컬 MySQL 서버
- 로컬 MySQL에 [docs/database/001-create-makerlink-schema.sql](docs/database/001-create-makerlink-schema.sql) 실행 (기존 DB는 [002-add-indexes-and-company-contact.sql](docs/database/002-add-indexes-and-company-contact.sql) 적용)
- [docs/architecture/environment-variables.md](docs/architecture/environment-variables.md)를 참고해 `apps/api/.env` 작성

### 실행 및 검증 명령어

```bash
# 1. 의존성 설치
npm ci

# 2. (선택) 포트폴리오 시연용 샘플 데이터 멱등 시드
npm run seed:demo

# 3. API / Web 개발 서버 실행 (각각 별도 터미널)
npm run dev:api   # http://localhost:4000
npm run dev:web   # http://localhost:5173

# 4. API 단위·통합 테스트 실행 (19건)
npm test

# 5. 프론트엔드 프로덕션 빌드 검증
npm run build
```

---

## 관련 문서

- **아키텍처 기능 경계**: [docs/architecture/feature-boundaries.md](docs/architecture/feature-boundaries.md)
- **서버 환경변수 명세**: [docs/architecture/environment-variables.md](docs/architecture/environment-variables.md)
- **데이터베이스 스키마**: [001-create-makerlink-schema.sql](docs/database/001-create-makerlink-schema.sql) · [002-add-indexes-and-company-contact.sql](docs/database/002-add-indexes-and-company-contact.sql)
- **Render + TiDB Cloud 영구 배포 가이드**: [docs/deployment/render-tidb.md](docs/deployment/render-tidb.md)
- **Railway 배포 및 트러블슈팅 가이드**: [docs/deployment/railway.md](docs/deployment/railway.md)
