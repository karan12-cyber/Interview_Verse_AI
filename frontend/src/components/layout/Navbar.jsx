import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Menu, X } from 'lucide-react';
import Button from '../common/Button';
import interviewVerseLogo from '../../assets/InterviewVerse AI Logo.png';
import './Navbar.css';

const NAV_LINKS = [
  { label: 'Home', href: '#home' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'About', href: '#about' },
];

function Navbar() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('#home');
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = prefersReducedMotion === true;

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;

    const visibleSections = new Map();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          visibleSections.set(entry.target.id, entry.intersectionRatio);
        } else {
          visibleSections.delete(entry.target.id);
        }
      });

      const activeEntry = [...visibleSections.entries()]
        .sort((first, second) => second[1] - first[1])[0];
      if (activeEntry) setActiveSection(`#${activeEntry[0]}`);
    }, { rootMargin: '-130px 0px -130px 0px', threshold: [0, 0.1, 0.25, 0.5] });

    NAV_LINKS.forEach(({ href }) => {
      const section = document.querySelector(href);
      if (section) observer.observe(section);
    });

    return () => observer.disconnect();
  }, []);

  /* Lock body scroll when mobile menu is open */
  useEffect(() => {
    document.body.style.overflow = isMobileOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isMobileOpen]);

  const closeMobile = () => setIsMobileOpen(false);

  return (
    <header className={`navbar ${isScrolled ? 'navbar--scrolled' : ''}`}>
      <div className="container navbar__inner">
        {/* Brand */}
        <Link to="/" className="navbar__brand" onClick={closeMobile}>
          <img className="navbar__logo" src={interviewVerseLogo} alt="InterviewVerse AI" />
        </Link>

        {/* Desktop Navigation */}
        <nav className="navbar__nav" aria-label="Main navigation">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="navbar__link"
              aria-current={activeSection === link.href ? 'location' : undefined}
            >
              {link.label}
            </a>
          ))}
        </nav>

        {/* Desktop Actions */}
        <div className="navbar__actions">
          <Button variant="ghost" size="sm" to="/login">
            Log In
          </Button>
          <Button variant="primary" size="sm" to="/register" className="btn--shine navbar__get-started">
            <span className="btn__shine-label">Get Started</span>
          </Button>
        </div>

        {/* Mobile Toggle */}
        <button
          type="button"
          className="navbar__toggle"
          onClick={() => setIsMobileOpen(!isMobileOpen)}
          aria-label={isMobileOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={isMobileOpen}
          aria-controls={isMobileOpen ? 'mobile-navigation' : undefined}
        >
          {isMobileOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Mobile Menu */}
      <AnimatePresence initial={false}>
        {isMobileOpen && (
        <motion.div
          key="mobile-navigation"
          className="navbar__mobile"
          id="mobile-navigation"
          initial={reduceMotion ? false : { opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.22, ease: [0.2, 0.65, 0.3, 1] }}
        >
          <nav className="navbar__mobile-nav" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={`navbar__mobile-link${activeSection === link.href ? ' navbar__mobile-link--active' : ''}`}
                aria-current={activeSection === link.href ? 'location' : undefined}
                onClick={closeMobile}
              >
                {link.label}
              </a>
            ))}
          </nav>
          <div className="navbar__mobile-actions">
            <Button variant="outline" size="md" to="/login" onClick={closeMobile}>
              Log In
            </Button>
            <Button variant="primary" size="md" to="/register" onClick={closeMobile} className="btn--shine navbar__get-started">
              <span className="btn__shine-label">Get Started</span>
            </Button>
          </div>
        </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

export default Navbar;
