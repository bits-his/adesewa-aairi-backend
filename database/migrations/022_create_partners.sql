CREATE TABLE IF NOT EXISTS aairi_partners (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  slug VARCHAR(80) NOT NULL,
  name VARCHAR(180) NOT NULL,
  role VARCHAR(255) NOT NULL,
  category VARCHAR(80) NOT NULL,
  description TEXT NOT NULL,
  website VARCHAR(400) NULL,
  logo_path VARCHAR(400) NULL,
  photo_path VARCHAR(400) NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'Proposed',
  is_hidden TINYINT(1) NOT NULL DEFAULT 0,
  show_in_directory TINYINT(1) NOT NULL DEFAULT 0,
  featured_on_about TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  profile_json JSON NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_aairi_partners_slug (slug),
  KEY idx_aairi_partners_sort (sort_order),
  KEY idx_aairi_partners_hidden (is_hidden),
  KEY idx_aairi_partners_featured (featured_on_about)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO admin_permissions (slug, description) VALUES
  ('partners.read', 'View partner directory records'),
  ('partners.manage', 'Create, update, reorder, and hide partners')
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r
JOIN admin_permissions p
WHERE r.slug IN ('super_admin', 'programme_admin', 'partnership_officer', 'communications_officer')
  AND p.slug IN ('partners.read', 'partners.manage')
ON DUPLICATE KEY UPDATE role_id = role_id;

INSERT INTO admin_role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM admin_roles r
JOIN admin_permissions p
WHERE r.slug = 'analyst'
  AND p.slug = 'partners.read'
ON DUPLICATE KEY UPDATE role_id = role_id;
