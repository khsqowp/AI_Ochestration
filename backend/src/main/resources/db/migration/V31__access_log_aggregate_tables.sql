CREATE TABLE access_ip_stats (
  ip VARCHAR(45) NOT NULL PRIMARY KEY,
  hits BIGINT NOT NULL DEFAULT 0,
  session_hits BIGINT NOT NULL DEFAULT 0,
  last_seen DATETIME(6) NOT NULL
);

CREATE TABLE access_user_stats (
  user_email VARCHAR(320) NOT NULL PRIMARY KEY,
  display_name VARCHAR(120) NULL,
  hits BIGINT NOT NULL DEFAULT 0,
  last_seen DATETIME(6) NOT NULL
);

CREATE TABLE access_total_stats (
  id TINYINT NOT NULL PRIMARY KEY DEFAULT 1,
  total_hits BIGINT NOT NULL DEFAULT 0
);

INSERT INTO access_ip_stats (ip, hits, session_hits, last_seen)
SELECT ip, COUNT(*), SUM(CASE WHEN had_session = TRUE THEN 1 ELSE 0 END), MAX(ts)
FROM access_event
GROUP BY ip;

INSERT INTO access_user_stats (user_email, display_name, hits, last_seen)
SELECT user_email, MAX(user_display_name), COUNT(*), MAX(ts)
FROM access_event
WHERE user_email IS NOT NULL
GROUP BY user_email;

INSERT INTO access_total_stats (id, total_hits)
VALUES (1, (SELECT COUNT(*) FROM access_event));
