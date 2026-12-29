import fs from "node:fs";
import path from "node:path";
import type {
  BrokenLinkFinding,
  DesignMdAudit,
  DesignMdComponentSection,
} from "../types.js";
import { relativePosix, safeReadText } from "./fs-utils.js";

export const INVENTORY_START_MARKER = "<!-- ds-doctor:inventory:start -->";
export const INVENTORY_END_MARKER = "<!-- ds-doctor:inventory:end -->";

const NON_COMPONENT_HEADINGS = new Set([
  "overview",
  "resumen",
  "tokens",
  "design tokens",
  "components",
  "componentes",
  "platform strategy",
  "plataformas",
  "platforms",
  "governance",
  "gobernanza",
  "usage",
  "uso",
  "rules",
  "reglas",
  "principles",
  "principios",
  "changelog",
  "installation",
  "instalación",
  "getting started",
  "accessibility",
  "accesibilidad",
  "theming",
  "temas",
]);

const EXTERNAL_LINK_PATTERN = /^(?:[a-z][\w+.-]*:|\/|#)/i;

export function auditDesignMd(rootDir: string, designMdRelPath = "DESIGN.md"): DesignMdAudit {
  const absRoot = path.resolve(rootDir);
  const absPath = path.resolve(absRoot, designMdRelPath);
  const relPath = relativePosix(absRoot, absPath);
  const content = safeReadText(absPath);

  if (content === null) {
    return {
      exists: false,
      path: relPath,
      hasTokensSection: false,
      hasComponentsSection: false,
      hasUsageRules: false,
      hasPlatformNotes: false,
      emptySections: [],
      brokenLinks: [],
      components: [],
    };
  }

  const lines = content.split(/\r?\n/);

  const hasTokensSection = /^#{1,3}\s+.*(tokens?|colors?|colores|theming|temas)/im.test(content);
  const hasComponentsSection = /^#{1,3}\s+.*(components?|componentes|catalog|catálogo)/im.test(
    content
  );
  const hasPlatformNotes =
    /^#{1,3}\s+.*(platform|plataforma|web.*mobile|mobile.*web)/im.test(content) ||
    /\b(web|mobile|react native)\b/i.test(content);
  const hasUsageRules =
    /(when to use|cu[aá]ndo usar|do\s*[&/]\s*don'?t|qu[eé]\s+hacer|guidelines|reglas de uso)/i.test(
      content
    );

  const emptySections = detectEmptySections(lines);
  const brokenLinks = detectBrokenLinks(absPath, relPath, lines);
  const components = extractComponentSections(lines);

  return {
    exists: true,
    path: relPath,
    hasTokensSection,
    hasComponentsSection,
    hasUsageRules,
    hasPlatformNotes,
    emptySections,
    brokenLinks,
    components,
  };
}

function detectEmptySections(lines: string[]): string[] {
  const empty: string[] = [];
  let inCodeBlock = false;
  let currentHeading: { level: number; title: string } | null = null;
  let hasContentSinceHeading = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      hasContentSinceHeading = true;
      continue;
    }
    if (inCodeBlock) continue;

    const headingMatch = trimmed.match(/^(#{2,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const title = headingMatch[2].replace(/`/g, "").trim();

      if (currentHeading && !hasContentSinceHeading && level <= currentHeading.level) {
        empty.push(currentHeading.title);
      }

      currentHeading = { level, title };
      hasContentSinceHeading = false;
      continue;
    }

    if (trimmed.length > 0 && !trimmed.startsWith("<!--")) {
      hasContentSinceHeading = true;
    }
  }

  if (currentHeading && !hasContentSinceHeading) {
    empty.push(currentHeading.title);
  }

  return empty;
}

function detectBrokenLinks(
  absDocPath: string,
  relDocPath: string,
  lines: string[]
): BrokenLinkFinding[] {
  const broken: BrokenLinkFinding[] = [];
  const docDir = path.dirname(absDocPath);
  const linkRegex = /\]\(\s*([^)\s]+)(?:\s+"[^"]*")?\s*\)/g;
  let inCodeBlock = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      continue;
    }
    if (inCodeBlock) continue;

    for (const match of line.matchAll(linkRegex)) {
      const target = match[1];
      if (!target || EXTERNAL_LINK_PATTERN.test(target)) continue;
      const targetWithoutAnchor = target.split("#")[0];
      if (!targetWithoutAnchor) continue;
      const resolved = path.resolve(docDir, decodeURIComponent(targetWithoutAnchor));
      if (!fs.existsSync(resolved)) {
        broken.push({
          file: relDocPath,
          line: i + 1,
          target,
        });
      }
    }
  }

  return broken;
}

function extractComponentSections(lines: string[]): DesignMdComponentSection[] {
  const sections: DesignMdComponentSection[] = [];
  let inCodeBlock = false;
  let insideComponentsArea = false;

  interface RawSection {
    name: string;
    headingLine: number;
    level: number;
    bodyLines: string[];
  }

  const rawSections: RawSection[] = [];
  let current: RawSection | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      if (current) current.bodyLines.push(line);
      continue;
    }
    if (inCodeBlock) {
      if (current) current.bodyLines.push(line);
      continue;
    }

    const headingMatch = trimmed.match(/^(#{2,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawTitle = headingMatch[2].replace(/`/g, "").trim();
      const lowerTitle = rawTitle.toLowerCase();

      if (level === 2 && /^(components?|componentes)\b/i.test(lowerTitle)) {
        if (current) {
          rawSections.push(current);
          current = null;
        }
        insideComponentsArea = true;
        continue;
      }

      if (level === 2 && insideComponentsArea && NON_COMPONENT_HEADINGS.has(lowerTitle)) {
        if (current) {
          rawSections.push(current);
          current = null;
        }
        insideComponentsArea = false;
        continue;
      }

      // Accept `### ComponentName` inside Components section, or any PascalCase component heading
      const looksLikeComponentName = /^[A-Z][A-Za-z0-9]+$/.test(rawTitle.split(/\s+/)[0]);
      const isCandidate =
        !NON_COMPONENT_HEADINGS.has(lowerTitle) &&
        ((insideComponentsArea && level === 3) || (level === 3 && looksLikeComponentName));

      if (isCandidate) {
        if (current) rawSections.push(current);
        const componentName = rawTitle.split(/[\s—–(-]/)[0].trim();
        current = {
          name: componentName,
          headingLine: i + 1,
          level,
          bodyLines: [],
        };
        continue;
      }

      if (current && level <= current.level) {
        rawSections.push(current);
        current = null;
      }
      continue;
    }

    if (current) {
      current.bodyLines.push(line);
    }
  }

  if (current) rawSections.push(current);

  for (const raw of rawSections) {
    const body = raw.bodyLines.join("\n");
    const startIdx = body.indexOf(INVENTORY_START_MARKER);
    const endIdx = body.indexOf(INVENTORY_END_MARKER);
    const hasInventoryBlock = startIdx !== -1 && endIdx !== -1 && endIdx > startIdx;

    const mentionedVariants = extractLabeledBackticks(
      raw.bodyLines,
      /^\s*[-*]\s*\**\s*(variants?|variantes?|tones?)\b/i
    );
    const mentionedSizes = extractLabeledBackticks(
      raw.bodyLines,
      /^\s*[-*]\s*\**\s*(sizes?|tamaños?|density|densidades?)\b/i
    );

    // Strip inventory block to inspect purely human-written guidance
    const outsideInventory = hasInventoryBlock
      ? (
          body.slice(0, startIdx) +
          "\n" +
          body.slice(endIdx + INVENTORY_END_MARKER.length)
        ).trim()
      : body.trim();

    const guidanceLines = outsideInventory
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => {
        if (!l) return false;
        if (l.startsWith("<!--")) return false;
        // Exclude pure structural metadata bullets when checking for human usage guidance
        if (
          /^[-*]\s*\**\s*(platforms?|plataformas?|variants?|variantes?|sizes?|tamaños?|density|densidades?|states?|estados?|import|package)\b/i.test(
            l
          )
        ) {
          return false;
        }
        return true;
      });

    const guidanceText = guidanceLines.join("\n").trim();
    const hasUsageGuidance =
      guidanceText.length >= 20 &&
      (/(when to use|cu[aá]ndo usar|do\b|don'?t|evitar|usar|use|never|always|nunca|siempre|deprecated|obsoleto)/i.test(
        guidanceText
      ) ||
        guidanceLines.length >= 2);

    sections.push({
      name: raw.name,
      headingLine: raw.headingLine,
      hasInventoryBlock,
      mentionedVariants,
      mentionedSizes,
      hasUsageGuidance,
      guidanceText,
    });
  }

  return sections;
}

function extractLabeledBackticks(lines: string[], linePattern: RegExp): string[] {
  const values: string[] = [];
  for (const line of lines) {
    if (!linePattern.test(line)) continue;
    for (const m of line.matchAll(/`([^`]+)`/g)) {
      const val = m[1].trim();
      if (val && !values.includes(val)) {
        values.push(val);
      }
    }
  }
  return values;
}
