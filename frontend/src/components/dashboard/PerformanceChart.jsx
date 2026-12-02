import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

function monthLabel(value) {
  const date = new Date(value + '-01T00:00:00Z');
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { month: 'short' }).format(date);
}

function PerformanceChart({ analytics, unavailable = false }) {
  const trends = analytics?.interviewTrends || [];
  const skills = analytics?.skillProgress || [];
  const chartData = trends.map((item) => ({
    month: monthLabel(item.month),
    score: item.averageScore,
    interviews: item.count,
  }));

  return (
    <section className="dashboard-panel dashboard-performance" aria-labelledby="performance-title">
      <div className="dashboard-panel__heading">
        <div>
          <h2 id="performance-title">Performance</h2>
          <p>Monthly scores from completed, evaluated interviews</p>
        </div>
        <span className="dashboard-demo-chip">Stored records</span>
      </div>

      <div className="dashboard-chart" role="img" aria-label="Interview score and completed interview trend">
        {unavailable ? <p className="dashboard-empty-state">Analytics could not be loaded.</p> : chartData.length ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} margin={{ top: 10, right: 2, bottom: 0, left: -18 }}>
              <CartesianGrid stroke="#edf1f6" strokeDasharray="3 4" vertical={false} />
              <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#8793a5', fontSize: 12 }} dy={9} />
              <YAxis yAxisId="score" domain={[0, 100]} axisLine={false} tickLine={false} tick={{ fill: '#8793a5', fontSize: 11 }} />
              <YAxis yAxisId="count" orientation="right" hide allowDecimals={false} />
              <Tooltip
                cursor={{ fill: '#f5f8fc' }}
                contentStyle={{ border: '1px solid #e5ebf3', borderRadius: 10, boxShadow: '0 8px 24px rgba(15, 23, 42, .08)' }}
                formatter={(value, key) => [key === 'score' ? value + '/100' : value, key === 'score' ? 'Average score' : 'Completed interviews']}
              />
              <Legend verticalAlign="top" align="right" height={36} iconType="circle" wrapperStyle={{ fontSize: 11, color: '#64748b' }} />
              <Bar yAxisId="count" dataKey="interviews" name="Completed interviews" fill="#dceaff" radius={[4, 4, 0, 0]} barSize={17} />
              <Line yAxisId="score" dataKey="score" name="Average score" type="monotone" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3, strokeWidth: 2, fill: '#fff' }} activeDot={{ r: 5 }} />
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <p className="dashboard-empty-state">No scored interview records yet.</p>
        )}
      </div>

      <div className="dashboard-skill-progress">
        <div className="dashboard-skill-progress__heading">
          <h3>Skill progress</h3>
          <span>Evaluation data</span>
        </div>
        {skills.length ? skills.map((skill) => {
          const progress = Math.max(0, Math.min(100, skill.averageScore));
          return (
            <div className="dashboard-skill-row" key={skill.skill}>
              <div className="dashboard-skill-row__meta"><span>{skill.skill}</span><strong>{progress}%</strong></div>
              <div className="dashboard-progress-track" role="progressbar" aria-label={skill.skill + ' average score'} aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100">
                <span style={{ width: progress + '%' }} />
              </div>
            </div>
          );
        }) : <p className="dashboard-empty-state">{unavailable ? 'Skill analytics could not be loaded.' : 'Skill scores will appear when interview evaluations include skill breakdowns.'}</p>}
      </div>
    </section>
  );
}

export default PerformanceChart;
