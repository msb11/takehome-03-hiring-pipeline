
CREATE FUNCTION forbid_event_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'application_events is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER application_events_no_update_delete
  BEFORE UPDATE OR DELETE ON application_events
  FOR EACH ROW EXECUTE FUNCTION forbid_event_mutation();

CREATE TRIGGER application_events_no_truncate
  BEFORE TRUNCATE ON application_events
  FOR EACH STATEMENT EXECUTE FUNCTION forbid_event_mutation();

ALTER TABLE application_events ADD CONSTRAINT events_feedback_has_body
  CHECK (type <> 'FEEDBACK' OR (body IS NOT NULL AND length(btrim(body)) > 0));
ALTER TABLE application_events ADD CONSTRAINT events_stage_moves_have_stages
  CHECK (type NOT IN ('STAGE_CHANGED','REJECTED','REINSTATED')
         OR (from_stage IS NOT NULL AND to_stage IS NOT NULL));
ALTER TABLE application_events ADD CONSTRAINT events_panel_changes_have_subject
  CHECK (type NOT IN ('INTERVIEWER_ASSIGNED','INTERVIEWER_REMOVED')
         OR subject_user_id IS NOT NULL);

ALTER TABLE applications ADD CONSTRAINT applications_email_lowercase
  CHECK (candidate_email = lower(candidate_email));
ALTER TABLE applications ADD CONSTRAINT applications_rejected_from_consistent
  CHECK (
    (stage = 'REJECTED' AND rejected_from_stage IS NOT NULL AND rejected_from_stage <> 'REJECTED')
    OR (stage <> 'REJECTED' AND rejected_from_stage IS NULL)
  );

CREATE FUNCTION enforce_interviewer_role() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id AND role = 'INTERVIEWER') THEN
    RAISE EXCEPTION 'Only users with the INTERVIEWER role can be assigned to an application';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER application_interviewers_role_check
  BEFORE INSERT ON application_interviewers
  FOR EACH ROW EXECUTE FUNCTION enforce_interviewer_role();