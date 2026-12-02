CREATE TABLE dashboard_update_seen (
  user_id BINARY(16) NOT NULL,
  last_seen_date DATE NOT NULL,
  PRIMARY KEY (user_id),
  CONSTRAINT fk_dashboard_update_seen_user FOREIGN KEY (user_id) REFERENCES app_users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO dashboard_update_seen (user_id, last_seen_date)
SELECT id, CURDATE() FROM app_users;
