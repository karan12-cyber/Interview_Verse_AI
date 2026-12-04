import { createContext, useContext, useEffect, useRef } from 'react';
import { animate, motion, useInView, useReducedMotion } from 'framer-motion';
import usePointerEffects from './usePointerEffects';

const RevealContext = createContext({ isVisible: true, reduceMotion: true });

const REVEAL_OFFSETS = {
  up: { x: 0, y: 14 },
  bottom: { x: 0, y: 20 },
  left: { x: -14, y: 0 },
  right: { x: 14, y: 0 },
};

function Reveal({
  as = 'div',
  className = '',
  delay = 0,
  hoverY = 0,
  direction = 'up',
  tilt = false,
  cursorGlow = false,
  maxTilt = 1.8,
  children,
}) {
  const elementRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = prefersReducedMotion === true;
  const supportsIntersectionObserver = typeof IntersectionObserver !== 'undefined';
  const enteredViewport = useInView(elementRef, {
    once: true,
    amount: 0.12,
    margin: '0px 0px -32px 0px',
  });
  const isVisible = reduceMotion || !supportsIntersectionObserver || enteredViewport;
  const initialOffset = REVEAL_OFFSETS[direction] ?? REVEAL_OFFSETS.up;
  const MotionElement = motion[as] ?? motion.div;
  const classes = [
    'reveal',
    isVisible && 'reveal--visible',
    tilt && 'pointer-tilt',
    cursorGlow && 'cursor-glow',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  usePointerEffects(elementRef, {
    tilt,
    cursorGlow,
    maxTilt,
    enabled: !reduceMotion,
  });

  return (
    <RevealContext.Provider value={{ isVisible, reduceMotion }}>
      <MotionElement
        ref={elementRef}
        className={classes}
        initial={reduceMotion ? false : { opacity: 0, ...initialOffset }}
        animate={isVisible ? { opacity: 1, x: 0, y: 0 } : { opacity: 0, ...initialOffset }}
        transition={{
          duration: reduceMotion ? 0 : 0.56,
          ease: [0.2, 0.65, 0.3, 1],
          delay: reduceMotion ? 0 : delay / 1000,
        }}
        whileHover={!reduceMotion && hoverY
          ? { y: hoverY, transition: { duration: 0.24, ease: [0.2, 0.65, 0.3, 1] } }
          : undefined}
      >
        {children}
      </MotionElement>
    </RevealContext.Provider>
  );
}

function AnimatedMetric({ as = 'span', className = '', value }) {
  const { isVisible, reduceMotion } = useContext(RevealContext);
  const metricRef = useRef(null);
  const match = String(value).match(/^([^\d]*)(\d+(?:\.\d+)?)(.*)$/);
  const hasMetric = match !== null;
  const target = match ? Number(match[2]) : null;
  const decimals = match?.[2].split('.')[1]?.length ?? 0;
  const prefix = match?.[1] ?? '';
  const suffix = match?.[3] ?? '';

  useEffect(() => {
    if (!hasMetric || target === null || !isVisible || reduceMotion) return undefined;

    const animation = animate(0, target, {
      duration: 0.72,
      ease: 'easeOut',
      onUpdate: (nextValue) => {
        if (metricRef.current) {
          const displayedNumber = decimals > 0
            ? nextValue.toFixed(decimals)
            : Math.round(nextValue);
          metricRef.current.textContent = `${prefix}${displayedNumber}${suffix}`;
        }
      },
    });

    return () => animation.stop();
  }, [decimals, hasMetric, isVisible, prefix, reduceMotion, suffix, target]);

  const displayedNumber = reduceMotion ? target : 0;
  const displayedValue = !hasMetric
    ? value
    : `${prefix}${displayedNumber?.toFixed(decimals) ?? '0'}${suffix}`;
  const MotionElement = motion[as] ?? motion.span;

  return (
    <MotionElement ref={metricRef} className={className} aria-label={String(value)}>
      {displayedValue}
    </MotionElement>
  );
}

export { AnimatedMetric };
export default Reveal;
