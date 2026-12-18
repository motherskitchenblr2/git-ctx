import { unzipSync, strFromU8 } from "fflate";

const IGNORE_EXT = new Set([
  "png", "jpg", "jpeg", "gif", "webp", "ico", "svg", "mp4", "webm",
  "mp3", "wav", "pdf", "zip", "tar", "gz", "woff", "woff2", "ttf", "lock"
]);
const IGNORE_DIRS = ["node_modules/", ".git/", "dist/", "build/", ".next/"];

export interface RepoFile { path: string; content: string; tokens: number; }

export function parseZip(
  buffer: ArrayBuffer,
  opts: { maxTokens: number; basePath: string; extFilter: Set<string> | null }
): { tree: string[]; files: RepoFile[]; totalTokens: number } {
  const unzipped = unzipSync(new Uint8Array(buffer));
  const files: RepoFile[] = [];
  const tree: string[] = [];
  let totalTokens = 0;

  for (const [rawPath, bytes] of Object.entries(unzipped)) {
    const slashIdx = rawPath.indexOf("/");
    const path = slashIdx >= 0 ? rawPath.slice(slashIdx + 1) : rawPath;
    if (!path || path.endsWith("/")) continue;
    if (opts.basePath && !path.startsWith(opts.basePath)) continue;
    if (IGNORE_DIRS.some((d) => path.includes(d))) continue;

    const ext = path.includes(".") ? path.split(".").pop()!.toLowerCase() : "";
    if (IGNORE_EXT.has(ext) || path.endsWith("package-lock.json")) continue;
    if (opts.extFilter && !opts.extFilter.has(ext)) continue;

    tree.push(path);
    const content = strFromU8(bytes);
    const tokens = Math.ceil(content.length / 4);
    if (totalTokens + tokens > opts.maxTokens) continue;

    totalTokens += tokens;
    files.push({ path, content, tokens });
  }
  return { tree, files, totalTokens };
}
