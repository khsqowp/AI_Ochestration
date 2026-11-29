ALTER TABLE burp_history_item
  ADD COLUMN body_text MEDIUMTEXT NULL,
  ADD FULLTEXT INDEX idx_burp_item_body_text (body_text);
