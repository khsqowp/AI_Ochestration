ALTER TABLE burp_history_item
  DROP INDEX idx_burp_item_body_text,
  ADD FULLTEXT INDEX idx_burp_item_body_text (body_text) WITH PARSER ngram;
