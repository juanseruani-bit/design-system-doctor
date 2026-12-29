#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { loadOrDetectConfig } from "./core/config.js";
import { generateStarterDesignMd, planDesignMdSync } from "./core/design-md-sync.js";
import { checkFilesDrift, scanDesignSystem, TOOL_VERSION } from "./core/scanner.js";
import { generateHtmlReport } from "./reporters/html.js";
import {
  formatFocusedDriftTerminal,
  formatScanReportTerminal,
} from "./reporters/terminal.js";

function printHelp() {
  console.log(`
🩺 design-system-doctor v${TOOL_VERSION}
Anti-drift auditor, Agent-Readiness scorer, and MCP contract engine for Design Systems in code.

Usage:
  ds-doctor scan [dir] [options]   Audit tokens, components, DESIGN.md & governance
  ds-doctor init [dir] [options]   Generate starter ds-doctor.config.json and DESIGN.md
  ds-doctor sync [dir] [options]   Preview (dry-run) or apply safe DESIGN.md inventory sync

Scan options:
  --config <path>      Explicit path to ds-doctor.config.json
  --html [file]        Write self-contained HTML report (default: ds-doctor-report.html)
  --json [file]        Output JSON to stdout or write to a file
  --files <a,b>        Focused drift check on specific touched file(s) only
  --ci                 Exit with code 1 if any error findings exist
  --min-score <0-100>  Exit with code 1 if Agent-Readiness Score is below threshold

Init options:
  --dry-run            Preview generated config and DESIGN.md without writing files
  --force              Overwrite existing ds-doctor.config.json / DESIGN.md

Sync options:
  --write              Apply inventory updates to DESIGN.md (default is dry-run diff preview)
  --config <path>      Explicit path to ds-doctor.config.json
`);
}

function parseArgs(argv: string[]) {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean>();

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags.set(key, next);
        i++;
      } else {
        flags.set(key, true);
      }
    } else if (arg === "-h") {
      flags.set("help", true);
    } else if (arg === "-v") {
      flags.set("version", true);
    } else {
      positionals.push(arg);
    }
  }

  return { positionals, flags };
}

function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));

  if (flags.get("version")) {
    console.log(TOOL_VERSION);
    return;
  }

  const command = positionals[0];
  if (!command || flags.get("help") || command === "help") {
    printHelp();
    return;
  }

  const targetDir = path.resolve(positionals[1] ?? process.cwd());
  const configFlag = flags.get("config");
  const configPath = typeof configFlag === "string" ? configFlag : undefined;

  if (command === "scan") {
    runScan(targetDir, flags, configPath);
    return;
  }

  if (command === "init") {
    runInit(targetDir, flags);
    return;
  }

  if (command === "sync") {
    runSync(targetDir, flags, configPath);
    return;
  }

  console.error(`Unknown command: "${command}". Run "ds-doctor --help" for usage.`);
  process.exit(1);
}

function runScan(
  targetDir: string,
  flags: Map<string, string | boolean>,
  configPath?: string
) {
  const filesFlag = flags.get("files");
  if (typeof filesFlag === "string") {
    const targetFiles = filesFlag
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const result = checkFilesDrift(targetDir, targetFiles, { configPath });

    if (flags.has("json")) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(formatFocusedDriftTerminal(result));
    }

    if (flags.has("ci") && result.issues.some((i) => i.severity === "error")) {
      process.exit(1);
    }
    return;
  }

  const report = scanDesignSystem(targetDir, { configPath });

  let htmlOutPath: string | undefined;
  if (flags.has("html")) {
    const rawHtml = flags.get("html");
    const dest =
      typeof rawHtml === "string"
        ? path.resolve(process.cwd(), rawHtml)
        : path.resolve(process.cwd(), "ds-doctor-report.html");
    fs.writeFileSync(dest, generateHtmlReport(report), "utf8");
    htmlOutPath = dest;
  }

  if (flags.has("json")) {
    const rawJson = flags.get("json");
    const serialized = JSON.stringify(report, null, 2);
    if (typeof rawJson === "string") {
      fs.writeFileSync(path.resolve(process.cwd(), rawJson), serialized, "utf8");
      console.log(`JSON report written to ${rawJson}`);
    } else {
      console.log(serialized);
    }
  } else {
    console.log(formatScanReportTerminal(report, { htmlPath: htmlOutPath }));
  }

  const minScoreRaw = flags.get("min-score");
  if (typeof minScoreRaw === "string") {
    const minScore = Number(minScoreRaw);
    if (!Number.isNaN(minScore) && report.score.total < minScore) {
      console.error(
        `Score ${report.score.total}/100 is below --min-score threshold (${minScore}).`
      );
      process.exit(1);
    }
  }

  if (flags.has("ci") && report.issues.some((i) => i.severity === "error")) {
    process.exit(1);
  }
}

function runInit(targetDir: string, flags: Map<string, string | boolean>) {
  const dryRun = Boolean(flags.get("dry-run"));
  const force = Boolean(flags.get("force"));

  const { config } = loadOrDetectConfig(targetDir);
  const report = scanDesignSystem(targetDir);
  const starterDesignMd = generateStarterDesignMd(report);

  const configDest = path.join(targetDir, "ds-doctor.config.json");
  const designMdDest = path.join(targetDir, config.designMd ?? "DESIGN.md");

  console.log(`\n🩺 design-system-doctor init (${config.name})`);
  console.log(
    `   Detected: ${report.components.length} component(s), ${report.tokens.tokens.length} token(s), platforms: [${report.platformsDetected.join(", ") || "none"}]\n`
  );

  if (dryRun) {
    console.log("--- Preview: ds-doctor.config.json ---");
    console.log(JSON.stringify(config, null, 2));
    console.log("\n--- Preview: DESIGN.md ---");
    console.log(starterDesignMd);
    console.log("(Dry run: no files were written.)");
    return;
  }

  if (!fs.existsSync(configDest) || force) {
    fs.writeFileSync(configDest, JSON.stringify(config, null, 2) + "\n", "utf8");
    console.log(`✓ Wrote ${path.relative(process.cwd(), configDest)}`);
  } else {
    console.log(`• Skipped existing ${path.relative(process.cwd(), configDest)} (use --force to overwrite)`);
  }

  if (!fs.existsSync(designMdDest) || force) {
    fs.writeFileSync(designMdDest, starterDesignMd, "utf8");
    console.log(`✓ Wrote ${path.relative(process.cwd(), designMdDest)}`);
  } else {
    console.log(`• Skipped existing ${path.relative(process.cwd(), designMdDest)} (use --force to overwrite)`);
  }

  console.log("\nNext step: fill in the Do/Don't usage rules in DESIGN.md and run `ds-doctor scan`.\n");
}

function runSync(
  targetDir: string,
  flags: Map<string, string | boolean>,
  configPath?: string
) {
  const write = Boolean(flags.get("write"));
  const report = scanDesignSystem(targetDir, { configPath });
  const plan = planDesignMdSync(targetDir, report);

  console.log(`\n🩺 design-system-doctor sync (${report.designSystemName})`);
  console.log(`   Target: ${plan.designMdPath}\n`);

  if (!plan.hasChanges && plan.manualReviews.length === 0) {
    console.log("✓ DESIGN.md inventory is already up to date with code.\n");
    return;
  }

  if (plan.actions.length > 0) {
    console.log("Proposed inventory updates (human guidance outside markers is preserved):");
    for (const action of plan.actions) {
      console.log(`  • ${action.summary}`);
    }
    console.log("\nDiff preview:");
    console.log("─".repeat(72));
    console.log(plan.diffPreview);
    console.log("─".repeat(72));
  }

  if (plan.manualReviews.length > 0) {
    console.log("\nRequires human review (not auto-modified):");
    for (const item of plan.manualReviews) {
      console.log(`  ⚠ ${item}`);
    }
  }

  if (write && plan.hasChanges) {
    fs.writeFileSync(plan.absDesignMdPath, plan.proposedContent, "utf8");
    console.log(`\n✓ Applied inventory updates to ${plan.designMdPath}.\n`);
  } else if (plan.hasChanges) {
    console.log("\n(Dry run — no files were modified. Re-run with `--write` to apply.)\n");
  }
}

main();
