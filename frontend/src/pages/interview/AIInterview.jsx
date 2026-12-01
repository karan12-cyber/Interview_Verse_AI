import { useCallback, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, BrainCircuit } from 'lucide-react';
import InterviewSetup from './components/InterviewSetup';
import InterviewSession from './components/InterviewSession';
import InterviewFeedback from './components/InterviewFeedback';
import { evaluateInterview, getInterviewQuestions, startInterview } from '../../services/interviewService';
import './AIInterview.css';

const initialConfig = { role: 'Frontend Developer', type: 'Technical', difficulty: 'Intermediate', duration: '15', questions: '5' };

export default function AIInterview() {
  const navigate = useNavigate();
  const [config, setConfig] = useState(initialConfig);
  const [stage, setStage] = useState('setup');
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState([]);
  const [sessionId, setSessionId] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const begin = async (event) => {
    event.preventDefault();
    if (!config.role || !config.type || !config.difficulty || !config.duration || !config.questions) { setError('Please complete each session setting.'); return; }
    setError('');
    const session = await startInterview(config);
    const selectedQuestions = await getInterviewQuestions(config);
    setSessionId(session.id);
    setQuestions(selectedQuestions);
    setAnswers(Array(selectedQuestions.length).fill(null));
    setStage('session');
  };

  const finish = useCallback(async () => {
    const evaluated = await evaluateInterview({ config, answers, questions });
    setResult(evaluated);
    setStage('results');
  }, [answers, config, questions]);

  const retake = () => { setAnswers([]); setQuestions([]); setResult(null); setSessionId(''); setStage('setup'); };

  return <div className="iv-page">
    <header className="iv-nav"><div className="iv-nav-inner"><Link to="/dashboard" className="iv-brand"><span className="iv-brand-mark"><BrainCircuit size={19} /></span><span>InterviewVerse<span className="iv-brand-ai"> AI</span></span></Link><div className="iv-nav-right"><span className="iv-mode-label">PRACTICE MODE</span><Link to="/dashboard" className="iv-back-link"><ArrowLeft size={15} /> Dashboard</Link></div></div></header>
    <main className="iv-main">{stage === 'setup' && <InterviewSetup config={config} setConfig={setConfig} onStart={begin} error={error} />}{stage === 'session' && <InterviewSession config={config} questions={questions} answers={answers} setAnswers={setAnswers} onFinish={finish} sessionId={sessionId} />}{stage === 'results' && result && <InterviewFeedback result={result} answers={answers} questions={questions} onRetake={retake} onDashboard={() => navigate('/dashboard')} />}</main>
    <footer className="iv-footer"><span>InterviewVerse AI</span><span>Practice with purpose. Progress at your pace.</span></footer>
  </div>;
}
