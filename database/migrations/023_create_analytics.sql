CREATE TABLE IF NOT EXISTS analytics_privacy_settings (
  property ENUM('aairi', 'acl') NOT NULL,
  banner_title VARCHAR(180) NOT NULL,
  banner_body TEXT NOT NULL,
  privacy_url VARCHAR(400) NOT NULL,
  cookie_url VARCHAR(400) NOT NULL,
  retention_days INT NOT NULL DEFAULT 365,
  categories_json JSON NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (property)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO analytics_privacy_settings (property, banner_title, banner_body, privacy_url, cookie_url, retention_days, categories_json)
VALUES
  (
    'aairi',
    'Cookies and privacy',
    'AAIRI uses strictly necessary cookies to run this website. With your permission we also use analytics cookies to understand visits, popular pages and content engagement. We do not sell personal data. You can change this choice at any time.',
    '/privacy',
    '/privacy',
    365,
    JSON_OBJECT(
      'necessary', JSON_OBJECT('label', 'Strictly necessary', 'description', 'Required for security, sessions and essential website functions. Always on.'),
      'analytics', JSON_OBJECT('label', 'Analytics', 'description', 'Helps us understand visitor numbers, page views, traffic sources and article engagement.'),
      'functional', JSON_OBJECT('label', 'Functional', 'description', 'Remembers preferences such as theme.'),
      'marketing', JSON_OBJECT('label', 'Marketing', 'description', 'Used only for campaign attribution such as UTM parameters when you arrive from an email or ad.')
    )
  ),
  (
    'acl',
    'Cookies and privacy',
    'Adesewa Concept Ltd uses strictly necessary cookies to run this website. With your permission we also use analytics cookies to understand visits and how people use our pages. We do not sell personal data. You can change this choice at any time.',
    '/privacy',
    '/privacy',
    365,
    JSON_OBJECT(
      'necessary', JSON_OBJECT('label', 'Strictly necessary', 'description', 'Required for security, sessions and essential website functions. Always on.'),
      'analytics', JSON_OBJECT('label', 'Analytics', 'description', 'Helps us understand visitor numbers, page views, traffic sources and engagement.'),
      'functional', JSON_OBJECT('label', 'Functional', 'description', 'Remembers preferences such as theme.'),
      'marketing', JSON_OBJECT('label', 'Marketing', 'description', 'Used only for campaign attribution such as UTM parameters when you arrive from an email or ad.')
    )
  )
ON DUPLICATE KEY UPDATE property = VALUES(property);

CREATE TABLE IF NOT EXISTS analytics_visitors (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  property ENUM('aairi', 'acl') NOT NULL,
  visitor_hash CHAR(64) NOT NULL,
  first_seen_at DATETIME(3) NOT NULL,
  last_seen_at DATETIME(3) NOT NULL,
  is_returning TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  UNIQUE KEY uq_analytics_visitors_hash (property, visitor_hash),
  KEY idx_analytics_visitors_seen (property, last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  property ENUM('aairi', 'acl') NOT NULL,
  visitor_id BIGINT UNSIGNED NOT NULL,
  session_hash CHAR(64) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  last_activity_at DATETIME(3) NOT NULL,
  ended_at DATETIME(3) NULL,
  entry_path VARCHAR(500) NOT NULL,
  exit_path VARCHAR(500) NULL,
  page_count INT NOT NULL DEFAULT 0,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  bounced TINYINT(1) NOT NULL DEFAULT 1,
  referrer VARCHAR(500) NULL,
  traffic_source VARCHAR(40) NOT NULL DEFAULT 'direct',
  source_platform VARCHAR(80) NULL,
  utm_source VARCHAR(120) NULL,
  utm_medium VARCHAR(120) NULL,
  utm_campaign VARCHAR(180) NULL,
  device VARCHAR(20) NOT NULL DEFAULT 'desktop',
  browser VARCHAR(60) NULL,
  os VARCHAR(60) NULL,
  country VARCHAR(80) NULL,
  city VARCHAR(80) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_analytics_sessions_hash (property, session_hash),
  KEY idx_analytics_sessions_activity (property, last_activity_at),
  KEY idx_analytics_sessions_started (property, started_at),
  KEY idx_analytics_sessions_visitor (visitor_id),
  CONSTRAINT fk_analytics_sessions_visitor FOREIGN KEY (visitor_id) REFERENCES analytics_visitors (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  property ENUM('aairi', 'acl') NOT NULL,
  visitor_id BIGINT UNSIGNED NOT NULL,
  session_id BIGINT UNSIGNED NOT NULL,
  event_type VARCHAR(40) NOT NULL,
  path VARCHAR(500) NULL,
  title VARCHAR(255) NULL,
  content_id BIGINT UNSIGNED NULL,
  duration_ms INT NULL,
  metadata_json JSON NULL,
  occurred_at DATETIME(3) NOT NULL,
  PRIMARY KEY (id),
  KEY idx_analytics_events_property_time (property, occurred_at),
  KEY idx_analytics_events_type (property, event_type, occurred_at),
  KEY idx_analytics_events_path (property, path(191), occurred_at),
  KEY idx_analytics_events_content (property, content_id, event_type),
  KEY idx_analytics_events_session (session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_page_daily (
  property ENUM('aairi', 'acl') NOT NULL,
  day DATE NOT NULL,
  path VARCHAR(500) NOT NULL,
  title VARCHAR(255) NULL,
  views INT NOT NULL DEFAULT 0,
  unique_views INT NOT NULL DEFAULT 0,
  entries INT NOT NULL DEFAULT 0,
  exits INT NOT NULL DEFAULT 0,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (property, day, path(191)),
  KEY idx_analytics_page_daily_views (property, day, views)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_daily_summary (
  property ENUM('aairi', 'acl') NOT NULL,
  day DATE NOT NULL,
  visitors INT NOT NULL DEFAULT 0,
  new_visitors INT NOT NULL DEFAULT 0,
  returning_visitors INT NOT NULL DEFAULT 0,
  sessions INT NOT NULL DEFAULT 0,
  page_views INT NOT NULL DEFAULT 0,
  bounced_sessions INT NOT NULL DEFAULT 0,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  content_views INT NOT NULL DEFAULT 0,
  likes INT NOT NULL DEFAULT 0,
  downloads INT NOT NULL DEFAULT 0,
  PRIMARY KEY (property, day)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_content_stats (
  property ENUM('aairi', 'acl') NOT NULL,
  content_id BIGINT UNSIGNED NOT NULL,
  views INT NOT NULL DEFAULT 0,
  unique_views INT NOT NULL DEFAULT 0,
  likes INT NOT NULL DEFAULT 0,
  downloads INT NOT NULL DEFAULT 0,
  duration_ms BIGINT NOT NULL DEFAULT 0,
  last_activity_at DATETIME(3) NULL,
  PRIMARY KEY (property, content_id),
  KEY idx_analytics_content_views (property, views)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_content_likes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  property ENUM('aairi', 'acl') NOT NULL,
  content_id BIGINT UNSIGNED NOT NULL,
  visitor_hash CHAR(64) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_analytics_content_likes (property, content_id, visitor_hash),
  KEY idx_analytics_likes_content (property, content_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_media_downloads (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  property ENUM('aairi', 'acl') NOT NULL,
  content_id BIGINT UNSIGNED NOT NULL,
  visitor_hash CHAR(64) NOT NULL,
  downloaded_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_analytics_downloads_content (property, content_id, downloaded_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS analytics_consents (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  property ENUM('aairi', 'acl') NOT NULL,
  visitor_hash CHAR(64) NOT NULL,
  choice ENUM('all', 'custom', 'necessary') NOT NULL,
  analytics TINYINT(1) NOT NULL DEFAULT 0,
  functional TINYINT(1) NOT NULL DEFAULT 0,
  marketing TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_analytics_consents (property, visitor_hash),
  KEY idx_analytics_consents_choice (property, choice, updated_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO admin_permissions (slug, description) VALUES
  ('analytics.read', 'View website analytics dashboards'),
  ('analytics.export', 'Export analytics reports'),
  ('analytics.property.aairi', 'Access AAIRI analytics property'),
  ('analytics.property.acl', 'Access ACL analytics property'),
  ('privacy.manage', 'Manage cookie banners and privacy analytics settings')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r
JOIN admin_permissions p
WHERE r.slug = 'super_admin'
  AND p.slug IN ('analytics.read', 'analytics.export', 'analytics.property.aairi', 'analytics.property.acl', 'privacy.manage')
ON DUPLICATE KEY UPDATE role_id = role_id;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r
JOIN admin_permissions p
WHERE r.slug = 'programme_admin'
  AND p.slug IN ('analytics.read', 'analytics.export', 'analytics.property.aairi', 'privacy.manage')
ON DUPLICATE KEY UPDATE role_id = role_id;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r
JOIN admin_permissions p
WHERE r.slug IN ('partnership_officer', 'communications_officer')
  AND p.slug IN ('analytics.read', 'analytics.export', 'analytics.property.aairi', 'analytics.property.acl', 'privacy.manage')
ON DUPLICATE KEY UPDATE role_id = role_id;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r
JOIN admin_permissions p
WHERE r.slug = 'analyst'
  AND p.slug IN ('analytics.read', 'analytics.export', 'analytics.property.aairi', 'analytics.property.acl')
ON DUPLICATE KEY UPDATE role_id = role_id;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r
JOIN admin_permissions p
WHERE r.slug = 'investor_relations'
  AND p.slug IN ('analytics.read', 'analytics.property.aairi')
ON DUPLICATE KEY UPDATE role_id = role_id;
