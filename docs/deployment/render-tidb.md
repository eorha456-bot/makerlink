# Render + TiDB Cloud 영구 무료 배포 가이드

MakerLink를 **TiDB Cloud Starter(무료 서버리스 MySQL 호환 DB)**와 **Render Free Web Service**에 연결해 만료 기간 없는 포트폴리오 주소(`https://<서비스명>.onrender.com`)를 구성하는 절차입니다.

기존 [Dockerfile](../../Dockerfile)을 그대로 사용하며, 기동 시 [start-deployment.js](../../apps/api/src/start-deployment.js)가 스키마 생성·보강 및 시연용 샘플 데이터(6건) 시드를 자동으로 실행합니다.

---

## 1. TiDB Cloud Starter 무료 DB 만들기

1. [TiDB Cloud](https://tidbcloud.com/) 로그인 후 **Create Cluster**를 클릭합니다.
2. 플랜은 **Starter (Free)**, 리전은 Render와 같은 **Singapore (`ap-southeast-1`)**를 선택해 생성합니다.
3. 클러스터가 `Available` 상태가 되면 오른쪽 상단 **Connect** 버튼을 누릅니다.
4. **Generate Password**를 눌러 비밀번호를 생성하고, 아래 5개 값을 복사해 둡니다.
   - `Host` (예: `gateway01.ap-southeast-1.prod.aws.tidbcloud.com`)
   - `Port` (`4000`)
   - `User` (예: `2abcDEF....root`)
   - `Password` (방금 생성한 비밀번호)
   - `Database` (기본값 `test` 그대로 사용 가능)
5. *(선택)* `test` 대신 `makerlink`라는 DB 이름을 쓰고 싶다면, TiDB Cloud 왼쪽 메뉴 **SQL Editor**에서 아래 한 줄을 실행합니다.
   ```sql
   CREATE DATABASE IF NOT EXISTS makerlink CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

---

## 2. Render Web Service 배포 (Blueprint 권장)

저장소 루트의 [render.yaml](../../render.yaml)을 사용하면 Docker 빌드, 싱가포르 리전, `/api/ready` 헬스체크, 세션 시크릿 자동 생성이 한 번에 설정됩니다.

1. [Render Dashboard](https://dashboard.render.com/)에서 **New → Blueprint**를 클릭하고 이 GitHub 저장소를 선택합니다.
2. 환경변수 입력 화면이 나오면 TiDB Cloud에서 복사한 값을 채웁니다.

| 변수 이름 | 입력값 | 비고 |
| --- | --- | --- |
| `MYSQL_HOST` | TiDB `Host` | `*.tidbcloud.com` 주소 |
| `MYSQL_DATABASE` | `test` 또는 `makerlink` | TiDB에 존재하는 DB 이름 |
| `MYSQL_USER` | TiDB `User` | |
| `MYSQL_PASSWORD` | TiDB `Password` | |
| `KAKAO_REST_API_KEY` | *(선택)* 카카오 REST API 키 | 비워도 체험 계정 모드로 정상 동작 |
| `KAKAO_CLIENT_SECRET` | *(선택)* 카카오 Client Secret | 비워도 체험 계정 모드로 정상 동작 |

> `MYSQL_PORT=4000`, `MYSQL_SSL=true`, `ENABLE_DEMO_LOGIN=true`, `APP_SESSION_SECRET`(무작위 생성)은 [render.yaml](../../render.yaml)에 자동 설정되어 있습니다.
> 또한 Render가 자동 주입하는 `RENDER_EXTERNAL_URL`을 서버가 인식해 `WEB_ORIGIN`과 `KAKAO_REDIRECT_URI`를 자동으로 맞춥니다.

3. **Apply**를 눌러 첫 빌드를 시작합니다. (Docker 첫 빌드는 약 2~4분 소요)
4. 로그에 `MakerLink is ready`가 출력되고 상태가 **Live**가 되면 상단에 표시되는 `https://<서비스명>.onrender.com` 주소가 영구 주소입니다.

*(Blueprint 대신 **New → Web Service**로 수동 생성할 경우: Runtime `Docker`, Region `Singapore`, Instance Type `Free`, Health Check Path `/api/ready`로 맞추고 위 표의 변수 + `MYSQL_PORT=4000`, `MYSQL_SSL=true`, `ENABLE_DEMO_LOGIN=true`, `APP_SESSION_SECRET`을 입력합니다.)*

---

## 3. 배포 정상 여부 확인

1. `https://<서비스명>.onrender.com/api/ready` 접속 → `{"status":"ready"}` 확인.
2. `https://<서비스명>.onrender.com/` 접속 → 자재 매칭 피드 6건 표시 및 상단 **체험 계정 전환 바(구매기업 한빛정밀 / 공급기업 대성패키징)** 동작 확인.
3. **내 활동** 탭에서 대기 중 제안 채택 시 상대 기업 연락처가 공개되는지, **성과** 탭에서 집계 수치가 정상 표시되는지 확인.

---

## 4. (선택) 카카오 로그인까지 함께 연결하기

Render 환경변수에 `KAKAO_REST_API_KEY`, `KAKAO_CLIENT_SECRET`을 입력했다면 카카오디벨로퍼스에 Render 콜백 주소만 한 줄 추가하면 됩니다.

1. 카카오디벨로퍼스 → **앱 → 카카오 로그인 → Redirect URI**에 아래 주소를 추가합니다.
   ```text
   https://<서비스명>.onrender.com/api/auth/kakao/callback
   ```
2. 별도로 `WEB_ORIGIN`이나 `KAKAO_REDIRECT_URI`를 수동 입력할 필요는 없습니다(`RENDER_EXTERNAL_URL`에서 자동 생성).

---

## 5. 무료 플랜 운영 주의사항 및 트러블슈팅

- **15분 슬립 & 콜드스타트**: Render Free Web Service는 15분간 요청이 없으면 자동 중지되며, 다음 첫 접속 시 깨어나는 데 **30~50초** 걸릴 수 있습니다. 면접·시연 직전에 주소를 한 번 열어두면 즉시 응답합니다.
- **월 750시간 공유 한도**: Render 무료 계정은 워크스페이스 내 모든 무료 Web Service가 월 750시간을 공유합니다. 무료 서비스를 2개 이상 함께 운영한다면 외부 핑으로 24시간 깨워두지 말고 슬립을 허용하는 편이 안전합니다.

| 증상 / 오류 | 점검 항목 |
| --- | --- |
| `Connections using insecure transport are prohibited` | `MYSQL_SSL=true`가 설정되어 있는지, `MYSQL_HOST`가 `.tidbcloud.com`인지 확인합니다. |
| `ER_BAD_DB_ERROR: Unknown database '...'` | `MYSQL_DATABASE` 값이 TiDB에 실제로 존재하는지 확인합니다(기본값은 `test`, `makerlink` 사용 시 SQL Editor에서 먼저 생성). |
| `Access denied for user` | TiDB `User` 앞의 접두사(`xxxx.root`)까지 정확히 복사했는지, 비밀번호가 최신인지 확인합니다. |
| 카카오 `KOE006` 오류 | 카카오디벨로퍼스 Redirect URI가 `https://<서비스명>.onrender.com/api/auth/kakao/callback`와 끝 슬래시 없이 일치하는지 확인합니다. |
