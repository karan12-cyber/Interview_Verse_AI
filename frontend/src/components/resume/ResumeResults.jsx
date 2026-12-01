import {
  ArrowRight,
  Award,
  BriefcaseBusiness,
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

function ResumeResults({
  analysis,
  isStale,
  actionMessage,
  onReanalyze,
  onDownload,
  onClear,
  onCopy,
  onAnotherRole,
}) {
  const circumference = 2 * Math.PI * 43;
  const scoreOffset = circumference * (1 - analysis.score / 100);

  return (
    <section className="resume-results" aria-labelledby="resume-results-title" aria-live="polite">
      <div className="resume-results__heading">
        <div>
          <p className="resume-eyebrow">Your report</p>
          <h2 id="resume-results-title">Resume analysis</h2>
          <p>Review the text signals found in your file and decide which suggestions fit your experience.</p>
        </div>
        <div className="resume-results__actions">
          <button type="button" className="resume-button resume-button--secondary" onClick={onReanalyze}>
            <RotateCcw size={16} /> Re-analyze
          </button>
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
          <span>The selected file or job details changed. This report still reflects the inputs shown below it.</span>
          <button type="button" onClick={onReanalyze}>Update report</button>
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
            <div><dt>Job title</dt><dd>{analysis.jobTitle || 'General review'}</dd></div>
            <div><dt>Company</dt><dd>{analysis.companyName || 'Not specified'}</dd></div>
            <div><dt>Analysis</dt><dd><span className="resume-demo-label"><span />{analysis.analysisMode}</span></dd></div>
            <div><dt>Skills detected</dt><dd>{analysis.resumeSkills.length}</dd></div>
          </dl>
          {analysis.summary ? (
            <div className="resume-summary-excerpt">
              <strong>Summary excerpt found in resume</strong>
              <p>{analysis.summary}</p>
            </div>
          ) : (
            <p className="resume-summary-missing">No summary section was detected in the extracted text.</p>
          )}
        </article>

        <article className="resume-card resume-score-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Content checks</p><h3>Estimated ATS compatibility</h3></div>
            <span className="resume-step-icon resume-step-icon--green" aria-hidden="true"><ShieldCheck size={19} /></span>
          </div>
          <div className="resume-score-card__main">
            <div className="resume-score-ring" role="meter" aria-label="Estimated resume quality score" aria-valuemin="0" aria-valuemax="100" aria-valuenow={analysis.score} style={{ '--resume-score': analysis.score + '%' }}>
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <circle className="resume-score-ring__track" cx="50" cy="50" r="43" />
                <circle className="resume-score-ring__value" cx="50" cy="50" r="43" strokeDasharray={circumference} strokeDashoffset={scoreOffset} />
              </svg>
              <span><strong>{analysis.score}</strong><small>out of 100</small></span>
            </div>
            <div>
              <span className="resume-score-card__label">{analysis.scoreLabel}</span>
              <p>{analysis.score}/100 estimated resume quality score</p>
              <small>Based on visible content checks, not a real ATS acceptance probability.</small>
            </div>
          </div>
          <div className="resume-score-breakdown">
            {analysis.scoreBreakdown.map((part) => (
              <div className="resume-score-check" key={part.label}>
                <div>
                  <span>{part.label}</span>
                  <strong>{part.score}/{part.maximum}</strong>
                </div>
                <div className="resume-score-check__track" aria-hidden="true"><span style={{ width: (part.score / part.maximum * 100) + '%' }} /></div>
                <p>{part.reason}</p>
              </div>
            ))}
          </div>
        </article>
      </div>

      <article className="resume-card resume-skills-card">
        <div className="resume-card__heading">
          <div><p className="resume-eyebrow">Evidence from extracted text</p><h3>Skills analysis</h3></div>
          <span className="resume-step-icon resume-step-icon--violet" aria-hidden="true"><Sparkles size={19} /></span>
        </div>
        <div className="resume-skills-grid">
          <div className="resume-skills-group">
            <h4><Check size={15} /> Found in resume</h4>
            <SkillBadges skills={analysis.resumeSkills} tone="found" emptyText="No skills from the built-in list were detected in the resume text." />
          </div>
          <div className="resume-skills-group">
            <h4><Clipboard size={15} /> Mentioned in job description</h4>
            <SkillBadges skills={analysis.jobSkills} tone="job" emptyText="No job-description skills to compare. Add a job description for matching." />
          </div>
          <div className="resume-skills-group">
            <h4><Check size={15} /> Matching skills</h4>
            <SkillBadges skills={analysis.matchingSkills} tone="match" emptyText="No matching skills detected." />
          </div>
          <div className="resume-skills-group">
            <h4><CircleAlert size={15} /> Not detected in resume</h4>
            <SkillBadges skills={analysis.missingSkills} tone="missing" emptyText={analysis.jobSkills.length ? 'All detected job skills also appear in the resume text.' : 'Add a job description to identify skill terms not found in the resume.'} />
          </div>
        </div>
        <p className="resume-evidence-note">Skills are matched from a limited built-in list using exact text patterns. A missing label means the term was not detected, not that you lack the skill.</p>
      </article>

      <div className="resume-results__middle-grid">
        <article className="resume-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Supported by the document</p><h3>Resume strengths</h3></div>
            <span className="resume-step-icon resume-step-icon--green" aria-hidden="true"><Award size={19} /></span>
          </div>
          <ul className="resume-insight-list resume-insight-list--positive">
            {analysis.strengths.map((item) => <li key={item}><Check size={16} /><span>{item}</span></li>)}
          </ul>
        </article>
        <article className="resume-card">
          <div className="resume-card__heading">
            <div><p className="resume-eyebrow">Actionable checks</p><h3>Areas to improve</h3></div>
            <span className="resume-step-icon resume-step-icon--amber" aria-hidden="true"><CircleAlert size={19} /></span>
          </div>
          <ul className="resume-insight-list resume-insight-list--improve">
            {analysis.improvements.map((item) => <li key={item}><ArrowRight size={16} /><span>{item}</span></li>)}
          </ul>
        </article>
      </div>

      <article className="resume-card resume-sections-card">
        <div className="resume-card__heading">
          <div><p className="resume-eyebrow">Text-based detection</p><h3>Section analysis</h3></div>
          <span className="resume-step-icon" aria-hidden="true"><FileCheck2 size={19} /></span>
        </div>
        <div className="resume-section-grid">
          {analysis.sectionAnalysis.map((section) => (
            <div className="resume-section-result" key={section.key}>
              <span className={'resume-section-result__status' + (section.found ? ' is-found' : '')}>
                {section.found ? <Check size={14} /> : <X size={14} />}
              </span>
              <div><strong>{section.label}</strong><small>{section.detail}</small></div>
              <span className={'resume-section-result__tag' + (section.found ? ' is-found' : '')}>{section.found ? 'Detected' : 'Not detected'}</span>
            </div>
          ))}
        </div>
        <p className="resume-evidence-note">“Not detected” means no matching heading or text pattern was found. This analyzer cannot assess document layout, columns, visual hierarchy, or spelling.</p>
      </article>

      <article className="resume-card resume-recommendations-card">
        <div className="resume-card__heading">
          <div><p className="resume-eyebrow">Suggested next steps</p><h3>Recommendations</h3></div>
          <span className="resume-step-icon resume-step-icon--violet" aria-hidden="true"><Sparkles size={19} /></span>
        </div>
        <ul className="resume-recommendation-list">
          {analysis.recommendations.map((item) => <li key={item}><ArrowRight size={16} /><span>{item}</span></li>)}
        </ul>
        <div className="resume-recommendations-card__footer">
          <p>Use only suggestions that are accurate for your experience.</p>
          <div>
            <button type="button" className="resume-button resume-button--secondary" onClick={onCopy}><Clipboard size={16} /> Copy suggestions</button>
            <button type="button" className="resume-button resume-button--primary" onClick={onAnotherRole}><BriefcaseBusiness size={16} /> Analyze for another role</button>
          </div>
        </div>
      </article>
    </section>
  );
}

export default ResumeResults;
