import { useEffect, useMemo, useRef, useState } from 'react';
import { FileSearch, LockKeyhole } from 'lucide-react';
import JobDescriptionForm from '../../components/resume/JobDescriptionForm';
import ResumeResults from '../../components/resume/ResumeResults';
import ResumeUpload from '../../components/resume/ResumeUpload';
import { authService } from '../../services/authService';
import { dashboardService } from '../../services/dashboardService';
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
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const jobTitleRef = useRef(null);

  useEffect(() => {
    let active = true;
    dashboardService.getResumes({ page: 1, limit: 5, sortBy: 'date', sortOrder: 'desc' })
      .then((response) => { if (active) setHistory(response.data.items); })
      .catch((error) => { if (active) setHistoryError(error.message || 'Resume history could not be loaded.'); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, []);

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
      if (!authService.getToken()) {
        setActionMessage('Analysis completed on this device. Sign in with a backend account to save it to your history.');
      } else {
        try {
          const saved = await dashboardService.saveResumeAnalysis({ fileName: file.name, score: result.score });
          setHistory((current) => [saved.data, ...current].slice(0, 5));
          setHistoryError('');
          setActionMessage('Local analysis completed and its file name and estimated score were saved to your account.');
        } catch {
          setActionMessage('Analysis completed on this device, but it could not be saved to your account history.');
        }
      }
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

      <section className="resume-history" aria-labelledby="resume-history-title">
        <div className="resume-history__heading">
          <div><p className="resume-eyebrow">Your account</p><h3 id="resume-history-title">Resume analysis history</h3></div>
          <span>{history.length} saved</span>
        </div>
        {historyError && <p className="resume-history__message" role="alert">{historyError}</p>}
        {historyLoading ? <p className="resume-history__message" role="status">Loading saved analyses…</p> : history.length ? (
          <ul className="resume-history__list">
            {history.map((item) => (
              <li key={item.id}>
                <span className="resume-history__file"><strong>{item.fileName}</strong><small>{item.uploadedAt ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(item.uploadedAt)) : 'Date unavailable'} · {item.status}</small></span>
                <span className="resume-history__score">{typeof item.score === 'number' ? item.score + '/100' : '—'}<small>Estimated</small></span>
              </li>
            ))}
          </ul>
        ) : !historyError ? <p className="resume-history__message">No saved resume analyses yet.</p> : null}
        <p className="resume-history__footnote">Only the file name and local estimated score are stored. Resume files and extracted text stay in this browser.</p>
      </section>
    </div>
  );
}

export default ResumeAnalyzer;
