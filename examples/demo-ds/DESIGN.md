# Kora UI — DESIGN.md

Reference contract for designers, engineers, and AI coding agents building interfaces with Kora UI.

## Platform Strategy
- `@kora/web` serves desktop and responsive web apps.
- `@kora/mobile` provides native touch components (minimum 44dp hit targets).
- Both platforms share the semantic token contract described in [ADR-001](./docs/adr/001-semantic-tokens.md).
- Release policy is tracked in [ADR-999](./docs/adr/999-missing.md).

## Tokens
Use semantic tokens exclusively (`bg.*`, `text.*`, `border.*`, `action.*`, `feedback.*`) plus spacing/radius CSS variables (`--kora-spacing-*`, `--kora-radius-*`). Never hardcode raw hex values in components.

## Components

### Button

<!-- ds-doctor:inventory:start -->
- **Platforms:** `web`, `mobile`
- **Variants:** `primary` | `secondary` | `ghost` | `danger`
- **Sizes:** `sm` | `md` | `lg`
- **States:** `disabled`, `loading`, `focus-visible`
<!-- ds-doctor:inventory:end -->

**When to use / Do & Don't:**
- Do use at most one `primary` button per screen or dialog.
- Do activate `loading` during async submissions instead of hiding the button.
- Don't use `danger` without a confirmation step for irreversible actions.

### Input

- **Platforms:** `web`
- **States:** `disabled`, `error`

**When to use / Do & Don't:**
- Do pair every input with a visible label and actionable `error` message when invalid.
- Don't rely on placeholder text as a replacement for a label.

### Badge

- **Platforms:** `web`, `mobile`
- **Variants:** `neutral` | `success` | `warning` | `danger`

### Alert

- **Platforms:** `web`
- **Variants:** `info` | `success` | `warning` | `danger`

**When to use / Do & Don't:**
- Do use inline banners for contextual feedback without blocking the user's task.
- Don't stack more than two alerts in the same viewport.

### Modal

- **Platforms:** `web`

**When to use / Do & Don't:**
- Do reserve modals for focused, interrupting decisions.
- Don't open a modal from inside another modal.

### ListItem

- **Platforms:** `mobile`

**When to use / Do & Don't:**
- Do use stacked touch rows on mobile instead of wide multi-column tables.

### LegacyBanner

- **Platforms:** `web`
- **Variants:** `info` | `promo`

**When to use / Do & Don't:**
- Deprecated top banner (kept here intentionally to demonstrate ghost-component drift detection).
