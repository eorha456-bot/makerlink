# MakerLink

제조기업이 모바일 환경에서 **자재 요청(`REQUEST`)**과 **공급 가능 품목(`SUPPLY`)**을 등록하고, 기업 간 제안·문의 교환부터 매칭 완료 및 홍보(전환) 성과 집계까지 한 번에 처리하는 B2B 자재 매칭 웹 서비스입니다.

- **Live Demo**: [https://makerlink-production.up.railway.app/](https://makerlink-production.up.railway.app/)
- **Health Check**: [`/api/ready`](https://makerlink-production.up.railway.app/api/ready)
- **체험 안내**: 비로그인 상태에서도 자재 매칭 피드 검색·카테고리 필터·상세 조회를 바로 확인할 수 있으며, 상단 **카카오 로그인** 후 기업 프로필 등록·게시물 작성·제안 발송/채택·홍보 성과 대시보드 전체 흐름을 체험할 수 있습니다.

---

## 핵심 기능 및 사용자 흐름

```text
카카오 로그인 ─▶ 기업 프로필 등록(회사명·업종·지역·기업 소개)
      │
      ▼
자재 요청 / 공급 품목 등록 ─▶ 피드 검색·분류 필터·페이징 조회
      │
      ▼
상세 조회(VIEW) ─▶ 문의 버튼 클릭(CONTACT_CLICK) ─▶ 공급 제안·문의 발송
      │
      ▼
제안 채택 / 거절 · 모집 마감 ─▶ 우리 기업 홍보 성과 대시보드(조회·클릭·접수·매칭·전환율)
```

### 상태 전이 규칙
- **게시물(`posts.status`)**: `OPEN`(모집 중) → 첫 제안 접수 시 `NEGOTIATING`(협의 중) → 제안 채택 시 `MATCHED`(매칭 완료) 또는 소유 기업 마감 시 `CLOSED`(종료). 협의 중 마지막 대기 제안이 거절되면 자동으로 `OPEN`으로 복귀합니다.
- **제안(`offers.status`)**: `PENDING`(검토 대기) → `ACCEPTED`(채택, 동일 게시물의 나머지 대기 제안은 자동 `REJECTED`) 또는 `REJECTED`(미채택).

---

## 주요 기술적 의사결정

1. **트랜잭션 동시성 제어 및 데이터 무결성**
   - 제안 생성(`POST /api/offers`), 제안 채택·거절(`PATCH /api/offers/:offerId/status`), 게시물 마감(`PATCH /api/posts/:postId/close`)을 모두 MySQL 트랜잭션으로 처리합니다.
   - 부모 레코드(`posts`)를 먼저 `SELECT ... FOR UPDATE`로 잠그는 일관된 락 순서와 `offers(post_id, company_id)` 유니크 제약을 결합해 동시 중복 제안, 중복 채택 및 데드락을 방지했습니다.
2. **집계 쿼리 최적화 및 이벤트 트래픽 보호**
   - 게시물 목록/성과 조회 시 게시물당 4회 실행되던 상관 서브쿼리를 `post_events`·`offers` 집계 `LEFT JOIN`으로 전환하고, 복합 인덱스(`idx_post_events_post_type`, `idx_offers_post_status`)를 추가했습니다.
   - 서버 측 검색·분류 필터·`limit`/`offset` 페이징과 내 게시물 전용 엔드포인트(`GET /api/posts/mine`)를 분리했습니다.
   - 공개 이벤트 API(`POST /api/posts/:postId/events`)에 쿨다운 기반 중복 억제(`VIEW` 60초, `CONTACT_CLICK` 10초)와 슬라이딩 윈도우 레이트 리밋(분당 60회)을 적용해 성과 지표 왜곡을 방지했습니다.
3. **Stateless 인증 및 보안 설계**
   - 외부 세션 저장소 없이 `HMAC-SHA256` 서명 쿠키(`HttpOnly`, `SameSite=Lax`, 운영 `Secure`)로 8시간 세션을 관리하며, `crypto.timingSafeEqual` 비교와 경계 일치 쿠키 파서(`readCookie`), Kakao OAuth `state` 쿠키 검증으로 CSRF·쿠키 충돌·타이밍 공격을 방어했습니다.
4. **경량 모바일 UX 및 WCAG 2.1 접근성**
   - 별도 라우터·UI 프레임워크 없이 React 19 + 순수 CSS로 번들을 경량화(gzip 기준 CSS ~2.4 kB, JS ~75 kB)하고, 해시 라우팅(`#feed`, `#post/:id`, `#activity`, `#register`, `#performance`)으로 새로고침·뒤로가기·딥링크를 지원합니다.
   - 텍스트(6.04:1~14.38:1) 및 입력 테두리·다크 헤더 포커스 링 등 비텍스트 명도 대비(WCAG 1.4.11 ≥ 3:1)를 수치 검증하고, 44px 최소 터치 타깃과 380px 소형 모바일 반응형 그리드를 적용했습니다.
5. **테스트 및 단일 출처 컨테이너 배포**
   - Node 내장 `node:test` 기반 API 단위·HTTP 통합 테스트 12건을 구성해 외부 테스트 의존성 없이 핵심 인증·트랜잭션·검증 로직을 검증합니다.
   - 멀티스테이지 Docker 이미지에서 비루트(`USER node`) 프로세스로 실행되며, 기동 시 필수 환경변수 검증 및 DB 테이블 자동 부트스트랩을 수행합니다.

---

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| **Frontend** | React 19, Vite 8, 순수 CSS (모바일 우선 셸, WCAG 2.1 명도 대비) |
| **Backend** | Node.js 24, Express 5, `mysql2/promise`, `cors`, `dotenv`, Node `crypto` / `fetch` |
| **Database** | MySQL 8 (`utf8mb4_unicode_ci`, 5개 정규화 테이블) |
| **Auth** | Kakao OAuth 2.0 + HMAC-SHA256 Signed Cookie Session |
| **Test & Infra** | `node:test`, Multi-stage Docker, Railway |

---

## 프로젝트 구조

```text
makerlink/
├── apps/
│   ├── api/                        # @makerlink/api (Express 5 + MySQL)
│   │   ├── src/
│   │   │   ├── config/             # MySQL 커넥션 풀
│   │   │   ├── modules/            # auth, companies, posts, offers, analytics
│   │   │   ├── shared/             # 입력 검증, 이벤트 중복/레이트 리밋 가드
│   │   │   ├── server.js           # Express 앱 및 정적 빌드 서빙
│   │   │   └── start-deployment.js # 배포 진입점(환경변수 검증 + DB 부트스트랩)
│   │   └── test/                   # 단위·HTTP 통합 테스트 (12건)
│   └── web/                        # @makerlink/web (React 19 + Vite 8)
│       └── src/
│           ├── app/                # 루트 컨트롤러(해시 라우팅·상태 제어), 레이아웃 CSS
│           ├── features/           # marketplace, companies, offers, analytics
│           └── shared/             # API 클라이언트, 헤더/하단 탭, 글로벌 CSS
├── docs/
│   ├── architecture/               # 기능 경계, 서버 환경변수 명세
│   ├── database/                   # MySQL 초기 스키마 DDL
│   └── deployment/                 # Railway 운영 배포 및 트러블슈팅 가이드
├── Dockerfile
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
| `companies` | 사용자 1:1 소속 기업 프로필(`company_name`, `business_type`, `region`, `introduction`) |
| `posts` | 자재 요청(`REQUEST`)·공급(`SUPPLY`) 게시물 및 매칭 상태(`OPEN`/`NEGOTIATING`/`MATCHED`/`CLOSED`) |
| `post_events` | 상세 조회(`VIEW`) 및 문의 클릭(`CONTACT_CLICK`) 퍼널 이벤트 (`idx_post_events_post_type`) |
| `offers` | 기업 간 공급 제안·문의 및 처리 상태 (`uq_offers_post_company`, `idx_offers_post_status`) |

### 주요 API 엔드포인트

| 도메인 | 엔드포인트 | 설명 |
| --- | --- | --- |
| **Auth** | `GET /api/auth/kakao`, `GET /api/auth/kakao/callback`, `GET /api/auth/session`, `POST /api/auth/logout` | 카카오 OAuth 로그인, 세션 조회 및 로그아웃 |
| **Companies** | `GET /api/companies/me`, `PUT /api/companies/me` | 내 기업 프로필(소개 포함) 조회 및 등록/수정 |
| **Posts** | `GET /api/posts`, `GET /api/posts/mine`, `GET /api/posts/:postId`, `POST /api/posts`, `PATCH /api/posts/:postId/close`, `POST /api/posts/:postId/events` | 게시물 검색·필터·페이징, 내 게시물/단건 조회, 등록, 마감 및 퍼널 이벤트 기록 |
| **Offers** | `GET /api/offers/mine`, `POST /api/offers`, `PATCH /api/offers/:offerId/status` | 받은/보낸 제안 조회, 제안 발송, 채택·거절 트랜잭션 처리 |
| **Analytics** | `GET /api/analytics/dashboard` | 기업별 게시물 성과 및 전체 합계(조회·클릭·접수·매칭) 조회 |
| **Health** | `GET /api/health`, `GET /api/ready` | 프로세스 생존 및 DB 테이블 준비 상태 확인 |

---

## 로컬 개발 및 테스트

### 사전 준비
- Node.js 20+ (권장: Node.js 24) 및 로컬 MySQL 서버
- 로컬 MySQL에 [docs/database/001-create-makerlink-schema.sql](docs/database/001-create-makerlink-schema.sql) 실행
- [docs/architecture/environment-variables.md](docs/architecture/environment-variables.md)를 참고해 `apps/api/.env` 작성

### 실행 및 검증 명령어

```bash
# 1. 의존성 설치
npm ci

# 2. API / Web 개발 서버 실행 (각각 별도 터미널)
npm run dev:api   # http://localhost:4000
npm run dev:web   # http://localhost:5173

# 3. API 단위·통합 테스트 실행 (12건)
npm test

# 4. 프론트엔드 프로덕션 빌드 검증
npm run build
```

---

## 관련 문서

- **아키텍처 기능 경계**: [docs/architecture/feature-boundaries.md](docs/architecture/feature-boundaries.md)
- **서버 환경변수 명세**: [docs/architecture/environment-variables.md](docs/architecture/environment-variables.md)
- **데이터베이스 스키마**: [docs/database/001-create-makerlink-schema.sql](docs/database/001-create-makerlink-schema.sql)
- **Railway 배포 및 트러블슈팅 가이드**: [docs/deployment/railway.md](docs/deployment/railway.md)
