# DESIGN.md — Shuddle Arena Design System & Responsiveness Guide

> **How to use this file**
> Scan this document before building any page or component.
> It defines every token, breakpoint, layout rule, and pattern used across the app.
> Following it keeps every screen consistent and fully responsive.

---

## 1. Brand Identity

| Token | Value | Usage |
|---|---|---|
| Brand name | **Shuddle Arena** | Always spelled exactly this way |
| Tone | Premium, energetic, clean | Think sports + modern SaaS |
| Primary color | `#0c6017` (brand-accent) | CTAs, active states, highlights |
| Background | `#fffafa` (brand-bg) | Page background |
| Card background | `#c4c4c4` (brand-card) | Subtle card surfaces |
| Text — primary | `#050505` (brand-text) | Body copy, headings |
| Text — secondary | `#ffffff` (brand-text-secondary) | Text on dark/colored surfaces |
| Text — muted | `#6e6e6e` (brand-text-mute) | Captions, placeholders, labels |
| Nav hover bg | `#fffded` (brand-nav-hover) | Pill hover state on nav items |

---

## 2. Typography

| Role | Font | Weight | Notes |
|---|---|---|---|
| Display / headings | **EpicPro** | 400 (normal) | `font-display` — all `h1–h6` by default |
| Body / UI | **Google Sans** | 400 / 500 / 600 | `font-sans` — all `p`, `span`, inputs |

### Scale reference (Tailwind)

| Use | Class | Size |
|---|---|---|
| Hero h1 | `text-5xl → sm:text-6xl → md:text-7xl` | 48–72px |
| Section heading | `text-3xl → md:text-4xl` | 30–36px |
| Card title | `text-xl → text-2xl` | 20–24px |
| Body | `text-sm md:text-base` | 14–16px |
| Caption / label | `text-sm` | 14px |
| Fine print | `text-xs` | 12px |

### Form / auth scale (industry-standard compact)

| Use | Class | Size |
|---|---|---|
| Auth title | `text-[22px] md:text-2xl font-bold` | 22–24px |
| Auth subtitle | `text-[13px] md:text-sm text-brand-text-mute` | 13–14px |
| Field label | `text-xs md:text-[13px] font-medium` | 12–13px |
| Input text | `text-sm` (16px on mobile inputs only to stop iOS zoom) | 14px / 16px mobile |
| Helper / error | `text-xs` | 12px |

Auth titles never use the Hero / Section scale.

---

## 3. Color Tokens in Code

These CSS custom properties are defined in `src/index.css` via `@theme {}` and are available as Tailwind utilities:

```
bg-brand-accent          → #0c6017
bg-brand-bg              → #fffafa
bg-brand-card            → #c4c4c4
bg-brand-nav-hover       → #fffded
text-brand-text          → #050505
text-brand-text-secondary → #ffffff
text-brand-text-mute     → #6e6e6e
border-brand-accent      → #0c6017
```

---

## 4. Breakpoints (Tailwind defaults)

| Prefix | Min-width | Target devices |
|---|---|---|
| *(none)* | 0px | Mobile portrait — design here first |
| `sm:` | 640px | Mobile landscape / large phones |
| `md:` | 768px | Tablets (portrait) |
| `lg:` | 1024px | Tablets (landscape) / small laptops |
| `xl:` | 1280px | Desktops |
| `2xl:` | 1536px | Large / wide screens |

---

## 5. Responsive Layout Rules

### 5.1 — Mobile-First Always
Write base styles for mobile, then layer `sm:`, `md:`, `lg:` overrides. Never write desktop-only code without a mobile fallback.

### 5.2 — Max-width Container
All page content must be wrapped in:
```jsx
<div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
```
- Horizontal padding: `px-4` (mobile) → `sm:px-6` → `lg:px-8`
- Never let content touch the screen edges on mobile.

### 5.3 — Grid Patterns

| Layout need | Mobile | Tablet | Desktop |
|---|---|---|---|
| 2-column content | `grid-cols-1` | `grid-cols-2` | `grid-cols-2` |
| 3-column cards | `grid-cols-1` | `grid-cols-2` | `grid-cols-3` |
| Hero (text + image) | stacked | stacked | `lg:grid-cols-12` (7+5 split) |
| Dashboard sidebar | hidden sidebar | hidden sidebar | `lg:grid-cols-[240px_1fr]` |
| Footer columns | `grid-cols-1` | `grid-cols-2` | `grid-cols-4` |

### 5.4 — Split-Panel Pages (Auth, Onboarding)
- **Mobile / Tablet**: Hide the left branding panel (`hidden lg:flex`). Show only the form panel full-width.
- **Desktop (lg+)**: Show the green branding panel on the left (`lg:w-1/2`), form on the right.
- Form panel must always be scrollable: `overflow-y-auto` on the right column.

### 5.5 — Navigation
- **Mobile**: Hide desktop nav (`hidden md:flex`). Show a hamburger icon. Provide a "Sign in" text link next to the hamburger for quick access.
- **Tablet / Desktop**: Show full nav with pill hover links + CTA button.
- **Expanded dashboard sidebar**: 32px desktop navigation rows, 44px mobile/coarse-pointer targets, 8px group gaps, and 2px gaps between links. Use sentence-case group labels and a flat green active row. Keep sidebar width, header, account footer, and collapsed-mode styling unchanged when adjusting expanded navigation density.
- **Desktop collapse motion**: Keep the sidebar's left edge anchored and animate its width from 224px to 56px. Use fixed left offsets instead of auto-centering collapsed controls during the transition; preserve the collapsed endpoint styling. Disable the width transition for reduced-motion preferences.
- **Sidebar identity motion**: Keep the brand mark and profile avatar at fixed left offsets. Animate label width/opacity and the profile chevron over 200ms with `ease-out`, matching the sidebar; avoid `display: none` and `transition-all`. Keep mobile labels visible and disable these transitions under reduced motion.

### 5.6 — Touch Targets
All interactive elements (buttons, links, form fields) must be at least **44×44px on touch / mobile**.
- `40px` height (`h-10`) is allowed on desktop / mouse-driven layouts.
- Use `py-2.5` minimum on inputs and buttons (`py-3` on mobile touch).
- Increase tap area with padding, not just visual size.

---

## 6. Component Tokens

> **[!IMPORTANT] Shadcn/ui Architecture**
> We use **shadcn/ui** for all future component builds. Before building custom UI elements (cards, buttons, inputs, dialogs, etc.), always check if a shadcn component exists and install it (`npx shadcn@latest add <component>`). All shadcn components will be placed in `src/components/ui/` and should be styled using our custom brand tokens (`bg-brand-accent`, etc.) where appropriate.

### Buttons
```
Padding X : 1.25rem (px-5)
Padding Y : 0.625rem (py-2.5)
Height    : h-10 (40px) desktop / h-11 (44px) touch-mobile
Font      : text-sm (14px) / font-semibold
Radius    : --btn-radius     → 9999px (rounded-full, kept)
Hover BG  : #094d12
Shadow    : 0 1px 2px 0 rgba(12,96,23,0.15)
```
- On mobile (`< sm`), full-width buttons are preferred (`w-full`).
- On `sm:` and above, revert to auto-width inline.

### Form Inputs
```
Border radius : rounded-[10px]
Border        : border border-gray-200
Focus ring    : border-brand-accent + ring-3 #0c60171a
Padding       : px-3.5 py-2.5
Height        : h-10 (40px) desktop / h-11 (44px) touch-mobile
Font size     : text-sm (14px), 16px on mobile inputs only to stop iOS zoom
```

### Cards
```
Border radius   : rounded-xl (12px)
Background      : bg-white/60 or bg-white
Backdrop blur   : backdrop-blur-xl (glassmorphism variants)
Border          : border border-white/40 or border-gray-200
Shadow          : shadow-sm or shadow-md
```

### Icons
- Library: **lucide-react**
- Default size: `16–18px` with `strokeWidth={1.8}`
- Inside icon containers: `w-9 h-9 rounded-xl` pill with bg that switches on active state.

---

## 7. Page-Level Responsive Checklist

Before shipping any page, verify all of the following at every major breakpoint (375px, 768px, 1024px, 1440px):

- [ ] No horizontal scroll on mobile
- [ ] Text does not overflow its container
- [ ] Images / illustrations scale and don't crop awkwardly
- [ ] Buttons are at least 44px tall and full-width on mobile if they are primary CTAs
- [ ] Form inputs stack vertically on mobile (name fields split to 2-col only on `sm:+`)
- [ ] Navigation collapses to hamburger on `< md`
- [ ] Split-panel left branding hidden on `< lg`
- [ ] Decorative blobs / SVG patterns do not cause layout shift
- [ ] `overflow-hidden` on sections that contain absolute decorative elements
- [ ] Line heights are comfortable on small screens (`leading-relaxed` or `leading-tight` on headings)
- [ ] Padding/margin between sections reduces gracefully on mobile (`py-16 md:py-24`)

---

## 8. Section Spacing Scale

| Screen | Vertical section gap | Horizontal page padding |
|---|---|---|
| Mobile | `py-12` (48px) | `px-4` (16px) |
| sm | `py-16` (64px) | `px-6` (24px) |
| md | `py-20` (80px) | `px-6` (24px) |
| lg+ | `py-24` (96px) | `px-8` (32px) |

Landing sections keep the scale above. Auth panels use the compact rhythm in §11 instead.

---

## 9. Animation & Motion

- All transitions: `transition-all duration-200` (UI) or `duration-300` (layout/page-level)
- Hover lift: `hover:-translate-y-0.5` (buttons) / `hover:-translate-y-1` (hero CTAs)
- Entrance animations: use Tailwind's `animate-in fade-in slide-in-from-bottom-8 duration-1000`
- Decorative blobs: `blur-3xl` + low opacity — purely visual, never block interactions (`pointer-events-none`)
- Spinners on async actions: `animate-spin` on an SVG circle loader
- **Respect motion preferences**: if adding custom keyframe animations, wrap in `@media (prefers-reduced-motion: no-preference)`

---

## 10. Dark-Mode Policy

Dark mode is **not in scope for v1**. The app uses a light theme only (`bg-brand-bg: #fffafa`). The auth pages and dashboard sidebars intentionally use the dark green (`bg-brand-accent`) as an accent panel — this is not a full dark mode.

---

## 11. Auth Pages Layout Reference

```
[Mobile — <lg]               [Desktop — lg+]
┌──────────────────────┐     ┌────────────┬───────────────────┐
│                      │     │            │                   │
│  Mobile logo (top)   │     │  Green     │   Form panel      │
│                      │     │  Branding  │   (scrollable)    │
│  Form panel          │     │  Panel     │                   │
│  (full width)        │     │  (hidden   │   - Logo          │
│                      │     │   < lg)    │   - Progress      │
│  - Progress steps    │     │            │   - Social auth   │
│  - Social auth       │     │  w-1/2     │   - Fields        │
│  - Form fields       │     │            │   - Submit        │
│  - Submit            │     │            │                   │
└──────────────────────┘     └────────────┴───────────────────┘
```

### Auth compact spec (dashboard parity)

```
Content width : max-w-[360px]
Field gap     : 10px / section gap 16px
Panel padding : px-4 sm:px-6 lg:px-8, py-4–6
Brand h2      : 28–34px (never hero scale)
Journey card  : min-h 104px, padding 12px, radius 8–12px
Title / label : 24px title desktop (22px mobile) / 12px labels
Inputs        : h-10 (40px), rounded-lg (8px), text-sm
Submit button : h-10 (40px), pill kept
Icon boxes    : 32px (h-8 w-8), icons 16–18px
```

---

## 12. Naming Conventions

| Thing | Convention | Example |
|---|---|---|
| Component files | PascalCase | `LandingHeader.jsx` |
| Page files | PascalCase | `Login.jsx`, `SignUp.jsx` |
| CSS variables | kebab-case | `--color-brand-accent` |
| IDs on interactive elements | kebab-case, descriptive | `hero-book-court-btn` |
| Route paths | kebab-case | `/auth/signup`, `/court-owner/dashboard` |

---

## 13. File & Folder Structure

```
src/
├── assets/
│   └── fonts/          # EpicPro + Google Sans local font files
├── components/
│   ├── landing/        # LandingHeader, LandingFooter
│   └── ui/             # Reusable atoms: Button, Logo, etc.
├── layouts/
│   └── LandingLayouts.jsx   # Wraps pages with header + footer
├── pages/
│   ├── auth/           # Login.jsx, SignUp.jsx
│   ├── landing/        # Home.jsx, About.jsx, Services.jsx
│   ├── player/
│   ├── court-owner/
│   ├── staff/
│   ├── superadmin/
│   └── tournament-organizer/
├── App.jsx             # Route definitions
├── App.css             # @font-face declarations
└── index.css           # @theme tokens + base layer
```
