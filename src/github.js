import { SITE } from "./site.js";

/* Live GitHub data, read straight from api.github.com in the browser.
   GitHub sends `access-control-allow-origin: *`, so no backend is needed.

   A visit costs two requests (profile + repositories) and the result is cached
   in sessionStorage for five minutes. The unauthenticated rate limit is 60
   requests per hour per visitor. loadGithub() never throws: when GitHub cannot
   be reached the page keeps the snapshot rendered in its HTML. */

const API = "https://api.github.com";
const CACHE_KEY = `portfolio:github:${SITE.githubUser}`;
const CACHE_TTL_MS = 5 * 60 * 1000;
const REPO_LIMIT = 100;

function readCache() {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.fetchedAt !== "number") return null;
    if (Date.now() - parsed.fetchedAt > CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(payload) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* Private mode or a full quota — caching is optional. */
  }
}

async function getJson(path) {
  const response = await fetch(`${API}${path}`, {
    headers: { Accept: "application/vnd.github+json" },
  });

  if (!response.ok) {
    const remaining = response.headers.get("x-ratelimit-remaining");
    if (response.status === 403 && remaining === "0") {
      throw new Error("GitHub's hourly request limit is used up for this network.");
    }
    if (response.status === 404) {
      throw new Error(`GitHub account "${SITE.githubUser}" was not found.`);
    }
    throw new Error(`GitHub responded with HTTP ${response.status}.`);
  }

  return response.json();
}

/** Turn the two API responses into the small set of figures the page shows. */
function summarize(profile, repos) {
  const languages = new Set();
  let stars = 0;
  let lastPush = null;

  for (const repo of repos) {
    stars += repo.stargazers_count ?? 0;
    /* Named primary languages only — an empty repository or a fork with no
       detected code has no language, which is not a sixth language. */
    if (repo.language) languages.add(repo.language);

    const stamp = repo.pushed_at || repo.updated_at;
    if (stamp && (!lastPush || new Date(stamp) > new Date(lastPush))) lastPush = stamp;
  }

  const items = repos
    .map((repo) => ({
      name: repo.name,
      pushedAt: repo.pushed_at || repo.updated_at || null,
    }))
    .sort((a, b) => new Date(b.pushedAt || 0) - new Date(a.pushedAt || 0));

  return {
    repos: repos.length,
    stars,
    followers: profile.followers ?? 0,
    languages: languages.size,
    lastPush,
    items,
  };
}

/**
 * Profile figures and repository summary.
 * Resolves to { error } on any failure so the caller can keep the static HTML.
 */
export async function loadGithub() {
  const cached = readCache();
  if (cached) return { ...cached, fromCache: true, error: null };

  try {
    const [profile, repos] = await Promise.all([
      getJson(`/users/${SITE.githubUser}`),
      getJson(`/users/${SITE.githubUser}/repos?per_page=${REPO_LIMIT}&sort=pushed&direction=desc`),
    ]);

    const payload = {
      source: "github",
      fetchedAt: Date.now(),
      ...summarize(profile, repos),
    };

    writeCache(payload);
    return { ...payload, fromCache: false, error: null };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "GitHub could not be reached." };
  }
}
