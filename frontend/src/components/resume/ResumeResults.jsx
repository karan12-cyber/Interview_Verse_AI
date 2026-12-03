import {
  AlertCircle,
  ArrowRight,
  BookOpenCheck,
  CalendarDays,
  CheckCircle2,
  Code2,
  Download,
  FileText,
  MessageCircleQuestion,
  RotateCcw,
} from 'lucide-react';

function EvidenceList({ items, emptyText, evidenceKey = 'jobDescriptionEvidence' }) {
  if (!items.length) return <p className="resume-guidance-empty">{emptyText}</p>;
  return (
    <ul className="resume-guidance-list">
      {items.slice(0, 8).map((item, index) => {
        const label = item.skill || item.text;
        const evidence = item[evidenceKey];
        return (
          <li key={`${label}-${index}`}>
            <span className="resume-guidance-list__title">{label}</span>
            {item.category && <span className="resume-guidance-list__category">{item.category}</span>}
            {item.priority && item.priority !== 'unknown' && <span className="resume-guidance-list__priority">{item.priority}</span>}
            {evidence && <small>{evidenceKey === 'resumeEvidence' ? 'Resume evidence' : 'JD evidence'}: {evidence}</small>}
          </li>
        );
      })}
      {items.length > 8 && <li className="resume-guidance-list__more">{items.length - 8} more items are included in the PDF report.</li>}
    </ul>
  );
}

function ResumeResults({
  analysis,
  isStale,
  actionMessage,
  onReanalyze,
  canReanalyze,
  onDownload,
  isDownloading,
}) {
  const guidance = analysis.careerGuidance;
  const suitability = guidance?.jobSuitability;
  const score = suitability?.score;
  const hasGuidance = Boolean(guidance);
  const statusClass = suitability?.status === 'Good Match'
    ? 'good'
    : suitability?.status === 'Partial Match'
      ? 'partial'
      : 'needs-work';

  return (
    <section className="resume-results" aria-labelledby="resume-results-title" aria-live="polite">
      <div className="resume-results__heading">
        <div>
          <p className="resume-eyebrow">Your report</p>
          <h2 id="resume-results-title">Job suitability result</h2>
          <p>{guidance?.jobTitle ? `Resume evidence compared with ${guidance.jobTitle}.` : 'Resume evidence compared with the supplied job description.'}</p>
        </div>
        {canReanalyze && (
          <button type="button" className="resume-button resume-button--secondary" onClick={onReanalyze}>
            <RotateCcw size={16} /> Re-analyze
          </button>
        )}
      </div>

      {isStale && (
        <div className="resume-stale-banner" role="status">
          <AlertCircle size={17} />
          <span>The selected resume or job description changed. This report reflects the inputs used for the last analysis.</span>
          {canReanalyze && <button type="button" onClick={onReanalyze}>Update report</button>}
        </div>
      )}
      {actionMessage && <p className="resume-action-message" role="status">{actionMessage}</p>}

      {!hasGuidance ? (
        <article className="resume-guidance-legacy" role="status">
          <FileText size={20} />
          <div>
            <h3>Older saved analysis</h3>
            <p>This report predates job-specific guidance. Upload the resume and job description again to create a detailed report.</p>
          </div>
        </article>
      ) : (
        <div className="resume-guidance-layout">
          <section className="resume-guidance-section resume-guidance-suitability" aria-labelledby="resume-suitability-heading">
            <div className="resume-guidance-section__heading">
              <span className="resume-guidance-icon"><CheckCircle2 size={18} /></span>
              <div><p className="resume-eyebrow">1</p><h3 id="resume-suitability-heading">Is this resume suitable for the job?</h3></div>
            </div>
            <div className="resume-guidance-score-row">
              <strong className="resume-guidance-score">{typeof score === 'number' ? `${score}%` : 'N/A'}</strong>
              <span className={`resume-guidance-status resume-guidance-status--${statusClass}`}>{suitability?.status || 'Not enough evidence'}</span>
            </div>
            {typeof score === 'number' && (
              <div className="resume-guidance-meter" role="meter" aria-label="Job suitability match" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score}>
                <span style={{ width: `${score}%` }} />
              </div>
            )}
            <p className="resume-guidance-explanation">{suitability?.explanation || 'The job description did not contain enough assessable requirements for a match percentage.'}</p>
            {suitability?.method && <details className="resume-guidance-method"><summary>How the match is calculated</summary><p>{suitability.method}</p></details>}
            <div className="resume-guidance-subsection">
              <h4>Important requirements not detected</h4>
              <EvidenceList
                items={suitability?.missingRequirements || []}
                emptyText="No important JD requirements were marked as missing. Please review the evidence yourself."
              />
            </div>
          </section>

          <section className="resume-guidance-section" aria-labelledby="resume-skills-heading">
            <div className="resume-guidance-section__heading">
              <span className="resume-guidance-icon"><BookOpenCheck size={18} /></span>
              <div><p className="resume-eyebrow">2</p><h3 id="resume-skills-heading">Skills match</h3></div>
            </div>
            <div className="resume-guidance-columns">
              <div><h4>Found in resume and JD</h4><EvidenceList items={guidance.skillMatch.inResume} evidenceKey="resumeEvidence" emptyText="No job-related skills were detected in the resume." /></div>
              <div><h4>JD skills not detected in resume</h4><EvidenceList items={guidance.skillMatch.missingFromResume} emptyText="No listed JD skills were marked as missing." /></div>
              <div><h4>Resume skills not listed in this JD</h4><EvidenceList items={guidance.skillMatch.resumeOnly} evidenceKey="resumeEvidence" emptyText="No additional listed skills were detected." /></div>
            </div>
            <p className="resume-guidance-footnote">“Not detected” means the phrase or a documented alias was not found in extracted text. It does not mean you lack the skill.</p>
          </section>

          <section className="resume-guidance-section" aria-labelledby="resume-improvements-heading">
            <div className="resume-guidance-section__heading">
              <span className="resume-guidance-icon"><ArrowRight size={18} /></span>
              <div><p className="resume-eyebrow">3</p><h3 id="resume-improvements-heading">Resume improvements</h3></div>
            </div>
            {guidance.resumeImprovements.length ? (
              <div className="resume-improvement-list">
                {guidance.resumeImprovements.map((item, index) => (
                  <article className="resume-improvement" key={`${item.section}-${index}`}>
                    <h4>{item.section}</h4>
                    <p><strong>Current content:</strong> {item.currentContent || 'Section not detected.'}</p>
                    <p><strong>What is weak or missing:</strong> {item.weakness}</p>
                    <p><strong>Recommended improvement:</strong> {item.recommendation}</p>
                    <p className="resume-improvement__example"><strong>Example template:</strong> {item.example}</p>
                  </article>
                ))}
              </div>
            ) : <p className="resume-guidance-empty">No specific edits were identified from this resume and job description.</p>}
            <p className="resume-guidance-footnote">Examples use placeholders. Add only details that are true for your experience.</p>
          </section>

          <section className="resume-guidance-section" aria-labelledby="resume-prepare-heading">
            <div className="resume-guidance-section__heading">
              <span className="resume-guidance-icon"><BookOpenCheck size={18} /></span>
              <div><p className="resume-eyebrow">4</p><h3 id="resume-prepare-heading">What you should prepare</h3></div>
            </div>
            {guidance.preparation.technicalTopics.length ? (
              <ul className="resume-topic-list">
                {guidance.preparation.technicalTopics.map((item) => (
                  <li className="resume-topic" key={item.topic}>
                    <div><h4>{item.topic}</h4><p>{item.reason}</p></div>
                    <div className="resume-topic__labels"><span className={`resume-priority resume-priority--${item.priority.toLowerCase()}`}>{item.priority} priority</span><small>{item.status}</small></div>
                  </li>
                ))}
              </ul>
            ) : <p className="resume-guidance-empty">No technical topics were identified in the supplied job description.</p>}
            <div className="resume-guidance-subsection">
              <h4><Code2 size={16} /> Coding practice</h4>
              {guidance.preparation.codingPractice.length ? (
                <ul className="resume-practice-list">
                  {guidance.preparation.codingPractice.map((item, index) => (
                    <li key={`${item.topic}-${index}`}><strong>{item.topic} · {item.difficulty}</strong><span>{item.problem}</span><small>{item.why}</small></li>
                  ))}
                </ul>
              ) : <p className="resume-guidance-empty">The JD does not list a coding or data-query requirement, so no coding exercise was suggested.</p>}
            </div>
          </section>

          <section className="resume-guidance-section" aria-labelledby="resume-interview-heading">
            <div className="resume-guidance-section__heading">
              <span className="resume-guidance-icon"><MessageCircleQuestion size={18} /></span>
              <div><p className="resume-eyebrow">5</p><h3 id="resume-interview-heading">Interview practice</h3></div>
            </div>
            {guidance.preparation.interviewQuestions.length ? (
              <ol className="resume-question-list">
                {guidance.preparation.interviewQuestions.map((item, index) => (
                  <li className="resume-question" key={`${item.type}-${index}`}>
                    <span>{item.type}</span>
                    <h4>{item.question}</h4>
                    <p><strong>Answer guidance:</strong> {item.answerGuidance}</p>
                    {item.evidence && <small><strong>Based on:</strong> {item.evidence}</small>}
                  </li>
                ))}
              </ol>
            ) : <p className="resume-guidance-empty">There is not enough resume or JD evidence to create role-specific questions.</p>}
          </section>

          <section className="resume-guidance-section" aria-labelledby="resume-roadmap-heading">
            <div className="resume-guidance-section__heading">
              <span className="resume-guidance-icon"><CalendarDays size={18} /></span>
              <div><p className="resume-eyebrow">6</p><h3 id="resume-roadmap-heading">Preparation roadmap</h3></div>
            </div>
            {guidance.preparation.roadmap.length ? (
              <ol className="resume-roadmap">
                {guidance.preparation.roadmap.map((item) => (
                  <li key={item.day}>
                    <span className="resume-roadmap__day">Day {item.day}</span>
                    <div><h4>{item.title}</h4><ul>{item.tasks.map((task, index) => <li key={index}>{task}</li>)}</ul>{item.evidence && <small>Focus: {item.evidence}</small>}</div>
                  </li>
                ))}
              </ol>
            ) : <p className="resume-guidance-empty">A roadmap could not be created from the available job requirements.</p>}
          </section>

          <div className="resume-report-download">
            <button type="button" className="resume-button resume-button--primary" onClick={onDownload} disabled={!hasGuidance || isDownloading}>
              <Download size={16} /> {isDownloading ? 'Preparing PDF…' : 'Download PDF report'}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

export default ResumeResults;
