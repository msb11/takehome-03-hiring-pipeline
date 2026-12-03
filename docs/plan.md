# Project Execution Plan

## 1. How I Structured the Development Work

I divided the project into small, independently verifiable development sessions. Each session aimed to end with passing tests, a clean build where applicable, and a focused Git commit. This allowed me to validate each layer before adding new functionality instead of postponing integration and debugging until the end.

Development was organized into eight sessions:

1. **Database Schema, Constraints, and Seed Data:** Designed the PostgreSQL schema, native enums, partial unique index, custom `CHECK` constraints, and append-only triggers through the `db_constraints` migration. Implemented the relative-date `seedApplication()` generator for realistic test data.
2. **Backend Core — Authentication, Openings, Applications, and Transitions:** Implemented JWT authentication with live `isActive` database checks, role-based middleware, CRUD endpoints, server-side search, filtering, sorting, pagination, interviewer query scoping, and a centralized stage-transition engine with optimistic concurrency control.
3. **Backend Collaboration — Interview Panels, Timeline, and Feedback:** Implemented interviewer assignment/removal, server-generated timeline summaries, panel-restricted feedback submission, router-level immutability checks, and smoke tests verifying that PostgreSQL triggers reject `UPDATE`, `DELETE`, and `TRUNCATE` operations on `application_events`.
4. **Backend Operations — Bulk Actions, CSV Export, Alerts, and Dashboard:** Implemented bounded-concurrency bulk advance/reject operations with per-candidate outcomes, RFC 4180-compliant CSV export with a UTF-8 BOM and formula-injection protection, stalled-candidate alerts keyed on `(application_id, stage_entered_at)`, and UTC-standardized dashboard aggregations.
5. **Pre-Frontend Audit and Backend Deployment:** Audited the backend API before starting the UI, aligned `interviewsThisWeek` with current-state UTC weekly metrics, added `GET /api/applications/sources`, hardened `prisma.config.ts` for production builds, and deployed the API to Render backed by Neon PostgreSQL.
6. **Frontend Foundation and Applications List (Phases 1–2):** Established the React 18, Vite 5, and Tailwind CSS 3.4 foundation. Implemented the API client, startup authentication rehydration via `/api/auth/me`, cold-start `WakeBanner`, role-gated routing, URL-driven list filters, debounced search, and focus-safe create/edit modals.
7. **Frontend Workflows (Phases 3–5):** Implemented the application detail page, stage actions surfacing server-side `422` validation responses verbatim, panel management, interviewer feedback, immutable timeline, per-page bulk selection and results modal, authenticated `Blob`-based CSV export, job opening management, custom inline SVG 13-week chart, and stalled-alert queue.
8. **Production Deployment, Live Verification, and Documentation (Phase 6):** Deployed the frontend to Vercel, configured `CORS_ORIGIN` on Render, ran live smoke checks across recruiter and interviewer roles (covering CSV downloads, SPA route refreshes, feedback submission, and bulk outcomes), and finalized `docs/`, `frontend/README.md`, and `SUBMISSION.md`.

---

## 2. Implementation Order and Architectural Reasoning

I followed a bottom-up sequence—**database -> backend API -> frontend -> production deployment**—to establish critical system invariants at the data and service layers before exposing workflows in the UI.

1. **Database constraints before application logic:** I started with PostgreSQL native enums, the partial unique index (`WHERE stage <> 'REJECTED'`), and append-only triggers on `application_events`. Because these rules enforce core data integrity independently of application code, validating them directly against Neon first ensured later API or frontend changes could not silently bypass them.
2. **Authentication, authorization, and transition rules before feature endpoints:** I built `applicationScope(user)` and `transitionWithPlan` early in backend development. This gave subsequent features—panels, bulk operations, alerts, CSV exports, and source filtering—a single shared authorization and lifecycle foundation rather than duplicating RBAC and stage-transition rules across routes.
3. **Deploying and validating the backend before frontend development:** I deployed and smoke-tested the API on Render before writing React screens so the frontend could consume real API contracts instead of mocked responses that might drift. Doing this early surfaced practical integration requirements right away, including `GET /api/applications/sources`, exposing `Content-Disposition` through CORS, and handling free-tier cold starts.
4. **Building the frontend incrementally around reusable workflows:** I built the UI in the order **authentication and application list -> application detail -> bulk operations and openings -> dashboard and alerts**. Implementing the applications list first established reusable table, filter, and bulk-selection components that `OpeningDetail` reused directly without duplication, leaving reporting views (`Dashboard` and `Alerts`) for last once the underlying lifecycle APIs were verified.

---

## 3. Estimated vs. Actual Development Time

I tracked estimated and actual time across each phase to see where additional engineering, debugging, and integration effort went.

| Session / Phase | Estimated | Actual | Reason for variance |
|---|---:|---:|---|
| Schema, DB constraints, migrations, and seed | 2.5h | 3.0h | Additional `DIRECT_URL` configuration and direct verification of triggers and `CHECK` constraints on Neon |
| Backend: Auth, openings, applications, and transitions | 3.0h | 3.5h | Deterministic pagination tie-breakers and post-rejection reapplication testing |
| Backend: Panels, timeline, and feedback | 2.0h | 2.5h | Windows/Linux filename casing correction and transactional panel membership checks |
| Backend: Bulk actions and CSV export | 2.0h | 2.5h | Byte-level UTF-8 BOM verification using `arrayBuffer()` |
| Backend: Stalled alerts and UTC dashboard | 2.0h | 2.0h | Pure domain helpers kept boundary testing fast |
| Pre-frontend review and Render deployment | 1.0h | 1.5h | Dashboard metric alignment, `/sources` endpoint, and Windows Prisma DLL lock resolution |
| Frontend Phase 1: Shell, auth, and wake banner | 2.0h | 2.0h | Integrated build-time import-case checking |
| Frontend Phase 2: URL-driven list and modals | 2.0h | 2.0h | Locked modal focus behavior with unit tests |
| Frontend Phase 3: Detail, stage rules, panel, and timeline | 2.0h | 2.0h | Resolved component filename casing mismatch before commit |
| Frontend Phase 4: Bulk actions, CSV, and openings | 2.0h | 2.0h | Refined `BulkResultsModal` unit test assertions |
| Frontend Phase 5: Dashboard, SVG chart, and alerts | 1.5h | 1.5h | Zero-count chart scaling and screen-reader table accessibility |
| Phase 6: Deployment, live QA, and documentation | 1.5h | 1.5h | Render `CORS_ORIGIN` setup, live workflow verification, and submission documentation |
| **Total** | **23.5h** | **26.0h** | **+2.5h over estimate** |

The project took **26.0 hours** against an initial estimate of **23.5 hours** (~10.6% variance). Most of the extra 2.5 hours went into cross-platform Windows/Linux compatibility checks, database-level verification, and live deployment testing rather than unplanned features.

---

## 4. Scope Management: Features Deliberately Excluded

I prioritized completing every required workflow, verifying system invariants, and shipping a live deployment over adding stretch features. The following items were intentionally left out to keep scope focused:

- **Kanban drag-and-drop board:** Prioritized a server-side searchable, filterable, paginated list with explicit `Advance` and `Move to stage` controls so single-step transition rules and partial-success bulk reports stay clear and predictable.
- **Dark mode and additional visual themes:** Maintained a single consistent light design system with high-contrast status badges and visible keyboard focus rings instead of splitting effort across multiple themes.
- **Separate `candidates` table and cross-opening deduplication UI:** Kept candidate contact details on `applications` with an indexed lowercase email field and an `otherApplications` panel on the detail screen, avoiding multi-table identity-merging complexity.
- **User-management CRUD and password-reset flows:** Seeded recruiter and interviewer demo accounts cover all required RBAC paths; administrator onboarding and email-based password resets were outside scope.
- **Calendar scheduling, background email digests, and client-side caching libraries:** Used current-state UTC `interviewsThisWeek` metrics, on-read stalled-alert evaluation, and refetch-after-write consistency instead of introducing scheduling tables, worker queues, or libraries like TanStack Query or Redux.
- **Automated GitHub Actions CI and ephemeral test database:** Focused on fast local automated tests (68 backend + 24 frontend), build-time import-case checks, and smoke scripts against Neon PostgreSQL rather than maintaining a separate CI branch-database pipeline.

---

The project was built incrementally so database integrity, backend authorization, lifecycle rules, and frontend integration reinforced one another at every step. Working bottom-up reduced integration risk, session-level testing surfaced cross-platform and concurrency issues early, and strict scope control ensured the final deliverable is complete, thoroughly tested, and verified in production.