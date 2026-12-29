---
name: design-system-doctor
description: Keep UI screens and component changes aligned with the real Design System in code. Use before creating or editing UI screens, adding component variants, or updating DESIGN.md.
---

# Design System Doctor — Agent Workflow

Follow this workflow whenever you build a UI screen, prototype a feature, or change a Design System component.

## 1. Check the real contract before writing UI
Do **not** guess component names, props, variants, or token names.
1. Call `list_components` (MCP) — or check `DESIGN.md` — to see which components exist for the target platform (`web`, `mobile`, etc.).
2. For every component you plan to use, call `get_component_contract(name)` to get:
   - Exact code props, variants, sizes, and supported states (`disabled`, `loading`, `error`).
   - Human **Do / Don't** usage guidance from `DESIGN.md`.
   - Relevant Architecture Decision Records (ADRs) so you respect platform rules.

## 2. Respect semantic tokens and accessibility states
- Never write raw hex colors (`#DC2626`), raw `rgb()`/`hsl()` colors, or ad-hoc color helpers (`darken()`, `lighten()`) in components or screens.
- Use semantic tokens (`bg.*`, `text.*`, `border.*`, `action.*`, `feedback.*` or your semantic CSS variables).
- Preserve required states on interactive controls: `disabled`, `loading` (for async actions), `error` (for inputs), `focus-visible` (web), and ARIA / native accessibility roles.

## 3. Validate touched files before finishing
After creating or editing UI files:
1. Call `check_drift({ files: ["path/to/edited/file.tsx"] })` (or run `npx ds-doctor scan --files path/to/file.tsx`).
2. Fix every reported error or hardcoded value before returning the result to the user.

## 4. Keep `DESIGN.md` in sync (never silently rewrite human rules)
If you added a new component or changed a component's variants/sizes:
1. Call `get_design_md_updates` (or run `npx ds-doctor sync`).
2. Review the diff preview with the user before applying changes (`npx ds-doctor sync --write`).
3. Never delete or overwrite human usage guidance outside `<!-- ds-doctor:inventory:start/end -->` markers.
