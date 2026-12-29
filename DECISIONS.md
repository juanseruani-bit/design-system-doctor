# Architecture Decisions (`design-system-doctor`)

## ADR-001: Deterministic core first, AI agents via MCP
- **Decision:** Keep all scanning, drift detection, and scoring 100% deterministic (zero LLM calls, zero external network requests). Expose the resulting contracts and drift checks to coding agents through a local stdio MCP server and a `SKILL.md`.
- **Why:** Teams with NDAs cannot send proprietary code to external APIs, and drift checks must be fast, reproducible, and testable in CI without hallucination noise.

## ADR-002: Official TypeScript Compiler API over regex component parsing
- **Decision:** Use the official `typescript` package to parse `.tsx`/`.ts` component files and extract prop interfaces, union variants (`"primary" | "ghost"`), and default values.
- **Why:** Regex parsers break on multiline types, imported unions, and generic wrappers (MUI, Radix, React Native). The TS AST works identically across Tailwind, MUI, CSS Modules, and React Native.

## ADR-003: Flexible `DESIGN.md` with safe inventory markers
- **Decision:** Never force teams to rewrite an existing `DESIGN.md`. Read common Markdown conventions (`### ComponentName`, Do/Don't headings), and support optional `<!-- ds-doctor:inventory:start/end -->` blocks so `sync` only updates code-derived inventory and never overwrites human design guidance.
- **Why:** Code owns *what exists*; `DESIGN.md` owns *when and how to use it*.

## ADR-004: Dry-run by default (`sync` never edits silently)
- **Decision:** `ds-doctor sync` previews exact diffs by default and only writes to disk when explicitly confirmed with `--write`.
- **Why:** Automated changes to Design System documentation should be guided and human-reviewed, never blind rewrites.

## ADR-005: Multi-platform & multi-format token support from v0.1
- **Decision:** Support multiple component platform packages (e.g., `web` and `mobile`) and three common token formats (CSS custom properties, nested semantic JSON, and W3C `$value` JSON) through normalized domain contracts in `src/types.ts`.
- **Why:** Real production design systems rarely fit a single-folder Tailwind template.
