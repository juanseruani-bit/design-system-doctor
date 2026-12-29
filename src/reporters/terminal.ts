import type { DriftIssue, ScanReport } from "../types.js";

const useColor =
  process.stdout.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb";

const c = {
  reset: useColor ? "\x1b[0m" : "",
  bold: useColor ? "\x1b[1m" : "",
  dim: useColor ? "\x1b[2m" : "",
  red: useColor ? "\x1b[31m" : "",
  green: useColor ? "\x1b[32m" : "",
  yellow: useColor ? "\x1b[33m" : "",
  blue: useColor ? "\x1b[34m" : "",
  magenta: useColor ? "\x1b[35m" : "",
  cyan: useColor ? "\x1b[36m" : "",
};

export function formatScanReportTerminal(
  report: ScanReport,
  options: { htmlPath?: string } = {}
): string {
  const lines: string[] = [];
  const scoreColor =
    report.score.total >= 85
      ? c.green
      : report.score.total >= 65
        ? c.cyan
        : report.score.total >= 40
          ? c.yellow
          : c.red;

  lines.push("");
  lines.push(
    `${c.bold}${c.magenta}🩺 design-system-doctor${c.reset} ${c.dim}v${report.toolVersion}${c.reset}`
  );
  lines.push(
    `${c.bold}${report.designSystemName}${c.reset} ${c.dim}(${report.platformsDetected.join(", ") || "no platforms"} · ${report.components.length} components · ${report.tokens.tokens.length} tokens)${c.reset}`
  );
  lines.push("─".repeat(72));

  // Score Headline
  lines.push(
    `  ${c.bold}Agent-Readiness Score:${c.reset} ${scoreColor}${c.bold}${report.score.total}/100${c.reset}  ${c.dim}(${report.score.maturityLabel})${c.reset}`
  );
  lines.push("");

  // 4 Pillars with bars
  for (const pillar of report.score.pillars) {
    const bar = renderBar(pillar.score, pillar.maxScore, 14);
    const label = pillar.label.padEnd(39);
    const scoreStr = `${pillar.score}/${pillar.maxScore}`.padStart(5);
    lines.push(`  ${label} ${bar} ${c.bold}${scoreStr}${c.reset}`);
  }

  // Top 3 Priority Actions
  if (report.score.topActions.length > 0) {
    lines.push("");
    lines.push(`${c.bold}Top priority actions${c.reset}`);
    for (let i = 0; i < report.score.topActions.length; i++) {
      const act = report.score.topActions[i];
      lines.push(
        `  ${c.cyan}${i + 1}.${c.reset} ${c.bold}${act.title}${c.reset} ${c.green}(~+${act.estimatedPoints} pts)${c.reset}`
      );
      lines.push(`     ${c.dim}${act.rationale}${c.reset}`);
    }
  }

  // Multi-platform parity table
  if (report.platformsDetected.length >= 2 && report.platformParity.length > 0) {
    lines.push("");
    lines.push(`${c.bold}Multi-platform parity${c.reset}`);
    const header =
      "  " +
      "Component".padEnd(18) +
      report.platformsDetected.map((p) => p.padEnd(10)).join("") +
      "Notes";
    lines.push(`${c.dim}${header}${c.reset}`);
    for (const row of report.platformParity) {
      const cells = report.platformsDetected
        .map((p) => (row.platforms[p] ? `${c.green}yes${c.reset}       ` : `${c.dim}—${c.reset}         `))
        .join("");
      const note = row.variantMismatch ? `${c.yellow}${row.variantMismatch}${c.reset}` : "";
      lines.push(`  ${row.component.padEnd(18)}${cells}${note}`);
    }
  }

  // Issues
  const errors = report.issues.filter((i) => i.severity === "error");
  const warnings = report.issues.filter((i) => i.severity === "warning");

  lines.push("");
  lines.push(
    `${c.bold}Findings${c.reset} ${c.dim}(${errors.length} error(s), ${warnings.length} warning(s))${c.reset}`
  );
  if (report.issues.length === 0) {
    lines.push(`  ${c.green}✓ No drift or readiness issues detected.${c.reset}`);
  } else {
    for (const issue of report.issues) {
      lines.push(formatIssueLine(issue));
      lines.push(`     ${c.dim}→ ${issue.suggestion}${c.reset}`);
    }
  }

  lines.push("─".repeat(72));
  if (options.htmlPath) {
    lines.push(`${c.green}✓ HTML report written to:${c.reset} ${options.htmlPath}`);
  }
  lines.push("");
  return lines.join("\n");
}

export function formatFocusedDriftTerminal(result: {
  filesChecked: string[];
  issues: DriftIssue[];
}): string {
  const lines: string[] = [];
  lines.push("");
  lines.push(
    `${c.bold}${c.magenta}🩺 design-system-doctor${c.reset} ${c.dim}(focused check on ${result.filesChecked.length} file(s))${c.reset}`
  );
  lines.push("─".repeat(72));

  if (result.issues.length === 0) {
    lines.push(`  ${c.green}✓ Zero drift found in checked file(s).${c.reset}`);
  } else {
    for (const issue of result.issues) {
      lines.push(formatIssueLine(issue));
      lines.push(`     ${c.dim}→ ${issue.suggestion}${c.reset}`);
    }
  }
  lines.push("─".repeat(72));
  lines.push("");
  return lines.join("\n");
}

function formatIssueLine(issue: DriftIssue): string {
  const badge =
    issue.severity === "error"
      ? `${c.red}ERR ${c.reset}`
      : issue.severity === "warning"
        ? `${c.yellow}WARN${c.reset}`
        : `${c.blue}INFO${c.reset}`;
  const loc = issue.file ? ` ${c.dim}[${issue.file}${issue.line ? `:${issue.line}` : ""}]${c.reset}` : "";
  return `  ${badge} ${issue.message}${loc}`;
}

function renderBar(value: number, max: number, width: number): string {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const filled = Math.round(ratio * width);
  const empty = width - filled;
  const color = ratio >= 0.8 ? c.green : ratio >= 0.5 ? c.yellow : c.red;
  return `${color}${"█".repeat(filled)}${c.dim}${"░".repeat(empty)}${c.reset}`;
}
