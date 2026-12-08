-- Host/URL/path/comment search ("q" param) was a LIKE '%term%' OR regexp_like scan across all
-- 152k+ rows -- 26s for a term with zero matches (worst case: no early exit). Mirrors the ngram
-- fulltext fix already applied to body_text in V24/V25 for the same substring-search problem.
ALTER TABLE burp_history_item ADD FULLTEXT INDEX idx_burp_item_text_search (host, url, path, comment) WITH PARSER ngram;
