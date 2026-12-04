# Feature boundaries

| Folder / Module | Responsibility | Must not contain |
| --- | --- | --- |
| `apps/web/src/app` & `shared/components/AppHeader.jsx` | App shell, hash routing, Kakao login link and session state | API server code or SQL |
| `apps/web/src/features/marketplace` | Request/supply feed, search/filter, detail and post form UI | dashboard aggregation |
| `apps/web/src/features/companies` | Company profile registration and edit form UI | offer status updates |
| `apps/web/src/features/offers` | Sent/received offers and company activity UI | post creation form logic |
| `apps/web/src/features/analytics` | Marketing metrics and dashboard UI | post creation form logic |
| `apps/api/src/modules/auth` | OAuth callback, cookie parsing, signed session and user upsert | post business logic |
| `apps/api/src/modules/companies` | Company profile lookup and upsert | offer or analytics logic |
| `apps/api/src/modules/posts` | Post CRUD, pagination/search, closing and view/click events | offer status decision logic |
| `apps/api/src/modules/offers` | Supplier offers and transactional matching state transitions | OAuth logic |
| `apps/api/src/modules/analytics` | Aggregate dashboard queries | individual event creation |
| `apps/api/src/shared` | Request validation helpers and event rate-limit/dedup guard | domain SQL queries |

## Primary user flow

`Kakao login → company profile → material request/supply post → view/contact event → supplier offer → matching status → analytics dashboard`
