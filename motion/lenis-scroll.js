/* Lenis — smooth wheel scrolling for fine pointers.
 *
 * Lenis interpolates the window's own scroll position, so native scrollbars,
 * keyboard scrolling, ScrollTrigger (which listens to window scroll), sticky
 * headers and browser find-in-page keep working. Two guards:
 *
 *   - touch-only devices never start this module (native touch momentum is
 *     better and cheaper);
 *   - when the visitor turns on "reduce motion" the loop stops, and the
 *     controller destroys the module on the next preference change.
 *
 * In-page anchors (#work, #about …) are handed to Lenis with a -64 px offset
 * so the target lands below the sticky header. destroy() calls lenis.destroy(),
 * which removes every listener and cancels its animation frame.
 */

import { defineModule } from "./module.js";

async function start(ctx) {
  if (ctx.device.touchOnly || !ctx.device.finePointer) return null;

  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduced.matches) return null;

  const { Lenis } = await ctx.loader.vendor("lenis");

  const lenis = new Lenis({
    autoRaf: true,
    lerp: 0.11,
    wheelMultiplier: 0.95,
    smoothWheel: true,
    anchors: { offset: -64, duration: 0.9 },
  });

  ctx.shared.lenis = lenis;

  const onPreference = (event) => {
    if (event.matches) lenis.stop();
    else lenis.start();
  };
  reduced.addEventListener("change", onPreference);

  return {
    destroy() {
      reduced.removeEventListener("change", onPreference);
      lenis.destroy();
      if (ctx.shared.lenis === lenis) delete ctx.shared.lenis;
    },
  };
}

const mod = defineModule(start);

/** Standard module contract (motion/index.js calls these). */
export const init = mod.init;
export const destroy = mod.destroy;
