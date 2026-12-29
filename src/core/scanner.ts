import path from "node:path";
import type { DriftIssue, ScanReport } from "../types.js";
import { analyzeDesignSystem } from "./analyzer.js";
import { readComponents } from "./component-reader.js";
import { loadOrDetectConfig } from "./config.js";
import { auditDesignMd } from "./design-md-reader.js";
import { relativePosix, safeReadText } from "./fs-utils.js";
import { auditGovernance } from "./governance-reader.js";
import { auditTokens, scanHardcodedValues } from "./token-reader.js";

export const TOOL_VERSION = "0.1.0";

export interface ScanOptions {
  configPath?: string;
}

export function scanDesignSystem(rootDir: string, options: ScanOptions = {}): ScanReport {
  const absRoot = path.resolve(rootDir);
  const { config } = loadOrDetectConfig(absRoot, options.configPath);
  const ignore = config.ignore ?? [];

  const { components, filesScanned: componentFiles } = readComponents(
    absRoot,
    config.components ?? [],
    ignore
  );

  const tokens = auditTokens(absRoot, config.tokens ?? [], componentFiles, ignore);
  const designMd = auditDesignMd(absRoot, config.designMd);
  const governance = auditGovernance(absRoot, config.adrDir, config.changelog);

  const { platformsDetected, platformParity, issues, score } = analyzeDesignSystem({
    tokens,
    components,
    designMd,
    governance,
  });

  return {
    toolVersion: TOOL_VERSION,
    scannedAt: new Date().toISOString(),
    rootDir: absRoot,
    designSystemName: config.name ?? path.basename(absRoot),
    configUsed: config,
    platformsDetected,
    tokens,
    components,
    platformParity,
    designMd,
    governance,
    issues,
    score,
  };
}

/**
 * Focused drift check for a subset of files (e.g. files an AI agent just edited).
 * Avoids overwhelming the user with legacy repo debt.
 */
export function checkFilesDrift(
  rootDir: string,
  targetFiles: string[],
  options: ScanOptions = {}
): {
  filesChecked: string[];
  issues: DriftIssue[];
  knownComponents: string[];
} {
  const absRoot = path.resolve(rootDir);
  const report = scanDesignSystem(absRoot, options);
  const absTargets = targetFiles.map((f) => path.resolve(absRoot, f));
  const relTargets = absTargets.map((f) => relativePosix(absRoot, f));

  const issues: DriftIssue[] = [];
  let seq = 1;

  // 1. Hardcoded colors / helpers in the touched files
  const hardcoded = scanHardcodedValues(absRoot, absTargets);
  for (const h of hardcoded) {
    issues.push({
      id: `CHK-${String(seq++).padStart(3, "0")}`,
      category: "hardcoded-value",
      severity: h.kind === "color-helper" ? "error" : "warning",
      file: h.file,
      line: h.line,
      message: h.message,
      suggestion: "Use a semantic token from your Design System instead of a hardcoded color.",
    });
  }

  // 2. Check JSX usage against known component variants (e.g. `<Button variant="neon" />`)
  const variantMap = new Map<string, Set<string>>();
  for (const comp of report.components) {
    if (comp.variants.length === 0) continue;
    const set = variantMap.get(comp.name) ?? new Set<string>();
    for (const v of comp.variants) set.add(v);
    variantMap.set(comp.name, set);
  }

  for (let i = 0; i < absTargets.length; i++) {
    const content = safeReadText(absTargets[i]);
    if (!content) continue;
    const relFile = relTargets[i];
    const lines = content.split(/\r?\n/);

    for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
      const line = lines[lineIdx];
      const jsxVariantRegex = /<([A-Z][A-Za-z0-9]*)\b[^>]*\bvariant=["']([^"']+)["']/g;
      for (const m of line.matchAll(jsxVariantRegex)) {
        const compName = m[1];
        const usedVariant = m[2];
        const allowed = variantMap.get(compName);
        if (allowed && !allowed.has(usedVariant)) {
          issues.push({
            id: `CHK-${String(seq++).padStart(3, "0")}`,
            category: "variant-drift",
            severity: "error",
            component: compName,
            file: relFile,
            line: lineIdx + 1,
            message: `Invalid variant "${usedVariant}" used on <${compName}>. Allowed variants: ${Array.from(allowed).join(", ")}.`,
            suggestion: `Use one of the real variants (${Array.from(allowed).join(" | ")}) or add "${usedVariant}" to ${compName} first.`,
          });
        }
      }
    }
  }

  // 3. Include existing scan issues directly tied to those exact files
  const targetSet = new Set(relTargets);
  for (const issue of report.issues) {
    if (issue.file && targetSet.has(issue.file) && issue.category !== "hardcoded-value") {
      issues.push(issue);
    }
  }

  const knownComponents = Array.from(new Set(report.components.map((c) => c.name))).sort();
  return { filesChecked: relTargets, issues, knownComponents };
}
