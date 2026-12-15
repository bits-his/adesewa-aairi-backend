-- Allow course lessons to be graded assignments with due dates.
ALTER TABLE lms_lessons
  MODIFY COLUMN type ENUM('video', 'document', 'resource', 'quiz', 'assignment') NOT NULL;

ALTER TABLE lms_lessons
  ADD COLUMN assignment_json JSON NULL AFTER quiz_json;
