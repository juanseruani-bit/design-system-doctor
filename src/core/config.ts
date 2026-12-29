import fs from "node:fs";
import path from "node:path";
import type { DoctorConfig, PlatformSourceConfig } from "../types.js";
import { safeReadText, toPosixPath } from "./fs-utils.js";

const CONFIG_FILENAMES = ["ds-doctor.config.json", ".ds-doctor.json"];

export function loadOrDetectConfig(
  rootDir: string,
  explicitConfigPath?: string
): { config: DoctorConfig; configPath?: string; autoDetected: boolean } {
  const absRoot = path.resolve(rootDir);

  const candidates = explicitConfigPath
    ? [path.resolve(absRoot, explicitConfigPath)]
    : CONFIG_FILENAMES.map((f) => path.join(absRoot, f));

  for (const candidate of candidates) {
    const raw = safeReadText(candidate);
    if (raw) {
      const parsed = JSON.parse(raw) as DoctorConfig;
      const merged = fillConfigDefaults(absRoot, parsed);
      return {
        config: merged,
        configPath: candidate,
        autoDetected: false,
      };
    }
  }

  return {
    config: detectConfig(absRoot),
    autoDetected: true,
  };
}

export function detectConfig(absRoot: string): DoctorConfig {
  const name = inferProjectName(absRoot);
  const components = detectComponentSources(absRoot);
  const tokens = detectTokenSources(absRoot);
  const designMd = detectFirstExisting(absRoot, ["DESIGN.md", "design.md", "docs/DESIGN.md"]) ?? "DESIGN.md";
  const adrDir = detectFirstExistingDir(absRoot, ["docs/adr", "adr", "docs/adrs"]) ?? "docs/adr";
  const changelog = detectFirstExisting(absRoot, ["CHANGELOG.md", "changelog.md"]) ?? "CHANGELOG.md";

  return {
    name,
    tokens,
    components,
    designMd,
    adrDir,
    changelog,
    ignore: ["__tests__", ".test.", ".spec.", ".stories."],
  };
}

function fillConfigDefaults(absRoot: string, partial: DoctorConfig): DoctorConfig {
  const detected = detectConfig(absRoot);
  return {
    name: partial.name ?? detected.name,
    tokens: partial.tokens && partial.tokens.length > 0 ? partial.tokens : detected.tokens,
    components:
      partial.components && partial.components.length > 0
        ? partial.components
        : detected.components,
    designMd: partial.designMd ?? detected.designMd,
    adrDir: partial.adrDir ?? detected.adrDir,
    changelog: partial.changelog ?? detected.changelog,
    ignore: partial.ignore ?? detected.ignore,
  };
}

function inferProjectName(absRoot: string): string {
  const pkgRaw = safeReadText(path.join(absRoot, "package.json"));
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw) as { name?: string };
      if (pkg.name && typeof pkg.name === "string") {
        return pkg.name;
      }
    } catch {
      // fall back to folder name
    }
  }
  return path.basename(absRoot);
}

function inferPackageName(absRoot: string, relComponentDir: string): string | undefined {
  let current = path.resolve(absRoot, relComponentDir);
  const stopAt = path.resolve(absRoot);

  while (current.startsWith(stopAt) && current !== stopAt) {
    const pkgPath = path.join(current, "package.json");
    const raw = safeReadText(pkgPath);
    if (raw) {
      try {
        const pkg = JSON.parse(raw) as { name?: string };
        if (pkg.name) return pkg.name;
      } catch {
        // ignore invalid package.json
      }
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }

  return undefined;
}

function detectComponentSources(absRoot: string): PlatformSourceConfig[] {
  const sources: PlatformSourceConfig[] = [];

  // 1. Monorepo multi-platform layout (e.g. packages/web, packages/mobile, packages/ui)
  const monorepoCandidates: Array<{ platform: string; relPath: string }> = [
    { platform: "web", relPath: "packages/web/src/components" },
    { platform: "web", relPath: "packages/web/components" },
    { platform: "mobile", relPath: "packages/mobile/src/components" },
    { platform: "mobile", relPath: "packages/mobile/components" },
    { platform: "shared", relPath: "packages/ui/src/components" },
    { platform: "shared", relPath: "packages/ui/components" },
    { platform: "shared", relPath: "packages/components/src" },
  ];

  const seenPlatforms = new Set<string>();
  for (const candidate of monorepoCandidates) {
    const full = path.join(absRoot, candidate.relPath);
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      const key = `${candidate.platform}:${candidate.relPath}`;
      if (seenPlatforms.has(key)) continue;
      seenPlatforms.add(key);

      const existing = sources.find((s) => s.platform === candidate.platform);
      if (existing) {
        existing.paths.push(candidate.relPath);
      } else {
        sources.push({
          platform: candidate.platform,
          packageName: inferPackageName(absRoot, candidate.relPath),
          paths: [candidate.relPath],
        });
      }
    }
  }

  if (sources.length > 0) return sources;

  // 2. Single-app / shadcn/ui / design-system folder conventions (prefer ui primitives over full app)
  const singleAppCandidates = [
    "src/components/ui",
    "components/ui",
    "src/design-system/components",
    "src/design-system",
    "src/ui",
    "src/components",
    "components",
  ];

  for (const relPath of singleAppCandidates) {
    const full = path.join(absRoot, relPath);
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      sources.push({
        platform: "web",
        packageName: inferPackageName(absRoot, relPath),
        paths: [relPath],
      });
      break;
    }
  }

  return sources;
}

function detectTokenSources(absRoot: string): string[] {
  const found: string[] = [];
  const addIfExists = (relPath: string) => {
    const full = path.join(absRoot, relPath);
    if (fs.existsSync(full)) {
      const normalized = toPosixPath(relPath);
      if (!found.includes(normalized)) found.push(normalized);
    }
  };

  // Dedicated token directories (JSON / W3C / CSS)
  const dirCandidates = [
    "tokens",
    "packages/tokens/dist/json",
    "packages/tokens/json",
    "packages/tokens/tokens",
    "src/tokens",
    "design-tokens",
  ];
  for (const dir of dirCandidates) {
    addIfExists(dir);
  }

  // Common CSS variable stylesheets (Tailwind / shadcn / Vite / Next)
  const cssCandidates = [
    "src/index.css",
    "src/globals.css",
    "src/styles/globals.css",
    "src/styles/tokens.css",
    "app/globals.css",
    "styles/globals.css",
    "styles/tokens.css",
  ];
  for (const cssFile of cssCandidates) {
    const content = safeReadText(path.join(absRoot, cssFile));
    if (content && /--[a-zA-Z0-9_-]+\s*:/.test(content)) {
      addIfExists(cssFile);
    }
  }

  return found;
}

function detectFirstExisting(absRoot: string, relPaths: string[]): string | null {
  for (const rel of relPaths) {
    const full = path.join(absRoot, rel);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return toPosixPath(rel);
    }
  }
  return null;
}

function detectFirstExistingDir(absRoot: string, relPaths: string[]): string | null {
  for (const rel of relPaths) {
    const full = path.join(absRoot, rel);
    if (fs.existsSync(full) && fs.statSync(full).isDirectory()) {
      return toPosixPath(rel);
    }
  }
  return null;
}
