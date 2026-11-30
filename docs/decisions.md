# Architectural & Schema Decisions

## 1. Neon PostgreSQL (Pooled + Direct Connections)
- **Choice:** PostgreSQL on Neon with separate `DATABASE_URL` (PgBouncer pooler) and `DIRECT_URL` (unpooled) connections.
- **Why:** Runtime API queries go through the pooler to handle concurrent Express requests cleanly, while Prisma CLI migrations and the seed script use `DIRECT_URL` to avoid PgBouncer transaction-mode issues with DDL locks.

## 2. Native Postgres Enums over Raw Strings
- **Choice:** Use Postgres enums (`Role`, `JobStatus`, `Stage`, `EventType`) for states and event types.
- **Why:** Invalid stages or roles fail at the database boundary even if an API check is missed. Adding a new stage later requires a migration, which is a fair trade-off for strict state integrity in a fixed hiring pipeline.

## 3. Dual-State Pipeline (`applications.stage` + `application_events`)
- **Choice:** Store current `stage` and `stage_entered_at` on `applications` alongside an append-only `application_events` audit log.
- **Why:** Computing current stage from the latest event row would require window functions or subqueries on every board load, dashboard aggregation, and stalled-alert check. Keeping current state on `applications` makes reads fast, while wrapping state changes in `prisma.$transaction()` keeps both tables in sync.

## 4. Keying `alert_dismissals` on `(application_id, stage_entered_at)`
- **Choice:** Unique constraint on `(application_id, stage_entered_at)` rather than `(application_id, stage)`.
- **Why:** Originally considered keying on `(application_id, stage)` and deleting dismissal rows on reinstatement. Keying on `stage_entered_at` solves the problem cleanly: reinstating a candidate resets `stage_entered_at`, so an older dismissal stops suppressing alerts automatically while keeping the full dismissal audit trail intact.

## 5. Embedded Candidate Fields & `@@unique([job_opening_id, candidate_email])`
- **Choice:** Keep `candidate_name` and `candidate_email` directly on `applications` instead of a separate `candidates` table, and enforce uniqueness per `(job_opening_id, candidate_email)`.
- **Why:** Avoiding a `candidates` join keeps list, filter, and search queries simple. Enforcing uniqueness per opening keeps a candidate's history for that role in one thread—if a rejected candidate reapplies to the same opening, the UI prompts the recruiter to view or reinstate the existing application instead of creating a duplicate. Reapplying to a *different* opening remains allowed.

## 6. Stateless JWTs with Per-Request `isActive` Checks
- **Choice:** Omit a `sessions` table and authenticate with JWTs, while querying `users.is_active` on every authenticated request.
- **Why:** Keeps auth stateless without leaving deactivated users active until their token expires. Users are soft-deactivated (`is_active = false`) rather than deleted so historical `actor_id` and `subject_user_id` foreign keys remain intact.

## 7. Conditional Updates for Stage Concurrency
- **Choice:** Use `updateMany` with `WHERE id = ? AND stage = ?` inside transactions rather than adding a separate `version` column.
- **Why:** A 0-row update detects concurrent stage changes cleanly (`409 Conflict` on single-candidate moves, or a per-item skipped result during bulk actions) without extra column overhead.

## 8. Database-Level Guardrails in SQL Migrations
- **Choice:** Enforce `CHECK` constraints and triggers in hand-written SQL migrations for rules Prisma cannot express natively (lowercase emails, `rejected_from_stage` consistency, `INTERVIEWER`-only panel assignments, and append-only `application_events`).
- **Why:** Application-layer checks alone can be bypassed by bugs or direct queries; putting them in Postgres makes the invariants self-enforcing.