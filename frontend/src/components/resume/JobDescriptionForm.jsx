import { BriefcaseBusiness, Sparkles } from 'lucide-react';

function JobDescriptionForm({
  details,
  onChange,
  generalReview,
  onGeneralReviewChange,
  jobTitleRef,
  isWorking,
}) {
  return (
    <section className="resume-card resume-job-card" aria-labelledby="resume-job-title">
      <div className="resume-card__heading">
        <div>
          <p className="resume-eyebrow">Step 2 · Optional</p>
          <h3 id="resume-job-title">Choose a role to target</h3>
          <p>Add a job description to compare its skill terms with your resume.</p>
        </div>
        <span className="resume-step-icon resume-step-icon--violet" aria-hidden="true"><BriefcaseBusiness size={19} /></span>
      </div>

      <div className="resume-form-grid">
        <label className="resume-field">
          <span>Job title <span className="resume-field__optional">Optional</span></span>
          <input
            ref={jobTitleRef}
            type="text"
            name="jobTitle"
            value={details.jobTitle}
            onChange={onChange}
            placeholder="e.g. Frontend Developer"
            maxLength={100}
            disabled={isWorking}
          />
        </label>
        <label className="resume-field">
          <span>Company <span className="resume-field__optional">Optional</span></span>
          <input
            type="text"
            name="companyName"
            value={details.companyName}
            onChange={onChange}
            placeholder="e.g. Acme Inc."
            maxLength={100}
            disabled={isWorking}
          />
        </label>
      </div>

      <label className="resume-field resume-field--description">
        <span>Job description <span className="resume-field__optional">Optional</span></span>
        <textarea
          name="jobDescription"
          value={details.jobDescription}
          onChange={onChange}
          placeholder="Paste the job description to see which listed skills match. The text is analyzed locally."
          rows={7}
          maxLength={12000}
          disabled={isWorking || generalReview}
        />
        <span className="resume-field__hint">{details.jobDescription.length.toLocaleString()} / 12,000 characters</span>
      </label>

      <label className="resume-general-option">
        <input
          type="checkbox"
          checked={generalReview}
          onChange={(event) => onGeneralReviewChange(event.target.checked)}
          disabled={isWorking}
        />
        <span>
          <strong>Run a general resume review</strong>
          <small>Skip job-description matching and review general content signals.</small>
        </span>
      </label>

      <div className="resume-analysis-note">
        <Sparkles size={16} aria-hidden="true" />
        <p><strong>Transparent demo analysis.</strong> This page uses local text extraction and rule-based checks. No AI model or backend is connected.</p>
      </div>

      <button className="resume-button resume-button--primary resume-analyze-button" type="submit" disabled={isWorking}>
        {isWorking ? (
          <>
            <span className="resume-spinner" aria-hidden="true" />
            Analyzing resume…
          </>
        ) : (
          <>
            <Sparkles size={17} aria-hidden="true" />
            Analyze resume
          </>
        )}
      </button>
    </section>
  );
}

export default JobDescriptionForm;
