import path from "node:path";
import { planDesignMdSync } from "../core/design-md-sync.js";
import { checkFilesDrift, scanDesignSystem } from "../core/scanner.js";

export interface McpToolOptions {
  rootDir: string;
}

export function handleListComponents(args: { rootDir?: string; platform?: string }, defaults: McpToolOptions) {
  const rootDir = path.resolve(args.rootDir ?? defaults.rootDir);
  const report = scanDesignSystem(rootDir);

  const grouped = new Map<
    string,
    {
      name: string;
      platforms: string[];
      packages: string[];
      variants: string[];
      sizes: string[];
      hasUsageGuidance: boolean;
    }
  >();

  const docMap = new Map(report.designMd.components.map((c) => [c.name.toLowerCase(), c]));

  for (const comp of report.components) {
    if (args.platform && comp.platform.toLowerCase() !== args.platform.toLowerCase()) {
      continue;
    }
    const existing = grouped.get(comp.name);
    const docEntry = docMap.get(comp.name.toLowerCase());
    if (existing) {
      if (!existing.platforms.includes(comp.platform)) existing.platforms.push(comp.platform);
      if (comp.packageName && !existing.packages.includes(comp.packageName)) {
        existing.packages.push(comp.packageName);
      }
      for (const v of comp.variants) {
        if (!existing.variants.includes(v)) existing.variants.push(v);
      }
      for (const s of comp.sizes) {
        if (!existing.sizes.includes(s)) existing.sizes.push(s);
      }
    } else {
      grouped.set(comp.name, {
        name: comp.name,
        platforms: [comp.platform],
        packages: comp.packageName ? [comp.packageName] : [],
        variants: [...comp.variants],
        sizes: [...comp.sizes],
        hasUsageGuidance: Boolean(docEntry?.hasUsageGuidance),
      });
    }
  }

  return {
    designSystem: report.designSystemName,
    agentReadinessScore: `${report.score.total}/100 (${report.score.maturityLabel})`,
    platforms: report.platformsDetected,
    semanticTokenCategories: report.tokens.semanticCategoriesFound,
    adrs: report.governance.adrs,
    components: Array.from(grouped.values()).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

export function handleGetComponentContract(
  args: { name: string; rootDir?: string; platform?: string },
  defaults: McpToolOptions
) {
  const rootDir = path.resolve(args.rootDir ?? defaults.rootDir);
  const report = scanDesignSystem(rootDir);

  const matches = report.components.filter((c) => {
    const nameOk = c.name.toLowerCase() === args.name.toLowerCase();
    const platformOk =
      !args.platform || c.platform.toLowerCase() === args.platform.toLowerCase();
    return nameOk && platformOk;
  });

  if (matches.length === 0) {
    const available = Array.from(new Set(report.components.map((c) => c.name))).sort();
    return {
      found: false,
      requested: args.name,
      message: `Component "${args.name}" was not found in code.`,
      availableComponents: available,
    };
  }

  const docEntry = report.designMd.components.find(
    (c) => c.name.toLowerCase() === args.name.toLowerCase()
  );
  const parityRow = report.platformParity.find(
    (r) => r.component.toLowerCase() === args.name.toLowerCase()
  );

  return {
    found: true,
    name: matches[0].name,
    designSystem: report.designSystemName,
    implementations: matches.map((m) => ({
      platform: m.platform,
      packageName: m.packageName,
      file: m.file,
      variants: m.variants,
      sizes: m.sizes,
      states: m.states,
      props: m.props,
    })),
    crossPlatformNote: parityRow?.variantMismatch ?? null,
    humanUsageGuidance: docEntry?.guidanceText || null,
    documentedInDesignMd: Boolean(docEntry),
    tokenRule:
      "Consume semantic tokens exclusively (never hardcode hex/rgb colors or ad-hoc darken/lighten helpers).",
    semanticTokenCategories: report.tokens.semanticCategoriesFound,
    adrs: report.governance.adrs,
  };
}

export function handleCheckDrift(
  args: { files: string[]; rootDir?: string },
  defaults: McpToolOptions
) {
  const rootDir = path.resolve(args.rootDir ?? defaults.rootDir);
  const result = checkFilesDrift(rootDir, args.files);

  return {
    rootDir,
    filesChecked: result.filesChecked,
    passed: result.issues.length === 0,
    errorCount: result.issues.filter((i) => i.severity === "error").length,
    warningCount: result.issues.filter((i) => i.severity === "warning").length,
    issues: result.issues,
  };
}

export function handleGetDesignMdUpdates(args: { rootDir?: string }, defaults: McpToolOptions) {
  const rootDir = path.resolve(args.rootDir ?? defaults.rootDir);
  const report = scanDesignSystem(rootDir);
  const plan = planDesignMdSync(rootDir, report);

  return {
    designSystem: report.designSystemName,
    designMdPath: plan.designMdPath,
    exists: plan.exists,
    hasChanges: plan.hasChanges,
    actions: plan.actions,
    manualReviews: plan.manualReviews,
    diffPreview: plan.diffPreview,
    note: "Preview only. Ask a human to review or run `ds-doctor sync --write` to apply inventory updates without touching human guidance.",
  };
}
