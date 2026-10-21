# Landing dark-mode design reference

**Purpose:** Reference for later color review of auth pages and all role dashboards. This documents **current landing implementation**, not a mandate to copy its selectors or claim other pages already match. Recheck cited source before changing colors. No auth, dashboard, or integration settings are changed by this document.

## Theme boundary and behavior

- `app/src/layouts/LandingLayouts.jsx`: root `.arena-landing` carries `data-theme="light"|"dark"`; the shared theme hook stores `shuddle-theme` in `localStorage`. Old `arena-landing-theme` is read once when no shared preference exists, then removed. Default is light; storage errors fall back to light. Successful sign-out resets the shared preference to light.
- `app/src/hooks/theme-view-transition.js`: bottom-left circular reveal via View Transitions API; reduced-motion/unsupported browsers switch immediately. `app/src/pages/landing/landing.css` gives transition pseudo-element viewport coverage above landing header/map chrome.
- Landing colors remain scoped to `.arena-landing[data-theme]`; the shared theme also sets the app-wide `.dark` class for dashboard/shadcn controls. Auth uses `.auth-page[data-theme]` for branded colors. Landing, auth and dashboard now share a preference.

## Palette actually used in landing dark mode

Source: `app/src/pages/landing/landing.css`, `.arena-landing[data-theme="dark"]`. Values are intentionally split between **brand-green fills** and **high-contrast green ink**.

| Role | Current value | Usage / caution |
| --- | --- | --- |
| Background `--color-brand-bg` | `#101a13` | Landing root, header/footer and locations surface. |
| Card `--color-brand-card` | `#27372b` | Available branded card surface; inspect each component before adopting. |
| Primary text `--color-brand-text` | `#f4f7f1` | Headings/body on dark background. |
| Muted text `--color-brand-text-mute` | `#b9c9ba` | Supporting copy, navigation, footer metadata. |
| Hover surface `--color-brand-nav-hover` | `#23382a` | Nav/button hover and services section background. |
| Brand accent `--color-brand-accent` | `#0c6017` | Filled CTAs, colored sections, brand identity; **not** suitable as small text on near-black. |
| Readable accent `--arena-accent-ink` | `#8cd797` | Links, eyebrows, highlighted headings, icons, footer, location labels and scrollbar thumb on dark surfaces. Keep separate from fill accent. |
| Divider `--arena-line` | `rgb(140 215 151 / 36%)` | Borders around nav/header, location cards, separators. Check subtle 1px strokes visually. |

## Component-specific exceptions

- Header: translucent dark background and blur; dark nav pill uses `rgb(140 215 151 / 8%)`; hover surfaces use `#23382a`, readable hover text `#8cd797`. Login/theme/menu icons use readable accent. Signup stays **brand-green `#0c6017` with white text**; hover fill `#094d12`. Mobile menu restores white signup text after generic link styling.
- Hero: image with dark gradient overlay and white text, independent of main page surface; rotating phrase highlights `#a9e9ad`. Its light CTA uses `#e8f3e6` and dark text `#164b25` in dark mode; hover background white. Keep readable over image at all breakpoints.
- Intro/services/footer: brand-green text rules are overridden with `--arena-accent-ink` on dark backgrounds. Service artwork uses `#205333` with `#f4f7f1` text/icon, rather than light green text on white. Services surface inherits `--color-brand-nav-hover`.
- Community: dark mode overrides section background to `#163e25` and text to `#f4f7f1`; base step/CTA dividers use `#ffffff50` (translucent white). Check small labels and outlines during visual review.
- Locations: section background inherits `--color-brand-bg`; borders use `--arena-line`. Elements with `.text-brand-accent` use readable ink. Filled `.bg-brand-accent` directions CTA keeps white text on `#0c6017`. Map popup/chrome has separate styling in `app/src/components/landing/court-map.css`; verify actual rendered contrast there separately.
- Scrollbars: root `html` is outside `.arena-landing`, so `html:has(.arena-landing[data-theme="dark"])` applies native dark `color-scheme` and scrollbar colors. Desktop landing uses floating scrollbar (`app/src/components/shared/FloatingScrollbar.jsx` and `floating-scrollbar.css`); on touch/mobile, native scrollbar remains. Landing floating thumb uses readable accent; dashboard floating scrollbar uses separate `.dark` styling.

## Guidance for later auth/dashboard color work

1. Inventory `app/src/components/auth/auth.css`, auth page components, `app/src/index.css` shadcn variables, `app/src/layouts/DashboardLayout.jsx`, `app/src/components/dashboard/Sidebar.css`, and each role dashboard before editing. They use different theme scopes and background surfaces.
2. Preserve brand accent `#0c6017` for filled controls/brand areas; on dark surfaces prefer `#8cd797` **for foreground ink only**. Pair filled green with white text; pair pale green surfaces with dark text. Do not globally replace shadcn `--primary` or force landing selectors into auth/dashboard.
3. For each surface, check text, muted text, icon, hover/focus, outline, chart, badge, form validation, disabled state, table separator and scroll indicator. Contrast should be verified visually and with a contrast checker, especially small text and translucent borders; this file is not an accessibility audit.
4. Keep existing Google login, Leaflet map and Resend password-recovery integrations operational. Color alignment should not alter their enablement, API, or credentials. Test light/dark, mobile/desktop, and reduced motion after changes.

**Source of truth:** `app/src/pages/landing/landing.css` and `app/src/layouts/LandingLayouts.jsx`. If palette or implementation changes, update this reference in the same change.
