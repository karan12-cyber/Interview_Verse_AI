import { BriefcaseBusiness, Sparkles } from 'lucide-react';

const MAX_JOB_DESCRIPTION_CHARACTERS = 100_000;

function JobDescriptionForm({ value, onChange, error, isWorking, inputRef }) {
  return (
    <section className="resume-card resume-job-card" aria-labelledby="resume-job-title">
      <div className="resume-card__heading">
        <div>
          <p className="resume-eyebrow">Step 2 · Required</p>
          <h3 id="resume-job-title">Target job description</h3>
          <p>Use the actual job requirements to check your resume evidence and plan your preparation.</p>
        </div>
        <span className="resume-step-icon resume-step-icon--violet" aria-hidden="true"><BriefcaseBusiness size={19} /></span>
      </div>

      <label className="resume-field resume-field--description" htmlFor="resume-job-description">
        <span>Job description <span className="resume-field__required">Required</span></span>
        <textarea
          ref={inputRef}
          id="resume-job-description"
          name="jobDescription"
          value={value}
          onChange={onChange}
          placeholder="Paste the job description, including responsibilities and required skills."
          rows={9}
          maxLength={MAX_JOB_DESCRIPTION_CHARACTERS}
          disabled={isWorking}
          required
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'resume-job-description-hint resume-job-description-error' : 'resume-job-description-hint'}
        />
        <span className="resume-field__hint" id="resume-job-description-hint">
          {value.length.toLocaleString()} / {MAX_JOB_DESCRIPTION_CHARACTERS.toLocaleString()} characters
        </span>
        {error && <span className="resume-form-error" id="resume-job-description-error" role="alert">{error}</span>}
      </label>

      <div className="resume-analysis-note">
        <Sparkles size={16} aria-hidden="true" />
        <p><strong>Job suitability is an evidence-based estimate.</strong> It compares skills and requirements in this description with text found in your resume. A text match does not prove proficiency or predict hiring.</p>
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
