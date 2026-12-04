import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileSearch,
  LayoutDashboard,
  MessageSquareText,
} from 'lucide-react';
import Button from '../common/Button';
import Reveal from './Reveal';
import './HeroSection.css';

function HeroSection() {
  return (
    <section className="hero" id="home">
      <div className="container hero__inner">
        <Reveal className="hero__content">
          <div className="hero__badge">
            <span className="hero__badge-dot" aria-hidden="true" />
            AI-Powered Interview Preparation
          </div>

          <h1 className="hero__title">
            Prepare Smarter.{' '}
            <span className="hero__title-accent">Interview Better.</span>{' '}
            Get Hired.
          </h1>

          <p className="hero__description">
            Practice interview questions, compare your resume with a job
            description, and review your progress in one workspace.
          </p>

          <div className="hero__actions">
            <Button variant="primary" size="lg" to="/register">
              Start Practicing
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="lg" href="#features">
              Explore Features
            </Button>
          </div>

          <div className="hero__stats" aria-label="Platform tools">
            <div className="hero__stat">
              <MessageSquareText size={16} className="hero__stat-icon" aria-hidden="true" />
              <span>Role-focused practice</span>
            </div>
            <div className="hero__stat">
              <FileSearch size={16} className="hero__stat-icon" aria-hidden="true" />
              <span>Resume and skill analysis</span>
            </div>
          </div>
        </Reveal>

        <Reveal className="hero__visual" delay={100}>
          <div
            className="hero__preview"
            role="img"
            aria-label="InterviewVerse AI dashboard preview with practice statistics and recent activity sections."
          >
            <aside className="preview__sidebar" aria-hidden="true">
              <span className="preview__brand-mark">IV</span>
              <div className="preview__nav-list">
                <span className="preview__nav-link preview__nav-link--active"><LayoutDashboard size={14} /> Overview</span>
                <span className="preview__nav-link"><MessageSquareText size={14} /> Interviews</span>
                <span className="preview__nav-link"><FileSearch size={14} /> Resume</span>
                <span className="preview__nav-link"><BarChart3 size={14} /> Progress</span>
              </div>
              <span className="preview__sidebar-caption">InterviewVerse AI</span>
            </aside>

            <div className="preview__main" aria-hidden="true">
              <header className="preview__header">
                <div className="preview__header-title">
                  <span>Student workspace</span>
                  <strong>Overview</strong>
                </div>
                <span className="preview__badge">Preview</span>
              </header>

              <div className="preview__body">
                <div className="preview__welcome">
                  <span>YOUR PRACTICE SPACE</span>
                  <h3>Everything in one place</h3>
                  <p>Build your routine one session at a time.</p>
                </div>

                <div className="preview__scores">
                  <div className="preview__score-card">
                    <span className="preview__score-value">&mdash;</span>
                    <span className="preview__score-label">Completed interviews</span>
                  </div>
                  <div className="preview__score-card">
                    <span className="preview__score-value">&mdash;</span>
                    <span className="preview__score-label">Resume analyses</span>
                  </div>
                  <div className="preview__score-card">
                    <span className="preview__score-value"><BarChart3 size={17} /></span>
                    <span className="preview__score-label">Weekly progress</span>
                  </div>
                </div>

                <div className="preview__activity">
                  <div className="preview__activity-heading">
                    <span className="preview__activity-title">Recent activity</span>
                    <span>View all</span>
                  </div>
                  <div className="preview__activity-empty">
                    <span className="preview__activity-icon"><CheckCircle2 size={15} /></span>
                    <span>Your completed sessions will appear here.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default HeroSection;
