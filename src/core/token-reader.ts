import path from "node:path";
import type {
  HardcodedValueFinding,
  TokenAudit,
  TokenCategory,
  TokenEntry,
  TokenTier,
} from "../types.js";
import { relativePosix, safeReadText, walkFiles } from "./fs-utils.js";

const IGNORED_JSON_BASENAMES = new Set([
  "package.json",
  "package-lock.json",
  "tsconfig.json",
  "tsconfig.base.json",
  "vercel.json",
  "ds-doctor.config.json",
]);

const SEMANTIC_CATEGORY_MAP: Array<{ category: TokenCategory; pattern: RegExp }> = [
  { category: "feedback", pattern: /(^|[.\-_])(feedback|success|warning|danger|destructive|error|info)([.\-_]|$)/i },
  { category: "action", pattern: /(^|[.\-_])(action|primary|secondary|accent|interactive|link|cta|ring)([.\-_]|$)/i },
  { category: "border", pattern: /(^|[.\-_])(border|divider|outline|stroke|input)([.\-_]|$)/i },
  { category: "text", pattern: /(^|[.\-_])(text|foreground|fg|muted-foreground|ink)([.\-_]|$)/i },
  { category: "bg", pattern: /(^|[.\-_])(bg|background|surface|canvas|overlay|card|popover|muted)([.\-_]|$)/i },
  { category: "spacing", pattern: /(^|[.\-_])(space|spacing|gap|padding|margin)([.\-_]|$)/i },
  { category: "radius", pattern: /(^|[.\-_])(radius|rounded)([.\-_]|$)/i },
  { category: "typography", pattern: /(^|[.\-_])(font|typography|text-size|leading|tracking)([.\-_]|$)/i },
];

const PRIMITIVE_COLOR_PATTERN =
  /(^|[.\-_])(slate|gray|grey|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)[.\-_]?\d{2,3}($|[.\-_])/i;

const COLOR_CATEGORIES = new Set<TokenCategory>(["bg", "text", "border", "action", "feedback"]);

export function auditTokens(
  rootDir: string,
  tokenSources: string[],
  componentFiles: string[],
  ignoreSubstrings: string[] = []
): TokenAudit {
  const absRoot = path.resolve(rootDir);
  const filesScanned: string[] = [];
  const tokens: TokenEntry[] = [];

  // Track mode groups for parity checks: groupKey -> { light: Set<name>, dark: Set<name> }
  const modeGroups = new Map<string, { light: Set<string>; dark: Set<string> }>();

  for (const source of tokenSources) {
    const absSource = path.resolve(absRoot, source);
    const allowDistDir = source.includes("dist");
    const files = walkFiles(absSource, {
      extensions: [".css", ".scss", ".json"],
      ignoreSubstrings,
      allowDistDir,
    });

    for (const file of files) {
      const base = path.basename(file).toLowerCase();
      if (IGNORED_JSON_BASENAMES.has(base)) continue;

      const content = safeReadText(file);
      if (!content) continue;

      const relFile = relativePosix(absRoot, file);
      if (filesScanned.includes(relFile)) continue;
      filesScanned.push(relFile);

      if (base.endsWith(".css") || base.endsWith(".scss")) {
        const cssTokens = parseCssTokens(content, relFile);
        tokens.push(...cssTokens);
        for (const t of cssTokens) {
          if (t.mode === "light" || t.mode === "dark") {
            const groupKey = relFile;
            const group = getOrCreateModeGroup(modeGroups, groupKey);
            group[t.mode].add(t.name);
          }
        }
      } else if (base.endsWith(".json")) {
        const jsonTokens = parseJsonTokens(content, relFile);
        tokens.push(...jsonTokens);
        const mode = inferModeFromFilename(relFile);
        if (mode === "light" || mode === "dark") {
          const groupKey = normalizeModeGroupKey(relFile);
          const group = getOrCreateModeGroup(modeGroups, groupKey);
          for (const t of jsonTokens) {
            group[mode].add(t.name);
          }
        }
      }
    }
  }

  const semanticTokens = tokens.filter((t) => t.tier === "semantic");
  const primitiveTokens = tokens.filter((t) => t.tier === "primitive");
  const semanticCategoriesFound = Array.from(
    new Set(
      semanticTokens
        .map((t) => t.category)
        .filter((c) => COLOR_CATEGORIES.has(c))
    )
  );

  const hasLightMode = tokens.some((t) => t.mode === "light");
  const hasDarkMode = tokens.some((t) => t.mode === "dark");
  const modeParityGaps = computeModeParityGaps(modeGroups);

  const hardcodedFindings = scanHardcodedValues(absRoot, componentFiles);

  return {
    filesScanned,
    tokens,
    semanticCount: semanticTokens.length,
    primitiveCount: primitiveTokens.length,
    semanticCategoriesFound,
    hasLightMode,
    hasDarkMode,
    modeParityGaps,
    hardcodedFindings,
  };
}

function getOrCreateModeGroup(
  map: Map<string, { light: Set<string>; dark: Set<string> }>,
  key: string
) {
  let group = map.get(key);
  if (!group) {
    group = { light: new Set(), dark: new Set() };
    map.set(key, group);
  }
  return group;
}

function normalizeModeGroupKey(relFile: string): string {
  return relFile
    .replace(/([.\-_])(light|dark)(?=[.\-_]|$)/gi, "$1<mode>")
    .toLowerCase();
}

function inferModeFromFilename(relFile: string): "light" | "dark" | "default" {
  if (/(^|[.\-_/])dark([.\-_/]|$)/i.test(relFile)) return "dark";
  if (/(^|[.\-_/])light([.\-_/]|$)/i.test(relFile)) return "light";
  return "default";
}

function computeModeParityGaps(
  modeGroups: Map<string, { light: Set<string>; dark: Set<string> }>
): string[] {
  const gaps: string[] = [];

  for (const [groupKey, { light, dark }] of modeGroups.entries()) {
    if (light.size === 0 || dark.size === 0) continue;

    // Only flag missing keys in dark when light has them (or vice versa)
    const missingInDark: string[] = [];
    for (const key of light) {
      if (!dark.has(key)) missingInDark.push(key);
    }
    const missingInLight: string[] = [];
    for (const key of dark) {
      if (!light.has(key)) missingInLight.push(key);
    }

    // If a CSS file overrides only a few dark vars inside `.dark {}`, still report color token gaps
    for (const key of missingInDark) {
      if (groupKey.endsWith(".css") || groupKey.endsWith(".scss")) {
        const cat = classifyCategory(key);
        if (!COLOR_CATEGORIES.has(cat)) continue;
      }
      gaps.push(`${key} (present in light, missing in dark — ${groupKey})`);
    }
    for (const key of missingInLight) {
      if (groupKey.endsWith(".css") || groupKey.endsWith(".scss")) {
        const cat = classifyCategory(key);
        if (!COLOR_CATEGORIES.has(cat)) continue;
      }
      gaps.push(`${key} (present in dark, missing in light — ${groupKey})`);
    }
  }

  return gaps.sort();
}

export function parseCssTokens(content: string, relFile: string): TokenEntry[] {
  const cleaned = content.replace(/\/\*[\s\S]*?\*\//g, "");
  const entries: TokenEntry[] = [];

  // Track brace blocks so we know whether a `--var` is inside `.dark` or `:root`
  const blockRegex = /([^{}]+)\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  let matchedBlocks = false;

  while ((match = blockRegex.exec(cleaned)) !== null) {
    matchedBlocks = true;
    const selector = match[1].trim();
    const body = match[2];

    const isDark = /(\.dark\b|data-theme=["']dark["']|prefers-color-scheme:\s*dark)/i.test(selector);
    const isRoot = /:root\b|\.light\b|data-theme=["']light["']/i.test(selector);
    const mode: "light" | "dark" | "default" = isDark ? "dark" : isRoot ? "light" : "default";

    const varRegex = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g;
    let varMatch: RegExpExecArray | null;
    while ((varMatch = varRegex.exec(body)) !== null) {
      const name = varMatch[1].trim();
      const value = varMatch[2].trim();
      entries.push({
        name,
        value,
        format: "css-var",
        tier: classifyTier(name),
        category: classifyCategory(name),
        mode,
        file: relFile,
      });
    }
  }

  // Fallback for nested `@media (prefers-color-scheme: dark)` blocks
  if (!matchedBlocks) {
    const varRegex = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g;
    let varMatch: RegExpExecArray | null;
    while ((varMatch = varRegex.exec(cleaned)) !== null) {
      const name = varMatch[1].trim();
      const value = varMatch[2].trim();
      entries.push({
        name,
        value,
        format: "css-var",
        tier: classifyTier(name),
        category: classifyCategory(name),
        mode: inferModeFromFilename(relFile),
        file: relFile,
      });
    }
  }

  return entries;
}

export function parseJsonTokens(content: string, relFile: string): TokenEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return [];
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [];
  }

  const mode = inferModeFromFilename(relFile);
  const entries: TokenEntry[] = [];

  function visit(node: Record<string, unknown>, prefix: string[]) {
    // W3C Design Tokens format: { "$value": "#fff", "$type": "color" }
    if ("$value" in node && (typeof node.$value === "string" || typeof node.$value === "number")) {
      const name = prefix.join(".");
      if (name) {
        entries.push({
          name,
          value: String(node.$value),
          format: "w3c-json",
          tier: classifyTier(name),
          category: classifyCategory(name),
          mode,
          file: relFile,
        });
      }
      return;
    }

    for (const [key, val] of Object.entries(node)) {
      if (key.startsWith("$")) continue;
      if (typeof val === "string" || typeof val === "number") {
        const name = [...prefix, key].join(".");
        entries.push({
          name,
          value: String(val),
          format: "json-nested",
          tier: classifyTier(name),
          category: classifyCategory(name),
          mode,
          file: relFile,
        });
      } else if (val && typeof val === "object" && !Array.isArray(val)) {
        visit(val as Record<string, unknown>, [...prefix, key]);
      }
    }
  }

  visit(parsed as Record<string, unknown>, []);
  return entries;
}

export function classifyCategory(name: string): TokenCategory {
  for (const { category, pattern } of SEMANTIC_CATEGORY_MAP) {
    if (pattern.test(name)) return category;
  }
  return "other";
}

export function classifyTier(name: string): TokenTier {
  if (/^(components?|comp)[.\-_]/i.test(name)) return "component";
  if (PRIMITIVE_COLOR_PATTERN.test(name)) return "primitive";
  const category = classifyCategory(name);
  if (category !== "other") return "semantic";
  return "unknown";
}

export function scanHardcodedValues(
  absRoot: string,
  componentFiles: string[]
): HardcodedValueFinding[] {
  const findings: HardcodedValueFinding[] = [];

  const hexRegex = /["'`](?:#[0-9a-fA-F]{3,8})["'`]/g;
  const rgbHslRegex = /["'`](?:rgba?|hsla?)\(\s*\d/gi;
  const colorHelperRegex = /\b(?:darken|lighten|saturate|desaturate)\s*\(/g;

  for (const absFile of componentFiles) {
    const content = safeReadText(absFile);
    if (!content) continue;
    const relFile = relativePosix(absRoot, absFile);
    const lines = content.split(/\r?\n/);

    let inBlockComment = false;

    for (let idx = 0; idx < lines.length; idx++) {
      const rawLine = lines[idx];
      let line = rawLine;

      if (inBlockComment) {
        const endIdx = line.indexOf("*/");
        if (endIdx === -1) continue;
        line = line.slice(endIdx + 2);
        inBlockComment = false;
      }

      const blockStart = line.indexOf("/*");
      if (blockStart !== -1) {
        const blockEnd = line.indexOf("*/", blockStart + 2);
        if (blockEnd === -1) {
          line = line.slice(0, blockStart);
          inBlockComment = true;
        } else {
          line = line.slice(0, blockStart) + line.slice(blockEnd + 2);
        }
      }

      // Strip single-line comments (avoid stripping URLs like https://)
      const commentIdx = line.search(/(^|[^:])\/\//);
      if (commentIdx !== -1) {
        line = line.slice(0, commentIdx === 0 ? 0 : commentIdx + 1);
      }

      const trimmed = line.trim();
      if (!trimmed) continue;
      // Skip TypeScript ambient declarations (e.g. `declare function darken(...)`)
      if (/^declare\s+function\b/.test(trimmed)) continue;

      for (const match of line.matchAll(hexRegex)) {
        findings.push({
          file: relFile,
          line: idx + 1,
          kind: "hex-color",
          snippet: match[0],
          message: `Hardcoded hex color ${match[0]} found in component instead of a semantic token.`,
        });
      }

      for (const match of line.matchAll(rgbHslRegex)) {
        findings.push({
          file: relFile,
          line: idx + 1,
          kind: "rgb-hsl-color",
          snippet: match[0],
          message: `Hardcoded rgb/hsl color (${match[0]}...) found in component instead of a semantic token.`,
        });
      }

      for (const match of line.matchAll(colorHelperRegex)) {
        findings.push({
          file: relFile,
          line: idx + 1,
          kind: "color-helper",
          snippet: match[0],
          message: `Ad-hoc color manipulation helper (${match[0]}...) breaks token-driven theming.`,
        });
      }
    }
  }

  return findings;
}
