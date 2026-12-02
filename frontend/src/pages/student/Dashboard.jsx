import { lazy, Suspense, useEffect, useState } from 'react';
import { BarChart3, Code2, FileSearch, MessageSquareText } from 'lucide-react';
import QuickActions from '../../components/dashboard/QuickActions';
import RecentActivity from '../../components/dashboard/RecentActivity';
import RecommendedPractice from '../../components/dashboard/RecommendedPractice';
import StatCard from '../../components/dashboard/StatCard';
import { dashboardService } from '../../services/dashboardService';

const PerformanceChart = lazy(() => import('../../components/dashboard/PerformanceChart'));

const STAT_ICONS = [MessageSquareText, BarChart3, FileSearch, Code2];
const STAT_TONES = ['blue', 'green', 'violet', 'amber'];

function formatAverage(value) {
  return typeof value === 'number' ? value + '/100' : '—';
}

function Dashboard() {
  const [overview, setOverview] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    Promise.allSettled([dashboardService.getOverview(), dashboardService.getAnalytics()]).then((results) => {
      if (!active) return;
      const [overviewResult, analyticsResult] = results;
      if (overviewResult.status === 'fulfilled') setOverview(overviewResult.value.data);
      if (analyticsResult.status === 'fulfilled') setAnalytics(analyticsResult.value.data);
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) setError(failed.reason?.message || 'Dashboard information could not be loaded.');
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const stats = overview?.stats;
  const hasOverview = Boolean(overview);
  const cards = [
    { label: 'Completed interviews', value: loading ? '…' : hasOverview ? String(stats.completedInterviews) : '—', detail: hasOverview ? stats.totalInterviews + ' total · ' + overview.progress.interviewsCompletedThisWeek + ' this week' : 'Unavailable' },
    { label: 'Average interview score', value: loading ? '…' : hasOverview ? formatAverage(stats.averageInterviewScore) : '—', detail: hasOverview ? stats.scoredInterviews + ' scored sessions' : 'Unavailable' },
    { label: 'Resume analyses', value: loading ? '…' : hasOverview ? String(stats.completedResumeAnalyses) : '—', detail: hasOverview ? 'Saved analysis records' : 'Unavailable' },
    { label: 'Coding problems solved', value: loading ? '…' : hasOverview ? String(stats.codingProblemsSolved) : '—', detail: hasOverview ? 'Distinct accepted problems' : 'Unavailable' },
  ];

  return (
    <div className="dashboard-overview">
      <section className="dashboard-welcome">
        <div>
          <p className="dashboard-eyebrow">Your learning snapshot</p>
          <h2>{overview?.student?.name ? 'Welcome back, ' + overview.student.name + '!' : 'Welcome to your dashboard'}</h2>
          <p>Continue your interview preparation and track your progress.</p>
        </div>
        <span className="dashboard-demo-chip">{loading ? 'Loading account data' : overview ? 'Live account data' : 'Account data unavailable'}</span>
      </section>

      {error && <p className="dashboard-notice dashboard-notice--error" role="alert">{error} Check that you are signed in with an active account and the API is running.</p>}

      <section className="dashboard-stat-grid" aria-label="Your progress statistics" aria-busy={loading}>
        {cards.map((stat, index) => (
          <StatCard key={stat.label} {...stat} icon={STAT_ICONS[index]} tone={STAT_TONES[index]} />
        ))}
      </section>

      <QuickActions />

      <div className="dashboard-overview__analytics-grid">
        <Suspense fallback={<div className="dashboard-chart dashboard-chart--loading" role="status">Loading performance chart…</div>}>
          <PerformanceChart analytics={analytics} unavailable={!analytics && !loading} />
        </Suspense>
        <RecommendedPractice />
      </div>

      <RecentActivity activities={overview?.recentActivity || []} loading={loading} unavailable={!overview && !loading} />
      <p className="dashboard-data-disclaimer">Counts and scores come from records stored for your account. Score and skill trends appear after completed interviews have evaluation data.</p>
    </div>
  );
}

export default Dashboard;
