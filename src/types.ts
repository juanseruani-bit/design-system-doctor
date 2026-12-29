/**
 * Core domain types for design-system-doctor.
 *
 * The engine is platform- and styling-agnostic: pluggable readers translate
 * CSS custom properties, JSON/W3C tokens, React/TypeScript components, and
 * Markdown docs into these normalized contracts.
 */

export type PlatformId = "web" | "mobile" | "shared" | (string & {});

export type Severity = "error" | "warning" | "info";

export type MaturityLevel = 1 | 2 | 3 | 4;

export interface PlatformSourceConfig {
  /** Platform label, e.g. "web", "mobile", "shared". */
  platform: PlatformId;
  /** Directories or glob-like prefixes containing component files. */
  paths: string[];
  /** Optional package/import name shown in contracts, e.g. "@kora/web". */
  packageName?: string;
}

export interface DoctorConfig {
  /** Display name of the design system (auto-inferred from package.json or folder). */
  name?: string;
  /** Token source files or directories (CSS custom properties, JSON, W3C .tokens.json). */
  tokens?: string[];
  /** Component sources grouped by platform. */
  components?: PlatformSourceConfig[];
  /** Path to DESIGN.md relative to repo root (defaults to "DESIGN.md"). */
  designMd?: string;
  /** Optional ADR directory relative to repo root (defaults to "docs/adr"). */
  adrDir?: string;
  /** Optional changelog path relative to repo root (defaults to "CHANGELOG.md"). */
  changelog?: string;
  /** Path substrings to ignore during scanning (e.g. legacy, mocks, stories). */
  ignore?: string[];
}

/* ─── Tokens ─── */

export type TokenFormat = "css-var" | "json-nested" | "w3c-json";

export type TokenTier = "semantic" | "primitive" | "component" | "unknown";

export type TokenCategory =
  | "bg"
  | "text"
  | "border"
  | "action"
  | "feedback"
  | "spacing"
  | "radius"
  | "typography"
  | "other";

export interface TokenEntry {
  /** Normalized dot or CSS variable name, e.g. "action.primary" or "--color-primary". */
  name: string;
  /** Raw resolved or alias value. */
  value: string;
  format: TokenFormat;
  tier: TokenTier;
  category: TokenCategory;
  /** Theme mode inferred from filename/selector if any (e.g. "light", "dark"). */
  mode?: "light" | "dark" | "default";
  /** Relative path to source file. */
  file: string;
}

export interface HardcodedValueFinding {
  file: string;
  line: number;
  kind: "hex-color" | "rgb-hsl-color" | "color-helper";
  snippet: string;
  message: string;
}

export interface TokenAudit {
  filesScanned: string[];
  tokens: TokenEntry[];
  semanticCount: number;
  primitiveCount: number;
  semanticCategoriesFound: TokenCategory[];
  hasLightMode: boolean;
  hasDarkMode: boolean;
  /** Keys present in light mode but missing in dark mode (or vice versa). */
  modeParityGaps: string[];
  hardcodedFindings: HardcodedValueFinding[];
}

/* ─── Components ─── */

export interface PropDefinition {
  name: string;
  type: string;
  /** Extracted string/boolean union literal values when available (e.g. ["primary", "ghost"]). */
  enumValues?: string[];
  optional: boolean;
  defaultValue?: string;
}

export interface ComponentStates {
  disabled: boolean;
  loading: boolean;
  error: boolean;
  focusVisible: boolean;
  ariaOrA11y: boolean;
}

export interface ComponentContract {
  name: string;
  platform: PlatformId;
  packageName?: string;
  /** Relative path to component source file. */
  file: string;
  props: PropDefinition[];
  /** Extracted variant union values if the component has a variant/tone/appearance prop. */
  variants: string[];
  /** Extracted size union values if the component has a size/density prop. */
  sizes: string[];
  states: ComponentStates;
  /** Heuristic: interactive controls benefit more strongly from loading/disabled/focus checks. */
  isInteractive: boolean;
}

/* ─── DESIGN.md & Governance ─── */

export interface DesignMdComponentSection {
  name: string;
  headingLine: number;
  hasInventoryBlock: boolean;
  /** Tokens/variant literals mentioned inside the component section. */
  mentionedVariants: string[];
  mentionedSizes: string[];
  hasUsageGuidance: boolean;
  /** Raw human guidance text (outside inventory markers) to return in MCP contracts. */
  guidanceText: string;
}

export interface BrokenLinkFinding {
  file: string;
  line: number;
  target: string;
}

export interface DesignMdAudit {
  exists: boolean;
  path: string;
  hasTokensSection: boolean;
  hasComponentsSection: boolean;
  hasUsageRules: boolean;
  hasPlatformNotes: boolean;
  emptySections: string[];
  brokenLinks: BrokenLinkFinding[];
  components: DesignMdComponentSection[];
}

export interface AdrEntry {
  id: string;
  title: string;
  file: string;
}

export interface GovernanceAudit {
  adrDirExists: boolean;
  adrs: AdrEntry[];
  hasChangelog: boolean;
  changelogPath?: string;
}

/* ─── Drift, Score & Full Report ─── */

export type DriftCategory =
  | "missing-in-design-md"
  | "ghost-in-design-md"
  | "variant-drift"
  | "size-drift"
  | "hardcoded-value"
  | "mode-parity"
  | "broken-link"
  | "missing-design-md"
  | "missing-usage-guidance"
  | "missing-state-or-a11y";

export interface DriftIssue {
  id: string;
  category: DriftCategory;
  severity: Severity;
  component?: string;
  platform?: PlatformId;
  file?: string;
  line?: number;
  message: string;
  suggestion: string;
}

export interface PillarScore {
  id: "alignment" | "documentation" | "tokens" | "states-a11y";
  label: string;
  score: number;
  maxScore: number;
  highlights: string[];
  gaps: string[];
}

export interface PriorityAction {
  title: string;
  estimatedPoints: number;
  rationale: string;
}

export interface ScoreBreakdown {
  total: number;
  maxTotal: 100;
  maturityLevel: MaturityLevel;
  maturityLabel: string;
  pillars: PillarScore[];
  topActions: PriorityAction[];
}

export interface PlatformParityRow {
  component: string;
  platforms: Record<string, boolean>;
  variantMismatch?: string;
}

export interface ScanReport {
  toolVersion: string;
  scannedAt: string;
  rootDir: string;
  designSystemName: string;
  configUsed: DoctorConfig;
  platformsDetected: PlatformId[];
  tokens: TokenAudit;
  components: ComponentContract[];
  platformParity: PlatformParityRow[];
  designMd: DesignMdAudit;
  governance: GovernanceAudit;
  issues: DriftIssue[];
  score: ScoreBreakdown;
}
