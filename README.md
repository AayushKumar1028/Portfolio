# Portfolio — Aayush Kumar

A portfolio for Aayush Kumar, a high-school developer in Brampton, Canada. The home page is a dark,
high-contrast editorial page with one accent colour, interactive project previews and four dedicated
case studies. It replaces the earlier cream-and-serif single page.

**Stack:** semantic HTML5 · one hand-written stylesheet · small vanilla ES modules plus a pre-paint theme
script · self-hosted Space Grotesk and JetBrains Mono · the public GitHub API as an optional enhancement ·
a lazy motion layer (`motion/`) whose libraries sit in prebuilt, checked-in vendor chunks. No framework, no
runtime npm dependencies, no trackers, no cookies.

---

## What is on the site

| Page | Content |
| --- | --- |
| `/` | Hero with a live Three.js orrery (static SVG poster fallback), GitHub signal strip, featured work with four interactive previews and category filters, EGG//DROP build photos, repository ledger, about + experience ledger, stack + language share bar, accent contact band with mailto form, colophon |
| `/work/gramchat` | GramChat case study: what it does, platforms, privacy, build commands, interactive shell preview |
| `/work/proxima-ai` | Proxima-AI case study: features, web and desktop modes, run notes, route/workbench preview |
| `/work/orrery` | Orrery (`Solar-System-Simulator`) case study: six systems, orbital model, controls, 2D canvas preview |
| `/work/first-person-shooter` | First-Person-Shooter case study: gameplay, shell, art pipeline, build steps, raycast preview |

Every preview is built from the project's README and is labelled as a preview — none of them pretends to be
a screenshot. EGG//DROP uses two real build photos from its repository. All facts come from the public GitHub
API (checked 26 December 2026) and the repository READMEs. There are no unfinished placeholder notes in
the UI: missing facts are simply not shown.

The old `/projects` and `/about` URLs still work: `projects.html` and `about.html` are tiny `noindex`
meta-refresh redirects to `#work` and `#about`.

---

## Project layout

```
.
├── index.html                  # home page
├── work/
│   ├── gramchat.html           # case studies (clean URLs via .htaccess / vercel.json / serve.mjs)
│   ├── proxima-ai.html
│   ├── orrery.html
│   └── first-person-shooter.html
├── projects.html               # legacy /projects → #work redirect
├── about.html                  # legacy /about → #about redirect
├── 404.html                    # styled not-found page (noindex)
├── styles.css                  # hand-written stylesheet: tokens, components, previews, responsive rules
├── src/
│   ├── theme.js                # runs before paint: adds the js class, applies a saved light theme
│   ├── site.js                 # SITE facts, theme key, GitHub snapshot values
│   ├── github.js               # GitHub API client, session cache, summary
│   ├── format.js               # date formatting (UTC)
│   ├── previews.js             # the four interactive previews (DOM, 2D canvas, raycaster)
│   └── app.js                  # theme, menu, copy, form, filters, GitHub figures, Barba swaps; lazy-imports motion/
├── motion/                     # lazy motion layer — see motion/README.md
│   ├── index.js                # MOTION_CONFIG: flags, tiers, budgets, triggers, restart/destroy
│   ├── tokens.js               # timing, easing and spring tokens (mirror styles.css)
│   ├── device.js               # tier detection and reduced-motion
│   ├── loader.js               # dynamic import() helper
│   ├── module.js               # defineModule(): shared init()/destroy() lifecycle wrapper
│   ├── motion-ui.js            # Motion mini: press, menu, theme and copy feedback (all tiers)
│   ├── motion-filters.js       # Motion full: spring hover lifts + FLIP filter transitions (mid+)
│   ├── gsap-sections.js        # GSAP ScrollTrigger: reveals + parallax (mid+)
│   ├── three-orrery.js         # Three.js: interactive hero orrery (mid+, WebGL)
│   ├── lenis-scroll.js         # Lenis: smooth wheel scrolling (mid+, fine pointer)
│   ├── barba-router.js         # Barba.js: case-study view transitions (mid+)
│   └── vendor/                 # prebuilt chunks + manifest.json (sizes, hashes) + LICENSES.md
├── static/
│   ├── favicon.svg
│   ├── og-image.png
│   ├── fonts/                  # Space Grotesk + JetBrains Mono woff2 + OFL texts
│   └── work/                   # EGG//DROP build photos (from Tech-Website)
├── scripts/
│   ├── csp.mjs                 # single source of truth for the Content Security Policy
│   ├── serve.mjs               # zero-dependency preview server for dist/ (clean URLs, CSP)
│   ├── vendor-motion.mjs       # esbuild → motion/vendor/*.js + manifest.json
│   ├── verify-deploy.mjs       # post-deploy checks (pages, case studies, assets, sitemap, redirects)
│   ├── package-deploy.mjs      # validates dist/ completeness and writes portfolio-upload.zip
│   └── zip.mjs                 # tiny ZIP writer/reader used by package-deploy and the tests
├── test/content.test.mjs       # Node test runner content + motion-layer checks
├── build.js                    # copies pages with __SITE_URL__ / __SITE_BASE__, writes robots/sitemap/.htaccess
├── vercel.json                 # clean URLs, headers, CSP for Vercel
└── .htaccess                   # generated counterpart for cPanel / Apache (base /portfolio)
```

---

## Design

- **Palette:** near-black `#08090b`, warm off-white ink `#f4f1ea`, one accent — signal orange `#ff5a1c`.
  A light theme (`#f2efe9`, deeper orange `#c93c06`) is a click away and saved in `localStorage`
  (`aayush:theme`); dark is the default and no flash occurs on load.
- **Type:** Space Grotesk (display and body) and JetBrains Mono (labels, tags, code), both self-hosted,
  latin subsets, variable weights.
- **Layout:** asymmetric editorial rows, full-bleed section rules, a single accent contact band, sharp
  corners, no numbered eyebrows, no repeated white cards, no outcome boxes. Every section has a different
  rhythm: split hero, ledger rows, three-column stack index, segmented language ruler.
- **Previews:** `src/previews.js` builds all four from README facts:
  - **GramChat** — window shell with Home / Messages / Reels tabs; Reels shows the hard block.
  - **Proxima-AI** — route pills (`CAD · OPENSCAD`, `CODE · COPILOT`, `RESEARCH · PERPLEXITY`) swap the
    reply and workbench art.
  - **Orrery** — 2D canvas with six real systems, time-compressed periods, click-to-select data readout,
    pause control; pauses off screen and under reduced motion.
  - **First-Person-Shooter** — 2D-canvas grid raycaster: drag or A/D to look, click to fire, 12-round
    magazine with auto reload; pauses off screen and under reduced motion.
- **Filters:** the All / Apps / AI / Simulation / Game / Web chips filter the six work entries. Filtering
  works without any library; on mid tier and up, Motion's `animateLayout()` springs the rows into place.

---

## Motion layer

Everything lives in `motion/` and loads lazily after the page is interactive. Libraries are bundled into
`motion/vendor/` by `npm run vendor:motion` and checked in, so the site deploys with no `node_modules`.

| Module | Library (gzip) | Tier | What it does |
| --- | --- | --- | --- |
| `motion-ui` | Motion mini (5.4 kB) | low+ | press feedback, menu links, theme and copy pops |
| `motion-filters` | Motion full (46.5 kB) | mid+ | spring hover lifts, FLIP filter layout transitions |
| `gsap-sections` | GSAP + ScrollTrigger (45.2 kB) | mid+ | scroll reveals below the fold, parallax drift on the hero copy |
| `three-orrery` | Three.js (136.8 kB) | mid+ | interactive hero orrery (drag to tilt, click a body) |
| `lenis-scroll` | Lenis (5.1 kB) | mid+ | smooth wheel scrolling, native anchor offsets |
| `barba-router` | Barba.js (10.4 kB) | mid+ | transitions between home and case studies |

`prefers-reduced-motion` switches the whole layer off; the low tier loads only Motion mini; touch devices
skip Lenis and the orrery (the poster SVG and 2D previews stay). Every effect has a static fallback: the
poster SVG, ordinary links, a filter that works without FLIP, and reveals that only hide elements the
script is about to animate. Budgets and per-chunk manifests are enforced by `npm test`. See
`motion/README.md` for details and QA query switches (`?motion=off`, `?motionTier=low|mid|high`).

---

## Commands

```bash
npm install                 # devDependencies only (esbuild, vendor libraries)
npm run build               # → dist/ (local: http://127.0.0.1:3000)
npm run serve               # zero-dependency preview server on :3000
npm test                    # content + motion-layer checks (node --test)
npm run verify:deploy -- http://127.0.0.1:3000
npm run deploy:zip          # builds for https://aayushkumar.ca/portfolio + portfolio-upload.zip
npm run vendor:motion       # rebuild motion/vendor/*.js and manifest.json after changing entry lists
npm run build:domain        # subpath build only
```

`npm run deploy:zip` leaves `dist/` built for the subpath; run `npm run build` afterwards to restore the
local root build. The ZIP includes `.htaccess`; upload its contents to `public_html/portfolio/`.

`build.js` resolves the site URL from `VITE_SITE_URL` / `SITE_URL` / `VERCEL_*`, falls back to
`http://127.0.0.1:3000`, and substitutes `__SITE_URL__` and `__SITE_BASE__` in every page. Internal links
are relative (case-study pages use `../`), so the same source works at a domain root and under `/portfolio`.
The legacy redirect pages use `__SITE_BASE__` so they keep working at any depth.

---

## Security, privacy and data

- **CSP** (identical in `scripts/csp.mjs`, `build.js`, `scripts/serve.mjs`, `vercel.json`, `.htaccess`):
  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self';
  connect-src 'self' https://api.github.com; base-uri 'self'; form-action 'self' mailto:; frame-ancestors
  'none'; object-src 'none'`. No inline scripts, inline styles or third-party requests. Three.js materials
  are unlit basic materials so no eval-based shader path is needed.
- **Head:** `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`.
- **GitHub data:** `src/github.js` reads `api.github.com` in the browser, caches for five minutes in
  `sessionStorage`, and falls back to the static snapshot in the HTML (26 December 2026).
- **Contact form:** no server. It opens a pre-filled `mailto:` draft in the visitor's mail app.
- **Fonts:** `static/fonts/OFL-SpaceGrotesk.txt` and `static/fonts/OFL-JetBrainsMono.txt` (SIL OFL 1.1).

---

## Tests

`npm test` runs `test/content.test.mjs` with Node's built-in runner. It checks, without network access:
HTML structure and accessibility basics, local references on every page (resolved relative to nested
folders), clean canonical/Open Graph tokens, no inline styles, unique titles/descriptions, that the four
case studies exist and link back, that every preview mount has a builder, GitHub account consistency,
theme-key consistency and dark default, CSP sync, no unfinished placeholder notes or filler copy, the ZIP writer, motion
token/CSS mirroring, module `init()`/`destroy()` contracts, vendor manifest hashes and gzip budgets, and
that `build.js` and `package-deploy.mjs` ship every page, module and chunk.

Scripts and comments in the repository use ASD-STE100 Simplified Technical English where practical.
