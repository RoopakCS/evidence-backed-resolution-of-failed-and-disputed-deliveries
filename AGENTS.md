# UI implementation guidance

Before changing UI in `customerclient`, `driverclient`, or `adminclient`, read the repository-root [`DESIGN.md`](DESIGN.md). It is the canonical shared design system.

Use the shared tokens from [`design-system/tokens.css`](design-system/tokens.css) for colors, typography, radii, and global styles. Do not add a competing client-level design system or hard-code shared token values in components. Keep role-specific layout and workflow decisions within their client.
