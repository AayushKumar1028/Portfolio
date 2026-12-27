/* Device capability and preference detection.
 *
 * Everything here is a heuristic. It decides how much motion a device is
 * offered — never whether content is available. Static content, the poster
 * art and the CSS fallbacks are always there.
 *
 * Three tiers (motion/index.js maps each module to a minimum tier):
 *
 *   high  wide desktop window (≥ 1024 px), fine pointer, 8+ logical cores,
 *         8+ GB reported memory. Same modules as mid, with more headroom.
 *   mid   desktop or laptop window (≥ 900 px) with a fine pointer, 4+ cores,
 *         4+ GB memory, no data saver, no 2G/3G. Adds Motion full, GSAP,
 *         Three.js, Lenis and Barba.
 *   low   touch-only or small screens, data saver, 2G/3G, ≤ 2 cores or ≤ 2 GB.
 *         Motion mini (press, menu and theme feedback) only. The interactive
 *         2D previews in src/previews.js are outside this layer and still run.
 *
 * Notes on the signals:
 *   - navigator.hardwareConcurrency is capped by browsers (often 4–16).
 *   - navigator.deviceMemory only exists in Chromium; when it is missing the
 *     value is treated as 4 GB (mid), never as low.
 *   - `(hover: none) and (pointer: coarse)` is true on phones and tablets, so
 *     touch-only devices always get the low tier regardless of their specs.
 *   - navigator.connection is Chromium/Android only; missing means "unknown",
 *     which is treated as fast enough.
 */

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/* WebGL is not probed here on purpose. Creating a throw-away context and
 * losing it races with the real context the orrery creates a moment later on
 * some GPU drivers, so motion/three-orrery.js simply tries to create its
 * renderer and keeps the poster when that fails. */

/**
 * @param {"low"|"mid"|"high"|undefined} tierOverride - QA override (?motionTier=…)
 */
export function detectDevice(tierOverride) {
  const nav = typeof navigator !== "undefined" ? navigator : {};
  const connection = nav.connection || {};

  const cores = Number(nav.hardwareConcurrency) || 4;
  const memory = Number(nav.deviceMemory) || 4;
  const saveData = connection.saveData === true;
  const slowNetwork = /(^|-)2g$/.test(connection.effectiveType || "") || connection.effectiveType === "3g";
  const width = window.innerWidth;
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
  const touchOnly = window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  const reducedMotion = prefersReducedMotion();

  let tier = "mid";
  if (saveData || slowNetwork || cores <= 2 || memory <= 2 || touchOnly || !finePointer || width < 900) {
    tier = "low";
  } else if (cores >= 8 && memory >= 8 && width >= 1024) {
    tier = "high";
  }

  if (tierOverride === "low" || tierOverride === "mid" || tierOverride === "high") {
    tier = tierOverride;
  }

  return {
    cores,
    memory,
    width,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    saveData,
    slowNetwork,
    finePointer,
    touchOnly,
    reducedMotion,
    tier,
  };
}

/**
 * Call `handler(reduced)` when the visitor flips "reduce motion" while the page
 * is open. Returns the unsubscribe function.
 */
export function onReducedMotionChange(handler) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const listener = (event) => handler(event.matches);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
}
