import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  handleCheckDrift,
  handleGetComponentContract,
  handleGetDesignMdUpdates,
  handleListComponents,
} from "../src/mcp/tools.js";

const DEMO_DIR = path.resolve(process.cwd(), "examples/demo-ds");
const defaults = { rootDir: DEMO_DIR };

describe("MCP tool handlers", () => {
  it("list_components returns components, platforms, ADRs, and readiness score", () => {
    const res = handleListComponents({}, defaults);
    expect(res.platforms).toEqual(["web", "mobile"]);
    expect(res.adrs).toHaveLength(1);
    expect(res.components.some((c) => c.name === "Button" && c.variants.includes("outline"))).toBe(
      true
    );

    const mobileOnly = handleListComponents({ platform: "mobile" }, defaults);
    expect(mobileOnly.components.map((c) => c.name)).toEqual(["Badge", "Button", "ListItem"]);
  });

  it("get_component_contract returns code props + human usage guidance combined", () => {
    const res = handleGetComponentContract({ name: "Button" }, defaults);
    expect(res.found).toBe(true);
    if (!res.found) return;

    expect(res.implementations).toHaveLength(2);
    expect(res.humanUsageGuidance).toContain("Do use at most one `primary` button");
    expect(res.crossPlatformNote).toContain("mobile missing [outline]");

    const missing = handleGetComponentContract({ name: "NonExistentWidget" }, defaults);
    expect(missing.found).toBe(false);
  });

  it("check_drift checks touched files without legacy repo noise", () => {
    const res = handleCheckDrift({ files: ["packages/web/components/Input.tsx"] }, defaults);
    expect(res.passed).toBe(false);
    expect(res.issues.some((i) => i.message.includes("#DC2626"))).toBe(true);
    expect(res.issues.some((i) => i.message.includes("darken"))).toBe(true);
  });

  it("get_design_md_updates returns preview diff and manual reviews without writing", () => {
    const res = handleGetDesignMdUpdates({}, defaults);
    expect(res.hasChanges).toBe(true);
    expect(res.diffPreview).toContain("outline");
    expect(res.manualReviews.some((m) => m.includes("LegacyBanner"))).toBe(true);
  });
});
