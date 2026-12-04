import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileSearch, LockKeyhole, Trash2 } from 'lucide-react';
import JobDescriptionForm from '../../components/resume/JobDescriptionForm';
import ResumeResults from '../../components/resume/ResumeResults';
import ResumeUpload from '../../components/resume/ResumeUpload';
import { authService } from '../../services/authService';
import { useDispatch } from 'react-redux';
import { logoutUser } from '../../store/authSlice';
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

function ResumeAnalyzer() {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [jobDescription, setJobDescription] = useState('');
  const [jobDescriptionError, setJobDescriptionError] = useState('');
  const [requestError, setRequestError] = useState('');
  const [analysisRecord, setAnalysisRecord] = useState(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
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

  const redirectForAuthentication = useCallback(async () => {
    const hadToken = Boolean(authService.getToken());
    try {
      await dispatch(logoutUser()).unwrap();
    } catch {
      // The local session is cleared even if the server cannot revoke its refresh cookie.
    } finally {
      navigate('/login', {
        replace: true,
        state: hadToken ? { sessionExpired: true, from: location.pathname } : { signInRequired: true, from: location.pathname },
      });
    }
  }, [dispatch, location.pathname, navigate]);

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
      setActionMessage('Analysis complete. Your report was saved to your account history.');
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

  const handleDownload = async () => {
    if (!analysis) return;
    setIsDownloading(true);
    setActionMessage('');
    try {
      await downloadAnalysisReport(analysis);
      setActionMessage('PDF report downloaded.');
    } catch (error) {
      if (!handleUnauthorized(error)) setActionMessage(error.message || 'The PDF report could not be downloaded. Try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="resume-analyzer">
      <header className="resume-page-heading">
        <div>
          <span className="resume-page-heading__icon" aria-hidden="true"><FileSearch size={20} /></span>
          <div>
            <p className="resume-eyebrow">Career toolkit</p>
            <h2>AI Resume Analyzer</h2>
            <p>Compare your resume with a job description and get practical, evidence-based preparation guidance.</p>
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
        Your resume and full job description are processed in memory and not saved. Your account history keeps the file name, suitability results, and short evidence excerpts with email addresses and phone numbers removed.
      </p>

      {isAnalyzing && (
        <div className="resume-processing" role="status" aria-live="polite">
          <span className="resume-spinner" aria-hidden="true" />
          <div><strong>Analyzing resume</strong><span>Comparing resume evidence with the job description. The first analysis may take longer while the analyzer starts.</span></div>
        </div>
      )}

      {analysis && (
        <ResumeResults
          analysis={analysis}
          isStale={isStale}
          actionMessage={actionMessage}
          canReanalyze={Boolean(file)}
          onReanalyze={() => handleAnalyze()}
          onDownload={handleDownload}
          isDownloading={isDownloading}
        />
      )}

      <section className="resume-history" aria-labelledby="resume-history-title">
        <div className="resume-history__heading">
          <div><p className="resume-eyebrow">Your account</p><h3 id="resume-history-title">Resume analysis history</h3></div>
          <span>{historyPagination.total} saved</span>
        </div>
        <p className="resume-history__footnote">Resume files and full job descriptions are not stored. Reports keep short evidence excerpts with email addresses and phone numbers removed.</p>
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
                  <span className="resume-history__suitability" aria-label="Saved job suitability">
                    <small>Job suitability</small>
                    <strong>{typeof item.jobSuitabilityScore === 'number' ? `${item.jobSuitabilityScore}% · ${item.jobSuitabilityStatus || 'Match'}` : 'Older report'}</strong>
                  </span>
                  {[item.resumeQualityScore, item.jobMatchScore, item.skillReadinessScore, item.atsScoreProxy].some((value) => typeof value === 'number') && (
                    <span className="resume-history__score-set" aria-label="Saved independent scores and ATS estimate">
                      <span>Quality: {typeof item.resumeQualityScore === 'number' ? `${Math.round(item.resumeQualityScore)}%` : 'N/A'}</span>
                      <span>Job match: {typeof item.jobMatchScore === 'number' ? `${Math.round(item.jobMatchScore)}%` : 'N/A'}</span>
                      <span>Readiness: {typeof item.skillReadinessScore === 'number' ? `${Math.round(item.skillReadinessScore)}%` : 'N/A'}</span>
                      <span>ATS proxy: {typeof item.atsScoreProxy === 'number' ? `${item.atsScoreProxy.toFixed(1)} pts` : 'N/A'}</span>
                    </span>
                  )}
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
