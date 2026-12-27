/* One Content-Security-Policy string for every environment.
 *
 * build.js writes it into the generated .htaccess, scripts/serve.mjs sends it
 * on the local preview server, and vercel.json carries the same value. A test
 * in test/content.test.mjs keeps the three in sync, so tightening the policy
 * is a one-file change here plus the vercel.json copy.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://api.github.com",
  "base-uri 'self'",
  "form-action 'self' mailto:",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join("; ");
