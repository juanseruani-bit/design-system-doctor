import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { planDesignMdSync } from "../src/core/design-md-sync.js";
import { checkFilesDrift, scanDesignSystem } from "../src/core/scanner.js";
import { generateHtmlReport } from "../src/reporters/html.js";

const DEMO_DIR = path.resolve(process.cwd(), "examples/demo-ds");

describe("scanDesignSystem & planDesignMdSync on demo-ds", () => {
  it("detects all planted drift, token, governance, and a11y issues", () => {
    const report = scanDesignSystem(DEMO_DIR);

    expect(report.designSystemName).toContain("Kora UI");
    expect(report.platformsDetected).toEqual(["web", "mobile"]);
    expect(report.components).toHaveLength(9);
    expect(report.governance.adrs).toHaveLength(1);
    expect(report.governance.hasChangelog).toBe(true);

    // 4-pillar score sanity checks
    expect(report.score.pillars).toHaveLength(4);
    expect(report.score.total).toBeGreaterThan(0);
    expect(report.score.total).toBeLessThan(100);

    const categories = new Set(report.issues.map((i) => i.category));
    expect(categories.has("broken-link")).toBe(true);
    expect(categories.has("variant-drift")).toBe(true);
    expect(categories.has("missing-in-design-md")).toBe(true);
    expect(categories.has("ghost-in-design-md")).toBe(true);
    expect(categories.has("hardcoded-value")).toBe(true);
    expect(categories.has("mode-parity")).toBe(true);
    expect(categories.has("missing-usage-guidance")).toBe(true);
    expect(categories.has("missing-state-or-a11y")).toBe(true);

    // Multi-platform parity detects Button missing `outline` on mobile
    const buttonParity = report.platformParity.find((r) => r.component === "Button");
    expect(buttonParity?.platforms).toEqual({ web: true, mobile: true });
    expect(buttonParity?.variantMismatch).toContain("mobile missing [outline]");
  });

  it("sync updates inventory blocks and appends missing components while preserving human guidance", () => {
    const report = scanDesignSystem(DEMO_DIR);
    const plan = planDesignMdSync(DEMO_DIR, report);

    expect(plan.hasChanges).toBe(true);
    expect(plan.actions.some((a) => a.component === "Button" && a.kind === "update-inventory")).toBe(
      true
    );
    expect(plan.actions.some((a) => a.component === "DataTable" && a.kind === "add-component")).toBe(
      true
    );

    // Proposed DESIGN.md includes `outline` on Button AND preserves human Do/Don't text untouched
    expect(plan.proposedContent).toContain("`outline`");
    expect(plan.proposedContent).toContain("Do use at most one `primary` button per screen or dialog.");
    expect(plan.proposedContent).toContain("### DataTable");

    // Ghost component & broken link are flagged for manual review (never silently deleted)
    expect(plan.manualReviews.some((m) => m.includes("LegacyBanner"))).toBe(true);
    expect(plan.manualReviews.some((m) => m.includes("999-missing.md"))).toBe(true);
  });

  it("focused file drift check flags invalid JSX component variants and hardcoded colors", () => {
    const tmpFile = path.join(os.tmpdir(), `ds-doctor-screen-${Date.now()}.tsx`);
    fs.writeFileSync(
      tmpFile,
      [
        'export function Screen() {',
        '  return <div style={{ color: "#123456" }}><Button variant="neon" label="Go" /></div>;',
        "}",
      ].join("\n"),
      "utf8"
    );

    try {
      const result = checkFilesDrift(DEMO_DIR, [tmpFile]);
      expect(result.issues.some((i) => i.category === "hardcoded-value")).toBe(true);
      expect(
        result.issues.some(
          (i) => i.category === "variant-drift" && i.message.includes('Invalid variant "neon"')
        )
      ).toBe(true);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
  });

  it("generates a self-contained HTML report with score and findings", () => {
    const report = scanDesignSystem(DEMO_DIR);
    const html = generateHtmlReport(report);
    expect(html).toContain("<!DOCTYPE html>");
    expect(html).toContain("Kora UI (Demo Design System)");
    expect(html).toContain("Multi-platform Parity");
    expect(html).toContain("LegacyBanner");
  });
});
