## Description

Standardizes spacing and padding across the web app on `chore/ui-ux`. Removes doubled card padding, aligns form controls, and gives headings, text, icons, and navigation consistent spacing across screen sizes. Existing assets, colors, fonts, and visual styling are preserved.

## Changes

- Align dashboard page gutters and header spacing, and reuse the shared page header on the superadmin dashboard.
- Standardize card padding and title-to-description gaps; remove redundant padding from stat cards and page-level card headers/content.
- Normalize button, input, select, and search-field heights, horizontal padding, and icon gaps.
- Improve form label spacing, password visibility button hit areas, table cell padding, and filter-chip spacing.
- Align dashboard navigation controls and add accessible labels to the menu and notification buttons.
- Adjust landing navigation to switch to the mobile menu below the large breakpoint, and align landing section and footer form spacing.
- Allow action groups and trend details to wrap on narrow screens.

## How to Test

1. Run `cd frontend`, then `npm run dev` (or use the already running frontend).
2. Check the landing page, login, signup, password reset, superadmin dashboard/settings, player dashboard/court booking/profile, court-owner dashboard, and staff dashboard at widths of 375px, 768px, and 1440px. Confirm consistent spacing and no horizontal page overflow.
3. Open and close the mobile landing menu and dashboard sidebar; collapse and expand the desktop sidebar.
4. Inspect card padding, heading/description gaps, form labels, and text/icon alignment. Confirm the existing assets, colors, and fonts are preserved.
5. Run `npm run lint` and `npm run build`.
6. Run `npm test -- --pool=threads --maxWorkers=1`.

Validation completed: build and lint passed; all 33 existing tests passed with a single thread worker. Browser checks covered the 11 pages above at all three widths with no page errors or horizontal overflow. Navigation open/close and collapse/expand checks passed. Desktop and mobile screenshots were also visually inspected.

The default test run timed out while starting fork workers; the single-worker thread run passed. The production build reports a bundle-size warning for a chunk above 500 kB.

## Checklist

- [x] Lint passes (`npm run lint`)
- [x] Build passes (`npm run build`)
