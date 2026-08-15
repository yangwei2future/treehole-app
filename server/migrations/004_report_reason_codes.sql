ALTER TABLE reports_v2 DROP CONSTRAINT IF EXISTS reports_v2_reason_check;
ALTER TABLE reports_v2 ADD CONSTRAINT reports_v2_reason_check
  CHECK (reason IN ('harassment','contact','self_harm','hate','spam','sexual','minor','other'));
