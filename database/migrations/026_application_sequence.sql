CREATE TABLE IF NOT EXISTS aairi_sequences (
  name VARCHAR(64) NOT NULL,
  next_value INT UNSIGNED NOT NULL,
  PRIMARY KEY (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO aairi_sequences (name, next_value)
VALUES ('application', 1)
ON DUPLICATE KEY UPDATE name = name;
