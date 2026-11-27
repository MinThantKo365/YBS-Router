# YBS Route Explorer

Interactive Yangon Bus Service (YBS) route explorer — pick a bus line, see the whole
route on an OpenStreetMap map, browse every stop, and (optionally) track a bus
position from a real GPS feed or the built-in demo simulation.

> **Data credit:** all bus route, stop and coordinate data comes from
> [**YBS-Bus-Data** by hidecard](https://github.com/hidecard/YBS-Bus-Data) —
> a community-maintained dataset of Yangon Bus Service routes. Huge thanks to
> its contributors! 🙏

Built with the existing **Vue 3 + TypeScript + Vite** project, **Leaflet** and the
cloned **YBS-Bus-Data** JSON files. No route data is hardcoded in components and
the original JSON files are left untouched.

## Features

- Searchable YBS route picker (route number, line name, agency, variant).
- Lazy loading of the selected route file with loading, empty and error states.
- Leaflet map with the full route polyline, direction arrows, and distinct
  markers for start, destination, normal stops, the tracked bus and the rider.
- Stop list ↔ map interaction: click a stop to fly to it and open its popup;
  click a marker to highlight the stop in the list.
- Round-trip detection: files whose stop list returns to the origin show the
  real turnaround destination plus a "Round trip" note instead of a duplicate
  start/end name.
- Current-bus panel with coordinates, nearest/next stop, distance to the next
  stop, progress, heading and speed.
- Explicit "no live data" state — a static stop coordinate is never presented as
  a live vehicle. A clearly-labelled demo simulation is available, and real
  WebSocket/HTTP GPS feeds can be plugged in via environment variables.
- English / မြန်မာ UI toggle with Noto Sans Myanmar (plus local fallbacks such as
  Pyidaungsu and Myanmar Text), and bilingual stop names throughout.
- Responsive layout: three columns on wide screens, map + tabbed panel on
  tablets, map + bottom tabs on phones.

## Quick start

```sh
npm install
npm run dev        # http://localhost:5173
npm run type-check # vue-tsc
npm run build      # type-check + production bundle
npm run preview    # serve dist/
```

Open the app; YBS 36 loads by default. A route can be deep-linked with
`?route=36`, `?route=100`, `?route=111_industrial_zone`, etc.

## Data integration

Source: `YBS-Bus-Data/` (147 route files + `api/routes.json`).

### What the files contain

Every route file has the same shape:

```json
{
  "bus_line": "36",
  "route_id": "36",
  "route_info": {
    "Route Name": "36",
    "Line Name": "(၃၆) တံတားဖြူ (ရွှေပေါက်ကံ) - ဆူးလေမြို့တော်ခန်းမ",
    "Agency": "YUPT",
    "Route Type": "route",
    "Total Stops": "81 stops",
    "QR Payment": "✅ Supported"
  },
  "stops": [
    {
      "index": "1",
      "stop_name_en": "Tadar Phyu",
      "stop_name_mm": "တံတားဖြူ",
      "road": "Bagan Road, North Okkalapa",
      "latitude": 16.932756,
      "longitude": 96.189151
    }
  ]
}
```

Key findings from inspecting all 147 files:

- **Route number**: usually `bus_line`; some files carry a descriptive value such
  as `111 (Industrial Zone)`, `APS`, or `89 (National Cancer Institute)`.
- **Identity must come from the file name**, not `bus_line` — one upstream pair
  (`ybs_203_data.json` and `ybs_89_national_cancer_institute_data.json`) has
  identical content and the same `bus_line`. The adapter collapses exact catalog
  duplicates, leaving 146 selectable routes.
- **Coordinates**: every stop has numeric `latitude`/`longitude` (no missing
  values, no out-of-range values in the checked-in data).
- **Route geometry**: there is no separate polyline. The route path is the
  ordered stop sequence; the drawn distance is the sum of straight lines between
  consecutive stops, so the real road distance is longer.
- **Directions**: there is no direction field. Some files are one-way; others
  (e.g. YBS 36 and YBS 100) are round trips whose second half returns to the
  origin. The adapter detects that (`isLoop`) and exposes a `destination` (the
  furthest turnaround stop) while keeping the full stop sequence for tracking.
- **No live GPS**: the dataset is static. Real-time positions are a separate
  concern (see below).

### Adapter

`src/services/ybsDataAdapter.ts` normalises everything into `YbsRoute` /
`YbsStop` objects:

- accepts numeric strings, alternate key spellings (`lat`, `lng`, `name`, …) and
  missing optional fields;
- sorts stops by `index` when indices are valid and unique, otherwise preserves
  file order;
- computes cumulative distances, bounds, start/end/destination and data-quality
  warnings (dropped stops, stop-count mismatch, unnamed stops);
- throws typed `RouteDataError`s for missing/invalid data.

`src/services/ybsRouteService.ts` loads the catalog and route files:

- the catalog is fetched from `YBS-Bus-Data/api/routes.json`;
- each route JSON is registered with Vite via
  `import.meta.glob(..., { query: '?url' })` and fetched **only when selected**,
  keeping the initial download small;
- parsed routes are cached; failures are not cached, so retry works;
- if the catalog is unavailable, the service falls back to a route list derived
  from the local file names and flags the degraded state in the UI.

The JSON files are not copied or modified.

## Live bus tracking

`src/services/locationService.ts` defines a small provider contract:

```ts
interface BusLocationProvider {
  source: 'live' | 'simulated'
  status: ProviderStatus
  connect(): void
  disconnect(): void
  onFix(listener: (fix: BusFix) => void): () => void
  onStatus(listener: (status: ProviderStatus) => void): () => void
  onError(listener: (message: string) => void): () => void
}
```

Implementations:

| Provider | Purpose |
| --- | --- |
| `createSimulatedBusProvider` | Demo movement along the route. Clearly labelled as simulated; supports pause/resume/restart and speed multipliers. |
| `createWebSocketProvider` | Real GPS feed over a WebSocket, with reconnect/backoff. |
| `createPollingProvider` | Real GPS feed over HTTP polling. |

`useBusLocation` consumes any provider and derives nearest stop, next stop,
distance to next stop and route progress, so the UI is source-agnostic.

### Connecting a real feed

Copy `.env.example` to `.env` and set one of:

```ini
# WebSocket feed (takes precedence)
VITE_YBS_BUS_WS_URL=wss://example.com/ybs/buses

# HTTP polling endpoint
VITE_YBS_BUS_API_URL=https://example.com/api/ybs/buses/36/position
VITE_YBS_BUS_POLL_MS=5000
```

When neither is set, the UI reports **no live data** and offers only the demo
simulation. No static coordinate is ever shown as a live bus.

Accepted payload shapes (JSON text or object) include:

```json
{ "lat": 16.84, "lng": 96.17, "heading": 90, "speedKph": 22 }
{ "latitude": 16.84, "longitude": 96.17, "timestamp": 1730000000000 }
[16.84, 96.17]
{ "data": { "position": { "lat": 16.84, "lng": 96.17 } } }
{ "type": "Feature", "geometry": { "type": "Point", "coordinates": [96.17, 16.84] } }
```

`speed` (without a unit) is interpreted as metres per second, as is conventional
for GPS devices. Use `speedKph` for kilometres per hour.

## Architecture

```text
src/
  views/YbsRouteView.vue          page layout, route selection, loading/error state
  components/
    YbsAppHeader.vue              brand, search, language switch, tracking badge
    YbsBusSelector.vue            searchable route chips
    YbsMap.vue                    Leaflet map, polylines, markers, popups
    YbsStopList.vue               ordered stop list, filtering, selection sync
    YbsRouteInfo.vue              route summary, direction, stats, data notes
    YbsCurrentLocation.vue        bus tracking panel + demo controls
    YbsIcon.vue                   inline SVG icon set
  services/
    ybsRouteService.ts            catalog + lazy route loading + cache
    ybsDataAdapter.ts             JSON → normalised route model
    geoService.ts                 haversine, projection, path interpolation
    locationService.ts            live/simulated bus location providers
  composables/
    useBusLocation.ts             provider lifecycle + derived tracking state
    useUserLocation.ts            browser geolocation
    useLocale.ts                  English/Myanmar language state
  i18n/translations.ts            bilingual UI copy
  types/ybs.ts                    shared domain types
  utils/                          formatting and stop-name helpers
```

## Bilingual support

- UI copy lives in `src/i18n/translations.ts`; the Burmese dictionary is typed
  against the English one so a missing key fails type-checking.
- The language choice is persisted in `localStorage`; first visit follows the
  browser language (`my` → Myanmar).
- Font stack: `Inter` for Latin, `Noto Sans Myanmar` for Burmese, with
  `Pyidaungsu`, `Myanmar Text` and `Padauk` fallbacks so the app still renders
  Myanmar text offline. Fonts are loaded from Google Fonts in `index.html`.
- Stop names show the active language first and the other language underneath;
  map popups and tooltips are bilingual too.

## Notes

- Geolocation requires a secure context (`https://` or `localhost`); permission
  is requested only after the user presses the location button.
- Map tiles come from OpenStreetMap; a tile failure shows a non-blocking notice.

## Credits

- **Route & stop data** — [YBS-Bus-Data by hidecard](https://github.com/hidecard/YBS-Bus-Data),
  the community-maintained dataset of Yangon Bus Service (YBS) routes, stops and
  coordinates that this app is built on (`YBS-Bus-Data/`). All bus route JSON
  files are © their contributors; data may contain errors, verify before using
  it for travel decisions.
- **Map tiles** — [OpenStreetMap](https://www.openstreetmap.org/copyright)
  contributors.
- **Routing** — street-following polylines are computed with the public
  [OSRM](http://project-osrm.org/) demo server.

## Recommended IDE setup

[VS Code](https://code.visualstudio.com/) + [Vue (Official)](https://marketplace.visualstudio.com/items?itemName=Vue.volar) (and disable Vetur).

## Type support for `.vue` imports

TypeScript cannot handle type information for `.vue` imports by default, so we
replace `tsc` with `vue-tsc` for type checking. In editors, Volar makes the
TypeScript language service aware of `.vue` types.
