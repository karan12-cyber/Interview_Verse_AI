import { useEffect, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { dashboardService } from '../../services/dashboardService';

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function InterviewHistory() {
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(0);
  const [loadedPage, setLoadedPage] = useState(0);
  const [error, setError] = useState('');
  const loading = loadedPage !== page;

  useEffect(() => {
    let active = true;
    dashboardService.getInterviews({ page, limit: 10, sortBy: 'date', sortOrder: 'desc' })
      .then((response) => {
        if (!active) return;
        setItems(response.data.items);
        setPages(response.data.pagination.pages);
        setError('');
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Interview history could not be loaded.');
      })
      .finally(() => { if (active) setLoadedPage(page); });
    return () => { active = false; };
  }, [page]);

  return (
    <section className="dashboard-panel dashboard-history">
      <div className="dashboard-panel__heading">
        <div><h2>Interview history</h2><p>Sessions recorded for your account.</p></div>
        <span className="dashboard-demo-chip">Stored records</span>
      </div>
      {error && <p className="dashboard-notice dashboard-notice--error" role="alert">{error}</p>}
      <div className="dashboard-activity__table-wrap">
        <table className="dashboard-activity__table dashboard-history__table">
          <thead><tr><th scope="col">Interview</th><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Score</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan="5">Loading interview history…</td></tr> : error ? <tr><td colSpan="5">Interview records are unavailable.</td></tr> : items.length ? items.map((interview) => (
              <tr key={interview.id}>
                <td><span className="dashboard-activity__title"><span className="dashboard-activity__icon"><MessageSquareText size={16} /></span>{interview.title}</span></td>
                <td>{formatDate(interview.date)}</td>
                <td>{interview.type}</td>
                <td className="dashboard-activity__score">{typeof interview.score === 'number' ? interview.score + '/100' : '—'}</td>
                <td><span className={'dashboard-status dashboard-status--' + interview.status}>{String(interview.status).replace(/_/g, ' ')}</span></td>
              </tr>
            )) : <tr><td colSpan="5">No interviews have been recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="dashboard-pagination">
        <span>{pages ? 'Page ' + page + ' of ' + pages : 'No interview pages'}</span>
        <div>
          <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={loading || page <= 1}>Previous</button>
          <button type="button" onClick={() => setPage((value) => Math.min(pages, value + 1))} disabled={loading || page >= pages}>Next</button>
        </div>
      </div>
    </section>
  );
}

export default InterviewHistory;
