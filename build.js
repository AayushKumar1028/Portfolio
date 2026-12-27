/* Build the static site into dist/.
 *
 * Steps: clean dist/, copy the pages with the site URL and base path
 * substituted, copy styles.css, the scripts and static assets, then write
 * robots.txt, sitemap.xml and .htaccess.
 *
 * There is no bundler or CSS step: the site is plain HTML, hand-written CSS
 * and vanilla ES modules. The optional motion layer in /motion/ is copied as
 * written, including its prebuilt vendor chunks (see scripts/vendor-motion.mjs
 * and motion/README.md), so this script still needs nothing beyond Node.
 *
 * Search crawlers and social scrapers need the *absolute* URL of the site in
 * three places (canonical/Open Graph tags and the two generated files), so the
 * domain is resolved once per build rather than hardcoded:
 *
 *   1. VITE_SITE_URL or SITE_URL  — set either to pin a domain explicitly
 *   2. VERCEL_PROJECT_PRODUCTION_URL — Vercel's production domain for the
 *      project: the primary custom domain once one is added, otherwise the
 *      *.vercel.app one. Always set, even on preview deployments.
 *   3. VERCEL_URL                  — the per-deployment URL; last resort
 *   4. localhost                   — plain local builds
 *
 * The deployment *path* is resolved the same way: VITE_SITE_BASE or SITE_BASE
 * ("portfolio" to host the build under aayushkumar.ca/portfolio/, empty for a
 * root deploy as on Vercel). It fills the __SITE_BASE__ token in internal
 * links, is appended to the resolved site URL so canonical tags point at the
 * subpath, and sets the 404 and redirect paths in the generated files, so the
 * same source builds for both hosts.
 */

import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CONTENT_SECURITY_POLICY } from "./scripts/csp.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, "dist");
const SRC = path.join(ROOT, "src");
const STATIC = path.join(ROOT, "static");

/* The home page, four dedicated case studies, two legacy redirects
   (projects.html and about.html keep the old /projects and /about URLs
   working) and the styled 404 page. */
const PAGES = [
  "index.html",
  "work/gramchat.html",
  "work/proxima-ai.html",
  "work/orrery.html",
  "work/first-person-shooter.html",
  "projects.html",
  "about.html",
  "404.html",
];

/* Public, indexable routes. The redirect pages and 404.html are deliberately
   absent (noindex, not submitted). */
const ROUTES = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/work/gramchat", changefreq: "monthly", priority: "0.8" },
  { path: "/work/proxima-ai", changefreq: "monthly", priority: "0.8" },
  { path: "/work/orrery", changefreq: "monthly", priority: "0.8" },
  { path: "/work/first-person-shooter", changefreq: "monthly", priority: "0.8" },
];

const SITE_URL_TOKEN = "__SITE_URL__";
const SITE_BASE_TOKEN = "__SITE_BASE__";
const LOCAL_FALLBACK = "http://127.0.0.1:3000";

/** Add a scheme if missing and drop any trailing slash. */
function withProtocol(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/** Minimal .env reader, so a local build can pin a domain without exporting it. */
async function readDotEnv() {
  const file = path.join(ROOT, ".env");
  const values = {};
  try {
    const raw = await readFile(file, "utf8");
    for (const line of raw.split("\n")) {
      const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i.exec(line);
      if (!match) continue;
      values[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch {
    /* no .env — that is the normal case */
  }
  return values;
}

function resolveSiteUrl(env, siteBase) {
  for (const candidate of [
    env.VITE_SITE_URL,
    env.SITE_URL,
    env.VERCEL_PROJECT_PRODUCTION_URL,
    env.VERCEL_URL,
  ]) {
    const url = withProtocol(candidate);
    if (url) return url + siteBase;
  }
  return LOCAL_FALLBACK + siteBase;
}

/** Turn "portfolio" or "/portfolio/" into "/portfolio"; anything else is "". */
function withBase(value) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/^\/+|\/+$/g, "");
  if (!trimmed) return "";
  if (!/^[A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*$/.test(trimmed)) {
    throw new Error(
      `SITE_BASE "${value}" does not look like a path — expected something like "portfolio", not a full URL`
    );
  }
  return `/${trimmed}`;
}

function resolveSiteBase(env) {
  return withBase(env.VITE_SITE_BASE ?? env.SITE_BASE);
}

function buildRobots(siteUrl) {
  return [
    "User-agent: *",
    "Allow: /",
    "",
    "# Only the production site is advertised for crawling; preview deployments",
    "# live on other hostnames and are not listed here.",
    `Sitemap: ${siteUrl}/sitemap.xml`,
    "",
  ].join("\n");
}

function buildSitemap(siteUrl, lastmod) {
  const entries = ROUTES.map(
    (route) =>
      "  <url>\n" +
      `    <loc>${siteUrl}${route.path}</loc>\n` +
      `    <lastmod>${lastmod}</lastmod>\n` +
      `    <changefreq>${route.changefreq}</changefreq>\n` +
      `    <priority>${route.priority}</priority>\n` +
      "  </url>"
  ).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries}\n</urlset>\n`;
}

function buildHtaccess(base) {
  return [
    "# Generated by build.js — do not edit. Apache/cPanel counterpart to",
    "# vercel.json: security headers, cache lifetimes, extensionless URLs and",
    "# the styled 404 page.",
    "",
    "<IfModule mod_rewrite.c>",
    "  RewriteEngine On",
    "",
    "  # Real files (styles.css, favicon.svg, …) and directories are served as-is.",
    "  RewriteCond %{REQUEST_FILENAME} -f [OR]",
    "  RewriteCond %{REQUEST_FILENAME} -d",
    "  RewriteRule ^ - [L]",
    "",
    "  # /projects → projects.html, /about → about.html, /work/orrery → work/orrery.html.",
    "  RewriteCond %{REQUEST_FILENAME}.html -f",
    "  RewriteRule ^(.*)$ $1.html [L]",
    "</IfModule>",
    "",
    "<IfModule mod_headers.c>",
    '  Header always set X-Content-Type-Options "nosniff"',
    '  Header always set Referrer-Policy "strict-origin-when-cross-origin"',
    '  Header always set X-Frame-Options "DENY"',
    '  Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"',
    `  Header always set Content-Security-Policy "${CONTENT_SECURITY_POLICY}"`,
    "</IfModule>",
    "",
    "<IfModule mod_expires.c>",
    "  ExpiresActive On",
    '  ExpiresByType text/css "access plus 1 day"',
    '  ExpiresByType application/javascript "access plus 1 day"',
    '  ExpiresByType font/woff2 "access plus 1 month"',
    '  ExpiresByType image/png "access plus 1 week"',
    '  ExpiresByType image/svg+xml "access plus 1 week"',
    "</IfModule>",
    "",
    `ErrorDocument 404 ${base}/404.html`,
    "",
  ].join("\n");
}

/* ------------------------------------------------------------------- build */

/* `--url=` and `--base=` beat every other source, so the domain build is one
   unambiguous command even with a .env sitting in the way:

     node build.js --url=https://aayushkumar.ca --base=portfolio

   (package.json's `build:domain` is that command.) */
function flag(name) {
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}

const env = { ...(await readDotEnv()), ...process.env };
const flagUrl = flag("url");
const flagBase = flag("base");
if (flagUrl) {
  env.SITE_URL = flagUrl;
  delete env.VITE_SITE_URL;
}
if (flagBase !== undefined) {
  env.SITE_BASE = flagBase;
  delete env.VITE_SITE_BASE;
}

const siteBase = resolveSiteBase(env);
/* __SITE_URL__ is the absolute URL of the site *including* the base path, so
   canonical and og:url tags point at the subpath on a subpath deploy. */
const siteUrl = resolveSiteUrl(env, siteBase);
const written = [];

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });

/* Pages, with the site URL and base substituted. Throwing on a leftover token
   keeps a half-filled canonical tag out of a deployment. */
for (const page of PAGES) {
  const html = await readFile(path.join(ROOT, page), "utf8");
  const occurrences =
    html.split(SITE_URL_TOKEN).length - 1 + (html.split(SITE_BASE_TOKEN).length - 1);
  const output = html
    .split(SITE_URL_TOKEN)
    .join(siteUrl)
    .split(SITE_BASE_TOKEN)
    .join(siteBase);

  if (output.includes(SITE_URL_TOKEN) || output.includes(SITE_BASE_TOKEN)) {
    throw new Error(
      `${page} still contains ${SITE_URL_TOKEN} or ${SITE_BASE_TOKEN} after substitution`
    );
  }

  await mkdir(path.dirname(path.join(DIST, page)), { recursive: true });
  await writeFile(path.join(DIST, page), output);
  written.push(`${page} (${occurrences} url${occurrences === 1 ? "" : "s"})`);
}

/* The stylesheet is hand-written and committed, so it is copied as-is. */
await cp(path.join(ROOT, "styles.css"), path.join(DIST, "styles.css"));
written.push("styles.css");

/* dist/ mirrors the repository's own layout — src/ and static/ keep their
   folders — so the pages reference assets relatively and the same markup is
   valid whether it is served from dist/, from the repo root on a shared host,
   or from Vercel. */
await mkdir(path.join(DIST, "src"), { recursive: true });
for (const entry of await readdir(SRC, { withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith(".js")) continue;
  await cp(path.join(SRC, entry.name), path.join(DIST, "src", entry.name));
  written.push(`src/${entry.name}`);
}

await cp(STATIC, path.join(DIST, "static"), { recursive: true });
written.push("static/ (favicon, og-image, fonts, project photos)");

/* The optional motion layer: controller, wrapper modules and the prebuilt
   vendor chunks. Docs and source maps stay out of the deployable build.
   Everything inside is loaded only through dynamic import(). */
await cp(path.join(ROOT, "motion"), path.join(DIST, "motion"), {
  recursive: true,
  filter: (source) => {
    const name = path.basename(source);
    return !name.endsWith(".map") && name !== "README.md";
  },
});
written.push("motion/ (controller, modules, vendor chunks)");

await writeFile(path.join(DIST, "robots.txt"), buildRobots(siteUrl));
await writeFile(
  path.join(DIST, "sitemap.xml"),
  buildSitemap(siteUrl, new Date().toISOString().slice(0, 10))
);
await writeFile(path.join(DIST, ".htaccess"), buildHtaccess(siteBase));
written.push("robots.txt", "sitemap.xml", ".htaccess");

console.log(`\n  site url → ${siteUrl}`);
console.log(`  site base → ${siteBase || "(root)"}`);
console.log(`  ${written.length} items → dist/\n`);
written.forEach((name) => console.log(`    ${name}`));
console.log("\n  run `npm run serve` to preview dist/ on http://localhost:3000\n");
