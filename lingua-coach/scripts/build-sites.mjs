import { mkdir, readFile, readdir } from "node:fs/promises";
import { extname, join } from "node:path";
import { build } from "esbuild";

const staticRoot = ".next/static";
const assets = {"/":["text/html; charset=utf-8", (await readFile(".next/server/app/index.html")).toString("base64")]};
const types = {".js":"application/javascript", ".css":"text/css", ".woff2":"font/woff2"};
for (const file of await readdir(staticRoot, { recursive:true, withFileTypes:true })) {
  if (!file.isFile() || !types[extname(file.name)]) continue;
  const path = join(file.parentPath, file.name);
  assets["/_next/static/" + path.slice(staticRoot.length + 1)] = [types[extname(file.name)], (await readFile(path)).toString("base64")];
}
assets["/voice-capture.js"] = [types[".js"], (await readFile("public/voice-capture.js")).toString("base64")];
await mkdir("dist/server", {recursive:true});
await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import { handleTutor, tutorStatus } from "./lib/tutor-server.ts";
    import { handleVoice } from "./lib/voice-server.ts";
    const assets = ${JSON.stringify(assets)};
    export default {
      async fetch(request, env) {
        const path = new URL(request.url).pathname;
        if (path === "/api/tutor") {
          if (request.method === "GET") return tutorStatus(env.OPENAI_API_KEY);
          if (request.method === "POST") return handleTutor(request, env);
          return new Response(null, { status: 405, headers: { Allow: "GET, POST" } });
        }
        if (path === "/api/voice") {
          if (request.method === "POST") return handleVoice(request, env.OPENAI_API_KEY);
          return new Response(null, { status: 405, headers: { Allow: "POST" } });
        }
        const asset = Object.hasOwn(assets, path) ? assets[path] : null;
        if (!asset) return new Response("Not found", { status: 404 });
        if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
        const [type, base64] = asset;
        const body = request.method === "HEAD" ? null : Uint8Array.from(atob(base64), char => char.charCodeAt(0));
        return new Response(body, { headers: {
          "Content-Type": type, "Cache-Control": path.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache"
        }});
      }
    };
  `},
  outfile:"dist/server/index.js", bundle:true, platform:"browser", target:"es2022", format:"esm", minify:true,
});
