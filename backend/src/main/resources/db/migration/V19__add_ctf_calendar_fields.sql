ALTER TABLE security_calendar_events
  ADD COLUMN event_end_date DATE NULL,
  ADD COLUMN source_key VARCHAR(160) NULL,
  ADD UNIQUE KEY uq_security_calendar_events_source_key (source_key);
