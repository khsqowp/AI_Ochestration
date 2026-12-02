ALTER TABLE security_calendar_events
  MODIFY COLUMN category ENUM('EVENT','INCIDENT','SEMINAR','CTF') NOT NULL;
