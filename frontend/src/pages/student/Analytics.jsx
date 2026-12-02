import { useEffect, useState } from 'react';
import { BarChart3, Code2, FileSearch, MessageSquareText } from 'lucide-react';
import PerformanceChart from '../../components/dashboard/PerformanceChart';
import StatCard from '../../components/dashboard/StatCard';
import { dashboardService } from '../../services/dashboardService';

const SUMMARY_CARDS = [
  { key: 'completedInterviews', label: 'Completed interviews', icon: MessageSquareText, tone: 'blue' },
  { key: 'completedResumeAnalyses', label: 'Completed resume analyses', icon: FileSearch, tone: 'green' },
  { key: 'codingProblemsSolved', label: 'Coding problems solved', icon: Code2, tone: 'violet' },
];

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

function Analytics() {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    dashboardService.getAnalytics()
      .then((response) => { if (active) setAnalytics(response.data); })
      .catch((requestError) => { if (active) setError(requestError.message || 'Analytics could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const summary = analytics?.activitySummary;

  return (
    <div className="dashboard-analytics-page">
      <section className="dashboard-section dashboard-section__heading--compact">
        <div>
          <p className="dashboard-eyebrow">Your learning snapshot</p>
          <h2>Performance analytics</h2>
          <p>Trends and totals calculated from records connected to your account.</p>
        </div>
      </section>
      {error && <p className="dashboard-notice dashboard-notice--error" role="alert">{error}</p>}
      <section className="dashboard-stat-grid" aria-label="Activity totals" aria-busy={loading}>
        {SUMMARY_CARDS.map(({ key, label, icon, tone }) => (
          <StatCard
            key={key}
            label={label}
            value={loading ? '…' : summary ? String(summary[key]) : '—'}
            detail={summary ? 'Stored account records' : loading ? 'Loading' : 'Unavailable'}
            icon={icon}
            tone={tone}
          />
        ))}
      </section>
      <PerformanceChart analytics={analytics} unavailable={!analytics && !loading} />
      <section className="dashboard-panel dashboard-history dashboard-analytics-history">
        <div className="dashboard-panel__heading">
          <div><h2>Score history</h2><p>Completed interviews with a stored evaluation score.</p></div>
          <BarChart3 size={19} aria-hidden="true" />
        </div>
        <div className="dashboard-activity__table-wrap">
          <table className="dashboard-activity__table">
            <thead><tr><th scope="col">Interview</th><th scope="col">Date</th><th scope="col">Score</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan="3">Loading score history…</td></tr> : error ? <tr><td colSpan="3">Score history is unavailable.</td></tr> : analytics.scoreHistory.length ? analytics.scoreHistory.map((item, index) => (
                <tr key={item.id || item.title + '-' + item.date + '-' + index}>
                  <td>{item.title}</td><td>{formatDate(item.date)}</td><td className="dashboard-activity__score">{item.score}/100</td>
                </tr>
              )) : <tr><td colSpan="3">No scored interviews have been recorded yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default Analytics;
