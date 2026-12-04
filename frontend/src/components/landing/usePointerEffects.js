import { useEffect } from 'react';

function usePointerEffects(elementRef, {
  tilt = false,
  cursorGlow = false,
  maxTilt = 1.8,
  enabled = true,
} = {}) {
  useEffect(() => {
    const element = elementRef.current;
    if (!element || (!tilt && !cursorGlow) || !enabled) return undefined;

    const pointerQuery = window.matchMedia?.('(hover: hover) and (pointer: fine)');
    const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!pointerQuery?.matches || reducedMotionQuery?.matches) return undefined;

    const resetPointerState = () => {
      element.style.setProperty('--tilt-axis-x', '1');
      element.style.setProperty('--tilt-axis-y', '0');
      element.style.setProperty('--tilt-angle', '0deg');
      element.classList.remove('pointer-active');
    };

    const handlePointerMove = (event) => {
      if (event.pointerType !== 'mouse') return;

      const bounds = element.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;

      const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
      const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));

      if (cursorGlow) {
        element.style.setProperty('--pointer-x', `${x * 100}%`);
        element.style.setProperty('--pointer-y', `${y * 100}%`);
      }

      if (tilt) {
        const tiltX = (0.5 - y) * maxTilt;
        const tiltY = (x - 0.5) * maxTilt;
        const angle = Math.hypot(tiltX, tiltY);

        if (angle > 0) {
          element.style.setProperty('--tilt-axis-x', String(tiltX / angle));
          element.style.setProperty('--tilt-axis-y', String(tiltY / angle));
          element.style.setProperty('--tilt-angle', `${angle}deg`);
        }
      }

      element.classList.add('pointer-active');
    };

    element.addEventListener('pointermove', handlePointerMove, { passive: true });
    element.addEventListener('pointerleave', resetPointerState, { passive: true });
    return () => {
      element.removeEventListener('pointermove', handlePointerMove);
      element.removeEventListener('pointerleave', resetPointerState);
      resetPointerState();
    };
  }, [cursorGlow, elementRef, enabled, maxTilt, tilt]);
}

export default usePointerEffects;
