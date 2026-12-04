import { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  CheckCircle,
  Clock,
  TrendingUp,
  Users,
} from 'lucide-react';
import Button from '../common/Button';
import Reveal, { AnimatedMetric } from './Reveal';
import usePointerEffects from './usePointerEffects';
import './HeroSection.css';

const TITLE_VARIANTS = {
  hidden: {},
  visible: {
    transition: { staggerChildren: 0.075, delayChildren: 0.08 },
  },
};

const TITLE_WORD_VARIANTS = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.52, ease: [0.2, 0.65, 0.3, 1] },
  },
};

const REDUCED_TITLE_VARIANTS = {
  hidden: {},
  visible: { transition: { duration: 0 } },
};

const REDUCED_TITLE_WORD_VARIANTS = {
  hidden: { opacity: 1, y: 0 },
  visible: { opacity: 1, y: 0, transition: { duration: 0 } },
};

function HeroSection() {
  const heroRef = useRef(null);
  const heroInnerRef = useRef(null);
  const dashboardPreviewRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = prefersReducedMotion === true;
  const titleVariants = reduceMotion ? REDUCED_TITLE_VARIANTS : TITLE_VARIANTS;
  const titleWordVariants = reduceMotion ? REDUCED_TITLE_WORD_VARIANTS : TITLE_WORD_VARIANTS;
  const { scrollYProgress } = useScroll({
    target: heroRef,
    offset: ['start end', 'end start'],
  });
  const ambientBackY = useTransform(scrollYProgress, [0, 1], [16, -16]);
  const ambientFrontY = useTransform(scrollYProgress, [0, 1], [-12, 12]);
  usePointerEffects(heroInnerRef, { cursorGlow: true, enabled: !reduceMotion });
  usePointerEffects(dashboardPreviewRef, { tilt: true, maxTilt: 1.35, enabled: !reduceMotion });

  return (
    <section className="hero" id="home" ref={heroRef}>
      <motion.div
        className="hero__ambient hero__ambient--back"
        aria-hidden="true"
        style={{ y: reduceMotion ? 0 : ambientBackY }}
      />
      <motion.div
        className="hero__ambient hero__ambient--front"
        aria-hidden="true"
        style={{ y: reduceMotion ? 0 : ambientFrontY }}
      />
      <div className="container hero__inner cursor-glow" ref={heroInnerRef}>
        {/* Text Content */}
        <Reveal className="hero__content">
          <div className="hero__badge">
            <span className="hero__badge-dot" aria-hidden="true" />
            AI-Powered Interview Preparation
          </div>

          <motion.h1
            className="hero__title"
            variants={titleVariants}
            initial={reduceMotion ? false : 'hidden'}
            animate="visible"
          >
            <motion.span className="hero__title-word" variants={titleWordVariants}>Prepare</motion.span>{' '}
            <motion.span className="hero__title-word" variants={titleWordVariants}>Smarter.</motion.span>{' '}
            <span className="hero__title-accent">
              <motion.span className="hero__title-word" variants={titleWordVariants}>Interview</motion.span>{' '}
              <motion.span className="hero__title-word" variants={titleWordVariants}>Better.</motion.span>
            </span>{' '}
            <motion.span className="hero__title-word" variants={titleWordVariants}>Get</motion.span>{' '}
            <motion.span className="hero__title-word" variants={titleWordVariants}>Hired.</motion.span>
          </motion.h1>

          <p className="hero__description">
            Practice real-world interviews, improve your technical skills and
            receive personalized AI-powered feedback — all in one platform.
          </p>

          <div className="hero__actions">
            <Button
              variant="primary"
              size="lg"
              to="/register"
              className="btn--shine hero__start-btn"
            >
              <span className="btn__shine-label">Start Practicing</span>
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
            <Button variant="secondary" size="lg" href="#features">
              Explore Features
            </Button>
          </div>

          <div className="hero__stats">
            <div className="hero__stat">
              <Users size={16} className="hero__stat-icon" />
              <span>Built for Students &amp; Graduates</span>
            </div>
            <div className="hero__stat">
              <CheckCircle size={16} className="hero__stat-icon" />
              <span>AI-Evaluated Answers</span>
            </div>
          </div>
        </Reveal>

        {/* Dashboard Preview */}
        <Reveal className="hero__visual" delay={140} direction="right">
          <div className="hero__preview pointer-tilt" ref={dashboardPreviewRef}>
            {/* Top bar */}
            <div className="preview__header">
              <div className="preview__dots">
                <span /><span /><span />
              </div>
              <span className="preview__title">Sample Dashboard Preview</span>
            </div>

            {/* Score row */}
            <div className="preview__scores">
              <div className="preview__score-card preview__score-card--primary">
                <AnimatedMetric as="div" className="preview__score-value" value="78" />
                <div className="preview__score-label">Overall Score</div>
                <div className="preview__score-bar">
                  <div className="preview__score-fill" style={{ '--score-progress': '78%' }} />
                </div>
              </div>
              <div className="preview__score-card">
                <AnimatedMetric as="div" className="preview__score-value" value="12" />
                <div className="preview__score-label">Interviews</div>
                <TrendingUp size={14} className="preview__trend" />
              </div>
              <div className="preview__score-card">
                <AnimatedMetric as="div" className="preview__score-value" value="85%" />
                <div className="preview__score-label">Accuracy</div>
                <BarChart3 size={14} className="preview__trend" />
              </div>
            </div>

            {/* Activity list */}
            <div className="preview__activity">
              <div className="preview__activity-title">Recent Activity</div>
              <div className="preview__activity-item">
                <Clock size={14} aria-hidden="true" />
                <span>Frontend Developer Interview</span>
                <span className="preview__activity-score">82/100</span>
              </div>
              <div className="preview__activity-item">
                <Clock size={14} aria-hidden="true" />
                <span>Data Structures &amp; Algorithms</span>
                <span className="preview__activity-score">91/100</span>
              </div>
              <div className="preview__activity-item">
                <Clock size={14} aria-hidden="true" />
                <span>Behavioral Round — STAR Method</span>
                <span className="preview__activity-score">76/100</span>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default HeroSection;
