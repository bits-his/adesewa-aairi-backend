const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

const COVER_DIR = path.resolve(__dirname, '../../uploads/lms/covers');
const LESSON_MEDIA_DIR = path.resolve(__dirname, '../../uploads/lms/lessons');

const COVER_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const LESSON_MEDIA_MIME = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/zip',
  'application/x-zip-compressed',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function ensureCoverDir() {
  fs.mkdirSync(COVER_DIR, { recursive: true });
}

function ensureLessonMediaDir() {
  fs.mkdirSync(LESSON_MEDIA_DIR, { recursive: true });
}

function extensionFor(file, fallback = '.bin') {
  const fromName = path.extname(file.originalname || '').toLowerCase();
  if (fromName && fromName.length <= 8) return fromName;
  if (file.mimetype === 'image/png') return '.png';
  if (file.mimetype === 'image/webp') return '.webp';
  if (file.mimetype === 'image/gif') return '.gif';
  if (file.mimetype === 'image/jpeg') return '.jpg';
  if (file.mimetype === 'video/mp4') return '.mp4';
  if (file.mimetype === 'video/webm') return '.webm';
  if (file.mimetype === 'video/quicktime') return '.mov';
  if (file.mimetype === 'application/pdf') return '.pdf';
  return fallback;
}

const coverStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    ensureCoverDir();
    cb(null, COVER_DIR);
  },
  filename(_req, file, cb) {
    const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${extensionFor(file, '.jpg')}`;
    cb(null, name);
  },
});

const lessonMediaStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    ensureLessonMediaDir();
    cb(null, LESSON_MEDIA_DIR);
  },
  filename(_req, file, cb) {
    const name = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${extensionFor(file)}`;
    cb(null, name);
  },
});

const courseCoverUpload = multer({
  storage: coverStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    if (!COVER_MIME.has(file.mimetype)) {
      const err = new Error('Only JPG, PNG, WebP, or GIF images are allowed.');
      err.status = 400;
      err.code = 'INVALID_FILE_TYPE';
      return cb(err);
    }
    return cb(null, true);
  },
}).single('cover');

const lessonMediaUpload = multer({
  storage: lessonMediaStorage,
  limits: { fileSize: 200 * 1024 * 1024 },
  fileFilter(_req, file, cb) {
    const ok =
      LESSON_MEDIA_MIME.has(file.mimetype) ||
      file.mimetype.startsWith('video/') ||
      file.mimetype.startsWith('image/');
    if (!ok) {
      const err = new Error(
        'Unsupported lesson file type. Use video, PDF/Office docs, images, or zip.'
      );
      err.status = 400;
      err.code = 'INVALID_FILE_TYPE';
      return cb(err);
    }
    return cb(null, true);
  },
}).single('media');

function publicCoverUrl(filename) {
  return `/uploads/lms/covers/${filename}`;
}

function publicLessonMediaUrl(filename) {
  return `/uploads/lms/lessons/${filename}`;
}

module.exports = {
  COVER_DIR,
  LESSON_MEDIA_DIR,
  courseCoverUpload,
  lessonMediaUpload,
  publicCoverUrl,
  publicLessonMediaUrl,
  ensureCoverDir,
  ensureLessonMediaDir,
};
