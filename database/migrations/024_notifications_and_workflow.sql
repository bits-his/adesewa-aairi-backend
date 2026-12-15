CREATE TABLE IF NOT EXISTS aairi_notification_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  organisation ENUM('aairi', 'acl') NOT NULL DEFAULT 'aairi',
  event_type VARCHAR(60) NOT NULL,
  reference_code VARCHAR(64) NOT NULL,
  recipient VARCHAR(190) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  status ENUM('sent', 'failed', 'skipped') NOT NULL,
  error_message VARCHAR(400) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_aairi_notification_event (event_type, reference_code),
  KEY idx_aairi_notification_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS aairi_application_notes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  actor_id BIGINT UNSIGNED NULL,
  body TEXT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_aairi_app_notes_app (application_id),
  CONSTRAINT fk_aairi_app_notes_app FOREIGN KEY (application_id) REFERENCES aairi_applications (id) ON DELETE CASCADE,
  CONSTRAINT fk_aairi_app_notes_actor FOREIGN KEY (actor_id) REFERENCES admin_users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS aairi_application_status_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  application_id BIGINT UNSIGNED NOT NULL,
  from_status VARCHAR(40) NULL,
  to_status VARCHAR(40) NOT NULL,
  actor_id BIGINT UNSIGNED NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_aairi_app_status_hist_app (application_id),
  CONSTRAINT fk_aairi_app_status_hist_app FOREIGN KEY (application_id) REFERENCES aairi_applications (id) ON DELETE CASCADE,
  CONSTRAINT fk_aairi_app_status_hist_actor FOREIGN KEY (actor_id) REFERENCES admin_users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE aairi_applications
  MODIFY COLUMN status ENUM(
    'received',
    'under_review',
    'information_required',
    'shortlisted',
    'approved',
    'not_selected'
  ) NOT NULL DEFAULT 'received';

ALTER TABLE aairi_contact_enquiries
  MODIFY COLUMN status ENUM('new', 'read', 'in_progress', 'replied', 'resolved') NOT NULL DEFAULT 'new';
