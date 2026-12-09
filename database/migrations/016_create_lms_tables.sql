CREATE TABLE IF NOT EXISTS lms_users (
  id VARCHAR(64) NOT NULL,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  role ENUM('admin', 'participant', 'mentor', 'applicant') NOT NULL,
  title VARCHAR(120) NULL,
  organization VARCHAR(150) NULL,
  avatar_url VARCHAR(512) NULL,
  status ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_lms_users_email (email),
  KEY idx_lms_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_facilitators (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  role_title VARCHAR(200) NOT NULL,
  email VARCHAR(190) NULL,
  avatar_url VARCHAR(512) NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_cohorts (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(150) NOT NULL,
  status ENUM('Planning', 'Onboarding', 'Active', 'Alumni') NOT NULL DEFAULT 'Planning',
  capacity INT NOT NULL DEFAULT 40,
  start_date VARCHAR(64) NOT NULL,
  end_date VARCHAR(64) NOT NULL,
  programme VARCHAR(150) NOT NULL,
  progress INT NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  timetable_published TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_cohort_facilitators (
  cohort_id VARCHAR(64) NOT NULL,
  facilitator_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (cohort_id, facilitator_id),
  CONSTRAINT fk_lms_cf_cohort FOREIGN KEY (cohort_id) REFERENCES lms_cohorts (id) ON DELETE CASCADE,
  CONSTRAINT fk_lms_cf_facilitator FOREIGN KEY (facilitator_id) REFERENCES lms_facilitators (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_enrolments (
  id VARCHAR(64) NOT NULL,
  name VARCHAR(120) NOT NULL,
  business VARCHAR(150) NOT NULL,
  country VARCHAR(80) NOT NULL,
  sector VARCHAR(120) NOT NULL,
  email VARCHAR(190) NOT NULL,
  application_id VARCHAR(64) NOT NULL,
  score INT NOT NULL DEFAULT 0,
  account_status ENUM('Pending activation', 'Invited', 'Activated') NOT NULL DEFAULT 'Pending activation',
  cohort_id VARCHAR(64) NULL,
  onboarding ENUM('Not started', 'In progress', 'Complete') NOT NULL DEFAULT 'Not started',
  phone VARCHAR(40) NULL,
  notes TEXT NULL,
  avatar_url VARCHAR(512) NULL,
  user_id VARCHAR(64) NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_lms_enrolments_cohort (cohort_id),
  KEY idx_lms_enrolments_email (email),
  KEY idx_lms_enrolments_user (user_id),
  CONSTRAINT fk_lms_enrolments_cohort FOREIGN KEY (cohort_id) REFERENCES lms_cohorts (id) ON DELETE SET NULL,
  CONSTRAINT fk_lms_enrolments_user FOREIGN KEY (user_id) REFERENCES lms_users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_timetable_slots (
  id VARCHAR(64) NOT NULL,
  cohort_id VARCHAR(64) NOT NULL,
  day VARCHAR(32) NOT NULL,
  date_label VARCHAR(64) NOT NULL DEFAULT '',
  time_label VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  type ENUM('Live session', 'Self-paced', 'Clinic', 'Office hours') NOT NULL,
  course_id VARCHAR(64) NULL,
  lesson_id VARCHAR(64) NULL,
  facilitator VARCHAR(120) NOT NULL,
  location VARCHAR(120) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_lms_timetable_cohort (cohort_id),
  CONSTRAINT fk_lms_timetable_cohort FOREIGN KEY (cohort_id) REFERENCES lms_cohorts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_courses (
  id VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  short_title VARCHAR(120) NOT NULL,
  description TEXT NOT NULL,
  cover_image VARCHAR(512) NOT NULL,
  facilitator VARCHAR(120) NOT NULL,
  facilitator_title VARCHAR(200) NOT NULL,
  duration VARCHAR(64) NOT NULL,
  published TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_course_cohorts (
  course_id VARCHAR(64) NOT NULL,
  cohort_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (course_id, cohort_id),
  CONSTRAINT fk_lms_cc_course FOREIGN KEY (course_id) REFERENCES lms_courses (id) ON DELETE CASCADE,
  CONSTRAINT fk_lms_cc_cohort FOREIGN KEY (cohort_id) REFERENCES lms_cohorts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_modules (
  id VARCHAR(64) NOT NULL,
  course_id VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  summary TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_lms_modules_course (course_id),
  CONSTRAINT fk_lms_modules_course FOREIGN KEY (course_id) REFERENCES lms_courses (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_lessons (
  id VARCHAR(64) NOT NULL,
  module_id VARCHAR(64) NOT NULL,
  title VARCHAR(255) NOT NULL,
  type ENUM('video', 'document', 'resource', 'quiz') NOT NULL,
  duration VARCHAR(32) NOT NULL,
  description TEXT NOT NULL,
  content TEXT NULL,
  resource_url VARCHAR(512) NULL,
  media_json JSON NULL,
  quiz_json JSON NULL,
  sort_order INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id),
  KEY idx_lms_lessons_module (module_id),
  CONSTRAINT fk_lms_lessons_module FOREIGN KEY (module_id) REFERENCES lms_modules (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS lms_lesson_progress (
  user_id VARCHAR(64) NOT NULL,
  lesson_id VARCHAR(64) NOT NULL,
  course_id VARCHAR(64) NOT NULL,
  completed TINYINT(1) NOT NULL DEFAULT 0,
  completed_at DATETIME(3) NULL,
  PRIMARY KEY (user_id, lesson_id),
  KEY idx_lms_progress_course (course_id),
  CONSTRAINT fk_lms_progress_user FOREIGN KEY (user_id) REFERENCES lms_users (id) ON DELETE CASCADE,
  CONSTRAINT fk_lms_progress_lesson FOREIGN KEY (lesson_id) REFERENCES lms_lessons (id) ON DELETE CASCADE,
  CONSTRAINT fk_lms_progress_course FOREIGN KEY (course_id) REFERENCES lms_courses (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;