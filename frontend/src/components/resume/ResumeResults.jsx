import {
  ArrowRight,
  Award,
  Check,
  CircleAlert,
  Clipboard,
  Download,
  FileCheck2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';

function SkillBadges({ skills, tone, emptyText }) {
  if (!skills.length) return <p className="resume-empty-inline">{emptyText}</p>;
  return (
    <div className="resume-skill-badges">
      {skills.map((skill) => <span className={'resume-skill-badge resume-skill-badge--' + tone} key={skill}>{skill}</span>)}
    </div>
  );
}

function formatScore(value, digits = 2) {
  return typeof value === 'number' ? Number(value.toFixed(digits)).toString() : 'Not available';
}

function ResumeResults({
  analysis,
  isStale,
  actionMessage,
  onReanalyze,
  canReanalyze,
  onDownload,
  onClear,
  onCopy,
  onAnotherRole,
}) {
  const semanticPosition = typeof analysis.semanticSimilarity === 'number'
    ? ((analysis.semanticSimilarity + 1) / 2) * 100
    : null;
  const statusLabel = analysis.status === 'partial' ? 'Partial model results' : 'Model analysis complete';
  const qualityChecksFound = analysis.resumeQualityChecks.filter((item) => item.found).length;
  const scoreCards = [
    {
      key: 'quality',
      title: 'Resume Quality',
      score: analysis.resumeQualityScore,
      description: 'Resume completeness across common sections, based on extracted text.',
      detail: analysis.resumeQualityChecks.length
        ? `${qualityChecksFound} of ${analysis.resumeQualityChecks.length} section checks found.`
        : 'Section checklist is unavailable for this analysis.',
      checks: analysis.resumeQualityChecks,
    },
    {
      key: 'match',
      title: 'Job Match',
      score: analysis.jobMatchScore,
      description: 'Share of detected job skill phrases that also appear in the resume.',
      detail: analysis.targetSkillCount
        ? `${analysis.matchedTargetSkillCount} of ${analysis.targetSkillCount} detected job skill phrases matched.`
        : 'No supported skill phrases were detected in the job description; score unavailable.',
    },
    {
      key: 'readiness',
      title: 'Skill Readiness',
      score: analysis.skillReadinessScore,
      description: 'Target job skill phrases also found under Projects or Experience.',
      detail: analysis.targetSkillCount
        ? `${analysis.practicalEvidenceSkillCount} of ${analysis.targetSkillCount} detected job skill phrases have practical-section evidence.`
        : 'No supported skill phrases were detected in the job description; score unavailable.',
    },
  ];

  return (
    <section className="resume-results" aria-labelledby="resume-results-title" aria-live="polite">
      <div className="resume-results__heading">
        <div>
          <p className="resume-eyebrow">Your report</p>
          <h2 id="resume-results-title">Resume analysis</h2>
          <p>Three separate scores show resume quality, job requirements match, and practical skill evidence.</p>
        </div>
        <div className="resume-results__actions">
          {canReanalyze && (
            <button type="button" className="resume-button resume-button--secondary" onClick={onReanalyze}>
              <RotateCcw size={16} /> Re-analyze
            </button>
          )}
          <button type="button" className="resume-button resume-button--secondary" onClick={onDownload}>
            <Download size={16} /> Download report
          </button>
          <button type="button" className="resume-button resume-button--secondary" onClick={onClear}>
            <X size={16} /> Clear
          </button>
        </div>
      </div>

      {isStale && (
        <div className="resume-stale-banner" role="status">
          <CircleAlert size={17} />
          <span>The selected resume or job description changed. This report shows the inputs used for the last analysis.</span>
          {canReanalyze && <button type="button" onClick={onReanalyze}>Update report</button>}
        </div>
      )}
      {actionMessage && <p className="resume-action-message" role="status">{actionMessage}</p>}

      <div className="resume-results__top-grid">
        <article className="resume-card resume-overview-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Resume overview</p><h3>What was reviewed</h3></div>
            <span className="resume-step-icon" aria-hidden="true"><FileCheck2 size={19} /></span>
          </div>
          <dl className="resume-overview-list">
            <div><dt>File</dt><dd title={analysis.fileName}>{analysis.fileName}</dd></div>
            <div><dt>Analysis</dt><dd><span className="resume-demo-label"><span />{statusLabel}</span></dd></div>
            <div><dt>Resume category</dt><dd>{analysis.resumeCategory || 'Not available'}</dd></div>
            <div><dt>Matched skills</dt><dd>{analysis.matchedSkills.length}</dd></div>
            <div><dt>Not detected</dt><dd>{analysis.missingSkills.length}</dd></div>
            {analysis.resumeCharacters !== null && (
              <div><dt>Resume text</dt><dd>{analysis.resumeCharacters.toLocaleString()} characters processed</dd></div>
            )}
          </dl>
          <p className="resume-summary-missing">
            A predicted category reflects the training dataset labels; it is not a qualification or job-fit judgment.
          </p>
        </article>

      </div>

      <section className="resume-score-summary" aria-labelledby="resume-score-summary-title">
        <div className="resume-score-summary__heading">
          <div><p className="resume-eyebrow">Three independent indicators</p><h3 id="resume-score-summary-title">Your scores</h3></div>
          <p>Each score answers a different question. They are not combined into one ATS score.</p>
        </div>
        <div className="resume-score-summary__grid">
          {scoreCards.map((item) => {
            const hasScore = typeof item.score === 'number';
            return (
              <article className="resume-card resume-score-summary__card" key={item.key}>
                <div className="resume-score-summary__card-heading">
                  <h4>{item.title}</h4>
                  <strong>{hasScore ? formatScore(item.score, 0) : 'N/A'}<small>{hasScore ? ' / 100' : ' unavailable'}</small></strong>
                </div>
                <div
                  className="resume-score-summary__track"
                  role={hasScore ? 'meter' : undefined}
                  aria-label={hasScore ? `${item.title} score` : undefined}
                  aria-valuemin={hasScore ? 0 : undefined}
                  aria-valuemax={hasScore ? 100 : undefined}
                  aria-valuenow={hasScore ? item.score : undefined}
                >
                  {hasScore && <span style={{ width: `${item.score}%` }} />}
                </div>
                <p>{item.description}</p>
                <small className="resume-score-summary__detail">{item.detail}</small>
                {item.checks?.length > 0 && (
                  <ul className="resume-quality-checks" aria-label="Resume section checks">
                    {item.checks.map((check) => (
                      <li className={check.found ? 'is-found' : 'is-missing'} key={check.key}>
                        <span aria-hidden="true">{check.found ? '+' : '-'}</span>
                        <span>{check.label}<small>{check.weight} pts</small></span>
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            );
          })}
        </div>
        <p className="resume-evidence-note">These are transparent text checks. They do not measure skill proficiency, guarantee job eligibility, or estimate hiring outcomes.</p>
      </section>

      <article className="resume-card resume-model-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Additional model signals</p><h3>Not included in the three scores</h3></div>
            <span className="resume-step-icon resume-step-icon--green" aria-hidden="true"><ShieldCheck size={19} /></span>
          </div>
          <div className="resume-ml-signals">
            <div className="resume-ml-signal">
              <span>ATS score proxy</span>
              <strong>{formatScore(analysis.atsScoreProxy)}</strong>
              <small>Resume text only. {analysis.atsScoreScale}</small>
            </div>
            <div className="resume-ml-signal">
              <span>Semantic similarity</span>
              <strong>{formatScore(analysis.semanticSimilarity, 3)}</strong>
              <small>{analysis.semanticMeasure}</small>
              {semanticPosition !== null && (
                <div className="resume-cosine-visual" role="img" aria-label={`Cosine similarity ${formatScore(analysis.semanticSimilarity, 3)} on a scale from minus one to one`}>
                  <div className="resume-cosine-visual__track">
                    <span className="resume-cosine-visual__zero" />
                    <span className="resume-cosine-visual__marker" style={{ left: semanticPosition + '%' }} />
                  </div>
                  <div><span>-1</span><span>0</span><span>1</span></div>
                </div>
              )}
            </div>
          </div>
          <p className="resume-evidence-note">ATS is a resume-text proxy. Semantic similarity is an uncalibrated text similarity measure. Neither is a hiring probability.</p>
        </article>

      <article className="resume-card resume-skills-card">
        <div className="resume-card__heading">
          <div><p className="resume-eyebrow">Evidence from supplied text</p><h3>Skills analysis</h3></div>
          <span className="resume-step-icon resume-step-icon--violet" aria-hidden="true"><Sparkles size={19} /></span>
        </div>
        <div className="resume-skills-grid resume-skills-grid--two">
          <div className="resume-skills-group">
            <h4><Check size={15} /> Matched skills</h4>
            <SkillBadges skills={analysis.matchedSkills} tone="match" emptyText="No shared skill phrases were detected." />
          </div>
          <div className="resume-skills-group">
            <h4><CircleAlert size={15} /> Job skills not detected in resume</h4>
            <SkillBadges skills={analysis.missingSkills} tone="missing" emptyText="No missing skill phrases were returned." />
          </div>
        </div>
        <p className="resume-evidence-note">The service uses a documented literal skill dictionary. A missing label means that phrase was not detected; it does not mean you lack that skill.</p>
      </article>

      <div className="resume-results__middle-grid">
        <article className="resume-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Evidence returned by the analyzer</p><h3>Resume strengths</h3></div>
            <span className="resume-step-icon resume-step-icon--green" aria-hidden="true"><Award size={19} /></span>
          </div>
          {analysis.strengths.length ? (
            <ul className="resume-insight-list resume-insight-list--positive">
              {analysis.strengths.map((item, index) => (
                <li key={`${item.skill}-${index}`}>
                  <Check size={16} />
                  <span>
                    {item.statement || item.skill}
                    {item.resumeEvidence && <small className="resume-evidence-detail">Resume evidence: {item.resumeEvidence}</small>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="resume-empty-inline">No evidence-based strengths were returned for this analysis.</p>}
        </article>
        <article className="resume-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Evidence-based next steps</p><h3>Improvement suggestions</h3></div>
            <span className="resume-step-icon resume-step-icon--amber" aria-hidden="true"><CircleAlert size={19} /></span>
          </div>
          {analysis.improvementSuggestions.length ? (
            <ul className="resume-insight-list resume-insight-list--improve">
              {analysis.improvementSuggestions.map((item, index) => (
                <li key={`${item.skill}-${index}`}>
                  <ArrowRight size={16} />
                  <span>
                    {item.suggestion || item.skill}
                    {item.jobDescriptionEvidence && <small className="resume-evidence-detail">Job description evidence: {item.jobDescriptionEvidence}</small>}
                  </span>
                </li>
              ))}
            </ul>
          ) : <p className="resume-empty-inline">No improvement suggestions were returned for this analysis.</p>}
          <div className="resume-recommendations-card__footer">
            <p>Only use suggestions that accurately reflect your experience.</p>
            <div>
              {analysis.improvementSuggestions.length > 0 && (
                <button type="button" className="resume-button resume-button--secondary" onClick={onCopy}>
                  <Clipboard size={16} /> Copy suggestions
                </button>
              )}
              <button type="button" className="resume-button resume-button--primary" onClick={onAnotherRole}>
                <Sparkles size={16} /> Update job description
              </button>
            </div>
          </div>
        </article>
      </div>

      {analysis.warnings.length > 0 && (
        <article className="resume-card resume-warnings-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Model notes</p><h3>Analysis limitations</h3></div>
            <span className="resume-step-icon resume-step-icon--amber" aria-hidden="true"><CircleAlert size={19} /></span>
          </div>
          <ul className="resume-warning-list">
            {analysis.warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}
          </ul>
        </article>
      )}
      <p className="resume-evidence-note resume-report-footnote">This report contains model and text-matching signals. It does not estimate hiring probability or replace a human review.</p>
    </section>
  );
}

export default ResumeResults;
