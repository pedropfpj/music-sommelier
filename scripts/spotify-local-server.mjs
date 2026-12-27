import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import socialConfig from "../api/social-config.js";

const { values } = parseArgs({ options: { port: { type: "string", default: "8794" } } });
const port = Number(values.port);
if (!/^\d{1,5}$/.test(values.port) || port < 1 || port > 65535) {
  throw new Error("Use --port de 1 a 65535.");
}

const host = "127.0.0.1";
const authority = port === 80 ? host : host + ":" + port;
const origin = "http://" + authority;
// No directory serving, user-supplied paths, request logs or saved OAuth responses.
const pages = new Map([
  ["/", "spotify-local.html"],
  ["/spotify-local.js", "spotify-local.js"],
  ["/spotify-local.css", "spotify-local.css"],
  ["/spotify-playlist.js", "../spotify-playlist.js"],
  ["/spotify-playlist.css", "../spotify-playlist.css"],
  ["/spotify-match.js", "../spotify-match.js"],
  ["/spotify-callback.html", "../spotify-callback.html"],
  ["/spotify-callback.js", "../spotify-callback.js"]
]);
const mime = { html: "text/html", js: "text/javascript", css: "text/css" };
const policy = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'",
  "connect-src 'self' https://accounts.spotify.com/api/token https://api.spotify.com",
  "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"
].join("; ");

createServer(async (req, res) => {
  res.setHeader("Content-Security-Policy", policy);
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== origin)) {
    return res.writeHead(403).end();
  }
  if (req.method !== "GET") return res.writeHead(405, { Allow: "GET" }).end();

  try {
    if (req.url === "/api/social-config?feature=spotify-playlist") {
      req.query = { feature: "spotify-playlist" };
      return await socialConfig(req, res);
    }
    const file = pages.get(req.url.split("?", 1)[0]);
    if (!file) return res.writeHead(404).end();
    const data = await readFile(new URL(file, import.meta.url));
    res.setHeader("Content-Type", mime[file.split(".").pop()] + "; charset=utf-8");
    res.end(data);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}).listen(port, host);
