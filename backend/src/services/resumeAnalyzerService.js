const axios = require('axios');
const FormData = require('form-data');
const AppError = require('../utils/AppError');
const { MAX_FILE_BYTES } = require('../middleware/resumeUpload');

const MAX_JOB_DESCRIPTION_BYTES = 400 * 1024;
const DEFAULT_TIMEOUT_MS = 180_000;

function getTimeoutMs() {
  const requested = Number(process.env.RESUME_ANALYZER_TIMEOUT_MS);
  return Number.isInteger(requested) && requested >= 1_000 && requested <= 300_000
    ? requested
    : DEFAULT_TIMEOUT_MS;
}

function validateUploadSignature(file) {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
    throw new AppError(422, 'Resume file is required and cannot be empty.', 'RESUME_FILE_REQUIRED');
  }
  if (file.buffer.length > MAX_FILE_BYTES) {
    throw new AppError(413, 'Resume file exceeds the upload size limit.', 'UPLOAD_TOO_LARGE');
  }
  const fileName = String(file.originalname || '').replace(/\\/g, '/').split('/').pop();
  const extension = require('node:path').posix.extname(fileName).toLowerCase();
  const isPdf = extension === '.pdf' && file.buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  const isDocx = extension === '.docx'
    && file.buffer[0] === 0x50 && file.buffer[1] === 0x4b
    && file.buffer[2] === 0x03 && file.buffer[3] === 0x04;
  if (!isPdf && !isDocx) {
    throw new AppError(415, 'File contents do not match a supported PDF or DOCX resume.', 'INVALID_FILE_SIGNATURE');
  }
  return { fileName, extension };
}

function validateJobDescription(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError(422, 'A non-empty jobDescription field is required.', 'VALIDATION_ERROR', [
      { field: 'jobDescription', message: 'Provide job description text.' },
    ]);
  }
  if (Buffer.byteLength(value, 'utf8') > MAX_JOB_DESCRIPTION_BYTES) {
    throw new AppError(413, 'Job description exceeds the allowed size.', 'JOB_DESCRIPTION_TOO_LARGE');
  }
  return value.trim();
}

function mapDownstreamError(error) {
  if (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT') {
    return new AppError(504, 'Resume analysis timed out. Please retry with a smaller document.', 'RESUME_ANALYZER_TIMEOUT');
  }
  const status = error.response?.status;
  if (status === 413) return new AppError(413, 'Resume file or extracted text exceeds the analyzer limit.', 'UPLOAD_TOO_LARGE');
  if (status === 415) return new AppError(415, 'The analyzer could not accept this file type or content.', 'UNSUPPORTED_FILE_TYPE');
  if (status === 422) return new AppError(422, 'The document could not be analyzed. Check that it contains readable text and a job description.', 'ANALYSIS_INPUT_INVALID');
  if (status === 401 || status === 403) return new AppError(503, 'Resume Analyzer service authentication is misconfigured.', 'RESUME_ANALYZER_AUTH_FAILED');
  return new AppError(503, 'Resume Analyzer service is currently unavailable.', 'RESUME_ANALYZER_UNAVAILABLE');
}

async function analyzeResumeUpload(file, jobDescription) {
  const { fileName } = validateUploadSignature(file);
  const cleanJobDescription = validateJobDescription(jobDescription);
  const serviceToken = process.env.RESUME_ANALYZER_SERVICE_TOKEN;
  if (!serviceToken) {
    throw new AppError(503, 'Resume Analyzer service is not configured.', 'RESUME_ANALYZER_NOT_CONFIGURED');
  }

  const baseUrl = (process.env.RESUME_ANALYZER_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
  const form = new FormData();
  form.append('file', file.buffer, {
    filename: fileName,
    contentType: file.mimetype,
    knownLength: file.buffer.length,
  });
  form.append('job_description', cleanJobDescription);

  let response;
  try {
    response = await axios.post(baseUrl + '/analyze', form, {
      headers: {
        ...form.getHeaders(),
        'X-Resume-Service-Token': serviceToken,
      },
      timeout: getTimeoutMs(),
      maxBodyLength: MAX_FILE_BYTES + MAX_JOB_DESCRIPTION_BYTES + 64 * 1024,
      maxContentLength: 2 * 1024 * 1024,
      validateStatus: (status) => status >= 200 && status < 300,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapDownstreamError(error);
  }

  const result = response.data;
  if (!result || typeof result !== 'object' || !result.scores || !result.skills || !result.model_availability) {
    throw new AppError(502, 'Resume Analyzer returned an invalid response.', 'INVALID_ANALYZER_RESPONSE');
  }
  return { fileName, result };
}

async function generateResumeReportPdf(report) {
  const serviceToken = process.env.RESUME_ANALYZER_SERVICE_TOKEN;
  if (!serviceToken) {
    throw new AppError(503, 'Resume Analyzer service is not configured.', 'RESUME_ANALYZER_NOT_CONFIGURED');
  }
  const baseUrl = (process.env.RESUME_ANALYZER_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '');
  let response;
  try {
    response = await axios.post(baseUrl + '/report', report, {
      headers: {
        'Content-Type': 'application/json',
        'X-Resume-Service-Token': serviceToken,
      },
      timeout: getTimeoutMs(),
      maxBodyLength: 1_000_000,
      maxContentLength: 5 * 1024 * 1024,
      responseType: 'arraybuffer',
      validateStatus: (status) => status >= 200 && status < 300,
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw mapDownstreamError(error);
  }

  const pdf = Buffer.from(response.data);
  if (!String(response.headers['content-type'] || '').toLowerCase().includes('application/pdf') || !pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
    throw new AppError(502, 'Resume Analyzer returned an invalid PDF report.', 'INVALID_ANALYZER_REPORT');
  }
  return pdf;
}

module.exports = { analyzeResumeUpload, generateResumeReportPdf, validateUploadSignature, validateJobDescription };
