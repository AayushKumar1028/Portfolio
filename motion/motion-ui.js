/* Motion (mini) — small state feedback on every tier.
 *
 * Four effects, all on transform/opacity only and all shorter than 420 ms:
 *
 * 1. Press. [data-press] buttons and links dip to 0.96 on pointerdown and
 *    ease back on release — controls feel like controls, with or without a
 *    CSS hover state.
 * 2. Menu. When src/app.js opens the mobile menu (ui:menu), its links rise
 *    into place one after another.
 * 3. Theme. The toggle spins half a turn when the palette flips (ui:theme).
 * 4. Copy. A copied email address gives the button a quick scale pop
 *    (ui:copy).
 *
 * Only the small motion/mini build is requested (animate, animateSequence).
 * Everything here is additive: without it, the CSS :active states still
 * respond and the menu still opens and closes.
 */

import { defineModule } from "./module.js";

async function start(ctx) {
  const { animate } = await ctx.loader.vendor("motion-mini");
  const { DURATION, EASE, STAGGER } = ctx.tokens;
  const ease = EASE.out.points;
  const fast = DURATION.fast / 1000;
  const base = DURATION.base / 1000;
  const offs = [];

  /* 1. Press feedback (event delegation, so swapped pages keep working). */
  let pressed = null;
  offs.push(
    ctx.on(document, "pointerdown", (event) => {
      if (event.button > 0) return;
      const target = event.target.closest?.("[data-press]");
      if (!target || pressed === target) return;
      pressed = target;
      animate(target, { scale: [1, 0.96] }, { duration: fast, ease });
    })
  );
  const release = () => {
    if (!pressed) return;
    const target = pressed;
    pressed = null;
    if (target.isConnected) animate(target, { scale: [0.96, 1] }, { duration: base, ease });
  };
  offs.push(ctx.on(window, "pointerup", release));
  offs.push(ctx.on(window, "pointercancel", release));

  /* 2. Mobile menu links rise in with a tight stagger. */
  offs.push(
    ctx.on(document, "ui:menu", (event) => {
      if (!event.detail?.open) return;
      const links = document.querySelectorAll("[data-nav] a");
      if (!links.length) return;
      animate(
        links,
        { y: [10, 0], opacity: [0, 1] },
        { duration: base, delay: (index) => index * (STAGGER.tight / 1000), ease }
      );
    })
  );

  /* 3. Theme toggle feedback. */
  offs.push(
    ctx.on(document, "ui:theme", () => {
      const button = document.querySelector("[data-theme-toggle]");
      if (!button) return;
      animate(button, { rotate: ["0deg", "180deg"], scale: [1, 0.9] }, { duration: base, ease });
    })
  );

  /* 4. Copy confirmation pop. */
  offs.push(
    ctx.on(document, "ui:copy", (event) => {
      if (!event.detail?.copied) return;
      const button = document.querySelector("[data-copy-email]");
      if (button) animate(button, { scale: [1, 1.05, 1] }, { duration: base, ease });
    })
  );

  return {
    destroy() {
      offs.forEach((off) => off());
      pressed = null;
    },
  };
}

const mod = defineModule(start);

/** Standard module contract (motion/index.js calls these). */
export const init = mod.init;
export const destroy = mod.destroy;
