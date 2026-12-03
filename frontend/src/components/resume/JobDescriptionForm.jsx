import { BriefcaseBusiness, Sparkles } from 'lucide-react';

const MAX_JOB_DESCRIPTION_CHARACTERS = 100_000;

function JobDescriptionForm({ value, onChange, error, isWorking, inputRef }) {
  return (
    <section className="resume-card resume-job-card" aria-labelledby="resume-job-title">
      <div className="resume-card__heading">
        <div>
          <p className="resume-eyebrow">Step 2 · Required</p>
          <h3 id="resume-job-title">Target job description</h3>
          <p>Compare the resume with this role using the configured analysis models and skill dictionary.</p>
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
        <p><strong>Scores are separate.</strong> Resume Quality checks resume sections, Job Match compares listed skill phrases, and Skill Readiness checks for those skills in Projects or Experience. Text matches do not prove proficiency or predict hiring.</p>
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
