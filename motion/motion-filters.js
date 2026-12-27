/* Motion (full build) — spring hover lifts and FLIP layout transitions.
 *
 * Two jobs, both on mid tier and up:
 *
 * 1. Work filters. The filter logic itself lives in src/app.js so it works
 *    without this module. When Motion is here, app.js calls the hook below
 *    (window.__portfolioFilter) instead of toggling `hidden` directly, and
 *    Motion's animateLayout() measures every [data-layout] work row before the
 *    DOM change and springs the surviving rows to their new positions.
 *
 * 2. Hover lifts. [data-spring] figures and links rise 4 px on a spring when
 *    a fine pointer enters, and settle back on leave. Touch devices get
 *    nothing here (there is no hover to improve).
 *
 * destroy() removes the hook and every listener. The filter then falls back
 * to its instant show/hide.
 */

import { defineModule } from "./module.js";

async function start(ctx) {
  const list = document.querySelector("[data-work-list]");
  if (!list) return null; // no work list on this page

  const { animate, animateLayout } = await ctx.loader.vendor("motion");
  const { SPRING } = ctx.tokens;
  const spring = { type: "spring", ...SPRING.snappy };

  const flip = (scope, update) => animateLayout(scope, update, spring);
  window.__portfolioFilter = flip;

  const offs = [];
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

  if (finePointer) {
    document.querySelectorAll("[data-spring]").forEach((element) => {
      let control = null;
      offs.push(
        ctx.on(element, "pointerenter", () => {
          control?.stop?.();
          control = animate(element, { y: -4, scale: 1.01 }, spring);
        })
      );
      offs.push(
        ctx.on(element, "pointerleave", () => {
          control?.stop?.();
          control = animate(element, { y: 0, scale: 1 }, spring);
        })
      );
    });
  }

  return {
    destroy() {
      offs.forEach((off) => off());
      if (window.__portfolioFilter === flip) delete window.__portfolioFilter;
    },
  };
}

const mod = defineModule(start);

/** Standard module contract (motion/index.js calls these). */
export const init = mod.init;
export const destroy = mod.destroy;
