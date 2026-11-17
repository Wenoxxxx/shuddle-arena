# Superadmin UI redesign guide — shadcn/ui

**Purpose:** Use the Superadmin dashboard as the visual and component reference for a later, role-by-role redesign of Court Owner (arena/institution owner), Staff, Player, and Tournament Organizer pages. This is a design plan, not an implementation checklist for changing behavior.

## 1. Reference scope and current UI

Superadmin routes are registered in `app/src/App.jsx` and use `DashboardLayout`:

| Route | Current page pattern | Redesign emphasis |
|---|---|---|
| `/superadmin/dashboard` | Six platform metrics, revenue/bookings chart, user-role chart, admin activity, integration status/history | Clear overview hierarchy; keep high-value metrics first, make charts readable, and make recent activity scannable. |
| `/superadmin/users` | Account metrics, searchable/filterable paginated directory, account-edit dialog | Data table, filters, role/status badges, and a well-structured edit dialog. Current search/filter applies to loaded page only. |
| `/superadmin/staff` | Assignment metrics, searchable staff cards, oversight dialog | Staff identity and permissions at a glance; keep oversight action distinct. |
| `/superadmin/courts` | Availability metrics, responsive court cards, add/rate/status dialogs | Consistent status and price display; visually distinguish destructive/offline actions. |
| `/superadmin/disputes` | Case metrics, filters, paged case cards, decision dialog | Prioritize open cases and status; show decision/reason flow clearly. |
| `/superadmin/tournaments` | Total count, searchable tournament cards | Read-only directory in current implementation; do not imply management actions that do not exist. |
| `/superadmin/reports` | KPI cards, date/status filters, activity chart, daily results, exports | Separate filter controls from report output; keep chart and exact data complementary. |
| `/superadmin/audit` | Role metrics, search, player-role filter, four independently paged activity columns | Improve scan/read hierarchy while retaining actor, action, target, reason, and timestamp context. |
| `/superadmin/settings` | Integration cards with credential editors and activity history | Make enabled/configured/custom states obvious; preserve guarded credential changes and recovery flows. |
| `/superadmin/profile` | Shared profile page | Apply shared shell, typography, form, and feedback conventions; profile content remains shared. |

Shared frame is in `app/src/layouts/DashboardLayout.jsx`, `app/src/components/dashboard/{Sidebar,Header}.jsx`, and `app/src/app/role-config.js`. The current Superadmin-specific overrides live in `app/src/pages/superadmin/superadmin.css`; it is loaded for every role but scoped to `.superadmin-shell`.

## 2. Existing shadcn foundation

The project already has Tailwind v4, `shadcn`, `class-variance-authority`, `lucide-react`, `recharts`, and local shadcn-style components. **Reuse local components first; do not add a UI dependency or duplicate primitives.** Relevant files under `app/src/components/ui/` include:

- `Button`, `card`, `badge`, `table`, `dialog`, `input`, `textarea`, `label`, `checkbox`, `select`, `FormSelect`, `tabs`, `sheet`, `popover`, `tooltip`, `avatar`, `skeleton`, `chart`.
- Shared compositions: `Page`, `PageHeader`, `DataTable`, `SearchInput`, `Pager`, `StatusPill`, `StatCard`, and `StatSkeleton`.

Check these components before proposing additions. If a missing pattern is genuinely needed, add the smallest compatible local shadcn component (for example, an alert or dropdown menu) and use it consistently. Keep existing component behavior and Base UI integration; do not replace working project primitives just to match a shadcn example verbatim.

## 3. Visual direction

- **Feel:** calm, trustworthy operations console. Prioritize readable data and predictable controls over decoration.
- **Brand:** retain existing Shuddle green (`#0c6017`) as primary/action accent. Use semantic tokens (`primary`, `muted`, `border`, `destructive`, chart tokens) rather than hard-coded colors where possible.
- **Surfaces:** page background, card surface, and muted inset surface should be visibly distinct but subtle. Prefer thin borders and restrained elevation; avoid stacking multiple heavy shadows or tinted cards.
- **Shape:** consistent shadcn radius scale. Current Superadmin CSS uses 18px cards, while the base token radius is 10px; settle on one shared token-based radius during implementation rather than expanding per-page overrides.
- **Type:** use existing Geist/Google Sans setup and consistent hierarchy: page title, section title, supporting text, then compact metadata. Use tabular numerals for counts, money, and dates.
- **Density:** comfortable admin density. Keep tables compact but readable; card grids should not turn every record into oversized promotional tiles.
- **Light/dark:** both themes are supported by `app/src/index.css`; every semantic state, chart, focus ring, dialog, and skeleton must remain legible in both.
- **Motion:** keep existing navigation behavior, use short transitions only for state feedback, and honor reduced-motion preferences.

Use `Page` and `PageHeader` as page-level defaults. Keep page content aligned to the shared max width. Use semantic token classes instead of page-specific CSS where the existing components suffice. Avoid broad global overrides that silently affect all roles.

## 4. Component and interaction rules

| UI need | Preferred pattern |
|---|---|
| Page heading and primary actions | `PageHeader`; one clear primary action, secondary actions outlined/quiet. |
| Grouped content | `Card` with consistent `CardHeader`, `CardTitle`, optional description, and `CardContent`. Use cards for meaningful sections, not every small row. |
| Metrics | Existing `StatCard`/`StatSkeleton`; consistent label/value/icon placement, restrained accent colors, and no unsupported trend claims. |
| Directories and exact report data | `DataTable` with local `table` primitives; keep headers, row actions, and pagination usable on narrow screens (horizontal scroll where necessary). |
| Search and filtering | Existing `SearchInput`, `FormSelect`, and `DatePicker`; label filters accessibly, show applied filters when useful, and preserve current data scope. |
| State labels | `Badge`/`StatusPill`; pair color with text/icon, use consistent semantic meanings (success, pending, warning, destructive, neutral). |
| Edit/review flows | Existing `Dialog` with labelled fields, concise description, inline validation, and clear cancel/submit actions. Use destructive variant only for consequential destructive actions. |
| Loading/empty/error/success | `Skeleton` for layout-preserving loading, meaningful empty-state copy, visible `role=alert` errors, and announced status/success feedback. Provide retry only when supported. |
| Charts | Existing Recharts/chart wrappers; maintain labels/tooltips, responsive sizing, sensible empty states, and non-color-only series distinctions. Do not encode critical values solely by color. |
| Navigation and responsive shell | Keep role-config-driven navigation and existing mobile sidebar/collapse behavior. Use the same shell language across roles; keep role-specific groups, labels, and access scope. |

Accessibility baseline: semantic headings/tables/forms; explicit labels; keyboard-operable controls; visible focus; dialog focus management; sufficient contrast; non-color status cues; meaningful accessible names for icon-only controls. On mobile, actions must remain reachable and table content must not be clipped without a scroll affordance.

## 5. Superadmin page-by-page target

1. **Dashboard:** use a clear top row of key metrics, then a responsive chart/role-summary area, then activity/integration sections. Retain links to detailed pages. Avoid fixed-height panels that hide content on smaller viewports; use loading, empty, and unavailable states consistently.
2. **Users:** make directory controls a distinct toolbar above a semantic table. Keep account identity, roles, status, joined date, and action aligned. Edit dialog should group account status, roles, staff permissions (when relevant), and required reason. Preserve two-factor confirmation for elevated role changes.
3. **Staff:** make search and assignment count easy to find. Use a table if the same information fits better at scale; otherwise keep cards with identical field order and action placement. Make permissions and account/assignment status distinguishable.
4. **Courts:** use compact cards or a table according to the actual data volume; keep availability, type, and hourly rate prominent. `Add court` is primary; bulk rate is secondary. Maintenance/disable actions need clear confirmation and destructive styling only where appropriate.
5. **Disputes:** present case queue with filters and status-first hierarchy. Make each case's type, subject/booking, amount/priority, and status scannable. Decision dialog must foreground the requester-facing reason and maintain required validation.
6. **Tournaments:** present the current read-only directory and current search scope honestly. Do not add create/edit controls to the redesign spec unless the underlying capability is implemented separately.
7. **Reports:** group date/status filters and active-filter chips; keep summary cards, responsive chart, and exact daily table together. Exports remain explicit actions. Preserve date validation and existing output behavior.
8. **Audit:** make the activity fields and role grouping easier to scan. Preserve independent role filters/pagination, actor identity, timestamp, target, action, and reason. Consider tabs or a responsive stacked layout only if it keeps role context and current behavior clear.
9. **Settings:** group integrations by purpose; show enabled/configured/customized states with text badges. Credential forms should be clearly separated from status controls. Preserve masked secrets, OTP/PIN verification, provider verification, confirmation, and audit history. Never expose stored secret values in redesign.

## 6. How to reuse this reference on other roles

Apply the **shared system**, not Superadmin's privileged information architecture:

| Shared across roles | Must remain role-specific |
|---|---|
| Shell spacing, page headers, typography, card/table/form patterns, semantic colors, status badges, loading/error/empty states, keyboard/focus behavior, light/dark support. | Navigation groups and visible actions; data scope; metrics; terminology; workflow; permission/authorization boundaries. |

- **Court Owner / arena owner:** reuse shell and management patterns for own courts, staff, bookings, schedule, earnings, and settings. Do not show platform-wide accounts, cross-arena disputes, or global audit data unless authorized by an existing feature.
- **Staff:** reuse operational table/card, schedule, check-in, and report patterns at assigned-facility scope. Do not inherit Superadmin account/role management or global settings.
- **Tournament Organizer:** reuse event, registration, payment, draw, match, player, earnings, and report patterns. Keep tournament ownership and participant data scoped to authorized events.
- **Player:** keep same design tokens and accessible controls, but use a lighter task-oriented experience for booking, entries, live scores, rankings, reviews, profile, and organizer application. Do not force dense admin tables or platform KPI cards onto player tasks.

Role visibility in the UI is not authorization. Keep server checks and existing frontend access controls authoritative; redesign must not widen permissions or imply access a role does not have.

## 7. Suggested rollout and done criteria

1. Establish shared token/component conventions against Superadmin shell and one representative list/form page. Reuse existing local primitives; record only truly missing components.
2. Redesign Superadmin page patterns and verify existing behavior before applying the same primitives role by role.
3. Apply shell and common patterns to Court Owner, Staff, Organizer, and Player, then tune each role's information hierarchy without copying Superadmin navigation or data.

For each page, verify desktop and mobile widths, light and dark themes, keyboard navigation, focus visibility, loading/empty/error/success states, and actual role permissions. Regression-check existing data/filter/pagination scopes, forms, exports, confirmations, and sensitive-action verification. Build/lint/tests should pass; manually inspect pages in browser because visual correctness is not established by compilation.

## 8. Out of scope

This guide does not redesign public/auth pages, change APIs/data models, add admin capabilities, change role permissions, or prescribe new metrics. It does not claim every current Superadmin workflow is functionally complete. Keep these separate from visual redesign work.
