#!/usr/bin/env node

import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { TOOL_VERSION } from "../core/scanner.js";
import {
  handleCheckDrift,
  handleGetComponentContract,
  handleGetDesignMdUpdates,
  handleListComponents,
} from "./tools.js";

const defaultRootDir = path.resolve(
  process.argv[2] ?? process.env.DS_DOCTOR_ROOT ?? process.cwd()
);

const server = new McpServer({
  name: "design-system-doctor",
  version: TOOL_VERSION,
});

server.tool(
  "list_components",
  "List all real Design System components across platforms, their variants, token categories, ADRs, and current Agent-Readiness Score. Call this before building any UI screen.",
  {
    rootDir: z
      .string()
      .optional()
      .describe("Optional repo root directory. Defaults to the configured workspace root."),
    platform: z
      .string()
      .optional()
      .describe("Optional platform filter such as 'web' or 'mobile'."),
  },
  async (args) => {
    const data = handleListComponents(args, { rootDir: defaultRootDir });
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  }
);

server.tool(
  "get_component_contract",
  "Get the authoritative contract for a component: real code props, variants, sizes, states, and human Do/Don't usage guidance from DESIGN.md.",
  {
    name: z.string().describe("Exact component name, e.g. 'Button' or 'DsButton'."),
    rootDir: z
      .string()
      .optional()
      .describe("Optional repo root directory. Defaults to the configured workspace root."),
    platform: z
      .string()
      .optional()
      .describe("Optional platform filter such as 'web' or 'mobile'."),
  },
  async (args) => {
    const data = handleGetComponentContract(args, { rootDir: defaultRootDir });
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  }
);

server.tool(
  "check_drift",
  "Check newly created or edited UI files for Design System drift: hardcoded hex/rgb colors, ad-hoc color helpers (darken/lighten), and invalid component variants.",
  {
    files: z
      .array(z.string())
      .min(1)
      .describe("Relative or absolute file paths to check for Design System drift."),
    rootDir: z
      .string()
      .optional()
      .describe("Optional repo root directory. Defaults to the configured workspace root."),
  },
  async (args) => {
    const data = handleCheckDrift(args, { rootDir: defaultRootDir });
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  }
);

server.tool(
  "get_design_md_updates",
  "Preview safe inventory updates needed to keep DESIGN.md aligned with component code, plus manual review items (ghost components, broken links). Never overwrites human guidance.",
  {
    rootDir: z
      .string()
      .optional()
      .describe("Optional repo root directory. Defaults to the configured workspace root."),
  },
  async (args) => {
    const data = handleGetDesignMdUpdates(args, { rootDir: defaultRootDir });
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("design-system-doctor MCP server failed:", err);
  process.exit(1);
});
