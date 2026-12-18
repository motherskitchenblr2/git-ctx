import type { RepoFile } from "./zip";

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const ROLE_BY_EXT: Record<string, string> = {
  ts: "Source", tsx: "Source", js: "Source", jsx: "Source", mjs: "Source",
  cjs: "Source", py: "Source", go: "Source", rs: "Source", java: "Source",
  kt: "Source", swift: "Source", rb: "Source", php: "Source", c: "Source",
  cpp: "Source", h: "Source", cs: "Source", sh: "Script", bash: "Script",
  css: "Style", scss: "Style", sass: "Style", less: "Style",
  html: "Markup", htm: "Markup", xml: "Markup",
  json: "Config", toml: "Config", yaml: "Config", yml: "Config",
  ini: "Config", env: "Config", conf: "Config",
  md: "Docs", mdx: "Docs", txt: "Docs", rst: "Docs", adoc: "Docs",
  sql: "Data", csv: "Data", graphql: "Data", prisma: "Data"
};

function getExt(path: string): string {
  const base = path.split("/").pop() || "";
  const idx = base.lastIndexOf(".");
  return idx > 0 ? base.slice(idx + 1).toLowerCase() : "";
}

function getRole(path: string, ext: string): string {
  const lower = path.toLowerCase();
  if (lower.includes(".github/workflows/")) return "CI/CD";
  if (/(^|\/)(test|tests|__tests__|spec)\b|\.(test|spec)\./i.test(lower)) return "Test";
  if (/(^|\/)(readme|license|changelog|contributing)/i.test(lower)) return "Docs";
  if (/(^|\/)(dockerfile|makefile|wrangler\.toml|tsconfig\.json|package\.json)/i.test(lower)) return "Config";
  return ROLE_BY_EXT[ext] || "Other";
}

const mmdLabel = (s: string) =>
  s.replace(/[\r\n]+/g, " ").replace(/"/g, "#quot;").replace(/</g, "#lt;").replace(/>/g, "#gt;");

export function buildMermaidTree(paths: string[]): string {
  const lines = ["flowchart TD"];
  const ids = new Map<string, string>();
  const edges = new Set<string>();
  let seq = 0;

  const node = (key: string, label: string): string => {
    let id = ids.get(key);
    if (!id) {
      id = `n${seq++}`;
      ids.set(key, id);
      lines.push(`  ${id}["${mmdLabel(label)}"]`);
    }
    return id;
  };

  const link = (from: string, to: string) => {
    const edge = `${from} --> ${to}`;
    if (!edges.has(edge)) {
      edges.add(edge);
      lines.push(`  ${edge}`);
    }
  };

  const rootId = node("root", "📦 repo");
  // ponytail: cap diagram at 100 paths to keep Mermaid SVG rendering fast on large repos
  const limited = paths.slice(0, 100);

  for (const path of limited) {
    const parts = path.split("/").filter(Boolean);
    let parentId = rootId;
    let prefix = "";

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      prefix = prefix ? `${prefix}/${part}` : part;
      const isDir = i < parts.length - 1;
      const id = node(`${isDir ? "d" : "f"}:${prefix}`, isDir ? `📁 ${part}` : part);
      link(parentId, id);
      parentId = id;
    }
  }

  if (paths.length > limited.length) {
    const moreId = node("more", `… +${paths.length - limited.length} more files`);
    link(rootId, moreId);
  }

  return lines.join("\n");
}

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

  const mermaidSrc = buildMermaidTree(tree);
  const repoSlug = `${owner}-${repo}`.replace(/[^a-zA-Z0-9._-]+/g, "-");
  const slugLiteral = JSON.stringify(repoSlug).replace(/</g, "\\u003c");

  const tableRows = files.length
    ? files
        .map((f) => {
          const ext = getExt(f.path);
          const role = getRole(f.path, ext);
          return `<tr><td class="mono">${esc(f.path)}</td><td>${esc(ext || "—")}</td><td>${f.tokens.toLocaleString("en-US")}</td><td><span class="badge">${esc(role)}</span></td></tr>`;
        })
        .join("\n")
    : `<tr><td colspan="4" class="meta">No text files included within token limit.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(owner)}/${esc(repo)} — git-ctx</title>
<style>
  :root{color-scheme:dark}
  html{scroll-behavior:smooth}
  *{box-sizing:border-box}
  body{margin:0;background:#0d1117;color:#e6edf3;font-family:system-ui,-apple-system,sans-serif;line-height:1.5}
  header.nav{position:sticky;top:0;z-index:20;background:rgba(22,27,34,.95);backdrop-filter:blur(10px);border-bottom:1px solid #30363d;padding:10px 16px}
  .nav-inner{max-width:1100px;margin:0 auto;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}
  .brand{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline}
  .links,.actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  .links a{color:#8b949e;text-decoration:none;font-size:13px;padding:5px 9px;border-radius:6px;border:1px solid transparent}
  .links a:hover{color:#e6edf3;background:#21262d;border-color:#30363d}
  button{background:#1f6feb;color:#fff;border:1px solid transparent;border-radius:8px;padding:7px 12px;font-size:13px;font-weight:600;cursor:pointer}
  button:hover{background:#388bfd}
  button.sec{background:#21262d;border-color:#30363d;color:#e6edf3}
  button.sec:hover{background:#30363d}
  main{max-width:1100px;margin:0 auto;padding:16px;display:grid;gap:18px}
  section{background:#161b22;border:1px solid #30363d;border-radius:12px;padding:16px;scroll-margin-top:96px}
  h2{margin:0 0 12px;font-size:16px}
  .stats{display:flex;flex-wrap:wrap;gap:10px}
  .stat{background:#0d1117;border:1px solid #30363d;border-radius:8px;padding:8px 12px;font-size:13px}
  .meta{color:#8b949e;font-size:13px}
  pre{margin:0;background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:14px;overflow-x:auto;font-size:12.5px;line-height:1.45}
  .mermaid-box{background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:14px;overflow-x:auto}
  .mermaid-box svg{max-width:100%;height:auto;display:block;margin:0 auto}
  .filter{width:100%;padding:9px 12px;margin-bottom:10px;border-radius:8px;border:1px solid #30363d;background:#0d1117;color:#e6edf3;font-size:13px}
  .table-wrap{overflow-x:auto;border:1px solid #30363d;border-radius:10px}
  table{width:100%;border-collapse:collapse;font-size:13px;min-width:520px}
  th,td{text-align:left;padding:8px 12px;border-bottom:1px solid #30363d}
  th{background:#0d1117;color:#8b949e;font-weight:600}
  tr:last-child td{border-bottom:0}
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-word}
  .badge{display:inline-block;padding:2px 8px;border-radius:999px;background:#21262d;border:1px solid #30363d;font-size:11.5px}
  @media (max-width:640px){header.nav{padding:10px 12px}main{padding:12px}section{padding:12px}}
</style>
</head>
<body>
<header class="nav">
  <div class="nav-inner">
    <div class="brand">
      <strong>${esc(owner)}/${esc(repo)}</strong>
      <span class="meta">· ~${totalTokens.toLocaleString("en-US")} tokens · ${files.length} files</span>
    </div>
    <nav class="links" aria-label="Sections">
      <a href="#overview">Overview</a>
      <a href="#tree">File Tree</a>
      <a href="#diagram">Diagram</a>
      <a href="#table">Table</a>
      <a href="#source">Source</a>
    </nav>
    <div class="actions">
      <button id="copy-all" type="button">Copy</button>
      <button id="save-html" type="button">Save HTML</button>
      <button id="save-md" class="sec" type="button">Save MD</button>
      <button id="save-txt" class="sec" type="button">Save TXT</button>
      <button id="save-mmd" class="sec" type="button">Save Mermaid</button>
    </div>
  </div>
</header>
<main>
  <section id="overview">
    <h2>Overview</h2>
    <div class="stats">
      <div class="stat"><strong>Repo:</strong> ${esc(owner)}/${esc(repo)}</div>
      <div class="stat"><strong>Digested Files:</strong> ${files.length}</div>
      <div class="stat"><strong>Total Tree Paths:</strong> ${tree.length}</div>
      <div class="stat"><strong>Est. Tokens:</strong> ~${totalTokens.toLocaleString("en-US")}</div>
    </div>
  </section>
  <section id="tree">
    <h2>File Tree</h2>
    <pre>${esc(tree.join("\n"))}</pre>
  </section>
  <section id="diagram">
    <h2>Architecture Diagram</h2>
    <pre id="mermaid-src" hidden>${esc(mermaidSrc)}</pre>
    <div id="mermaid-out" class="mermaid-box"><span class="meta">Rendering diagram…</span></div>
  </section>
  <section id="table">
    <h2>Files Table</h2>
    <input id="table-filter" class="filter" type="search" placeholder="Filter files by path, extension, or role…" aria-label="Filter files">
    <div class="table-wrap">
      <table>
        <thead><tr><th>Path</th><th>Extension</th><th>Est. Tokens</th><th>Role/Category</th></tr></thead>
        <tbody id="table-body">${tableRows}</tbody>
      </table>
    </div>
  </section>
  <section id="source">
    <h2>Source</h2>
    <pre id="raw-source">${esc(rawText)}</pre>
  </section>
</main>
<script>
const REPO_SLUG = ${slugLiteral};
const getText = (id) => document.getElementById(id)?.textContent || '';

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.getElementById('copy-all')?.addEventListener('click', (e) => {
  const btn = e.currentTarget;
  navigator.clipboard.writeText(getText('raw-source')).then(() => {
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
  });
});

document.getElementById('save-html')?.addEventListener('click', async () => {
  if (window.__mermaidReady) await window.__mermaidReady;
  const hasSvg = Boolean(document.querySelector('#mermaid-out svg'));
  if (!hasSvg) {
    const out = document.getElementById('mermaid-out');
    if (out && !out.querySelector('pre')) {
      const pre = document.createElement('pre');
      pre.textContent = getText('mermaid-src');
      out.replaceChildren(pre);
    }
  }
  const html = '<!doctype html>\\n' + document.documentElement.outerHTML;
  downloadFile(\`\${REPO_SLUG}.html\`, html, 'text/html;charset=utf-8');
});

for (const [id, srcId, ext, mime] of [
  ['save-md', 'raw-source', 'md', 'text/markdown;charset=utf-8'],
  ['save-txt', 'raw-source', 'txt', 'text/plain;charset=utf-8'],
  ['save-mmd', 'mermaid-src', 'mmd', 'text/plain;charset=utf-8']
]) {
  document.getElementById(id)?.addEventListener('click', () => {
    downloadFile(\`\${REPO_SLUG}.\${ext}\`, getText(srcId), mime);
  });
}

document.getElementById('table-filter')?.addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  for (const row of document.querySelectorAll('#table-body tr')) {
    row.hidden = q ? !row.textContent.toLowerCase().includes(q) : false;
  }
});
</script>
<script type="module">
window.__mermaidReady = (async () => {
  const out = document.getElementById('mermaid-out');
  const src = document.getElementById('mermaid-src')?.textContent || '';
  if (!out || out.querySelector('svg')) return;
  try {
    const { default: mermaid } = await import('https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.esm.min.mjs');
    mermaid.initialize({ startOnLoad: false, theme: 'dark', securityLevel: 'strict' });
    const { svg } = await mermaid.render('git-ctx-diagram', src);
    out.innerHTML = svg;
  } catch {
    const pre = document.createElement('pre');
    pre.textContent = src;
    out.replaceChildren(pre);
  }
})();
</script>
</body>
</html>`;
}
