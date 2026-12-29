import fs from "node:fs";
import path from "node:path";

const DEFAULT_IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".turbo",
  "coverage",
  ".cache",
]);

export function toPosixPath(p: string): string {
  return p.split(path.sep).join("/");
}

export function relativePosix(rootDir: string, absPath: string): string {
  return toPosixPath(path.relative(rootDir, absPath));
}

export function safeReadText(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      return null;
    }
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

export function walkFiles(
  dir: string,
  options: {
    extensions?: string[];
    ignoreSubstrings?: string[];
    allowDistDir?: boolean;
  } = {}
): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;

  const stat = fs.statSync(dir);
  if (stat.isFile()) {
    return matchesFile(dir, options) ? [dir] : [];
  }

  const stack = [dir];
  const ignoreSubstrings = options.ignoreSubstrings ?? [];

  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      const posix = toPosixPath(fullPath);

      if (ignoreSubstrings.some((sub) => sub && posix.includes(sub))) {
        continue;
      }

      if (entry.isDirectory()) {
        if (entry.name === "dist" && options.allowDistDir) {
          stack.push(fullPath);
          continue;
        }
        if (DEFAULT_IGNORED_DIRS.has(entry.name)) {
          continue;
        }
        stack.push(fullPath);
      } else if (entry.isFile() && matchesFile(fullPath, options)) {
        results.push(fullPath);
      }
    }
  }

  return results.sort((a, b) => toPosixPath(a).localeCompare(toPosixPath(b)));
}

function matchesFile(
  filePath: string,
  options: { extensions?: string[]; ignoreSubstrings?: string[] }
): boolean {
  const posix = toPosixPath(filePath);
  if (options.ignoreSubstrings?.some((sub) => sub && posix.includes(sub))) {
    return false;
  }
  if (!options.extensions || options.extensions.length === 0) {
    return true;
  }
  const lower = posix.toLowerCase();
  return options.extensions.some((ext) => lower.endsWith(ext.toLowerCase()));
}
