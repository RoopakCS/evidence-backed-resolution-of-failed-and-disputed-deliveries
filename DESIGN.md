# Docket design system

This is the canonical visual source of truth for the customer, driver, and admin clients. The clients share brand, typography, color, spacing, and interaction rules; their page layouts and workflows remain tailored to their audiences.

The implementation tokens live in [`design-system/tokens.css`](design-system/tokens.css). Each client imports that file. Update the shared tokens there rather than redefining global values in a client stylesheet.

All clients use the shadcn Nova visual style. The customer client uses `radix-nova`; the driver and admin clients use `base-nova` to match their existing primitive libraries.

## Product and visual direction

Docket helps people manage shipments and resolve failed or disputed deliveries with clear, trustworthy evidence. The interface should feel dependable, calm, and operationally clear. Prioritize readable shipment details, explicit status, visible next steps, and evidence that can be reviewed without ambiguity.

Avoid unrelated finance or crypto terminology, decorative gradients, excessive shadows, and color-only status communication.

## Shared foundations

| Token | Value | Use |
| --- | --- | --- |
| Page background | `#f7f8fb` | Shared app canvas |
| Surface | `#ffffff` | Cards, fields, menus, and dialogs |
| Text | `#101114` | Primary content |
| Muted text | `#686b82` | Supporting copy and metadata |
| Primary | `#5741d8` | Main actions, links, focus, and active navigation |
| Primary hover/active | `#5b1ecf` | Pressed and high-emphasis active states |
| Secondary surface | `#f0edff` | Quiet action and selected-state backgrounds |
| Border | `#dedee5` | Inputs, cards, and separators |
| Success | `#149e61` / `#026b3f` | Positive and completed states |
| Warning | `#a45b08` / `#794200` | Attention and pending states |
| Error | `#ba1a1a` | Failed and destructive states |
| Info | `#3566bd` / `#244b91` | Informational states |

Use Manrope for headings and Hanken Grotesk for interface text. The base radius is 12px; use 12px for standard controls and 16px for cards. Use the shared card elevation token and 8px spacing rhythm, with 4px increments only for compact details. Standard buttons should be at least 44px tall; compact sizes are reserved for genuinely dense data controls.

Use semantic Tailwind utilities such as `bg-background`, `text-foreground`, `text-muted-foreground`, `bg-primary`, `border-border`, and `ring-ring`, or the corresponding CSS variables. Use the `docket-xs`–`docket-2xl` spacing utilities (for example, `gap-docket-md`) for the shared spacing scale; keep Tailwind's `max-w-*` utilities for container widths. Do not copy token hex values into component styles.

## Interaction and accessibility

- Keep keyboard focus clearly visible and preserve the shared focus color.
- Meet WCAG AA contrast for normal text (at least 4.5:1).
- Pair status colors with text or an icon; do not rely on color alone.
- Provide visible labels, inline validation, loading feedback, and clear recovery actions.
- Keep touch targets at least 44px where practical and honor reduced-motion preferences.
- Keep icons consistent with the existing Lucide icon set; do not use emoji as interface icons.

## Client-specific guidance

Keep the shared visual foundations consistent, but do not force identical layouts across roles:

- **Customer:** emphasize shipment tracking, delivery choices, and clear evidence/status history.
- **Driver:** prioritize quick, mobile-friendly delivery updates and attempt evidence capture.
- **Admin:** optimize for shipment oversight, exception triage, and evidence review in data-dense views.

Document a deliberate role-specific exception next to the relevant client implementation. Do not redefine the shared brand palette, typography, or radius scale for that exception.
