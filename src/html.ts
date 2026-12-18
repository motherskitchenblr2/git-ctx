import type { RepoFile } from "./zip";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function renderHtml(
  owner: string,
  repo: string,
  tree: string[],
  files: RepoFile[],
  totalTokens: number
): string {
  const rawText = [
    `# ${owner}/${repo} (~${totalTokens} tokens)\n`,
    tree.map((t) => `- ${t}`).join("\n"),
    ...files.map((f) => `\n\n--- ${f.path} ---\n${f.content}`)
  ].join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(owner)}/${esc(repo)} — git-ctx</title>
<style>
  body{margin:0;background:#0b0d12;color:#e6edf3;font-family:system-ui,sans-serif;line-height:1.5}
  header{position:sticky;top:0;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;padding:12px 16px;background:rgba(15,17,23,.9);backdrop-filter:blur(10px);border-bottom:1px solid #262c36}
  button{background:#1f6feb;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer}
  main{max-width:1040px;margin:0 auto;padding:16px}
  pre{background:#11161d;border:1px solid #262c36;border-radius:10px;padding:14px;overflow-x:auto;font-size:12.5px}
  .meta{color:#8b949e;font-size:13px}
</style>
</head>
<body>
<header>
  <div><strong>${esc(owner)}/${esc(repo)}</strong> <span class="meta">· ~${totalTokens} tokens · ${files.length} files</span></div>
  <div style="display:flex;gap:8px">
    <button onclick="navigator.clipboard.writeText(document.getElementById('raw').textContent).then(()=>this.textContent='Copied!')">Copy All</button>
    <button onclick="const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([document.documentElement.outerHTML],{type:'text/html'}));a.download='${esc(repo)}.html';a.click()">Save HTML</button>
  </div>
</header>
<main>
  <h3>File Tree</h3><pre>${esc(tree.join("\n"))}</pre>
  <h3>Source</h3><pre id="raw">${esc(rawText)}</pre>
</main>
</body>
</html>`;
}
