/* Motion controller — the one place where every motion module is switched on
 * or off, and the only file that knows the loading order.
 *
 * How it works
 * ------------
 * 1. src/app.js imports this file on idle, after the page is already
 *    interactive. Nothing here blocks first paint.
 * 2. The visitor's device is put in a tier (low / mid / high, see device.js).
 *    Each module declares a minimum tier and a trigger; only modules that
 *    qualify are armed.
 * 3. A trigger decides WHEN a module loads:
 *      immediate  at once
 *      idle       requestIdleCallback after load, with a timeout
 *      near       IntersectionObserver 600 px before a target scrolls in
 *      event      a custom event from src/app.js (ui:theme, ui:copy, ui:menu)
 * 4. Each module exports init(ctx) → { destroy } and destroy(). The controller
 *    calls destroy() when "reduce motion" is switched on, when the page is
 *    torn down, and before a re-init, so listeners, observers, animations,
 *    ScrollTriggers, the Lenis loop and the WebGL context are released.
 *
 * What ships, by tier
 * -------------------
 *   low   Motion (mini)      spring-like press feedback and menu/theme micro
 *                            states — phones and small windows
 *   mid   + Motion (full)    spring hover lifts and FLIP layout transitions
 *                            for the work filters
 *         + GSAP ScrollTrigger  scroll-linked reveals and parallax
 *         + Three.js         the interactive orrery in the hero (WebGL)
 *         + Lenis            smooth wheel scrolling on fine pointers
 *         + Barba.js         view transitions between the case studies
 *   high  same as mid with more CPU/memory headroom for the orrery
 *
 * Every module has a static fallback: the poster SVG stays without WebGL,
 * reveals only hide elements the script is about to animate, the filter still
 * works without the FLIP upgrade, and links are ordinary links if Barba never
 * loads. QA switches (query string, see motion/README.md):
 *   ?motion=off                disable the whole layer
 *   ?motionTier=low|mid|high   force a device tier
 *   ?motionModules=a,b         start listed modules early
 */

import { DURATION, EASE, DISTANCE, STAGGER, SPRING } from "./tokens.js";
import { detectDevice, onReducedMotionChange } from "./device.js";
import { createLoader } from "./loader.js";

const TIER_INDEX = { low: 0, mid: 1, high: 2 };

/* ------------------------------------------------------------------ config */

export const MOTION_CONFIG = {
  /* Any other value than "respect" would ignore prefers-reduced-motion. Keep it. */
  respectReducedMotion: true,

  /* Gzip KB budgets for motion code transferred per tier (checked by
     test/content.test.mjs against motion/vendor/manifest.json plus the gzip
     size of the wrapper modules a tier loads). */
  budget: {
    lowGzipKb: 28,
    midGzipKb: 320,
    highGzipKb: 340,
    singleChunkGzipKb: 150,
  },

  /* Feature flags. One entry per module: flip `enabled` to turn a library off.
     `trigger` controls when the module is fetched; `vendor` lists the chunks
     it will request (for the size budget and the manifest test). */
  modules: {
    /* Motion (motion.dev, "motion/mini") — 5.4 kB gz. Press feedback, theme
       icon, copy confirmation and mobile menu links. Small enough for every
       tier, including phones. */
    motionUi: {
      enabled: true,
      minTier: "low",
      chunk: "motion-ui",
      vendor: ["motion-mini"],
      trigger: { type: "idle", timeout: 700 },
      role: "Motion mini — press, menu and theme feedback (all tiers).",
    },

    /* Motion (motion.dev, full build) — 46.5 kB gz. Spring hover lifts and
       FLIP layout transitions (animateLayout) for the work filters. The
       filter itself still works without this module; only the animation is
       an upgrade (see src/app.js → applyWorkFilter). */
    motionFilters: {
      enabled: true,
      minTier: "mid",
      chunk: "motion-filters",
      vendor: ["motion"],
      trigger: { type: "idle", timeout: 900 },
      role: "Motion — spring hover lifts and filter layout transitions.",
    },

    /* GSAP + ScrollTrigger — 45.2 kB gz. Scroll-linked reveals for
       [data-reveal] blocks and restrained parallax for [data-parallax]. Only
       elements below the fold are hidden, so nothing can stick invisible. */
    gsapSections: {
      enabled: true,
      minTier: "mid",
      chunk: "gsap-sections",
      vendor: ["gsap"],
      trigger: { type: "near", selector: "[data-reveal]" },
      role: "GSAP + ScrollTrigger — scroll reveals and parallax depth.",
    },

    /* Three.js — 136.8 kB gz. The interactive hero orrery: drag to tilt,
       click a body for its data. Starts on idle; the poster SVG stays if
       WebGL or the chunk is missing, on phones/reduced motion/low tier. */
    threeOrrery: {
      enabled: true,
      minTier: "mid",
      chunk: "three-orrery",
      vendor: ["three"],
      trigger: { type: "idle", timeout: 1000 },
      role: "Three.js — interactive orrery hero (desktop / laptop).",
    },

    /* Lenis — 5.1 kB gz. Smooth wheel scrolling with native anchor offsets.
       Skipped on touch-only devices (native touch scrolling is better) and
       stopped when reduce motion is on. */
    lenisScroll: {
      enabled: true,
      minTier: "mid",
      chunk: "lenis-scroll",
      vendor: ["lenis"],
      trigger: { type: "idle", timeout: 800 },
      role: "Lenis — smooth wheel scrolling on fine pointers.",
    },

    /* Barba.js — 10.4 kB gz. View transitions between the home page and the
       dedicated case studies (work/<slug>). Links stay ordinary links if
       this never loads; reduce motion / low tier get full page loads. */
    barbaRouter: {
      enabled: true,
      minTier: "mid",
      chunk: "barba-router",
      vendor: ["barba"],
      trigger: { type: "idle", timeout: 1200 },
      role: "Barba.js — view transitions for project case studies.",
    },
  },
};

/* ------------------------------------------------------------- controller */

function qualifies(flag, device) {
  if (!flag.enabled) return false;
  if (TIER_INDEX[device.tier] < TIER_INDEX[flag.minTier]) return false;
  /* Capability gates such as WebGL are checked by the module itself (for
     example three-orrery.js keeps the poster when no context can be made),
     so they never depend on a throw-away probe context here. */
  return true;
}

/**
 * Start the motion layer. Returns a controller:
 *   controller.state()    → { mode, tier, reducedMotion, modules, errors }
 *   controller.start(key) → load one enabled module now (returns a Promise)
 *   controller.restart(k) → restart every module except k (used after a
 *                           Barba page swap so the router survives the swap)
 *   controller.destroy()  → destroy every module and remove every listener
 */
export function initMotion(options = {}) {
  if (typeof window === "undefined" || typeof document === "undefined") return null;

  /* Only one controller at a time. */
  window.__portfolioMotion?.destroy?.();

  const root = document.documentElement;
  const params = new URLSearchParams(window.location.search);
  const errors = [];

  const noopController = (mode) => {
    const controller = {
      config: MOTION_CONFIG,
      state: () => ({ mode, tier: null, reducedMotion: null, modules: {}, errors: [] }),
      start: () => Promise.resolve(false),
      restart: () => {},
      destroy() {
        delete root.dataset.motion;
        delete root.dataset.motionTier;
        if (window.__portfolioMotion === controller) delete window.__portfolioMotion;
      },
    };
    return controller;
  };

  if (params.get("motion") === "off" || options.enabled === false) {
    root.dataset.motion = "off";
    delete root.dataset.motionTier;
    const controller = noopController("off");
    window.__portfolioMotion = controller;
    return controller;
  }

  const device = detectDevice(params.get("motionTier") || options.tier);
  root.dataset.motionTier = device.tier;

  const loader = createLoader((specifier, error) => {
    errors.push({ specifier, message: String(error?.message || error) });
  });

  const entries = new Map();
  for (const [key, flag] of Object.entries(MOTION_CONFIG.modules)) {
    entries.set(key, { flag, status: "off", instance: null, stopTrigger: null });
  }

  let destroyed = false;
  let stopMedia = null;

  const controller = {
    config: MOTION_CONFIG,
    state() {
      return {
        mode: root.dataset.motion || "off",
        tier: device.tier,
        reducedMotion: ctx.reducedMotion,
        modules: Object.fromEntries(
          [...entries].map(([key, entry]) => [
            key,
            {
              status: entry.status,
              active: Boolean(entry.instance),
              enabled: qualifies(entry.flag, device),
              minTier: entry.flag.minTier,
            },
          ])
        ),
        errors: [...errors],
      };
    },
    start: (key) => startModule(key),
    restart(keepKey) {
      if (destroyed) return;
      for (const [key, entry] of entries) {
        if (key === keepKey && entry.instance) continue;
        entry.stopTrigger?.();
        entry.stopTrigger = null;
        if (entry.instance) {
          try {
            entry.instance.destroy?.();
          } catch (error) {
            errors.push({ module: entry.flag.chunk, phase: "destroy", message: String(error?.message || error) });
          }
          entry.instance = null;
        }
        entry.status = "off";
      }
      armAll(keepKey);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      stopMedia?.();
      stopMedia = null;
      shutdownModules();
      delete root.dataset.motion;
      delete root.dataset.motionTier;
      if (window.__portfolioMotion === controller) delete window.__portfolioMotion;
    },
  };

  const ctx = {
    config: MOTION_CONFIG,
    tokens: { DURATION, EASE, DISTANCE, STAGGER, SPRING },
    device,
    tier: device.tier,
    reducedMotion: false,
    loader,
    /* Modules can leave a small API here for others. */
    shared: {},
    /** addEventListener that returns its own remove function. Each module gets
     *  an instance-scoped copy of ctx.on (see startModule) so that destroying
     *  its handle also removes every listener it registered. */
    on(target, type, handler, listenerOptions) {
      target.addEventListener(type, handler, listenerOptions);
      return () => target.removeEventListener(type, handler, listenerOptions);
    },
    restart: (keepKey) => controller.restart(keepKey),
  };

  async function startModule(key) {
    const entry = entries.get(key);
    if (!entry || destroyed) return false;
    if (entry.status === "ready") return true;
    if (entry.status === "loading") return false;
    if (!qualifies(entry.flag, device)) return false;

    entry.status = "loading";
    const flag = entry.flag;

    try {
      const mod = await loader.module(flag.chunk);
      if (destroyed) return false;
      if (typeof mod.init !== "function") throw new Error(`${flag.chunk}.js has no init()`);

      /* Per-instance listeners: handle.destroy() releases them, so a module
         torn down on its own never depends on the controller's shutdown. */
      const own = new Set();
      const moduleCtx = {
        ...ctx,
        on(target, type, handler, listenerOptions) {
          target.addEventListener(type, handler, listenerOptions);
          const off = () => target.removeEventListener(type, handler, listenerOptions);
          own.add(off);
          return off;
        },
      };
      const releaseListeners = () => {
        for (const off of own) {
          try {
            off();
          } catch {
            /* already removed */
          }
        }
        own.clear();
      };

      const instance = await mod.init(moduleCtx);
      if (destroyed) {
        instance?.destroy?.();
        releaseListeners();
        return false;
      }

      entry.instance = instance
        ? {
            destroy() {
              try {
                instance.destroy?.();
              } finally {
                releaseListeners();
              }
            },
          }
        : null;
      /* "skipped" = init() returned null on purpose (no filters on this page,
         touch device, no WebGL, ...). The fallback is what shows; nothing
         failed. */
      entry.status = instance ? "ready" : "skipped";
      document.dispatchEvent(
        new CustomEvent("motion:module", { detail: { key, active: Boolean(instance) } })
      );
      return Boolean(instance);
    } catch (error) {
      entry.status = "failed";
      /* The loader already records failed chunk imports; keep one entry each. */
      const message = String(error?.message || error);
      if (!errors.some((item) => item.message === message)) errors.push({ module: key, message });
      return false;
    }
  }

  function armTrigger(key) {
    const entry = entries.get(key);
    if (!entry || !qualifies(entry.flag, device)) return;
    if (entry.instance || entry.status === "loading") return;

    entry.status = "pending";
    const trigger = entry.flag.trigger || { type: "immediate" };

    if (trigger.type === "idle") {
      const run = () => {
        entry.stopTrigger = null;
        startModule(key);
      };
      if ("requestIdleCallback" in window) {
        const id = window.requestIdleCallback(run, { timeout: trigger.timeout ?? 800 });
        entry.stopTrigger = () => window.cancelIdleCallback(id);
      } else {
        const id = window.setTimeout(run, trigger.timeout ?? 350);
        entry.stopTrigger = () => window.clearTimeout(id);
      }
      return;
    }

    if (trigger.type === "event") {
      const offs = trigger.events.map((name) => {
        const handler = () => {
          offs.forEach((off) => off());
          entry.stopTrigger = null;
          startModule(key);
        };
        document.addEventListener(name, handler);
        return () => document.removeEventListener(name, handler);
      });
      entry.stopTrigger = () => offs.forEach((off) => off());
      return;
    }

    if (trigger.type === "near" && "IntersectionObserver" in window) {
      const targets = [...document.querySelectorAll(trigger.selector)];
      if (!targets.length) {
        entry.status = "off";
        return;
      }
      const observer = new IntersectionObserver(
        (records) => {
          if (!records.some((record) => record.isIntersecting)) return;
          observer.disconnect();
          entry.stopTrigger = null;
          startModule(key);
        },
        { rootMargin: trigger.rootMargin ?? "0px 0px 600px 0px", threshold: 0 }
      );
      targets.forEach((target) => observer.observe(target));
      entry.stopTrigger = () => observer.disconnect();
      return;
    }

    if (trigger.type === "manual") return;

    /* immediate, or a browser without IntersectionObserver */
    startModule(key);
  }

  function armAll(keepKey = null) {
    if (destroyed) return;
    root.dataset.motion = "on";
    for (const key of entries.keys()) {
      if (key === keepKey && entries.get(key).instance) continue;
      armTrigger(key);
    }
    /* QA: force-start enabled modules that are waiting for an event or a
       manual call, e.g. ?motionModules=motionFilters */
    const forced = (params.get("motionModules") || "").split(",").filter(Boolean);
    for (const key of forced) {
      if (entries.has(key) && key !== keepKey) {
        entries.get(key).stopTrigger?.();
        entries.get(key).stopTrigger = null;
        startModule(key);
      }
    }
  }

  function shutdownModules() {
    for (const entry of entries.values()) {
      entry.stopTrigger?.();
      entry.stopTrigger = null;
      if (entry.instance) {
        try {
          entry.instance.destroy?.();
        } catch (error) {
          errors.push({ module: entry.flag.chunk, phase: "destroy", message: String(error?.message || error) });
        }
        entry.instance = null;
      }
      entry.status = "off";
    }
  }

  /* Respect the visitor's system setting — at load and if it changes live. */
  const initiallyReduced = MOTION_CONFIG.respectReducedMotion && device.reducedMotion;
  ctx.reducedMotion = initiallyReduced;
  if (initiallyReduced) {
    root.dataset.motion = "reduced";
  } else {
    armAll();
  }

  stopMedia = onReducedMotionChange((matches) => {
    if (destroyed) return;
    const reduce = MOTION_CONFIG.respectReducedMotion && matches;
    ctx.reducedMotion = reduce;
    if (reduce) {
      shutdownModules();
      root.dataset.motion = "reduced";
    } else {
      root.dataset.motion = "on";
      armAll();
    }
  });

  window.__portfolioMotion = controller;
  return controller;
}

export { DURATION, EASE, DISTANCE, STAGGER, SPRING };
