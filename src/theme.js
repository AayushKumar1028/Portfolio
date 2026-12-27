/* Runs in <head> before first paint.
 *
 * Adds the `js` class that enables JavaScript-only UI (menu button, theme
 * switch), so that without JavaScript the navigation stays visible and the
 * theme button is never shown.
 *
 * The site is dark by default. A saved light choice is applied before first
 * paint so a returning visitor never sees a dark flash.
 *
 * Keep the storage key in sync with SITE.themeKey in src/site.js.
 */
(function () {
  const root = document.documentElement;
  root.classList.add("js");

  try {
    if (localStorage.getItem("aayush:theme") === "light") {
      root.dataset.theme = "light";
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", "#f2efe9");
    }
  } catch (error) {
    /* Storage blocked (for example in private mode): the dark theme is the default. */
  }
})();
