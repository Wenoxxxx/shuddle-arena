# Landing fonts: Libre Bodoni + Geist

The landing page uses **Libre Bodoni** for headings (display) and **Geist** for body text, subtext and buttons. Every other page still uses Google Sans for both until you finish the steps below. Vidaloka, Zilla Slab and EpicPro have been removed from the repo.

## Current state

| Item | Where |
|------|-------|
| Libre Bodoni file (variable, weights 400–700, upright) | `app/src/assets/fonts/libre-bodoni/LibreBodoni-Variable.ttf` |
| Geist files (variable, weights 100–900, upright, latin + latin-ext subsets) | `app/src/assets/fonts/geist/` |
| Licenses (both SIL OFL 1.1, free for commercial use; keep each `OFL.txt` next to its files) | `app/src/assets/fonts/{libre-bodoni,geist}/OFL.txt` |
| `@font-face` rules (registered as `'Libre Bodoni'` and `'Geist'`) | top of `app/src/App.css` |
| Global tokens (still Google Sans) | `--font-display` and `--font-sans` in the first `@theme` block of `app/src/index.css` |
| Landing-only override | `.arena-landing { --font-display; --font-sans; font-family }` in `app/src/pages/landing/landing.css` |
| Landing heading weight (600, semibold) | `.arena-landing :is(h1, h2, h3) { font-weight: 600; }` in the same file |

Buttons get Geist automatically, because Tailwind's base styles make form controls inherit their parent's font.

### Where the files came from

- **Libre Bodoni:** `LibreBodoni[wght].ttf` and `OFL.txt` from the Google Fonts repo (`github.com/google/fonts`, folder `ofl/librebodoni`), renamed to `LibreBodoni-Variable.ttf`. The same folder has `LibreBodoni-Italic[wght].ttf` if real italics are needed.
- **Geist:** copied from `@fontsource-variable/geist` 5.3.0, the same files Fontsource serves: `files/geist-latin-wght-normal.woff2`, `files/geist-latin-ext-wght-normal.woff2`, and the package's `LICENSE` saved as `OFL.txt`.

Libre Bodoni ships as a single 400–700 TTF (about 4× bigger than a woff2 subset would be). If page weight matters, convert it to woff2 or subset it to Latin.

### Name clash to know about

`app/src/index.css` also imports `@fontsource-variable/geist` (family name `'Geist Variable'`) and sets `--font-sans: 'Geist Variable'` in its second `@theme inline` block, which came from the shadcn setup. The local files are registered under a different name, `'Geist'`, so the two never conflict. When you roll out app-wide, pick one source: either keep the local files and remove the `@fontsource-variable/geist` import and package, or keep the package and delete `app/src/assets/fonts/geist/`.

## Roll it out app-wide

1. In `app/src/index.css`, point the global tokens at the new fonts:

   ```css
   --font-display: 'Libre Bodoni', Georgia, serif;
   --font-sans: 'Geist', system-ui, 'Segoe UI', Roboto, sans-serif;
   ```

   Also change `--font-sans: 'Geist Variable', sans-serif;` in the `@theme inline` block to `'Geist'`, or delete that line. Otherwise Tailwind's `font-sans` utility keeps the old value. Then resolve the name clash described above.

2. In the same file, give headings a real weight instead of `normal`:

   ```css
   h1, h2, h3, h4, h5, h6 {
     font-family: var(--font-display);
     font-weight: 600;
   }
   ```

3. In `app/src/pages/landing/landing.css`, delete the landing override: the comments plus the `--font-display`, `--font-sans` and `font-family` lines inside `.arena-landing`, and the `.arena-landing :is(h1, h2, h3)` weight rule. The global tokens now do that job.

4. Once nothing uses Google Sans any more, delete `app/src/assets/fonts/google-sans/` and its `@font-face` rules in `app/src/App.css`. Check first with:

   ```sh
   grep -rn "Google Sans" app/src
   ```

5. Run `npm run lint`, `npm test` and `npm run build` in `app/`.

## What to check after the switch

Libre Bodoni is a high-contrast Didone serif. It looks good large and frail small. Its weights only go up to 700, so `font-extrabold` (800) and `font-black` (900) get clamped to 700.

- **Small display text (under about 20px).** `text-base` / `text-lg` card titles, `Sidebar.jsx` (`text-[11px]`) and `Profile.jsx` (`text-sm`) will look thin even at bold. Move these to Geist (`font-sans`) and keep Libre Bodoni for page titles, dialog titles and big numbers.
- **Weight classes.** Many components use `font-display ... font-bold` (700) or `font-semibold` (600). Both are real weights now, so they render correctly. Check that bold Bodoni doesn't look too heavy next to Geist in `PageHeader.jsx`, `Logo.jsx`, `StatCard.jsx` and `dialog.jsx`.
- **Numbers and times.** `StatCard.jsx`, `StatSkeleton.jsx`, `staff/Dashboard.jsx`, `staff/Members.jsx`, `staff/CheckIns.jsx`, `Umpire.jsx` scores, the hour labels in `court-owner/Schedule.jsx` and `staff/Schedule.jsx`, and prices in `court-owner/Courts.jsx` and `superadmin/Courts.jsx`. Check that `tabular-nums` keeps columns aligned, and that the peso sign `₱` renders in Libre Bodoni rather than a fallback font. Geist is the safer choice for dense numeric data.
- **Uppercase names.** `MatchCard.jsx` and `OfficialPlayers.jsx` add `uppercase`. Bodoni capitals are wide, so long doubles names may wrap.
- **`tracking-tight`** on display text (`PageHeader.jsx`, `Sidebar.jsx`, `StatCard.jsx`, `Logo.jsx`). Serif hairlines crowd when tracked tight. Use `tracking-normal` or about `-0.01em`.
- **Auth pages.** `components/auth/auth.css` uses `var(--font-display)` in two places. Check the login and sign-up headings in light and dark mode.
- **Italics.** Only upright files are bundled for both fonts. Italic text gets a browser-slanted version. If real italics are needed, add the italic files listed above with `font-style: italic`.

Full list of `font-display` users:

```sh
grep -rn "font-display\|--font-display" app/src --include=*.jsx --include=*.css
```

## Rolling back

To undo the landing change, remove the font lines from `.arena-landing` in `landing.css`. The page then falls back to Google Sans. Vidaloka, Zilla Slab and EpicPro were deleted. To restore one, check out its files from `app/src/assets/fonts/` and its `@font-face` block in `app/src/App.css` from an earlier commit, or download Vidaloka again from the Google Fonts repo (`ofl/vidaloka`).
