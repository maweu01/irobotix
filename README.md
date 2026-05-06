# UOEIS — UAV Operations & Engineering Intelligence System
## v2.4.1 — Production Deployment Guide

---

## PROJECT STRUCTURE

```
UOEIS/
├── index.html                  ← Main entry point (contains <base href>)
├── style.css                   ← Aerospace dark theme stylesheet
├── app.js                      ← Full platform application logic
├── drones.json                 ← Fleet registry + batteries + fault log
├── maintenance_templates.json  ← Diagnostic workflow templates
├── layers_config.json          ← GIS layer definitions
├── missions.json               ← Mission ops + pipeline jobs
├── assets/
│   └── icons/                  ← Place custom icons here
└── data/
    ├── airports.geojson        ← Populate with real airport data (OurAirports)
    ├── national_parks.geojson  ← Populate with KWS/OpenStreetMap data
    ├── admin_boundaries.geojson← Populate with GADM/Natural Earth data
    ├── roads.geojson           ← Populate with OSM road network
    ├── hydrology.geojson       ← Populate with Hydrosheds data
    ├── powerlines.geojson      ← Populate with OSM infrastructure
    ├── helipads.geojson        ← Populate with OSM helipad data
    ├── urban.geojson           ← Populate with Natural Earth urban
    └── survey_grid.geojson     ← Populate with custom survey blocks
```

---

## GITHUB PAGES DEPLOYMENT

### Step 1 — Configure base href

In `index.html`, the `<base href>` tag must match your repo name:

```html
<!-- Change <repo-name> to your actual GitHub repository name -->
<base href="/your-repo-name/">
```

### Step 2 — Deploy

```bash
git init
git add .
git commit -m "Initial UOEIS deployment"
git branch -M main
git remote add origin https://github.com/<username>/<repo-name>.git
git push -u origin main
```

Then go to: **Settings → Pages → Source: main branch → Save**

Your platform will be live at:
```
https://<username>.github.io/<repo-name>/
```

---

## LOCAL DEVELOPMENT

### Option A — Python HTTP Server (recommended)
```bash
cd UOEIS/
python3 -m http.server 8080
# Open: http://localhost:8080
```

### Option B — Node.js serve
```bash
npx serve .
```

### Option C — VS Code Live Server
Open folder in VS Code → Right-click `index.html` → Open with Live Server

> **Note**: Direct `file://` open works for basic UI but fetch() calls for JSON data require a local HTTP server.

---

## CONFIGURING FOR YOUR ORGANISATION

### 1. Update the base map center (app.js)

Find this line in `app.js` and set your operational area:
```javascript
App.map = L.map('map', {
  center: [-1.286, 36.817],  // Change to your lat/lon
  zoom: 12,
  ...
```

### 2. Add your drone fleet (drones.json)

Edit `drones.json` to add your actual drones. Each drone needs:
- `id` — Unique identifier (DRN-XXX)
- `name`, `manufacturer`, `model`, `serial`
- `firmware`, `max_flight_time`, `payload_capacity`
- `battery_type`, `rtk` (boolean)
- `status`: `ready` | `active` | `maintenance` | `grounded`
- `components`: subsystem health map
- `repair_history`: array of past repairs

### 3. Load real GIS data

Populate the `data/` folder with real GeoJSON files:

- **Airports**: Download from https://ourairports.com/data/
- **National Parks**: Export from https://www.openstreetmap.org or https://gadm.org
- **Roads**: Export from OpenStreetMap via Overpass API
- **Admin Boundaries**: Download from https://gadm.org

### 4. Configure airspace (layers_config.json)

Update NFZ coordinates in `app.js` → `MapEngine.addSimulatedNFZones()` with real restricted zones from your national aviation authority (e.g. KCAA, CAA, FAA, CAAC).

---

## PLATFORM CAPABILITIES

| Module | Features |
|--------|----------|
| **Fleet Management** | Drone registry, status tracking, battery lifecycle, component health |
| **Mission Operations** | Mission CRUD, status workflow, pilot/date/area logging |
| **Survey Planner** | Lawnmower grid generation, GSD calc, image count, flight time |
| **GIS Mapping** | Leaflet with 4 basemaps, layer management, draw tools |
| **Airspace Intel** | NFZ zones, airport buffers, intersection warnings |
| **Telemetry** | Live-simulated drone telemetry, attitude indicator, alert system |
| **Data Pipeline** | Upload → processing stages → orthomosaic/DSM pipeline tracker |
| **Change Detection** | Multi-date comparison, urban/vegetation/flood detection |
| **Export** | GeoJSON, KML, CSV, mission report — ArcGIS/QGIS compatible |
| **Maintenance** | Fault logging, diagnostic workflows, repair history |

---

## EXTERNAL DEPENDENCIES (CDN — HTTPS only)

All loaded from HTTPS CDN, no local copies required:

| Library | Version | Purpose |
|---------|---------|---------|
| Leaflet | 1.9.4 | Map engine |
| Leaflet Draw | 1.0.4 | AOI drawing tools |
| Font Awesome | 6.5.0 | UI icons |
| Google Fonts | — | Orbitron, JetBrains Mono, Exo 2 |

---

## BROWSER SUPPORT

| Browser | Minimum Version |
|---------|----------------|
| Chrome | 90+ |
| Firefox | 88+ |
| Edge | 90+ |
| Safari | 14+ |

---

## EXPORT FORMAT COMPATIBILITY

| Export Format | Compatible Software |
|---------------|---------------------|
| GeoJSON | QGIS, ArcGIS Pro, ArcMap, PostGIS, Google Earth |
| KML | Google Earth, ArcGIS, Global Mapper |
| CSV (Missions) | Excel, QGIS, ArcGIS, custom pipelines |
| CSV (Fleet) | Excel, asset management systems |
| CSV (Waypoints) | Mission Planner, QGroundControl, DJI Pilot |
| TXT Report | All text editors, documentation systems |

---

## LICENCE

Built for professional UAV survey operations.  
Platform architecture by UOEIS Engineering Team.  
Map data © OpenStreetMap contributors, © Esri, © CartoDB.
