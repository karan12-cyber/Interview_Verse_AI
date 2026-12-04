const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');

process.env.JWT_SECRET ||= 'resume-analyzer-mongodb-e2e-secret';
process.env.RESUME_MAX_UPLOAD_BYTES ||= String(1024 * 1024);

const app = require('../src/app');
const User = require('../src/models/User');
const ResumeAnalysis = require('../src/models/ResumeAnalysis');
const fixturePath = path.resolve(__dirname, '..', '..', 'resume-analyzer', 'tests', 'fixtures', 'resume_test_fixture.docx');

async function main() {
  const databaseName = `interviewverse_resume_e2e_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;
  let server;
  let connected = false;

  try {
    if (!process.env.RESUME_ANALYZER_URL || !process.env.RESUME_ANALYZER_SERVICE_TOKEN) {
      throw new Error('The real MongoDB workflow requires the local FastAPI service started by resume-e2e.js.');
    }
    if (!fs.existsSync(fixturePath)) throw new Error(`Synthetic DOCX fixture not found at ${fixturePath}.`);

    await mongoose.connect(`mongodb://127.0.0.1:27017/${databaseName}`, { serverSelectionTimeoutMS: 5000 });
    connected = true;
    const suffix = `${process.pid}-${crypto.randomBytes(5).toString('hex')}`;
    const [student, otherStudent] = await Promise.all([
      User.create({ name: 'Resume E2E Student', email: `resume-e2e-${suffix}@example.test`, role: 'student', isActive: true }),
      User.create({ name: 'Other E2E Student', email: `resume-e2e-other-${suffix}@example.test`, role: 'student', isActive: true }),
    ]);
    const studentToken = jwt.sign({ sub: String(student._id) }, process.env.JWT_SECRET, { expiresIn: '5m' });
    const otherStudentToken = jwt.sign({ sub: String(otherStudent._id) }, process.env.JWT_SECRET, { expiresIn: '5m' });

    server = await new Promise((resolve, reject) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
      instance.once('error', reject);
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    const fixture = fs.readFileSync(fixturePath);
    const form = new FormData();
    form.append('resume', new Blob([fixture], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    }), 'synthetic-test-resume.docx');
    form.append('jobDescription', 'This test role requires communication, SQL, Excel, and problem solving.');

    const analyzedResponse = await fetch(`${baseUrl}/api/resume/analyze?userId=${otherStudent._id}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${studentToken}` },
      body: form,
    });
    const analyzed = await analyzedResponse.json();
    assert.equal(analyzedResponse.status, 201, JSON.stringify(analyzed));
    const analysisId = analyzed.data.id;

    const stored = await ResumeAnalysis.findById(analysisId).lean();
    assert.ok(stored, 'Analysis must be persisted in MongoDB.');
    assert.equal(String(stored.userId), String(student._id), 'Owner must come from authenticated JWT, ignoring client userId.');
    assert.equal(stored.status, 'completed');
    assert.equal(stored.score, null, 'ATS proxy must not become the generic score.');
    assert.equal(stored.jobSuitabilityScore, stored.careerGuidance.jobSuitability.score);
    assert.equal(stored.jobSuitabilityStatus, stored.careerGuidance.jobSuitability.status);
    assert.ok(stored.jobSuitabilityScore === null || (stored.jobSuitabilityScore >= 0 && stored.jobSuitabilityScore <= 100));
    assert.ok(stored.resumeQualityScore >= 0 && stored.resumeQualityScore <= 100);
    assert.equal(stored.resumeQualityChecks.length, 8);
    assert.ok(stored.targetSkillCount >= 0);
    assert.ok(stored.practicalEvidenceSkillCount <= stored.targetSkillCount);
    assert.equal(
      stored.jobMatchScore === null,
      stored.targetSkillCount === 0,
      'Job Match is present only when the JD contains detectable skills.',
    );
    assert.equal(
      stored.skillReadinessScore === null,
      stored.targetSkillCount === 0,
      'Skill Readiness is present only when the JD contains detectable skills.',
    );
    assert.equal(stored.atsScoreProxy === null, !stored.modelAvailability.atsScoreProxy);
    assert.equal(stored.semanticSimilarity === null, !stored.modelAvailability.semanticSimilarity);
    assert.equal(stored.resumeCategory === null, !stored.modelAvailability.resumeCategory);
    assert.equal(stored.resumeText, undefined);
    assert.equal(stored.jobDescription, undefined);
    assert.equal(stored.filePath, undefined);

    const ownHistoryResponse = await fetch(`${baseUrl}/api/resume/history`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const ownHistory = await ownHistoryResponse.json();
    assert.equal(ownHistoryResponse.status, 200);
    assert.ok(ownHistory.data.items.some((item) => item.id === analysisId));

    const otherHistoryResponse = await fetch(`${baseUrl}/api/resume/history`, {
      headers: { Authorization: `Bearer ${otherStudentToken}` },
    });
    const otherHistory = await otherHistoryResponse.json();
    assert.equal(otherHistoryResponse.status, 200);
    assert.equal(otherHistory.data.items.length, 0, 'A second user must not see this analysis.');

    const hiddenDetail = await fetch(`${baseUrl}/api/resume/${analysisId}`, {
      headers: { Authorization: `Bearer ${otherStudentToken}` },
    });
    assert.equal(hiddenDetail.status, 404, 'Other users must not retrieve the analysis.');
    const hiddenDelete = await fetch(`${baseUrl}/api/resume/${analysisId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${otherStudentToken}` },
    });
    assert.equal(hiddenDelete.status, 404, 'Other users must not delete the analysis.');
    assert.ok(await ResumeAnalysis.exists({ _id: analysisId, userId: student._id }), 'Rejected cross-user deletion must retain the record.');

    const ownDetail = await fetch(`${baseUrl}/api/resume/${analysisId}`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const ownDetailPayload = await ownDetail.json();
    assert.equal(ownDetail.status, 200);
    assert.equal(ownDetail.headers.get('content-type'), 'application/json; charset=utf-8');
    assert.equal(ownDetailPayload.data.jobSuitabilityScore, stored.jobSuitabilityScore);
    assert.equal(ownDetailPayload.data.atsScoreProxy, undefined);
    const ownReport = await fetch(`${baseUrl}/api/resume/${analysisId}/report`, {
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    const reportBytes = Buffer.from(await ownReport.arrayBuffer());
    assert.equal(ownReport.status, 200);
    assert.equal(ownReport.headers.get('content-type'), 'application/pdf');
    assert.match(ownReport.headers.get('content-disposition'), /attachment; filename="synthetic-test-resume-analysis\.pdf"/);
    assert.ok(reportBytes.subarray(0, 5).equals(Buffer.from('%PDF-')));

    const hiddenReport = await fetch(`${baseUrl}/api/resume/${analysisId}/report`, {
      headers: { Authorization: `Bearer ${otherStudentToken}` },
    });
    assert.equal(hiddenReport.status, 404, 'Other users must not download the analysis report.');
    const ownDelete = await fetch(`${baseUrl}/api/resume/${analysisId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${studentToken}` },
    });
    assert.equal(ownDelete.status, 200);
    assert.equal((await ResumeAnalysis.findById(analysisId).lean()), null, 'Owner deletion must remove the history record.');

    console.log('MongoDB verified: authenticated owner persistence, history/report isolation, PDF delivery, cross-user 404s, owner detail/delete, and no full resume/JD persistence.');
  } finally {
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    if (connected) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
