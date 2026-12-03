const multer = require('multer');
const path = require('node:path');
const AppError = require('../utils/AppError');

const MAX_FILE_BYTES = Number(process.env.RESUME_MAX_UPLOAD_BYTES) || 5 * 1024 * 1024;
const MAX_JOB_DESCRIPTION_BYTES = 400 * 1024;
const CONTENT_TYPES = {
  '.pdf': new Set(['application/pdf', 'application/octet-stream']),
  '.docx': new Set([
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/octet-stream',
  ]),
};

const uploadResume = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_BYTES,
    files: 1,
    fields: 1,
    parts: 2,
    fieldNameSize: 64,
    fieldSize: MAX_JOB_DESCRIPTION_BYTES,
    headerPairs: 100,
  },
  // Keep this callback synchronous: current Multer versions document a race with
  // asynchronous file filters and size-limit enforcement.
  fileFilter(req, file, callback) {
    const safeName = String(file.originalname || '').replace(/\\/g, '/').split('/').pop();
    const extension = path.posix.extname(safeName).toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(CONTENT_TYPES, extension)) {
      callback(new AppError(415, 'Upload a PDF or DOCX resume.', 'UNSUPPORTED_FILE_TYPE'));
      return;
    }
    if (!CONTENT_TYPES[extension].has(String(file.mimetype || '').toLowerCase())) {
      callback(new AppError(415, 'The file extension and declared file type do not match.', 'UNSUPPORTED_FILE_TYPE'));
      return;
    }
    callback(null, true);
  },
}).single('resume');

module.exports = { uploadResume, MAX_FILE_BYTES };
