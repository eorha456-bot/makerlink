# Feature boundaries

| Folder / Module | Responsibility | Must not contain |
| --- | --- | --- |
| `apps/web/src/app` & `shared/components/AppHeader.jsx` | App shell, `useHashRoute`/`useMarketplaceFeed` hooks, auth/demo controls | API server code or SQL |
| `apps/web/src/features/marketplace` | Request/supply feed, search/filter, detail and post form UI | dashboard aggregation |
| `apps/web/src/features/companies` | Company profile (contact/introduction included) registration and edit form UI | offer status updates |
| `apps/web/src/features/offers` | Sent/received offers, matched contact disclosure and company activity UI | post creation form logic |
| `apps/web/src/features/analytics` | Marketing metrics and dashboard UI | post creation form logic |
| `apps/api/src/config` | MySQL connection pool and idempotent schema bootstrap/migration | HTTP route handlers |
| `apps/api/src/modules/auth` | OAuth callback, opt-in demo login, cookie parsing, signed session and user upsert | post business logic |
| `apps/api/src/modules/demo` | Idempotent portfolio seed data and demo account provisioning | production Kakao OAuth logic |
| `apps/api/src/modules/companies` | Company profile lookup and upsert | offer or analytics logic |
| `apps/api/src/modules/posts` | Post CRUD, pagination/search, ID-scoped metrics, closing and view/click events | offer status decision logic |
| `apps/api/src/modules/offers` | Supplier offers, transactional matching transitions and post-match contact query | OAuth logic |
| `apps/api/src/modules/analytics` | Aggregate dashboard queries using ID-scoped metrics | individual event creation |
| `apps/api/src/shared` | Request validation helpers and event rate-limit/dedup guard | domain SQL queries |

## Primary user flow

`Kakao login → company profile → material request/supply post → view/contact event → supplier offer → matching status → analytics dashboard`
