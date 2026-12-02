import { resolve, extname, sep } from "node:path";

const root = import.meta.dir;
const port = Number(process.env.PORT || 5173);
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".wasm": "application/wasm",
  ".task": "application/octet-stream",
};
const server = Bun.serve({
  hostname: "127.0.0.1",
  port,
  async fetch(request) {
    let name;
    try {
      name = decodeURIComponent(new URL(request.url).pathname);
    } catch {
      return new Response("Invalid path", { status: 400 });
    }
    const path = resolve(root, "." + (name === "/" ? "/index.html" : name));
    if (!path.startsWith(root + sep))
      return new Response("Invalid path", { status: 400 });
    const file = Bun.file(path);
    if (!(await file.exists()))
      return new Response("File not found", { status: 404 });
    return new Response(file, {
      headers: {
        "Content-Type": types[extname(path)] || file.type,
        "Cache-Control": "no-cache",
      },
    });
  },
});
console.log("Begena Trainer is running at " + server.url);
