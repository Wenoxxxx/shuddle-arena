# Pin client court on landing map

Landing page uses Leaflet with OpenStreetMap tiles. No Google Maps API key needed. No client coordinates were supplied; map and directions remain unavailable until verified coordinates are configured. Do not publish guessed coordinates.

1. Ask client for exact court entrance location (not just neighborhood or street address). Open it in OpenStreetMap or Google Maps, right-click entrance and copy latitude/longitude. Latitude comes first; longitude second. Verify pin against satellite imagery or with client.
2. Create `app/.env.local` for local development with decimal degrees:

   ```env
   VITE_COURT_LAT=14.123456
   VITE_COURT_LNG=121.123456
   ```

   Values above are **examples only**. Set same variables in production frontend build environment. Vite embeds them at build time; restart dev server or rebuild deployment after changes. These values are public.
3. Replace sample `name`, `address`, `hours`, and `phone` in `app/src/app/maps-config.js` with confirmed client details (or pass a `court` object with these fields and numeric `lat`/`lng` to `CourtMap`). Props coordinates override environment coordinates.
4. Run `npm run dev` from `app/`. Check landing page `#locations`: pin matches entrance, popup/address and hours are correct, and **Get Directions** opens same coordinates. Test mobile layout too.

Valid latitude range: -90 to 90; longitude: -180 to 180. Without both valid values, site shows a pending-location message instead of a misleading pin. OpenStreetMap tile use requires visible attribution (provided by Leaflet); review [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) before high-traffic production use.
