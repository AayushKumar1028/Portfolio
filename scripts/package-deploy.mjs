/* Package dist/ for a cPanel upload — and prove the archive is complete.
 *
 * Packaging an incomplete dist/ fails silently and expensively: the archive
 * looks fine, the upload succeeds, and the deployed page then misses a
 * stylesheet, a script or a font. So: assert every file a browser needs is
 * present, write a real ZIP archive with scripts/zip.mjs (no npm packages),
 * then read the archive back, unpack every entry and compare it byte for
 * byte with dist/ before anyone uploads it.
 *
 * Usage:
 *   npm run deploy:zip      # builds for the subpath, then packages dist/
 */

import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildZip, readZipEntries } from "./zip.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const ARCHIVE = "portfolio-upload.zip";

/* Everything the deployed site loads, plus what a crawler reads and the server
   config. The paths mirror the repository, because the pages reference their
   assets relatively. */
const REQUIRED = [
  "index.html",
  "work/gramchat.html",
  "work/proxima-ai.html",
  "work/orrery.html",
  "work/first-person-shooter.html",
  "projects.html",
  "about.html",
  "404.html",
  "styles.css",
  "src/app.js",
  "src/theme.js",
  "src/site.js",
  "src/github.js",
  "src/format.js",
  "src/previews.js",
  /* Optional motion layer: controller + shared modules, the shipped modules,
     vendor chunks and their manifest. */
  "motion/index.js",
  "motion/tokens.js",
  "motion/device.js",
  "motion/loader.js",
  "motion/module.js",
  "motion/motion-ui.js",
  "motion/motion-filters.js",
  "motion/gsap-sections.js",
  "motion/three-orrery.js",
  "motion/lenis-scroll.js",
  "motion/barba-router.js",
  "motion/vendor/manifest.json",
  "motion/vendor/motion-mini.js",
  "motion/vendor/motion.js",
  "motion/vendor/gsap.js",
  "motion/vendor/three.js",
  "motion/vendor/lenis.js",
  "motion/vendor/barba.js",
  "static/favicon.svg",
  "static/og-image.png",
  "static/fonts/space-grotesk-latin.woff2",
  "static/fonts/jetbrains-mono-latin.woff2",
  "static/fonts/OFL-SpaceGrotesk.txt",
  "static/fonts/OFL-JetBrainsMono.txt",
  "static/work/eggdrop-01.jpg",
  "static/work/eggdrop-03.jpg",
  "robots.txt",
  "sitemap.xml",
  ".htaccess",
];

/** Every file under `dir`, including dotfiles such as .htaccess. */
async function walk(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...(await walk(full)));
    else if (entry.isFile()) found.push(full);
  }
  return found;
}

async function main() {
  /* --- 1. is dist/ complete? --------------------------------------------- */

  const missing = [];
  for (const name of REQUIRED) {
    const info = await stat(path.join(DIST, name)).catch(() => null);
    if (!info || !info.isFile()) missing.push(name);
  }
  if (missing.length) {
    console.error(`\n  dist/ is incomplete — missing ${missing.join(", ")}`);
    console.error("  Run `npm run build:domain` first and check the output above.\n");
    process.exit(1);
  }

  const empty = [];
  for (const name of REQUIRED) {
    if ((await stat(path.join(DIST, name))).size === 0) empty.push(name);
  }
  if (empty.length) {
    console.error(`\n  dist/ contains empty files: ${empty.join(", ")}\n`);
    process.exit(1);
  }

  /* --- 2. write a standard ZIP archive ----------------------------------- */

  const files = (await walk(DIST)).sort();
  const payload = [];
  for (const full of files) {
    const name = path.relative(DIST, full).split(path.sep).join("/");
    payload.push({ name, data: await readFile(full), mtime: (await stat(full)).mtime });
  }

  const archivePath = path.join(ROOT, ARCHIVE);
  const zip = buildZip(payload);
  await writeFile(archivePath, zip);

  /* --- 3. read the archive back and compare it with dist/ ---------------- */

  const entries = readZipEntries(await readFile(archivePath));
  const names = new Set(entries.map((entry) => entry.name));
  const absent = REQUIRED.filter((name) => !names.has(name));
  if (absent.length) {
    console.error(`\n  ${ARCHIVE} is missing ${absent.join(", ")} — do not upload it\n`);
    process.exit(1);
  }

  const byName = new Map(payload.map((file) => [file.name, file.data]));
  const mismatched = entries.filter((entry) => {
    const source = byName.get(entry.name);
    return !source || !source.equals(entry.data);
  });
  if (mismatched.length) {
    console.error(
      `\n  ${ARCHIVE} does not match dist/ for: ${mismatched.map((entry) => entry.name).join(", ")} — do not upload it\n`
    );
    process.exit(1);
  }

  console.log(`\n  ${ARCHIVE} · ${(zip.length / 1024).toFixed(0)} kB · ${entries.length} files, read back and verified`);
  entries.forEach((entry) => console.log(`    ${entry.name}`));
  console.log("");
  console.log("  Upload it into public_html/portfolio/ and extract it there — it");
  console.log("  includes the hidden .htaccess — then run `npm run verify:deploy`.");
}

main().catch((error) => {
  console.error(`\n  packaging failed: ${error instanceof Error ? error.message : error}\n`);
  process.exit(1);
});
