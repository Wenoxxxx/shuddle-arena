# Landing fonts: Vidaloka + Geist

The landing page uses **Vidaloka** for headings (display) and **Geist** for body text and subtext. Every other page still uses Google Sans for both until you finish the steps below. Zilla Slab and EpicPro have been removed from the repo.

## Current state

| Item | Where |
|------|-------|
| Vidaloka file (Regular 400, the only weight) | `app/src/assets/fonts/vidaloka/Vidaloka-Regular.ttf` |
| Geist files (variable 100–900, upright, latin + latin-ext subsets) | `app/src/assets/fonts/geist/` |
| Licenses (both SIL OFL 1.1, free for commercial use; keep each `OFL.txt` next to its files) | `app/src/assets/fonts/{vidaloka,geist}/OFL.txt` |
| `@font-face` rules (Geist registered as `'Geist'`) | top of `app/src/App.css` |
| Global tokens (still Google Sans) | `--font-display` and `--font-sans` in the first `@theme` block of `app/src/index.css` |
| Landing-only override | `.arena-landing { --font-display; --font-sans; font-family }` in `app/src/pages/landing/landing.css` |
| Landing heading weight fix | `.arena-landing :is(h1, h2, h3) { font-weight: 400; }` in the same file |

Geist's latin-ext subset covers the peso sign `₱` (U+20B1) and accented Filipino names (`ñ`). Both fonts support tabular figures for the `tabular-nums` class.

The Geist files were copied from `@fontsource-variable/geist` 5.3.0, the same files Fontsource serves. To refresh them, copy `files/geist-latin-wght-normal.woff2` and `files/geist-latin-ext-wght-normal.woff2` from that package, plus its `LICENSE` as `OFL.txt`.

### Name clash to know about

`app/src/index.css` also imports `@fontsource-variable/geist` (family name `'Geist Variable'`) and sets `--font-sans: 'Geist Variable'` in its second `@theme inline` block, which came from the shadcn setup. The local files are registered under a different name, `'Geist'`, so the two never conflict. When you roll out app-wide, pick one source: either keep the local files and remove the `@fontsource-variable/geist` import and package, or keep the package and delete `app/src/assets/fonts/geist/`.

## Roll it out app-wide

1. In `app/src/index.css`, point the global tokens at the new fonts:

   ```css
   --font-display: 'Vidaloka', Georgia, serif;
   --font-sans: 'Geist', system-ui, 'Segoe UI', Roboto, sans-serif;
   ```

   Also change `--font-sans: 'Geist Variable', sans-serif;` in the `@theme inline` block to `'Geist'`, or delete that line. Otherwise Tailwind's `font-sans` utility keeps the old value. Then resolve the name clash described above.

2. Keep headings at `font-weight: normal` in `index.css`. Vidaloka has a single weight, so any bold on it is faked by the browser and looks smeared.

3. In `app/src/pages/landing/landing.css`, delete the landing override (the comments plus the `--font-display`, `--font-sans` and `font-family` lines inside `.arena-landing`, and the `.arena-landing :is(h1, h2, h3)` weight rule). The global tokens now do that job.

4. Once nothing uses Google Sans any more, delete `app/src/assets/fonts/google-sans/` and its `@font-face` rules in `app/src/App.css`. Check first with:

   ```sh
   grep -rn "Google Sans" app/src
   ```

5. Run `npm run lint`, `npm test` and `npm run build` in `app/`.

## What to check after the switch

Vidaloka is a high-contrast serif with thin hairlines. It looks good large and frail small, and it has no bold. Most of the app's `font-display` uses are small and bold, so this is the risky part:

- **Bold display text.** Many components use `font-display ... font-bold` or `font-semibold`. On Vidaloka that produces a faked bold. Either drop the weight class or move the element to Geist (`font-sans`) with `font-semibold`. Main places: `PageHeader.jsx`, `Sidebar.jsx`, `Logo.jsx`, `StatCard.jsx`, `dialog.jsx`, and every `CardTitle` with `font-display`.
- **Small display text (under about 20px).** `text-base` / `text-lg` card titles, `Sidebar.jsx` (`text-[11px]`) and `Profile.jsx` (`text-sm`) will look thin. Move these to Geist and keep Vidaloka for page titles and big numbers.
- **Numbers and times.** `StatCard.jsx`, `StatSkeleton.jsx`, `staff/Dashboard.jsx`, `staff/Members.jsx`, `staff/CheckIns.jsx`, `Umpire.jsx` scores, the hour labels in `court-owner/Schedule.jsx` and `staff/Schedule.jsx`, and prices in `court-owner/Courts.jsx` and `superadmin/Courts.jsx`. Check that `tabular-nums` keeps the columns aligned. Geist is the safer choice for dense numeric data.
- **Uppercase names.** `MatchCard.jsx` and `OfficialPlayers.jsx` add `uppercase`. Vidaloka capitals are wide, so long doubles names may wrap.
- **`tracking-tight`** on display text (`PageHeader.jsx`, `Sidebar.jsx`, `StatCard.jsx`, `Logo.jsx`). Serif hairlines crowd when tracked tight. Use `tracking-normal` or about `-0.01em`.
- **Auth pages.** `components/auth/auth.css` uses `var(--font-display)` in two places. Check the login and sign-up headings in light and dark mode.
- **Italics.** Only upright Geist is bundled. Italic text gets a browser-slanted version. If real italics are needed, add `geist-latin-wght-italic.woff2` and `geist-latin-ext-wght-italic.woff2` from the same package with `font-style: italic`.

Full list of `font-display` users:

```sh
grep -rn "font-display\|--font-display" app/src --include=*.jsx --include=*.css
```

## Rolling back

To undo the landing change, remove the font lines from `.arena-landing` in `landing.css`. The page then falls back to Google Sans. Zilla Slab and EpicPro were deleted. To restore one, check out its files from `app/src/assets/fonts/` and its `@font-face` block in `app/src/App.css` from an earlier commit.
