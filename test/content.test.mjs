/* Content smoke test (Node's built-in runner: `npm test`).
 *
 * These checks guard the things that break a static portfolio quietly:
 * tokens left in links, wrong GitHub account, missing stylesheets or fonts,
 * broken relative paths on nested case-study pages, a 404 page that loses its
 * CSS at nested URLs, broken in-page anchors, missing labels, inline styles
 * blocked by the CSP, drifting canonical/Open Graph tags, placeholder copy,
 * and a motion layer that drifts from its tokens, manifest, budget or module
 * contract. No network access is needed.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

import { SITE, SNAPSHOT } from "../src/site.js";
import { formatDate } from "../src/format.js";
import { CONTENT_SECURITY_POLICY } from "../scripts/csp.mjs";
import { buildZip, crc32, readZipEntries } from "../scripts/zip.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const WORK = [
  { slug: "gramchat", name: "GramChat", repo: "GramChat", preview: "gramchat" },
  { slug: "proxima-ai", name: "Proxima-AI", repo: "Proxima-AI", preview: "proxima" },
  { slug: "orrery", name: "Orrery", repo: "Solar-System-Simulator", preview: "orrery" },
  { slug: "first-person-shooter", name: "First-Person-Shooter", repo: "First-Person-Shooter", preview: "fps" },
];
const WORK_PAGES = WORK.map((item) => `work/${item.slug}.html`);
const PAGES = ["index.html", ...WORK_PAGES, "projects.html", "about.html", "404.html"];
const SCRIPTS = ["src/app.js", "src/github.js", "src/format.js", "src/site.js", "src/theme.js", "src/previews.js"];
const CONTENT_FILES = [...PAGES, ...SCRIPTS, "README.md"];

const read = (file) => readFile(path.join(ROOT, file), "utf8");

const exists = async (file) => {
  try {
    await access(path.join(ROOT, file));
    return true;
  } catch {
    return false;
  }
};

/** Every distinct owner in a `github.com/<owner>` URL. */
function githubOwners(text) {
  const owners = [
    ...text.matchAll(/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?)/g),
  ].map((match) => match[1]);
  return [...new Set(owners)];
}

/** Resolve a reference in `page` to a repository path, or null for externals. */
function resolveLocal(page, ref) {
  if (/^(?:https?:|mailto:|tel:|data:|#)/.test(ref) || ref.includes("__SITE_")) return null;
  const clean = ref.split(/[?#]/)[0];
  if (!clean) return null;
  const dir = path.posix.dirname(page);
  return path.posix.normalize(path.posix.join(dir === "." ? "" : dir, clean));
}

/* --------------------------------------------------------------- structure */

test("index.html has one h1, the right language and a working skip link", async () => {
  const html = await read("index.html");

  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, "index.html should have exactly one <h1>");
  assert.match(html, /<html lang="en-CA">/, "index.html should declare lang=en-CA");
  assert.match(html, /<a class="skip-link" href="#main">/, "index.html is missing its skip link");
  assert.match(html, /<main id="main"/, "the skip link target #main must exist");

  /* Every in-page link must resolve to an id on the page. */
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
  for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
    assert.ok(ids.has(target), `href="#${target}" has no matching id`);
  }

  /* aria-controls must point at a real element. */
  for (const [, target] of html.matchAll(/aria-controls="([^"]+)"/g)) {
    assert.ok(ids.has(target), `aria-controls="${target}" has no matching id`);
  }

  /* Every form field needs a label that points at it. */
  const forTargets = [...html.matchAll(/<label[^>]*\bfor="([^"]+)"/g)].map((match) => match[1]);
  const fieldIds = [...html.matchAll(/<(?:input|textarea)[^>]*\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.ok(fieldIds.length >= 3, "the contact form should have labelled fields");
  for (const id of fieldIds) {
    assert.ok(forTargets.includes(id), `form field #${id} has no <label for="${id}">`);
  }

  /* Every image must carry an alt attribute. */
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    assert.match(tag, /\balt="[^"]*"/, `image without alt text: ${tag.slice(0, 80)}`);
  }
});

test("case-study pages have one h1, a skip link, a working main target and valid anchors", async () => {
  for (const page of WORK_PAGES) {
    const html = await read(page);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, `${page} should have exactly one <h1>`);
    assert.match(html, /<html lang="en-CA">/, `${page} should declare lang=en-CA`);
    assert.match(html, /<a class="skip-link" href="#main">/, `${page} is missing its skip link`);
    assert.match(html, /<main id="main"/, `${page} needs #main as the skip and focus target`);
    assert.match(html, /data-barba="wrapper"[\s\S]*data-barba="container"[\s\S]*data-barba-namespace="case"/, `${page} needs the Barba wrapper/container`);

    const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]));
    for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) {
      assert.ok(ids.has(target), `${page}: href="#${target}" has no matching id`);
    }
    for (const [, target] of html.matchAll(/aria-controls="([^"]+)"/g)) {
      assert.ok(ids.has(target), `${page}: aria-controls="${target}" has no matching id`);
    }
  }
});

test("local asset and link references resolve on every page, including nested case studies", async () => {
  for (const page of PAGES) {
    const html = await read(page);
    for (const [, attribute, ref] of html.matchAll(/\b(href|src)="([^"]+)"/g)) {
      const rel = resolveLocal(page, ref);
      if (!rel) continue;
      const candidates = [rel, `${rel}.html`, path.posix.join(rel, "index.html")];
      let found = false;
      for (const candidate of candidates) {
        if (await exists(candidate)) {
          found = true;
          break;
        }
      }
      assert.ok(found, `${page}: ${attribute}="${ref}" (${rel}) does not exist`);
    }
  }

  /* Fonts and font licences. */
  for (const file of [
    "static/fonts/space-grotesk-latin.woff2",
    "static/fonts/jetbrains-mono-latin.woff2",
    "static/fonts/OFL-SpaceGrotesk.txt",
    "static/fonts/OFL-JetBrainsMono.txt",
  ]) {
    assert.ok(await exists(file), `${file} is missing`);
  }
  for (const gone of ["fraunces-latin.woff2", "fraunces-latin-italic.woff2", "inter-latin.woff2"]) {
    assert.ok(!(await exists(`static/fonts/${gone}`)), `${gone} is no longer used and should be removed`);
  }

  const css = await read("styles.css");
  assert.match(css, /Space Grotesk/, "styles.css should declare Space Grotesk");
  assert.match(css, /JetBrains Mono/, "styles.css should declare JetBrains Mono");
  assert.doesNotMatch(css, /Fraunces|Inter/, "styles.css should not reference the old fonts");
  for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) {
    assert.ok(await exists(url), `styles.css references ${url}, which does not exist`);
  }

  /* The mobile home page references the build photos. */
  const index = await read("index.html");
  for (const photo of ["static/work/eggdrop-01.jpg", "static/work/eggdrop-03.jpg"]) {
    assert.ok(index.includes(`src="${photo}"`), `index.html should show the real build photo ${photo}`);
  }
});

test("404.html loads its assets through __SITE_BASE__ so nested URLs stay styled", async () => {
  const html = await read("404.html");
  assert.match(html, /<script src="__SITE_BASE__\/src\/theme\.js"><\/script>/);
  assert.match(html, /<link rel="stylesheet" href="__SITE_BASE__\/styles\.css" \/>/);
  assert.match(html, /<link rel="icon" type="image\/svg\+xml" href="__SITE_BASE__\/static\/favicon\.svg" \/>/);
  assert.match(html, /href="__SITE_BASE__\/"/, "the homepage link must use __SITE_BASE__");
  assert.match(html, /href="__SITE_BASE__\/#work"/, "the work link must use __SITE_BASE__");
});

test("no page points an internal href or src at the domain root, and no page uses inline styles", async () => {
  for (const page of PAGES) {
    const html = await read(page);
    for (const match of html.matchAll(/\b(?:href|src)="(\/[^"]*)"/g)) {
      assert.fail(
        `${page} points ${match[1]} at the domain root — use a relative path or __SITE_BASE__ so subpath builds work`
      );
    }
    /* CSP style-src 'self' blocks style="…" attributes and <style> blocks. */
    assert.doesNotMatch(html, /\sstyle="/, `${page} has an inline style attribute, which the CSP blocks`);
    assert.doesNotMatch(html, /<style[\s>]/, `${page} has an inline <style> block, which the CSP blocks`);
  }
});

test("canonical, Open Graph and title tags are right on the home page and every case study", async () => {
  const index = await read("index.html");
  const canonical = /<link[^>]*rel="canonical"[^>]*>/.exec(index)?.[0];
  assert.ok(canonical, "index.html has no canonical tag");
  assert.match(canonical, /href="__SITE_URL__\/"/, "canonical must use the __SITE_URL__ token");
  assert.match(index, /property="og:url" content="__SITE_URL__\/"/, "og:url must use __SITE_URL__");
  assert.match(index, /property="og:image" content="__SITE_URL__\/static\/og-image\.png"/, "og:image must use __SITE_URL__");
  assert.match(index, /<script type="application\/ld\+json">/, "index.html should include JSON-LD");
  assert.ok(index.includes('"@id": "__SITE_URL__/#person"'), "JSON-LD should use __SITE_URL__");

  const titles = new Set();
  const descriptions = new Set();
  for (const item of WORK) {
    const page = `work/${item.slug}.html`;
    const html = await read(page);
    const expected = `__SITE_URL__/work/${item.slug}`;
    assert.ok(html.includes(`<link rel="canonical" href="${expected}" />`), `${page} canonical should be ${expected}`);
    assert.ok(html.includes(`<meta property="og:url" content="${expected}" />`), `${page} og:url should be ${expected}`);
    assert.ok(html.includes(`content="${expected}"`) || html.includes(`href="${expected}"`), `${page} should carry its URL`);
    assert.match(html, new RegExp(`<title>[^<]*${item.name}[^<]*</title>`), `${page} title should name ${item.name}`);
    assert.ok(!/<meta name="robots" content="noindex/.test(html), `${page} is a real page and must stay indexable`);

    const title = /<title>([^<]+)<\/title>/.exec(html)?.[1];
    const description = /<meta\s+name="description"\s+content="([^"]+)"/.exec(html)?.[1];
    assert.ok(title && !titles.has(title), `${page} reuses another page title`);
    assert.ok(description && description.length > 80, `${page} needs a real meta description`);
    assert.ok(!descriptions.has(description), `${page} reuses another page description`);
    titles.add(title);
    descriptions.add(description);
    assert.match(html, new RegExp(`<div class="preview preview--wide" data-preview="${item.preview}">`), `${page} needs its interactive preview mount`);
    assert.ok(html.includes(`https://github.com/${SITE.githubUser}/${item.repo}`), `${page} should link to its GitHub repository`);
  }
});

test("redirect and error pages stay out of search indexes", async () => {
  for (const page of ["404.html", "projects.html", "about.html"]) {
    const html = await read(page);
    assert.match(html, /<meta name="robots" content="noindex, follow" \/>/, `${page} should be noindex`);
    if (page !== "404.html") {
      const anchor = page === "projects.html" ? "#work" : "#about";
      assert.ok(
        html.includes(`content="0; url=__SITE_BASE__/${anchor}"`),
        `${page} should refresh to __SITE_BASE__/${anchor}`
      );
    }
  }
});

test("GitHub links all use the account named in src/site.js", async () => {
  for (const file of CONTENT_FILES) {
    for (const owner of githubOwners(await read(file))) {
      assert.equal(
        owner.toLowerCase(),
        SITE.githubUser.toLowerCase(),
        `${file} links to github.com/${owner}, but the site account is ${SITE.githubUser}`
      );
    }
  }
});

test("the theme key matches everywhere, dark is the default and saved light applies before paint", async () => {
  const themeScript = await read("src/theme.js");
  const literal = /localStorage\.getItem\("([^"]+)"\)/.exec(themeScript)?.[1];
  assert.ok(literal, "src/theme.js does not read a theme key");
  assert.equal(literal, SITE.themeKey, "src/theme.js and SITE.themeKey disagree");
  assert.ok(themeScript.includes('classList.add("js")'), "src/theme.js should set the js class");
  assert.ok(themeScript.includes('=== "light"'), "src/theme.js should apply the light theme only when it was saved");
  assert.ok(!themeScript.includes('=== "dark"'), "dark is the default and needs no stored value");

  for (const page of PAGES.slice(0, 5)) {
    const html = await read(page);
    const prefix = page.includes("/") ? "../" : "";
    const scriptAt = html.indexOf(`src="${prefix}src/theme.js"`);
    const cssAt = html.indexOf(`${prefix}styles.css`);
    assert.ok(scriptAt !== -1, `${page} should load src/theme.js`);
    assert.ok(scriptAt < cssAt, `${page} must run src/theme.js before the stylesheet so the saved theme applies before paint`);
    assert.match(html, /<meta name="theme-color" content="#08090b" \/>/, `${page} should default the browser chrome to the dark background`);
  }
});

test("the Content Security Policy is identical in build.js, the preview server, vercel.json and .htaccess", async () => {
  const build = await read("build.js");
  const server = await read("scripts/serve.mjs");

  assert.ok(build.includes('from "./scripts/csp.mjs"'), "build.js should import the shared CSP");
  assert.ok(server.includes('from "./csp.mjs"'), "serve.mjs should import the shared CSP");
  assert.ok(!build.includes("default-src 'self'"), "build.js should not duplicate the CSP string");
  assert.ok(!server.includes("default-src 'self'"), "serve.mjs should not duplicate the CSP string");

  const vercel = JSON.parse(await read("vercel.json"));
  const cspHeader = vercel.headers
    .flatMap((entry) => entry.headers)
    .find((header) => header.key === "Content-Security-Policy");
  assert.ok(cspHeader, "vercel.json has no Content-Security-Policy header");
  assert.equal(cspHeader.value, CONTENT_SECURITY_POLICY, "vercel.json CSP differs from scripts/csp.mjs");

  const htaccess = await read(".htaccess");
  assert.ok(
    htaccess.includes(`Content-Security-Policy "${CONTENT_SECURITY_POLICY}"`),
    "root .htaccess is stale — run `npm run build:domain` and copy the generated robots.txt, sitemap.xml and .htaccess"
  );
});

test("external links use https and every button has an accessible name", async () => {
  for (const page of PAGES) {
    const html = await read(page);
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      if (/^https?:\/\//.test(href)) {
        assert.match(href, /^https:\/\//, `${page} links to insecure ${href}`);
      }
    }
    for (const [tag] of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) {
      assert.match(tag, /rel="[^"]*noopener/, `${page} has target="_blank" without rel="noopener": ${tag}`);
    }
    for (const [button] of html.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)) {
      const text = button.replace(/<[^>]+>/g, "").trim();
      const hasLabel = /aria-label="[^"]+"/.test(button);
      assert.ok(text.length > 0 || hasLabel, `${page} has a button without an accessible name: ${button.slice(0, 80)}`);
    }
  }
});

test("featured projects, filters, previews and the four case studies are wired together", async () => {
  const html = await read("index.html");

  assert.equal((html.match(/class="work-row[ "]/g) || []).length, 4, "expected four featured work rows");
  for (const item of WORK) {
    assert.ok(html.includes(`data-repo="${item.repo}"`), `index.html is missing the ${item.name} row`);
    assert.ok(html.includes(`href="work/${item.slug}"`), `index.html should link to the ${item.name} case study`);
    assert.ok(html.includes(`data-preview="${item.preview}"`), `index.html should mount the ${item.name} preview`);
    assert.ok(html.includes(`https://github.com/${SITE.githubUser}/${item.repo}`), `index.html should link to ${item.repo} on GitHub`);
  }

  /* Six filterable entries (four featured + EGG//DROP + Snackbook Pro). */
  assert.equal((html.match(/data-work-item/g) || []).length, 6, "expected six filterable work entries");
  for (const filter of ["all", "apps", "ai", "sim", "game", "web"]) {
    assert.ok(html.includes(`data-filter="${filter}"`), `index.html is missing the ${filter} filter chip`);
  }
  assert.ok(html.includes("data-work-list"), "index.html needs the work list container for FLIP filtering");
  assert.equal((html.match(/data-layout/g) || []).length, 6, "every work entry should opt into animateLayout");

  /* The other two projects from the old grid stay on the page with their facts. */
  for (const repo of ["Tech-Website", "Business-Website"]) {
    assert.ok(html.includes(`https://github.com/${SITE.githubUser}/${repo}`), `index.html should link to ${repo}`);
  }
  assert.ok(html.includes("EGG//DROP"), "index.html should name EGG//DROP");
  assert.ok(html.includes("Snackbook Pro"), "index.html should name Snackbook Pro");
  assert.ok(html.includes("five more repositories") || html.includes("More repositories"), "index.html should list the remaining repositories");
  for (const repo of ["English-Semester-Final-Website", "Portfolio", "Microscope-Flyer", "Microscope-Explosion-Diagram", "frc-website-3560-dev"]) {
    assert.ok(html.includes(`https://github.com/${SITE.githubUser}/${repo}`), `index.html should link to ${repo}`);
  }

  /* Every case study links to its neighbours, and those links resolve. */
  for (const item of WORK) {
    const page = `work/${item.slug}.html`;
    const doc = await read(page);
    assert.ok(doc.includes('href="../#work"'), `${page} should link back to the work section`);
    assert.ok(doc.includes("case-nav__link"), `${page} needs previous/next case-study navigation`);
    const index = WORK.findIndex((entry) => entry.slug === item.slug);
    const prev = WORK[(index - 1 + WORK.length) % WORK.length];
    const next = WORK[(index + 1) % WORK.length];
    assert.ok(doc.includes(`class="case-nav__link case-nav__link--prev" href="${prev.slug}"`), `${page} prev link should point at ${prev.slug}`);
    assert.ok(doc.includes(`class="case-nav__link case-nav__link--next" href="${next.slug}"`), `${page} next link should point at ${next.slug}`);
    assert.ok(await exists(`work/${prev.slug}.html`) && await exists(`work/${next.slug}.html`), `${page} nav targets must exist`);
  }
});

test("case pages carry the shared page chrome once and never repeat a section heading", async () => {
  for (const page of WORK_PAGES) {
    const doc = await read(page);
    assert.equal((doc.match(/<header class="site-header"/g) || []).length, 1, `${page} needs exactly one site header`);
    assert.equal((doc.match(/<footer class="site-footer"/g) || []).length, 1, `${page} needs exactly one site footer`);
    assert.equal((doc.match(/<main\b/g) || []).length, 1, `${page} needs exactly one main landmark`);
    const headings = [...doc.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/g)].map((match) =>
      match[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().toLowerCase()
    );
    const repeated = headings.filter((heading, index) => headings.indexOf(heading) !== index);
    assert.deepEqual(repeated, [], `${page} repeats a section heading: ${repeated.join(", ")}`);
  }
});

test("the hero figures match the static GitHub snapshot", async () => {
  const html = await read("index.html");
  assert.ok(html.includes(`data-gh="repos">${SNAPSHOT.repos}<`), "repo count differs from SNAPSHOT");
  assert.ok(html.includes(`data-gh="stars">${SNAPSHOT.stars}<`), "star count differs from SNAPSHOT");
  assert.ok(html.includes(`data-gh="followers">${SNAPSHOT.followers}<`), "follower count differs from SNAPSHOT");
  assert.ok(html.includes(`data-gh="languages">${SNAPSHOT.languages}<`), "language count differs from SNAPSHOT");
  assert.ok(
    html.includes(`data-gh="lastPush">${formatDate(SNAPSHOT.lastPush)}<`),
    "latest push date differs from SNAPSHOT"
  );
  assert.match(html, /Open to projects and questions/, "hero availability note is missing");
});

test("the deploy archive writer produces a real ZIP that reads back byte for byte", () => {
  const now = new Date("2026-12-27T00:00:00Z");
  const files = [
    { name: "index.html", data: Buffer.from("<!doctype html><h1>Hello</h1>\n".repeat(40)), mtime: now },
    { name: ".htaccess", data: Buffer.from("ErrorDocument 404 /404.html\n"), mtime: now },
    { name: "static/fonts/example.bin", data: Buffer.from([0, 1, 2, 250, 251, 252]), mtime: now },
  ];
  const zip = buildZip(files);

  /* Local file header signature at offset 0 proves it is ZIP, not tar. */
  assert.equal(zip.readUInt32LE(0), 0x04034b50, "archive does not start with a ZIP local file header");
  assert.equal(crc32(Buffer.from("hello")), 0x3610a686, "CRC-32 check value is wrong");

  const entries = readZipEntries(zip);
  assert.deepEqual(entries.map((entry) => entry.name), files.map((file) => file.name));
  for (const file of files) {
    const entry = entries.find((item) => item.name === file.name);
    assert.ok(entry.data.equals(file.data), `${file.name} changed while packing/unpacking`);
  }

  /* A truncated archive must be rejected, not half-read. */
  assert.throws(() => readZipEntries(zip.subarray(0, zip.length - 30)));
  /* A flipped byte inside stored data must fail the CRC check. */
  const damaged = Buffer.from(zip);
  damaged[40] ^= 0xff;
  assert.throws(() => readZipEntries(damaged));
});

test("no placeholder copy or template filler remains in pages, scripts or README", async () => {
  for (const file of CONTENT_FILES) {
    const text = await read(file);
    assert.doesNotMatch(text, /\[TODO/i, `${file} still contains a [TODO placeholder`);
    assert.doesNotMatch(text, /lorem ipsum|dolor sit amet|consectetur adipiscing/i, `${file} contains lorem ipsum`);
    assert.doesNotMatch(text, /PASTE_YOUR_TOKEN_HERE/, `${file} has an unfilled token placeholder`);
  }
  const index = await read("index.html");
  assert.ok(!/note--todo|project__outcome|class="outcome"/.test(index), "the old TODO notes and outcome boxes should be gone");
  assert.ok(!/—\s*0\d\s*—/.test(index), "numbered eyebrow labels should be gone");
});

/* ------------------------------------------------------------- motion layer */

const MOTION_DIR = "motion";
const MOTION_SHARED = ["index", "tokens", "device", "loader", "module"];
const TIER_ORDER = { low: 0, mid: 1, high: 2 };
const SHIPPED_VENDORS = ["barba", "gsap", "lenis", "motion", "motion-mini", "three"];

const gzipBytesOf = async (file) => gzipSync(await readFile(path.join(ROOT, file)), { level: 9 }).length;

async function readManifest() {
  return JSON.parse(await read(`${MOTION_DIR}/vendor/manifest.json`));
}

test("motion tokens mirror the CSS custom properties in styles.css", async () => {
  const { DURATION, EASE, STAGGER, DISTANCE, SPRING } = await import("../motion/tokens.js");
  const css = await read("styles.css");
  const value = (name) => {
    const match = new RegExp(`${name}:\\s*([^;]+);`).exec(css);
    assert.ok(match, `styles.css is missing ${name}`);
    return match[1].trim();
  };

  assert.equal(value("--dur-fast"), `${DURATION.fast}ms`);
  assert.equal(value("--dur-base"), `${DURATION.base}ms`);
  assert.equal(value("--dur-slow"), `${DURATION.slow}ms`);
  assert.equal(value("--ease-out"), EASE.out.css);
  assert.equal(value("--ease-in-out"), EASE.inOut.css);
  assert.equal(value("--ease-soft"), EASE.soft.css);
  assert.equal(value("--stagger-tight"), `${STAGGER.tight}ms`);
  assert.equal(value("--stagger-base"), `${STAGGER.base}ms`);
  assert.equal(value("--reveal-distance"), `${DISTANCE.reveal}px`);
  assert.equal(Object.keys(DURATION).length, 3, "keep the duration scale at three steps");
  assert.equal(Object.keys(EASE).length, 3, "keep the easing set at three curves");
  for (const curve of ["out", "inOut", "soft"]) {
    assert.ok(Array.isArray(EASE[curve].points) && EASE[curve].points.length === 4, `EASE.${curve}.points is malformed`);
    assert.equal(typeof EASE[curve].fn(0.5), "number", `EASE.${curve}.fn should be callable`);
  }
  for (const spring of ["snappy", "soft"]) {
    assert.ok(SPRING[spring].stiffness > 0 && SPRING[spring].damping > 0, `SPRING.${spring} is malformed`);
  }
});

test("every token path used by a motion module resolves to a real token", async () => {
  const tokens = await import("../motion/tokens.js");
  const resolve = (pathString) =>
    pathString.split(".").reduce((value, key) => (value == null ? undefined : value[key]), tokens);

  const files = (await readdir(path.join(ROOT, MOTION_DIR))).filter(
    (name) => name.endsWith(".js") && !MOTION_SHARED.includes(name.replace(/\.js$/, ""))
  );
  assert.ok(files.length >= 6, "expected the motion module files");

  let checked = 0;
  for (const file of files) {
    const source = await read(`${MOTION_DIR}/${file}`);
    for (const [pathString] of source.matchAll(/\b(?:EASE|DURATION|STAGGER|DISTANCE|SPRING)(?:\.[A-Za-z_$][\w$]*)+/g)) {
      checked += 1;
      assert.notEqual(resolve(pathString), undefined, `${file} uses ${pathString}, which is not defined in motion/tokens.js`);
    }
  }
  assert.ok(checked >= 10, "expected modules to reference shared tokens");
});

test("each motion module exports init() and destroy(), and the config switches the right ones on", async () => {
  const { MOTION_CONFIG } = await import("../motion/index.js");
  const flags = Object.entries(MOTION_CONFIG.modules);
  assert.deepEqual(
    Object.keys(MOTION_CONFIG.modules).sort(),
    ["barbaRouter", "gsapSections", "lenisScroll", "motionFilters", "motionUi", "threeOrrery"],
    "unexpected module list — update the README, tests and package-deploy together"
  );
  assert.equal(MOTION_CONFIG.respectReducedMotion, true);

  for (const [key, flag] of flags) {
    assert.equal(flag.enabled, true, `${key} should ship enabled`);
    assert.ok(["low", "mid", "high"].includes(flag.minTier), `${key}.minTier is invalid`);
    assert.ok(Array.isArray(flag.vendor) && flag.vendor.length > 0, `${key}.vendor must list its chunks`);
    const file = `${MOTION_DIR}/${flag.chunk}.js`;
    assert.ok(await exists(file), `${key}: ${file} is missing`);
    const mod = await import(`../${file}`);
    assert.equal(typeof mod.init, "function", `${file} must export init()`);
    assert.equal(typeof mod.destroy, "function", `${file} must export destroy()`);
    /* Calling destroy() before init() must be a harmless no-op. */
    assert.doesNotThrow(() => mod.destroy());
  }

  /* Required by the brief: Barba is live for case studies; nothing is parked. */
  assert.equal(MOTION_CONFIG.modules.barbaRouter.enabled, true, "Barba should handle case-study transitions");
  assert.equal(MOTION_CONFIG.modules.threeOrrery.minTier, "mid");
  assert.equal(MOTION_CONFIG.modules.gsapSections.minTier, "mid");
  assert.equal(MOTION_CONFIG.modules.lenisScroll.minTier, "mid");
  assert.equal(MOTION_CONFIG.modules.motionFilters.minTier, "mid");
  assert.equal(MOTION_CONFIG.modules.motionUi.minTier, "low");
});

test("motion vendor chunks match the manifest and stay inside the per-tier gzip budget", async () => {
  const { MOTION_CONFIG } = await import("../motion/index.js");
  const manifest = await readManifest();

  assert.deepEqual(Object.keys(manifest.libs).sort(), SHIPPED_VENDORS, "only the five libraries shipped for this design belong in the vendor folder");
  for (const [name, lib] of Object.entries(manifest.libs)) {
    assert.ok(lib.packages.length > 0, `${name} should name its npm package`);
    const data = await readFile(path.join(ROOT, MOTION_DIR, "vendor", lib.file));
    assert.equal(data.length, lib.bytes, `${lib.file}: byte size differs from the manifest`);
    assert.equal(createHash("sha256").update(data).digest("hex"), lib.sha256, `${lib.file}: sha256 differs`);
    assert.equal(gzipSync(data, { level: 9 }).length, lib.gzipBytes, `${lib.file}: gzip size differs`);
  }

  /* Controller + tokens + device + loader + module are paid by every tier. */
  const shared = (await Promise.all(MOTION_SHARED.map((name) => gzipBytesOf(`${MOTION_DIR}/${name}.js`)))).reduce(
    (sum, bytes) => sum + bytes,
    0
  );

  const totals = {};
  for (const tier of ["low", "mid", "high"]) {
    let bytes = shared;
    for (const [key, flag] of Object.entries(MOTION_CONFIG.modules)) {
      if (!flag.enabled || TIER_ORDER[flag.minTier] > TIER_ORDER[tier]) continue;
      bytes += await gzipBytesOf(`${MOTION_DIR}/${flag.chunk}.js`);
      for (const name of flag.vendor) {
        const entry = manifest.libs[name];
        assert.ok(entry, `${key} wants vendor chunk "${name}", which is not in the manifest`);
        bytes += entry.gzipBytes;
      }
    }
    totals[tier] = bytes / 1000;
  }

  const budget = MOTION_CONFIG.budget;
  assert.ok(totals.low <= budget.lowGzipKb, `low tier loads ${totals.low.toFixed(1)} kB gz (budget ${budget.lowGzipKb})`);
  assert.ok(totals.mid <= budget.midGzipKb, `mid tier loads ${totals.mid.toFixed(1)} kB gz (budget ${budget.midGzipKb})`);
  assert.ok(totals.high <= budget.highGzipKb, `high tier loads ${totals.high.toFixed(1)} kB gz (budget ${budget.highGzipKb})`);
  assert.ok(totals.low < 28, "the low tier should stay lean for phones");
  assert.deepEqual(Object.keys(manifest.libs).filter((name) => /anime|scrollreveal|lottie|theatre|pixi|spline/.test(name)), [], "parked or unused libraries must not ship");

  /* No single library chunk may exceed the single-chunk cap. */
  for (const [name, lib] of Object.entries(manifest.libs)) {
    assert.ok(
      lib.gzipBytes / 1000 <= budget.singleChunkGzipKb,
      `${name} is ${(lib.gzipBytes / 1000).toFixed(1)} kB gz, over the ${budget.singleChunkGzipKb} kB single-chunk budget`
    );
  }
});

test("the motion layer is lazy, copied by build.js and packed by package-deploy", async () => {
  const app = await read("src/app.js");
  assert.match(app, /import\("\.\.\/motion\/index\.js"\)/, "src/app.js should lazy-import the motion controller");
  assert.ok(!/^import .* from "\.\.\/motion/m.test(app), "src/app.js must not import motion statically");

  const html = await read("index.html");
  assert.ok(!html.includes("/motion/"), "no motion module may be referenced directly from index.html");
  assert.ok(!html.includes("/vendor/"), "no vendor chunk may be referenced directly from index.html");

  const build = await read("build.js");
  assert.match(build, /cp\(path\.join\(ROOT, "motion"\)/, "build.js should copy motion/ into dist/");
  assert.match(build, /name !== "README\.md"/, "build.js should keep motion docs out of dist/");
  assert.match(build, /!name\.endsWith\("\.map"\)/, "build.js should keep source maps out of dist/");

  const pack = await read("scripts/package-deploy.mjs");
  const manifest = await readManifest();
  const { MOTION_CONFIG } = await import("../motion/index.js");
  for (const lib of Object.values(manifest.libs)) {
    assert.ok(pack.includes(`"motion/vendor/${lib.file}"`), `package-deploy.mjs should require motion/vendor/${lib.file}`);
  }
  for (const flag of Object.values(MOTION_CONFIG.modules)) {
    assert.ok(pack.includes(`"motion/${flag.chunk}.js"`), `package-deploy.mjs should require motion/${flag.chunk}.js`);
  }
  for (const required of ["motion/index.js", "motion/module.js", "motion/vendor/manifest.json", "src/previews.js"]) {
    assert.ok(pack.includes(`"${required}"`), `package-deploy.mjs should require ${required}`);
  }
});

test("every interactive or animated effect ships a static fallback", async () => {
  const html = await read("index.html");
  assert.match(html, /<svg class="orrery__poster"/, "the hero orrery needs its poster SVG");
  assert.match(html, /<canvas class="orrery__canvas" data-orrery-canvas/, "the hero orrery canvas hook is missing");
  assert.match(html, /data-orrery-stage data-state="poster"/, "the orrery stage should start in the poster state");
  assert.match(html, /class="gh-status signal__status" data-state="snapshot"/, "GitHub status should start in the snapshot state");
  assert.match(html, /data-copy-label/, "copy button needs its label slot");
  assert.match(html, /class="pv__fallback"|class="preview__fallback"/, "preview mounts need a no-script fallback line");
  assert.ok((html.match(/data-reveal/g) || []).length >= 18, "expected reveal hooks on secondary content");

  const css = await read("styles.css");
  assert.match(css, /\.orrery\[data-state="live"\] \.orrery__poster/, "the poster should fade out only after the first live frame");
  assert.match(css, /pointer-events: none;\n  cursor: grab;/, "the canvas should ignore pointer input until it is live");
  assert.match(css, /\.gh-spinner::before|\.gh-spinner\s*\{/, "the GitHub spinner needs a CSS ring");
  assert.match(css, /\.copy-check\.is-active::before/, "the copy check needs a static ✓ fallback");
  assert.match(css, /\.work-row\[hidden\]/, "filtered work rows need a hidden rule");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/, "styles.css should disable non-essential motion on request");

  const previews = await read("src/previews.js");
  for (const part of ["function gramchat", "function proxima", "function orrery", "function fps", "prefers-reduced-motion: reduce"]) {
    assert.ok(previews.includes(part), `src/previews.js should define ${part}`);
  }
  for (const system of ["Solar System", "Alpha Centauri", "Proxima Centauri", "TRAPPIST-1", "Kepler-90", "55 Cancri"]) {
    assert.ok(previews.includes(system), `the Orrery preview should include ${system}`);
  }
});

test("build.js and package-deploy publish the home page, case studies and new assets", async () => {
  const build = await read("build.js");
  for (const page of ["index.html", ...WORK_PAGES, "404.html"]) {
    assert.ok(build.includes(`"${page}"`), `build.js PAGES should include ${page}`);
  }
  for (const item of WORK) {
    assert.ok(build.includes(`path: "/work/${item.slug}"`), `build.js ROUTES should include /work/${item.slug} for the sitemap`);
  }
  assert.ok(build.includes("await mkdir(path.dirname(path.join(DIST, page)), { recursive: true })"), "build.js should create work/ in dist/");

  const pack = await read("scripts/package-deploy.mjs");
  for (const required of [
    "work/gramchat.html",
    "work/proxima-ai.html",
    "work/orrery.html",
    "work/first-person-shooter.html",
    "static/fonts/space-grotesk-latin.woff2",
    "static/fonts/jetbrains-mono-latin.woff2",
    "static/work/eggdrop-01.jpg",
    "static/work/eggdrop-03.jpg",
  ]) {
    assert.ok(pack.includes(`"${required}"`), `package-deploy.mjs should require ${required}`);
  }

  const verify = await read("scripts/verify-deploy.mjs");
  for (const item of WORK) {
    assert.ok(verify.includes(`"${item.slug}"`), `verify-deploy.mjs should check the ${item.slug} case study route`);
  }
});
