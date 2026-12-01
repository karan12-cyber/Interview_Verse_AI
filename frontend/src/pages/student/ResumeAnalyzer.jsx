import { useMemo, useRef, useState } from 'react';
import { FileSearch, LockKeyhole } from 'lucide-react';
import JobDescriptionForm from '../../components/resume/JobDescriptionForm';
import ResumeResults from '../../components/resume/ResumeResults';
import ResumeUpload from '../../components/resume/ResumeUpload';
import { analyzeResume, downloadAnalysisReport, validateResumeFile } from '../../services/resumeService';
import '../../styles/resume-analyzer.css';

const INITIAL_DETAILS = {
  jobTitle: '',
  companyName: '',
  jobDescription: '',
};

function createInputSignature(file, details, generalReview) {
  return JSON.stringify({
    file: file ? [file.name, file.size, file.lastModified] : null,
    jobTitle: details.jobTitle.trim(),
    companyName: details.companyName.trim(),
    jobDescription: generalReview ? '' : details.jobDescription.trim(),
  });
}

function ResumeAnalyzer() {
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [details, setDetails] = useState(INITIAL_DETAILS);
  const [generalReview, setGeneralReview] = useState(false);
  const [analysisRecord, setAnalysisRecord] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const jobTitleRef = useRef(null);

  const currentSignature = useMemo(
    () => createInputSignature(file, details, generalReview),
    [file, details, generalReview],
  );
  const analysis = analysisRecord?.data || null;
  const isStale = Boolean(analysisRecord && analysisRecord.signature !== currentSignature);

  const handleFileSelect = (selectedFile) => {
    const validation = validateResumeFile(selectedFile);
    setActionMessage('');
    if (!validation.valid) {
      setFile(null);
      setFileError(validation.error);
      return;
    }
    setFile(selectedFile);
    setFileError('');
  };

  const handleDetailsChange = (event) => {
    const { name, value } = event.target;
    setDetails((previous) => ({ ...previous, [name]: value }));
    setActionMessage('');
  };

  const handleGeneralReviewChange = (checked) => {
    setGeneralReview(checked);
    if (checked) setDetails((previous) => ({ ...previous, jobDescription: '' }));
    setActionMessage('');
  };

  const handleAnalyze = async (event) => {
    event?.preventDefault();
    setActionMessage('');
    if (!file) {
      setFileError('Choose a resume file before starting the analysis.');
      return;
    }

    const validation = validateResumeFile(file);
    if (!validation.valid) {
      setFileError(validation.error);
      return;
    }

    setIsAnalyzing(true);
    setFileError('');
    try {
      const result = await analyzeResume({
        file,
        jobTitle: details.jobTitle,
        companyName: details.companyName,
        jobDescription: generalReview ? '' : details.jobDescription,
      });
      setAnalysisRecord({ data: result, signature: currentSignature });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The resume could not be analyzed. Try another file.';
      setFileError(message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleClear = () => {
    setFile(null);
    setFileError('');
    setDetails(INITIAL_DETAILS);
    setGeneralReview(false);
    setAnalysisRecord(null);
    setActionMessage('');
  };

  const handleCopySuggestions = async () => {
    const text = [
      'Resume improvement suggestions',
      ...analysis.improvements.map((item) => '- ' + item),
      '',
      'Recommendations',
      ...analysis.recommendations.map((item) => '- ' + item),
    ].join('\n');

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        const copied = document.execCommand('copy');
        textarea.remove();
        if (!copied) throw new Error('Clipboard access is unavailable.');
      }
      setActionMessage('Suggestions copied to the clipboard.');
    } catch {
      setActionMessage('Could not copy automatically. Select and copy the suggestions from the report.');
    }
  };

  const handleAnotherRole = () => {
    document.getElementById('resume-job-title')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    jobTitleRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="resume-analyzer">
      <header className="resume-page-heading">
        <div>
          <span className="resume-page-heading__icon" aria-hidden="true"><FileSearch size={20} /></span>
          <div>
            <p className="resume-eyebrow">Career toolkit</p>
            <h2>AI Resume Analyzer</h2>
            <p>Analyze your resume, identify skill gaps, and improve your chances of passing ATS screening.</p>
          </div>
        </div>
        <span className="resume-local-badge"><LockKeyhole size={14} /> Local processing</span>
      </header>

      <form className="resume-analyzer__form" onSubmit={handleAnalyze} noValidate>
        <ResumeUpload
          file={file}
          error={fileError}
          disabled={isAnalyzing}
          onFileSelect={handleFileSelect}
          onRemove={() => {
            setFile(null);
            setFileError('');
            setActionMessage('');
          }}
        />
        <JobDescriptionForm
          details={details}
          onChange={handleDetailsChange}
          generalReview={generalReview}
          onGeneralReviewChange={handleGeneralReviewChange}
          jobTitleRef={jobTitleRef}
          isWorking={isAnalyzing}
        />
      </form>

      <p className="resume-local-disclaimer">
        <LockKeyhole size={14} aria-hidden="true" />
        Resume and job-description text are processed in this browser. The demo uses rule-based checks; no file is uploaded and no AI service is connected.
      </p>

      {isAnalyzing && (
        <div className="resume-processing" role="status" aria-live="polite">
          <span className="resume-spinner" aria-hidden="true" />
          <div><strong>Reading resume text locally</strong><span>Extracting content and checking the selected sections and skills.</span></div>
        </div>
      )}

      {analysis && (
        <ResumeResults
          analysis={analysis}
          isStale={isStale}
          actionMessage={actionMessage}
          onReanalyze={handleAnalyze}
          onDownload={() => downloadAnalysisReport(analysis)}
          onClear={handleClear}
          onCopy={handleCopySuggestions}
          onAnotherRole={handleAnotherRole}
        />
      )}
    </div>
  );
}

export default ResumeAnalyzer;
