CREATE TABLE local_cve_dismissal (
  input_key VARCHAR(200) NOT NULL,
  vendor VARCHAR(200) NOT NULL,
  product VARCHAR(200) NOT NULL,
  dismissed_count INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (input_key, vendor, product)
);
