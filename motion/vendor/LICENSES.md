# Vendor licences

The chunks in this folder are built by `scripts/vendor-motion.mjs` from the
npm packages pinned in `package.json` (`devDependencies`). Each library keeps
its own licence; the notices below cover the shipped chunks.

| Chunk | Package | Licence | Notes |
| --- | --- | --- | --- |
| `motion.js` | `motion` 15.0.3 | MIT | Motion (motion.dev), full build: `animate`, `animateLayout` |
| `motion-mini.js` | `motion` 15.0.3 | MIT | Motion mini build: `animate`, `animateSequence` |
| `gsap.js` | `gsap` 3.15.1 | GSAP Standard "No Charge" licence | Includes ScrollTrigger; free for the uses the standard licence allows |
| `three.js` | `three` 0.188.0 | MIT | Tree-shaken: renderer, basic materials, geometry, line helpers |
| `lenis.js` | `lenis` 1.3.19 | MIT | Smooth scroll |
| `barba.js` | `@barba/core` 2.10.3 | MIT | Page transitions |

The libraries are bundled, minified and tree-shaken; the full licence texts
ship with the npm packages in `node_modules/<package>/LICENSE*`.
