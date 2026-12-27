/* Post-deploy check: is the host actually serving the built site?
 *
 * Two past mistakes motivate this script:
 *   - uploading the repository instead of dist/, which leaves __SITE_BASE__
 *     tokens in asset paths and renders bare HTML;
 *   - uploading dist/ without serving the substituted canonical tag, which
 *     leaves __SITE_URL__ in canonical / og:url and costs search correctness.
 *
 * So this asks the deployed host the same questions a browser and a crawler do.
 *
 * Usage:
 *   npm run verify:deploy                # checks https://aayushkumar.ca/portfolio
 *   npm run verify:deploy -- <url>       # checks anything else
 */

const DEFAULT_TARGET = "https://aayushkumar.ca/portfolio";

const target = (process.argv[2] || DEFAULT_TARGET).replace(/\/+$/, "");

let failures = 0;

const tick = (label, detail) => console.log(`  \u001b[32m\u2713\u001b[0m ${label.padEnd(10)} ${detail}`);

function cross(label, detail) {
  failures += 1;
  console.log(`  \u001b[31m\u2717\u001b[0m ${label.padEnd(10)} ${detail}`);
}

/** Fetch a path under the target; null when the host cannot be reached. */
async function fetchPath(path, options = {}) {
  try {
    return await fetch(`${target}${path}`, { redirect: "manual", ...options });
  } catch {
    return null;
  }
}

/** Assert a path answers 200 with the expected content type. */
async function checkFile(label, path, expectedType) {
  const response = await fetchPath(path);
  if (!response) {
    cross(label, `${path} → unreachable`);
    return null;
  }

  const type = (response.headers.get("content-type") ?? "").split(";")[0];
  if (response.status !== 200) {
    cross(label, `${path} → HTTP ${response.status}`);
    return null;
  }
  if (expectedType && !type.includes(expectedType)) {
    cross(label, `${path} → 200, but served as ${type}`);
    return null;
  }

  tick(label, `${path} → 200 ${type}`);
  return response;
}

console.log(`\n  checking ${target}\n`);

const home = await checkFile("page", "/", "html");
const html = home ? await home.text() : "";

if (html) {
  /* Any __SITE_* token in a loaded URL means the source was uploaded instead
     of the build, so the browser asks for files that cannot exist. */
  const assetTokens = [
    ...new Set(
      [...html.matchAll(/(?:href|src)="([^"]*__SITE_[A-Z]+__[^"]*)"/g)].map((match) => match[1])
    ),
  ];

  if (assetTokens.length) {
    cross("assets", `${assetTokens[0]} — a build never ran over this page`);
  } else {
    tick("assets", "stylesheet, script and font paths are real");
  }

  const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
  if (!canonical) cross("canonical", "missing");
  else if (canonical.includes("__SITE_")) {
    cross("canonical", `${canonical} is a build placeholder — crawlers see the wrong URL`);
  } else if (canonical === `${target}/`) tick("canonical", canonical);
  else cross("canonical", `points at ${canonical}, expected ${target}/`);

  const ogUrl = html.match(/property="og:url" content="([^"]+)"/)?.[1];
  if (!ogUrl) cross("og:url", "missing");
  else if (ogUrl.includes("__SITE_")) cross("og:url", `${ogUrl} is a build placeholder`);
  else if (ogUrl === `${target}/`) tick("og:url", ogUrl);
  else cross("og:url", `points at ${ogUrl}, expected ${target}/`);

  /* Everything the page loads: stylesheet, scripts, fonts, icons. */
  const assets = [
    ...new Set(
      [...html.matchAll(/(?:href|src)="([^"]+\.(?:css|js|svg|png|jpg|jpeg|webp|woff2))"/g)].map(
        (match) => match[1]
      )
    ),
  ];

  for (const asset of assets) {
    if (asset.startsWith("__SITE_")) continue; // already reported above
    const url = asset.startsWith("http") ? asset : new URL(asset, `${target}/`).href;
    const requestTarget = url.startsWith(target) ? url.slice(target.length) || "/" : url;

    let response = null;
    try {
      response = requestTarget.startsWith("http")
        ? await fetch(requestTarget, { redirect: "manual" })
        : await fetchPath(requestTarget);
    } catch {
      /* reported as unreachable below */
    }

    const type = (response?.headers.get("content-type") ?? "").split(";")[0];
    if (response?.status === 200) tick("asset", `${asset} → 200 ${type}`);
    else cross("asset", `${asset} → ${response ? `HTTP ${response.status}` : "unreachable"}`);
  }

  /* The social preview image is referenced via meta content, not href. */
  const ogImage = html.match(/property="og:image" content="([^"]+)"/)?.[1];
  if (ogImage) {
    if (ogImage.includes("__SITE_")) {
      cross("og:image", `${ogImage} is a build placeholder`);
    } else {
      let response = null;
      try {
        response = await fetch(ogImage, { redirect: "manual" });
      } catch {
        /* reported below */
      }
      const type = (response?.headers.get("content-type") ?? "").split(";")[0];
      if (response?.status === 200 && type.startsWith("image/")) tick("og:image", `${ogImage} → 200 ${type}`);
      else cross("og:image", `${ogImage} → ${response ? `HTTP ${response.status} ${type}` : "unreachable"}`);
    }
  }
}

/* The four case studies must answer at their clean URLs with the right
   canonical, so Barba.js fetches and shared links land on the same page. */
for (const slug of ["gramchat", "proxima-ai", "orrery", "first-person-shooter"]) {
  const route = `/work/${slug}`;
  const response = await checkFile("case", route, "html");
  if (!response) continue;
  const page = await response.text();
  const canonical = page.match(/rel="canonical" href="([^"]+)"/)?.[1];
  if (canonical === `${target}${route}`) tick("canonical", canonical);
  else cross("canonical", `${route} points at ${canonical || "nothing"}, expected ${target}${route}`);
  if (/<article class="case"/.test(page)) tick("case", `${route} has its case-study body`);
  else cross("case", `${route} is missing the case-study markup — got a 404 page or a redirect?`);
}

/* Old URLs from the multi-page version redirect to the matching anchor. */
const basePath = new URL(target).pathname.replace(/\/+$/, "");
for (const [route, anchor] of [["/projects", "#work"], ["/about", "#about"]]) {
  const response = await fetchPath(route);
  if (response?.status === 200) {
    const body = await response.text();
    const refresh = body.match(/http-equiv="refresh"\s+content="0;\s*url=([^"]+)"/i)?.[1]?.trim();
    const expected = `${basePath}/${anchor}`;
    if (refresh === expected) tick("redirect", `${route} → meta refresh to ${refresh}`);
    else cross("redirect", `${route} → 200, but its meta refresh points at ${refresh || "nothing"}; expected ${expected}`);
    continue;
  }

  const fallback = await fetchPath(`${route}.html`);
  cross(
    "redirect",
    `${route} → ${response ? `HTTP ${response.status}` : "unreachable"}` +
      (fallback?.status === 200 ? ` (but ${route}.html works — the .htaccess file is missing)` : "")
  );
}

await checkFile("robots", "/robots.txt", "text/plain");

const sitemap = await checkFile("sitemap", "/sitemap.xml", "xml");
if (sitemap) {
  const locs = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const outside = locs.filter((loc) => !loc.startsWith(`${target}/`));

  if (!locs.length) cross("locs", "sitemap lists no URLs");
  else if (outside.length) cross("locs", `outside the site: ${outside.slice(0, 2).join(", ")}`);
  else if (locs.length < 5) cross("locs", `sitemap lists ${locs.length} URLs; expected the home page and four case studies`);
  else tick("locs", `${locs.length} URL${locs.length === 1 ? "" : "s"}, all under ${target}/`);
}

if (failures) {
  console.log(`\n  ${failures} check${failures === 1 ? "" : "s"} failed — the host is not serving a complete site.`);
} else {
  console.log("\n  all checks passed.\n");
}

process.exit(failures ? 1 : 0);
