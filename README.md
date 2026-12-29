# 🩺 design-system-doctor

> **Anti-drift auditor, Agent-Readiness scorer, and local MCP server for Design Systems in code.**

When teams use AI coding agents (Cursor, Claude Code, Antigravity) to build or prototype UI, the #1 failure mode is **drift**: code evolves, hardcoded colors creep in, and `DESIGN.md` goes stale in weeks.

`design-system-doctor` keeps your Design System code and `DESIGN.md` aligned with a simple rule:
- **Code owns *what exists*** (components, props, variants, sizes, tokens, platforms).
- **`DESIGN.md` owns *when and how to use it*** (human Do / Don't guidance).

100% deterministic, 100% local (zero source code ever leaves your machine), and built for real multi-platform and single-app codebases.

> **Interactive visual guide (ES / EN):** [juanseruani-bit.github.io/design-system-doctor](https://juanseruani-bit.github.io/design-system-doctor/)  
> **Live demo HTML report:** [juanseruani-bit.github.io/design-system-doctor/demo-report.html](https://juanseruani-bit.github.io/design-system-doctor/demo-report.html)  
> *(Local offline copies live in [`docs/index.html`](./docs/index.html) and [`docs/demo-report.html`](./docs/demo-report.html)).*

---

## Quick Start (60 seconds)

```bash
npm install
npm run build

# 1. Run a full audit on the included multi-platform demo (Kora UI)
node dist/cli.js scan ./examples/demo-ds --html ./ds-doctor-report.html

# 2. Preview safe DESIGN.md inventory updates (dry-run by default)
node dist/cli.js sync ./examples/demo-ds

# 3. Run a focused check on a single touched file (no legacy repo noise)
node dist/cli.js scan ./examples/demo-ds --files packages/web/components/Input.tsx
```

Point it at **your own repository** (zero-config auto-detection for monorepos and React/Tailwind/shadcn apps):

```bash
node dist/cli.js scan /path/to/your-design-system --html
node dist/cli.js init /path/to/your-design-system --dry-run
```

---

## The 4-Pillar Agent-Readiness Score (0–100)

Every scan produces an explainable score, a maturity level (Levels 1–4), and the **Top 3 highest-impact actions**:

| Pillar | Weight | What it checks |
|---|---:|---|
| **1. Zero Drift (`DESIGN.md` vs Code)** | **30 pts** | Undocumented components, ghost components removed from code, variant/size mismatches, and cross-platform parity. |
| **2. AI-Ready Documentation & Governance** | **25 pts** | Structure of `DESIGN.md`, human Do/Don't usage rules, zero broken relative links, plus ADRs (`docs/adr/`) and `CHANGELOG.md`. |
| **3. Semantic Tokens & Clean Usage** | **25 pts** | Semantic categories (`bg`, `text`, `border`, `action`, `feedback`), Light/Dark parity, and zero hardcoded `#HEX`, `rgb()`, or `darken()`/`lighten()` calls inside components. |
| **4. Component States & Base Accessibility** | **20 pts** | Support for `disabled`, `loading`, `error`, `focus-visible`, and ARIA / native accessibility roles on interactive controls. |

---

## Safe `DESIGN.md` Sync (Never Overwrites Human Guidance)

`ds-doctor sync` previews diffs by default (`--write` to apply) and only updates lines inside optional inventory markers:

```markdown
### Button

<!-- ds-doctor:inventory:start -->
- **Platforms:** `web`, `mobile`
- **Variants:** `primary` | `secondary` | `ghost` | `danger` | `outline`
- **Sizes:** `sm` | `md` | `lg`
- **States:** `disabled`, `loading`, `focus-visible`
<!-- ds-doctor:inventory:end -->

**When to use / Do & Don't:**
- Do use at most one `primary` button per screen or dialog.
- Don't use `danger` without a confirmation step for irreversible actions.
```

- Human rules outside the markers are **never overwritten**.
- Ghost components and broken links are **never auto-deleted** — they are reported under *Requires human review*.

---

## CLI Commands

| Command | Description |
|---|---|
| `ds-doctor scan [dir]` | Audits tokens, components, `DESIGN.md`, and governance. Supports `--html [file]`, `--json [file]`, `--files <a,b>`, `--ci`, and `--min-score <N>`. |
| `ds-doctor init [dir]` | Auto-detects your layout and generates `ds-doctor.config.json` + a starter `DESIGN.md`. Supports `--dry-run` and `--force`. |
| `ds-doctor sync [dir]` | Dry-run diff preview of `DESIGN.md` inventory updates. Pass `--write` to apply. |

---

## Connect to AI Coding Agents (Local MCP Server + Skill)

Expose your real Design System directly to **Antigravity, Cursor, or Claude Code** via local `stdio` MCP:

```json
{
  "mcpServers": {
    "design-system-doctor": {
      "command": "node",
      "args": ["/absolute/path/to/design-system-doctor/dist/mcp/server.js", "/path/to/your-design-system"]
    }
  }
}
```

### Included MCP Tools
1. **`list_components`** — Lists all components by platform, variants, token categories, ADRs, and current Agent-Readiness Score.
2. **`get_component_contract`** — Returns the combined truth for a component: exact code props/variants/states **+ human Do/Don't usage rules** from `DESIGN.md`.
3. **`check_drift`** — Checks only the files an agent just created or edited for hardcoded colors, `darken()`/`lighten()`, and invalid JSX variants.
4. **`get_design_md_updates`** — Previews safe `DESIGN.md` inventory diffs and items needing human review.

Copy [`skill/SKILL.md`](./skill/SKILL.md) into your repo's `.agents/skills/` or `.claude/skills/` folder so agents automatically consult the MCP before writing UI and validate with `check_drift` afterward.

---

## Adapting to Your Company's Design System

Out of the box, `design-system-doctor` supports:
- **Multi-platform monorepos** (`packages/web`, `packages/mobile`) and **single-app / shadcn/ui** repos (`src/components/ui`).
- **React + TypeScript** components (standard interfaces/type unions, `cva()` variants, MUI, Radix, Base UI, and React Native).
- **Three token formats:** CSS custom properties (`--*`), nested semantic JSON, and W3C Design Tokens (`$value`).

Optional `ds-doctor.config.json` lets any team map custom folders and ignore legacy directories:

```json
{
  "name": "Kora UI",
  "tokens": ["tokens/"],
  "components": [
    { "platform": "web", "packageName": "@kora/web", "paths": ["packages/web/components"] },
    { "platform": "mobile", "packageName": "@kora/mobile", "paths": ["packages/mobile/components"] }
  ],
  "designMd": "DESIGN.md",
  "adrDir": "docs/adr",
  "changelog": "CHANGELOG.md",
  "ignore": ["__tests__", ".stories."]
}
```

---

## Project Structure & Architecture

```text
design-system-doctor/
├── src/
│   ├── core/          # Config auto-detect, token/component/DESIGN.md/governance readers, scorer & sync
│   ├── reporters/     # Terminal formatter + zero-dependency offline HTML report
│   ├── mcp/           # Local stdio MCP server + 4 testable tool handlers
│   └── cli.ts         # init / scan / sync CLI entrypoint
├── skill/SKILL.md     # Copy-paste agent skill for Antigravity, Cursor, and Claude Code
├── examples/demo-ds/  # Kora UI — NDA-free multi-platform demo with intentional drift
├── tests/             # Vitest unit and integration suite
└── DECISIONS.md       # Architecture Decision Records (ADR-001..005)
```

Read [`DECISIONS.md`](./DECISIONS.md) for the reasoning behind each architectural choice.

---

Built by **Juan Sebastián Ruani** — Product Designer & UX Engineer · [Portfolio](https://juan-ruani.vercel.app/) · [LinkedIn](https://www.linkedin.com/in/jsruani)
