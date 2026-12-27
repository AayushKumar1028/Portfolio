/* GSAP + ScrollTrigger — scroll-linked reveals and parallax depth.
 *
 * Two effects, both transform/opacity only, both driven by the shared tokens:
 *
 * 1. Reveal. [data-reveal] blocks rise 18 px and fade in as they enter the
 *    lower tenth of the viewport. ScrollTrigger.batch groups whatever enters
 *    in the same frame so rows arrive together, 70 ms apart. Only elements
 *    that are still below the fold are hidden, so nothing already on screen
 *    (deep link, back button, anchor jump) can ever be left invisible, and
 *    clearProps drops the inline transform when the tween ends.
 *
 * 2. Parallax. [data-parallax] elements drift with the scroll between
 *    -amount and +amount of their own height while the section that contains
 *    them crosses the viewport. Used for the hero orrery stage and the large
 *    case-study preview figures on wide screens; the amount comes from the
 *    attribute (0.06 = ±6%). Disabled on windows narrower than 1001 px.
 *
 * Everything is created inside gsap.context(). destroy() calls ctx.revert(),
 * which kills every tween and ScrollTrigger and restores the page.
 */

import { defineModule } from "./module.js";

async function start(ctx) {
  const { gsap, ScrollTrigger } = await ctx.loader.vendor("gsap");
  const { DURATION, EASE, DISTANCE, STAGGER } = ctx.tokens;

  gsap.registerPlugin(ScrollTrigger);

  const fold = window.innerHeight * 0.92;
  const desktop = window.matchMedia("(min-width: 1001px)").matches;

  const scope = gsap.context(() => {
    /* ------------------------------------------------------------ 1. reveal */

    const candidates = [...document.querySelectorAll("[data-reveal]")].filter(
      (element) => element.getBoundingClientRect().top > fold
    );

    if (candidates.length) {
      gsap.set(candidates, { opacity: 0, y: DISTANCE.reveal });

      ScrollTrigger.batch(candidates, {
        start: "top 90%",
        once: true,
        onEnter: (batch) =>
          gsap.to(batch, {
            opacity: 1,
            y: 0,
            duration: DURATION.base / 1000,
            ease: EASE.out.fn, // shared cubic-bezier curve as a GSAP function ease
            stagger: STAGGER.base / 1000,
            overwrite: true,
            clearProps: "opacity,transform",
          }),
      });
    }

    /* ---------------------------------------------------------- 2. parallax */

    if (desktop) {
      document.querySelectorAll("[data-parallax]").forEach((element) => {
        const amount = Math.max(0, Math.min(0.2, parseFloat(element.dataset.parallax) || 0.06));
        if (!amount) return;
        const trigger = element.closest("[data-parallax-scope]") || element;
        gsap.fromTo(
          element,
          { yPercent: -amount * 100 },
          {
            yPercent: amount * 100,
            ease: "none",
            scrollTrigger: {
              trigger,
              start: "top bottom",
              end: "bottom top",
              scrub: 0.35,
              invalidateOnRefresh: true,
            },
          }
        );
      });
    }
  });

  ScrollTrigger.refresh();

  /* The work filters change the page height and move rows in and out of view.
     Recalculate every trigger as soon as the rows land, then once more after
     the FLIP spring settles, so a row that was below the fold still reveals
     when a filter brings it up into the viewport. */
  let settleTimer = 0;
  let settleFrame = 0;
  const refreshAfterFilter = () => {
    window.clearTimeout(settleTimer);
    window.cancelAnimationFrame(settleFrame);
    settleFrame = window.requestAnimationFrame(() => ScrollTrigger.refresh());
    settleTimer = window.setTimeout(() => ScrollTrigger.refresh(), 650);
  };
  ctx.on(document, "app:filter", refreshAfterFilter);

  return {
    destroy() {
      window.clearTimeout(settleTimer);
      window.cancelAnimationFrame(settleFrame);
      scope.revert();
    },
  };
}

const mod = defineModule(start);

/** Standard module contract (motion/index.js calls these). */
export const init = mod.init;
export const destroy = mod.destroy;
