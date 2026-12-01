CREATE TABLE burp_history_storage_guard (
  guard_id INT NOT NULL,
  PRIMARY KEY (guard_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

INSERT INTO burp_history_storage_guard (guard_id) VALUES (1);
