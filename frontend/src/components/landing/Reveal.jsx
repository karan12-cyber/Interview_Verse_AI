import { useEffect, useRef, useState } from 'react';

function Reveal({ as: Element = 'div', className = '', delay = 0, children }) {
  const elementRef = useRef(null);
  const [isVisible, setIsVisible] = useState(() => (
    typeof window === 'undefined'
    || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    || !('IntersectionObserver' in window)
  ));

  useEffect(() => {
    const element = elementRef.current;
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      return undefined;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setIsVisible(true);
        observer.disconnect();
      }
    }, { threshold: 0.12, rootMargin: '0px 0px -32px 0px' });

    if (element) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const classes = ['reveal', isVisible && 'reveal--visible', className].filter(Boolean).join(' ');

  return (
    <Element
      ref={elementRef}
      className={classes}
      style={{ '--reveal-delay': `${delay}ms` }}
    >
      {children}
    </Element>
  );
}

export default Reveal;
