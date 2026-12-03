# Architecture

*Current scope: complete full-stack system covering the React 18 SPA on Vercel, Express 5 REST API on Render, and Neon PostgreSQL.*

## 1. What the system is

This is a hiring-pipeline application. Recruiters create job openings, add candidates, move them through **Applied -> Screening -> Interview -> Offer -> Hired** (or reject and reinstate them), assign interview panels, track stalled candidates, export pipeline snapshots, and review pipeline metrics. Interviewers only see the applications they are assigned to and can leave feedback on them. Every action is recorded in a permanent timeline.

The architecture follows one core rule: **enforce every invariant as close to the data as possible, and never trust the client.** PostgreSQL enforces data-level guarantees (valid enums, uniqueness, lowercase emails, and append-only history). Express enforces role permissions, scoping, and transition rules. The React frontend acts strictly as a server-driven view layer.

## 2. The moving pieces

```mermaid
flowchart LR
  Browser["Browser: React 18 SPA (Vercel)"] -->|"HTTPS, Bearer JWT"| API["Express 5 API (Render)"]
  API -->|"Prisma over pooled DATABASE_URL"| DB[("PostgreSQL (Neon)")]
  CLI["Prisma CLI, migrations, seed script"] -->|"direct DIRECT_URL"| DB
```

| Piece | What it does | Where it runs |
|---|---|---|
| **Browser app** (`frontend/`) | React 18 + Vite 5 + Tailwind CSS 3.4 SPA for login, dashboard, stalled alerts, openings, URL-driven application lists, bulk actions, CSV export, and candidate detail/timeline views. Sends the Bearer JWT on each request and holds no business logic. | Vercel static hosting |
| **Express 5 API** (`backend/`) | Authentication, RBAC checks, input validation, pipeline rules, alerts, CSV generation, dashboard aggregations, and all database access. | Render web service (Node 22) |
| **PostgreSQL** | Primary data store and last line of defense: native enums, foreign keys, partial unique index, CHECK constraints, and append-only triggers. | Neon (us-east-2) |
| **Prisma** | Runtime query builder and schema migration CLI. The running API connects through Neon's **pooled** URL (`DATABASE_URL`), while migrations and seeding use the **direct** URL (`DIRECT_URL`) so DDL locks do not collide with PgBouncer transaction pooling. | Inside the API process; CLI locally and during Render builds |
| **Smoke scripts** (`backend/scripts/`) | End-to-end checks that hit the running HTTP API and verify state directly against PostgreSQL. | Local development machine |

Everything communicates over HTTPS and JSON—there is no background worker, message queue, cache, or WebSocket layer. The API is stateless aside from an in-memory login rate limiter (see Section 7).

### Inside the API: four layers

```text
routes/        thin HTTP layer: validate input, call a service, return JSON
services/      database orchestration, queries, and Prisma transactions
domain/ + lib/ pure functions with zero DB, config, or Express imports (pipeline rules,
               timeline descriptions, panel/alert shaping, UTC bucketing, CSV, RBAC scope)
middleware/    JWT auth, role guards, rate limiting, request logging, error handling
```

Requests pass through `app.js` in a fixed order: `trust proxy`, Helmet security headers, request logger, CORS (`exposedHeaders: ['Content-Disposition']`), JSON body parser (`100kb` limit), route handlers, the 404 fallback, and the central error handler.

Keeping business rules in pure functions inside `domain/` and `lib/` (with zero `config.js` or Prisma imports) means they run in milliseconds under `node --test` without a database or environment variables and are reused cleanly across single-item, bulk, alert, and dashboard endpoints.

### Inside the frontend: four layers

```text
pages/         role-aware routes: Login, Dashboard, Applications, ApplicationDetail,
               Openings, OpeningDetail, Alerts, NotFound
components/    Layout, RequireRole, WakeBanner, Modal, BulkBar, BulkResultsModal,
               WeeklyChart (inline SVG), Timeline, StageActions, PanelCard, FeedbackForm
context/ +     AuthContext (startup /me rehydration), AlertCountContext (recruiter-only
hooks/         badge polling), ToastContext, useAsync, useListFilters (URL sync)
api/ + lib/    fetch wrapper (structured errors + single-shot 401), URL query serializer,
               stage metadata, date/relative formatters, authenticated Blob CSV download
```

The frontend uses zero runtime UI, icon, chart, or state-management libraries. Every mutation refetches the authoritative detail, timeline, or list state from the API rather than merging partial write payloads.

## 3. Two shared building blocks

**Centralized transition engine** (`services/transitions.js` + `domain/pipeline.js`). Every stage change—advance, explicit move, reject, and reinstate—goes through `transitionWithPlan` (wrapped by `transitionApplication` for single-item routes). `planTransition` is a pure function that validates the move and returns a transition plan (or throws a `422` explaining what went wrong), and the service applies the update and writes the timeline event inside a single transaction. Both single-candidate endpoints and bulk actions call this exact same function.

**Query-level RBAC scoping** (`lib/scope.js`). `applicationScope(user)` returns a Prisma `where` clause based on role: unrestricted (`{}`) for recruiters, restricted to assigned panels (`{ interviewers: { some: { userId: user.id } } }`) for interviewers, and fail-closed (`{ id: { in: [] } }`) for anything else. Every application query—list, distinct sources, detail, and timeline—ANDs this clause into `where`. Out-of-scope records return **404 instead of 403** so callers cannot probe whether an application ID exists.

## 4. API surface

All errors follow one consistent structure: `{ "error": { "code", "message", "details?" } }`.

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/health` | anyone | Liveness check plus a lightweight database query (`SELECT 1`) |
| `POST /api/auth/login`, `GET /api/auth/me` | anyone / signed in | Rate-limited login; current user profile |
| `GET /api/openings`, `POST`, `GET /:id`, `PATCH /:id` | recruiter | List openings (with per-stage counts), create, inspect, and edit |
| `POST /api/openings/:id/archive`, `/restore` | recruiter | Hide or restore an opening while keeping its applications intact |
| `GET /api/openings/:id/applications` | recruiter | Filtered/paginated applications for a specific opening |
| `GET /api/applications` | both, scoped | Search, filter (opening, stage, source, archived), sort, and paginate |
| `GET /api/applications/sources` | both, scoped | Distinct non-empty `source` values for filter dropdowns (mounted before `/:id`) |
| `GET /api/applications/:id`, `GET /:id/timeline` | both, scoped | Application detail with current panel; chronological event timeline |
| `POST /api/applications`, `PATCH /:id` | recruiter | Create application; edit candidate info/notes (stage and opening are locked) |
| `POST /api/applications/:id/move`, `/advance`, `/reject`, `/reinstate` | recruiter | Stage transitions, all routed through `transitionApplication` |
| `POST /api/applications/:id/interviewers`, `DELETE /:id/interviewers/:userId` | recruiter | Add or remove an interviewer on an application's panel |
| `POST /api/applications/:id/feedback` | assigned interviewer | Append feedback to the application timeline |
| `GET /api/interviewers` | recruiter | List interviewers available for assignment (`includeInactive=false` default) |
| `POST /api/applications/bulk/advance`, `/reject` | recruiter | Bulk stage actions with per-candidate outcomes (`200` with `results[]`) |
| `GET /api/exports/pipeline.csv` | recruiter | UTF-8 BOM RFC 4180 CSV snapshot of open applications in non-archived openings |
| `GET /api/alerts`, `GET /api/alerts/count` | recruiter | Stalled applications (more than 10 days in active stage, non-archived) and badge count |
| `POST /api/alerts/:applicationId/dismiss` | recruiter | Idempotently dismiss a stalled alert for its current `(applicationId, stageEnteredAt)` |
| `GET /api/dashboard` | recruiter | Headline metrics, opening/stage breakdowns, and 13-week UTC application volume |

By design, there are **no** `PUT`, `PATCH`, or `DELETE` endpoints for timeline events or feedback.

## 5. End-to-end request traces

### A recruiter advances a candidate (`POST /api/applications/:id/advance`)

```mermaid
sequenceDiagram
  participant B as Browser (Vercel)
  participant A as Express API (Render)
  participant D as Neon Postgres
  B->>A: POST /api/applications/ID/advance (Bearer JWT)
  A->>A: Helmet, logger, CORS, JSON parser
  A->>D: Load user by id from token
  A->>A: Reject if missing/inactive, check requireRole('RECRUITER')
  A->>D: BEGIN transaction, read application
  A->>A: planTransition validates rules (pure function)
  A->>D: UPDATE applications WHERE id = ? AND stage = ?
  A->>D: INSERT INTO application_events
  A->>D: Read updated application, COMMIT
  A-->>B: 200 OK with updated application
  B->>A: Refetch GET /applications/ID, /timeline, /alerts/count
```

1. **Middleware.** Helmet sets security headers, the request logger records method, path, status, and latency (never bodies or tokens), CORS checks allowed origins, and `express.json` parses payloads up to 100 KB.
2. **`authenticate`.** Verifies the `HS256` token and **reloads the user from PostgreSQL on every request**. The JWT only stores `sub` (user ID); `role` and `isActive` always come fresh from the database so deactivating an account revokes access immediately.
3. **`requireRole('RECRUITER')`.** Rejects interviewers with `403 Forbidden`.
4. **Thin route handler.** Forwards `req.params.id`, `{ type: 'ADVANCE' }`, and `req.user.id` to `transitionApplication`.
5. **Transaction & pure rule check.** Inside `prisma.\$transaction`, the service fetches the application (`404` if missing) and passes it to `planTransition`. Illegal transitions (such as advancing a rejected or already-hired candidate) throw `422 INVALID_TRANSITION` with an actionable message.
6. **Optimistic concurrency update.** The service executes `UPDATE applications SET ... WHERE id = ? AND stage = <read_stage>`. If another recruiter moved the candidate concurrently, zero rows match and the API returns `409 STAGE_CONFLICT` without needing a separate `version` column. The update also resets `stage_entered_at` and bumps `updated_at`.
7. **Audit event, commit & UI refetch.** In the same transaction, a `STAGE_CHANGED` row is inserted into `application_events`. Once committed (`200 OK`), `StageActions` displays the confirmation toast and triggers parallel refetches of `GET /api/applications/:id`, `GET /api/applications/:id/timeline`, and `GET /api/alerts/count`.

**Latency note:** Because Neon runs in `us-east-2` and local development runs remotely, each database round trip takes ~280 ms locally. In production on Render (same US East region), those round trips drop to a few milliseconds.

### Other key paths

- **Interviewer application list (`GET /api/applications`) & sources (`GET /api/applications/sources`):** `authenticate` loads the user, the route defaults `archived` to `include` for interviewers and `exclude` for recruiters (while accepting explicit `?archived=exclude|include|only`), and the service ANDs `applicationScope(user)` into `where` inside Postgres. `/sources` is registered before `/:id` so Express never treats `"sources"` as an application ID, and returns distinct non-empty sources sorted case-insensitively.
- **Interviewer leaves feedback (`POST /api/applications/:id/feedback`):** `requireRole('INTERVIEWER')` blocks recruiters (`403`), `parseFeedback` trims and validates `text` (1–5000 chars), and a single transaction verifies active panel membership in `application_interviewers` (`404` if unassigned), inserts the `FEEDBACK` event, and bumps `applications.updated_at`.
- **Recruiter bulk-rejects three applications (`POST /api/applications/bulk/reject`):** `authenticate` loads the active user (`1` round trip) and `requireRole('RECRUITER')` rejects interviewers (`403`). `parseBulkRequest` validates `{ ids, reason }`, deduplicates `ids` (1–100 items, recording `duplicatesIgnored`), and normalizes `reason`. One `findMany` prefetch (`1` round trip) resolves candidate names and current stages so nonexistent IDs short-circuit as `NOT_FOUND` without opening a transaction. Existing IDs run through `transitionWithPlan` at `BULK_CONCURRENCY = 3`, each in its own interactive transaction (`4` round trips per existing candidate). Refusals (`INVALID_TRANSITION`, `STAGE_CONFLICT`) and unexpected errors (`INTERNAL`) are isolated per item, returning `200 OK` with per-candidate outcomes in request order (**2 + 4K round trips** for K existing applications—14 round trips when all 3 exist).
- **Recruiter dismisses a stalled alert, the application advances, stalls again, and the alert returns (`POST /api/alerts/:applicationId/dismiss`):** `authenticate` loads the active user (`1` round trip) and `requireRole('RECRUITER')` blocks interviewers (`403`). `dismissAlert` queries `applications` (`1` round trip) using the stalled predicate (`stage IN (APPLIED, SCREENING, INTERVIEW, OFFER)`, `stageEnteredAt < now - 10d`, `jobOpening.archivedAt IS NULL`); on a miss, `1` fallback `findUnique` distinguishes `404 NOT_FOUND` from `409 NOT_STALLED`. On a match, `prisma.alertDismissal.createMany({ skipDuplicates: true })` (`1` round trip) inserts the exact `stageEnteredAt` millisecond timestamp read from `applications` (`2–3` service round trips). When the candidate later advances (or is rejected and reinstated), `transitionWithPlan` resets `applications.stageEnteredAt` to `now`, so the old dismissal stops matching automatically without cleanup or deletion—and if the candidate sits in the new stage for more than 10 days, `GET /api/alerts` surfaces the alert again.
- **Round-trip budgets for alerts and dashboard:** Excluding `authenticate` (`1` round trip), `GET /api/alerts/count` takes `2` round trips (stalled candidates + matching dismissals, skipping the second when empty), `GET /api/alerts` takes `3` round trips (adds one hydration query for up to 200 items ordered by `stageEnteredAt` ascending), `POST /api/alerts/:applicationId/dismiss` takes `2` to `3` round trips, and `GET /api/dashboard` runs `4` concurrent tasks (`listOpenings`, `interviewsThisWeek` count, `hiresThisMonth` count, and 13-week `createdAt` fetch) across `2` sequential database waves. All four GET endpoints send `Cache-Control: no-store`.

## 6. How data integrity is split

Full schema details live in `docs/schema.md`. At a high level:

| Enforced by PostgreSQL | Enforced by the API |
|---|---|
| Valid enums for roles, stages, and event types | Role-based permissions (recruiter vs. interviewer) |
| Foreign keys and `RESTRICT` delete rules on history | Stage transition rules and human-readable refusal reasons |
| Append-only `application_events` (triggers block `UPDATE`, `DELETE`, `TRUNCATE`) | Record visibility scoping (`404` on out-of-scope lookups) |
| One **active** application per candidate per opening (partial unique index) | Pre-checking active `INTERVIEWER` status on panel assignment (`422`) |
| Lowercase emails, `rejected_from_stage` invariants, required event fields | Optimistic concurrency (`WHERE id = ? AND stage = ?` -> `409`) |
| Unique `(application_id, user_id)` panel membership and `(application_id, stage_entered_at)` dismissals | Strict request body whitelisting (`400` on unknown fields) and idempotent dismiss (`409 NOT_STALLED`) |

**Reapplication rule:** Because the unique index is partial (`WHERE stage <> 'REJECTED'`), a rejected candidate can apply to the same opening again later—creating a fresh application with its own stage and panel while keeping the prior rejected record intact. `GET /api/applications/:id` surfaces `otherApplications` by matching `candidateEmail` so recruiters see prior history, and reinstating an older rejected application while a newer active one exists is blocked with `409 ACTIVE_APPLICATION_EXISTS`.

## 7. Security decisions

- **Password hashing:** `bcryptjs` hashes all passwords. Login runs `bcrypt.compare` even when the email does not exist so response timing and error messages do not reveal valid accounts.
- **JWT hardening:** Tokens are signed and verified strictly with `HS256` (`algorithms: ['HS256']`), expire after 8 hours, and refuse to boot if `JWT_SECRET` is missing or shorter than 32 characters.
- **Client token handling & route guards:** The SPA stores the JWT in `localStorage` (`hp_token`), rehydrates fresh `{ user }` state via `GET /api/auth/me` on startup (retaining the token with a Retry screen on transient network/5xx cold-start failures and clearing once on `401`), blocks unauthorized route subtrees in `RequireRole` before rendering, and never injects raw HTML (`dangerouslySetInnerHTML`).
- **Rate limiting:** Login allows 20 *failed* attempts per 15 minutes per IP (`skipSuccessfulRequests: true`). Counter state lives in memory, which is sufficient for slowing brute-force attempts on a single free-tier instance.
- **Transport & payload limits:** Helmet headers, explicit `CORS_ORIGIN` allowlist (exposing `Content-Disposition` for file downloads), `100kb` JSON body cap, and zero hardcoded credentials.
- **Input whitelisting:** Unknown JSON keys return `400 VALIDATION_ERROR`, and `PATCH /api/applications/:id` explicitly rejects stage or opening changes.

## 8. Deployment and configuration

The Express backend deploys as a Render web service backed by Neon PostgreSQL, and the React SPA deploys on Vercel with `frontend/vercel.json` rewriting all client routes (`/(.*) -> /index.html`).

- **Backend environment variables (Render):** `DATABASE_URL` (pooled, with `connect_timeout=30`), `DIRECT_URL` (unpooled), `JWT_SECRET`, `CORS_ORIGIN` (`https://frontend-seven-cyan-74.vercel.app`), and `NODE_VERSION` (`PORT` defaults to `5000` locally and is injected by Render).
- **Frontend environment variables (Vercel):** `VITE_API_URL` (`https://hiring-pipeline-api-rz1b.onrender.com`) and `VITE_SHOW_DEMO_LOGINS` (`true`).

`backend/package.json` runs `prisma generate` on `postinstall` and defines `npm run migrate` (`prisma migrate deploy`) for production deployments. `prisma.config.ts` reads `process.env.DIRECT_URL ?? ""` instead of throwing via `env("DIRECT_URL")` so build steps that run `prisma generate` before database environment variables are attached still succeed. On the frontend, `npm run build` runs `node scripts/check-import-case.mjs` ahead of `vite build` so filename casing mismatches are caught before Linux deploys.

Because free-tier Render and Neon instances sleep after idle periods, cold starts can take 30–60 seconds. On the backend, `connect_timeout=30` and a `10s` `maxWait` on Prisma interactive transactions absorb the database wake-up delay, while `SIGTERM`/`SIGINT` handlers drain the connection pool cleanly on redeploys. On the frontend, `WakeBanner` polls `GET /api/health` sequentially until the backend responds.

- **Live Frontend (Vercel):** https://frontend-seven-cyan-74.vercel.app
- **Live API (Render):** https://hiring-pipeline-api-rz1b.onrender.com
- **Health Check:** https://hiring-pipeline-api-rz1b.onrender.com/api/health

Demo credentials are documented in `SUBMISSION.md`.

## 9. Testing strategy

- **Backend unit tests** (`cd backend && npm test`, 68 tests): Fast, zero-DB tests using Node's built-in `node:test` runner covering pipeline transitions, input parsers (including bulk request validation), RBAC query scoping, error helpers, timeline summary formatting, panel shaping, CSV escaping/formula-injection guards, bounded-concurrency worker execution, stalled-alert cutoff and exact-timestamp dismissal matching, UTC week/month dashboard bucketing, case-insensitive source sorting, and router-stack checks confirming route order (`/sources` before `/:id`) and immutability (no `PUT`/`PATCH`/`DELETE` routes on timeline or feedback).
- **Frontend unit & component tests** (`cd frontend && npm test`, 24 tests across 7 files): Fast Vitest + React Testing Library suites covering API error parsing and single-shot `401` handling (`client.test.js`), role-based route guards (`RequireRole.test.jsx`), stage/formatting helpers (`lib.test.js`), URL query serialization round-trips (`query.test.js`), accessible `Modal` focus trapping and `Escape` handling (`Modal.test.jsx`), immutable chronological `Timeline` rendering (`Timeline.test.jsx`), and mixed-outcome `BulkResultsModal` reporting (`BulkResultsModal.test.jsx`), paired with build-time import-case validation (`npm run check:imports`).
- **End-to-end smoke scripts** (`backend/scripts/`): Run against the live API and cross-check results directly in PostgreSQL, covering RBAC enforcement, pagination/filter determinism, concurrency conflicts, bulk partial-success outcomes, byte-level UTF-8 BOM CSV export formatting, stalled alert dismissal/reappearance lifecycles, dashboard consistency, scoped sources, reapplication rules, and direct SQL attempts to mutate `application_events` (verifying the database trigger blocks them).
- **Accepted trade-off:** Because `application_events` is append-only, `--mutate` smoke runs create permanent `[smoke]` records (archived at the end of each run) and are executed once locally rather than in automated CI.

## 10. What I chose not to build

| Not built | Why | What changes at 100x scale |
|---|---|---|
| Separate `candidates` table | Adds joins and identity-merge complexity for minimal benefit here; cross-opening history is linked via indexed lowercase email | Introduce a `candidates` entity when recruiters need unified multi-email profiles |
| Database sessions & refresh tokens | Stateless JWT + per-request `isActive` lookup already supports instant account deactivation without hosting Redis | Short-lived access tokens paired with revocable refresh tokens |
| Calendar/interview scheduling | Not required by the spec; `interviewsThisWeek` uses current `INTERVIEW` applications with `stageEnteredAt >= startOfUtcWeek(now)` as a clean proxy | Dedicated `interviews` table with scheduled timestamps and calendar invites |
| Kanban drag-and-drop board | The spec asks for a searchable, paginated list and bulk action results, and single-step stage rules are clearer in a list/detail UI | Add a board view backed by the same list and transition endpoints |
| Background workers & email alerts | Stalled alerts are computed on read with no async dependencies needed | Queue worker sending daily digest emails |
| Redis cache & WebSockets | Dataset size makes live Postgres queries fast and always consistent | Short-TTL caching or summary rollups for dashboard aggregates |
| Streaming CSV export | In-memory buffer is simple and fast at current row counts | Cursor-based streaming directly to the HTTP response |
| Full-text / fuzzy search | Case-insensitive `contains` on name and email handles current volume cleanly | PostgreSQL `pg_trgm` GIN indexes |
| Audit events for contact-info edits | Timeline tracks stage moves, panel changes, and feedback as specified | Add an `EDITED` event type capturing field diffs |
| Least-privilege DB app user | Append-only triggers already block mutations from the API; a separate non-owner role is a natural production hardening step | Split migration owner role from restricted runtime app role |
| CI pipeline & ephemeral test DB | Prioritized shipping complete, tested product features within take-home scope | GitHub Actions running `npm test` and smoke suites against a branch DB |

## 11. What breaks first at 100x

In rough order (see `docs/schema.md` for index details): `ILIKE '%q%'` candidate search triggering sequential scans (no `pg_trgm` trigram index), `COUNT(*)` + `OFFSET` pagination slowing down on deep pages, in-memory weekly bucketing and alert dismissal filtering (move to `date_trunc('week', created_at)` and SQL `NOT EXISTS`), `application_events` table growth, in-memory CSV export buffering (replace with cursor-based streaming directly to the HTTP response), and free-tier connection/storage limits.