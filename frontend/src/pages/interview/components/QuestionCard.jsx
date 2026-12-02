import { Bot, MessageSquareText } from 'lucide-react';

export default function QuestionCard({ question, index, total, progress }) {
  return <section className="iv-question-card" aria-labelledby="iv-question-title">
    <div className="iv-question-top"><span className="iv-eyebrow"><Bot size={16} /> Demo interviewer <span className="iv-question-category"><MessageSquareText size={13} /> {question.category} · Question {index + 1} of {total}</span></span><span className="iv-muted">{progress}% complete</span></div>
    <div className="iv-progress"><span style={{ width: `${progress}%` }} /></div>
    <h2 id="iv-question-title">{question.question}</h2>
    <p className="iv-muted">Take a moment to think through your answer. Your response stays in this session.</p>
  </section>;
}
