import {
  Activity,
  BarChart3,
  BookOpenCheck,
  Code2,
  FileSearch,
  LayoutDashboard,
  MessageSquareText,
} from 'lucide-react';
import SectionHeading from '../common/SectionHeading';
import Reveal from './Reveal';
import './ProductPreview.css';

const PREVIEW_LINKS = [
  { label: 'Overview', icon: LayoutDashboard, active: true },
  { label: 'AI Interviews', icon: MessageSquareText },
  { label: 'Resume Analyzer', icon: FileSearch },
  { label: 'Coding Practice', icon: Code2 },
  { label: 'Analytics', icon: BarChart3 },
  { label: 'Interview History', icon: Activity },
];

const DASHBOARD_STATS = [
  { label: 'Completed interviews', icon: MessageSquareText, tone: 'blue' },
  { label: 'Resume analyses', icon: FileSearch, tone: 'green' },
  { label: 'Coding problems solved', icon: Code2, tone: 'violet' },
];

const SKILL_GROUPS = ['Communication', 'Role-specific skills', 'Problem solving'];

function ProductPreview() {
  return (
    <section className="product-preview section" id="product-preview">
      <div className="container">
        <SectionHeading
          label="Student Dashboard"
          title="Track Your Interview Preparation Progress"
          subtitle="Keep interview practice, resume analysis and your progress in one focused workspace."
        />

        <Reveal className="product-preview__wrapper">
          <div
            className="product-preview__window"
            role="img"
            aria-label="Dashboard preview with navigation, practice statistics, skill progress, recent interviews and weekly performance."
          >
            <aside className="pp-sidebar" aria-label="Dashboard preview navigation">
              <div className="pp-sidebar__brand">
                <span className="pp-sidebar__mark" aria-hidden="true">IV</span>
                <span>InterviewVerse <b>AI</b></span>
              </div>
              <span className="pp-sidebar__label">WORKSPACE</span>
              <div className="pp-sidebar__nav">
                {PREVIEW_LINKS.map(({ label, icon: Icon, active }) => (
                  <span key={label} className={`pp-sidebar__link${active ? ' is-active' : ''}`}>
                    <Icon size={16} aria-hidden="true" />
                    <span>{label}</span>
                  </span>
                ))}
              </div>
              <div className="pp-sidebar__footer">
                <BookOpenCheck size={16} aria-hidden="true" />
                <span>Your preparation space</span>
              </div>
            </aside>

            <div className="pp-main">
              <header className="pp-header">
                <div className="pp-header__titles">
                  <span>STUDENT WORKSPACE</span>
                  <strong>Overview</strong>
                </div>
                <span className="pp-header__badge">Preview</span>
              </header>

              <div className="pp-content">
                <div className="pp-welcome">
                  <div>
                    <span className="pp-welcome__eyebrow">YOUR PREPARATION</span>
                    <h3>Build a steady practice routine</h3>
                    <p>Your sessions and resume reviews will appear here as you use the workspace.</p>
                  </div>
                  <span className="pp-welcome__mark" aria-hidden="true"><BarChart3 size={22} /></span>
                </div>

                <div className="pp-stats" aria-label="Dashboard statistics preview">
                  {DASHBOARD_STATS.map(({ label, icon: Icon, tone }) => (
                    <article key={label} className="pp-stat">
                      <div className={`pp-stat__icon pp-stat__icon--${tone}`}>
                        <Icon size={17} aria-hidden="true" />
                      </div>
                      <div className="pp-stat__info">
                        <span className="pp-stat__value">&mdash;</span>
                        <span className="pp-stat__label">{label}</span>
                      </div>
                    </article>
                  ))}
                </div>

                <div className="pp-body">
                  <section className="pp-panel pp-skills" aria-labelledby="pp-skills-title">
                    <div className="pp-panel__heading">
                      <h4 id="pp-skills-title">Skill progress</h4>
                      <span>After practice</span>
                    </div>
                    <p className="pp-panel__hint">Skill results appear after a completed interview.</p>
                    <div className="pp-skills__list" aria-hidden="true">
                      {SKILL_GROUPS.map((skill) => (
                        <div key={skill} className="pp-skill">
                          <span className="pp-skill__name">{skill}</span>
                          <span className="pp-skill__track"><span /></span>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="pp-panel pp-activity" aria-labelledby="pp-activity-title">
                    <div className="pp-panel__heading">
                      <h4 id="pp-activity-title">Recent interviews</h4>
                      <span className="pp-panel__quiet">History</span>
                    </div>
                    <div className="pp-activity__empty">
                      <span className="pp-activity__icon"><MessageSquareText size={17} aria-hidden="true" /></span>
                      <p>Your completed interviews will appear here.</p>
                    </div>
                  </section>
                </div>

                <section className="pp-panel pp-chart" aria-labelledby="pp-chart-title">
                  <div className="pp-panel__heading">
                    <div>
                      <h4 id="pp-chart-title">Weekly performance</h4>
                      <p className="pp-panel__hint">A weekly trend appears after completed sessions.</p>
                    </div>
                    <span className="pp-chart__period">This week</span>
                  </div>
                  <div className="pp-chart__plot" aria-hidden="true">
                    <div className="pp-chart__empty">Your weekly trend will appear here</div>
                    <div className="pp-chart__labels">
                      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default ProductPreview;
