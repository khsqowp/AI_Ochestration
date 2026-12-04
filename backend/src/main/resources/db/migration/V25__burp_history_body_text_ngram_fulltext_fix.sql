-- V24 combined DROP INDEX + ADD FULLTEXT INDEX WITH PARSER into a single ALTER TABLE
-- statement. On MySQL 8.4 that silently keeps the old (default) parser even though the
-- statement succeeds instantly with no error or warning -- confirmed on production, where
-- V24 "succeeded" in 14ms and the index was still the default parser. Splitting the drop
-- and the add into two separate ALTER TABLE statements actually applies WITH PARSER ngram.
ALTER TABLE burp_history_item DROP INDEX idx_burp_item_body_text;
ALTER TABLE burp_history_item ADD FULLTEXT INDEX idx_burp_item_body_text (body_text) WITH PARSER ngram;
