import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CircleHelp, Flag, Lightbulb, ShieldCheck } from 'lucide-react';
import InterviewTimer from './InterviewTimer';
import QuestionCard from './QuestionCard';
import AnswerInput from './AnswerInput';
import { submitInterviewAnswer } from '../../../services/interviewService';

export default function InterviewSession({ config, questions, answers, setAnswers, onFinish, sessionId }) {
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState('');
  const [seconds, setSeconds] = useState(Number(config.duration) * 60);
  const [error, setError] = useState('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const finishRef = useRef(onFinish);
  const current = questions[index];
  const saved = answers[index];
  const progress = Math.round((index / questions.length) * 100);

  useEffect(() => { finishRef.current = onFinish; }, [onFinish]);

  useEffect(() => {
    const timer = window.setInterval(() => setSeconds((remaining) => {
      if (remaining <= 1) { window.clearInterval(timer); finishRef.current('time'); return 0; }
      return remaining - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const submit = async () => {
    if (!draft.trim()) { setError('Add an answer before submitting.'); return; }
    if (saved || busy) return;
    setBusy(true);
    const next = [...answers];
    next[index] = await submitInterviewAnswer(sessionId, { text: draft.trim(), question: current.question, category: current.category, index });
    setAnswers(next);
    setSubmitted(true);
    setError('');
    setBusy(false);
  };

  const goNext = () => {
    if (index === questions.length - 1) { onFinish('complete'); return; }
    const nextIndex = Math.min(index + 1, questions.length - 1);
    setIndex(nextIndex);
    setDraft(answers[nextIndex]?.text || '');
    setSubmitted(Boolean(answers[nextIndex]));
    setError('');
  };

  const goPrevious = () => {
    const previousIndex = Math.max(index - 1, 0);
    setIndex(previousIndex);
    setDraft(answers[previousIndex]?.text || '');
    setSubmitted(Boolean(answers[previousIndex]));
    setError('');
  };

  return <div className="iv-session">
    <div className="iv-session-header"><div><span className="iv-eyebrow">INTERVIEW SESSION</span><h1>{config.role}</h1><p>{config.type} interview <span>·</span> {config.difficulty}</p></div><div className="iv-session-header-actions"><InterviewTimer seconds={seconds} /><button className="iv-end-button" onClick={() => setConfirmEnd(true)}><Flag size={15} /> End interview</button></div></div>
    <div className="iv-session-grid"><aside className="iv-session-rail"><div className="iv-card iv-rail-card"><span className="iv-rail-label">YOUR PROGRESS</span><strong className="iv-rail-count">{String(index + 1).padStart(2, '0')}<small> / {String(questions.length).padStart(2, '0')}</small></strong><div className="iv-progress"><span style={{ width: `${Math.max(progress, 4)}%` }} /></div><span className="iv-muted">Question {index + 1} of {questions.length}</span><div className="iv-rail-divider"/><span className="iv-rail-label">SESSION DETAILS</span><div className="iv-rail-detail"><span>Role</span><strong>{config.role}</strong></div><div className="iv-rail-detail"><span>Difficulty</span><strong>{config.difficulty}</strong></div><div className="iv-rail-detail"><span>Session ID</span><strong className="iv-session-id">{sessionId.slice(-8)}</strong></div></div></aside>
      <main className="iv-session-main"><div className="iv-demo-inline"><span className="iv-demo-dot"/> Demo questions <span>·</span> Sample prompts, no live AI interviewer</div><QuestionCard question={current} index={index} total={questions.length} progress={progress} /><div className="iv-card iv-answer-card"><AnswerInput value={draft} onChange={(value) => { setDraft(value); setSubmitted(false); setError(''); }} disabled={Boolean(saved)} />{error && <p className="iv-form-error" role="alert">{error}</p>}{submitted && <p className="iv-saved-message"><Check size={15} /> Answer saved for this session.</p>}<div className="iv-answer-actions"><button className="iv-secondary-button" onClick={goPrevious} disabled={index === 0}><ArrowLeft size={16} /> Previous</button>{saved ? <button className="iv-primary-button" onClick={goNext}>{index === questions.length - 1 ? 'Finish interview' : 'Next question'} <ArrowRight size={16} /></button> : <button className="iv-primary-button" onClick={submit} disabled={busy}>Submit answer <Check size={16} /></button>}</div></div></main>
      <aside className="iv-session-aside"><div className="iv-card iv-guidance-card"><h2><CircleHelp size={17} /> Interview guide</h2><p>Take your time. You can move between questions and review an answer before continuing.</p><div className="iv-guidance-divider"/><h3><Lightbulb size={16} /> A useful structure</h3><ol><li>Lead with your main point.</li><li>Add a relevant example or detail.</li><li>Close with the result or takeaway.</li></ol><div className="iv-guidance-tip"><ShieldCheck size={16} /><span>Your responses stay in this browser session and are not evaluated by a model.</span></div></div></aside></div>
    {confirmEnd && <div className="iv-modal-backdrop" role="presentation"><div className="iv-modal" role="dialog" aria-modal="true" aria-labelledby="iv-confirm-title"><h2 id="iv-confirm-title">End this interview?</h2><p>Your submitted responses will appear in the demo review. Unsaved text in the current answer will not be included.</p><div><button className="iv-secondary-button" onClick={() => setConfirmEnd(false)}>Keep practising</button><button className="iv-primary-button" onClick={() => onFinish('ended')}>End interview</button></div></div></div>}
  </div>;
}
