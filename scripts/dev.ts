import { createServer } from "node:http";
import { createServer as viteServer } from "vite";
import handler from "../api/index.ts";
import { worker } from "../server/service.ts";
const vite = await viteServer({
  server: {
    middlewareMode: true,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.local",
        "**/pilot/**",
        "**/.data/**",
        "**/*.zip",
        "**/.git/**",
      ],
    },
  },
});
createServer((req, res) =>
  req.url?.startsWith("/api/") ? handler(req, res) : vite.middlewares(req, res),
).listen(5173, "127.0.0.1", () => console.log("http://127.0.0.1:5173"));
if (process.env.LOCAL_WORKER === "true")
  setInterval(
    () => worker().catch(() => console.warn("Worker retry needed")),
    600000,
  );
