import { Clock3 } from 'lucide-react';

export default function InterviewTimer({ seconds }) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const remainder = (seconds % 60).toString().padStart(2, '0');
  return <div className={`iv-timer ${seconds < 60 ? 'iv-timer--urgent' : ''}`} aria-live="off"><Clock3 size={16} /><span>{minutes}:{remainder}</span><span className="iv-muted">remaining</span></div>;
}
