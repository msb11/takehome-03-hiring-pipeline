# Schema

PostgreSQL on Neon, accessed through Prisma 6. Prisma models use camelCase in application code and `snake_case` in the database via `@map` / `@@map`.

Migrations live in `backend/prisma/migrations/` and combine Prisma-generated schema migrations (`init_hiring_pipeline`) with hand-written SQL (`db_constraints` and the partial unique index) for rules Prisma cannot express natively (triggers, `CHECK` constraints, and partial uniqueness).

---

## Tables

### `users`
Recruiters and interviewers. Users are deactivated, never deleted, because events and openings reference them for audit history.

| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT` | PK, CUID |
| `email` | `TEXT` | Unique, not null |
| `password_hash` | `TEXT` | Not null (bcrypt) |
| `name` | `TEXT` | Not null |
| `role` | `Role` enum | `RECRUITER`, `INTERVIEWER` |
| `is_active` | `BOOLEAN` | Not null, default `true` |
| `created_at` | `TIMESTAMP(3)` | Default `CURRENT_TIMESTAMP` |

### `job_openings`

| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT` | PK, CUID |
| `title` | `TEXT` | Not null |
| `department` | `TEXT` | Not null |
| `description` | `TEXT` | Not null |
| `status` | `JobStatus` enum | `OPEN`, `CLOSED`; default `OPEN` |
| `archived_at` | `TIMESTAMP(3)` | Nullable. Null = visible, set = archived. Separate from `status` on purpose: "closed" and "archived" are distinct states. |
| `created_by` | `TEXT` | FK → `users.id`, `ON DELETE RESTRICT` |
| `created_at` | `TIMESTAMP(3)` | Default `CURRENT_TIMESTAMP` |
| `updated_at` | `TIMESTAMP(3)` | Not null, maintained by Prisma |

Index: `(status, archived_at)` for the default non-archived openings list.

### `applications`
One candidate applying to one opening. Holds the *current* pipeline state.

| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT` | PK, CUID |
| `job_opening_id` | `TEXT` | FK → `job_openings.id`, `ON DELETE RESTRICT` |
| `candidate_name` | `TEXT` | Not null |
| `candidate_email` | `TEXT` | Not null, lowercase (`CHECK`) |
| `source` | `TEXT` | Not null, free text |
| `notes` | `TEXT` | Nullable |
| `stage` | `Stage` enum | `APPLIED`, `SCREENING`, `INTERVIEW`, `OFFER`, `HIRED`, `REJECTED`; default `APPLIED` |
| `rejected_from_stage` | `Stage` enum | Nullable; set exactly when `stage = 'REJECTED'` (`CHECK`) |
| `stage_entered_at` | `TIMESTAMP(3)` | When the application arrived at its current stage; reset on every move and reinstatement |
| `created_at` | `TIMESTAMP(3)` | Default `CURRENT_TIMESTAMP` |
| `updated_at` | `TIMESTAMP(3)` | Not null |

Constraints and indexes:
- Partial unique `(job_opening_id, candidate_email) WHERE stage <> 'REJECTED'` (`applications_active_job_candidate_key`) — blocks duplicate active applications for the same opening while letting a rejected candidate submit a fresh application later.
- `(candidate_email)` — cross-opening and prior-attempt history lookups.
- `(job_opening_id, stage)` — list filters and funnel counts.
- `(stage, stage_entered_at)` — stalled-application query and `interviewsThisWeek` / `hiresThisMonth` metrics.
- `(created_at)`, `(updated_at)` — list sort options and 13-week dashboard volume query.

### `application_interviewers`
Join table for the active interview panel.

| Column | Type | Notes |
|---|---|---|
| `application_id` | `TEXT` | FK → `applications.id`, `ON DELETE CASCADE`; part of composite PK |
| `user_id` | `TEXT` | FK → `users.id`, `ON DELETE RESTRICT`; part of composite PK |
| `assigned_at` | `TIMESTAMP(3)` | Default `CURRENT_TIMESTAMP` |

Index: `(user_id)` — reverse lookup for an interviewer's own list and permission checks. The composite PK already covers lookups by `application_id`.

### `application_events`
Append-only timeline. Interviewer feedback is stored here too, so one ordered query returns the complete history.

| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT` | PK, CUID |
| `application_id` | `TEXT` | FK → `applications.id`, `ON DELETE RESTRICT` |
| `type` | `EventType` enum | `CREATED`, `STAGE_CHANGED`, `REJECTED`, `REINSTATED`, `FEEDBACK`, `INTERVIEWER_ASSIGNED`, `INTERVIEWER_REMOVED` |
| `actor_id` | `TEXT` | FK → `users.id`, `ON DELETE RESTRICT`; who performed the action |
| `subject_user_id` | `TEXT` | Nullable FK → `users.id`, `ON DELETE RESTRICT`; who a panel change targeted |
| `from_stage` | `Stage` enum | Nullable |
| `to_stage` | `Stage` enum | Nullable |
| `body` | `TEXT` | Nullable; feedback text, creation note, or rejection reason |
| `created_at` | `TIMESTAMP(3)` | Default `CURRENT_TIMESTAMP` |

Index: `(application_id, created_at)` — reads the full timeline in chronological order with no sort step.

### `alert_dismissals`
Only dismissals are stored; stalled alerts themselves are computed on read so no second copy can go stale. Rows are never updated or deleted by the application: an alert is hidden only when a dismissal matches the application's *current* `(application_id, stage_entered_at)`. Advancing or reinstating resets `applications.stage_entered_at`, so prior dismissals stop matching automatically without cleanup while preserving audit history.

| Column | Type | Notes |
|---|---|---|
| `id` | `TEXT` | PK, CUID |
| `application_id` | `TEXT` | FK → `applications.id`, `ON DELETE CASCADE` |
| `stage` | `Stage` enum | Not null; redundant with `stage_entered_at`, kept so the audit trail reads clearly |
| `stage_entered_at` | `TIMESTAMP(3)` | Not null; exact timestamp read from the application when dismissed |
| `dismissed_by` | `TEXT` | FK → `users.id`, `ON DELETE RESTRICT` |
| `dismissed_at` | `TIMESTAMP(3)` | Default `CURRENT_TIMESTAMP` |

Unique: `(application_id, stage_entered_at)`.

---

## Relationships

**One-to-many**
- `users` → `job_openings` (creator)
- `job_openings` → `applications`
- `applications` → `application_events`
- `applications` → `alert_dismissals`
- `users` → `application_events` via `actor_id`, and via `subject_user_id` for panel changes
- `users` → `alert_dismissals`

**Many-to-many**
- `applications` ↔ `users` (interviewers) through `application_interviewers`. An application can have any number of interviewers, and an interviewer can be assigned to any number of applications.

---

## Which constraints live where, and why

**The boundary:** PostgreSQL enforces data invariants that must hold regardless of which client or query writes to the table. Express enforces rules that depend on the authenticated actor or workflow transitions, which PostgreSQL cannot see.

### In the database
- **Referential integrity and delete policy.** Foreign keys everywhere. `RESTRICT` on openings → applications and on users/applications → events so audit history cannot be wiped. `CASCADE` only on dependent rows (`application_interviewers`, `alert_dismissals`).
- **Uniqueness.** `users.email`; partial unique `(job_opening_id, candidate_email) WHERE stage <> 'REJECTED'`; `(application_id, stage_entered_at)`; composite PK on `application_interviewers`.
- **Native enums.** `Role`, `JobStatus`, `Stage`, `EventType`.
- **Append-only events (trigger).** `forbid_event_mutation()` blocks `UPDATE`, `DELETE` (row-level), and `TRUNCATE` (statement-level) on `application_events`.
- **Interviewer-only panels (trigger).** `enforce_interviewer_role()` rejects an insert into `application_interviewers` unless the user has the `INTERVIEWER` role.
- **CHECK constraints.**
  - `applications_email_lowercase`: `candidate_email = lower(candidate_email)`
  - `applications_rejected_from_consistent`: `rejected_from_stage` is set, and not `REJECTED`, exactly when `stage = 'REJECTED'`
  - `events_feedback_has_body`: `FEEDBACK` events require a non-empty body
  - `events_stage_moves_have_stages`: `STAGE_CHANGED`, `REJECTED`, and `REINSTATED` require both stages
  - `events_panel_changes_have_subject`: panel events require `subject_user_id`

### In the application
- **Stage transitions.** One step forward, reject from any stage, reinstate to `rejected_from_stage`. These need actionable per-candidate refusal reasons in single and bulk actions, which a trigger cannot produce cleanly. All transitions go through one service function.
- **Roles and scoping.** PostgreSQL sees one app connection rather than the signed-in user, so recruiter vs. interviewer access and "interviewers only see their assigned applications" are enforced in Express middleware and query scoping.
- **Active interviewers only on new assignments.** Not a trigger on purpose: the seed retains a deactivated interviewer on a historical panel with feedback, and historical rows must stay valid.
- **Concurrency.** Conditional `updateMany` with `WHERE id = ? AND stage = ?`; zero rows updated returns `409 STAGE_CONFLICT`.
- **Stalled alerts.** Computed on read from `stage_entered_at` and matching dismissals.
- **Email normalization.** Lowercased in Express before saving; the `CHECK` constraint acts as the backstop.

### Verified against Neon
Run directly in the Neon SQL editor after the `db_constraints` migration. All six were rejected:

```sql
UPDATE application_events SET body = 'tampered' WHERE id = (SELECT id FROM application_events LIMIT 1);
-- ERROR: application_events is append-only: UPDATE is not allowed (SQLSTATE P0001)

DELETE FROM application_events;
-- ERROR: application_events is append-only: DELETE is not allowed (SQLSTATE P0001)

TRUNCATE application_events;
-- ERROR: application_events is append-only: TRUNCATE is not allowed (SQLSTATE P0001)

UPDATE applications SET candidate_email = 'UPPER@Example.com' WHERE id = (SELECT id FROM applications LIMIT 1);
-- ERROR: new row for relation "applications" violates check constraint "applications_email_lowercase" (SQLSTATE 23514)

UPDATE applications SET stage = 'REJECTED', rejected_from_stage = NULL WHERE id = (SELECT id FROM applications LIMIT 1);
-- ERROR: new row for relation "applications" violates check constraint "applications_rejected_from_consistent" (SQLSTATE 23514)

INSERT INTO application_interviewers (application_id, user_id)
  SELECT (SELECT id FROM applications LIMIT 1), id FROM users WHERE role = 'RECRUITER' LIMIT 1;
-- ERROR: Only users with the INTERVIEWER role can be assigned to an application (SQLSTATE P0001)
```

### Limits of these guarantees
- The table owner can drop a trigger, so immutability protects against application bugs and accidental queries rather than a malicious database owner. The stronger production step is a separate runtime database role with no `UPDATE` or `DELETE` privileges on `application_events`.
- `enforce_interviewer_role` checks at insert time; changing a user's role afterward is not caught retroactively.
- Because `TRUNCATE` is blocked, re-seeding uses `npx prisma migrate reset` rather than a delete script.

---

## What is deliberately denormalized

| Duplicated data | Why | Risk and mitigation |
|---|---|---|
| `applications.stage` and `stage_entered_at` (derivable from the latest event) | List filters, funnel counts, and stall queries would otherwise require a subquery per row | The two can drift; mitigated by funneling every move through one transition service inside a single transaction with the event insert |
| `applications.rejected_from_stage` (derivable from the last `REJECTED` event) | Reinstatement becomes a single-row read | `CHECK` constraint keeps it consistent with `stage` |
| `candidate_name` / `candidate_email` on `applications`, no `candidates` table | Simpler list, search, and filter queries with no identity-merge workflow | No automatic dedupe across openings; prior attempts are linked via indexed lowercase `candidate_email` |
| `alert_dismissals.stage` (derivable from `stage_entered_at`) | Human-readable audit trail | Negligible |

---

## What breaks first at 100x the data

In rough order:

1. **Candidate substring search.** `GET /api/applications?q=...` runs `ILIKE '%term%'` on `candidate_name` and `candidate_email`, which cannot use a B-tree index and triggers sequential scans. Fix: add `pg_trgm` GIN indexes on both columns.
2. **Pagination totals.** `COUNT(*)` plus `OFFSET` pagination slows down on deep pages. Fix: switch to keyset pagination or capped/estimated totals.
3. **In-memory weekly bucketing and alert filtering.** `getDashboard` fetches 13 weeks of `createdAt` rows to bucket in JavaScript, and alert counts/lists match stalled candidates against dismissals in Node memory. Fix: move to SQL `date_trunc('week', created_at)` and `WHERE NOT EXISTS`, plus short-TTL caching or rollup tables for dashboard aggregates.
4. **`application_events` growth.** Grows fastest over time, though single-application timeline reads stay fast via `(application_id, created_at)`. Next step: range-partition by month.
5. **In-memory CSV export.** Building the full CSV string in memory slows down and increases heap usage at large active pipeline counts. Fix: stream rows via a database cursor directly to the HTTP response.
6. **Free-tier limits.** Neon storage and connection caps hit before most query bottlenecks do.

---

## Seed data

`backend/prisma/seed.js` seeds ~48 applications across 7 openings (5 open, 1 closed, 1 archived) with interview panels, feedback, stalled applications, an alert dismissal, a reinstated candidate, and a cross-opening / post-rejection reapplicant. Every application's timeline is generated by a single `seedApplication()` helper using dates relative to runtime so `stage_entered_at`, alerts, and 13-week charts stay consistent.