import { parseZip } from "./zip";
import { renderHtml } from "./html";

export interface Env {
  ASSETS: Fetcher;
  GITHUB_TOKEN?: string;
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const parts = url.pathname.split("/").filter(Boolean);

    // Serve landing page on /
    if (parts.length < 2) return env.ASSETS.fetch(req);

    // Check Cloudflare Cache API (zero budget)
    const cache = caches.default;
    const cached = await cache.match(req);
    if (cached) return cached;

    const [owner, repo] = parts;
    const branch = url.searchParams.get("branch") || "HEAD";
    const format = (url.searchParams.get("format") || "html").toLowerCase();
    const maxTokens = Math.min(Number(url.searchParams.get("maxTokens") || 50000), 200000);
    const basePath = url.searchParams.get("path") || "";
    const extParam = url.searchParams.get("ext");
    const extFilter = extParam ? new Set(extParam.split(",").map((e) => e.trim().toLowerCase())) : null;

    const headers: Record<string, string> = { "User-Agent": "git-ctx-worker" };
    if (env.GITHUB_TOKEN) headers["Authorization"] = `Bearer ${env.GITHUB_TOKEN}`;

    const ghRes = await fetch(`https://api.github.com/repos/${owner}/${repo}/zipball/${branch}`, { headers });
    if (!ghRes.ok) {
      return new Response(`GitHub API error: ${ghRes.status}`, { status: ghRes.status });
    }

    const { tree, files, totalTokens } = parseZip(await ghRes.arrayBuffer(), { maxTokens, basePath, extFilter });

    let res: Response;
    if (format === "json") {
      res = Response.json({ owner, repo, totalTokens, tree, files });
    } else if (format === "text" || format === "md") {
      const body = `# ${owner}/${repo} (~${totalTokens} tokens)\n\n${tree.join("\n")}\n` +
        files.map((f) => `\n--- ${f.path} ---\n${f.content}`).join("\n");
      res = new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
    } else {
      res = new Response(renderHtml(owner, repo, tree, files, totalTokens), {
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }

    // Cache for 10 minutes on edge
    res.headers.set("Cache-Control", "public, max-age=600");
    ctx.waitUntil(cache.put(req, res.clone()));
    return res;
  }
};
