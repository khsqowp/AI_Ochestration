ALTER TABLE burp_history_item ADD COLUMN body_text_attempted TINYINT(1) NOT NULL DEFAULT 0;
UPDATE burp_history_item SET body_text_attempted = 1 WHERE body_text IS NOT NULL AND body_text <> '';
