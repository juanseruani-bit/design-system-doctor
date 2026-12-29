import path from "node:path";
import type { ComponentContract, ScanReport } from "../types.js";
import {
  INVENTORY_END_MARKER,
  INVENTORY_START_MARKER,
} from "./design-md-reader.js";
import { relativePosix, safeReadText } from "./fs-utils.js";

export interface SyncAction {
  kind: "create-file" | "update-inventory" | "add-component";
  component?: string;
  summary: string;
}

export interface SyncPlan {
  designMdPath: string;
  absDesignMdPath: string;
  exists: boolean;
  hasChanges: boolean;
  actions: SyncAction[];
  manualReviews: string[];
  originalContent: string;
  proposedContent: string;
  diffPreview: string;
}

export function buildComponentInventoryBlock(entries: ComponentContract[]): string {
  const platforms = Array.from(new Set(entries.map((e) => e.platform)));
  const packages = Array.from(
    new Set(entries.map((e) => e.packageName).filter((p): p is string => Boolean(p)))
  );
  const variants = Array.from(new Set(entries.flatMap((e) => e.variants)));
  const sizes = Array.from(new Set(entries.flatMap((e) => e.sizes)));

  const stateLabels: string[] = [];
  if (entries.some((e) => e.states.disabled)) stateLabels.push("disabled");
  if (entries.some((e) => e.states.loading)) stateLabels.push("loading");
  if (entries.some((e) => e.states.error)) stateLabels.push("error");
  if (entries.some((e) => e.states.focusVisible)) stateLabels.push("focus-visible");

  const lines: string[] = [INVENTORY_START_MARKER];
  lines.push(`- **Platforms:** ${platforms.map((p) => `\`${p}\``).join(", ")}`);
  if (packages.length > 0) {
    lines.push(`- **Packages:** ${packages.map((p) => `\`${p}\``).join(", ")}`);
  }
  if (variants.length > 0) {
    lines.push(`- **Variants:** ${variants.map((v) => `\`${v}\``).join(" | ")}`);
  }
  if (sizes.length > 0) {
    lines.push(`- **Sizes:** ${sizes.map((s) => `\`${s}\``).join(" | ")}`);
  }
  if (stateLabels.length > 0) {
    lines.push(`- **States:** ${stateLabels.map((s) => `\`${s}\``).join(", ")}`);
  }
  lines.push(INVENTORY_END_MARKER);

  return lines.join("\n");
}

export function generateStarterDesignMd(report: ScanReport): string {
  const grouped = groupByComponent(report.components);
  const lines: string[] = [];

  lines.push(`# ${report.designSystemName} — DESIGN.md`);
  lines.push("");
  lines.push(
    "> Authoritative Design System contract for designers, engineers, and AI coding agents."
  );
  lines.push(
    "> Blocks inside `ds-doctor:inventory` markers stay synced with code; human guidance outside them is never overwritten."
  );
  lines.push("");

  // Platform strategy & Governance
  lines.push("## Platform Strategy & Governance");
  if (report.platformsDetected.length > 0) {
    for (const platform of report.platformsDetected) {
      const comps = report.components.filter((c) => c.platform === platform);
      const pkg = comps.find((c) => c.packageName)?.packageName;
      lines.push(
        `- **${platform}**${pkg ? ` (\`${pkg}\`)` : ""}: ${comps.length} component(s) detected.`
      );
    }
  } else {
    lines.push("- Add notes about your supported platforms and component packages here.");
  }

  if (report.governance.adrs.length > 0) {
    lines.push("");
    lines.push("**Architecture Decisions (ADRs):**");
    for (const adr of report.governance.adrs) {
      const label = adr.title.toLowerCase().startsWith(adr.id.toLowerCase())
        ? adr.title
        : `${adr.id}: ${adr.title}`;
      lines.push(`- [${label}](./${adr.file})`);
    }
  }
  if (report.governance.hasChangelog && report.governance.changelogPath) {
    lines.push(`- Release history: [CHANGELOG](./${report.governance.changelogPath})`);
  }
  lines.push("");

  // Tokens section
  lines.push("## Tokens");
  if (report.tokens.tokens.length > 0) {
    const categories = report.tokens.semanticCategoriesFound;
    lines.push(
      `- **Semantic categories:** ${categories.length > 0 ? categories.map((c) => `\`${c}\``).join(", ") : "none detected yet"}`
    );
    lines.push(
      `- **Themes:** ${report.tokens.hasLightMode && report.tokens.hasDarkMode ? "Light + Dark" : report.tokens.hasDarkMode ? "Dark" : "Single mode"}`
    );
    lines.push(
      `- **Rule:** Never hardcode raw hex/rgb colors or ad-hoc color helpers (\`darken\`, \`lighten\`) inside components. Always consume semantic tokens.`
    );
    const sampleTokens = Array.from(
      new Set(
        report.tokens.tokens
          .filter((t) => t.tier === "semantic")
          .slice(0, 8)
          .map((t) => `\`${t.name}\``)
      )
    );
    if (sampleTokens.length > 0) {
      lines.push(`- **Examples:** ${sampleTokens.join(", ")}`);
    }
  } else {
    lines.push("- Document your semantic color, spacing, radius, and typography tokens here.");
  }
  lines.push("");

  // Components section
  lines.push("## Components");
  lines.push("");

  for (const [name, entries] of grouped) {
    lines.push(`### ${name}`);
    lines.push("");
    lines.push(buildComponentInventoryBlock(entries));
    lines.push("");
    lines.push("**When to use / Do & Don't:**");
    lines.push(`- Do explain the primary use case for \`${name}\`.`);
    lines.push(`- Don't use \`${name}\` when a simpler pattern fits better.`);
    lines.push("");
  }

  return lines.join("\n").trimEnd() + "\n";
}

export function planDesignMdSync(rootDir: string, report: ScanReport): SyncPlan {
  const absRoot = path.resolve(rootDir);
  const absDesignMdPath = path.resolve(absRoot, report.designMd.path);
  const relDesignMdPath = relativePosix(absRoot, absDesignMdPath);
  const existing = safeReadText(absDesignMdPath);

  if (existing === null) {
    const starter = generateStarterDesignMd(report);
    return {
      designMdPath: relDesignMdPath,
      absDesignMdPath,
      exists: false,
      hasChanges: true,
      actions: [
        {
          kind: "create-file",
          summary: `Create ${relDesignMdPath} with ${new Set(report.components.map((c) => c.name)).size} components and token rules.`,
        },
      ],
      manualReviews: [],
      originalContent: "",
      proposedContent: starter,
      diffPreview: buildSimpleDiff("", starter),
    };
  }

  const grouped = groupByComponent(report.components);
  const actions: SyncAction[] = [];
  const manualReviews: string[] = [];
  let updated = existing;

  // Map documented components
  const docMap = new Map(report.designMd.components.map((c) => [c.name.toLowerCase(), c]));

  // 1. Update inventory blocks for components already documented
  for (const [compName, entries] of grouped) {
    const docEntry = docMap.get(compName.toLowerCase());
    const newBlock = buildComponentInventoryBlock(entries);

    if (docEntry) {
      const result = updateComponentSectionInventory(updated, docEntry.name, newBlock);
      if (result.changed) {
        updated = result.content;
        actions.push({
          kind: "update-inventory",
          component: compName,
          summary: `Sync inventory block for "${compName}" (preserves human guidance).`,
        });
      }
    } else {
      // Append missing component cleanly at the end of DESIGN.md
      const addition = [
        "",
        `### ${compName}`,
        "",
        newBlock,
        "",
        "**When to use / Do & Don't:**",
        `- Do document when agents should choose \`${compName}\`.`,
        `- Don't use \`${compName}\` outside its intended pattern.`,
        "",
      ].join("\n");

      updated = updated.trimEnd() + "\n" + addition;
      actions.push({
        kind: "add-component",
        component: compName,
        summary: `Append undocumented code component "${compName}" to ${relDesignMdPath}.`,
      });
    }
  }

  // 2. Flag ghost components for human review (never auto-delete human documentation)
  const codeNamesLower = new Set(Array.from(grouped.keys()).map((k) => k.toLowerCase()));
  for (const docComp of report.designMd.components) {
    if (!codeNamesLower.has(docComp.name.toLowerCase())) {
      manualReviews.push(
        `Ghost component "${docComp.name}" (line ${docComp.headingLine}) no longer exists in code — review and remove or archive manually.`
      );
    }
  }

  // 3. Flag broken links for human review
  for (const link of report.designMd.brokenLinks) {
    manualReviews.push(
      `Broken relative link "${link.target}" at ${link.file}:${link.line} — fix path manually.`
    );
  }

  const hasChanges = updated !== existing;
  return {
    designMdPath: relDesignMdPath,
    absDesignMdPath,
    exists: true,
    hasChanges,
    actions,
    manualReviews,
    originalContent: existing,
    proposedContent: updated,
    diffPreview: hasChanges ? buildSimpleDiff(existing, updated) : "",
  };
}

function groupByComponent(components: ComponentContract[]): Map<string, ComponentContract[]> {
  const map = new Map<string, ComponentContract[]>();
  for (const comp of components) {
    const list = map.get(comp.name) ?? [];
    list.push(comp);
    map.set(comp.name, list);
  }
  return new Map(Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b)));
}

function updateComponentSectionInventory(
  markdown: string,
  componentHeadingName: string,
  newInventoryBlock: string
): { content: string; changed: boolean } {
  const lines = markdown.split(/\r?\n/);
  const headingRegex = new RegExp(
    `^#{2,3}\\s+\`?${escapeRegex(componentHeadingName)}\`?(?:\\s|$|[—–(-])`,
    "i"
  );

  const headingIdx = lines.findIndex((l) => headingRegex.test(l.trim()));
  if (headingIdx === -1) return { content: markdown, changed: false };

  // Find end of this component section (next heading of level <= 3)
  let sectionEnd = lines.length;
  for (let i = headingIdx + 1; i < lines.length; i++) {
    if (/^#{2,3}\s+/.test(lines[i].trim())) {
      sectionEnd = i;
      break;
    }
  }

  const sectionSlice = lines.slice(headingIdx + 1, sectionEnd);
  const startRelIdx = sectionSlice.findIndex((l) => l.includes(INVENTORY_START_MARKER));
  const endRelIdx = sectionSlice.findIndex((l) => l.includes(INVENTORY_END_MARKER));

  if (startRelIdx !== -1 && endRelIdx !== -1 && endRelIdx > startRelIdx) {
    const absStart = headingIdx + 1 + startRelIdx;
    const absEnd = headingIdx + 1 + endRelIdx;
    const existingBlock = lines.slice(absStart, absEnd + 1).join("\n");
    if (existingBlock.trim() === newInventoryBlock.trim()) {
      return { content: markdown, changed: false };
    }
    const nextLines = [
      ...lines.slice(0, absStart),
      ...newInventoryBlock.split("\n"),
      ...lines.slice(absEnd + 1),
    ];
    return { content: nextLines.join("\n"), changed: true };
  }

  // No inventory markers yet: do not force-insert unless the section has no variants listed cleanly
  return { content: markdown, changed: false };
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildSimpleDiff(before: string, after: string): string {
  const oldLines = before ? before.split(/\r?\n/) : [];
  const newLines = after ? after.split(/\r?\n/) : [];
  const out: string[] = [];

  // Compact LCS-free line diff focused on changed windows
  const maxLen = Math.max(oldLines.length, newLines.length);
  let i = 0;
  let j = 0;

  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      i++;
      j++;
      continue;
    }

    // Look ahead for next matching anchor
    let matchOld = -1;
    let matchNew = -1;
    const searchWindow = 25;
    outer: for (let d = 1; d <= searchWindow; d++) {
      for (let oi = i; oi <= Math.min(oldLines.length - 1, i + d); oi++) {
        const nj = j + (d - (oi - i));
        if (nj < newLines.length && oldLines[oi] === newLines[nj]) {
          matchOld = oi;
          matchNew = nj;
          break outer;
        }
      }
    }

    if (matchOld === -1) {
      while (i < oldLines.length) out.push(`- ${oldLines[i++]}`);
      while (j < newLines.length) out.push(`+ ${newLines[j++]}`);
      break;
    }

    if (i > 0 && oldLines[i - 1]) {
      out.push(`  ${oldLines[i - 1]}`);
    }
    while (i < matchOld) out.push(`- ${oldLines[i++]}`);
    while (j < matchNew) out.push(`+ ${newLines[j++]}`);
    if (matchOld < oldLines.length) {
      out.push(`  ${oldLines[matchOld]}`);
    }
    if (out.length > maxLen + 80) break;
  }

  return out.join("\n");
}
