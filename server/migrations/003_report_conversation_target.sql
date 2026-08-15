ALTER TABLE reports_v2 DROP CONSTRAINT IF EXISTS reports_v2_target_type_check;
ALTER TABLE reports_v2 ADD CONSTRAINT reports_v2_target_type_check
  CHECK (target_type IN ('post','invitation','conversation','message','user'));
