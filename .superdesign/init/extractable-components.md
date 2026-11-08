# Extractable Components

## Layout components
- **DashboardLayout** — `app/src/layouts/DashboardLayout.jsx` — layout — authenticated role shell with responsive sidebar, header, scroll region. Props: `role` (defaults to `superadmin`).
- **Sidebar** — `app/src/components/dashboard/Sidebar.jsx` — layout — role-aware dashboard navigation, profile and mobile drawer. Props: `roleConfig`, `isOpen`, `onClose`, `isCollapsed`, `onToggleCollapse`, `onSignOut`, `signOutRequest`.
- **Header** — `app/src/components/dashboard/Header.jsx` — layout — dashboard top bar and account actions. Props: `roleConfig`, `onSignOutRequest`, `onMenuClick`, `onToggleCollapse`, `isSidebarCollapsed`.
- **LandingLayouts** — `app/src/layouts/LandingLayouts.jsx` — layout — public page wrapper with landing header/footer. No state props.
- **LandingHeader** — `app/src/components/landing/LandingHeader.jsx` — layout — public navigation and brand.
- **LandingFooter** — `app/src/components/landing/LandingFooter.jsx` — layout — public footer.

## Basic components
- **Button** — `app/src/components/ui/Button.jsx` — basic — button variants and sizes; see source for full props.
- **Input** — `app/src/components/ui/input.jsx` — basic — text input primitive.
- **Card** — `app/src/components/ui/card.jsx` — basic — card and header/content/footer primitives.
- **Badge** — `app/src/components/ui/badge.jsx` — basic — status/label variants.
- **Avatar** — `app/src/components/ui/avatar.jsx` — basic — avatar primitives.
- **DataTable** — `app/src/components/shared/DataTable.jsx` — basic — shared tabular display.
- **PageHeader** — `app/src/components/shared/PageHeader.jsx` — basic — page title/action header.
- **SearchInput** — `app/src/components/shared/SearchInput.jsx` — basic — search field.
- **StatusPill** — `app/src/components/shared/StatusPill.jsx` — basic — status badge.
- **FilterChips** — `app/src/components/shared/FilterChips.jsx` — basic — selectable filter controls.
- **CalendarEvents** — `app/src/components/shared/CalendarEvents.jsx` — basic — events/calendar list.
- **Logo** — `app/src/components/ui/Logo.jsx` — basic — existing brand mark; reuse actual component/asset, do not invent substitute.

Hardcoded copy, icon names, asset sources, and styling stay inside components unless represented as state/navigation props above.
