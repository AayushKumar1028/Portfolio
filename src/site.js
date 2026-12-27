/* Public site facts used by JavaScript. The same values appear in index.html,
   which is static markup and cannot import them — change both together. */
export const SITE = {
  email: "kumarkids.aayush@gmail.com",
  githubUser: "AayushKumar1028",
  themeKey: "aayush:theme",
};

/* Snapshot of github.com/AayushKumar1028 taken from the public GitHub API on
   2026-12-26. The page renders these values statically; src/app.js replaces
   them only when a fresh request succeeds. Regenerate after a big change to
   the account, so visitors whose request fails do not see stale figures.

   `languages` counts named primary languages only: two of the twelve
   repositories (an empty one and a fork) report no language, so the figure is
   5, not GitHub's "unspecified" bucket + 5. */
export const SNAPSHOT = {
  takenOn: "2026-12-26",
  repos: 12,
  stars: 2,
  followers: 2,
  languages: 5,
  lastPush: "2026-12-25T01:28:32Z",
};
