# Submission

## Links

- **GitHub repository:** https://github.com/msb11/takehome-03-hiring-pipeline
- **Live application:** https://frontend-seven-cyan-74.vercel.app
- **Backend API (Render):** https://hiring-pipeline-api-rz1b.onrender.com
- **API health check:** https://hiring-pipeline-api-rz1b.onrender.com/api/health

## Notes for the reviewer

- **Cold starts (30–60s):** Both the Render API and Neon PostgreSQL run on free tiers and sleep after idle periods. The app includes a `WakeBanner` that polls `/api/health` sequentially on load and clears automatically as soon as the backend is ready.
- **One-click demo sign-in:** The `/login` screen includes quick-fill buttons for both roles, or you can enter the credentials below directly.
- **Role isolation:** Sign in as an Interviewer and try visiting `/dashboard`, `/openings`, or `/alerts` directly to verify role-gated routing, or query an unassigned application ID to verify `404` out-of-scope isolation.
- **Server-enforced stage rules:** On any candidate detail page, **Advance** moves one stage forward, while **Move to stage** deliberately lets you attempt a skipped or backward stage so you can see the server's `422 INVALID_TRANSITION` refusal verbatim.
- **Automated tests:** Run `cd backend && npm test` (68 passing `node --test` unit tests) and `cd frontend && npm test` (24 passing Vitest component/unit tests). Detailed design docs live in [`docs/`](docs/).

## Demo credentials

| Role | Email | Password |
|------|-------|----------|
| Recruiter (Priya Sharma) | `recruiter@demo.com` | `DemoPass123!` |
| Interviewer (Arjun Verma) | `interviewer1@demo.com` | `DemoPass123!` |
| Interviewer (Meera Nair) | `interviewer2@demo.com` | `DemoPass123!` |

## Stack

| Layer | What you used | Why |
|-------|---------------|-----|
| Frontend | React 18, Vite 5, Tailwind CSS 3.4, React Router 6, Vitest (zero runtime UI, icon, chart, or state libraries) | Fast builds, small bundle (~80 kB gzipped), and zero third-party abstractions hiding how routing, focus-trapped modals, SVG charts, and authenticated CSV downloads work. |
| Backend | Node.js 22, Express 5, Prisma 6, `bcryptjs`, `jsonwebtoken`, `helmet`, `express-rate-limit` | Thin HTTP routes over pure, zero-DB domain modules (`domain/` and `lib/`) so core rules run in milliseconds under `node --test` and are reused across single, bulk, alert, and dashboard paths. |
| Database | PostgreSQL on Neon (pooled `DATABASE_URL` for runtime; direct `DIRECT_URL` for migrations/seed) | Enforces data integrity independently of application code via native enums, a partial unique index, `CHECK` constraints, and append-only triggers on `application_events`. |
| Hosting | Vercel (frontend SPA), Render (API web service), Neon (`us-east-2` PostgreSQL) | Free-tier HTTPS deployments with automatic Git pushes, SPA route rewrites (`frontend/vercel.json`), and US East proximity between Render and Neon. |

## Goal checklist

| # | Goal | Status | Notes |
|---|------|--------|-------|
| 1 | Authentication & role-based access control | Done | HS256 JWT auth with per-request `isActive` DB checks, `RECRUITER`/`INTERVIEWER` guards, query-level `applicationScope(user)`, and `404` on out-of-scope lookups. |
| 2 | Job openings management | Done | Create, edit, open/close, and archive/restore openings with live per-stage candidate counts; archived openings stay hidden by default without losing history. |
| 3 | Candidate applications & reapplication rules | Done | Create and edit applications with strict input whitelisting; partial unique index (`WHERE stage <> 'REJECTED'`) blocks active duplicates while allowing post-rejection reapplication, with `otherApplications` linked by lowercase email. |
| 4 | Pipeline stage progression & concurrency | Done | Single-step forward progression (`Applied -> Screening -> Interview -> Offer -> Hired`), reject from any active stage, reinstate to exact `rejected_from_stage`, and conditional `UPDATE ... WHERE id = ? AND stage = ?` returning `409 STAGE_CONFLICT`. |
| 5 | Search, multi-filter, sort & server-side pagination | Done | URL-driven query state (`q`, `jobOpeningId`, `stage`, `source`, `archived`, `sort`, `order`, `page`, `pageSize`), debounced search, scoped `/api/applications/sources` suggestions, and deterministic `{ id: 'asc' }` tie-breakers. |
| 6 | Interview panels & interviewer feedback | Done | Recruiters assign/remove active interviewers; assigned interviewers see all their panel applications (including archived openings) and submit feedback checked inside a single transaction. |
| 7 | Append-only application timeline | Done | Every create, stage move, reject, reinstate, panel change, and feedback writes to `application_events`; enforced by zero mutation routes and PostgreSQL triggers blocking `UPDATE`, `DELETE`, and `TRUNCATE`. |
| 8 | Bulk stage advance & reject | Done | Per-page selection (up to 100 IDs), confirmation modal, bounded concurrency (`3`), independent per-item transactions, and a results modal showing `Requested`, `Succeeded`, `Refused`, and per-candidate reasons. |
| 9 | Pipeline snapshot CSV export | Done | Authenticated `Blob` download (`GET /api/exports/pipeline.csv`) of active stages in non-archived openings with UTF-8 BOM, CRLF line endings, RFC 4180 quoting, and formula-injection escaping. |
| 10 | Recruiter dashboard & stalled-candidate alerts | Done | Four KPI cards, opening/stage breakdowns, zero-dependency 13-week UTC inline SVG chart (with `sr-only` data table), and >10-day stalled alerts with idempotent `(application_id, stage_entered_at)` dismissals. |

## How much time did you actually spend?

**26.0 hours** across 8 focused sessions against an initial estimate of **23.5 hours** (+2.5h variance). Most of the extra time went into verifying PostgreSQL triggers and `CHECK` constraints directly on Neon, catching Windows/Linux filename-casing mismatches before Render and Vercel builds, verifying raw UTF-8 BOM bytes in CSV smoke tests, and running live end-to-end QA across both roles. Full session breakdown is in [`docs/plan.md`](docs/plan.md).

## What would you do next, with another 12 hours?

1. **Scale read bottlenecks in SQL:** Add `pg_trgm` GIN indexes on `candidate_name` and `candidate_email` for substring search, replace in-memory 13-week bucketing and alert dismissal filtering with SQL `date_trunc('week', created_at)` and `WHERE NOT EXISTS`, and stream CSV rows via a cursor.
2. **Database role separation:** Split the Neon migration owner role from a least-privilege runtime application role that lacks `UPDATE`, `DELETE`, `TRUNCATE`, and `DROP TRIGGER` permissions on `application_events`.
3. **CI and browser E2E coverage:** Add a GitHub Actions workflow running backend `node --test`, frontend Vitest, `npm run check:imports`, and a Playwright E2E suite against an ephemeral Neon branch database.
4. **Redis-backed rate limiting and token revocation:** Move login rate limiting out of process memory and pair short-lived access tokens with `HttpOnly` refresh cookies under a shared custom domain.

## What are you least happy with in this codebase, and why?

- **In-memory dashboard bucketing and alert matching:** `getDashboard` loads 13 weeks of `createdAt` timestamps and `alerts` compares stalled rows against dismissals in Node memory. Keeping that logic in pure JavaScript made boundary testing fast and kept the code free of raw SQL, but it is the first thing I would push down into PostgreSQL as volume grows.
- **Full refetch after every frontend write:** After any stage transition, panel edit, or feedback submission, the detail page refetches `GET /applications/:id`, `/timeline`, and `/alerts/count`. It guarantees zero drift between client state and server-generated timeline summaries, at the cost of an extra network round-trip on every write.
- **`localStorage` JWT and in-memory login rate limiter:** Storing the JWT in `localStorage` avoided cross-site cookie friction between `vercel.app` and `onrender.com`, and in-memory rate limiting avoided provisioning Redis on a free tier—both are practical trade-offs for this deployment, though neither is what I would ship for a multi-instance production deployment under a shared domain.
- **Permanent `[smoke]` records from `--mutate` runs:** Because `application_events` is strictly append-only, mutating smoke scripts archive their test openings rather than deleting them. Running those scripts against an isolated ephemeral test database instead of the shared dev database would keep demo data cleaner.