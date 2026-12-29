import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  auditTokens,
  parseCssTokens,
  parseJsonTokens,
  scanHardcodedValues,
} from "../src/core/token-reader.js";

describe("token-reader", () => {
  it("parses CSS custom properties and detects light vs dark modes", () => {
    const css = `
      :root {
        --bg-canvas: #ffffff;
        --text-primary: #0f172a;
        --spacing-md: 16px;
      }
      .dark {
        --bg-canvas: #0b1120;
        --text-primary: #f8fafc;
      }
    `;
    const entries = parseCssTokens(css, "src/index.css");
    expect(entries).toHaveLength(5);
    expect(entries.find((e) => e.name === "--bg-canvas" && e.mode === "light")?.category).toBe("bg");
    expect(entries.find((e) => e.name === "--text-primary" && e.mode === "dark")?.tier).toBe("semantic");
  });

  it("parses both nested semantic JSON and W3C $value JSON tokens", () => {
    const nested = JSON.stringify({
      action: { primary: "#4F46E5", primaryHover: "#4338CA" },
      blue: { "500": "#3B82F6" },
    });
    const nestedTokens = parseJsonTokens(nested, "tokens.light.json");
    expect(nestedTokens.find((t) => t.name === "action.primary")?.tier).toBe("semantic");
    expect(nestedTokens.find((t) => t.name === "blue.500")?.tier).toBe("primitive");

    const w3c = JSON.stringify({
      feedback: {
        danger: {
          surface: { $value: "#FEF2F2", $type: "color" },
        },
      },
    });
    const w3cTokens = parseJsonTokens(w3c, "design.tokens.json");
    expect(w3cTokens).toHaveLength(1);
    expect(w3cTokens[0]).toMatchObject({
      name: "feedback.danger.surface",
      value: "#FEF2F2",
      format: "w3c-json",
      category: "feedback",
    });
  });

  it("detects hardcoded hex/rgb values and color helpers while ignoring comments", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ds-doctor-tok-"));
    try {
      const file = path.join(tmp, "Sample.tsx");
      fs.writeFileSync(
        file,
        [
          "// Do not use #FFFFFF or darken() in real code",
          "/* rgba(0, 0, 0, 0.5) inside block comment */",
          "declare function darken(c: string, n: number): string;",
          'const a = "#DC2626";',
          'const b = "rgba(15, 23, 42, 0.5)";',
          'const c = darken(token, 10);',
          'const ok = "hsl(var(--primary))";',
        ].join("\n"),
        "utf8"
      );

      const findings = scanHardcodedValues(tmp, [file]);
      expect(findings).toHaveLength(3);
      expect(findings.map((f) => f.kind)).toEqual([
        "hex-color",
        "rgb-hsl-color",
        "color-helper",
      ]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects light/dark token parity gaps across paired JSON files", () => {
    const demoDir = path.resolve(process.cwd(), "examples/demo-ds");
    const result = auditTokens(demoDir, ["tokens/"], []);
    expect(result.hasLightMode).toBe(true);
    expect(result.hasDarkMode).toBe(true);
    expect(result.modeParityGaps.some((g) => g.includes("feedback.info.border"))).toBe(true);
  });
});
