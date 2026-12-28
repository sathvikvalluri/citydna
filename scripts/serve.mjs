// Serves the built site with the same headers as production, read from
// vercel.json. Browser tests use it, so they run under the real security policy.
import { createReadStream, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { createGzip } from "node:zlib";

const root = path.resolve(import.meta.dirname, "../out");
const port = Number(process.argv[2] ?? 3000);
const rules = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../vercel.json"), "utf8")).headers
  .map(({ source, headers }) => ({ match: new RegExp(`^${source}$`), headers }));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
};
const isFile = (file) => { try { return statSync(file).isFile(); } catch { return false; } };

createServer((req, res) => {
  const { pathname } = new URL(req.url, "http://localhost");
  let file = path.join(root, path.normalize(decodeURIComponent(pathname)));
  if (!file.startsWith(root)) { res.writeHead(400).end(); return; }
  if (isFile(path.join(file, "index.html"))) {
    if (!pathname.endsWith("/")) { res.writeHead(308, { Location: `${pathname}/` }).end(); return; }
    file = path.join(file, "index.html");
  }
  const found = isFile(file);
  if (!found) file = path.join(root, "404.html");
  const type = TYPES[path.extname(file)] ?? "application/octet-stream";
  const headers = { "Content-Type": type };
  for (const rule of rules) if (rule.match.test(pathname)) for (const { key, value } of rule.headers) headers[key] = value;
  if (pathname.startsWith("/_next/static/")) headers["Cache-Control"] = "public, max-age=31536000, immutable";
  const zip = /gzip/.test(req.headers["accept-encoding"] ?? "") && !/image\/png|font/.test(type);
  if (zip) headers["Content-Encoding"] = "gzip";
  res.writeHead(found ? 200 : 404, headers);
  if (req.method === "HEAD") { res.end(); return; }
  const stream = createReadStream(file);
  (zip ? stream.pipe(createGzip()) : stream).pipe(res);
}).listen(port, () => console.log(`http://localhost:${port}`));
