import { ArrowRight, BriefcaseBusiness, Check, Clock3, ListChecks, Sparkles } from 'lucide-react';

const fields = [
  { key: 'role', label: 'Job role', options: ['Frontend Developer', 'Backend Developer', 'Full Stack Developer', 'Java Developer', 'Python Developer', 'Data Analyst', 'Software Engineer'] },
  { key: 'type', label: 'Interview type', options: ['Technical', 'HR', 'Behavioral', 'Mixed'] },
  { key: 'difficulty', label: 'Difficulty', options: ['Beginner', 'Intermediate', 'Advanced'] },
  { key: 'duration', label: 'Duration', options: ['10', '15', '30'] },
  { key: 'questions', label: 'Number of questions', options: ['5', '10', '15'] },
];

export default function InterviewSetup({ config, setConfig, onStart, error }) {
  return <div className="iv-setup-layout">
    <div className="iv-setup-main">
      <div className="iv-page-heading"><span className="iv-eyebrow"><Sparkles size={15} /> PRACTICE ROOM</span><h1>Prepare for Your AI Interview</h1><p>Practice smarter, build confidence, and improve your interview performance.</p></div>
      <form className="iv-card iv-setup-form" onSubmit={onStart}>
        <div className="iv-form-heading"><div className="iv-icon-box"><BriefcaseBusiness size={20} /></div><div><h2>Build your session</h2><p>Choose a format that fits what you want to practise.</p></div></div>
        <div className="iv-field-grid">{fields.map(({ key, label, options }) => <div className="iv-field" key={key}><label className="iv-label" htmlFor={`iv-${key}`}>{label}</label><select id={`iv-${key}`} value={config[key]} onChange={(event) => setConfig((previous) => ({ ...previous, [key]: event.target.value }))}>{options.map((option) => <option value={option} key={option}>{key === 'duration' ? `${option} minutes` : option}</option>)}</select></div>)}</div>
        <div className="iv-instructions"><h3><Check size={16} /> How it works</h3><p>Answer one question at a time. You can type or use browser speech recognition, review each response, and finish whenever you’re ready. This experience uses demo questions; answers are not sent to an AI model.</p></div>
        {error && <p className="iv-form-error" role="alert">{error}</p>}
        <button type="submit" className="iv-primary-button">Start interview <ArrowRight size={17} /></button>
      </form>
    </div>
    <aside className="iv-setup-aside"><div className="iv-aside-top"><span className="iv-aside-kicker">YOUR SESSION</span><span className="iv-aside-mark"><Clock3 size={18} /></span></div><h2>Make this time count.</h2><p>A focused practice session helps you organise your thinking before the real conversation.</p><div className="iv-aside-divider"/><div className="iv-aside-stat"><ListChecks size={17} /><span><strong>{config.questions} prompts</strong><small>One question at a time</small></span></div><div className="iv-aside-stat"><Clock3 size={17} /><span><strong>{config.duration} minutes</strong><small>Session time limit</small></span></div><div className="iv-aside-note">Demo mode <span>Questions and feedback are sample content.</span></div></aside>
  </div>;
}
