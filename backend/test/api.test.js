const test = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const http = require('node:http');

process.env.JWT_SECRET = 'interviewverse-test-secret';
process.env.RESUME_ANALYZER_SERVICE_TOKEN ||= 'resume-analyzer-test-service-token';
process.env.RESUME_MAX_UPLOAD_BYTES ||= String(1024 * 1024);
const useRealResumeAnalyzer = process.env.RESUME_ANALYZER_E2E === '1';

const app = require('../src/app');
const User = require('../src/models/User');
const Contact = require('../src/models/Contact');
const NewsletterSubscriber = require('../src/models/NewsletterSubscriber');
const Interview = require('../src/models/Interview');
const ResumeAnalysis = require('../src/models/ResumeAnalysis');
const CodingSubmission = require('../src/models/CodingSubmission');
const CodingProblem = require('../src/models/CodingProblem');

const studentId = new mongoose.Types.ObjectId().toString();
const otherStudentId = new mongoose.Types.ObjectId().toString();
const now = new Date();
const user = {
  _id: studentId,
  name: 'Test Student',
  email: 'student@example.test',
  role: 'student',
  targetRole: 'Backend Developer',
  education: 'Computer Science',
  experienceLevel: 'entry',
  location: 'Pune',
  bio: 'Preparing for interviews',
  isActive: true,
  passwordHash: 'must-never-be-returned',
};

const state = {
  users: [user],
  contacts: [],
  subscribers: new Set(),
  interviews: [
    { _id: 'i-1', userId: studentId, title: 'API design interview', type: 'technical', status: 'completed', overallScore: 86, createdAt: now, startedAt: now, completedAt: now, skillScores: [{ skill: 'Communication', score: 82 }] },
    { _id: 'i-2', userId: studentId, title: 'Behavioral interview', type: 'behavioral', status: 'completed', overallScore: 90, createdAt: now, startedAt: now, completedAt: now, skillScores: [{ skill: 'Communication', score: 90 }] },
    { _id: 'i-3', userId: studentId, title: 'Practice session', type: 'mixed', status: 'in_progress', overallScore: null, createdAt: now, startedAt: now, completedAt: null, skillScores: [] },
    { _id: 'i-other', userId: otherStudentId, title: 'Private interview', type: 'technical', status: 'completed', overallScore: 100, createdAt: now, startedAt: now, completedAt: now, skillScores: [] },
  ],
  resumes: [
    { _id: 'r-1', userId: studentId, fileName: 'student-cv.pdf', status: 'completed', score: 77, scoreSource: 'local_rule_based', createdAt: now, analyzedAt: now },
    { _id: 'r-other', userId: otherStudentId, fileName: 'private-cv.pdf', status: 'completed', score: 100, scoreSource: 'local_rule_based', createdAt: now, analyzedAt: now },
  ],
  submissions: [
    { _id: 'c-1', userId: studentId, problemId: 'p-1', problemTitle: 'Two Sum', status: 'accepted', submittedAt: now, createdAt: now },
    { _id: 'c-2', userId: studentId, problemId: 'p-1', problemTitle: 'Two Sum', status: 'accepted', submittedAt: now, createdAt: now },
    { _id: 'c-3', userId: studentId, problemId: 'p-2', problemTitle: 'Valid Parentheses', status: 'accepted', submittedAt: now, createdAt: now },
    { _id: 'c-other', userId: otherStudentId, problemId: 'p-4', problemTitle: 'Private problem', status: 'accepted', submittedAt: now, createdAt: now },
  ],
  practiceResources: [{ isPublished: true }, { isPublished: false }],
  createdResumeRecords: [],
  ownedFindFilters: [],
  aggregateFilters: [],
};

const upstreamCapture = { requests: 0, reportRequests: 0, authorization: null, body: Buffer.alloc(0), reportBody: null };
let analyzerStubServer;

function sameId(left, right) {
  return String(left) === String(right);
}

function ownerFromFilter(filter = {}) {
  if (filter.userId) return filter.userId;
  const clause = (filter.$and || []).find((item) => item.userId);
  return clause?.userId;
}

function matchesDate(value, condition) {
  if (!condition || typeof condition !== 'object') return true;
  if (condition.$gte && (!value || new Date(value) < condition.$gte)) return false;
  if (condition.$lt && (!value || new Date(value) >= condition.$lt)) return false;
  return true;
}

function matchesInterview(item, filter = {}) {
  const owner = ownerFromFilter(filter);
  if (owner && !sameId(item.userId, owner)) return false;
  const clauses = [filter, ...(filter.$and || [])];
  for (const clause of clauses) {
    if (clause.status && item.status !== clause.status) return false;
    if (clause.completedAt && !matchesDate(item.completedAt, clause.completedAt)) return false;
    if (clause.overallScore && typeof item.overallScore !== 'number') return false;
  }
  return true;
}

function makeQuery(initialValue) {
  let value = initialValue;
  return {
    select() { return this; },
    sort(spec = {}) {
      const fields = Object.entries(spec).filter(([field]) => field !== '_id');
      value = [...value].sort((left, right) => {
        for (const [field, direction] of fields) {
          const a = left[field] == null ? '' : left[field];
          const b = right[field] == null ? '' : right[field];
          const comparison = a instanceof Date || b instanceof Date ? new Date(a) - new Date(b) : String(a).localeCompare(String(b));
          if (comparison) return comparison * direction;
        }
        return 0;
      });
      return this;
    },
    skip(count) { value = value.slice(count); return this; },
    limit(count) { value = value.slice(0, count); return this; },
    lean() { return Promise.resolve(value); },
    then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); },
  };
}

const restorers = [];
function replace(target, key, implementation) {
  const hadOwn = Object.prototype.hasOwnProperty.call(target, key);
  const previous = target[key];
  restorers.push(() => {
    if (hadOwn) target[key] = previous;
    else delete target[key];
  });
  target[key] = implementation;
}

const createdContactInputs = [];
const createdNewsletterEmails = [];
const authToken = jwt.sign({ sub: studentId }, process.env.JWT_SECRET, { expiresIn: '1h' });

replace(User, 'findById', (id) => makeQuery(sameId(id, studentId) ? user : null));
replace(User, 'findByIdAndUpdate', (id, update) => {
  if (sameId(id, studentId)) Object.assign(user, update.$set);
  return makeQuery(sameId(id, studentId) ? user : null);
});
replace(User, 'countDocuments', (filter = {}) => Promise.resolve(state.users.filter((item) => {
  if (filter.role && item.role !== filter.role) return false;
  if (filter.isActive?.$ne === false && item.isActive === false) return false;
  return true;
}).length));
replace(Contact, 'create', async (value) => {
  createdContactInputs.push(value);
  state.contacts.push(value);
  return value;
});
replace(NewsletterSubscriber, 'findOne', (filter) => makeQuery(state.subscribers.has(filter.email) ? { _id: 'subscriber-id' } : null));
replace(NewsletterSubscriber, 'create', async (value) => {
  if (state.subscribers.has(value.email)) {
    const error = new Error('duplicate');
    error.code = 11000;
    throw error;
  }
  state.subscribers.add(value.email);
  createdNewsletterEmails.push(value.email);
  return value;
});
replace(Interview, 'find', (filter = {}) => {
  const owner = ownerFromFilter(filter);
  if (owner) state.ownedFindFilters.push(owner);
  return makeQuery(state.interviews.filter((item) => matchesInterview(item, filter)));
});
replace(Interview, 'countDocuments', (filter = {}) => Promise.resolve(state.interviews.filter((item) => matchesInterview(item, filter)).length));
replace(Interview, 'aggregate', (pipeline) => {
  const firstMatch = pipeline.find((stage) => stage.$match)?.$match || {};
  state.aggregateFilters.push(ownerFromFilter(firstMatch) || (firstMatch.$and || []).find((item) => item.userId)?.userId);
  if (pipeline.some((stage) => stage.$unwind)) {
    const scores = new Map();
    state.interviews.filter((item) => sameId(item.userId, studentId) && item.status === 'completed').forEach((item) => {
      (item.skillScores || []).forEach((skillScore) => {
        const entry = scores.get(skillScore.skill) || { total: 0, evaluations: 0 };
        entry.total += skillScore.score;
        entry.evaluations += 1;
        scores.set(skillScore.skill, entry);
      });
    });
    return Promise.resolve([...scores.entries()].map(([skill, item]) => ({ _id: skill, averageScore: item.total / item.evaluations, evaluations: item.evaluations })));
  }
  if (pipeline.some((stage) => stage.$addFields)) {
    const months = new Map();
    state.interviews.filter((item) => sameId(item.userId, studentId) && item.status === 'completed' && typeof item.overallScore === 'number').forEach((item) => {
      const date = item.completedAt || item.createdAt;
      const month = date.toISOString().slice(0, 7);
      const entry = months.get(month) || { total: 0, count: 0 };
      entry.total += item.overallScore;
      entry.count += 1;
      months.set(month, entry);
    });
    return Promise.resolve([...months.entries()].map(([_id, item]) => ({ _id, averageScore: item.total / item.count, count: item.count })));
  }
  const scores = state.interviews.filter((item) => sameId(item.userId, studentId) && item.status === 'completed' && typeof item.overallScore === 'number');
  return Promise.resolve(scores.length ? [{ _id: null, averageScore: scores.reduce((total, item) => total + item.overallScore, 0) / scores.length, count: scores.length }] : []);
});
replace(ResumeAnalysis, 'find', (filter = {}) => {
  if (filter.userId) state.ownedFindFilters.push(filter.userId);
  return makeQuery(state.resumes.filter((item) => !filter.userId || sameId(item.userId, filter.userId)));
});
replace(ResumeAnalysis, 'countDocuments', (filter = {}) => Promise.resolve(state.resumes.filter((item) => {
  return (!filter.userId || sameId(item.userId, filter.userId)) && (!filter.status || item.status === filter.status);
}).length));
replace(ResumeAnalysis, 'create', async (value) => {
  const record = { ...value, _id: new mongoose.Types.ObjectId(), createdAt: now, updatedAt: now };
  state.createdResumeRecords.push(record);
  state.resumes.push(record);
  return record;
});
replace(ResumeAnalysis, 'findOne', (filter = {}) => {
  if (filter.userId) state.ownedFindFilters.push(filter.userId);
  const record = state.resumes.find((item) => sameId(item._id, filter._id) && sameId(item.userId, filter.userId)) || null;
  return makeQuery(record);
});
replace(ResumeAnalysis, 'findOneAndDelete', async (filter = {}) => {
  if (filter.userId) state.ownedFindFilters.push(filter.userId);
  const index = state.resumes.findIndex((item) => sameId(item._id, filter._id) && sameId(item.userId, filter.userId));
  if (index < 0) return null;
  return state.resumes.splice(index, 1)[0];
});
replace(CodingSubmission, 'find', (filter = {}) => {
  if (filter.userId) state.ownedFindFilters.push(filter.userId);
  return makeQuery(state.submissions.filter((item) => !filter.userId || sameId(item.userId, filter.userId)));
});
replace(CodingSubmission, 'distinct', async (field, filter = {}) => [...new Set(state.submissions
  .filter((item) => sameId(item.userId, filter.userId) && item.status === filter.status && item[field])
  .map((item) => item[field]))]);
replace(CodingProblem, 'countDocuments', (filter = {}) => Promise.resolve(state.practiceResources.filter((item) => item.isPublished === filter.isPublished).length));

let server;
let baseUrl;
test.before(async () => {
  if (useRealResumeAnalyzer) {
    if (!process.env.RESUME_ANALYZER_URL || !process.env.RESUME_ANALYZER_SERVICE_TOKEN) {
      throw new Error('Set RESUME_ANALYZER_URL and RESUME_ANALYZER_SERVICE_TOKEN for the real analyzer workflow test.');
    }
  } else {
    analyzerStubServer = http.createServer((req, res) => {
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        upstreamCapture.requests += 1;
        upstreamCapture.authorization = req.headers['x-resume-service-token'];
        upstreamCapture.body = Buffer.concat(chunks);
        if (req.url === '/report') {
          upstreamCapture.reportRequests += 1;
          upstreamCapture.reportBody = JSON.parse(upstreamCapture.body.toString('utf8'));
          res.writeHead(200, {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'attachment; filename="test-analysis.pdf"',
          });
          res.end(Buffer.from('%PDF-1.7\nMock report'));
          return;
        }
        res.writeHead(upstreamCapture.authorization === process.env.RESUME_ANALYZER_SERVICE_TOKEN ? 200 : 401, {
          'Content-Type': 'application/json',
        });
        res.end(JSON.stringify({
          status: 'ok',
          scores: {
            resume_quality: {
              value: 75,
              checks: [{ key: 'contact', label: 'Contact information', found: true, weight: 20 }],
            },
            job_match: { value: 50, matched_skill_count: 1, required_skill_count: 2 },
            skill_readiness: { value: 0, practical_evidence_count: 0, required_skill_count: 2 },
            compatibility_score: null,
            compatibility_score_reason: 'No pair model exists.',
            ats_score_proxy: { value: 42.5 },
            semantic_similarity: { value: 0.65 },
          },
          resume_category: { value: 'Data Science' },
          skills: {
            resume_detected: [{ skill: 'SQL', evidence: 'SQL' }],
            job_description_detected: [{ skill: 'SQL', evidence: 'SQL' }, { skill: 'Excel', evidence: 'Excel' }],
            matched: [{ skill: 'SQL', resume_evidence: 'SQL', job_description_evidence: 'SQL' }],
            missing_from_resume: [{ skill: 'Excel', job_description_evidence: 'Excel' }],
            resume_only: [],
            dictionary: { id: 'test-dictionary', term_count: 2, verification_status: 'Test fixture.', method: 'Literal phrase test.' },
          },
          career_guidance: {
            job_requirements: {
              job_title: 'Backend Developer',
              required_skills: [{ skill: 'SQL', category: 'Databases', priority: 'required', job_description_evidence: 'SQL' }],
              preferred_skills: [{ skill: 'Excel', category: 'Developer Tools', priority: 'preferred', job_description_evidence: 'Excel' }],
              responsibilities: [], experience: [], education: [], tools_and_technologies: [], important_keywords: ['SQL'],
            },
            job_suitability: {
              score: 75, status: 'Good Match', explanation: 'Resume evidence matched three of four requirements.',
              method: 'Weighted evidence coverage.', matched_requirement_count: 3, assessable_requirement_count: 4,
              missing_requirements: [{ kind: 'skill', text: 'Excel', skill: 'Excel', priority: 'preferred', status: 'not_detected', job_description_evidence: 'Excel' }],
            },
            skill_match: {
              in_resume: [{ skill: 'SQL', category: 'Databases', priority: 'required', resume_evidence: 'SQL', job_description_evidence: 'SQL' }],
              missing_from_resume: [{ skill: 'Excel', category: 'Developer Tools', priority: 'preferred', job_description_evidence: 'Excel' }],
              resume_only: [], interpretation: 'Not detected is not proof of missing ability.',
            },
            resume_improvements: [],
            preparation: {
              technical_topics: [], interview_questions: [], coding_practice: [], roadmap: [],
            },
          },
          evidence: { strengths: [], improvement_suggestions: [] },
          model_availability: { ats_score_proxy: true, semantic_similarity: true, resume_category: true, skill_dictionary: true },
          warnings: [],
          input_summary: { resume_characters: 80, job_description_characters: 50 },
        }));
      });
    });
    await new Promise((resolve) => analyzerStubServer.listen(0, '127.0.0.1', resolve));
    process.env.RESUME_ANALYZER_URL = 'http://127.0.0.1:' + analyzerStubServer.address().port;
  }
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = 'http://127.0.0.1:' + server.address().port;
});

test.after(async () => {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  if (analyzerStubServer) {
    analyzerStubServer.closeAllConnections?.();
    await new Promise((resolve) => analyzerStubServer.close(resolve));
  }
  restorers.reverse().forEach((restore) => restore());
});

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (Object.prototype.hasOwnProperty.call(options, 'body') && typeof options.body !== 'string' && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
    options = { ...options, body: JSON.stringify(options.body) };
  }
  const response = await fetch(baseUrl + path, { ...options, headers });
  return { status: response.status, body: await response.json() };
}

function authorized(options = {}) {
  return { ...options, headers: { ...options.headers, Authorization: 'Bearer ' + authToken } };
}

test('contact endpoint validates, sanitizes, and stores submitted fields', async () => {
  const result = await request('/api/contact', {
    method: 'POST',
    body: { name: '<b>Riya</b>', email: 'RIYA@example.test', subject: '  Help  ', message: 'Line one\nline two' },
  });
  assert.equal(result.status, 201);
  assert.deepEqual(result.body.data, { received: true });
  assert.deepEqual(createdContactInputs.at(-1), {
    name: 'Riya', email: 'riya@example.test', subject: 'Help', message: 'Line one line two',
  });
});

test('contact endpoint rejects empty and malformed submissions', async () => {
  const empty = await request('/api/contact', { method: 'POST', body: {} });
  const nullBody = await request('/api/contact', { method: 'POST', body: null });
  const malformed = await request('/api/contact', {
    method: 'POST',
    body: { name: 'Riya', email: 'not-an-email', subject: 'Question', message: 'Hello' },
  });
  const tooLongEmail = await request('/api/contact', {
    method: 'POST',
    body: { name: 'Riya', email: 'a'.repeat(243) + '@example.com', subject: 'Question', message: 'Hello' },
  });
  assert.equal(empty.status, 422);
  assert.equal(nullBody.status, 400);
  assert.equal(malformed.status, 422);
  assert.equal(tooLongEmail.status, 422);
  assert.equal(state.contacts.length, 1);
});

test('newsletter subscription stores a normalized email and reports duplicates without exposing the list', async () => {
  const first = await request('/api/newsletter/subscribe', { method: 'POST', body: { email: 'Updates@Example.test' } });
  const duplicate = await request('/api/newsletter/subscribe', { method: 'POST', body: { email: 'updates@example.test' } });
  assert.equal(first.status, 201);
  assert.deepEqual(first.body.data, { subscribed: true });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'ALREADY_SUBSCRIBED');
  assert.equal(JSON.stringify(first.body).includes('updates@example.test'), false);
  assert.deepEqual(createdNewsletterEmails, ['updates@example.test']);
});

test('public stats expose database counts without personal information', async () => {
  const result = await request('/api/public/stats');
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.data, {
    registeredStudents: 1,
    completedMockInterviews: 3,
    availablePracticeResources: 1,
  });
  assert.equal(JSON.stringify(result.body).includes('student@example.test'), false);
});

test('dashboard routes reject requests without a verified bearer token', async () => {
  const result = await request('/api/dashboard/overview');
  assert.equal(result.status, 401);
  assert.equal(result.body.error.code, 'UNAUTHENTICATED');
});

test('overview aggregates actual account records and scopes every data query to the signed-in student', async () => {
  state.ownedFindFilters.length = 0;
  state.aggregateFilters.length = 0;
  const result = await request('/api/dashboard/overview', authorized());
  assert.equal(result.status, 200);
  assert.deepEqual(result.body.data.stats, {
    totalInterviews: 3,
    completedInterviews: 2,
    averageInterviewScore: 88,
    scoredInterviews: 2,
    completedResumeAnalyses: 1,
    codingProblemsSolved: 2,
  });
  assert.equal(result.body.data.student.name, 'Test Student');
  assert.equal(result.body.data.recentActivity.some((item) => item.title === 'Private interview'), false);
  assert.ok(state.ownedFindFilters.every((id) => sameId(id, studentId)));
  assert.ok(state.aggregateFilters.every((id) => sameId(id, studentId)));
});

test('profile can be read and permitted fields updated, while protected fields are rejected', async () => {
  const profile = await request('/api/dashboard/profile', authorized());
  assert.equal(profile.status, 200);
  assert.equal(profile.body.data.email, 'student@example.test');
  assert.equal(JSON.stringify(profile.body).includes('must-never-be-returned'), false);

  const updated = await request('/api/dashboard/profile', authorized({
    method: 'PUT',
    body: { name: 'Updated Student', targetRole: 'Platform Engineer' },
  }));
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.name, 'Updated Student');
  assert.equal(updated.body.data.role, 'student');

  const forbidden = await request('/api/dashboard/profile', authorized({ method: 'PUT', body: { role: 'admin' } }));
  assert.equal(forbidden.status, 422);
  assert.equal(user.role, 'student');
});

test('interview history is paginated and only returns records owned by the authenticated student', async () => {
  state.ownedFindFilters.length = 0;
  const result = await request('/api/dashboard/interviews?page=1&limit=1&sortBy=date&sortOrder=desc', authorized());
  assert.equal(result.status, 200);
  assert.equal(result.body.data.items.length, 1);
  assert.equal(result.body.data.pagination.total, 3);
  assert.equal(result.body.data.pagination.pages, 3);
  assert.notEqual(result.body.data.items[0].title, 'Private interview');
  assert.ok(state.ownedFindFilters.every((id) => sameId(id, studentId)));

  const invalidPage = await request('/api/dashboard/interviews?page=0', authorized());
  assert.equal(invalidPage.status, 422);
});

test('resume history omits file URLs and new history records use the authenticated user id', async () => {
  state.ownedFindFilters.length = 0;
  const history = await request('/api/dashboard/resumes', authorized());
  assert.equal(history.status, 200);
  assert.equal(history.body.data.pagination.total, 1);
  assert.equal(history.body.data.items[0].fileName, 'student-cv.pdf');
  assert.equal(JSON.stringify(history.body).includes('private-cv.pdf'), false);
  assert.equal(JSON.stringify(history.body).includes('fileUrl'), false);
  assert.ok(state.ownedFindFilters.every((id) => sameId(id, studentId)));

  const saved = await request('/api/dashboard/resumes', authorized({
    method: 'POST',
    body: { fileName: 'new-resume.pdf', score: 74, userId: otherStudentId },
  }));
  assert.equal(saved.status, 201);
  assert.equal(String(state.createdResumeRecords[0].userId), studentId);
  assert.equal(saved.body.data.scoreSource, 'local_rule_based');

  const invalid = await request('/api/dashboard/resumes', authorized({ method: 'POST', body: { fileName: 'bad.pdf', score: 120 } }));
  assert.equal(invalid.status, 422);
});

function resumeUploadForm({ filename = 'test-resume.pdf', content = Buffer.from('%PDF-1.7\nTEST RESUME'), mime = 'application/pdf', jobDescription = 'SQL and Excel required.' } = {}) {
  const form = new FormData();
  form.append('resume', new Blob([content], { type: mime }), filename);
  if (jobDescription !== null) form.append('jobDescription', jobDescription);
  return form;
}

function endToEndResumeForm() {
  if (!useRealResumeAnalyzer) return resumeUploadForm();
  const fixturePath = require('node:path').resolve(__dirname, '..', '..', 'resume-analyzer', 'tests', 'fixtures', 'resume_test_fixture.docx');
  const fixture = require('node:fs').readFileSync(fixturePath);
  return resumeUploadForm({
    filename: 'synthetic-test-resume.docx',
    content: fixture,
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    jobDescription: 'This test role requires communication, SQL, Excel, and problem solving.',
  });
}

test('resume analysis authenticates, forwards a bounded upload, and stores only owner-scoped analysis output', async () => {
  const beforeRequests = upstreamCapture.requests;
  const result = await request('/api/resume/analyze?userId=' + otherStudentId, authorized({
    method: 'POST',
    body: endToEndResumeForm(),
  }));
  assert.equal(result.status, 201, JSON.stringify(result.body));
  assert.equal(upstreamCapture.requests, beforeRequests + (useRealResumeAnalyzer ? 0 : 1));

  const created = state.createdResumeRecords.at(-1);
  assert.equal(String(created.userId), studentId);
  assert.equal(created.status, 'completed');
  assert.equal(created.score, null);
  assert.equal(created.scoreSource, 'none');
  assert.equal(created.jobSuitabilityScore, created.careerGuidance.jobSuitability.score);
  assert.equal(created.jobSuitabilityStatus, created.careerGuidance.jobSuitability.status);
  assert.equal(created.resumeQualityScore, 75);
  assert.deepEqual(created.resumeQualityChecks, [{ key: 'contact', label: 'Contact information', found: true, weight: 20 }]);
  assert.equal(created.jobMatchScore, 50);
  assert.equal(created.jobMatchMatchedSkillCount, 1);
  assert.equal(created.targetSkillCount, 2);
  assert.equal(created.skillReadinessScore, 0);
  assert.equal(created.practicalEvidenceSkillCount, 0);
  assert.equal(created.atsScoreProxy, 42.5);
  assert.equal(created.semanticSimilarity, 0.65);
  assert.equal(created.resumeCategory, 'Data Science');
  assert.equal(created.resumeText, undefined);
  assert.equal(created.jobDescription, undefined);
  assert.equal(created.filePath, undefined);
  assert.ok(created.matchedSkills.some((skill) => skill.toLowerCase() === (useRealResumeAnalyzer ? 'communication' : 'sql')));
  assert.equal(String(result.body.data.id), String(created._id));
  assert.equal(result.body.data.jobSuitabilityScore, created.jobSuitabilityScore);
  assert.equal(result.body.data.careerGuidance.jobSuitability.score, created.jobSuitabilityScore);
  assert.equal(result.body.data.careerGuidance.jobSuitability.status, created.jobSuitabilityStatus);
  assert.equal(result.body.data.atsScoreProxy, 42.5);
  assert.equal(result.body.data.semanticSimilarity, 0.65);
  assert.equal(result.body.data.resumeQualityScore, 75);
  assert.deepEqual(result.body.data.resumeQualityChecks, [{ key: 'contact', label: 'Contact information', found: true, weight: 20 }]);
  assert.equal(result.body.data.jobMatchScore, 50);
  assert.equal(result.body.data.jobMatchMatchedSkillCount, 1);
  assert.equal(result.body.data.targetSkillCount, 2);
  assert.equal(result.body.data.skillReadinessScore, 0);
  assert.equal(result.body.data.practicalEvidenceSkillCount, 0);
  assert.equal(result.body.data.resumeCategory, 'Data Science');
  assert.equal(result.body.data.modelAvailability.atsScoreProxy, true);
  assert.equal(result.body.data.modelAvailability.semanticSimilarity, true);
  assert.equal(result.body.data.modelAvailability.resumeCategory, true);
  assert.equal(JSON.stringify(result.body).includes('TEST RESUME'), false);

  if (!useRealResumeAnalyzer) {
    assert.equal(upstreamCapture.authorization, process.env.RESUME_ANALYZER_SERVICE_TOKEN);
    assert.equal(upstreamCapture.body.includes(Buffer.from('job_description')), true);
    assert.equal(upstreamCapture.body.includes(Buffer.from('SQL and Excel required.')), true);
    assert.equal(upstreamCapture.body.includes(Buffer.from('test-resume.pdf')), true);
  }

  state.ownedFindFilters.length = 0;
  const history = await request('/api/resume/history?page=1&limit=10', authorized());
  assert.equal(history.status, 200);
  assert.equal(history.body.data.items.some((item) => item.id === String(created._id)), true);
  assert.equal(history.body.data.items.some((item) => item.fileName === 'private-cv.pdf'), false);
  assert.ok(state.ownedFindFilters.every((id) => sameId(id, studentId)));

  const detail = await request('/api/resume/' + String(created._id), authorized());
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.jobSuitabilityScore, created.jobSuitabilityScore);
  assert.equal(detail.body.data.careerGuidance.jobSuitability.status, created.jobSuitabilityStatus);
  assert.equal(detail.body.data.atsScoreProxy, 42.5);
  assert.equal(detail.body.data.resumeQualityScore, 75);
  assert.equal(detail.body.data.jobMatchScore, 50);
  assert.equal(detail.body.data.skillReadinessScore, 0);
  assert.equal(JSON.stringify(detail.body).includes('TEST RESUME'), false);

  const reportRequestsBefore = upstreamCapture.reportRequests;
  const reportResponse = await fetch(`${baseUrl}/api/resume/${String(created._id)}/report`, {
    headers: { Authorization: 'Bearer ' + authToken },
  });
  const reportPdf = Buffer.from(await reportResponse.arrayBuffer());
  assert.equal(reportResponse.status, 200);
  assert.equal(reportResponse.headers.get('content-type'), 'application/pdf');
  const expectedReportFile = useRealResumeAnalyzer ? 'synthetic-test-resume-analysis.pdf' : 'test-resume-analysis.pdf';
  assert.equal(reportResponse.headers.get('content-disposition'), `attachment; filename="${expectedReportFile}"`);
  assert.equal(reportPdf.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.equal(upstreamCapture.reportRequests, reportRequestsBefore + (useRealResumeAnalyzer ? 0 : 1));
  if (!useRealResumeAnalyzer) {
    assert.equal(upstreamCapture.authorization, process.env.RESUME_ANALYZER_SERVICE_TOKEN);
    assert.equal(upstreamCapture.reportBody?.careerGuidance?.jobSuitability?.score, created.jobSuitabilityScore);
    assert.equal(upstreamCapture.reportBody?.scores?.resumeQualityScore, 75);
    assert.equal(upstreamCapture.reportBody?.scores?.jobMatchScore, 50);
    assert.equal(upstreamCapture.reportBody?.scores?.skillReadinessScore, 0);
    assert.equal(upstreamCapture.reportBody?.scores?.atsScoreProxy, 42.5);
  }

  const privateId = new mongoose.Types.ObjectId();
  const privateRecord = { _id: privateId, userId: otherStudentId, fileName: 'private-analysis.docx', status: 'completed', createdAt: now };
  state.resumes.push(privateRecord);
  const privateDetail = await request('/api/resume/' + String(privateId), authorized());
  const privateDelete = await request('/api/resume/' + String(privateId), authorized({ method: 'DELETE' }));
  const privateReport = await fetch(`${baseUrl}/api/resume/${String(privateId)}/report`, { headers: { Authorization: 'Bearer ' + authToken } });
  assert.equal(privateDetail.status, 404);
  assert.equal(privateDelete.status, 404);
  assert.equal(privateReport.status, 404);
  assert.equal(state.resumes.some((item) => sameId(item._id, privateId)), true);

  const deleted = await request('/api/resume/' + String(created._id), authorized({ method: 'DELETE' }));
  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.data.deleted, true);
  assert.equal(state.resumes.some((item) => sameId(item._id, created._id)), false);
});

test('resume analysis rejects unauthenticated, invalid, missing, and oversized uploads before forwarding', async () => {
  const beforeRequests = upstreamCapture.requests;
  const unauthenticated = await request('/api/resume/analyze', { method: 'POST', body: resumeUploadForm() });
  const unsupported = await request('/api/resume/analyze', authorized({
    method: 'POST',
    body: resumeUploadForm({ filename: 'resume.txt', content: Buffer.from('plain text'), mime: 'text/plain' }),
  }));
  const signatureMismatch = await request('/api/resume/analyze', authorized({
    method: 'POST',
    body: resumeUploadForm({ content: Buffer.from('not a PDF') }),
  }));
  const missingJob = await request('/api/resume/analyze', authorized({
    method: 'POST',
    body: resumeUploadForm({ jobDescription: null }),
  }));
  const tooLarge = await request('/api/resume/analyze', authorized({
    method: 'POST',
    body: resumeUploadForm({ content: Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(Number(process.env.RESUME_MAX_UPLOAD_BYTES) + 1)]) }),
  }));

  assert.equal(unauthenticated.status, 401);
  assert.equal(unsupported.status, 415);
  assert.equal(signatureMismatch.status, 415);
  assert.equal(missingJob.status, 422);
  assert.equal(tooLarge.status, 413);
  assert.equal(upstreamCapture.requests, beforeRequests);
});

test('analytics returns score trends and skill progress from stored evaluations', async () => {
  const result = await request('/api/dashboard/analytics', authorized());
  assert.equal(result.status, 200);
  assert.equal(result.body.data.interviewTrends[0].averageScore, 88);
  assert.deepEqual(result.body.data.skillProgress, [{ skill: 'Communication', averageScore: 86, evaluations: 2 }]);
  assert.equal(result.body.data.scoreHistory.length, 2);
  assert.equal(result.body.data.activitySummary.completedResumeAnalyses, 2);
});

test('activity contains only stored records belonging to the authenticated student', async () => {
  state.ownedFindFilters.length = 0;
  const result = await request('/api/dashboard/activity?limit=20', authorized());
  assert.equal(result.status, 200);
  assert.ok(result.body.data.items.some((item) => item.type === 'interview'));
  assert.ok(result.body.data.items.some((item) => item.type === 'resume'));
  assert.ok(result.body.data.items.some((item) => item.type === 'coding'));
  assert.equal(result.body.data.items.some((item) => item.title.includes('Private')), false);
  assert.ok(state.ownedFindFilters.every((id) => sameId(id, studentId)));
  const invalidLimit = await request('/api/dashboard/activity?limit=101', authorized());
  assert.equal(invalidLimit.status, 422);
});

test('empty database responses use zero, null, and empty collections without fabricated values', async () => {
  state.interviews.length = 0;
  state.resumes.length = 0;
  state.submissions.length = 0;
  const overview = await request('/api/dashboard/overview', authorized());
  const interviews = await request('/api/dashboard/interviews', authorized());
  const resumes = await request('/api/dashboard/resumes', authorized());
  const analytics = await request('/api/dashboard/analytics', authorized());

  assert.equal(overview.body.data.stats.completedInterviews, 0);
  assert.equal(overview.body.data.stats.averageInterviewScore, null);
  assert.equal(overview.body.data.stats.codingProblemsSolved, 0);
  assert.deepEqual(overview.body.data.recentActivity, []);
  assert.equal(interviews.body.data.pagination.total, 0);
  assert.equal(resumes.body.data.pagination.total, 0);
  assert.deepEqual(analytics.body.data.interviewTrends, []);
  assert.deepEqual(analytics.body.data.skillProgress, []);
  const publicStats = await request('/api/public/stats');
  assert.equal(publicStats.body.data.completedMockInterviews, 0);
});

test('public submission routes apply the configured request limit', async () => {
  let lastResult;
  for (let count = 0; count < 6; count += 1) {
    lastResult = await request('/api/contact', { method: 'POST', body: {} });
  }
  assert.equal(lastResult.status, 429);
  assert.equal(lastResult.body.error.code, 'RATE_LIMITED');
});
