# ADR-001: Semantic Tokens Across Web and Mobile

## Context
Product screens previously relied on raw hex values and ad-hoc hover adjustments, making dark mode and cross-platform consistency costly.

## Decision
All components must consume semantic tokens grouped under `bg`, `text`, `border`, `action`, and `feedback`. Raw hex codes and color helpers (`darken`, `lighten`) are disallowed inside components.

## Consequences
- Dark mode is handled entirely at the token layer.
- Web and Mobile share the same token contract while keeping platform-native component implementations.
