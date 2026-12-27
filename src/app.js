/* Core page behaviour. No framework, no runtime dependencies: this module
 * upgrades the parts of the page that opt in through data attributes, and
 * everything still degrades to a readable page when JavaScript is unavailable.
 *
 * It runs once per document, even when Barba swaps the page container:
 * clicks, submits and keyboard events are handled by delegation on document,
 * so header, footer, forms and filters keep working on every page. Barba
 * tells this module when content changes through two events:
 *
 *   app:leave    old container is about to be replaced → stop previews
 *   app:content  new container is in place → mount previews, re-apply figures
 *
 * The optional motion layer (/motion/) is never imported statically. After the
 * page has loaded and the browser is idle, bootMotion() imports motion/index.js
 * and starts it. Communication to motion modules runs through small events:
 *
 *   ui:menu   { open }              mobile menu opened
 *   ui:theme  { theme }             visitor picked light / dark
 *   ui:copy   { copied }            copy-email result (and reset after 4 s)
 *   ui:github { state }             loading → live | snapshot
 *   app:filter { kind, shown }      work filter applied (GSAP refreshes ScrollTrigger)
 */

import { SITE } from "./site.js";
import { loadGithub } from "./github.js";
import { formatDate } from "./format.js";
import { mountPreviews, unmountPreviews } from "./previews.js";

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const emit = (name, detail) => {
  if (typeof CustomEvent === "function") {
    document.dispatchEvent(new CustomEvent(name, { detail }));
  }
};

/* ------------------------------------------------------------------ theme */

/* Dark is the default; "light" is the saved alternative. */
const THEME_COLOR = { dark: "#08090b", light: "#f2efe9" };
const themeMeta = $('meta[name="theme-color"]');

function currentTheme() {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function applyTheme(theme, { persist = true } = {}) {
  const root = document.documentElement;

  if (theme === "light") root.dataset.theme = "light";
  else delete root.dataset.theme;

  /* The button shows the theme it switches TO. */
  const target = theme === "light" ? "dark" : "light";
  const label = `Switch to ${target} theme`;
  $$("[data-theme-toggle]").forEach((button) => {
    button.setAttribute("aria-label", label);
    button.title = label;
  });

  if (themeMeta) themeMeta.content = THEME_COLOR[theme];

  if (persist) {
    try {
      localStorage.setItem(SITE.themeKey, theme);
    } catch {
      /* Storage blocked — the choice simply will not stick. */
    }
  }
}

function initTheme() {
  applyTheme(currentTheme(), { persist: false });

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-theme-toggle]");
    if (!button) return;
    applyTheme(currentTheme() === "light" ? "dark" : "light");
    emit("ui:theme", { theme: currentTheme() });
  });
}

/* ------------------------------------------------------------ mobile menu */

function initMenu() {
  const desktop = window.matchMedia("(min-width: 941px)");

  const isOpen = () => Boolean($("[data-nav]")?.classList.contains("is-open"));

  const setOpen = (open, { focusFirst = false } = {}) => {
    const nav = $("[data-nav]");
    const toggle = $("[data-nav-toggle]");
    if (!nav || !toggle) return;
    const wasOpen = nav.classList.contains("is-open");
    nav.classList.toggle("is-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    document.documentElement.classList.toggle("menu-open", open);

    /* The nav sits before the toggle button in the DOM, so a keyboard user
       who presses Tab after opening would otherwise skip past the panel.
       Moving focus to the first link keeps the reading order natural; Escape
       returns focus to the toggle button. */
    if (open && focusFirst) {
      const firstLink = nav.querySelector("a");
      if (firstLink) firstLink.focus();
    }

    if (wasOpen !== open) emit("ui:menu", { open });
  };

  document.addEventListener("click", (event) => {
    const toggle = event.target.closest?.("[data-nav-toggle]");
    if (toggle) {
      const open = !isOpen();
      setOpen(open, { focusFirst: open });
      return;
    }

    const nav = $("[data-nav]");
    if (!nav || !nav.classList.contains("is-open")) return;
    if (event.target.closest("[data-nav]")) {
      if (event.target.closest("a")) setOpen(false);
      return;
    }
    setOpen(false);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isOpen()) {
      setOpen(false);
      $("[data-nav-toggle]")?.focus();
    }
  });

  desktop.addEventListener("change", (event) => {
    if (event.matches) setOpen(false);
  });
}

/* -------------------------------------------------------------- copy email */

let copyTimer = null;

function initCopyEmail() {
  document.addEventListener("click", async (event) => {
    const button = event.target.closest?.("[data-copy-email]");
    if (!button) return;
    const status = $("[data-copy-status]");
    const check = $("[data-copy-check]", button);
    const label = $("[data-copy-label]", button) || button;
    const originalLabel = "Copy email";
    let copied = false;

    try {
      await navigator.clipboard.writeText(SITE.email);
      copied = true;
      label.textContent = "Copied";
      if (check) check.classList.add("is-active");
      if (status) status.textContent = `Copied ${SITE.email} to your clipboard.`;
    } catch {
      if (status) status.textContent = `Copy failed — the address is ${SITE.email}.`;
    }

    emit("ui:copy", { copied });

    window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      if (label.isConnected) label.textContent = originalLabel;
      if (check) check.classList.remove("is-active");
      if (status) status.textContent = "";
      emit("ui:copy", { copied: false });
    }, 4000);
  });
}

/* ----------------------------------------------------------- contact form */

function initContactForm() {
  /* Capture phase: submit does not bubble in older engines. */
  document.addEventListener(
    "submit",
    (event) => {
      const form = event.target.closest?.("[data-contact-form]");
      if (!form) return;
      event.preventDefault();

      const status = $("[data-contact-status]", form);
      const messageField = $("#cf-message", form);
      const data = new FormData(form);
      const name = String(data.get("name") || "").trim().slice(0, 100);
      const email = String(data.get("email") || "").trim().slice(0, 150);
      const message = String(data.get("message") || "").trim().slice(0, 4000);

      if (!message) {
        if (status) status.textContent = "Add a message first.";
        if (messageField) messageField.focus();
        return;
      }

      const subject = encodeURIComponent(`Portfolio message from ${name || "someone"}`);
      const body = encodeURIComponent(
        `${message}\n\n— ${name || "Name not given"}${email ? ` (${email})` : ""}`
      );

      /* No server: hand a pre-filled draft to the visitor's mail app. */
      window.location.href = `mailto:${SITE.email}?subject=${subject}&body=${body}`;
      if (status) status.textContent = "Opening your email app with a pre-filled draft…";
    },
    true
  );
}

/* ---------------------------------------------------------- live GitHub data */

let githubData = null;
let githubRequested = false;

function applyGithub(data) {
  if (!data || data.error) {
    const row = $(".gh-status");
    const status = $("[data-gh-status]");
    const dot = $("[data-gh-dot]");
    if (row) row.dataset.state = "snapshot";
    if (dot) dot.classList.remove("is-live");
    if (status) status.textContent = "GitHub snapshot · Dec 26, 2026";
    emit("ui:github", { state: "snapshot" });
    return;
  }

  const setText = (key, value) => {
    $$(`[data-gh="${key}"]`).forEach((node) => {
      node.textContent = value;
    });
  };

  setText("repos", String(data.repos));
  setText("stars", String(data.stars));
  setText("followers", String(data.followers));
  setText("languages", String(data.languages));

  const lastPushNode = $('[data-gh="lastPush"]');
  if (lastPushNode && data.lastPush) {
    lastPushNode.textContent = formatDate(data.lastPush);
    const pushed = new Date(data.lastPush);
    if (!Number.isNaN(pushed.getTime())) {
      lastPushNode.setAttribute("datetime", pushed.toISOString().slice(0, 10));
    }
  }

  const row = $(".gh-status");
  const status = $("[data-gh-status]");
  const dot = $("[data-gh-dot]");
  if (dot) dot.classList.add("is-live");
  if (row) row.dataset.state = "live";
  if (status) status.textContent = data.fromCache ? "Live from GitHub · cached" : "Live from GitHub";
  emit("ui:github", { state: "live" });

  /* Refresh the dates on featured rows and move the "Latest push" badge to
     whichever repository was pushed most recently. */
  const rows = new Map($$("[data-repo]").map((rowNode) => [rowNode.dataset.repo, rowNode]));
  const dates = new Map((data.items || []).map((repo) => [repo.name, repo.pushedAt]));

  rows.forEach((rowNode, name) => {
    const dateNode = $("[data-repo-date]", rowNode);
    const pushedAt = dates.get(name);
    if (dateNode && pushedAt) dateNode.textContent = `Updated ${formatDate(pushedAt)}`;
    const badge = $("[data-latest-badge]", rowNode);
    if (badge) badge.hidden = true;
  });

  const newest = rows.get(data.items?.[0]?.name);
  if (newest) {
    const badge = $("[data-latest-badge]", newest);
    if (badge) badge.hidden = false;
  }
}

function initGithub({ refresh = false } = {}) {
  if (!refresh) {
    const row = $(".gh-status");
    const status = $("[data-gh-status]");
    if (row) row.dataset.state = "loading";
    if (status) status.textContent = "Checking GitHub…";
    emit("ui:github", { state: "loading" });
  }

  if (!githubRequested) {
    githubRequested = true;
    loadGithub().then((data) => {
      githubData = data;
      applyGithub(data);
    });
    return;
  }

  /* Already fetched (or fetching): re-apply to the freshly swapped markup. */
  if (githubData) applyGithub(githubData);
  else loadGithub().then((data) => {
    githubData = data;
    applyGithub(data);
  });
}

/* ------------------------------------------------------------------- misc */

function initYear() {
  const year = String(new Date().getFullYear());
  $$("[data-year]").forEach((node) => {
    node.textContent = year;
  });
}

/* ------------------------------------------------------------ work filters */

/* Filtering works without any library. On mid tier and up,
 * motion/motion-filters.js installs window.__portfolioFilter, which wraps the
 * DOM update in Motion's animateLayout() so the surviving rows spring to
 * their new positions. With reduced motion the CSS transition is removed. */
function applyWorkFilter(kind) {
  const list = $("[data-work-list]");
  if (!list) return;

  const items = $$("[data-work-item]", list);
  const buttons = $$("[data-filter]");
  const status = $("[data-filter-status]");
  const label = buttons.find((button) => button.dataset.filter === kind)?.dataset.label || kind;

  const update = () => {
    let shown = 0;
    for (const item of items) {
      const kinds = (item.dataset.kinds || "").split(/\s+/);
      const match = kind === "all" || kinds.includes(kind);
      item.hidden = !match;
      if (match) shown += 1;
    }
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.filter === kind));
    }
    list.dataset.filter = kind;
    if (status) {
      status.textContent = kind === "all" ? `Showing all ${shown} projects` : `Showing ${shown} ${label} project${shown === 1 ? "" : "s"}`;
    }
    emit("app:filter", { kind, shown });
  };

  const flip = window.__portfolioFilter;
  if (typeof flip === "function") {
    try {
      flip(list, update);
      return;
    } catch {
      /* fall through to an instant update */
    }
  }
  update();
}

function initWorkFilters() {
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-filter]");
    if (!button) return;
    applyWorkFilter(button.dataset.filter);
  });
}

/* ---------------------------------------------------------------- content */

function refreshContent(container) {
  mountPreviews(container || document);
  initYear();
  if ($("[data-gh-status]")) initGithub({ refresh: true });
}

function initContentEvents() {
  document.addEventListener("app:leave", () => {
    unmountPreviews();
  });
  document.addEventListener("app:content", (event) => {
    refreshContent(event.detail?.container || document);
  });
}

/* ------------------------------------------------------------------ motion */

/* The motion layer is optional and lazy. It is imported after the load event
   while the browser is idle, so it never competes with fonts, the hero or the
   first paint. If the import fails (offline, blocked, file removed), the page
   keeps working exactly as before — all effects have static fallbacks. */
function bootMotion() {
  const start = () => {
    import("../motion/index.js")
      .then(({ initMotion }) => initMotion())
      .catch(() => {
        /* Motion is an enhancement; nothing to report to the visitor. */
      });
  };

  const idle = () => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(start, { timeout: 1200 });
    else window.setTimeout(start, 300);
  };

  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}

/* ------------------------------------------------------------------- boot */

if (typeof document !== "undefined") {
  initTheme();
  initMenu();
  initCopyEmail();
  initContactForm();
  initWorkFilters();
  initContentEvents();
  refreshContent(document);
  initGithub();
  bootMotion();
}
