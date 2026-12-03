import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileSearch, LockKeyhole, Trash2 } from 'lucide-react';
import JobDescriptionForm from '../../components/resume/JobDescriptionForm';
import ResumeResults from '../../components/resume/ResumeResults';
import ResumeUpload from '../../components/resume/ResumeUpload';
import { authService } from '../../services/authService';
import {
  analyzeResume,
  deleteResumeAnalysis,
  downloadAnalysisReport,
  getResumeAnalysis,
  getResumeAnalysisHistory,
  validateResumeFile,
} from '../../services/resumeService';
import '../../styles/resume-analyzer.css';

const HISTORY_LIMIT = 10;
const MAX_JOB_DESCRIPTION_CHARACTERS = 100_000;

function createInputSignature(file, jobDescription) {
  return JSON.stringify({
    file: file ? [file.name, file.size, file.lastModified] : null,
    jobDescription: jobDescription.trim(),
  });
}

function formatDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

function formatScore(value) {
  return typeof value === 'number' ? `${Number(value.toFixed(2)).toString()}/100` : 'N/A';
}

function ResumeAnalyzer() {
  const navigate = useNavigate();
  const location = useLocation();
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [jobDescriptionError, setJobDescriptionError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [analysisRecord, setAnalysisRecord] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [history, setHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPagination, setHistoryPagination] = useState({ page: 1, limit: HISTORY_LIMIT, total: 0, pages: 0 });
  const [historyRevision, setHistoryRevision] = useState(0);
  const [historyBusyId, setHistoryBusyId] = useState('');
  const jobDescriptionRef = useRef(null);
  const jobDescriptionSectionRef = useRef(null);

  const redirectForAuthentication = useCallback(() => {
    const hadToken = Boolean(authService.getToken());
    authService.logout();
    navigate('/login', {
      replace: true,
      state: hadToken ? { sessionExpired: true, from: location.pathname } : { signInRequired: true, from: location.pathname },
    });
  }, [location.pathname, navigate]);

  const handleUnauthorized = useCallback((error) => {
    if (error?.status !== 401) return false;
    redirectForAuthentication();
    return true;
  }, [redirectForAuthentication]);

  useEffect(() => {
    let active = true;
    getResumeAnalysisHistory({ page: historyPage, limit: HISTORY_LIMIT })
      .then((response) => {
        if (!active) return;
        setHistory(response.items || []);
        setHistoryPagination(response.pagination || { page: historyPage, limit: HISTORY_LIMIT, total: 0, pages: 0 });
      })
      .catch((error) => {
        if (!active) return;
        if (handleUnauthorized(error)) return;
        setHistoryError(error.message || 'Resume analysis history could not be loaded.');
      })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [historyPage, historyRevision, handleUnauthorized]);

  const currentSignature = useMemo(
    () => createInputSignature(file, jobDescription),
    [file, jobDescription],
  );
  const analysis = analysisRecord?.data || null;
  const isStale = Boolean(analysisRecord?.signature && analysisRecord.signature !== currentSignature);

  const handleFileSelect = (selectedFile) => {
    const validation = validateResumeFile(selectedFile);
    setActionMessage('');
    setRequestError('');
    if (!validation.valid) {
      setFile(null);
      setFileError(validation.error);
      return;
    }
    setFile(selectedFile);
    setFileError('');
  };

  const handleJobDescriptionChange = (event) => {
    setJobDescription(event.target.value);
    setJobDescriptionError('');
    setRequestError('');
    setActionMessage('');
  };

  const handleAnalyze = async (event) => {
    event?.preventDefault();
    setActionMessage('');
    setRequestError('');
    setFileError('');
    setJobDescriptionError('');

    if (!file) {
      setFileError('Choose a PDF or DOCX resume before starting the analysis.');
      return;
    }
    const validation = validateResumeFile(file);
    if (!validation.valid) {
      setFileError(validation.error);
      return;
    }
    if (!jobDescription.trim()) {
      setJobDescriptionError('Add the job description to analyze resume and role signals.');
      jobDescriptionRef.current?.focus();
      return;
    }
    if (jobDescription.length > MAX_JOB_DESCRIPTION_CHARACTERS) {
      setJobDescriptionError(`The job description must be ${MAX_JOB_DESCRIPTION_CHARACTERS.toLocaleString()} characters or fewer.`);
      return;
    }
    if (!authService.getToken()) {
      redirectForAuthentication();
      return;
    }

    setIsAnalyzing(true);
    try {
      const result = await analyzeResume({ file, jobDescription });
      setAnalysisRecord({ data: result, signature: currentSignature });
      setHistoryLoading(true);
      setHistoryError('');
      setHistoryPage(1);
      setHistoryRevision((revision) => revision + 1);
      setActionMessage('Analysis complete. The result and safe summary signals were saved to your account history.');
    } catch (error) {
      if (!handleUnauthorized(error)) setRequestError(error.message || 'The resume could not be analyzed. Try again.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleHistoryView = async (item) => {
    setHistoryBusyId(item.id);
    setHistoryError('');
    try {
      const result = await getResumeAnalysis(item.id);
      setAnalysisRecord({ data: result, signature: null });
      setActionMessage('Saved analysis loaded from your account history.');
      setRequestError('');
      document.getElementById('resume-results-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (error) {
      if (!handleUnauthorized(error)) setHistoryError(error.message || 'This saved analysis could not be loaded.');
    } finally {
      setHistoryBusyId('');
    }
  };

  const handleHistoryDelete = async (item) => {
    setHistoryBusyId(item.id);
    setHistoryError('');
    try {
      await deleteResumeAnalysis(item.id);
      setHistory((items) => items.filter((entry) => entry.id !== item.id));
      setHistoryPagination((current) => ({ ...current, total: Math.max(0, current.total - 1) }));
      if (history.length === 1 && historyPage > 1) {
        setHistoryLoading(true);
        setHistoryPage((page) => page - 1);
      }
      if (analysisRecord?.data.id === item.id) setAnalysisRecord(null);
    } catch (error) {
      if (!handleUnauthorized(error)) setHistoryError(error.message || 'This saved analysis could not be deleted.');
    } finally {
      setHistoryBusyId('');
    }
  };

  const handleClear = () => {
    setAnalysisRecord(null);
    setActionMessage('');
    setRequestError('');
  };

  const handleCopySuggestions = async () => {
    const content = analysis.improvementSuggestions
      .map((item) => `- ${item.suggestion || item.skill}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(content);
      setActionMessage('Suggestions copied to the clipboard.');
    } catch {
      setActionMessage('Clipboard access is unavailable. Use Download report to save the full analysis.');
    }
  };

  const handleAnotherRole = () => {
    jobDescriptionSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    jobDescriptionRef.current?.focus({ preventScroll: true });
  };

  return (
    <div className="resume-analyzer">
      <header className="resume-page-heading">
        <div>
          <span className="resume-page-heading__icon" aria-hidden="true"><FileSearch size={20} /></span>
          <div>
            <p className="resume-eyebrow">Career toolkit</p>
            <h2>AI Resume Analyzer</h2>
            <p>Review model signals, compare detected skills, and get evidence-based suggestions for a target role.</p>
          </div>
        </div>
        <span className="resume-local-badge"><LockKeyhole size={14} /> Private analysis</span>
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
        <div ref={jobDescriptionSectionRef}>
          <JobDescriptionForm
            value={jobDescription}
            onChange={handleJobDescriptionChange}
            error={jobDescriptionError}
            isWorking={isAnalyzing}
            inputRef={jobDescriptionRef}
          />
        </div>
      </form>

      {requestError && <p className="resume-request-error" role="alert">{requestError}</p>}
      <p className="resume-local-disclaimer">
        <LockKeyhole size={14} aria-hidden="true" />
        The private analyzer processes your upload in memory. It stores the file name and analysis signals in your account history, not the resume, extracted text, or job description.
      </p>

      {isAnalyzing && (
        <div className="resume-processing" role="status" aria-live="polite">
          <span className="resume-spinner" aria-hidden="true" />
          <div><strong>Analyzing resume</strong><span>Uploading the document and waiting for the configured models. The first analysis may take longer while models load.</span></div>
        </div>
      )}

      {analysis && (
        <ResumeResults
          analysis={analysis}
          isStale={isStale}
          actionMessage={actionMessage}
          canReanalyze={Boolean(file)}
          onReanalyze={() => handleAnalyze()}
          onDownload={() => downloadAnalysisReport(analysis)}
          onClear={handleClear}
          onCopy={handleCopySuggestions}
          onAnotherRole={handleAnotherRole}
        />
      )}

      <section className="resume-history" aria-labelledby="resume-history-title">
        <div className="resume-history__heading">
          <div><p className="resume-eyebrow">Your account</p><h3 id="resume-history-title">Resume analysis history</h3></div>
          <span>{historyPagination.total} saved</span>
        </div>
        <p className="resume-history__footnote">Saved analyses contain result signals and the uploaded file name. Resume files and job descriptions are not stored.</p>
        {historyError && <p className="resume-history__message" role="alert">{historyError}</p>}
        {historyLoading ? <p className="resume-history__message" role="status">Loading saved analyses…</p> : history.length ? (
          <>
            <ul className="resume-history__list">
              {history.map((item) => (
                <li key={item.id}>
                  <span className="resume-history__file">
                    <strong>{item.fileName}</strong>
                    <small>{formatDate(item.uploadedAt)} &middot; {item.status}</small>
                  </span>
                  <span className="resume-history__scores" aria-label="Saved analysis scores">
                    <span><small>Resume quality</small><strong>{formatScore(item.resumeQualityScore)}</strong></span>
                    <span><small>Job match</small><strong>{formatScore(item.jobMatchScore)}</strong></span>
                    <span><small>Skill readiness</small><strong>{formatScore(item.skillReadinessScore)}</strong></span>
                  </span>
                  <div className="resume-history__actions">
                    <button
                      type="button"
                      className="resume-button resume-button--secondary"
                      onClick={() => handleHistoryView(item)}
                      disabled={Boolean(historyBusyId)}
                      aria-label={`View analysis for ${item.fileName}`}
                    >
                      {historyBusyId === item.id ? 'Loading…' : 'View'}
                    </button>
                    <button
                      type="button"
                      className="resume-icon-button resume-icon-button--danger"
                      onClick={() => handleHistoryDelete(item)}
                      disabled={Boolean(historyBusyId)}
                      aria-label={`Delete analysis for ${item.fileName}`}
                      title="Delete saved analysis"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {historyPagination.pages > 1 && (
              <div className="resume-history__pagination" aria-label="Resume analysis history pages">
                <button
                  type="button"
                  className="resume-button resume-button--secondary"
                  onClick={() => { setHistoryLoading(true); setHistoryError(''); setHistoryPage((page) => Math.max(1, page - 1)); }}
                  disabled={historyPage <= 1 || historyLoading}
                >
                  <ChevronLeft size={16} /> Previous
                </button>
                <span>Page {historyPage} of {historyPagination.pages}</span>
                <button
                  type="button"
                  className="resume-button resume-button--secondary"
                  onClick={() => { setHistoryLoading(true); setHistoryError(''); setHistoryPage((page) => Math.min(historyPagination.pages, page + 1)); }}
                  disabled={historyPage >= historyPagination.pages || historyLoading}
                >
                  Next <ChevronRight size={16} />
                </button>
              </div>
            )}
          </>
        ) : !historyError ? <p className="resume-history__message">No saved analyses yet. Your completed reports will appear here.</p> : null}
      </section>
    </div>
  );
}

export default ResumeAnalyzer;
