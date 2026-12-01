# AI prompts

The prompts you actually used, in the order you used them, grouped by what you were trying to achieve. For each significant one: what you asked, what you got back, and what you had to correct.

Include at least one prompt that produced something wrong, and what you did about it.

If you did not use AI at all, say so here, and describe your process instead.
# AI Usage & Prompt Engineering Log

I used Claude (`claude.ai`) as a pair-programming and verification tool during backend development—specifically to scaffold unit and end-to-end test suites, draft input-parsing boilerplate, and cross-check security, transition, and concurrency invariants.

---

### 1. Scaffolding Unit Tests for Input Parsers and RBAC Scoping
> "Generate `node --test` unit suites for `validate.js`, `applicationInput.js`, `openingInput.js`, and `scope.js` covering invalid pagination bounds, disallowed PATCH fields, stage-filter parsing, and role-based query scoping. Output complete code blocks."

* **What the AI generated:** Four unit test files (30 assertions total) testing primitive validators, opening/application payload parsers, and Prisma `where` clause generation for `RECRUITER` vs. `INTERVIEWER` roles.
* **What I verified & overrode:** Audited each validator module (`src/lib/validate.js`, `src/lib/scope.js`) directly against the API contract rather than relying on generated boilerplate, tightening error codes (`VALIDATION_ERROR` 400s) and verifying all 30 tests passed via `node --test`.

### 2. Implementing Search, Multi-Filter Pagination, and Interviewer Isolation
> "Implement the Batch A service and route layer (`openings.js`, `applications.js`, `routes/openings.js`) supporting combined text search, multi-stage filtering, pipeline-order sorting, and strict interviewer query scoping."

* **What the AI generated:** Prisma query builders for `listApplications` and `listOpenings`, CRUD handlers, and route-level `requireRole('RECRUITER')` guards.
* **What I verified & overrode:**
  * Verified deterministic pagination boundaries using `{ id: 'asc' }` as a secondary sort tie-breaker so rows sharing timestamps do not duplicate or skip across pages.
  * Confirmed `applicationScope(user)` is intersected via `AND` at the query layer so an interviewer passing `jobOpeningId` or `archived=include` cannot widen their visibility beyond assigned applications, and returns `404` rather than `403` on unassigned detail lookups to avoid leaking record existence.

### 3. Building the End-to-End Smoke Suite (`smoke-batchA.js`)
> "Write an end-to-end smoke script (`scripts/smoke-batchA.js`) against the seeded database that verifies pagination non-overlap, combined filters, pipeline-order sorting, query validation 400s, RBAC boundaries, and the post-rejection reapplication flow."

* **What the AI generated:** A 30-check read-only suite plus an opt-in `--mutate` lifecycle test covering opening archive/restore, duplicate active application conflicts (`409 ACTIVE_APPLICATION_EXISTS`), and reapplication after rejection.
* **What I verified & overrode:** Aligned the fallback server port (`4000`) across smoke scripts and `src/config.js`, and verified the reapplication assertions directly against the PostgreSQL partial unique index (`WHERE stage <> 'REJECTED'`).

### 4. Auditing Security Boundaries and DB-to-API Invariants
> "Trace a request end-to-end through `app.js`, auth/rate-limit middleware, services, and `transitions.js`, and check for gaps between our PostgreSQL constraints and Express error responses."

* **What the AI generated:** A layer-by-layer trace covering `helmet`, JSON body error handling, JWT verification with live `isActive` database checks, and conditional `updateMany` concurrency control.
* **What I verified & overrode:** Cross-checked the trace against `prisma/schema.prisma` and the `db_constraints` SQL migration to ensure database-level triggers/CHECKs and API-level errors (`400` validation vs. `409` active-application/concurrency conflicts vs. `422` invalid stage transitions) matched cleanly, and expanded `scripts/smoke-step1.js` to explicitly test forged-secret JWTs, unsigned (`alg: "none"`) tokens, security headers, and malformed JSON payloads.

### 5. Implementing and Validating Application Stage Transitions
> "Review and implement the application transition logic in `src/domain/pipeline.js` and `src/services/transitions.js`. Support advancing, manually moving, rejecting, and reinstating applications while enforcing valid pipeline rules, preserving rejection history, preventing duplicate active applications, and handling concurrent updates safely."

* **What the AI generated:** A separation between pure pipeline business rules and database operations. `src/domain/pipeline.js` validates requested transitions and returns a transition plan, while `src/services/transitions.js` executes the change inside a Prisma transaction and creates the corresponding application event.
* **What I verified & overrode:**
  * Checked that applications can move only one stage forward at a time, cannot move backward or skip stages, and cannot advance beyond `HIRED`.
  * Verified that rejection stores the previous stage in `rejectedFromStage`, allowing reinstatement to return the application to its exact previous stage.
  * Confirmed that reinstatement checks for another active application belonging to the same candidate and job opening, excluding the application being reinstated.
  * Reviewed the conditional `updateMany` using both application ID and current stage to detect concurrent modifications and return `409 STAGE_CONFLICT`.
  * Checked Prisma's `P2002` unique-constraint error handling so a database-level duplicate-active-application conflict during reinstatement is translated into a meaningful `409 ACTIVE_APPLICATION_EXISTS` API error.