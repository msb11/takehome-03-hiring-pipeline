DROP INDEX "applications_job_opening_id_candidate_email_key";

CREATE INDEX "application_events_type_created_at_idx" ON "application_events"("type", "created_at");

CREATE INDEX "applications_candidate_email_idx" ON "applications"("candidate_email");

CREATE UNIQUE INDEX "applications_active_job_candidate_key"
  ON "applications" ("job_opening_id", "candidate_email")
  WHERE "stage" <> 'REJECTED';
