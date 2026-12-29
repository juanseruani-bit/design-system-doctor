import fs from "node:fs";
import path from "node:path";
import type { AdrEntry, GovernanceAudit } from "../types.js";
import { relativePosix, safeReadText, walkFiles } from "./fs-utils.js";

export function auditGovernance(
  rootDir: string,
  adrDir = "docs/adr",
  changelogPath = "CHANGELOG.md"
): GovernanceAudit {
  const absRoot = path.resolve(rootDir);
  const absAdrDir = path.resolve(absRoot, adrDir);
  const adrDirExists = fs.existsSync(absAdrDir) && fs.statSync(absAdrDir).isDirectory();

  const adrs: AdrEntry[] = [];
  if (adrDirExists) {
    const files = walkFiles(absAdrDir, { extensions: [".md"] });
    for (const file of files) {
      const content = safeReadText(file);
      if (!content) continue;
      const base = path.basename(file, ".md");
      const headingMatch = content.match(/^#\s+(.+)$/m);
      const idMatch = base.match(/^(\d+)/);
      const id = idMatch ? `ADR-${idMatch[1]}` : base.toUpperCase();
      const title = headingMatch ? headingMatch[1].trim() : base;
      adrs.push({
        id,
        title,
        file: relativePosix(absRoot, file),
      });
    }
  }

  const absChangelog = path.resolve(absRoot, changelogPath);
  const hasChangelog = fs.existsSync(absChangelog) && fs.statSync(absChangelog).isFile();

  return {
    adrDirExists,
    adrs,
    hasChangelog,
    changelogPath: hasChangelog ? relativePosix(absRoot, absChangelog) : undefined,
  };
}
