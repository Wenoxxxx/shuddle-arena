# Landing fonts: Geist + Google Sans

The landing page uses **Geist** for headings (display) and **Google Sans** for body text, subtext, labels and buttons. Libre Bodoni has been removed from the repo, as were Vidaloka, Zilla Slab and EpicPro before it.

Every other page still sets both tokens to Google Sans until you finish the steps below.

## Current state

| Item | Where |
|------|-------|
| Geist files (variable, weights 100–900, upright, latin + latin-ext subsets) | `app/src/assets/fonts/geist/` |
| Google Sans files (static: Regular 400, Medium 500, SemiBold 600, plus italics) | `app/src/assets/fonts/google-sans/` |
| Geist license (SIL OFL 1.1; keep `OFL.txt` next to the files) | `app/src/assets/fonts/geist/OFL.txt` |
| `@font-face` rules (registered as `'Geist'` and `'Google Sans'` 400/500/600) | top of `app/src/App.css` |
| Global tokens (both Google Sans) | `--font-display` and `--font-sans` in the first `@theme` block of `app/src/index.css` |
| Landing-only override | `.arena-landing { --font-display: 'Geist'; --font-sans: 'Google Sans'; font-family }` in `app/src/pages/landing/landing.css` |
| Landing heading style (Geist 500, `-0.035em` tracking) | `.arena-landing :is(h1, h2, h3)` in the same file |

Buttons get Google Sans automatically, because Tailwind's base styles make form controls inherit their parent's font.

Large non-heading display text, such as the manifesto paragraph (`.arena-manifesto-text`), sets `font-family: var(--font-display)` itself, so it renders in Geist too.

### Google Sans weights

Google Sans ships as static files, so each weight needs its own `@font-face` rule. Only 400, 500 and 600 are registered. `font-bold` (700) and heavier weights fall back to 600, or to a browser-synthesized bold. Italic files are bundled but not registered. Add an `@font-face` with `font-style: italic` if real italics are needed.

### Where the files came from

- **Geist:** copied from `@fontsource-variable/geist` 5.3.0, the same files Fontsource serves: `files/geist-latin-wght-normal.woff2`, `files/geist-latin-ext-wght-normal.woff2`, and the package's `LICENSE` saved as `OFL.txt`.
- **Google Sans:** already in the repo before the landing redesign. It has no license file next to it. Confirm the terms before shipping it outside this school project.

### Name clash to know about

`app/src/index.css` also imports `@fontsource-variable/geist` (family name `'Geist Variable'`) and sets `--font-sans: 'Geist Variable', sans-serif;` in its second `@theme inline` block, which came from the shadcn setup. As a result, the Tailwind `font-sans` utility renders Geist, while plain text that inherits from `body` (`var(--font-sans)`) renders Google Sans. The local Geist files are registered under a different name, `'Geist'`, so the two sources never conflict.

## Roll it out app-wide

1. In `app/src/index.css`, point the global tokens at the new fonts:

   ```css
   --font-display: 'Geist', system-ui, sans-serif;
   --font-sans: 'Google Sans', system-ui, 'Segoe UI', Roboto, sans-serif;
   ```

2. In the `@theme inline` block of the same file, change `--font-sans: 'Geist Variable', sans-serif;` to `'Google Sans'`, or delete that line. Otherwise the `font-sans` utility keeps rendering Geist for body text.

3. Resolve the Geist name clash. Either keep the local files and remove the `@fontsource-variable/geist` import and package, or keep the package and delete `app/src/assets/fonts/geist/`.

4. Still in `index.css`, give headings a real weight instead of `normal`:

   ```css
   h1, h2, h3, h4, h5, h6 {
     font-family: var(--font-display);
     font-weight: 500;
   }
   ```

5. In `app/src/pages/landing/landing.css`, delete the landing override: the font comment, the `--font-display`, `--font-sans` and `font-family` lines inside `.arena-landing`, and the `font-family` part of the `.arena-landing :is(h1, h2, h3)` rule. Keep the weight and tracking only if the dashboard should look the same.

6. Run `npm run lint`, `npm test` and `npm run build` in `app/`.

## What to check after the switch

Geist is a tight grotesk. It reads well large, and also stays legible small, so the small-text problems of the old serif are gone. Things that still need a look:

- **Weight classes.** Components using `font-display ... font-bold` (700) get real bold Geist. Check that this doesn't look too heavy next to Google Sans in `PageHeader.jsx`, `Logo.jsx`, `StatCard.jsx` and `dialog.jsx`. The landing uses 500.
- **Body weights above 600.** `font-bold` or `font-extrabold` on body text (Google Sans) is capped at 600 or synthesized. Search for them if text looks smeared.
- **`tracking-tight`** on display text (`PageHeader.jsx`, `Sidebar.jsx`, `StatCard.jsx`, `Logo.jsx`). Geist already runs tight, so stacking it with the landing's `-0.035em` can make letters touch at small sizes.
- **Numbers and times.** `StatCard.jsx`, `StatSkeleton.jsx`, the staff and umpire dashboards, the schedule hour labels and court prices. Check that `tabular-nums` keeps columns aligned and that the peso sign `₱` renders (Geist's latin-ext subset covers it).
- **Auth pages.** `components/auth/auth.css` uses `var(--font-display)` in two places. Check the login and sign-up headings in light and dark mode.

Full list of `font-display` users:

```sh
grep -rn "font-display\|--font-display" app/src --include=*.jsx --include=*.css
```

## Rolling back

To undo the landing change, remove the font lines from `.arena-landing` in `landing.css`. The page then falls back to the global Google Sans tokens. Libre Bodoni, Vidaloka, Zilla Slab and EpicPro were deleted. To restore one, check out its files from `app/src/assets/fonts/` and its `@font-face` block in `app/src/App.css` from an earlier commit, or download it again from the Google Fonts repo (for example `ofl/librebodoni`).
