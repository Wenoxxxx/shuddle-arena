# Landing sporty style: radius, roundness and theme

This is the reference for the "sporty" landing look: tight grotesk headings, small uppercase labels, nearly square controls and the Shuddle green palette. The layout ideas came from a premium sports-equipment site. The colors and fonts are Shuddle's own.

All values live in `app/src/pages/landing/landing.css` unless noted. Fonts are covered in [landing-fonts-migration.md](landing-fonts-migration.md).

## Roundness scale

The landing uses three radius steps. Pick from these, and don't add a fourth.

| Step | Value | Used for |
|------|-------|----------|
| Control | `4px` | Every button and clickable control: CTAs, header sign in / sign up, theme toggle, menu toggle, mobile menu links, the arrow chip on tournament cards |
| Tile | `6px` | Content tiles: tournament cards (`.arena-watch-card`), the location card (`.arena-location-card`) and map frame (`.arena-map-frame`) |
| Round | `50%` | Decorative dots only: the net posts on the court diagram |

Pills (`999px`) are **not** part of the sporty look. The square-ish corners are what make it read as sporty rather than soft.

### Buttons

| Button | Class | Radius | Size | Text | Colors |
|--------|-------|--------|------|------|--------|
| Hero primary | `.arena-cta` | 4px | min-height 48px, padding 12px 24px | 13px, weight 500, uppercase, `0.04em` tracking | White background, green `#0c6017` text. Hover `#e8f3e6` |
| Hero secondary | `.arena-cta .arena-cta-ghost` | 4px | same | same | Transparent, 1px `rgb(255 255 255 / 70%)` border, white text. Hover 14% white fill |
| Solid (footer) | `.arena-cta .arena-cta-solid` | 4px | same | same | Green background, white text. Hover 85% opacity |
| Header sign up | `.arena-signup-link` | 4px | min-height 40px, padding 8px 16px | 12px, weight 500, uppercase, `0.04em` tracking | Green background, white text |
| Header sign in | `.arena-login-link` | 4px | same | same | Green text, `nav-hover` fill on hover |
| Theme / menu toggle | `.arena-theme-toggle`, `.arena-menu-toggle` | 4px | 40px desktop, 44px mobile | icon only | 1px `--arena-line` border, green icon |
| Card arrow chip | `.arena-watch-go svg` | 4px | 44px (18px icon + 13px padding) | icon only | 12% green fill. Turns solid green with a white icon when the card is hovered |

The shared `Button` component (`components/ui/Button.jsx`) and the global `--btn-radius` token in `index.css` are still `rounded-full` / `9999px` for the dashboard. The landing overrides them through its own classes. That works because `landing.css` is unlayered, so it beats Tailwind's layered utilities. Don't remove the landing class from a button, or it turns back into a pill.

### Known outliers (still rounded)

These landing pieces don't follow the scale yet:

- `court-map.css`: 12px and 14px radii on the map chrome (zoom buttons and the marker label).
- `.arena-mobile-actions a` in `landing.css` still says `999px`. Nothing currently matches it, because the mobile actions hold only buttons.

The location card, map frame and "Get directions" button now follow the scale (6px tiles, `.arena-cta .arena-cta-solid` for the button).

## Theme

Colors come from the global brand tokens in `app/src/index.css`, with landing additions on `.arena-landing`. The dark theme is set by `data-theme="dark"` on the landing wrapper (`LandingLayouts.jsx`, through `useSidebarTheme`).

| Token | Light | Dark | Role |
|-------|-------|------|------|
| `--color-brand-bg` | `#fffafa` | `#101a13` | Page background |
| `--color-brand-text` | `#050505` | `#f4f7f1` | Main text |
| `--color-brand-text-mute` | `#6e6e6e` | `#b9c9ba` | Leads, captions, eyebrows |
| `--color-brand-accent` | `#0c6017` | `#0c6017` | Buttons, links, highlights |
| `--arena-accent-ink` | n/a | `#8cd797` | Green used as *text* on dark backgrounds, where `#0c6017` is too dark to read |
| `--color-brand-nav-hover` | `#fffded` | `#23382a` | Hover fill |
| `--arena-line` | accent at 20% | `rgb(140 215 151 / 36%)` | Borders and dividers |
| `--arena-tile` | accent 7% mixed into bg | `#1a2a1f` | Card tiles |
| `--arena-court` | `#0c6017` | `#163e25` | Roles section background |

Rules:

- Green is the only accent. Don't introduce a second brand color. Hovers either darken the green (`#094d12`), lighten it (`#e8f3e6` on white buttons) or drop opacity to 85%.
- In dark mode, green text uses `--arena-accent-ink`. Green *fills* stay `#0c6017` with white text.
- The hero photo keeps its color under a green-black overlay (`rgb(5 14 9 / …)`). Don't grayscale it.

## Type

| Element | Font | Size | Style |
|---------|------|------|-------|
| `h1, h2, h3` | Geist | — | weight 500, `-0.035em` tracking |
| Hero headline | Geist | `clamp(44px, min(9vw, 13svh), 120px)` | line-height 0.98, vertically centered on the left |
| Section `h2` | Geist | `clamp(30px, 4vw, 52px)` | line-height 1.05 |
| Manifesto paragraph | Geist | `clamp(26px, 3.4vw, 46px)` | weight 500, first line indented 28% (no indent under 640px) |
| Tile titles, court role titles | Geist | 30–44px / 24–32px | uppercase |
| Eyebrow (`.arena-eyebrow`) | Google Sans | 11px | weight 500, uppercase, `0.06em` tracking, muted color |
| Nav links, buttons, tile meta | Google Sans | 12–13px | weight 500, uppercase, `0.03–0.04em` tracking |
| Hero caption | Google Sans | 15–17px | weight 400, sentence case. It is a full sentence, which reads poorly in tracked caps |
| Body copy | Google Sans | 15–16px | line-height 1.6, sentence case |

Big headings are sentence case and tightly tracked. Small text is uppercase and loosely tracked. That contrast carries the sporty feel, so keep it when adding sections.

## Layout patterns

- **Header:** a full-width bar fixed at the top. Nav sits on the left, the logo is centered and the actions are on the right, using a 3-column grid from 900px up. It has a blurred, 92%-opaque background and a 1px bottom border.
- **Hero:** full-bleed photo with the headline centered on the left. The caption and CTAs are pinned to the bottom left.
- **Manifesto** (`.arena-manifesto`): an eyebrow label sits in the indent of a large paragraph. On scroll, its words go from gray to the text color one at a time while the whole section is on screen. This is CSS-only (`view-timeline` plus one span per word). Browsers without scroll-driven animations, and users who prefer reduced motion, see solid text.
- **Motion**: the hero photo zooms in on load, then drifts at about a third of scroll speed (parallax) while the hero text fades up and away. Section headings and cards rise in as they enter the viewport, with cards in a row staggered. Cards lift 4px on hover. All of it is CSS (`view-timeline` / `view()`). Browsers without scroll-driven animations get only the load-in, and reduced-motion users get a static page.
- **Roles** (`.arena-roles`): three soft white-tint cards on green, each with a number, title, summary and feature chips. No borders or dividers.
- **Tiles** (`.arena-watch-card`): a big uppercase title, small uppercase meta, a top-down drawing of that sport's court at true proportions (`CourtArt` in `Watch.jsx`: badminton 13.4 × 6.1 m, pickleball 44 × 20 ft), and an arrow chip pinned to the bottom left. Court lines are 1.5px green at 45% with a dashed net, and turn solid green when the card is hovered.
- **Footer:** a large green CTA heading with a solid button.

Section padding is `clamp(64px, 9vw, 120px)` top and bottom (`clamp(72px, 10vw, 140px)` for the manifesto). The content width is `min(100% - clamp(32px, 6vw, 80px), 1120px)` (`.arena-container`).

## Auth pages

The sign-in, sign-up and password recovery pages (`app/src/components/auth/auth.css`) follow the same standard:

- **Fonts:** `.auth-page` sets Geist for headings and Google Sans for text, the same way `.arena-landing` does.
- **Radius:** `--auth-control-radius: 4px` for inputs (the shadcn `rounded-lg` is overridden), buttons, the Google button, the theme toggle and the Home link. `--auth-tile-radius: 6px` for the reCAPTCHA box and info notes. The progress and strength bars use `2px` ends instead of pills.
- **Type:** field labels, the "or continue with" divider, the step label and the brand-panel caption are 11–13px uppercase. The primary button matches the landing CTA: 48px tall, 13px uppercase, `0.04em` tracking.
- **Brand panel:** a large Geist headline (`clamp(40px, 5vw, 72px)`) over the green-tinted hero photo, like the landing hero.
- **Shared fields:** `SuffixField` comes from `components/profile`. Its label and select are matched by scoped `.auth-content` rules, so the profile page keeps its own look.
