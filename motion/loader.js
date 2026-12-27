/* Dynamic-import helper shared by every motion module.
 *
 * Nothing in /motion imports a library statically. Modules ask for one of two
 * things and the import only happens when the module actually starts:
 *
 *   loader.module("gsap-sections")  → ./gsap-sections.js   (our wrapper)
 *   loader.vendor("gsap")           → ./vendor/gsap.js     (the library chunk)
 *
 * Imports are resolved against this file's URL, so they work unchanged at a
 * domain root and under a subpath such as /portfolio/. A failed import is
 * cached as a rejection and reported once through onError; the caller catches
 * it and keeps the static fallback. A missing vendor chunk therefore disables
 * exactly one effect and breaks nothing else.
 */

export function createLoader(onError) {
  const cache = new Map();

  function load(url) {
    if (!cache.has(url)) {
      const promise = import(url).catch((error) => {
        onError?.(url, error);
        throw error;
      });
      cache.set(url, promise);
    }
    return cache.get(url);
  }

  const relative = (path) => new URL(path, import.meta.url).href;

  return {
    /** A wrapper module in /motion/ (name without the .js). */
    module: (name) => load(relative(`./${name}.js`)),
    /** A library chunk in /motion/vendor/ (name without the .js). */
    vendor: (name) => load(relative(`./vendor/${name}.js`)),
  };
}
