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
  const repoPath = `${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const roleTotals = new Map<string, { count: number; tokens: number }>();
  const rowsData = files.map((f) => {
    const ext = getExt(f.path);
    const role = getRole(f.path, ext);
    const cur = roleTotals.get(role) || { count: 0, tokens: 0 };
    cur.count += 1;
    cur.tokens += f.tokens;
    roleTotals.set(role, cur);
    return { path: f.path, ext: ext || "—", tokens: f.tokens, role };
  });

  const exportMeta = {
    owner,
    repo,
    totalTokens,
    treeCount: tree.length,
    roles: [...roleTotals.entries()]
      .map(([role, v]) => ({ role, count: v.count, tokens: v.tokens }))
      .sort((a, b) => b.tokens - a.tokens),
    topFiles: [...rowsData].sort((a, b) => b.tokens - a.tokens).slice(0, 8),
    rows: rowsData
  };
  const metaLiteral = JSON.stringify(exportMeta).replace(/</g, "\\u003c");

  const tableRows = rowsData.length
    ? rowsData
        .map(
          (r) =>
            `<tr><td class="mono" data-label="Path">${esc(r.path)}</td><td data-label="Ext">${esc(r.ext)}</td><td data-label="Tokens">${r.tokens.toLocaleString("en-US")}</td><td data-label="Role"><span class="badge">${esc(r.role)}</span></td></tr>`
        )
        .join("\n")
    : `<tr><td colspan="4" class="meta">No text files included within token limit.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel="icon" href="data:,">
<title>${esc(owner)}/${esc(repo)} — git-ctx</title>
<style>
  :root{color-scheme:dark;--bg:#0d1117;--card:#161b22;--border:#30363d;--text:#e6edf3;--muted:#8b949e;--accent:#1f6feb;--accent-hi:#388bfd}
  html{scroll-behavior:smooth}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,sans-serif;line-height:1.5}
  a{color:inherit;text-decoration:none}
  header.nav{position:sticky;top:0;z-index:30;background:rgba(22,27,34,.95);backdrop-filter:blur(12px);border-bottom:1px solid var(--border)}
  .nav-shell{max-width:1160px;margin:0 auto;padding:10px 16px;display:grid;gap:8px}
  .nav-top,.nav-sub{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}
  .brand-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;min-width:0}
  .home-btn{font-weight:700;font-size:13px;padding:5px 10px;border-radius:8px;background:#21262d;border:1px solid var(--border);color:#58a6ff;white-space:nowrap}
  .home-btn:hover{background:#30363d}
  .crumb{font-weight:700;font-size:14px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .crumb a:hover{text-decoration:underline}
  .pill{font-size:11.5px;padding:2px 8px;border-radius:999px;background:#0d1117;border:1px solid var(--border);color:var(--muted);white-space:nowrap}
  .jump-form{display:flex;gap:6px;align-items:center}
  .jump-form input{width:210px;padding:7px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:13px}
  .links{display:flex;flex-wrap:wrap;gap:4px;align-items:center}
  .links a,.mob-dock a{color:var(--muted);font-size:13px;padding:5px 9px;border-radius:7px;border:1px solid transparent;display:inline-flex;align-items:center;gap:5px;transition:background .15s,color .15s;white-space:nowrap}
  .links a:hover{color:var(--text);background:#21262d;border-color:var(--border)}
  .links a.active,.mob-dock a.active{color:#fff;background:rgba(31,111,235,.24);border-color:rgba(88,166,255,.5)}
  .cnt{font-size:11px;padding:0 5px;border-radius:999px;background:#0d1117;border:1px solid var(--border);color:var(--muted)}
  .actions{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
  button,.btn-link{background:var(--accent);color:#fff;border:1px solid transparent;border-radius:8px;padding:6px 11px;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap}
  button:hover,.btn-link:hover{background:var(--accent-hi)}
  button.sec,.btn-link.sec{background:#21262d;border-color:var(--border);color:var(--text)}
  button.sec:hover,.btn-link.sec:hover{background:#30363d}
  /* ponytail: native <details> and <dialog> avoid custom dropdown/modal state JS */
  details.menu{position:relative}
  details.menu summary{list-style:none;cursor:pointer;padding:6px 10px;border-radius:8px;border:1px solid var(--border);background:#21262d;font-size:12.5px;font-weight:600;user-select:none;display:inline-flex;align-items:center}
  details.menu summary::-webkit-details-marker{display:none}
  details.menu[open] summary{background:#30363d}
  .pop{position:absolute;right:0;top:calc(100% + 6px);width:min(90vw,300px);padding:12px;border-radius:12px;background:var(--card);border:1px solid var(--border);box-shadow:0 12px 32px rgba(0,0,0,.6);display:grid;gap:8px;z-index:40}
  .pop label{display:grid;gap:3px;font-size:11.5px;color:var(--muted)}
  .pop input{width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:13px}
  .pop-links{display:flex;gap:6px;flex-wrap:wrap;padding-top:6px;border-top:1px solid var(--border)}
  .mob-only{display:none}
  .mob-dock{display:none}
  main{width:100%;max-width:1160px;margin:0 auto;padding:16px;display:grid;grid-template-columns:minmax(0,1fr);gap:18px}
  section{min-width:0;background:var(--card);border:1px solid var(--border);border-radius:12px;padding:16px;scroll-margin-top:116px}
  h2{margin:0 0 12px;font-size:16px}
  .stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}
  .stat{min-width:0;overflow-wrap:anywhere;background:var(--bg);border:1px solid var(--border);border-radius:8px;padding:10px 12px;font-size:13px}
  .meta{color:var(--muted);font-size:13px}
  pre{margin:0;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:14px;overflow-x:auto;font-size:12.5px;line-height:1.45}
  .mermaid-box{background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:14px;overflow:auto;max-height:70vh}
  .mermaid-box svg{max-width:100%;height:auto;display:block;margin:0 auto}
  .filter{width:100%;padding:10px 12px;margin-bottom:10px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);font-size:14px}
  .table-wrap{overflow-x:auto;border:1px solid var(--border);border-radius:10px}
  table{width:100%;border-collapse:collapse;font-size:13px;min-width:520px}
  th,td{text-align:left;padding:8px 12px;border-bottom:1px solid var(--border)}
  th{background:var(--bg);color:var(--muted);font-weight:600}
  tr:last-child td{border-bottom:0}
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-word}
  .badge{display:inline-block;padding:2px 8px;border-radius:999px;background:#21262d;border:1px solid var(--border);font-size:11.5px}
  dialog#export-dlg{border:1px solid var(--border);border-radius:14px;background:var(--card);color:var(--text);padding:18px;width:min(92vw,420px);box-shadow:0 20px 50px rgba(0,0,0,.7)}
  dialog#export-dlg::backdrop{background:rgba(0,0,0,.68);backdrop-filter:blur(4px)}
  .dlg-title{margin:0 0 6px;font-size:16px;font-weight:700}
  .dlg-sub{margin:0 0 12px;font-size:12px;color:var(--muted)}
  .opt-group{display:grid;gap:7px;margin-bottom:12px}
  .opt-card{display:flex;gap:10px;align-items:flex-start;padding:9px 11px;border-radius:10px;border:1px solid var(--border);background:var(--bg);cursor:pointer;font-size:12.5px}
  .opt-card input{width:auto;margin-top:3px;accent-color:var(--accent)}
  .opt-card strong{display:block;font-size:13px}
  .opt-card span{color:var(--muted);font-size:11.5px}
  .dlg-btns{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
  @media (max-width:760px){
    .nav-shell{padding:8px 12px;gap:6px}
    .nav-top{flex-wrap:nowrap}
    .brand-row{flex:1;flex-wrap:nowrap}
    .pill,.desktop-only,.nav-sub .links{display:none}
    .mob-only{display:flex}
    .nav-sub{justify-content:flex-start}
    .actions{width:100%;display:flex;flex-wrap:nowrap;gap:6px;align-items:center}
    .actions button,.actions summary{min-height:32px;padding:5px 10px;font-size:12px;border-radius:7px;flex:0 0 auto}
    .actions details.menu{margin-left:auto}
    .pop{right:0;left:auto;width:min(92vw,320px)}
    .pop input,.jump-form input,.filter{font-size:16px;min-height:42px}
    .jump-form{flex-direction:column;align-items:stretch}
    .jump-form input{width:100%}
    main{padding:12px 12px calc(72px + env(safe-area-inset-bottom));gap:14px}
    section{scroll-margin-top:104px;padding:12px}
    .stats{grid-template-columns:1fr}
    .table-wrap{border:0;overflow:visible}
    table,thead,tbody,tr,td{display:block;width:100%;min-width:0}
    thead{display:none}
    tbody{display:grid;grid-template-columns:minmax(0,1fr);gap:8px}
    tr{min-width:0;background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:10px 12px}
    tr[hidden]{display:none}
    td{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:4px 0;border:0}
    td::before{content:attr(data-label);color:var(--muted);font-size:11.5px;font-weight:600;flex:0 0 auto}
    td.mono{flex-direction:column;align-items:flex-start;gap:2px}
    .mob-dock{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:35;background:rgba(22,27,34,.96);backdrop-filter:blur(12px);border-top:1px solid var(--border);padding:6px 8px calc(6px + env(safe-area-inset-bottom));gap:4px;justify-content:space-between}
    .mob-dock a{flex:1 1 0;min-width:0;min-height:40px;justify-content:center;padding:6px 4px;background:#0d1117;border-color:var(--border);font-size:11.5px;font-weight:600}
  }
</style>
</head>
<body id="top">
<header class="nav">
  <div class="nav-shell">
    <div class="nav-top">
      <div class="brand-row">
        <a class="home-btn" href="/" title="Back to git-ctx home">← git-ctx</a>
        <span class="crumb"><a href="https://github.com/${repoPath}" target="_blank" rel="noopener">${esc(owner)}/${esc(repo)} ↗</a></span>
        <span class="pill">~${totalTokens.toLocaleString("en-US")} tokens · ${files.length} files</span>
      </div>
      <form class="jump-form desktop-only" data-jump-form aria-label="Switch repository">
        <input id="jump-desk" name="repo" class="jump-input" placeholder="Switch repo: owner/repo or URL" aria-label="Switch repository">
        <button class="sec" type="submit">Go</button>
      </form>
    </div>
    <div class="nav-sub">
      <nav class="links" aria-label="Sections">
        <a href="#overview" class="active">Overview</a>
        <a href="#tree">File Tree <span class="cnt">${tree.length}</span></a>
        <a href="#diagram">Diagram</a>
        <a href="#table">Table <span class="cnt">${files.length}</span></a>
        <a href="#source">Source</a>
        <a href="#top" title="Back to top">↑ Top</a>
      </nav>
      <div class="actions">
        <button id="copy-all" type="button">Copy</button>
        <button id="save-html" type="button">Save HTML</button>
        <button id="save-md" class="sec desktop-only" type="button">Save MD</button>
        <button id="save-txt" class="sec desktop-only" type="button">Save TXT</button>
        <button id="save-mmd" class="sec desktop-only" type="button">Save Mermaid</button>
        <details class="menu">
          <summary><span class="desktop-only">Options ▾</span><span class="mob-only">☰ More</span></summary>
          <div class="pop">
            <form class="jump-form mob-only" data-jump-form aria-label="Switch repository mobile">
              <input id="jump-mob" name="repo" class="jump-input" placeholder="Switch: owner/repo or URL" aria-label="Switch repository">
              <button class="sec" type="submit">Switch Repo</button>
            </form>
            <div class="pop-links mob-only">
              <button type="button" class="sec" data-proxy="save-md">Markdown (.md)</button>
              <button type="button" class="sec" data-proxy="save-txt">Text (.txt)</button>
              <button type="button" class="sec" data-proxy="save-mmd">Mermaid (.mmd)</button>
            </div>
            <form id="opts-form" style="display:grid;gap:8px">
              <label>Branch<input id="opt-branch" placeholder="HEAD"></label>
              <label>Max Tokens<input id="opt-tokens" type="number" min="1000" max="200000" value="50000" list="token-presets"><datalist id="token-presets"><option value="10000"><option value="50000"><option value="100000"><option value="200000"></datalist></label>
              <label>Subfolder Path<input id="opt-path" placeholder="src/"></label>
              <label>Extensions (csv)<input id="opt-ext" placeholder="ts,md"></label>
              <button type="submit">Reload Digest</button>
            </form>
            <div class="pop-links">
              <a class="btn-link sec" href="?format=md">Raw MD ↗</a>
              <a class="btn-link sec" href="?format=json">Raw JSON ↗</a>
            </div>
          </div>
        </details>
      </div>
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
    <pre id="tree-src">${esc(tree.join("\n"))}</pre>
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
<nav class="mob-dock" aria-label="Mobile Sections">
  <a href="#overview" class="active">Overview</a>
  <a href="#tree">Tree</a>
  <a href="#diagram">Diagram</a>
  <a href="#table">Table</a>
  <a href="#source">Source</a>
  <a href="#top" title="Back to top">↑</a>
</nav>
<dialog id="export-dlg" aria-labelledby="dlg-title">
  <form id="export-form" method="dialog">
    <h3 id="dlg-title" class="dlg-title">Export Standalone HTML</h3>
    <p class="dlg-sub">Saves a clean offline document without the app toolbar or buttons.</p>
    <div class="opt-group">
      <label class="opt-card"><input type="radio" name="exp-mode" value="ppt" checked><div><strong>PPT Presentation (.html)</strong><span>Slide cards with tables, diagram &amp; charts</span></div></label>
      <label class="opt-card"><input type="radio" name="exp-mode" value="doc"><div><strong>Document HTML (.html)</strong><span>Clean editorial technical HTML layout</span></div></label>
      <label class="opt-card"><input type="radio" name="exp-mode" value="black"><div><strong>Pure Black Blank Digest (.html)</strong><span>#000000 minimal high-contrast HTML</span></div></label>
      <label class="opt-card"><input type="radio" name="exp-mode" value="md"><div><strong>Markdown Document (.md)</strong><span>Portable .md with tables, Mermaid &amp; code</span></div></label>
    </div>
    <div class="opt-group">
      <label class="opt-card"><input type="radio" name="exp-scope" value="complete" checked><div><strong>Complete Geometrical Format</strong><span>Auto tables, repository diagram &amp; graphs</span></div></label>
      <label class="opt-card"><input type="radio" name="exp-scope" value="digest"><div><strong>Digest Only</strong><span>Summary, file tree &amp; source code</span></div></label>
    </div>
    <div class="dlg-btns">
      <button id="exp-cancel" type="button" class="sec">Cancel</button>
      <button id="exp-confirm" type="submit">Download .html</button>
    </div>
  </form>
</dialog>
<script>
const REPO_SLUG = ${slugLiteral};
const EXPORT_META = ${metaLiteral};
const getText = (id) => document.getElementById(id)?.textContent || '';
const escH = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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

function buildBarSvg(title, items, labelKey, valKey, accent) {
  if (!items.length) return '';
  const maxVal = Math.max(...items.map((x) => x[valKey]), 1);
  const rowH = 26, padTop = 26, w = 620, barX = 185, barMaxW = 335;
  const h = padTop + items.length * rowH + 10;
  const rows = items.map((item, idx) => {
    const y = padTop + idx * rowH;
    const bw = Math.max(4, Math.round((item[valKey] / maxVal) * barMaxW));
    const lbl = String(item[labelKey]);
    const shortLbl = lbl.length > 24 ? '…' + lbl.slice(-23) : lbl;
    return \`<text x="6" y="\${y + 13}" fill="#c9d1d9" font-size="11" font-family="system-ui,sans-serif">\${escH(shortLbl)}</text>\` +
      \`<rect x="\${barX}" y="\${y + 2}" width="\${bw}" height="14" rx="4" fill="\${accent}"/>\` +
      \`<text x="\${barX + bw + 8}" y="\${y + 13}" fill="#8b949e" font-size="10.5" font-family="ui-monospace,monospace">\${item[valKey].toLocaleString('en-US')}</text>\`;
  }).join('');
  return \`<svg viewBox="0 0 \${w} \${h}" width="100%" role="img" aria-label="\${escH(title)}"><text x="6" y="16" fill="#e6edf3" font-size="12" font-weight="700" font-family="system-ui,sans-serif">\${escH(title)}</text>\${rows}</svg>\`;
}

function buildExportMarkdown(scope) {
  const m = EXPORT_META;
  const lines = [
    \`# \${m.owner}/\${m.repo}\`,
    \`\`,
    \`> **Files:** \${m.rows.length} digested / \${m.treeCount} total paths · **Est. Tokens:** ~\${m.totalTokens.toLocaleString('en-US')}\`,
    \`\`
  ];
  if (scope === 'complete') {
    lines.push(
      \`## Repository Architecture Diagram\`,
      \`\`,
      '\`\`\`mermaid',
      getText('mermaid-src'),
      '\`\`\`',
      \`\`,
      \`## Category Summary\`,
      \`\`,
      \`| Role/Category | Files | Est. Tokens | Share |\`,
      \`| --- | ---: | ---: | ---: |\`,
      ...m.roles.map((r) => {
        const pct = m.totalTokens ? Math.round((r.tokens / m.totalTokens) * 100) : 0;
        return \`| \${r.role} | \${r.count} | \${r.tokens.toLocaleString('en-US')} | \${pct}% |\`;
      }),
      \`\`,
      \`## Files Table\`,
      \`\`,
      \`| Path | Ext | Est. Tokens | Role/Category |\`,
      \`| --- | --- | ---: | --- |\`,
      ...m.rows.map((r) => \`| \${r.path} | \${r.ext} | \${r.tokens.toLocaleString('en-US')} | \${r.role} |\`),
      \`\`
    );
  }
  lines.push(\`## Source\`, \`\`, getText('raw-source'));
  return lines.join('\\n');
}

function buildExportHtml(mode, scope) {
  const m = EXPORT_META;
  const isComplete = scope === 'complete';
  const svgEl = document.querySelector('#mermaid-out svg');
  const diagramHtml = svgEl ? svgEl.outerHTML : \`<pre>\${escH(getText('mermaid-src'))}</pre>\`;
  const roleChart = buildBarSvg('Token Distribution by Role/Category', m.roles, 'role', 'tokens', '#1f6feb');
  const fileChart = buildBarSvg('Top Files by Estimated Tokens', m.topFiles, 'path', 'tokens', '#2ea043');
  const tableRowsHtml = m.rows.map((r) =>
    \`<tr><td class="mono">\${escH(r.path)}</td><td>\${escH(r.ext)}</td><td>\${r.tokens.toLocaleString('en-US')}</td><td>\${escH(r.role)}</td></tr>\`
  ).join('');
  const roleRowsHtml = m.roles.map((r) => {
    const pct = m.totalTokens ? Math.round((r.tokens / m.totalTokens) * 100) : 0;
    return \`<tr><td>\${escH(r.role)}</td><td>\${r.count}</td><td>\${r.tokens.toLocaleString('en-US')}</td><td>\${pct}%</td></tr>\`;
  }).join('');

  const themeCss = mode === 'black'
    ? 'body{background:#000;color:#f0f6fc} .block{background:#000;border:1px solid #222;border-radius:8px;padding:18px;margin-bottom:18px} pre,table,th,td{background:#000;border-color:#262626}'
    : mode === 'ppt'
    ? 'body{background:#090d16;color:#f0f6fc} .doc{max-width:1040px} .block{background:linear-gradient(155deg,#131b2e,#0f1523);border:1px solid #2d3b59;border-radius:16px;padding:26px;margin-bottom:24px;box-shadow:0 16px 40px rgba(0,0,0,.45)} .slide-tag{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#79c0ff;margin-bottom:8px}'
    : 'body{background:#0d1117;color:#e6edf3} .doc{max-width:860px} .block{background:#161b22;border:1px solid #30363d;border-radius:10px;padding:20px;margin-bottom:18px}';

  const slideTag = (n, total) => mode === 'ppt' ? \`<div class="slide-tag">Slide \${n} of \${total} · \${escH(m.owner)}/\${escH(m.repo)}</div>\` : '';
  const totalSlides = isComplete ? 5 : 3;

  const geoSections = isComplete ? \`
    <section class="block">
      \${slideTag(2, totalSlides)}
      <h2>Repository Architecture Diagram</h2>
      <p class="desc">Direction: Automated flowchart mapping folders and source modules in \${escH(m.owner)}/\${escH(m.repo)}.</p>
      <div class="viz">\${diagramHtml}</div>
    </section>
    <section class="block">
      \${slideTag(3, totalSlides)}
      <h2>Token &amp; Category Graphs</h2>
      <p class="desc">Description: Visual breakdown of token weight by file category and largest digested files.</p>
      <div class="viz-grid">
        <div class="viz">\${roleChart}</div>
        <div class="viz">\${fileChart}</div>
      </div>
      <h3>Category Summary Table</h3>
      <p class="desc">Comment: Aggregated file count, token total, and share per category.</p>
      <div class="twrap"><table><thead><tr><th>Role/Category</th><th>Files</th><th>Est. Tokens</th><th>Share</th></tr></thead><tbody>\${roleRowsHtml}</tbody></table></div>
    </section>
    <section class="block">
      \${slideTag(4, totalSlides)}
      <h2>Files Inventory Table</h2>
      <p class="desc">Description: Complete geometric inventory of every digested file, extension, and token estimate.</p>
      <div class="twrap"><table><thead><tr><th>Path</th><th>Extension</th><th>Est. Tokens</th><th>Role/Category</th></tr></thead><tbody>\${tableRowsHtml}</tbody></table></div>
    </section>\` : \`
    <section class="block">
      \${slideTag(2, totalSlides)}
      <h2>File Tree</h2>
      <p class="desc">Description: Complete list of repository text paths discovered during digest.</p>
      <pre>\${escH(getText('tree-src'))}</pre>
    </section>\`;

  return \`<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>\${escH(m.owner)}/\${escH(m.repo)} — Repository Digest</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:20px 14px 40px;font-family:system-ui,-apple-system,sans-serif;line-height:1.55}
  .doc{max-width:960px;margin:0 auto}
  h1,h2,h3{overflow-wrap:anywhere}
  h1{font-size:24px;font-weight:700;text-decoration:underline;text-underline-offset:6px;margin:0 0 10px}
  h2{font-size:19px;font-weight:700;text-decoration:underline;text-underline-offset:5px;margin:0 0 8px}
  h3{font-size:14.5px;font-weight:700;text-decoration:underline;text-underline-offset:4px;margin:14px 0 6px}
  .desc,.comment{font-size:11px;font-weight:700;color:#9da7b3;margin:0 0 10px}
  pre,code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:400;line-height:1.45}
  pre{margin:0;padding:12px;border-radius:8px;border:1px solid #30363d;background:#0d1117;overflow-x:auto;white-space:pre-wrap;word-break:break-word}
  .twrap{overflow-x:auto;border:1px solid #30363d;border-radius:8px;margin-top:8px}
  table{width:100%;border-collapse:collapse;font-size:12px}
  th,td{text-align:left;padding:7px 10px;border-bottom:1px solid #30363d}
  th{font-weight:700;color:#9da7b3}
  tr:last-child td{border-bottom:0}
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:400;word-break:break-word}
  .viz-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;margin-bottom:12px}
  .viz{padding:10px;border:1px solid #30363d;border-radius:8px;background:#0d1117;overflow-x:auto}
  .viz svg{max-width:100%;height:auto;display:block;margin:0 auto}
  .kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:10px}
  .kpi{padding:10px;border:1px solid #30363d;border-radius:8px;background:#0d1117}
  .kpi b{font-size:18px;display:block}
  \${themeCss}
</style>
</head>
<body>
<main class="doc">
  <section class="block">
    \${slideTag(1, totalSlides)}
    <h1>\${escH(m.owner)}/\${escH(m.repo)}</h1>
    <p class="desc">Description: Standalone offline repository digest (\${escH(mode.toUpperCase())} · \${escH(scope)}) exported without app UI.</p>
    <div class="kpis">
      <div class="kpi"><span class="comment">Digested Files</span><b>\${m.rows.length}</b></div>
      <div class="kpi"><span class="comment">Tree Paths</span><b>\${m.treeCount}</b></div>
      <div class="kpi"><span class="comment">Est. Tokens</span><b>~\${m.totalTokens.toLocaleString('en-US')}</b></div>
      <div class="kpi"><span class="comment">Categories</span><b>\${m.roles.length}</b></div>
    </div>
  </section>
  \${geoSections}
  <section class="block">
    \${slideTag(totalSlides, totalSlides)}
    <h2>Repository Source Code</h2>
    <p class="desc">Directions: Copy-ready source files formatted in extra-small regular monospace.</p>
    <pre>\${escH(getText('raw-source'))}</pre>
  </section>
</main>
</body>
</html>\`;
}

document.getElementById('copy-all')?.addEventListener('click', (e) => {
  const btn = e.currentTarget;
  navigator.clipboard.writeText(getText('raw-source')).then(() => {
    btn.textContent = 'Copied!';
    setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
  });
});

const dlg = document.getElementById('export-dlg');
document.getElementById('save-html')?.addEventListener('click', () => {
  if (dlg?.showModal) dlg.showModal();
  else downloadFile(\`\${REPO_SLUG}.html\`, buildExportHtml('ppt', 'complete'), 'text/html;charset=utf-8');
});
document.getElementById('exp-cancel')?.addEventListener('click', () => dlg?.close());
dlg?.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
const confirmBtn = document.getElementById('exp-confirm');
document.querySelectorAll('input[name="exp-mode"]').forEach((r) => {
  r.addEventListener('change', () => {
    if (confirmBtn) confirmBtn.textContent = r.value === 'md' ? 'Download .md' : 'Download .html';
  });
});
document.getElementById('export-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const mode = document.querySelector('input[name="exp-mode"]:checked')?.value || 'ppt';
  const scope = document.querySelector('input[name="exp-scope"]:checked')?.value || 'complete';
  if (mode === 'md') {
    dlg?.close();
    downloadFile(\`\${REPO_SLUG}.md\`, buildExportMarkdown(scope), 'application/octet-stream');
    return;
  }
  if (scope === 'complete' && window.__mermaidReady) await window.__mermaidReady;
  dlg?.close();
  downloadFile(\`\${REPO_SLUG}-\${mode}.html\`, buildExportHtml(mode, scope), 'text/html;charset=utf-8');
});

for (const [id, srcId, ext, mime] of [
  ['save-md', 'raw-source', 'md', 'application/octet-stream'],
  ['save-txt', 'raw-source', 'txt', 'text/plain;charset=utf-8'],
  ['save-mmd', 'mermaid-src', 'mmd', 'application/octet-stream']
]) {
  document.getElementById(id)?.addEventListener('click', () => {
    downloadFile(\`\${REPO_SLUG}.\${ext}\`, getText(srcId), mime);
  });
}

document.querySelectorAll('[data-proxy]').forEach((btn) => {
  btn.addEventListener('click', () => document.getElementById(btn.getAttribute('data-proxy'))?.click());
});

document.getElementById('table-filter')?.addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  for (const row of document.querySelectorAll('#table-body tr')) {
    row.hidden = q ? !row.textContent.toLowerCase().includes(q) : false;
  }
});

document.querySelectorAll('[data-jump-form]').forEach((form) => {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = (form.querySelector('.jump-input')?.value || '').trim().replace(/^https?:\\/\\/(?:www\\.)?github\\.com\\//i, '');
    const m = val.match(/^([A-Za-z0-9_.-]+)\\/([A-Za-z0-9_.-]+)/);
    if (!m) return alert('Enter owner/repo or GitHub URL');
    location.href = \`/\${m[1]}/\${m[2].replace(/\\.git$/, '')}\`;
  });
});

(() => {
  const q = new URLSearchParams(location.search);
  const b = document.getElementById('opt-branch');
  const t = document.getElementById('opt-tokens');
  const p = document.getElementById('opt-path');
  const ex = document.getElementById('opt-ext');
  if (b && q.get('branch')) b.value = q.get('branch');
  if (t && q.get('maxTokens')) t.value = q.get('maxTokens');
  if (p && q.get('path')) p.value = q.get('path');
  if (ex && q.get('ext')) ex.value = q.get('ext');
  document.getElementById('opts-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = new URLSearchParams();
    next.set('format', 'html');
    for (const [el, k] of [[b, 'branch'], [t, 'maxTokens'], [p, 'path'], [ex, 'ext']]) {
      const v = el?.value?.trim();
      if (v) next.set(k, v);
    }
    location.search = next.toString();
  });
})();

if ('IntersectionObserver' in window) {
  const allLinks = [...document.querySelectorAll('.links a[href^="#"], .mob-dock a[href^="#"]')];
  const obs = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      for (const a of allLinks) {
        const target = a.getAttribute('href').slice(1);
        if (target !== 'top') a.classList.toggle('active', target === entry.target.id);
      }
    }
  }, { rootMargin: '-20% 0px -65% 0px' });
  document.querySelectorAll('main section[id]').forEach((s) => obs.observe(s));
}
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
