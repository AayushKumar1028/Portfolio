# Motion layer

Everything that moves lives here, and nothing here blocks the first paint. `src/app.js` imports
`motion/index.js` only after the page has loaded and the browser is idle. The controller picks a device
tier, loads each module when its trigger fires, and tears everything down when the visitor asks for
reduced motion or when Barba swaps the page.

```
motion/
├── index.js            controller: MOTION_CONFIG (flags, tiers, budgets, triggers), restart(), destroy()
├── tokens.js           DURATION, EASE, STAGGER, DISTANCE, SPRING — mirrored by styles.css
├── device.js           tier detection and prefers-reduced-motion
├── loader.js           dynamic import() cache for modules and vendor chunks
├── module.js           defineModule(start) — shared init() / destroy() lifecycle
├── motion-ui.js        Motion mini   → motion/vendor/motion-mini.js
├── motion-filters.js   Motion full   → motion/vendor/motion.js
├── gsap-sections.js    GSAP         → motion/vendor/gsap.js
├── three-orrery.js     Three.js     → motion/vendor/three.js
├── lenis-scroll.js     Lenis        → motion/vendor/lenis.js
├── barba-router.js     Barba.js     → motion/vendor/barba.js
└── vendor/             prebuilt chunks + manifest.json + LICENSES.md
```

## Modules

| Key | `enabled` | Tier | Trigger | Vendor chunk (gzip) | Job |
| --- | --- | --- | --- | --- | --- |
| `motionUi` | yes | low | idle 700 ms | `motion-mini` (5.4 kB) | press feedback on `[data-press]`, menu links, theme toggle pop, copy confirmation pop |
| `motionFilters` | yes | mid | idle 900 ms | `motion` (46.5 kB) | installs `window.__portfolioFilter` so `applyWorkFilter()` runs inside Motion's `animateLayout()`; spring hover lifts on `[data-spring]` |
| `gsapSections` | yes | mid | near `[data-reveal]` | `gsap` (45.2 kB) | reveals below-fold `[data-reveal]` blocks, scrubbed parallax on `[data-parallax]` (desktop only) |
| `threeOrrery` | yes | mid | idle 1000 ms | `three` (136.8 kB) | the hero orrery: drag to tilt, click a body to read its orbit; keeps the poster when WebGL is unavailable |
| `lenisScroll` | yes | mid | idle 800 ms | `lenis` (5.1 kB) | smooth wheel scrolling for fine pointers, anchor offset −64 px; skipped on touch-only devices |
| `barbaRouter` | yes | mid | idle 1200 ms | `barba` (10.4 kB) | view transitions between `/` and `/work/<slug>`; restarts the other modules after each swap |

Gzip budgets in `MOTION_CONFIG.budget`: low 28 kB, mid 320 kB, high 340 kB, single chunk 150 kB.
`npm test` adds up the shared controller files, each module wrapper and its vendor chunk(s) per tier and
fails when a budget, a manifest hash, or a required chunk in `package-deploy.mjs` drifts. Measured totals:
low ≈ 16 kB gzip, mid ≈ 272 kB gzip.

## Tiers

`device.js` decides how much motion a device is offered — never whether content is available.

- **low** — touch-only devices, windows under 900 px, save-data, 2G/3G, ≤ 2 cores or ≤ 2 GB memory.
  Gets Motion mini only. Reveals, Lenis, the Three.js orrery and Barba stay off; the poster SVG, native
  scrolling, ordinary links and full-page navigation are the experience. The interactive 2D previews in
  `src/previews.js` are not part of this layer and still run.
- **mid** — desktop or laptop window (≥ 900 px), fine pointer, 4+ cores, 4+ GB memory, fast network.
  Adds Motion full, GSAP, Three.js, Lenis and Barba.
- **high** — wide window (≥ 1024 px), fine pointer, 8+ cores, 8+ GB memory. Same modules as mid, with
  more headroom for the orrery's render loop.

When `prefers-reduced-motion: reduce` is set, the controller starts nothing (`data-motion="reduced"`), or
destroys every running module if the preference flips while the page is open. Module CSS transitions are
also neutralised in `styles.css`.

## Fallbacks

- **Three.js orrery** — the stage starts with an inline SVG poster (`data-state="poster"`). The module
  sets `data-state="live"` after its first frame; only then does CSS cross-fade the canvas over the poster.
  No WebGL, a missing chunk, low tier, phones and reduced motion all keep the poster.
- **GSAP** — only elements whose top is below the fold are hidden, so content already on screen (deep
  links, back/forward) can never be left invisible. `clearProps` restores the inline transform after each
  reveal.
- **Filters** — the filter logic lives in `src/app.js` and toggles the `hidden` attribute. Motion only
  wraps that update in `animateLayout()` when loaded; if the module is absent or throws, the filter
  applies instantly.
- **Lenis** — anchored and native scroll always work; Lenis only interpolates wheel scrolling.
- **Barba** — links are normal `<a href>` links. If the chunk fails, navigation is a full page load.
  Links to other origins, `mailto:`, `tel:`, hash-only links, new tabs, downloads, asset files and any
  link inside `[data-barba-prevent]` (header/footer cross-page hash links, "All work") are left to the
  browser. After a swap, Barba copies `<title>`, description, canonical and social tags, focuses `<main>`,
  scrolls to the top, dispatches `app:content` (previews and GitHub figures re-mount) and calls
  `ctx.restart("barbaRouter")` so GSAP, Lenis and the orrery rebuild for the new page.

## Barba markup contract

Every page wraps its header, main and footer in:

```html
<div data-barba="wrapper">
  <div data-barba="container" data-barba-namespace="home|case" id="page">
    <header/> <main id="main" tabindex="-1"/> <footer/>
  </div>
</div>
<script type="module" src="src/app.js"></script>
```

The script tag sits outside the container, so it runs once per document. Core behaviour in
`src/app.js` uses document-level delegation and survives every swap; `src/previews.js` unmounts on
`app:leave` and re-mounts on `app:content`.

## QA switches

| Query | Effect |
| --- | --- |
| `?motion=off` | disables the whole layer (`data-motion="off"`), previews and core UI keep working |
| `?motionTier=low` / `mid` / `high` | forces a device tier |
| `?motionModules=key,key` | starts the listed modules immediately (for example `motionFilters`) |

`window.__portfolioMotion.state()` returns `{ mode, tier, reducedMotion, modules, errors }`.
`window.__portfolioMotion.destroy()` stops everything and removes every listener.

## Adding or removing a library

1. Add or remove the package in `package.json` (`devDependencies`), and its entry in
   `scripts/vendor-motion.mjs` (re-export only the names the module imports, so esbuild tree-shakes the
   rest).
2. Run `npm install && npm run vendor:motion` — chunks and `motion/vendor/manifest.json` are rewritten;
   stale chunks are deleted.
3. Add or remove the module file (exporting `init` and `destroy` through `defineModule`) and its entry in
   `MOTION_CONFIG.modules` (`enabled`, `minTier`, `chunk`, `vendor`, `trigger`).
4. Update the module lists in `scripts/package-deploy.mjs`, `motion/vendor/LICENSES.md` and the tests if
   needed, then run `npm test`.

## Licences

See `vendor/LICENSES.md`: Motion (MIT), GSAP (Standard "No Charge" licence, includes ScrollTrigger),
Three.js (MIT), Lenis (MIT), Barba.js (MIT).
