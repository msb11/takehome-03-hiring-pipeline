# AI Prompts

## How I Used AI

I designed the schema, API contracts, permission model, and state-transition rules myself, and used AI selectively as a pair programmer—mainly to bounce edge cases off, scaffold unit and smoke test suites faster, and double-check security and concurrency boundaries. Every generated file was reviewed line by line, edited to match my conventions, and verified against `node --test` and Neon PostgreSQL.

---

### 1. Scaffolding Unit Tests for Input Parsers and RBAC Scoping
> "Generate `node --test` unit suites for `validate.js`, `applicationInput.js`, `openingInput.js`, and `scope.js` covering invalid pagination bounds, disallowed PATCH fields, stage-filter parsing, and role-based query scoping. Output complete code blocks."

- **What I got back:** Four unit test files (30 assertions total) testing primitive validators, opening/application payload parsers, and Prisma `where` clause generation for `RECRUITER` vs. `INTERVIEWER` roles.
- **What I corrected:** Audited each validator module (`src/lib/validate.js`, `src/lib/scope.js`) directly against the API contract rather than relying blindly on generated assertions, tightening error codes (`VALIDATION_ERROR` 400s) and verifying all 30 tests passed via `node --test`.

### 2. Implementing Search, Multi-Filter Pagination, and Interviewer Isolation
> "Implement the service and route layer (`openings.js`, `applications.js`, `routes/openings.js`) supporting combined text search, multi-stage filtering, pipeline-order sorting, and strict interviewer query scoping."

- **What I got back:** Prisma query builders for `listApplications` and `listOpenings`, CRUD handlers, and route-level `requireRole('RECRUITER')` guards.
- **What I corrected:**
  - Added `{ id: 'asc' }` as a deterministic secondary sort tie-breaker so rows sharing timestamps do not duplicate or skip across pages.
  - Confirmed `applicationScope(user)` is intersected via `AND` at the query layer so an interviewer passing `jobOpeningId` or `archived=include` cannot widen their visibility beyond assigned applications, and ensured out-of-scope detail lookups return `404` rather than `403` to avoid leaking record existence.

### 3. Building the End-to-End Smoke Suite for Search, Filtering, and Lifecycle Flows
> "Write an end-to-end smoke script (`scripts/smoke-batchA.js`) against the seeded database that verifies pagination non-overlap, combined filters, pipeline-order sorting, query validation 400s, RBAC boundaries, and the post-rejection reapplication flow."

- **What I got back:** A 30-check read-only suite plus an opt-in `--mutate` lifecycle test covering opening archive/restore, duplicate active application conflicts (`409 ACTIVE_APPLICATION_EXISTS`), and reapplication after rejection.
- **What I corrected:** Aligned the fallback server port across smoke scripts and `src/config.js`, and verified the reapplication assertions directly against the PostgreSQL partial unique index (`WHERE stage <> 'REJECTED'`).

### 4. Auditing Security Boundaries and DB-to-API Invariants
> "Trace a request end-to-end through `app.js`, auth/rate-limit middleware, services, and `transitions.js`, and check for gaps between our PostgreSQL constraints and Express error responses."

- **What I got back:** A layer-by-layer trace covering `helmet`, JSON body error handling, JWT verification with live `isActive` database checks, and conditional `updateMany` concurrency control.
- **What I corrected:** Cross-checked the trace against `prisma/schema.prisma` and the `db_constraints` SQL migration to ensure database-level triggers/CHECKs and API-level errors (`400` validation vs. `409` active-application/concurrency conflicts vs. `422` invalid stage transitions) matched cleanly, and expanded `scripts/smoke-step1.js` to explicitly test forged-secret JWTs, unsigned (`alg: "none"`) tokens, security headers, and malformed JSON payloads.

### 5. Implementing and Validating Application Stage Transitions
> "Review and implement the application transition logic in `src/domain/pipeline.js` and `src/services/transitions.js`. Support advancing, manually moving, rejecting, and reinstating applications while enforcing valid pipeline rules, preserving rejection history, preventing duplicate active applications, and handling concurrent updates safely."

- **What I got back:** A separation between pure pipeline business rules and database operations: `src/domain/pipeline.js` validates requested transitions and returns a transition plan, while `src/services/transitions.js` executes the change inside a Prisma transaction and creates the corresponding application event.
- **What I corrected:**
  - Verified that applications move only one stage forward at a time, cannot move backward or skip stages, and cannot advance beyond `HIRED`.
  - Confirmed that rejection stores the previous stage in `rejectedFromStage` and reinstatement checks for another active application belonging to the same candidate and job opening before restoring that exact stage.
  - Verified the conditional `updateMany` (`WHERE id = ? AND stage = ?`) returning `409 STAGE_CONFLICT` on concurrent edits and translating Prisma `P2002` violations into `409 ACTIVE_APPLICATION_EXISTS`.

### 6. Implementing Interview Panels, Timeline Summaries, and Feedback
> "Implement interview panel management, timeline event serialization with human-readable summaries, and interviewer feedback submission (`domain/timeline.js`, `domain/panel.js`, `services/panel.js`, `services/timeline.js`, `routes/interviewers.js`)."

- **What I got back:** Pure domain formatters (`describeEvent`, `serializeEvent`, `shapePanel`), strict input parsers (`panelInput.js`), transactional services for assigning/removing interviewers and appending feedback, and Express routes.
- **What I corrected:**
  - Updated `GET /api/applications` so `archived` defaults to `'include'` for `INTERVIEWER` users (while staying `'exclude'` for recruiters), ensuring interviewers see every application on their panel across both active and archived openings.
  - Moved the `application_interviewers` membership check for `POST /api/applications/:id/feedback` inside the same `prisma.\$transaction` as the `FEEDBACK` event insert and `applications.updatedAt` update so a concurrent panel removal cannot race with feedback submission.
  - Stripped inline comments from the modified files to keep the codebase consistent.

### 7. Fixing File-Casing Mismatches for Linux Deployment & Verifying Timeline Immutability
> "Generate unit tests (`timeline.test.js`, `panel.test.js`, `errors.test.js`, `immutability.test.js`) and an end-to-end smoke script (`scripts/smoke-batchB.js`) verifying append-only timeline enforcement at both the Express router and PostgreSQL trigger levels."

- **What went wrong:**
  1. `src/domain/timeLine.js` and `src/services/timeLine.js` were saved with an uppercase `L` while `src/routes/applications.js` imported `'../services/timeline'`. Windows NTFS ignored the casing difference, but VS Code's analyzer flagged a casing mismatch (`differs from already included file name ... only in casing`), which would have crashed on Render (Linux) with `MODULE_NOT_FOUND`.
  2. When verifying file line counts after stripping comments, the check expected 268 lines for `scripts/smoke-batchB.js` instead of the actual 267 lines.
- **What I did about it:**
  - Performed a two-step rename through a temporary filename (`timeLine.js` -> `timeline.tmp.js` -> `timeline.js`), verified Git's index via `git ls-files "*timeline*"` so Windows Git did not retain cached uppercase paths, and reloaded VS Code's language server to clear the stale file root.
  - Verified syntax with `node --check`, ran all 42 unit tests (`npm test`, including router-stack reflection confirming zero `PUT`/`PATCH`/`DELETE` routes on timeline or feedback paths), and executed all 47 read/write smoke checks (`--mutate`) verifying that PostgreSQL triggers reject direct `UPDATE`, `DELETE`, and `TRUNCATE` calls on `application_events`.

### 8. Implementing Bulk Stage Transitions and Pipeline CSV Export
> "Implement bulk advance (`POST /api/applications/bulk/advance`), bulk reject (`POST /api/applications/bulk/reject`), and CSV export (`GET /api/exports/pipeline.csv`) with bounded concurrency, per-candidate outcomes, RFC 4180 quoting, and formula-injection protection."

- **What I got back:** Pure helpers (`src/lib/csv.js`, `src/lib/concurrency.js`, `src/domain/bulk.js`, `src/domain/pipelineexport.js`), `transitionWithPlan` refactored out of `src/services/transitions.js`, bulk/export services and routes, 15 new unit tests (57 total), and an end-to-end smoke script (`scripts/smoke-batchC.js`).
- **What I corrected:**
  - Verified that `/api/applications/bulk` is mounted before `/api/applications` in `src/app.js` so Express does not treat `"bulk"` as an `:id` parameter, and that `Content-Disposition` is listed in `exposedHeaders` for CORS downloads.
  - Confirmed that `escapeCell` guards formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) only on string cells while leaving numeric `days_in_stage` and ISO timestamps unguarded.

### 9. Fixing UTF-8 BOM Verification in `fetch()` During CSV Smoke Testing
> "Write an end-to-end smoke script verifying the CSV export response headers, UTF-8 BOM prefix, CRLF line endings, and formula-injection quoting."

- **What went wrong:**
  1. The smoke test checked `csvRes.text.startsWith('\uFEFF')` after calling `await res.text()`. Under the WHATWG Fetch specification, `res.text()` automatically decodes UTF-8 and strips a leading BOM (`0xEF 0xBB 0xBF`), causing the BOM check to report `bom: false` even though Express sent the BOM bytes on the wire.
  2. The initial verification summary expected 58 unit tests instead of the actual 57 (`42 + 15`).
- **What I did about it:**
  - Updated `fetchCsv` in `scripts/smoke-batchC.js` to read raw response bytes via `Buffer.from(await res.arrayBuffer())` and inspect `bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf` directly before decoding to UTF-8, confirming all 27 read-only and 38 `--mutate` smoke checks passed.
  - Audited all `test(...)` blocks across the 5 new unit test files (`3 + 2 + 3 + 3 + 4 = 15`) to confirm full coverage across all 57 passing unit tests.

### 10. Stress-Testing Stalled-Alert Dismissal Boundaries and Dashboard UTC Math
> "I want alert dismissals keyed on `(application_id, stage_entered_at)` so advancing or reinstating clears the dismissal automatically without deleting rows, and dashboard weekly charts bucketed into 13 Monday-start UTC weeks. Review this design for edge cases and scaffold the unit tests and a smoke script."

- **What I used it for:** Sanity-checking millisecond boundary conditions (`stageEnteredAt < now - 10d`, exact-instant `Date` comparisons, year-boundary UTC Mondays) and scaffolding `test/alerts.test.js`, `test/dashboard.test.js`, and `scripts/smoke-batchD.js`.
- **What I caught and adjusted:**
  - Kept `src/domain/alerts.js` and `src/domain/dashboard.js` strictly free of `config.js` imports (passing `days` and `now` explicitly) so unit tests run without needing `JWT_SECRET` set in the environment.
  - Reused `daysInStage` from `src/domain/pipelineexport.js` instead of duplicating day-flooring logic.
  - Caught a stale expected line count in the verification snippet (`431` vs. the actual `555` lines in `scripts/smoke-batchD.js`) while auditing every saved file before running the smoke suite against Neon.

### 11. Pre-Frontend Code Review: Metric Alignment, Scoped Sources, and Render Build Hardening
> "During my pre-frontend review I caught three gaps: `interviewsThisWeek` uses a rolling 7-day event query that still counts rejected candidates, the UI has no endpoint for distinct `source` filter values, and `prisma.config.ts` calls `env('DIRECT_URL')` which can fail during `postinstall`. Help me refactor those cleanly without touching the schema."

- **Decisions I made before coding:**
  - Switched `interviewsThisWeek` to a single state-based `prisma.application.count` on current `INTERVIEW` rows entered on or after `startOfUtcWeek(now)` so it drops rejected candidates, counts reinstatements, uses the `(stage, stage_entered_at)` index, and aligns with the Monday-start UTC weekly chart.
  - Specified that `GET /api/applications/sources` must reuse `applicationScope(user)`, `archivedFilter`, and the exact same role-based `archived` defaults (`exclude` for recruiters, `include` for interviewers, plus optional `?archived=`) so the frontend dropdown always matches the visible list.
  - Standardized the default port to `5000` across `.env.example` and `src/config.js`, added `"migrate": "prisma migrate deploy"`, and changed `prisma.config.ts` to `process.env.DIRECT_URL ?? ""`.
- **What went wrong during verification & how I resolved it:**
  - Testing `npx prisma generate` with `DIRECT_URL` unset hit a Windows `EPERM` rename error on `query_engine-windows.dll.node` because `nodemon` in Terminal A held the DLL open, and PowerShell complained on `Remove-Item Env:DIRECT_URL` because assigning `""` already removed the env var. I stopped the dev server, verified `prisma generate` cleanly using `DOTENV_CONFIG_PATH=".env.nonexistent"`, restarted the API, and confirmed all 68 unit tests and all read-only smoke checks passed.