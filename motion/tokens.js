/* Motion tokens — the single source of timing and easing for every effect.
 *
 * These values mirror the custom properties at the top of styles.css
 * (--dur-*, --ease-*, --stagger-*, --reveal-*); a test in
 * test/content.test.mjs fails when the two lists drift apart. CSS transitions
 * and JS animations therefore share one scale:
 *
 *   Duration scale (three steps)
 *     fast  180 ms  — press feedback, hovers, small exits, route leave
 *     base  420 ms  — reveals, menu, route enter, spring fallbacks
 *     slow  800 ms  — large one-off settles
 *
 *   Easing curves (three)
 *     out    decelerate into place. The primary curve: entrances and reveals.
 *     inOut  symmetric. Moves between two visible states.
 *     soft   gentle decelerate. Small UI feedback and exits.
 *
 * Each curve is stored in the form each library wants so no module invents its
 * own easing: a CSS string (WAAPI / transitions), a [x1, y1, x2, y2] array
 * (Motion), and a solved function (GSAP accepts function eases).
 */

export const DURATION = {
  fast: 180,
  base: 420,
  slow: 800,
};

export const STAGGER = {
  tight: 45, // menu links, filter chips
  base: 70, // batched reveals
};

export const DISTANCE = {
  reveal: 18,
  revealCompact: 12,
  nudge: 2,
};

/* Motion springs. Stiffness and damping are shared by the filter layout
 * transitions (animateLayout) and the hover lifts in motion-filters.js. */
export const SPRING = {
  snappy: { stiffness: 460, damping: 28, mass: 0.7 },
  soft: { stiffness: 240, damping: 26, mass: 0.9 },
};

/** Convert milliseconds to the seconds that Motion and WAAPI expect. */
export const seconds = (ms) => ms / 1000;

/**
 * Solve a CSS-style cubic-bezier(x1, y1, x2, y2) curve for progress values
 * between 0 and 1. GSAP can use the returned function directly, so a GSAP
 * tween on `EASE.out` plays exactly the curve CSS plays.
 */
export function cubicBezier(x1, y1, x2, y2) {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const sampleDerivativeX = (t) => (3 * ax * t + 2 * bx) * t + cx;

  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;

    /* Newton-Raphson, then bisection when the curve is very flat. */
    let t = x;
    for (let i = 0; i < 8; i += 1) {
      const slope = sampleDerivativeX(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= (sampleX(t) - x) / slope;
    }
    if (t < 0 || t > 1 || Math.abs(sampleX(t) - x) > 1e-4) {
      let low = 0;
      let high = 1;
      t = x;
      for (let i = 0; i < 24; i += 1) {
        const value = sampleX(t);
        if (Math.abs(value - x) < 1e-5) break;
        if (value < x) low = t;
        else high = t;
        t = (low + high) / 2;
      }
    }
    return sampleY(t);
  };
}

const POINTS = {
  out: [0.16, 1, 0.3, 1],
  inOut: [0.65, 0, 0.35, 1],
  soft: [0.33, 1, 0.68, 1],
};

export const EASE = {
  out: {
    css: `cubic-bezier(${POINTS.out.join(", ")})`,
    points: POINTS.out,
    fn: cubicBezier(...POINTS.out),
  },
  inOut: {
    css: `cubic-bezier(${POINTS.inOut.join(", ")})`,
    points: POINTS.inOut,
    fn: cubicBezier(...POINTS.inOut),
  },
  soft: {
    css: `cubic-bezier(${POINTS.soft.join(", ")})`,
    points: POINTS.soft,
    fn: cubicBezier(...POINTS.soft),
  },
};
