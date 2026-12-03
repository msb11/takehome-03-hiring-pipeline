# Decisions

## 1. Neon Postgres, with a pooled and a direct connection
- **Status:** implemented, commit `1606b7d` (CLI moved to the direct URL in `prisma.config.ts`)
- **Chose:** Neon, with `DATABASE_URL` (PgBouncer pooler) for the running app and `DIRECT_URL` (unpooled) for the Prisma CLI and the seed script.
- **Rejected:** Supabase (the brief's suggestion, but nothing else in my stack depended on it), and a single connection string for everything.
- **Why:** The pooler suits many short app requests. Migrations take DDL locks and can misbehave through PgBouncer's transaction mode.
- **Cost I accepted:** Two env vars to keep in sync across local, Render and CI.
- **Note:** I first assumed the CLI used `directUrl` from `schema.prisma`; the host in the `migrate dev` output showed it used the pooler. Fixed by pointing `prisma.config.ts` at `DIRECT_URL`, and verified by checking the host in `migrate status`.

## 2. Native Postgres enums instead of string columns
- **Status:** implemented
- **Chose:** Enums for `Role`, `JobStatus`, `Stage` and `EventType`.
- **Rejected:** `TEXT` columns with application-side validation, and `TEXT` plus CHECK constraints.
- **Why:** A typo like `"Screning"` can never be stored, and every `WHERE stage = ...` query is guaranteed to see every row, even if an API check has a bug.
- **Cost I accepted:** Adding a stage needs a migration. For a fixed hiring pipeline I want that friction.

## 3. Current state on `applications`, plus an append-only event log
- **Status:** implemented, commits `908c02b`, `401d0b7`
- **Chose:** Store `stage` and `stage_entered_at` on `applications`, and write every change to `application_events` in the same transaction.
- **Rejected:** Deriving the current stage from the latest event on every read (needs a subquery or window function per row in the list, funnel counts and stall query), and event-sourcing with a full replay.
- **Why:** The list endpoint filters, sorts and counts by stage constantly. Reads should be a plain indexed column.
- **Cost I accepted:** Two sources of truth that can drift. Mitigation: exactly one transition function changes them, inside one transaction, and it is the only code path used by single moves, bulk actions and reinstatement.

## 4. Alert dismissals keyed on `(application_id, stage_entered_at)`
- **Status:** implemented in the schema; the dismissal logic is `planned`
- **Reversed during design:** I first planned `unique(application_id, stage)` and deleting the dismissal row when an application is reinstated, so a reinstated candidate could stall and alert again. I changed it before writing any code, for two reasons. Deleting rows throws away audit data. And a cleanup rule has to be remembered in every code path that moves a stage; one missed path means an alert is silenced forever.
- **Chose:** Each dismissal stores the `stage_entered_at` it applied to. An alert is hidden only if a dismissal matches the application's current `stage_entered_at`. Advancing and reinstating both change that value, so the old dismissal stops matching with no cleanup.
- **Rejected:** A `dismissed` boolean on the application; delete-on-reinstate.
- **Cost I accepted:** The dismissal must store the exact timestamp read from the application row, because a recomputed value could differ by precision. Also an extra `stage` column that is redundant, kept for a readable audit trail.

## 5. Candidate details embedded on `applications`; partial unique index per opening
- **Status:** implemented, commits `b33560f`, `401d0b7`
- **Chose:** `candidate_name` and `candidate_email` live on `applications` (with `candidate_email` indexed and lowercased via `CHECK` plus Express), and uniqueness per opening is enforced via a PostgreSQL partial unique index on `(job_opening_id, candidate_email) WHERE stage <> 'REJECTED'`.
- **Rejected:** A separate `candidates` table (the cleaner model for deduplication), and an unconditional `unique(job_opening_id, candidate_email)` constraint (initially considered to force in-place reinstatement).
- **Why:** Reinstating an existing row fits a short-term mistaken rejection, but breaks when a candidate is rejected and reapplies months later—they need a fresh application ID, stage timeline, and panel instead of mutating a closed record. The partial unique index blocks duplicate active applications to the same opening while letting a rejected candidate submit a new application later, with prior attempts across the same or other openings still findable via indexed lowercase `candidate_email` (including Kavita Rao's cross-opening case in the seed).
- **Cost I accepted:** Prisma cannot express partial unique indexes in `schema.prisma`, so the index lives in a hand-written SQL migration and removes the generated compound `findUnique` selector. No automatic dedupe exists across openings, and the API must translate partial-index constraint violations on active applications into a clear conflict response instead of a raw database error.

## 6. A searchable, paginated list instead of a Kanban board
- **Status:** implemented (frontend Phase 2)
- **Chose:** Spend the frontend time on a server-side list: text search, filters, sorting, pagination with total count, and bulk actions.
- **Rejected:** A drag-and-drop pipeline board, which my first plan included.
- **Why:** The brief requires the list and the bulk results dialog and never mentions a board. A board is a stretch feature, and drag-and-drop would also make the one-step-at-a-time rule awkward to present.
- **Cost I accepted:** A less visual pipeline view. The dashboard's per-stage breakdown covers the "see the funnel at a glance" need.

## 7. Reinstating resets `stage_entered_at`
- **Status:** implemented, commit `908c02b`
- **Chose:** A reinstated application restores `rejected_from_stage` and sets `stage_entered_at` to the reinstatement time.
- **Rejected:** Preserving the original `stage_entered_at`.
- **Why:** Otherwise a candidate rejected months ago would reappear as instantly "stalled" for no reason a recruiter could act on.
- **Cost I accepted:** Time spent in the stage before rejection is not counted. The timeline still has the full history.

## 8. Database-level guardrails in a hand-written migration
- **Status:** implemented and verified, commit `704e491`
- **Chose:** A separate `db_constraints` migration with CHECK constraints and triggers: lowercase emails, `rejected_from_stage` consistency, required fields per event type, interviewer-only panels, and append-only `application_events`.
- **Rejected:** Relying only on application checks, and "we just don't expose an edit endpoint" for immutability.
- **Why:** The brief says history cannot be rewritten. A promise in the API layer does not stop a bug or a direct query. I proved each rule by running the violating SQL against Neon (see `schema.md`).
- **Cost I accepted:** Triggers and CHECKs are invisible to Prisma and need hand-written SQL. The table owner can still drop a trigger, so this protects against bugs, not a malicious owner (a restricted app role would, and is a next step). `TRUNCATE` is blocked too, so re-seeding uses `prisma migrate reset`.

## 9. One seed helper that builds history from a target state
- **Status:** implemented, commits `7d81230`, `b646e32`
- **Chose:** `seedApplication()` takes a final stage, ages and a panel, and generates the whole event chain with backdated timestamps. The seed runs in one transaction, uses dates relative to now, and refuses to run with `NODE_ENV=production` unless overridden.
- **Rejected:** Hand-writing events per application (my first seed did this and produced a timeline saying "moved today" while the stall alert said "12 days"), and fixed calendar dates that would go stale.
- **Why:** The demo has to show the system doing something, and a timeline that contradicts the data would look like a bug.
- **Cost I accepted:** The helper is more code than a few inserts, and the seed only runs on an empty database.

## 10. Stateless JWT auth with an `isActive` check on every request
- **Status:** implemented, commit `908c02b`
- **Chose:** JWTs, no sessions table, and the auth middleware loads the user and rejects the request if `is_active` is false.
- **Rejected:** Server-side sessions, and checking `is_active` only at login.
- **Why:** No session store to host on a free tier. Checking on every request means a deactivated user stops working immediately instead of when the token expires.
- **Cost I accepted:** One extra primary-key lookup per request, and no way to revoke a single token other than deactivating the user.

## 11. Conditional `updateMany` for concurrency, not a version column
- **Status:** implemented, commit `908c02b`
- **Chose:** Move stages with `UPDATE ... WHERE id = ? AND stage = ?`. Zero rows updated means someone else moved it first: HTTP 409 for a single move, a per-candidate "refused: stage changed" result inside a bulk action.
- **Rejected:** A `version` column (and doing both).
- **Why:** The conflict that matters is two people moving the same candidate. The stage in the `WHERE` clause catches exactly that with no extra column.
- **Cost I accepted:** Concurrent edits to notes or candidate details are last-write-wins.

## 12. Panel assignment rules and active-interviewer constraints
- **Status:** implemented, commit `cdf9650` (no schema change required)
- **Chose:** Allow recruiters to assign/remove interviewers at any application stage or opening state, while pre-checking in the service that the target user exists (`404`), has role `INTERVIEWER` (`422 NOT_AN_INTERVIEWER`), and has `isActive = true` (`422 INTERVIEWER_INACTIVE`).
- **Rejected:** Relying on the PostgreSQL trigger to reject non-interviewers, or blocking panel edits on closed/archived openings.
- **Why:** Database triggers emit raw SQL errors rather than clean `422` domain codes, and recruiters still need to record panel adjustments on closed or archived roles.
- **Cost I accepted:** Two extra `findUnique` lookups before inserting the panel row.

## 13. Feedback restricted strictly to currently assigned interviewers
- **Status:** implemented, commit `cdf9650`
- **Chose:** Only active `INTERVIEWER` users currently in `application_interviewers` for that application can call `POST /api/applications/:id/feedback`, allowed at any stage (including `REJECTED` and `HIRED`). Recruiters receive `403`, and unassigned or removed interviewers receive `404`.
- **Rejected:** Allowing recruiters to post feedback, blocking feedback on terminal stages, or letting removed interviewers continue commenting.
- **Why:** Keeps recruiter notes (`applications.notes`) distinct from formal interviewer evaluations, lets panelists record post-decision notes, and stops feedback from users who are no longer on the panel.
- **Cost I accepted:** A recruiter cannot submit proxy feedback on behalf of an interviewer.

## 14. Full timeline visibility with 404-not-403 scoping
- **Status:** implemented, commit `cdf9650`
- **Chose:** Recruiters and currently assigned interviewers see the complete timeline (all stage moves, panel changes, and co-panelists' feedback). Unassigned interviewers receive `404 Application not found` on `/timeline` and `/feedback`.
- **Rejected:** Hiding co-panelists' feedback or returning `403 Forbidden` for out-of-scope IDs.
- **Why:** Returning `404` avoids leaking whether an application ID exists, and full timeline visibility gives every panelist context from earlier interview rounds.
- **Cost I accepted:** Interviewers see co-panelist feedback before submitting their own.

## 15. Every timeline event updates `applications.updated_at`
- **Status:** implemented, commit `cdf9650`
- **Chose:** Inside the same transaction that writes `INTERVIEWER_ASSIGNED`, `INTERVIEWER_REMOVED`, or `FEEDBACK`, set `applications.updated_at` to the event's `createdAt`.
- **Rejected:** Leaving `updated_at` untouched on child-table inserts.
- **Why:** `GET /api/applications?sort=updated` is driven by `applications.updated_at`; bumping it keeps sorting aligned with actual pipeline activity.
- **Cost I accepted:** An extra `UPDATE applications` statement per panel/feedback write.

## 16. Panel removal deletes the join row without deleting history
- **Status:** implemented, commit `cdf9650`
- **Chose:** `DELETE /api/applications/:id/interviewers/:userId` deletes the row in `application_interviewers` and appends an `INTERVIEWER_REMOVED` event in `application_events`.
- **Rejected:** Soft-deleting panel rows with a `removed_at` column.
- **Why:** `application_interviewers` represents *current* panel membership (revoking access and feedback rights immediately), whereas `application_events` is the immutable audit log that preserves both the removal and any prior feedback forever.
- **Cost I accepted:** Current panel state and historical panel changes live in two tables rather than one.

## 17. Interviewers default to `archived=include` on application lists
- **Status:** implemented, commit `cdf9650`
- **Chose:** Default `archived` to `'include'` when `req.user.role === 'INTERVIEWER'` while keeping `'exclude'` for recruiters and honoring explicit `?archived=` query parameters.
- **Rejected:** Hiding archived openings from interviewers by default.
- **Why:** The assignment specifies that every interviewer sees a single list of *every* application they are assigned to across all openings.
- **Cost I accepted:** Role-dependent query default in the list route.

## 18. Server-built human-readable timeline summaries
- **Status:** implemented, commit `cdf9650`
- **Chose:** Compute `summary` in `src/domain/timeline.js` (`describeEvent`) when serializing events.
- **Rejected:** Formatting event sentences in the frontend.
- **Why:** Guarantees consistent copy across the UI, API responses, and tests with zero client-side duplication.
- **Cost I accepted:** Slightly larger JSON payloads on `/timeline`.

## 19. Per-item transactions for bulk actions instead of one batch transaction
- **Status:** implemented, commit `a2d08aa`
- **Chose:** Run each candidate transition inside its own independent database transaction via `transitionWithPlan`.
- **Rejected:** Wrapping the entire bulk array in a single transaction.
- **Why:** The requirement demands partial success and per-candidate refusal reasons; a single transaction would roll back valid moves whenever one selected candidate is already rejected or hired.
- **Cost I accepted:** More transaction round trips (4 per existing candidate) instead of one combined write.

## 20. Always return HTTP 200 with per-item outcomes on valid bulk requests
- **Status:** implemented, commit `a2d08aa`
- **Chose:** Return `200 OK` with `{ succeeded, refused, results }` whenever the request payload is valid, even if every item is refused. Reserve `400` for malformed input and `401`/`403` for auth failures.
- **Rejected:** Returning `207 Multi-Status` or `422` when some items fail.
- **Why:** A uniform `200` response lets the frontend render the per-candidate results dialog cleanly without special-casing error branches.
- **Cost I accepted:** Callers must inspect `refused` and each item's `status` rather than relying on the HTTP status code alone.

## 21. Cap bulk batches at 100 IDs, deduplicate input, and prefetch before transitioning
- **Status:** implemented, commit `a2d08aa`
- **Chose:** Enforce 1–100 IDs per request, deduplicate trimmed IDs while reporting `duplicatesIgnored`, and run one `findMany` prefetch so nonexistent IDs short-circuit as `NOT_FOUND` without opening transactions.
- **Rejected:** Unbounded batch sizes or firing transactions blindly for unknown IDs.
- **Why:** Caps worst-case request latency and avoids wasting database connections on invalid IDs.
- **Cost I accepted:** One extra `SELECT ... WHERE id IN (...)` query per bulk request.

## 22. Concurrency limit of 3 and per-item `INTERNAL` error isolation
- **Status:** implemented, commit `a2d08aa`
- **Chose:** Process bulk items with a worker pool capped at `BULK_CONCURRENCY = 3`, preserving input order and catching unexpected errors as `INTERNAL` refusals with a generic message.
- **Rejected:** Sequential execution (too slow over remote latency) and unbounded `Promise.all` (risks exhausting Neon pooler connections).
- **Why:** Concurrency 3 cuts wall-clock latency roughly 3x while staying well within free-tier connection limits, and isolating unexpected errors prevents a `500` after earlier candidates already committed.
- **Cost I accepted:** Slight additional worker-pool code in `src/lib/concurrency.js`.

## 23. Bulk transitions reuse single-move domain rules verbatim
- **Status:** implemented, commit `a2d08aa`
- **Chose:** Route bulk advance (`{ type: 'ADVANCE' }`) and bulk reject (`{ type: 'REJECT', reason }`) through `planTransition` and `transitionWithPlan`.
- **Rejected:** Separate bulk-only transition rules.
- **Why:** Guarantees single moves and bulk moves enforce identical stage progression, rejection-from-any-stage, concurrency (`STAGE_CONFLICT`), and timeline event rules.
- **Cost I accepted:** Each candidate runs a full transition cycle.

## 24. Export "open applications" as active stages in non-archived openings
- **Status:** implemented, commit `a2d08aa`
- **Chose:** Filter `GET /api/exports/pipeline.csv` to `stage IN ('APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER')` and `jobOpening.archivedAt IS NULL` (including `CLOSED` openings while excluding `HIRED`, `REJECTED`, and archived openings).
- **Rejected:** Exporting terminal stages (`HIRED`/`REJECTED`) or archived openings.
- **Why:** Matches the assignment's definition of a live pipeline snapshot of active candidates.
- **Cost I accepted:** Closed openings with unclosed candidates still appear until those candidates are hired, rejected, or the opening is archived.

## 25. CSV export formatting: UTF-8 BOM, CRLF, and formula-injection guard
- **Status:** implemented, commit `a2d08aa`
- **Chose:** Prepend `\uFEFF` (UTF-8 BOM), terminate every line with `\r\n` (RFC 4180), and prefix any text cell starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote `'` while leaving numbers and ISO dates unguarded.
- **Rejected:** Plain LF line endings or unescaped user text.
- **Why:** Excel on Windows misreads UTF-8 without a BOM and executes formulas injected into candidate names.
- **Cost I accepted:** Guarded text cells gain a visible leading apostrophe when opened in plain-text editors.

## 26. Mount `/api/applications/bulk` before `/api/applications` and isolate `/api/exports`
- **Status:** implemented, commit `a2d08aa` (no schema or migration changes)
- **Chose:** Register `/api/applications/bulk` ahead of `/api/applications` and mount `/api/exports/pipeline.csv` under its own `/api/exports` router, exposing `Content-Disposition` via CORS.
- **Rejected:** Putting bulk routes at the bottom of `routes/applications.js` or serving CSV from `/api/applications/export.csv`.
- **Why:** Prevents Express from matching `"bulk"` or `"export.csv"` against parameterized `/:id` routes.
- **Cost I accepted:** Two small dedicated route files (`routes/bulk.js`, `routes/exports.js`).

## 27. Recruiter-only access and `no-store` caching on alerts and dashboard
- **Status:** implemented, commit `ca8e4f1`
- **Chose:** Restrict `GET /api/alerts`, `GET /api/alerts/count`, `POST /api/alerts/:applicationId/dismiss`, and `GET /api/dashboard` to `RECRUITER` (`403` for interviewers, `401` anonymous), cap `GET /api/alerts` at 200 items (`truncated: total > 200`), and send `Cache-Control: no-store` on all GET responses.
- **Rejected:** Exposing stalled alerts to interviewers or allowing browser caching of live badge counts.
- **Why:** Recruiters own pipeline velocity and bottleneck resolution, and stale cached badge counts would confuse users right after dismissing an alert or advancing a candidate.
- **Cost I accepted:** Every navigation poll hits the database directly.

## 28. Stalled definition: strictly more than 10 days in active stages, excluding archived openings
- **Status:** implemented, commit `ca8e4f1`
- **Chose:** Define stalled as `stage IN ('APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER')`, `stageEnteredAt < now - 10 days` (strict inequality), and `jobOpening.archivedAt IS NULL` (including `CLOSED` openings).
- **Rejected:** Inclusive `<=` threshold or excluding closed openings.
- **Why:** Matches the assignment wording ("more than ten days") and keeps unclosed candidates on closed roles visible until resolved or archived.
- **Cost I accepted:** Candidates at exactly 10 days and 0 milliseconds wait one millisecond before alerting.

## 29. Exact-timestamp dismissal matching in JavaScript instead of raw SQL
- **Status:** implemented, commit `ca8e4f1`
- **Chose:** Query stalled candidates (`id`, `stageEnteredAt`) and matching `alert_dismissals` (`applicationId`, `stageEnteredAt`), then filter exact millisecond matches in pure JavaScript (`visibleAlerts`).
- **Rejected:** Writing raw SQL `WHERE NOT EXISTS` queries to compare parent and child timestamp columns.
- **Why:** Prisma relation filters cannot compare a child column against a parent column, and keeping the filter in a pure domain function avoids raw SQL and makes boundary behavior trivial to unit-test.
- **Cost I accepted:** Fetching candidate IDs and dismissal timestamps into Node memory before slicing; at 100x scale this moves into a SQL `NOT EXISTS` query.

## 30. Idempotent alert dismissals stored only in `alert_dismissals`, not the timeline
- **Status:** implemented, commit `ca8e4f1`
- **Chose:** Verify the application is currently stalled (`404 NOT_FOUND` if missing, `409 NOT_STALLED` otherwise), then run `createMany({ skipDuplicates: true })` keyed on `(applicationId, stageEnteredAt)`, returning `alreadyDismissed: count === 0` without appending an `application_events` row.
- **Rejected:** Throwing `409` on duplicate dismiss clicks or adding an `ALERT_DISMISSED` event to the candidate timeline.
- **Why:** Double-clicks or concurrent tabs should succeed harmlessly, and alert dismissals are recruiter UI state rather than candidate hiring history.
- **Cost I accepted:** A narrow race where an application advances between the stalled check and `createMany` inserts a harmless non-matching dismissal row.

## 31. Dashboard excludes archived openings everywhere and includes closed openings
- **Status:** implemented, commit `ce755d0`
- **Chose:** Filter every dashboard metric and breakdown to `jobOpening.archivedAt IS NULL`, counting `status = 'OPEN'` for `openPositions` and active-stage rows for `activeApplications`.
- **Rejected:** Including archived openings in historical charts.
- **Why:** Archiving is how recruiters retire old roles from active reporting without deleting audit history.
- **Cost I accepted:** Historical weekly volume shifts downward if an active opening is later archived.

## 32. State-based `interviewsThisWeek` (UTC calendar week) and `hiresThisMonth` (UTC calendar month)
- **Status:** implemented, commit `ce755d0`
- **Reversed during review:** I first counted `interviewsThisWeek` from distinct `STAGE_CHANGED` events into `INTERVIEW` over a rolling 7-day window. During review I noticed that counted candidates who had since been rejected, ignored reinstatements into `INTERVIEW`, and didn't line up with the Monday-start UTC week used by the weekly chart.
- **Chose:** Count `interviewsThisWeek` with a single `prisma.application.count` on non-archived applications whose current `stage` is `INTERVIEW` and `stageEnteredAt >= startOfUtcWeek(now)`, and `hiresThisMonth` on current `HIRED` applications with `stageEnteredAt >= startOfUtcMonth(now)`.
- **Rejected:** Event-based rolling 7-day interview counts and event-based hire counts.
- **Why:** The schema has no scheduling table, so `interviewsThisWeek` is a clean proxy for candidates currently being interviewed this week. Using current state hits the existing `(stage, stage_entered_at)` index, drops rejected candidates and rescinded hires immediately, and includes reinstatements (which reset `stageEnteredAt`).
- **Cost I accepted:** A candidate who enters `INTERVIEW` on Monday and advances to `OFFER` on Wednesday stops counting in `interviewsThisWeek`, and the count resets every Monday at 00:00 UTC.

## 33. Derive `byStage` from `byOpening` and bucket 13 Monday-start UTC weeks in JavaScript
- **Status:** implemented, commit `ce755d0`
- **Chose:** Compute `byStage` by summing `byOpening[].counts.byStage` in `sumStageCounts`, and query `createdAt >= firstWeekStart` once to bucket 13 Monday-start UTC weeks in `bucketByWeek`.
- **Rejected:** Running a separate `groupBy` for `byStage` or using database-specific `date_trunc` SQL.
- **Why:** Deriving `byStage` guarantees the opening breakdown and stage breakdown can never disagree, and JavaScript week bucketing keeps date logic database-agnostic and unit-testable.
- **Cost I accepted:** Loading `createdAt` timestamps for the past 13 weeks into Node memory.

## 34. Standardize all dashboard and stall windows on UTC
- **Status:** implemented, commit `ce755d0`
- **Chose:** Compute UTC calendar months, Monday-start UTC weeks, and UTC `YYYY-MM-DD` labels via injectable `now`.
- **Rejected:** Server-local timezone math.
- **Why:** Server-local timezones differ between Windows laptops and Linux cloud hosts, whereas UTC is deterministic everywhere.
- **Cost I accepted:** Recruiters in non-UTC timezones (such as IST) see month and week boundaries roll over at 00:00 UTC rather than local midnight.

## 35. Distinct sources endpoint (`GET /api/applications/sources`)
- **Status:** implemented, commit `5a7af9a`
- **Chose:** Expose `GET /api/applications/sources` (mounted before `GET /:id`) for both roles, returning `{ data: string[] }` of distinct non-empty `source` values sorted case-insensitively. Reuses `applicationScope(user)`, `archivedFilter`, and the same role-based `archived` defaults and `?archived=` parsing as `GET /api/applications`.
- **Rejected:** Hardcoding source options in the frontend or scraping distinct values from paginated list responses.
- **Why:** `source` is free text, so the UI needs a server-scoped dropdown list that matches the exact rows the caller can see without leaking sources from unassigned or archived applications.
- **Cost I accepted:** One lightweight `SELECT DISTINCT source` query when the filter toolbar loads.

## 36. Allow `prisma generate` without `DIRECT_URL` and align default port to 5000
- **Status:** implemented, commit `bcb986d`
- **Chose:** Add `"migrate": "prisma migrate deploy"` to `package.json`, read `process.env.DIRECT_URL ?? ""` in `prisma.config.ts` instead of strict `env("DIRECT_URL")`, and set `config.js` default `port` to `5000` (matching `.env.example`).
- **Rejected:** Failing `postinstall` builds when `DIRECT_URL` is absent or keeping `4000` in code and `5000` in `.env.example`.
- **Why:** `prisma generate` never connects to Postgres, so throwing on a missing `DIRECT_URL` would break Render builds unnecessarily while `npm run migrate` still uses `DIRECT_URL` at deploy time.
- **Cost I accepted:** A missing `DIRECT_URL` fails when `migrate` actually connects rather than at config-load time.

## 37. Pinned React 18 + Vite 5 + Tailwind 3.4 frontend with zero runtime helper libraries
- **Status:** implemented, commit `d295008`
- **Chose:** Plain JS/JSX with React 18, React Router 6, Tailwind CSS 3.4, and Vitest; zero UI, icon, chart, state, or data-fetching libraries.
- **Rejected:** TypeScript, Axios, TanStack Query, Redux/Zustand, Lucide/MUI.
- **Why:** Keeps the codebase small, transparent, and fast to audit and explain end-to-end in an interview while matching exact pinned versions.
- **Cost I accepted:** Maintaining small local utilities (`api/client.js`, `components/Icon.jsx`, custom modal/chart) manually.

## 38. LocalStorage JWT with startup `/api/auth/me` rehydration and non-401 boot retry
- **Status:** implemented, commit `d295008`
- **Chose:** Store the JWT in `localStorage` (`hp_token`), load fresh `{user}` via `GET /api/auth/me` on mount, preserve the token with a Retry screen on network/5xx boot failures, and clear/redirect once on non-login/non-health 401s.
- **Rejected:** Cross-site cookies between Vercel and Render, or logging the user out when a cold-starting server fails `/api/auth/me`.
- **Why:** Avoids third-party cookie restrictions across separate free-tier origins while preventing accidental logouts during Render wake-ups and honoring server-side account deactivation immediately.
- **Cost I accepted:** `localStorage` tokens are exposed if XSS occurs; mitigated by never using `dangerouslySetInnerHTML`, 8-hour token TTL, and per-request server checks.

## 39. Sequential `/api/health` wake-up polling without overlapping intervals
- **Status:** implemented, commit `d295008`
- **Chose:** Poll `GET /api/health` in a sequential `await` loop with a 3-second delay between failed calls, surfacing a wake-up notice after 2 seconds and a manual Retry button after 90 seconds.
- **Rejected:** `setInterval` polling or automatic retries inside `apiFetch`.
- **Why:** Free-tier Render cold starts can hang for tens of seconds; sequential polling prevents stacking dozens of concurrent requests while giving reviewers clear feedback without hiding real errors elsewhere.
- **Cost I accepted:** Slight extra state logic in `WakeBanner.jsx` compared to a single one-shot ping.

## 40. Role-gated route subtrees and recruiter-only alert count polling
- **Status:** implemented, commit `d295008`
- **Chose:** Block unauthorized routes inside `RequireRole` before rendering `<Outlet/>` and short-circuit `AlertCountContext` whenever `user.role !== 'RECRUITER'`.
- **Rejected:** Rendering pages and letting backend 403 responses hide UI after the fact.
- **Why:** Prevents interviewers from ever firing forbidden recruiter requests in the background while keeping the server as the authoritative security boundary.
- **Cost I accepted:** Role rules are reflected in both route structure and nav definitions.

## 41. URL query string as single source of truth for list state with zero client-side filtering
- **Status:** implemented, commit `<hash>`
- **Chose:** Parse and serialize `q, jobOpeningId, stage, source, sort, order, archived, page, pageSize` in the URL via `useListFilters` (replacing history on filter changes and pushing history on page changes) and send every query directly to the server.
- **Rejected:** Component-local filter state or fetching all applications to filter/sort in the browser.
- **Why:** Keeps pagination totals accurate on the server, preserves filters across refreshes and browser Back clicks from candidate detail pages, and avoids leaking out-of-scope data.
- **Cost I accepted:** Extra URL parsing/normalization logic in `src/lib/query.js`.

## 42. Non-fatal `/api/applications/sources` suggestions with static fallback
- **Status:** implemented, commit `<hash>`
- **Chose:** Fetch distinct sources via `GET /api/applications/sources` scoped to the active `archived` mode for filter suggestions, falling back silently to `SOURCE_SUGGESTIONS` on any error.
- **Rejected:** Hardcoding filter options only or surfacing a blocking error banner if `/sources` fails.
- **Why:** Keeps filter suggestions aligned with real database values (including custom sources) while staying resilient for any role or network hiccup.
- **Cost I accepted:** One lightweight background GET request when the list mounts or the archived filter changes.

## 43. Refetch detail and timeline after every thin write mutation
- **Status:** implemented, commit `<hash>`
- **Chose:** Read only `application.stage` from transition responses for the confirmation toast and immediately refetch `GET /api/applications/:id`, `GET /api/applications/:id/timeline`, and `/api/alerts/count`.
- **Rejected:** Merging partial `BaseApplication` write responses into detail state or performing optimistic UI updates.
- **Why:** Write endpoints return `BaseApplication` without `jobOpening` or `panel`; refetching guarantees the detail screen, panel, and server-generated timeline summaries stay 100% consistent with Postgres.
- **Cost I accepted:** One extra round-trip after each write action.

## 44. Expose "Move to stage" alongside one-step "Advance" so server rule enforcement is visible
- **Status:** implemented, commit `<hash>`
- **Chose:** Provide a primary one-step `Advance to <next>` button plus a `Move to stage` selector offering all other stages and rendering any 422 `INVALID_TRANSITION` refusal verbatim.
- **Rejected:** Disabling or hiding non-adjacent stages in the dropdown.
- **Why:** Allows reviewers to verify directly in the UI that the backend enforces single-step progression and surfaces clear domain explanations rather than relying on client-only UI locks.
- **Cost I accepted:** Users can intentionally trigger a 422 refusal banner when selecting a skipped stage.

## 45. Per-page bulk selection cleared on navigation, filter, or sort changes
- **Status:** implemented, commit `<hash>`
- **Chose:** Keep bulk selection scoped to the current page (up to 100 IDs), clear selection whenever page, filters, or sort change, require a confirmation modal, and render every per-candidate outcome from the bulk response before refetching.
- **Rejected:** Persisting hidden selections across pagination or hiding refused candidates inside a generic toast.
- **Why:** Prevents accidental mutations on rows the recruiter can no longer see and makes partial batch outcomes (e.g., trying to advance an already-hired candidate) transparent.
- **Cost I accepted:** Users act on one page at a time rather than across multiple pages simultaneously.

## 46. Authenticated Blob fetch for CSV snapshot export
- **Status:** implemented, commit `<hash>`
- **Chose:** Fetch `/api/exports/pipeline.csv` via `apiBlob` with the `Authorization: Bearer` header, parse the quoted `Content-Disposition` filename, trigger a temporary `<a download>` click, and immediately call `URL.revokeObjectURL`.
- **Rejected:** Plain `<a href="/api/exports/pipeline.csv">` navigation or passing JWTs in query parameters.
- **Why:** Keeps authentication inside the `Authorization` header without exposing tokens in URLs or server access logs while preserving the server's dated filename.
- **Cost I accepted:** Requires holding the CSV response in a browser `Blob` briefly during download.

## 47. Inline SVG 13-week chart with nice integer Y scale and screen-reader table
- **Status:** implemented, commit `<hash>`
- **Chose:** Build `WeeklyChart.jsx` as a self-contained inline SVG bar chart with a 4-step integer Y-axis scale, UTC `weekStart` labels, hover/focus readout, and a visually hidden (`sr-only`) HTML data table.
- **Rejected:** Adding Recharts, Chart.js, or D3.
- **Why:** Keeps bundle size small, avoids third-party dependency overhead, and makes every week's numbers accessible to both keyboard users and screen readers.
- **Cost I accepted:** Manual SVG coordinate math for bar spacing and Y-axis ticks.

## 48. Server-authoritative stalled alerts with immediate list and badge refetch on dismissal
- **Status:** implemented, commit `<hash>`
- **Chose:** Render `thresholdDays` and `daysInStage` directly from `GET /api/alerts`, display the 200-item truncation notice when `truncated` is true, and refetch both `GET /api/alerts` and `GET /api/alerts/count` after dismissal or `409 NOT_STALLED`.
- **Rejected:** Recomputing stall counts on the client or removing rows optimistically without updating the navigation badge.
- **Why:** Keeps the Alerts screen, sidebar badge, and backend stall rules synchronized even if another recruiter advances a candidate concurrently.
- **Cost I accepted:** Two lightweight GET refetches after each dismissal.

## 49. Scope discipline: defer Kanban drag-and-drop, dark mode, and client-side caching
- **Status:** implemented
- **Chose:** Deliver all 10 required goals with a light Meridian design system, server-driven queries, and refetch-after-write consistency, while cutting Kanban boards, dark mode, password reset, user-management CRUD, and client-side cache libraries.
- **Rejected:** Spending build time on stretch features not requested in the assignment brief.
- **Why:** Keeps the frontend focused, accessible, well-tested, and straightforward to audit and explain end-to-end.
- **Cost I accepted:** Recruiters advance candidates via buttons/selects rather than drag-and-drop cards, and each mutation triggers a fresh GET rather than reading a local cache.

---

## Smaller decisions

- **`source` is free text, not an enum.** New channels appear without a migration. Cost: "Linkedin" and "LinkedIn" can split in reports; the UI offers a datalist of existing values from `GET /api/applications/sources`.
- **One `STALL_DAYS = 10` constant** shared by the seed and the alert query, so demo data cannot disagree with the real rule.
- **IDs are CUIDs, not sequential integers.** Unguessable IDs are a second layer beside server-side permission checks, which are still the real protection.
- **Alerts are computed on read and never stored.** A stored alert is a second copy that can go stale. Only dismissals are stored.
- **No `sessions` or `candidates` tables.** See decisions 5 and 10.

---

## Open decisions

- None open. All database, API, and frontend decisions are settled and implemented.