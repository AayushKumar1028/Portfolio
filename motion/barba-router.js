/* Barba.js — view transitions between the home page and the case studies.
 *
 * Markup contract (every page):
 *   <div data-barba="wrapper">
 *     <div data-barba="container" data-barba-namespace="home|case">
 *       <header/> <main id="main"/> <footer/>
 *     </div>
 *   </div>
 *
 * What happens on a click to work/<slug> (or between case studies)
 *   1. "app:leave" is dispatched, so src/app.js can unmount the interactive
 *      previews before the old container is removed.
 *   2. The old container fades 10 px up (fast, shared "out" curve), Barba
 *      fetches the next HTML, pushes the URL and swaps the container.
 *   3. beforeEnter copies <title>, description, canonical, Open Graph and
 *      Twitter tags from the next page's <head>.
 *   4. afterEnter focuses <main> (tabindex="-1"), scrolls to the top or the
 *      URL hash, dispatches "app:content" so the previews and GitHub figures
 *      re-mount, and restarts every other motion module (GSAP, Lenis, the
 *      orrery) through ctx.restart("barbaRouter"). Barba itself survives.
 *   5. The new container rises 14 px and fades in (base duration).
 *
 * Links left to the browser: other origins, mailto:, hash-only links, new
 * tabs, downloads, anything marked data-barba-prevent, and asset files.
 * Reduced motion and the low tier never start this module (controller gating),
 * so those visitors get ordinary page loads with a static design.
 *
 * Barba also fires beforeEnter/afterEnter once on init() for the page that is
 * already on screen (trigger === "barba"). Those calls are ignored: nothing
 * has changed yet, and restarting the modules there would tear down live
 * previews and build the WebGL orrery twice on the same canvas.
 *
 * destroy() removes the hooks, restores focus bookkeeping and calls
 * barba.destroy().
 */

import { defineModule } from "./module.js";

async function start(ctx) {
  const wrapper = document.querySelector('[data-barba="wrapper"]');
  const container = document.querySelector('[data-barba="container"]');
  if (!wrapper || !container) return null;

  const { barba } = await ctx.loader.vendor("barba");
  const { DURATION, EASE } = ctx.tokens;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  let destroyed = false;

  /* Barba passes page descriptors ({ container, html, namespace, url }), so the
     element to animate is current.container / next.container. */
  const transition = {
    name: "cut",
    sync: false,
    leave: ({ current }) => {
      const element = current?.container;
      if (!element?.animate) return undefined;
      return element
        .animate(
          [
            { opacity: 1, transform: "translateY(0px)" },
            { opacity: 0, transform: "translateY(-10px)" },
          ],
          { duration: reduced.matches ? 1 : DURATION.fast, easing: EASE.out.css, fill: "forwards" }
        )
        .finished.catch(() => {});
    },
    enter: ({ next }) => {
      const element = next?.container;
      if (!element?.animate) return undefined;
      return element
        .animate(
          [
            { opacity: 0, transform: "translateY(14px)" },
            { opacity: 1, transform: "translateY(0px)" },
          ],
          { duration: reduced.matches ? 1 : DURATION.base, easing: EASE.out.css, fill: "backwards" }
        )
        .finished.catch(() => {});
    },
  };

  function copyHead(html) {
    if (!html) return;
    try {
      const next = new DOMParser().parseFromString(html, "text/html");
      if (next.title) document.title = next.title;
      const pairs = [
        ['meta[name="description"]', "content"],
        ['meta[property="og:title"]', "content"],
        ['meta[property="og:description"]', "content"],
        ['meta[property="og:url"]', "content"],
        ['meta[name="twitter:title"]', "content"],
        ['meta[name="twitter:description"]', "content"],
        ['link[rel="canonical"]', "href"],
      ];
      for (const [selector, attribute] of pairs) {
        const value = next.querySelector(selector)?.getAttribute(attribute);
        const live = document.head.querySelector(selector);
        if (value && live) live.setAttribute(attribute, value);
      }
    } catch {
      /* A malformed head is not worth blocking the navigation. */
    }
  }

  /* Barba calls once() for the page that is already on screen when init()
     runs. Its hooks carry trigger === "barba"; real navigations carry the
     clicked link, "popstate" or "barba" only for that first call. */
  const isInitialRun = (data) => data?.trigger === "barba";

  const hooks = {
    before() {
      document.dispatchEvent(new CustomEvent("app:leave"));
    },
    beforeEnter(data) {
      if (isInitialRun(data)) return;
      copyHead(data?.next?.html);
    },
    afterEnter(data) {
      if (isInitialRun(data)) return;
      const next = data?.next?.container;
      const main = next?.querySelector("#main") || document.querySelector("#main");
      if (main) {
        if (!main.hasAttribute("tabindex")) {
          main.setAttribute("tabindex", "-1");
          main.dataset.barbaFocus = "added";
        }
        main.focus({ preventScroll: true });
      }

      /* Back to the top. While Lenis is running, a plain window.scrollTo()
         is overwritten by Lenis's own frame, so ask Lenis directly first. */
      const lenis = ctx.shared.lenis;
      if (typeof lenis?.scrollTo === "function") lenis.scrollTo(0, { immediate: true, force: true });
      window.scrollTo(0, 0);

      document.dispatchEvent(new CustomEvent("app:content", { detail: { container: next } }));

      /* Let Barba finish its own enter bookkeeping, then rebuild the motion
         modules that belong to the new page while keeping this router. */
      window.setTimeout(() => {
        if (!destroyed) ctx.restart("barbaRouter");
      }, 0);
    },
  };

  const prevent = ({ el, href }) => {
    const link = el;
    const raw = link?.getAttribute?.("href") || href || "";
    if (!raw || raw.startsWith("#")) return true;
    if (/^(mailto:|tel:|javascript:)/i.test(raw)) return true;
    if (link?.hasAttribute?.("download")) return true;
    if (link?.closest?.("[data-barba-prevent]")) return true;
    const target = link?.getAttribute?.("target");
    if (target && target !== "_self") return true;

    let url;
    try {
      url = new URL(link?.href || raw, window.location.href);
    } catch {
      return true;
    }
    if (url.origin !== window.location.origin) return true;
    if (/\.(?:zip|pdf|png|jpe?g|webp|svg|mp4|json|xml|txt)$/i.test(url.pathname)) return true;
    /* Same page (including only a hash difference): let the browser scroll. */
    if (url.pathname === window.location.pathname && url.search === window.location.search) return true;
    return false;
  };

  try {
    barba.init({
      debug: false,
      preventRunning: true,
      timeout: 7000,
      prevent,
      transitions: [transition],
    });
  } catch {
    return null;
  }

  for (const [name, handler] of Object.entries(hooks)) barba.hooks[name](handler);

  return {
    destroy() {
      destroyed = true;
      try {
        barba.destroy();
      } catch {
        /* already destroyed */
      }
      document.querySelectorAll('[data-barba="container"]').forEach((node) => {
        if (node.dataset.barbaFocus === "added") {
          node.removeAttribute("tabindex");
          delete node.dataset.barbaFocus;
        }
      });
    },
  };
}

const mod = defineModule(start);

/** Standard module contract (motion/index.js calls these). */
export const init = mod.init;
export const destroy = mod.destroy;
