/* Zero-dependency static preview server for dist/.
 *
 *   npm run build && npm run serve      → http://localhost:3000
 *
 * Serves clean URLs (/projects → projects.html), answers unknown paths with
 * 404.html and a 404 status, and sends the same security headers as the
 * production configs so local checks see what visitors will get.
 *
 * PORT and HOST can be overridden from the environment.
 */

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CONTENT_SECURITY_POLICY } from "./csp.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": CONTENT_SECURITY_POLICY,
  "Cache-Control": "no-store",
};

async function fileIfExists(filePath) {
  try {
    const info = await stat(filePath);
    return info.isFile() ? filePath : null;
  } catch {
    return null;
  }
}

/** Map a URL path to a file inside dist/, or null when nothing matches. */
async function resolveFile(urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(urlPath.split("?")[0]);
  } catch {
    return null;
  }

  const relative = pathname.replace(/^\/+/, "");
  const candidate = path.resolve(DIST, relative);
  if (candidate !== DIST && !candidate.startsWith(DIST + path.sep)) return null;

  const direct = await fileIfExists(candidate);
  if (direct) return direct;

  const asHtml = await fileIfExists(`${candidate}.html`);
  if (asHtml) return asHtml;

  const index = await fileIfExists(path.join(candidate, "index.html"));
  return index;
}

const server = createServer(async (req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { ...BASE_HEADERS, Allow: "GET, HEAD", "Content-Type": "text/plain" });
    res.end("Method not allowed");
    return;
  }

  let file = null;
  if (req.url === "/" || req.url === "") {
    file = await fileIfExists(path.join(DIST, "index.html"));
  } else {
    file = await resolveFile(req.url);
  }

  let status = 200;
  if (!file) {
    status = 404;
    file = (await fileIfExists(path.join(DIST, "404.html"))) || null;
  }

  if (!file) {
    res.writeHead(404, { ...BASE_HEADERS, "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found — run `npm run build` first.");
    return;
  }

  const body = await readFile(file);
  const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
  res.writeHead(status, { ...BASE_HEADERS, "Content-Type": type, "Content-Length": body.length });
  res.end(req.method === "HEAD" ? undefined : body);
  console.log(`${req.method} ${req.url} → ${status} ${type.split(";")[0]}`);
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use. Set PORT to another value.`);
  } else {
    console.error(error);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`\n  serving dist/ at http://localhost:${PORT} (bound to ${HOST})\n`);
});
