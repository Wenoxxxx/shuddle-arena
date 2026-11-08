# Theme and Design Tokens

## Compact token summary
- **Brand palette:** accent `#0c6017`; background `#fffafa`; text `#050505`; muted text `#6e6e6e`; nav hover `#fffded`. Dark mode sets background `#101a13`, card/nav hover `#27372b`, text white; accent remains `#0c6017`.
- **Semantic light palette:** background `oklch(0.99 0.01 140)`; foreground `oklch(0.145 0 0)`; primary `oklch(0.46 0.14 144)`; secondary/muted `oklch(0.97 0.02 140)`; accent `oklch(0.95 0.08 140)`; border/input `oklch(0.922 0 0)`; destructive `oklch(0.577 0.245 27.325)`. Five chart greens run from `oklch(0.48 0.14 144)` to `oklch(0.92 0.04 143)`. Dark semantic values are defined in `.dark`.
- **Fonts:** body is Geist Variable (Tailwind inline theme), with source brand declarations for Google Sans/system; headings use EpicPro/Google Sans/system. App CSS also loads EpicPro when font asset exists.
- **Type scale:** no custom numeric scale declared; Tailwind utilities provide scale. Headings use display font at normal weight.
- **Spacing:** Tailwind v4 defaults; no custom spacing scale.
- **Radius:** base `0.625rem`; derived sm=.6x, md=.8x, lg=1x, xl=1.4x, 2xl=1.8x, 3xl=2.2x, 4xl=2.6x. Brand buttons use 9999px radius, 1.75rem horizontal / .625rem vertical padding.
- **Shadows:** no global scale; dashboard shell uses `0 10px 28px rgba(12,96,23,.07)` at sm+.
- **Breakpoints:** Tailwind defaults; dashboard switches to inset rounded shell at `sm`. No `tailwind.config.*` found; Tailwind v4 tokens live in CSS.

## Raw theme source

### `app/src/index.css`

```css
@import "tailwindcss";
@import "tw-animate-css";
@import "shadcn/tailwind.css";
@import "@fontsource-variable/geist";

@custom-variant dark (&:is(.dark *));

::view-transition-old(root),
::view-transition-new(root) {
  animation: none;
  mix-blend-mode: normal;
}

::view-transition-old(root) { z-index: 1; }
::view-transition-new(root) { z-index: 2; }

@theme {
  --color-brand-accent: #0c6017;
  --color-brand-bg: #fffafa;
  --color-brand-card: #c4c4c4;
  --color-brand-text: #050505;
  --color-brand-text-secondary: #ffffff;
  --color-brand-text-mute: #6e6e6e;
  --color-brand-nav-hover: #fffded;

  --font-display: 'EpicPro', 'Google Sans', system-ui, sans-serif;
  --font-sans: 'Google Sans', system-ui, 'Segoe UI', Roboto, sans-serif;

  /* Button spacing and radius configuration */
  --btn-padding-x: 1.75rem; /* Equivalent to px-7 */
  --btn-padding-y: 0.625rem; /* Equivalent to py-2.5 */
  --btn-margin: 0px;
  --btn-radius: 9999px; /* Equivalent to rounded-full */
}

@layer base {
  html {
    scroll-behavior: smooth;
    @apply font-sans;
    scrollbar-color: rgba(12, 96, 23, 0.4) transparent;
    scrollbar-width: thin;
  }

  @keyframes marquee {
    from { transform: translateX(0); }
    to { transform: translateX(-50%); }
  }

  .animate-marquee {
    animation: marquee 28s linear infinite;
  }

  body {
    background-color: var(--color-brand-bg);
    color: var(--color-brand-text);
    font-family: var(--font-sans);
    margin: 0;
    -webkit-font-smoothing: antialiased;
    @apply bg-background text-foreground;
  }

  h1, h2, h3, h4, h5, h6 {
    font-family: var(--font-display);
    font-weight: normal;
  }

  * {
    @apply border-border outline-ring/50;
    scrollbar-width: thin;
    scrollbar-color: rgba(12, 96, 23, 0.4) transparent;
  }

  *::-webkit-scrollbar {
    width: 9px;
    height: 9px;
  }

  *::-webkit-scrollbar-track {
    background: transparent;
  }

  *::-webkit-scrollbar-thumb {
    background: rgba(12, 96, 23, 0.4);
    border-radius: 9999px;
    border: 3px solid transparent;
    background-clip: padding-box;
  }

  *::-webkit-scrollbar-thumb:hover {
    background: rgba(12, 96, 23, 0.65);
    border: 3px solid transparent;
    background-clip: padding-box;
  }

  html.dark,
  .dark * {
    scrollbar-color: rgba(140, 215, 151, 0.45) transparent;
  }

  html.dark::-webkit-scrollbar-thumb,
  .dark *::-webkit-scrollbar-thumb {
    background: rgba(140, 215, 151, 0.45);
    border: 3px solid transparent;
    background-clip: padding-box;
  }

  html.dark::-webkit-scrollbar-thumb:hover,
  .dark *::-webkit-scrollbar-thumb:hover {
    background: rgba(140, 215, 151, 0.7);
    border: 3px solid transparent;
    background-clip: padding-box;
  }
}

@theme inline {
  --font-heading: var(--font-sans);
  --font-sans: 'Geist Variable', sans-serif;
  --color-sidebar-ring: var(--sidebar-ring);
  --color-sidebar-border: var(--sidebar-border);
  --color-sidebar-accent-foreground: var(--sidebar-accent-foreground);
  --color-sidebar-accent: var(--sidebar-accent);
  --color-sidebar-primary-foreground: var(--sidebar-primary-foreground);
  --color-sidebar-primary: var(--sidebar-primary);
  --color-sidebar-foreground: var(--sidebar-foreground);
  --color-sidebar: var(--sidebar);
  --color-chart-5: var(--chart-5);
  --color-chart-4: var(--chart-4);
  --color-chart-3: var(--chart-3);
  --color-chart-2: var(--chart-2);
  --color-chart-1: var(--chart-1);
  --color-ring: var(--ring);
  --color-input: var(--input);
  --color-border: var(--border);
  --color-destructive: var(--destructive);
  --color-accent-foreground: var(--accent-foreground);
  --color-accent: var(--accent);
  --color-muted-foreground: var(--muted-foreground);
  --color-muted: var(--muted);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-secondary: var(--secondary);
  --color-primary-foreground: var(--primary-foreground);
  --color-primary: var(--primary);
  --color-popover-foreground: var(--popover-foreground);
  --color-popover: var(--popover);
  --color-card-foreground: var(--card-foreground);
  --color-card: var(--card);
  --color-foreground: var(--foreground);
  --color-background: var(--background);
  --radius-sm: calc(var(--radius) * 0.6);
  --radius-md: calc(var(--radius) * 0.8);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) * 1.4);
  --radius-2xl: calc(var(--radius) * 1.8);
  --radius-3xl: calc(var(--radius) * 2.2);
  --radius-4xl: calc(var(--radius) * 2.6);
}

:root {
  --background: oklch(0.99 0.01 140);
  --foreground: oklch(0.145 0 0);
  --card: oklch(1 0 0);
  --card-foreground: oklch(0.145 0 0);
  --popover: oklch(1 0 0);
  --popover-foreground: oklch(0.145 0 0);
  --primary: oklch(0.46 0.14 144);
  --primary-foreground: oklch(0.985 0 0);
  --secondary: oklch(0.97 0.02 140);
  --secondary-foreground: oklch(0.205 0 0);
  --muted: oklch(0.97 0.02 140);
  --muted-foreground: oklch(0.556 0 0);
  --accent: oklch(0.95 0.08 140);
  --accent-foreground: oklch(0.205 0 0);
  --destructive: oklch(0.577 0.245 27.325);
  --border: oklch(0.922 0 0);
  --input: oklch(0.922 0 0);
  --ring: oklch(0.708 0 0);
  --chart-1: oklch(0.48 0.14 144);
  --chart-2: oklch(0.58 0.13 142);
  --chart-3: oklch(0.7 0.12 145);
  --chart-4: oklch(0.84 0.08 146);
  --chart-5: oklch(0.92 0.04 143);
  --radius: 0.625rem;
  --sidebar: oklch(0.985 0 0);
  --sidebar-foreground: oklch(0.145 0 0);
  --sidebar-primary: oklch(0.46 0.14 144);
  --sidebar-primary-foreground: oklch(0.985 0 0);
  --sidebar-accent: oklch(0.97 0.02 140);
  --sidebar-accent-foreground: oklch(0.205 0 0);
  --sidebar-border: oklch(0.922 0 0);
  --sidebar-ring: oklch(0.708 0 0);
}

.dark {
  --color-brand-bg: #101a13;
  --color-brand-card: #27372b;
  --color-brand-text: #ffffff;
  --color-brand-text-secondary: #101a13;
  --color-brand-text-mute: #ffffff;
  --color-brand-nav-hover: #27372b;
  --color-brand-accent: #0c6017;
  --background: oklch(0.145 0 0);
  --foreground: #ffffff;
  --card: oklch(0.205 0 0);
  --card-foreground: #ffffff;
  --popover: oklch(0.205 0 0);
  --popover-foreground: #ffffff;
  --primary: #0c6017;
  --primary-foreground: #ffffff;
  --secondary: oklch(0.269 0 0);
  --secondary-foreground: #ffffff;
  --muted: oklch(0.269 0 0);
  --muted-foreground: #ffffff;
  --accent: oklch(0.269 0 0);
  --accent-foreground: #ffffff;
  --destructive: oklch(0.704 0.191 22.216);
  --border: oklch(1 0 0 / 10%);
  --input: oklch(1 0 0 / 15%);
  --ring: oklch(0.556 0 0);
  --chart-1: oklch(0.87 0 0);
  --chart-2: oklch(0.556 0 0);
  --chart-3: oklch(0.439 0 0);
  --chart-4: oklch(0.371 0 0);
  --chart-5: oklch(0.269 0 0);
  --sidebar: oklch(0.205 0 0);
  --sidebar-foreground: #ffffff;
  --sidebar-primary: #0c6017;
  --sidebar-primary-foreground: #ffffff;
  --sidebar-accent: oklch(0.269 0 0);
  --sidebar-accent-foreground: #ffffff;
  --sidebar-border: oklch(1 0 0 / 10%);
  --sidebar-ring: oklch(0.556 0 0);
}
```

### `app/src/App.css`

```css
/* ── EpicPro ── */
@font-face {
  font-family: 'EpicPro';
  src: url('./assets/fonts/epic-pro.ttf') format('truetype');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}

/* ── Google Sans ── */
@font-face {
  font-family: 'Google Sans';
  src: url('./assets/fonts/google-sans/GoogleSans-Regular.ttf') format('truetype');
  font-weight: 400;
  font-style: normal;
  font-display: swap;
}

.dashboard-shell h1 {
  font-size: 1.125rem;
  line-height: 1.375rem;
}

.dashboard-shell [data-slot='card-title'] {
  font-size: 0.875rem;
  line-height: 1.25rem;
}

/* Compact density for shadcn dashboard-style workspaces. */

.dashboard-shell [data-slot='button'] {
  font-size: 0.75rem;
}
.dashboard-shell [data-slot='card-description'] {
  font-size: 0.75rem;
  line-height: 1rem;
}

.dashboard-shell .text-4xl {
  font-size: 1.875rem;
  line-height: 2.25rem;
}

.dashboard-shell .text-3xl {
  font-size: 1.5rem;
  line-height: 2rem;
}

.dashboard-shell .text-2xl {
  font-size: 1.25rem;
  line-height: 1.75rem;
}

.dashboard-shell .text-xl {
  font-size: 1rem;
  line-height: 1.5rem;
}

.dashboard-shell .text-lg {
  font-size: 0.9375rem;
  line-height: 1.25rem;
}

/* Keep card insets consistent without redefining Tailwind spacing utilities. */
.dashboard-shell [data-slot='card'] {
  --card-spacing: 1rem;
}


.dashboard-shell .rounded-3xl {
  border-radius: 0.875rem;
}

.dashboard-shell .rounded-2xl {
  border-radius: 0.75rem;
}

@font-face {
  font-family: 'Google Sans';
  src: url('./assets/fonts/google-sans/GoogleSans-Italic.ttf') format('truetype');
  font-weight: 400;
  font-style: italic;
  font-display: swap;
}

@font-face {
  font-family: 'Google Sans';
  src: url('./assets/fonts/google-sans/GoogleSans-Medium.ttf') format('truetype');
  font-weight: 500;
  font-style: normal;
  font-display: swap;
}

@font-face {
  font-family: 'Google Sans';
  src: url('./assets/fonts/google-sans/GoogleSans-MediumItalic.ttf') format('truetype');
  font-weight: 500;
  font-style: italic;
  font-display: swap;
}

@font-face {
  font-family: 'Google Sans';
  src: url('./assets/fonts/google-sans/GoogleSans-SemiBold.ttf') format('truetype');
  font-weight: 600;
  font-style: normal;
  font-display: swap;
}

@font-face {
  font-family: 'Google Sans';
  src: url('./assets/fonts/google-sans/GoogleSans-SemiBoldItalic.ttf') format('truetype');
  font-weight: 600;
  font-style: italic;
  font-display: swap;
}
```

### `app/src/pages/landing/landing.css`

```css
/* Landing page styles. Shared brand colors and fonts remain in index.css.
   Order: shared rules, header, hero, intro, services, community, footer,
   responsive layouts, reduced motion. */

/* 1. Shared layout and controls */
.arena-landing {
  --arena-line: color-mix(in srgb, var(--color-brand-accent) 20%, transparent);
  --arena-header-height: 61px;
  color-scheme: light;
}
.arena-landing[data-theme="dark"] {
  --color-brand-bg: #101a13;
  --color-brand-card: #27372b;
  --color-brand-text: #f4f7f1;
  --color-brand-text-mute: #b9c9ba;
  --color-brand-nav-hover: #23382a;
  --color-brand-accent: #0c6017;
  --arena-accent-ink: #8cd797;
  --arena-line: rgb(140 215 151 / 36%);
  color-scheme: dark;
}

/* Keep the full-viewport theme reveal above the sticky header and map chrome. */
html:has(.arena-landing)::view-transition {
  position: fixed;
  inset: 0;
  z-index: 2147483647;
  pointer-events: none;
}

/* Page scrollbar belongs to html, outside the landing theme wrapper. */
html:has(.arena-landing[data-theme="dark"]) {
  color-scheme: dark;
  scrollbar-color: rgba(140, 215, 151, 0.45) transparent;
}

.arena-landing[data-theme="dark"] * {
  scrollbar-color: rgba(140, 215, 151, 0.45) transparent;
}

html:has(.arena-landing[data-theme="dark"])::-webkit-scrollbar-track,
.arena-landing[data-theme="dark"] *::-webkit-scrollbar-track {
  background: transparent;
}

html:has(.arena-landing[data-theme="dark"])::-webkit-scrollbar-thumb,
.arena-landing[data-theme="dark"] *::-webkit-scrollbar-thumb {
  background: rgba(140, 215, 151, 0.45);
  border: 3px solid transparent;
  background-clip: padding-box;
}

html:has(.arena-landing[data-theme="dark"])::-webkit-scrollbar-thumb:hover,
.arena-landing[data-theme="dark"] *::-webkit-scrollbar-thumb:hover {
  background: rgba(140, 215, 151, 0.7);
  border: 3px solid transparent;
  background-clip: padding-box;
}

/* Proximity only settles near section boundaries; it never forces a full-page jump. */
html:has(.arena-landing) { scroll-snap-type: y proximity; scroll-padding-top: 61px; }
.arena-landing section[id],
.arena-landing .arena-footer { scroll-snap-align: start; scroll-snap-stop: normal; }

/* Short viewports need free reverse scrolling through sections taller than screen. */
@media (max-height: 600px) {
  html:has(.arena-landing) { scroll-snap-type: none; }
}
.arena-intro,
.arena-services,
.arena-landing #locations,
.arena-community,
.arena-footer { min-height: calc(100svh - var(--arena-header-height)); }
.arena-services,
.arena-community,
.arena-footer { display: flex; align-items: center; }
.arena-landing a:focus-visible,
.arena-landing button:focus-visible {
  outline: 3px solid currentColor;
  outline-offset: 5px;
}

.arena-container {
  width: min(calc(100% - clamp(32px, 6vw, 80px)), 1120px);
  margin-inline: auto;
}

.arena-landing main,
.arena-container > *,
.arena-feature,
.arena-footer-top > * { min-width: 0; }
.arena-landing p,
.arena-landing h2,
.arena-landing h3,
.arena-landing dd { overflow-wrap: break-word; }
.arena-landing a > svg { flex-shrink: 0; }

.arena-landing h2 {
  font-size: clamp(26px, 3.3vw, 42px);
  line-height: 1.1;
  letter-spacing: -.035em;
}

.arena-eyebrow {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: .15em;
  text-transform: uppercase;
}

.arena-button {
  height: auto;
  white-space: normal;
  display: inline-flex;
  min-height: 44px;
  max-width: 100%;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 10px 18px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
  transition: background .2s;
}
.arena-button svg { transition: transform .2s; }
.arena-button:hover svg,
.arena-button:focus-visible svg { transform: translate(3px, -3px); }
.arena-button-light { background: var(--color-brand-bg); color: var(--color-brand-accent); }
.arena-button-light:hover { background: var(--color-brand-nav-hover); }

.arena-text-link {
  height: auto;
  padding-inline: 0;
  border-radius: 0;
  white-space: normal;
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding-block: 12px;
  border-bottom: 1px solid currentColor;
  font-size: 13px;
  font-weight: 600;
  color: var(--color-brand-accent);
}
.arena-text-link svg,
.arena-announcement a svg { transition: transform .2s; }
.arena-text-link:hover svg,
.arena-announcement a:hover svg { transform: translate(3px, -3px); }

/* 2. Header and mobile navigation */
.arena-header {
  position: sticky;
  top: 0;
  z-index: 50;
  background: color-mix(in srgb, var(--color-brand-bg) 94%, transparent);
  backdrop-filter: blur(16px);
  border-bottom: 1px solid var(--arena-line);
}
.arena-header-inner { display: flex; align-items: center; justify-content: space-between; gap: 20px; min-height: 60px; }
.arena-header #header-logo-link { min-width: 0; }
.arena-header-logo { display: block; width: 90px; height: 42px; object-fit: cover; }
.arena-desktop-nav, .arena-header-actions { flex-shrink: 0; align-items: center; }
.arena-desktop-nav { gap: 2px; padding: 4px; border: 1px solid var(--arena-line); border-radius: 999px; background: #0c601705; }
.arena-desktop-nav a { display: inline-flex; align-items: center; min-height: 32px; padding: 6px 16px; border-radius: 999px; color: var(--color-brand-text-mute); font-size: 12px; font-weight: 500; transition: background .2s, color .2s; }
.arena-desktop-nav a:hover, .arena-desktop-nav a:focus-visible { background: white; color: var(--color-brand-accent); }
.arena-landing[data-theme="dark"] .arena-desktop-nav a:hover,
.arena-landing[data-theme="dark"] .arena-desktop-nav a:focus-visible { background: var(--color-brand-nav-hover); }
.arena-landing[data-theme="dark"] .arena-desktop-nav { background: rgb(140 215 151 / 8%); }
.arena-landing[data-theme="dark"] .arena-desktop-nav a:hover,
.arena-landing[data-theme="dark"] .arena-desktop-nav a:focus-visible { color: var(--arena-accent-ink); }
.arena-theme-toggle { display: grid; place-items: center; width: 42px; height: 42px; flex-shrink: 0; border: 1px solid var(--arena-line); border-radius: 50%; color: var(--color-brand-accent); cursor: pointer; }
.arena-theme-toggle:hover { background: var(--color-brand-nav-hover); }
.arena-landing[data-theme="dark"] .arena-theme-toggle svg { color: #fff; stroke: #fff; }
.arena-header-actions { gap: 8px; }
.arena-header-actions a { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-height: 36px; padding: 8px 16px; border-radius: 999px; font-size: 12px; font-weight: 600; white-space: nowrap; transition: background .2s; }
.arena-login-link { color: var(--color-brand-accent); }
.arena-login-link:hover { background: #0c601708; }
.arena-signup-link { background: var(--color-brand-accent); color: white; }
.arena-signup-link:hover { background: #094d12; }
.arena-signup-link svg { transition: transform .2s ease; }
.arena-signup-link:hover svg,
.arena-signup-link:focus-visible svg { transform: translateX(3px); }
.arena-landing[data-theme="dark"] .arena-login-link:hover { background: rgb(140 215 151 / 12%); }
.arena-landing[data-theme="dark"] .arena-signup-link { color: #fff; }
.arena-landing[data-theme="dark"] .arena-signup-link:hover { background: #094d12; }
.arena-landing[data-theme="dark"] .arena-login-link,
.arena-landing[data-theme="dark"] .arena-theme-toggle,
.arena-landing[data-theme="dark"] .arena-menu-toggle { color: var(--arena-accent-ink); }
.arena-header-actions svg { width: 14px; height: 14px; }
.arena-mobile-actions { align-items: center; gap: 4px; }
.arena-mobile-actions .arena-theme-toggle { width: 44px; height: 44px; }
.arena-mobile-actions a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding-inline: 12px; border-radius: 999px; font-size: 12px; font-weight: 600; }
.arena-menu-toggle { display: grid; place-items: center; min-height: 44px; min-width: 44px; border: 1px solid var(--arena-line); border-radius: 50%; color: var(--color-brand-accent); }
.arena-menu-toggle:hover { background: var(--color-brand-nav-hover); }
.arena-menu-toggle svg { width: 18px; height: 18px; }
.arena-mobile-menu { position: absolute; top: 100%; left: 0; right: 0; max-height: calc(100dvh - 61px); overflow-y: auto; overscroll-behavior: contain; background: var(--color-brand-bg); border-bottom: 1px solid var(--arena-line); box-shadow: 0 12px 24px #05050508; }
.arena-mobile-menu nav { padding-block: 12px 16px; }
.arena-mobile-menu a { display: flex; min-height: 44px; align-items: center; padding-inline: 12px; border-radius: 8px; font-size: 13px; }
.arena-mobile-menu a:hover { background: var(--color-brand-nav-hover); }
.arena-mobile-menu .arena-signup-link:hover { background: #094d12; }
.arena-landing[data-theme="dark"] .arena-mobile-menu a { color: var(--color-brand-text); }
.arena-landing[data-theme="dark"] .arena-mobile-menu .arena-signup-link { color: #fff; }
.arena-button svg, .arena-text-link svg { width: 16px; height: 16px; }

/* 3. Hero: fit the first screen below the sticky header. */
.arena-hero {
  position: relative;
  isolation: isolate;
  display: flex;
  align-items: center;
  min-height: calc(100svh - var(--arena-header-height));
  overflow: hidden;
  background: #101713 url('../../assets/img/sa-bg.png') center 54% / cover no-repeat;
  color: #fff;
}
.arena-landing[data-theme="dark"] .arena-community { background: #163e25; color: #f4f7f1; }
.arena-landing[data-theme="dark"] .arena-button-light { background: #e8f3e6; color: #164b25; }
.arena-landing[data-theme="dark"] .arena-button-light:hover { background: #fff; }
.arena-hero::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(90deg, rgba(5, 14, 9, .88) 0%, rgba(5, 14, 9, .68) 42%, rgba(5, 14, 9, .2) 100%);
}
.arena-hero-content { padding-block: clamp(24px, 4svh, 48px) 140px; }
.arena-hero h1 {
  max-width: 1100px;
  margin-block: clamp(16px, 3svh, 32px);
  font-size: clamp(30px, min(7.2vw, 13svh), 108px);
  line-height: 1.1;
  letter-spacing: -.045em;
}
.arena-hero-phrase-window { display: block; height: 1.1em; overflow: hidden; }
.arena-hero-phrase-track { display: flex; flex-direction: column; animation: arena-hero-phrases 9s infinite; }
.arena-hero-phrase-track > span { display: block; height: 1.1em; flex: none; white-space: nowrap; }
.arena-hero-phrase-track > span:nth-child(2) { color: #a9e9ad; }
@keyframes arena-hero-phrases {
  0%, 24% { transform: translateY(-75%); }
  30%, 54% { transform: translateY(-50%); }
  60%, 84% { transform: translateY(-25%); }
  90%, 100% { transform: translateY(0); }
}
.arena-hero-bottom { display: flex; align-items: center; gap: clamp(20px, 4vw, 56px); }
.arena-hero-bottom p { max-width: 345px; font-size: 14px; line-height: 1.7; }
.arena-hero-auth { display: none; }
.arena-hero-caption {
  position: absolute;
  bottom: 108px;
  right: 48px;
  font-size: 10px;
  letter-spacing: .15em;
  text-transform: uppercase;
}

/* 4. Announcement and introduction */
.arena-announcement {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  min-height: 76px;
  padding: 16px max(clamp(16px, 3vw, 40px), calc((100% - 1120px) / 2));
  border-bottom: 1px solid var(--arena-line);
  background: var(--color-brand-bg);
  color: var(--color-brand-text);
  font-size: 13px;
}
.arena-announcement > span,
.arena-announcement a { display: flex; align-items: center; gap: 12px; }
.arena-announcement a { min-height: 44px; }
.arena-dot { width: 7px; height: 7px; flex-shrink: 0; border-radius: 50%; background: var(--color-brand-accent); }
.arena-intro { display: grid; grid-template-columns: 1fr 3fr; align-content: center; gap: 28px; padding-block: 64px; }
.arena-intro > .arena-eyebrow { padding-top: 12px; color: var(--color-brand-accent); }
.arena-intro h2 span { color: var(--color-brand-accent); }
.arena-intro-detail { display: flex; align-items: end; gap: 36px; margin-top: 28px; }
.arena-intro-detail p { max-width: 510px; font-size: 14px; line-height: 1.7; color: var(--color-brand-text-mute); }
.arena-intro-detail .arena-text-link { flex-shrink: 0; }
.arena-locations { padding-block: clamp(60px, 7vw, 96px); }
.arena-location-heading { display: grid; grid-template-columns: 1fr 3fr; gap: 28px; margin-bottom: 40px; }
.arena-location-heading > .arena-eyebrow { padding-top: 12px; }
.arena-location-heading > div > p { margin-top: 28px; }
.arena-location-content > * { min-width: 0; }

/* 5. Services */
.arena-services {
  padding-block: clamp(36px, 5svh, 60px);
  border-block: 1px solid var(--arena-line);
  background: var(--color-brand-nav-hover);
}
.arena-section-heading { display: grid; grid-template-columns: 1fr 3fr; gap: 28px; margin-bottom: clamp(20px, 3svh, 32px); }
.arena-section-heading .arena-eyebrow { padding-top: 12px; color: var(--color-brand-accent); }
.arena-section-heading h2 span { color: var(--color-brand-accent); }
.arena-feature-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 24px; }
.arena-feature { display: flex; flex-direction: column; min-width: 0; padding: 12px; border: 1px solid var(--arena-line); border-radius: 24px; background: var(--color-brand-bg); }
.arena-landing[data-theme="dark"] .arena-feature { background: #1b2c20; }
.arena-feature-content { display: flex; flex: 1; flex-direction: column; align-items: start; padding: 8px 10px 10px; }
.arena-feature-art {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1.65;
  margin-bottom: 12px;
  overflow: hidden;
  border-radius: 20px;
  background: var(--color-brand-accent);
  color: var(--color-brand-bg);
}
.arena-feature-art::before {
  content: '';
  position: absolute;
  inset: 18px;
  border: 1px solid currentColor;
  border-radius: 12px;
  opacity: .25;
  transition: inset .35s ease, opacity .35s ease;
}
.arena-feature-art:hover::before,
.arena-feature:focus-within .arena-feature-art::before { inset: 12px; opacity: .6; }
.arena-feature-art > svg { width: 64px; height: 64px; transition: transform .3s cubic-bezier(.2, .8, .2, 1); }
.arena-feature-art:hover > svg,
.arena-feature:focus-within .arena-feature-art > svg { transform: scale(1.16); }
.arena-landing[data-theme="dark"] .arena-feature-art { background: #102d19; color: #f4f7f1; }
.arena-landing[data-theme="dark"] #locations { background: var(--color-brand-bg); border-color: var(--arena-line); }
.arena-landing[data-theme="dark"] #locations .arena-map-frame,
.arena-landing[data-theme="dark"] #locations .rounded-2xl { border-color: var(--arena-line); }
.arena-landing[data-theme="dark"] #locations a.bg-brand-accent { color: #fff; }

/* Preserve brand-green fills while using a legible tint for dark-surface ink. */
.arena-landing[data-theme="dark"] .arena-text-link,
.arena-landing[data-theme="dark"] .arena-intro > .arena-eyebrow,
.arena-landing[data-theme="dark"] .arena-intro h2 span,
.arena-landing[data-theme="dark"] .arena-section-heading .arena-eyebrow,
.arena-landing[data-theme="dark"] .arena-feature-details,
.arena-landing[data-theme="dark"] .arena-footer h3,
.arena-landing[data-theme="dark"] .arena-footer-wordmark,
.arena-landing[data-theme="dark"] #locations .text-brand-accent { color: var(--arena-accent-ink); }
.arena-landing[data-theme="dark"] .arena-announcement a { color: var(--arena-accent-ink); }
.arena-landing[data-theme="dark"] .arena-footer a:hover { color: var(--arena-accent-ink); }
.arena-landing[data-theme="dark"] .arena-footer-intro .arena-eyebrow { color: var(--arena-accent-ink); }
.arena-landing[data-theme="dark"] .arena-dot { background: var(--arena-accent-ink); }
.arena-landing[data-theme="dark"] .floating-scrollbar { color: var(--arena-accent-ink); }
.arena-landing[data-theme="dark"] .arena-section-heading h2 span { color: var(--arena-accent-ink); }
.arena-feature h3 { margin-top: 12px; font-size: clamp(20px, 1.9vw, 24px); line-height: 1.25; letter-spacing: -.03em; }
.arena-feature-description { margin-top: 12px; font-size: 14px; line-height: 1.65; color: var(--color-brand-text-mute); }
.arena-feature-details { display: flex; flex-wrap: wrap; gap: 8px; margin-block: 18px 20px; font-size: 11px; line-height: 1.4; color: var(--color-brand-accent); }
.arena-feature-details li { padding: 7px 10px; border: 1px solid var(--arena-line); border-radius: 999px; background: color-mix(in srgb, var(--color-brand-accent) 6%, transparent); }
.arena-feature-content .arena-text-link { width: 100%; margin-top: auto; }

@media (min-width: 960px) {
  .arena-feature-art { height: clamp(124px, 19svh, 168px); aspect-ratio: auto; }
}

/* 6. Community */
.arena-community { padding-block: clamp(64px, 7vw, 100px); background: var(--color-brand-accent); color: #fff; }
.arena-community-heading { display: grid; grid-template-columns: 1fr 3fr; gap: 28px; }
.arena-community-heading > .arena-eyebrow { padding-top: 12px; color: #c7eccb; }
.arena-community-heading h2 span { color: #b4e9bb; }
.arena-community-heading > div > p { max-width: 510px; margin-top: 28px; font-size: 15px; line-height: 1.8; color: #e1f2e3; }
.arena-community-steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-top: 48px; }
.arena-community-step { display: flex; flex-direction: column; min-height: 184px; padding: 22px; border: 1px solid #ffffff40; border-radius: 16px; background: #ffffff12; }
.arena-community-step-top { display: flex; align-items: start; justify-content: space-between; gap: 12px; color: #c7eccb; }
.arena-community-step-top span { font-size: 11px; font-weight: 600; letter-spacing: .12em; }
.arena-community-step h3 { max-width: 190px; margin-top: auto; padding-top: 28px; font-size: clamp(18px, 1.8vw, 22px); line-height: 1.2; }
.arena-community-cta { display: flex; align-items: center; justify-content: space-between; gap: 24px; margin-top: 20px; padding: 28px 30px; border: 1px solid #ffffff40; border-radius: 16px; background: #001c0b33; }
.arena-community-cta p { font-size: clamp(19px, 2.2vw, 25px); font-weight: 600; letter-spacing: -.02em; }

/* 7. Footer */
.arena-footer { padding-top: clamp(48px, 6vw, 80px); background: var(--color-brand-bg); }
.arena-footer-top { display: grid; grid-template-columns: minmax(0, 1.6fr) repeat(2, minmax(0, 1fr)); gap: clamp(24px, 5vw, 64px); }
.arena-footer-top > * { min-width: 0; padding-top: 20px; border-top: 1px solid var(--arena-line); }
.arena-footer-intro .arena-eyebrow { color: var(--color-brand-accent); }
.arena-footer h2 { margin-top: 18px; }
.arena-footer h3 { margin-bottom: 16px; font-family: var(--font-sans); font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: var(--color-brand-accent); }
.arena-footer-top a { display: flex; width: fit-content; align-items: center; gap: 10px; min-height: 40px; font-size: 14px; color: var(--color-brand-text); }
.arena-footer-top a svg { transition: transform .2s ease; }
.arena-footer-top a:hover svg,
.arena-footer-top a:focus-visible svg { transform: translate(3px, -3px); }
.arena-footer a:hover { color: var(--color-brand-accent); text-decoration: underline; }
.arena-footer-wordmark { display: flex; justify-content: space-between; flex-wrap: wrap; column-gap: clamp(18px, 5vw, 72px); padding-block: clamp(48px, 7vw, 96px) 24px; font-family: var(--font-display); font-size: clamp(36px, 8.5vw, 116px); line-height: 1.1; letter-spacing: -.025em; color: var(--color-brand-accent); }
.arena-footer-bottom { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding-block: 24px; border-top: 1px solid var(--arena-line); font-size: 11px; color: var(--color-brand-text-mute); }
.arena-footer-bottom a { display: inline-flex; align-items: center; min-height: 44px; }

/* 8. Responsive layouts: desktop, tablet, mobile, and short viewports */
@media (min-width: 900px) {
  .arena-desktop-nav, .arena-header-actions { display: flex; }
  .arena-mobile-actions, .arena-mobile-menu { display: none !important; }
}

@media (max-width: 899px) {
  .arena-mobile-menu:not([hidden]) { display: block; }
  .arena-hero-bottom .arena-button { display: none; }
  .arena-hero-auth { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 24px; }
  .arena-hero-auth a { display: inline-flex; align-items: center; justify-content: center; gap: 10px; min-height: 48px; padding: 12px 26px; border-radius: 999px; font-size: 14px; font-weight: 700; transition: background .2s, transform .2s; }
  .arena-hero-auth a:hover { transform: translateY(-2px); }
  .arena-hero-auth-login { border: 1px solid #fff; color: #fff; }
  .arena-hero-auth-login:hover { background: #ffffff24; }
  .arena-hero-auth-signup { background: #fff; color: #0c6017; }
  .arena-hero-auth-signup:hover { background: #e8f3e6; }
}

@media (max-width: 1199px) {
  .arena-intro, .arena-section-heading, .arena-location-heading { grid-template-columns: 1fr; }
  .arena-intro-detail { flex-direction: column; align-items: start; gap: 16px; }
  .arena-intro, .arena-services, .arena-locations, .arena-community { padding-block: 56px; }
  .arena-feature-grid { gap: 20px; }
  .arena-hero-caption { right: 24px; }
}

@media (min-width: 641px) and (max-width: 959px) {
  .arena-feature-grid { grid-template-columns: 1fr; gap: 40px; }
  .arena-feature { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); column-gap: 16px; }
  .arena-feature-art { grid-column: 1; aspect-ratio: auto; height: 100%; min-height: 260px; margin: 0; }
  .arena-feature-content { grid-column: 2; }
  .arena-feature h3 { font-size: 23px; }
  .arena-feature-content .arena-text-link { align-self: end; }
  .arena-community-heading { grid-template-columns: 1fr; gap: 20px; }
  .arena-location-heading { gap: 20px; }
  .arena-community-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 640px) {
  .arena-button { width: 100%; gap: 16px; }
  .arena-hero-content { padding-block: 24px 180px; }
  .arena-hero h1 { font-size: clamp(30px, min(7.2vw, 11svh), 48px); margin-block: 16px; }
  .arena-hero .arena-eyebrow { font-size: 9px; letter-spacing: .09em; }
  .arena-hero { background-position: 49% center; }
  .arena-hero::after { background: linear-gradient(90deg, rgba(5, 14, 9, .86), rgba(5, 14, 9, .58)); }
  .arena-hero-bottom { width: 100%; flex-direction: column; align-items: start; gap: 16px; }
  .arena-hero-bottom p { font-size: 14px; line-height: 1.5; }
  .arena-hero-auth { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }
  .arena-hero-auth a { padding-inline: 12px; }
  .arena-hero .arena-button { padding-block: 10px; }
  .arena-hero-caption { max-width: 180px; text-align: right; font-size: 8px; }
  .arena-hero-caption { bottom: 142px; }
  .arena-announcement { flex-direction: column; align-items: start; gap: 4px; font-size: 12px; }
  .arena-intro, .arena-services, .arena-locations, .arena-community { padding-block: 44px; }
  .arena-section-heading { margin-bottom: 32px; }
  .arena-feature-grid { grid-template-columns: 1fr; gap: 48px; }
  .arena-feature h3 { font-size: 23px; }
  .arena-feature-art { aspect-ratio: 1.55; }
  .arena-community-cta { flex-direction: column; align-items: start; gap: 24px; }
  .arena-community-heading { grid-template-columns: 1fr; gap: 16px; }
  .arena-location-heading { gap: 16px; margin-bottom: 32px; }
  .arena-community-cta { width: 100%; }
  .arena-community-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 32px; }
  .arena-community-step { min-height: 152px; padding: 16px; }
  .arena-community-step h3 { font-size: 18px; }
  .arena-community-cta { padding: 24px; }
  .arena-footer-top { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 32px 20px; }
  .arena-footer-top > div:first-child { grid-column: 1 / -1; }
  .arena-footer-wordmark { padding-top: 40px; font-size: clamp(28px, 10vw, 64px); }
  .arena-footer-bottom { flex-wrap: wrap; font-size: 10px; }
}

@media (max-width: 374px) {
  .arena-header > div > div { gap: 8px; }
  .arena-feature h3 { font-size: 23px; }
  .arena-footer-top { grid-template-columns: 1fr; }
}

@media (max-width: 480px) {
  .arena-header-inner { gap: 4px; }
  .arena-header-logo { width: 72px; height: 34px; }
  .arena-header-actions a { padding-inline: 8px; font-size: 12px; }
  .arena-header-actions { gap: 2px; }
}

@media (max-height: 500px) and (min-width: 641px) {
  .arena-hero-content {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 16px 32px;
    padding-block: 20px 64px;
  }
  .arena-hero-content > .arena-eyebrow { grid-column: 1 / -1; }
  .arena-hero h1 { font-size: clamp(28px, min(4.6vw, 10svh), 48px); margin: 0; }
  .arena-hero-bottom { flex-direction: column; align-items: start; justify-content: center; gap: 12px; }
  .arena-hero-bottom p { font-size: 13px; line-height: 1.4; }
  .arena-hero .arena-button { padding-block: 12px; }
}

/* 9. Accessibility */
@media (prefers-reduced-motion: reduce) {
  html:has(.arena-landing) { scroll-behavior: auto; scroll-snap-type: none; }
  .arena-hero-phrase-track { transform: translateY(-75%); }
  .arena-landing *, .arena-landing *::before, .arena-landing *::after {
    animation: none !important;
    transition: none !important;
  }
}
```

### `app/src/pages/superadmin/superadmin.css`

```css
/* Visual language for super-admin views only; other dashboards keep their own layout. */
.superadmin-shell > div {
  width: min(100%, 1280px);
  margin-inline: auto;
}

.superadmin-shell > div > * + * { margin-top: 24px; }
.superadmin-shell > div > :first-child { padding-bottom: 6px; }
.superadmin-shell > div > :first-child h1 {
  font-size: clamp(1.5rem, 2.4vw, 2rem);
  line-height: 1.15;
}
.superadmin-shell > div > :first-child p:last-child { line-height: 1.6; }

.superadmin-shell [data-slot="card"] {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: 18px;
  box-shadow: 0 8px 28px rgb(12 96 23 / 5%);
}
.superadmin-shell [data-slot="card-title"] {
  overflow-wrap: anywhere;
  font-weight: 650;
  letter-spacing: -.02em;
}
.superadmin-shell [data-slot="card-content"] { min-width: 0; }

.superadmin-shell label { color: var(--foreground); font-weight: 500; }
.superadmin-shell label input:not([type="checkbox"]),
.superadmin-shell label select,
.superadmin-shell label textarea {
  width: 100%;
  min-height: 42px;
  border-radius: 10px;
  color: var(--foreground);
  font-weight: 400;
}
.superadmin-shell label textarea { min-height: 106px; resize: vertical; }
.superadmin-shell label :is(input, select, textarea):focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
.superadmin-shell fieldset {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px;
}
.superadmin-shell fieldset legend { padding-inline: 6px; }
.superadmin-shell fieldset label { font-weight: 400; }
.superadmin-shell [role="alert"] {
  border: 1px solid rgb(220 38 38 / 24%);
  border-radius: 12px;
  background: rgb(220 38 38 / 7%);
  padding: 12px 16px;
}
.superadmin-shell [role="status"]:not([data-slot]) { color: var(--muted-foreground); }

.dark .superadmin-shell > div > :first-child p:first-child { color: #8cd797; }
.dark .superadmin-shell [data-slot="card"] { box-shadow: 0 8px 28px rgb(0 0 0 / 13%); }

.admin-dashboard-stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
@media (min-width: 768px) { .admin-dashboard-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (min-width: 1280px) { .admin-dashboard-stats { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.admin-dashboard-stats [data-slot="card"] { min-width: 0; }
.admin-dashboard-primary { align-items: stretch; }
.admin-dashboard-primary > [data-slot="card"] { height: 100%; }
.admin-dashboard-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #0c6017;
  font-size: 12px;
  font-weight: 650;
}
.admin-dashboard-link:hover { text-decoration: underline; }
.admin-dashboard-shortcut {
  display: flex;
  min-height: 52px;
  align-items: center;
  gap: 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 8px 12px;
  color: var(--foreground);
  font-size: 13px;
  font-weight: 600;
  transition: background 160ms ease, border-color 160ms ease;
}
.admin-dashboard-shortcut:hover,
.admin-dashboard-shortcut:focus-visible { background: var(--muted); border-color: #0c601780; }
.admin-dashboard-shortcut:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
.admin-dashboard-shortcut-icon { display: grid; width: 32px; height: 32px; flex: none; place-items: center; border-radius: 9px; background: rgb(12 96 23 / 10%); color: #0c6017; }
.dark .admin-dashboard-link,
.dark .admin-dashboard-shortcut-icon { color: #8cd797; }
.admin-dashboard-integrations { border-top: 1px solid var(--border); padding-top: 20px; }
.admin-dashboard-service {
  display: flex;
  min-width: 0;
  min-height: 62px;
  align-items: center;
  gap: 12px;
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--background);
  padding: 10px 12px;
}
.admin-dashboard-service-icon {
  display: grid;
  width: 36px;
  height: 36px;
  flex: none;
  place-items: center;
  border-radius: 10px;
  background: rgb(12 96 23 / 10%);
  color: #0c6017;
}
.admin-dashboard-history { position: relative; }
.admin-dashboard-history::before { content: ''; position: absolute; top: 9px; bottom: 9px; left: 5px; width: 1px; background: var(--border); }
.admin-dashboard-history-dot { position: absolute; top: 5px; left: 0; width: 11px; height: 11px; border: 2px solid var(--card); border-radius: 50%; background: #0c6017; box-shadow: 0 0 0 1px #0c6017; }
.dark .admin-dashboard-service-icon { color: #8cd797; background: rgb(140 215 151 / 12%); }
.dark .admin-dashboard-history-dot { background: #8cd797; box-shadow: 0 0 0 1px #8cd797; }

@media (max-width: 640px) {
  .superadmin-shell > div > * + * { margin-top: 20px; }
  .superadmin-shell [data-slot="card"] { border-radius: 14px; }
}
```
