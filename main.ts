// WoWo Cup — Mini Soccer entry server (Node 22, TypeScript, no dependencies).
// Serves the offline game in game/ over HTTP and answers GET /healthz.
// If MAKEFUN_ENV_URL is set (make.fun grading sandbox), registers this
// process's port with it at startup, as the make.fun harness requires.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(join(fileURLToPath(import.meta.url), ".."));
const GAME_DIR = join(ROOT, "game");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/healthz") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
      return;
    }
    let rel = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/game\//, "").replace(/^\//, "");
    const file = resolve(join(GAME_DIR, normalize(rel)));
    if (!file.startsWith(GAME_DIR)) {
      res.writeHead(403); res.end("forbidden");
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  }
});

const port = Number(process.env.PORT ?? 0) || 0;
server.listen(port, "127.0.0.1", async () => {
  const actual = (server.address() as { port: number }).port;
  console.log(`WoWo Cup serving game/ on http://127.0.0.1:${actual}/`);
  const envUrl = process.env.MAKEFUN_ENV_URL;
  if (envUrl) {
    try {
      const r = await fetch(`${envUrl.replace(/\/$/, "")}/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ port: actual }),
      });
      console.log(`make.fun register: ${r.status}`);
    } catch (e) {
      console.error("make.fun register failed:", e);
    }
  }
});
