import { ArrowRight, Code2, FileSearch, MessageSquareText } from 'lucide-react';
import { Link } from 'react-router-dom';

const ACTIVITY_ICONS = {
  interview: MessageSquareText,
  resume: FileSearch,
  coding: Code2,
};

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function formatStatus(status) {
  return String(status || 'unknown').replace(/_/g, ' ');
}

function RecentActivity({ activities = [], loading = false, unavailable = false }) {
  return (
    <section className="dashboard-panel dashboard-activity" aria-labelledby="recent-activity-title">
      <div className="dashboard-panel__heading">
        <div>
          <h2 id="recent-activity-title">Recent activity</h2>
          <p>Latest activity recorded for your account</p>
        </div>
        <Link className="dashboard-text-link" to="/dashboard/history">View history <ArrowRight size={15} /></Link>
      </div>
      <div className="dashboard-activity__table-wrap">
        <table className="dashboard-activity__table">
          <thead><tr><th scope="col">Activity</th><th scope="col">Date</th><th scope="col">Score</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan="4">Loading activity…</td></tr>
            ) : unavailable ? (
              <tr><td colSpan="4">Activity is unavailable until the API connection is restored.</td></tr>
            ) : activities.length ? activities.map((activity, index) => {
              const Icon = ACTIVITY_ICONS[activity.type] || MessageSquareText;
              const status = formatStatus(activity.status);
              const score = typeof activity.score === 'number'
                ? (activity.scoreSource === 'local_rule_based' ? 'Estimated ' : '') + activity.score + '/100'
                : '—';
              return (
                <tr key={activity.id || activity.type + '-' + activity.title + '-' + index}>
                  <td><span className="dashboard-activity__title"><span className="dashboard-activity__icon"><Icon size={16} /></span>{activity.title}</span></td>
                  <td>{formatDate(activity.date)}</td>
                  <td className="dashboard-activity__score">{score}</td>
                  <td><span className={'dashboard-status dashboard-status--' + status.replace(/\s+/g, '-')}>{status}</span></td>
                </tr>
              );
            }) : (
              <tr><td colSpan="4">No activity has been recorded yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default RecentActivity;
