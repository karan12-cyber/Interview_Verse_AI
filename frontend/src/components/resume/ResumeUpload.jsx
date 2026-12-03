import { useRef, useState } from 'react';
import { FileText, RotateCcw, Trash2, UploadCloud } from 'lucide-react';
import { MAX_RESUME_SIZE } from '../../services/resumeAnalysis';

function formatFileSize(bytes) {
  if (bytes < 1024 * 1024) return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function ResumeUpload({ file, error, disabled, onFileSelect, onRemove }) {
  const inputRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (event) => {
    event.preventDefault();
    setIsDragging(false);
    if (!disabled && event.dataTransfer.files?.[0]) onFileSelect(event.dataTransfer.files[0]);
  };

  return (
    <section className="resume-card resume-upload-card" aria-labelledby="resume-upload-title">
      <div className="resume-card__heading">
        <div>
          <p className="resume-eyebrow">Step 1</p>
          <h3 id="resume-upload-title">Your resume</h3>
          <p>Choose a PDF or DOCX file, up to {Math.round(MAX_RESUME_SIZE / (1024 * 1024))} MB.</p>
        </div>
        <span className="resume-step-icon" aria-hidden="true"><FileText size={19} /></span>
      </div>

      <input
        ref={inputRef}
        id="resume-file-input"
        className="resume-file-input"
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        aria-label="Choose a PDF or DOCX resume"
        aria-describedby={error ? 'resume-file-error resume-file-privacy' : 'resume-file-privacy'}
        disabled={disabled}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          if (selected) onFileSelect(selected);
          event.target.value = '';
        }}
      />

      {file ? (
        <div className="resume-selected-file">
          <span className="resume-selected-file__icon" aria-hidden="true"><FileText size={21} /></span>
          <div className="resume-selected-file__details">
            <strong title={file.name}>{file.name}</strong>
            <span>{formatFileSize(file.size)} &middot; {file.name.split('.').pop().toUpperCase()} &middot; Ready to analyze</span>
          </div>
          <button
            type="button"
            className="resume-icon-button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
            aria-label="Replace resume file"
            title="Replace file"
          >
            <RotateCcw size={17} />
          </button>
          <button
            type="button"
            className="resume-icon-button resume-icon-button--danger"
            onClick={onRemove}
            disabled={disabled}
            aria-label="Remove resume file"
            title="Remove file"
          >
            <Trash2 size={17} />
          </button>
        </div>
      ) : (
        <div
          className={'resume-dropzone' + (isDragging ? ' is-dragging' : '')}
          onDragEnter={(event) => {
            event.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setIsDragging(false);
          }}
          onDrop={handleDrop}
          aria-label="Resume file drop area"
        >
          <span className="resume-dropzone__icon" aria-hidden="true"><UploadCloud size={23} /></span>
          <strong>Drag your resume here</strong>
          <span>PDF or DOCX &middot; Maximum file size {Math.round(MAX_RESUME_SIZE / (1024 * 1024))} MB</span>
          <button
            type="button"
            className="resume-button resume-button--secondary resume-browse-button"
            onClick={() => inputRef.current?.click()}
            disabled={disabled}
          >
            Browse files
          </button>
        </div>
      )}

      <p className="resume-privacy-note" id="resume-file-privacy">
        The private analyzer processes the upload in memory. The original file and extracted text are not saved.
      </p>
      {error && <p className="resume-form-error" id="resume-file-error" role="alert">{error}</p>}
    </section>
  );
}

export default ResumeUpload;
