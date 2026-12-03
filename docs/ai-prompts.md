# AI Prompts and Development Contributions

## How I Used AI

I used AI as a pair-programming and verification tool throughout Meridian's backend and frontend development, rather than as an autonomous code generator.

I independently designed the database schema, API contracts, role-based access policies, application lifecycle rules, and core system invariants. I then used AI selectively to accelerate implementation, scaffold unit and smoke tests, explore edge cases, and review security, concurrency, and cross-layer consistency.

AI-generated code was never accepted blindly. I reviewed and adapted the output against the existing architecture and project conventions, verified database behavior against the Prisma schema and PostgreSQL constraints, and executed the relevant test suites using `node --test`, Vitest, and Neon PostgreSQL.

The following sections document where AI assisted, what I independently reviewed or refined, and how I verified the resulting implementation.

---

### 1. Unit Testing for Input Validation and RBAC Scoping

> "Generate `node --test` unit suites for `validate.js`, `applicationInput.js`, `openingInput.js`, and `scope.js`, covering invalid pagination bounds, disallowed PATCH fields, stage-filter parsing, and role-based query scoping. Output complete code blocks."

- **AI assistance:** Generated four unit test files containing 30 assertions covering primitive validators, opening and application payload parsers, and Prisma `where` clause generation for `RECRUITER` and `INTERVIEWER` roles.
- **My review and verification:**
  - Audited `src/lib/validate.js` and `src/lib/scope.js` against the API contract instead of relying exclusively on AI-generated assertions.
  - Refined error handling to ensure validation failures consistently returned `VALIDATION_ERROR` with HTTP `400`.
  - Executed the complete test suite using `node --test` and verified all 30 assertions passed.

### 2. Search, Multi-Filter Pagination, and Interviewer Isolation

> "Implement the service and route layer (`openings.js`, `applications.js`, `routes/openings.js`) supporting combined text search, multi-stage filtering, pipeline-order sorting, and strict interviewer query scoping."

- **AI assistance:** Generated Prisma query builders for `listApplications` and `listOpenings`, CRUD handlers, and route-level `requireRole('RECRUITER')` guards.
- **My review and refinements:**
  - Added `{ id: 'asc' }` as a deterministic secondary sort key to prevent pagination inconsistencies when multiple records share the same timestamp.
  - Verified that `applicationScope(user)` was intersected through `AND` at the query layer, preventing interviewers from widening their visibility through parameters such as `jobOpeningId` or `archived=include`.
  - Ensured out-of-scope detail lookups returned HTTP `404` instead of `403`, avoiding disclosure of whether inaccessible records existed.

### 3. End-to-End Testing for Search, Filtering, and Lifecycle Flows

> "Write an end-to-end smoke script (`scripts/smoke-batchA.js`) against the seeded database to verify pagination non-overlap, combined filters, pipeline-order sorting, query validation 400s, RBAC boundaries, and the post-rejection reapplication flow."

- **AI assistance:** Generated a 30-check read-only smoke suite and an opt-in `--mutate` lifecycle test covering opening archive/restore, duplicate active application conflicts (`409 ACTIVE_APPLICATION_EXISTS`), and reapplication after rejection.
- **My review and refinements:**
  - Standardized the fallback server port across smoke scripts and `src/config.js`.
  - Cross-checked the reapplication behavior against the PostgreSQL partial unique index using `WHERE stage <> 'REJECTED'`.
  - Verified that rejected applications did not prevent subsequent applications from the same candidate for the same opening.

### 4. Security Auditing and Database-to-API Invariants

> "Trace a request end-to-end through `app.js`, authentication and rate-limit middleware, services, and `transitions.js`. Identify gaps between PostgreSQL constraints and Express error responses."

- **AI assistance:** Produced a layer-by-layer review covering `helmet`, JSON body error handling, JWT verification with live database `isActive` checks, and conditional `updateMany` concurrency control.
- **My review and refinements:**
  - Cross-checked the analysis against `prisma/schema.prisma` and the `db_constraints` SQL migration.
  - Verified consistency between database-level triggers/`CHECK` constraints and API error responses: HTTP `400` for validation, `409` for active-application and concurrency conflicts, and `422` for invalid stage transitions.
  - Expanded `scripts/smoke-step1.js` to test forged-secret JWTs, unsigned (`alg: "none"`) tokens, security headers, and malformed JSON payloads.

### 5. Application Lifecycle and Concurrent Stage Transitions

> "Review and implement the application transition logic in `src/domain/pipeline.js` and `src/services/transitions.js`. Support advancing, manually moving, rejecting, and reinstating applications while enforcing valid pipeline rules, preserving rejection history, preventing duplicate active applications, and handling concurrent updates safely."

- **AI assistance:** Helped establish a separation between pure business logic and database operations: `src/domain/pipeline.js` validates requested transitions and produces a transition plan, while `src/services/transitions.js` executes the operation inside a Prisma transaction and appends the corresponding application event.
- **My review and refinements:**
  - Verified that applications could advance only one stage at a time, could not move backward or skip stages, and could not advance beyond `HIRED`.
  - Verified that rejection preserved the previous stage in `rejectedFromStage`.
  - Confirmed that reinstatement checked for another active application belonging to the same candidate and job opening before restoring the exact previous stage.
  - Reviewed the conditional `updateMany` operation (`WHERE id = ? AND stage = ?`) to ensure concurrent edits produced `409 STAGE_CONFLICT`.
  - Verified that Prisma `P2002` uniqueness violations were translated into `409 ACTIVE_APPLICATION_EXISTS`.

### 6. Interview Panels, Timeline Serialization, and Feedback

> "Implement interview panel management, timeline event serialization with human-readable summaries, and interviewer feedback submission (`domain/timeline.js`, `domain/panel.js`, `services/panel.js`, `services/timeline.js`, `routes/interviewers.js`)."

- **AI assistance:** Generated pure domain formatters (`describeEvent`, `serializeEvent`, `shapePanel`), strict input parsers (`panelInput.js`), transactional services for interviewer assignment/removal and feedback submission, and Express routes.
- **My review and refinements:**
  - Updated `GET /api/applications` so `archived` defaults to `'include'` for `INTERVIEWER` users while remaining `'exclude'` for recruiters, allowing interviewers to see applications assigned to their panels across active and archived openings.
  - Moved the `application_interviewers` membership check for `POST /api/applications/:id/feedback` inside the same `prisma.$transaction` as the `FEEDBACK` event insertion and `applications.updatedAt` update so a concurrent panel removal cannot race with feedback submission.

### 7. Cross-Platform Import Consistency and Timeline Immutability

> "Generate unit tests (`timeline.test.js`, `panel.test.js`, `errors.test.js`, `immutability.test.js`) and an end-to-end smoke script (`scripts/smoke-batchB.js`) verifying append-only timeline enforcement at both the Express router and PostgreSQL trigger levels."

- **AI assistance:** Generated tests for timeline event descriptions, panel shaping, domain error mapping, Express router-stack immutability checks, and a 47-check smoke suite.
- **What I independently caught and refined:**
  - Identified a filename casing discrepancy (`timeLine.js` versus `'../services/timeline'`) that Windows NTFS silently accepted but would fail on Linux production environments such as Render.
  - Standardized filenames to lowercase across the filesystem and Git index using a two-step rename.
  - Verified through router-stack inspection that timeline and feedback endpoints exposed no `PUT`, `PATCH`, or `DELETE` routes.
  - Executed the `--mutate` smoke suite to verify that PostgreSQL triggers rejected direct `UPDATE`, `DELETE`, and `TRUNCATE` statements against `application_events`.

### 8. Bulk Stage Operations and Secure Pipeline CSV Export

> "Implement bulk advance (`POST /api/applications/bulk/advance`), bulk reject (`POST /api/applications/bulk/reject`), and CSV export (`GET /api/exports/pipeline.csv`) with bounded concurrency, per-candidate outcomes, RFC 4180 quoting, and formula-injection protection."

- **AI assistance:** Helped implement pure helpers (`src/lib/csv.js`, `src/lib/concurrency.js`, `src/domain/bulk.js`, and `src/domain/pipelineexport.js`), extract `transitionWithPlan` from `src/services/transitions.js`, build bulk and export services and routes, and generate 15 unit tests plus `scripts/smoke-batchC.js`.
- **My review and refinements:**
  - Verified that `/api/applications/bulk` was mounted before `/api/applications` in `src/app.js`, preventing Express from interpreting `"bulk"` as an `:id` parameter.
  - Exposed `Content-Disposition` through CORS headers to support browser downloads.
  - Audited `escapeCell` to ensure string values beginning with formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) were protected against spreadsheet formula injection.
  - Confirmed numeric `days_in_stage` values and ISO timestamps retained their intended formatting.

### 9. Byte-Level UTF-8 BOM Verification for CSV Export

> "Write an end-to-end smoke script verifying the CSV export response headers, UTF-8 BOM prefix, CRLF line endings, and formula-injection quoting."

- **AI assistance:** Generated a smoke suite covering `/api/exports/pipeline.csv` response headers, row filtering, and CSV escaping.
- **What I independently caught and refined:**
  - Identified that `await res.text()` in Fetch follows the WHATWG decoding behavior and strips a leading UTF-8 BOM (`0xEF 0xBB 0xBF`).
  - Modified `fetchCsv` in `scripts/smoke-batchC.js` to inspect raw response bytes using `Buffer.from(await res.arrayBuffer())` before UTF-8 decoding, verifying the actual wire-level BOM bytes across all 38 `--mutate` checks.

### 10. Stalled-Alert Dismissal and Dashboard UTC Boundary Testing

> "I want alert dismissals keyed on `(application_id, stage_entered_at)` so advancing or reinstating clears the dismissal automatically without deleting rows, and dashboard weekly charts bucketed into 13 Monday-start UTC weeks. Review this design for edge cases and scaffold the unit tests and a smoke script."

- **AI assistance:** Helped scaffold boundary tests for `stageEnteredAt < now - 10d`, exact-timestamp dismissal matching, year-boundary UTC Monday bucketing, and `scripts/smoke-batchD.js`.
- **My review and refinements:**
  - Kept `src/domain/alerts.js` and `src/domain/dashboard.js` independent of `config.js`, injecting `days` and `now` explicitly so unit tests could run without environment secrets.
  - Reused `daysInStage` from `src/domain/pipelineexport.js` to maintain consistent stalled-duration calculations across alerts and CSV exports.
  - Verified the dismissal key used the stage-entry timestamp, allowing a new stage entry to have a separate dismissal record without deleting historical rows.

### 11. Pre-Frontend Review: Dashboard Metrics, Scoped Sources, and Build Hardening

> "During my pre-frontend review I caught three gaps: `interviewsThisWeek` uses a rolling 7-day event query that still counts rejected candidates, the UI has no endpoint for distinct `source` filter values, and `prisma.config.ts` calls `env('DIRECT_URL')` which can fail during `postinstall`. Help me refactor those cleanly without touching the schema."

- **Decisions and refinements:**
  - **Dashboard metric alignment:** Replaced the rolling seven-day event query for `interviewsThisWeek` with a state-based `prisma.application.count` on active `INTERVIEW` rows entered on or after `startOfUtcWeek(now)`. This excludes rejected candidates, includes reinstated applications, uses the `(stage, stage_entered_at)` index, and aligns with the Monday-start UTC weekly chart.
  - **Scoped source suggestions:** Added `GET /api/applications/sources`, reusing `applicationScope(user)`, `archivedFilter`, and role-based `archived` defaults so the frontend source filter reflects the caller's actual visibility.
  - **Production build hardening:** Standardized the default port to `5000` across `.env.example` and `src/config.js`, added `"migrate": "prisma migrate deploy"`, and changed `prisma.config.ts` to use `process.env.DIRECT_URL ?? ""` so `prisma generate` runs cleanly during Render builds without requiring `DIRECT_URL` at build time.

### 12. Frontend Foundation, Authentication Rehydration, and Cold-Start Handling

> "Build Phase 1 of the Meridian frontend using pinned React 18, Vite 5, Tailwind 3.4, React Router 6, and Vitest with zero runtime UI, icon, chart, or state libraries: `api/client.js`, `AuthContext`, `AlertCountContext`, `WakeBanner`, `RequireRole`, `Layout`, `Login`, and `scripts/check-import-case.mjs`."

- **AI assistance:** Helped scaffold the frontend foundation, including the API client wrapper with structured error parsing and single-shot `401` handling, authentication context and role-gated routing, alert-count context and sequential `/api/health` wake-up banner, login and layout components, and Vitest suites (`client.test.js` and `RequireRole.test.jsx`).
- **My review and refinements:**
  - Preserved authentication tokens during transient network and `5xx` errors while `/api/auth/me` was rehydrating after startup.
  - Implemented a Retry screen instead of logging users out during backend cold starts.
  - Gated `AlertCountContext` polling so interviewer accounts never call recruiter-only endpoints.

### 13. URL-Driven Applications, Server-Side Filtering, and Accessible Modals

> "Implement Phase 2: URL query serialization (`lib/query.js`, `useListFilters`), debounced server search, `/api/applications/sources` datalist suggestions, accessible `Modal` focus-trapping, `ApplicationFormModal`, `ApplicationsTable`, and unit tests."

- **AI assistance:** Helped implement URL-synchronized filter state, debounced server search, a server-paginated applications table, create/edit candidate modal functionality, and tests (`lib.test.js`, `query.test.js`, `Modal.test.jsx`).
- **My review and refinements:**
  - Stored `onClose` in a ref inside `Modal.jsx` and kept `[open]` as the sole `useEffect` dependency so parent re-renders during controlled input changes never steal focus back to the modal's close button.
  - Guarded `/api/openings` fetches using `isRecruiter(user)` to prevent unnecessary recruiter-only requests from interviewer accounts.

### 14. Application Details, Stage Actions, Panel Management, and Import Checks

> "Implement Phase 3: `ApplicationDetail`, `StageActions` (one-step `Advance`, `Move to stage` surfacing `422 INVALID_TRANSITION` verbatim, `Reject` modal, `Reinstate`), `PanelCard`, `FeedbackForm`, immutable `Timeline`, and `Timeline.test.jsx`."

- **AI assistance:** Helped scaffold the role-aware application detail page, stage transition controls, panel assignment card, interviewer feedback composer, immutable timeline display, and `Timeline.test.jsx`.
- **My review and refinements:**
  - Refetched `getApplication`, `getTimeline`, and `refreshAlertCount` after each mutation instead of merging potentially incomplete write responses into local state.
  - Enforced exact PascalCase component filenames, including `Timeline.jsx`.
  - Integrated `npm run check:imports` into the build verification process to catch import-casing issues before Vercel Linux builds.

### 15. Bulk Frontend Operations, Authenticated CSV Export, and Job Openings

> "Implement Phase 4: per-page selection (`BulkBar`, `BulkResultsModal`), authenticated Blob CSV export (`downloadPipelineCsv` + `saveBlob`), `Openings`, `OpeningDetail`, and `BulkResultsModal.test.jsx`."

- **AI assistance:** Helped implement the sticky bulk selection bar, confirmation modal, mixed-outcome results modal, authenticated `Blob`-based CSV downloader, job opening management screens, and `BulkResultsModal.test.jsx`.
- **My review and refinements:**
  - Ensured bulk selection was cleared whenever the page, filters, or sort order changed, preventing stale selections from affecting subsequent operations.
  - Extracted the dated filename from the `Content-Disposition` header during CSV downloads.
  - Verified that `BulkResultsModal` displayed both summary totals and individual row-level status badges correctly.

### 16. Recruiter Dashboard, 13-Week SVG Chart, and Stalled Alerts

> "Implement Phase 5: `Dashboard` with four KPI cards, stage breakdown bars, a zero-dependency inline SVG 13-week chart (`WeeklyChart`) with integer Y-axis scaling and a screen-reader table, and `Alerts` with server `daysInStage` and `409 NOT_STALLED` handling."

- **AI assistance:** Helped scaffold the recruiter overview dashboard, KPI cards, stage breakdown visualization, custom SVG 13-week chart, and stalled-alert queue with dismissal handling.
- **My review and refinements:**
  - Handled zero-count datasets in `computeNiceScale`, using `max: 4` and `ticks: [0, 1, 2, 3, 4]` to avoid division-by-zero behavior.
  - Paired the SVG chart with a visually hidden (`sr-only`) HTML data table to make the chart's information accessible to screen readers.
  - Synchronized alert dismissal actions with the sidebar alert badge count to keep the interface consistent.

---

AI accelerated implementation and testing across Meridian, while the architectural decisions, business rules, authorization boundaries, and acceptance criteria remained under my control. I used it to explore implementation approaches, generate test scaffolding, and identify potential edge cases, then reviewed the generated code against the existing system, refined behavior where necessary, and verified the final implementation through automated tests and database-level checks—treating AI output as a proposal requiring engineering review rather than a substitute for system ownership.