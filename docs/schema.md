# Schema

### Table by table: what columns and types does each one have?

1. **`users`** (Recruiters and interviewers; soft-deactivated via `is_active` instead of deleted)
   - `id`: `TEXT` (Primary Key, CUID)
   - `email`: `TEXT` (Unique, Not Null)
   - `password_hash`: `TEXT` (Not Null)
   - `name`: `TEXT` (Not Null)
   - `role`: `Role` enum (`'RECRUITER'`, `'INTERVIEWER'`)
   - `is_active`: `BOOLEAN` (Not Null, Default: `true`)
   - `created_at`: `TIMESTAMP(3)` (Default: `CURRENT_TIMESTAMP`)

2. **`job_openings`** (Open, closed, and archived roles)
   - `id`: `TEXT` (Primary Key, CUID)
   - `title`: `TEXT` (Not Null)
   - `department`: `TEXT` (Not Null)
   - `description`: `TEXT` (Not Null)
   - `status`: `JobStatus` enum (`'OPEN'`, `'CLOSED'`, Default: `'OPEN'`)
   - `archived_at`: `TIMESTAMP(3)` (Nullable; composite index with `status`)
   - `created_by`: `TEXT` (Foreign Key → `users.id`, `ON DELETE RESTRICT`)
   - `created_at`: `TIMESTAMP(3)` (Default: `CURRENT_TIMESTAMP`)
   - `updated_at`: `TIMESTAMP(3)` (Not Null)

3. **`applications`** (A candidate applying to a specific opening, holding current pipeline state)
   - `id`: `TEXT` (Primary Key, CUID)
   - `job_opening_id`: `TEXT` (Foreign Key → `job_openings.id`, `ON DELETE RESTRICT`)
   - `candidate_name`: `TEXT` (Not Null)
   - `candidate_email`: `TEXT` (Not Null, Lowercase enforced, Unique with `job_opening_id`)
   - `source`: `TEXT` (Not Null)
   - `notes`: `TEXT` (Nullable)
   - `stage`: `Stage` enum (`'APPLIED'`, `'SCREENING'`, `'INTERVIEW'`, `'OFFER'`, `'HIRED'`, `'REJECTED'`, Default: `'APPLIED'`)
   - `rejected_from_stage`: `Stage` enum (Nullable; required only when `stage = 'REJECTED'`)
   - `stage_entered_at`: `TIMESTAMP(3)` (Default: `CURRENT_TIMESTAMP`; indexed with `stage`)
   - `created_at`: `TIMESTAMP(3)` (Default: `CURRENT_TIMESTAMP`, Indexed)
   - `updated_at`: `TIMESTAMP(3)` (Not Null, Indexed)
   - Additional indexes: `(job_opening_id, stage)` for board/funnel queries and `(stage, stage_entered_at)` for stalled-candidate alerts.

4. **`application_interviewers`** (Many-to-many join table assigning interviewers to an application's panel)
   - `application_id`: `TEXT` (Foreign Key → `applications.id`, `ON DELETE CASCADE`, Composite PK)
   - `user_id`: `TEXT` (Foreign Key → `users.id`, `ON DELETE RESTRICT`, Composite PK, Indexed)
   - `assigned_at`: `TIMESTAMP(3)` (Default: `CURRENT_TIMESTAMP`)

5. **`application_events`** (Append-only audit log for every application action)
   - `id`: `TEXT` (Primary Key, CUID)
   - `application_id`: `TEXT` (Foreign Key → `applications.id`, `ON DELETE RESTRICT`)
   - `type`: `EventType` enum (`'CREATED'`, `'STAGE_CHANGED'`, `'REJECTED'`, `'REINSTATED'`, `'FEEDBACK'`, `'INTERVIEWER_ASSIGNED'`, `'INTERVIEWER_REMOVED'`)
   - `actor_id`: `TEXT` (Foreign Key → `users.id`, `ON DELETE RESTRICT`)
   - `subject_user_id`: `TEXT` (Nullable, Foreign Key → `users.id`, `ON DELETE RESTRICT`; used for panel changes)
   - `from_stage`: `Stage` enum (Nullable)
   - `to_stage`: `Stage` enum (Nullable)
   - `body`: `TEXT` (Nullable; feedback comment, creation note, or rejection reason)
   - `created_at`: `TIMESTAMP(3)` (Default: `CURRENT_TIMESTAMP`)
   - Composite index on `(application_id, created_at)` for ordered timeline reads.

6. **`alert_dismissals`** (Tracks dismissed stalled-candidate alerts per stage-entry period)
   - `id`: `TEXT` (Primary Key, CUID)
   - `application_id`: `TEXT` (Foreign Key → `applications.id`, `ON DELETE CASCADE`)
   - `stage`: `Stage` enum (Not Null)
   - `stage_entered_at`: `TIMESTAMP(3)` (Not Null; Unique with `application_id`)
   - `dismissed_by`: `TEXT` (Foreign Key → `users.id`, `ON DELETE RESTRICT`)
   - `dismissed_at`: `TIMESTAMP(3)` (Default: `CURRENT_TIMESTAMP`)

---

### Which relationships are one-to-many, and which are many-to-many?

- **One-to-Many**:
  - `users` → `job_openings` (A recruiter creates multiple job openings).
  - `job_openings` → `applications` (One opening receives many applications).
  - `applications` → `application_events` (An application accumulates an append-only history of events).
  - `users` → `application_events` via `actor_id` (A user performs many logged actions) and optionally `subject_user_id` (An interviewer is added to or removed from many panels).
  - `applications` → `alert_dismissals` (An application can have multiple historical dismissals across different stages or reinstatements).
  - `users` → `alert_dismissals` (A recruiter can dismiss multiple stalled alerts).
- **Many-to-Many**:
  - `applications` ↔ `users` via `application_interviewers` (An application can have multiple interviewers on its panel, and an interviewer can be assigned to multiple applications).

---

### Which constraints are enforced by the database, and which by application code — and why did you draw the line there?

- **Database Constraints** (invariants enforced directly in Postgres so they hold even against bugs or direct SQL):
  - **Referential Integrity & Delete Policies**: `FOREIGN KEY` constraints across all tables, using `ON DELETE RESTRICT` on `users`, `job_openings`, and `application_events` so audit history and user references cannot be silently wiped, and `ON DELETE CASCADE` only on dependent tables (`application_interviewers`, `alert_dismissals`).
  - **Uniqueness & Native Enums**: `UNIQUE` on `users.email`, `(job_opening_id, candidate_email)`, and `(application_id, stage_entered_at)`; composite PK on `application_interviewers(application_id, user_id)`; Postgres enums for `Role`, `JobStatus`, `Stage`, and `EventType`.
  - **Append-Only Event History (Triggers)**: `forbid_event_mutation()` blocks `UPDATE`, `DELETE` (`FOR EACH ROW`), and `TRUNCATE` (`FOR EACH STATEMENT`) on `application_events`.
  - **Interviewer-Only Panels (Trigger)**: `enforce_interviewer_role()` rejects any `INSERT` into `application_interviewers` where the target user's role is not `INTERVIEWER`.
  - **Data Consistency (`CHECK` Constraints)**:
    - `applications_email_lowercase`: enforces `candidate_email = lower(candidate_email)`.
    - `applications_rejected_from_consistent`: enforces `rejected_from_stage` is populated (and not `'REJECTED'`) if and only if `stage = 'REJECTED'`.
    - `events_feedback_has_body`: requires non-empty `body` on `FEEDBACK` events.
    - `events_stage_moves_have_stages`: requires both `from_stage` and `to_stage` on `STAGE_CHANGED`, `REJECTED`, and `REINSTATED` events.
    - `events_panel_changes_have_subject`: requires `subject_user_id` on `INTERVIEWER_ASSIGNED` and `INTERVIEWER_REMOVED` events.

  **Verification against Neon (all 6 rejected as expected):**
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