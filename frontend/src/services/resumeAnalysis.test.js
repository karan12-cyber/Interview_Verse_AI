import assert from 'node:assert/strict';
import test from 'node:test';
import {
  analyzeResumeText,
  buildAnalysisReport,
  MAX_RESUME_SIZE,
  validateResumeFile,
} from './resumeAnalysis.js';

function makeFile(name, size = 1024, type = '') {
  return { name, size, type };
}

test('accepts PDF and DOCX resumes up to the configured size', () => {
  assert.deepEqual(validateResumeFile(makeFile('resume.pdf', 2048, 'application/pdf')), {
    valid: true,
    format: 'PDF',
  });
  assert.deepEqual(validateResumeFile(makeFile(
    'resume.docx',
    MAX_RESUME_SIZE,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  )), {
    valid: true,
    format: 'DOCX',
  });
});

test('rejects missing, empty, oversized, and unsupported files', () => {
  assert.equal(validateResumeFile(null).valid, false);
  assert.match(validateResumeFile(makeFile('empty.pdf', 0)).error, /empty/i);
  assert.match(validateResumeFile(makeFile('large.docx', MAX_RESUME_SIZE + 1)).error, /10 MB/i);
  assert.match(validateResumeFile(makeFile('resume.doc', 1024)).error, /PDF or DOCX/i);
});

test('rejects a file whose declared MIME type conflicts with its extension', () => {
  const result = validateResumeFile(makeFile('resume.pdf', 1024, 'image/png'));
  assert.equal(result.valid, false);
  assert.match(result.error, /does not match/i);
});

test('requires extractable text before creating an analysis', () => {
  assert.throws(() => analyzeResumeText('   '), /No selectable text/i);
});

test('produces a general review without claiming job-specific matches', () => {
  const analysis = analyzeResumeText(
    [
      'Jordan Lee',
      'jordan@example.com',
      'Professional Summary',
      'Frontend developer focused on accessible web applications.',
      'Education',
      'BSc Computer Science',
      'Technical Skills',
      'JavaScript, React, TypeScript',
      'Projects',
      'Built a React dashboard used by 120 students.',
    ].join('\n'),
    { fileName: 'jordan-resume.pdf', format: 'PDF' },
  );

  assert.equal(analysis.analysisMode, 'General rule-based demo');
  assert.equal(analysis.jobSkills.length, 0);
  assert.deepEqual(analysis.resumeSkills, ['JavaScript', 'TypeScript', 'React']);
  assert.equal(analysis.sectionAnalysis.find((section) => section.key === 'summary').found, true);
  assert.equal(analysis.score >= 0 && analysis.score <= 100, true);
  assert.match(analysis.summary, /Frontend developer/);
  assert.ok(analysis.recommendations.some((item) => /general content checks/i.test(item)));
});

test('matches job-description skills and reports unmatched terms from the supported list', () => {
  const analysis = analyzeResumeText(
    'Experience\nBuilt a React application with JavaScript and SQL.',
    {
      jobTitle: 'Frontend Developer',
      companyName: 'Example Co.',
      jobDescription: 'We need React, JavaScript, TypeScript, and Kubernetes experience.',
    },
  );

  assert.equal(analysis.analysisMode, 'Job-specific rule-based demo');
  assert.deepEqual(analysis.matchingSkills, ['JavaScript', 'React']);
  assert.deepEqual(analysis.missingSkills, ['TypeScript', 'Kubernetes']);
  assert.ok(analysis.improvements.some((item) => /TypeScript, Kubernetes/.test(item)));
  assert.equal(analysis.jobTitle, 'Frontend Developer');
  assert.equal(analysis.companyName, 'Example Co.');
});

test('builds a downloadable report from displayed analysis data and includes limitations', () => {
  const analysis = analyzeResumeText('Technical Skills\nPython, SQL', {
    fileName: 'candidate.docx',
    format: 'DOCX',
  });
  const report = buildAnalysisReport(analysis);

  assert.match(report, /candidate\.docx/);
  assert.match(report, /Estimated resume quality score:/);
  assert.match(report, /Python, SQL/);
  assert.match(report, /not an ATS acceptance probability/i);
  assert.match(report, /No AI service or backend was used/i);
});
