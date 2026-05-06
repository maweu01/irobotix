/* ══════════════════════════════════════════════════════════════
   UOEIS — UAV Operations & Engineering Intelligence System
   app.js v2.4.1 — Main Application
   ══════════════════════════════════════════════════════════════ */
'use strict';

// ════════════════════════════════════════════════════════════
// CAMERA PROFILES
// ════════════════════════════════════════════════════════════
const CAMERA_PROFILES = {
  phantom4pro: { name: 'DJI Phantom 4 Pro', sensorW: 13.2, sensorH: 8.8, imgW: 5472, imgH: 3648 },
  mavic3m:     { name: 'DJI Mavic 3M',      sensorW: 17.3, sensorH: 13.0, imgW: 5280, imgH: 3956 },
  p4multi:     { name: 'DJI P4 Multispectral', sensorW: 4.8, sensorH: 3.6, imgW: 1600, imgH: 1300 },
  zenmuse:     { name: 'Zenmuse X7',        sensorW: 23.5, sensorH: 15.7, imgW: 6016, imgH: 4008 },
  custom:      { name: 'Custom',             sensorW: 13.2, sensorH: 8.8, imgW: 4000, imgH: 3000 }
};

// ════════════════════════════════════════════════════════════
// APPLICATION STATE
// ════════════════════════════════════════════════════════════
const App = {
  map: null,
  drawControl: null,
  drawnItems: null,
  baseLayers: {},
  overlays: {},
  drones: [],
  missions: [],
  batteries: [],
  faults: [],
  maintenanceTemplates: [],
  layersConfig: [],
  pipelineJobs: [],
  telemetryInterval: null,
  clockInterval: null,
  attInterval: null,
  surveyLayer: null,
  waypointLayer: null,
  currentAOI: null,
  activeDroneId: null,
  telemetryState: {},
  systemAlerts: [],
  missionFilter: 'all',
};

// ════════════════════════════════════════════════════════════
// UTILITIES
// ════════════════════════════════════════════════════════════
function fmtTime(d) {
  d = d || new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(x => String(x).padStart(2,'0')).join(':');
}
function fmtDate(d) {
  d = d || new Date();
  return d.toISOString().slice(0,10);
}
function randomBetween(a, b) { return a + Math.random() * (b - a); }
function randomInt(a, b) { return Math.floor(randomBetween(a, b+1)); }
function clamp(val, min, max) { return Math.max(min, Math.min(max, val)); }
function haversineDistance(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const dLat = (lat2-lat1)*Math.PI/180;
  const dLon = (lon2-lon1)*Math.PI/180;
  const a = Math.sin(dLat/2)**2 + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}
function degreesToMeters(deg, lat) {
  return deg * 111320 * Math.cos(lat * Math.PI / 180);
}
function metersToDegrees(m, lat) {
  return m / (111320 * Math.cos(lat * Math.PI / 180));
}
function metersToDegreesLat(m) { return m / 111320; }
function polygonAreaSqMeters(latlngs) {
  // Shoelace formula with lat/lon approx
  if (latlngs.length < 3) return 0;
  let area = 0;
  const n = latlngs.length;
  for (let i = 0; i < n; i++) {
    const j = (i+1) % n;
    const xi = latlngs[i].lng * (Math.PI/180) * 6371000 * Math.cos(latlngs[i].lat*Math.PI/180);
    const yi = latlngs[i].lat * (Math.PI/180) * 6371000;
    const xj = latlngs[j].lng * (Math.PI/180) * 6371000 * Math.cos(latlngs[j].lat*Math.PI/180);
    const yj = latlngs[j].lat * (Math.PI/180) * 6371000;
    area += xi * yj - xj * yi;
  }
  return Math.abs(area / 2);
}
function polylineIntersectsPolygon(lineStart, lineEnd, poly) {
  // Simple bounding box check
  const bounds = poly.getBounds();
  return bounds.contains(lineStart) || bounds.contains(lineEnd);
}
function statusColor(s) {
  switch(s) {
    case 'ready': return '#00ff88';
    case 'active': return '#00d4ff';
    case 'maintenance': return '#ff9500';
    case 'grounded': return '#ff2244';
    default: return '#6a8aa8';
  }
}
function missionStatusClass(s) {
  switch(s) {
    case 'planned': return 'ms-planned';
    case 'active': return 'ms-active';
    case 'completed': return 'ms-completed';
    case 'aborted': return 'ms-aborted';
    default: return '';
  }
}
function generateID(prefix) {
  return prefix + '-' + Date.now().toString(36).toUpperCase() + randomInt(100,999);
}

// ════════════════════════════════════════════════════════════
// STATUS MESSAGE
// ════════════════════════════════════════════════════════════
const Status = {
  _queue: [],
  set(msg) {
    const el = document.getElementById('sb-msg');
    if (el) el.textContent = '◈ ' + msg;
  },
  log(msg, type='info') {
    this.set(msg);
    Alerts.addEntry(msg, type);
  }
};

// ════════════════════════════════════════════════════════════
// ALERTS SYSTEM
// ════════════════════════════════════════════════════════════
const Alerts = {
  entries: [],
  add(title, desc, type='info') {
    const entry = { id: generateID('ALERT'), title, desc, type, time: new Date() };
    this.entries.unshift(entry);
    App.systemAlerts.unshift(entry);
    if (this.entries.length > 50) this.entries.pop();
    this.updateDot();
    this.renderAlertPanel();
  },
  addEntry(msg, type='info') {
    const feed = document.getElementById('alert-feed');
    if (!feed) return;
    const el = document.createElement('div');
    el.className = 'alert-entry';
    el.innerHTML = `<span class="ae-time">${fmtTime()}</span><span class="ae-msg ${type}">${msg}</span>`;
    feed.insertBefore(el, feed.firstChild);
    if (feed.children.length > 30) feed.lastChild.remove();
  },
  updateDot() {
    const dot = document.getElementById('alert-dot');
    if (dot) dot.style.display = this.entries.length > 0 ? 'block' : 'none';
  },
  renderAlertPanel() {
    const container = document.getElementById('alerts-content');
    if (!container) return;
    container.innerHTML = '';
    App.systemAlerts.slice(0, 30).forEach(a => {
      const el = document.createElement('div');
      el.className = 'system-alert';
      const icons = { warn: 'fa-exclamation-triangle', danger: 'fa-times-circle', ok: 'fa-check-circle', info: 'fa-info-circle' };
      el.innerHTML = `
        <i class="fa ${icons[a.type]||icons.info} sa-icon ${a.type}"></i>
        <div class="sa-content">
          <div class="sa-title">${a.title}</div>
          <div class="sa-desc">${a.desc}</div>
          <div class="sa-time">${fmtTime(a.time)}</div>
        </div>`;
      container.appendChild(el);
    });
  }
};

// ════════════════════════════════════════════════════════════
// MAP ENGINE
// ════════════════════════════════════════════════════════════
const MapEngine = {
  droneMarkers: {},
  gridLines: null,
  waypointMarkers: [],
  nfzLayers: [],

  init() {
    // Default to Nairobi, Kenya
    App.map = L.map('map', {
      center: [-1.286, 36.817],
      zoom: 12,
      zoomControl: false,
      attributionControl: true
    });

    // Tile layers
    App.baseLayers['OpenStreetMap'] = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      { attribution: '© OpenStreetMap contributors', maxZoom: 20 }
    );
    App.baseLayers['Satellite'] = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: '© Esri', maxZoom: 20 }
    );
    App.baseLayers['Terrain'] = L.tileLayer(
      'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      { attribution: '© OpenTopoMap contributors', maxZoom: 17 }
    );
    App.baseLayers['Dark'] = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      { attribution: '© CartoDB', maxZoom: 20 }
    );

    App.baseLayers['Dark'].addTo(App.map);

    // Drawn items layer
    App.drawnItems = new L.FeatureGroup();
    App.map.addLayer(App.drawnItems);

    // Draw control
    App.drawControl = new L.Control.Draw({
      position: 'topright',
      draw: {
        polygon: {
          shapeOptions: { color: '#00d4ff', weight: 2, fillOpacity: 0.1, dashArray: '5,5' },
          showArea: true
        },
        polyline: {
          shapeOptions: { color: '#0080ff', weight: 2, dashArray: '5,5' }
        },
        circle: {
          shapeOptions: { color: '#00ffcc', weight: 2, fillOpacity: 0.08 }
        },
        rectangle: {
          shapeOptions: { color: '#00d4ff', weight: 2, fillOpacity: 0.1, dashArray: '5,5' }
        },
        marker: false,
        circlemarker: false
      },
      edit: { featureGroup: App.drawnItems }
    });

    // Add draw control (but hide its default toolbar - we use custom buttons)
    App.map.addControl(App.drawControl);
    // Hide the default Leaflet Draw toolbar
    const drawToolbar = document.querySelector('.leaflet-draw');
    if (drawToolbar) drawToolbar.style.display = 'none';

    // Events
    App.map.on('draw:created', (e) => {
      const layer = e.layer;
      App.drawnItems.addLayer(layer);
      App.currentAOI = layer;
      this.onAOICreated(layer, e.layerType);
    });

    App.map.on('draw:deleted', () => {
      App.currentAOI = null;
      this.clearSurveyGrid();
      document.getElementById('sb-aoi').textContent = 'AOI: NONE';
    });

    App.map.on('mousemove', (e) => {
      const lat = e.latlng.lat.toFixed(6);
      const lon = e.latlng.lng.toFixed(6);
      document.getElementById('coord-display').textContent = `LAT: ${lat} | LON: ${lon}`;
      document.getElementById('sb-coords').innerHTML = `<i class="fa fa-map-marker-alt"></i> LAT: ${lat} | LON: ${lon}`;
    });

    App.map.on('zoomend', () => {
      const z = App.map.getZoom();
      document.getElementById('zoom-display').textContent = `ZOOM: ${z}`;
      document.getElementById('sb-zoom').textContent = `ZOOM: ${z}`;
    });

    // Scale bar
    L.control.scale({ imperial: false, metric: true, position: 'bottomright' }).addTo(App.map);

    // Basemap UI
    this.renderBasemapControls();

    // Load NFZ zones
    this.addSimulatedNFZones();
  },

  onAOICreated(layer, type) {
    let area = 0;
    let center = [0,0];
    if (type === 'polygon' || type === 'rectangle') {
      const latlngs = layer.getLatLngs()[0];
      area = polygonAreaSqMeters(latlngs);
      const b = layer.getBounds();
      center = [b.getCenter().lat, b.getCenter().lng];
    } else if (type === 'circle') {
      const r = layer.getRadius();
      area = Math.PI * r * r;
      center = [layer.getLatLng().lat, layer.getLatLng().lng];
    }
    const areaHa = (area / 10000).toFixed(2);
    document.getElementById('sb-aoi').textContent = `AOI: ${areaHa} ha`;
    Status.log(`AOI created: ${areaHa} ha — Ready for survey planning`, 'info');

    // Check NFZ
    this.checkNFZIntersection(layer);
  },

  checkNFZIntersection(layer) {
    const bounds = layer.getBounds ? layer.getBounds() : null;
    if (!bounds) return;
    let hit = false;
    this.nfzLayers.forEach(nfz => {
      if (nfz.getBounds && bounds.intersects(nfz.getBounds())) hit = true;
    });
    const warn = document.getElementById('nfz-warning');
    const nfzSb = document.getElementById('sb-nfz');
    if (hit) {
      warn.classList.remove('hidden');
      nfzSb.textContent = 'NFZ: ⚠ INTERSECT';
      nfzSb.className = 'danger';
      Alerts.add('NFZ INTERSECTION', 'AOI overlaps restricted airspace zone', 'danger');
    } else {
      warn.classList.add('hidden');
      nfzSb.textContent = 'NFZ: CLEAR';
      nfzSb.className = 'clear';
    }
  },

  addSimulatedNFZones() {
    // Airport circle NFZs near map center
    const nfzData = [
      { lat: -1.316, lon: 36.827, radius: 5000, name: 'JKIA Airport Exclusion Zone' },
      { lat: -1.172, lon: 36.980, radius: 3000, name: 'Wilson Airport NFZ' },
      { lat: -1.520, lon: 36.890, radius: 2000, name: 'Military Restricted Airspace' },
    ];
    nfzData.forEach(z => {
      const circle = L.circle([z.lat, z.lon], {
        radius: z.radius,
        color: '#ff2244',
        fillColor: '#ff2244',
        fillOpacity: 0.05,
        weight: 1.5,
        dashArray: '6,4'
      }).bindPopup(`<b style="color:#ff2244">⛔ ${z.name}</b><br>Radius: ${(z.radius/1000).toFixed(1)} km<br><span style="color:#ff9500">NO-FLY ZONE</span>`);
      this.nfzLayers.push(circle);
    });
  },

  toggleNFZLayers(show) {
    this.nfzLayers.forEach(l => {
      if (show) l.addTo(App.map); else App.map.removeLayer(l);
    });
  },

  renderBasemapControls() {
    const container = document.getElementById('basemap-controls');
    if (!container) return;
    container.innerHTML = '';
    Object.keys(App.baseLayers).forEach(name => {
      const item = document.createElement('div');
      item.className = 'layer-item' + (name === 'Dark' ? ' active' : '');
      item.dataset.layer = name;
      item.innerHTML = `
        <div class="layer-toggle"></div>
        <span class="layer-name">${name}</span>`;
      item.addEventListener('click', () => {
        Object.keys(App.baseLayers).forEach(k => App.map.removeLayer(App.baseLayers[k]));
        App.baseLayers[name].addTo(App.map);
        container.querySelectorAll('.layer-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');
        Status.set(`Base map: ${name}`);
      });
      container.appendChild(item);
    });
  },

  addDroneMarker(drone, lat, lon) {
    if (this.droneMarkers[drone.id]) {
      this.droneMarkers[drone.id].setLatLng([lat, lon]);
      return;
    }
    const icon = L.divIcon({
      className: '',
      html: `<div style="
        width:28px;height:28px;
        background:rgba(0,212,255,0.15);
        border:2px solid #00d4ff;
        border-radius:50%;
        display:flex;align-items:center;justify-content:center;
        font-size:14px;color:#00d4ff;
        box-shadow:0 0 12px rgba(0,212,255,0.5);
        animation:none
      ">✈</div>`,
      iconSize: [28,28], iconAnchor: [14,14]
    });
    const marker = L.marker([lat, lon], { icon })
      .bindPopup(`<div style="font-family:'JetBrains Mono',monospace;font-size:11px">
        <b style="color:#00d4ff">${drone.name}</b><br>
        Model: ${drone.model}<br>
        Status: <span style="color:#00ff88">${drone.status}</span><br>
        Battery: ${drone.battery_pct || '--'}%
      </div>`)
      .addTo(App.map);
    this.droneMarkers[drone.id] = marker;
  },

  updateDronePosition(droneId, lat, lon) {
    const m = this.droneMarkers[droneId];
    if (m) m.setLatLng([lat, lon]);
  },

  clearSurveyGrid() {
    if (App.surveyLayer) { App.map.removeLayer(App.surveyLayer); App.surveyLayer = null; }
    if (App.waypointLayer) { App.map.removeLayer(App.waypointLayer); App.waypointLayer = null; }
    this.waypointMarkers.forEach(m => App.map.removeLayer(m));
    this.waypointMarkers = [];
    document.getElementById('survey-results').classList.add('hidden');
  },

  drawSurveyGrid(lines, waypoints) {
    this.clearSurveyGrid();
    const gridGroup = L.layerGroup();
    lines.forEach((line, i) => {
      const color = i === 0 ? '#00ffcc' : '#00d4ff';
      L.polyline(line, {
        color,
        weight: 1.5,
        opacity: 0.8,
        className: 'flight-line'
      }).addTo(gridGroup);
    });
    // Connect lines (transit legs)
    for (let i = 0; i < lines.length - 1; i++) {
      const from = lines[i][lines[i].length-1];
      const to = lines[i+1][0];
      L.polyline([from, to], { color: '#0080ff', weight: 1, opacity: 0.4, dashArray: '4,4' }).addTo(gridGroup);
    }
    // Start/end markers
    if (waypoints.length > 0) {
      const startIcon = L.divIcon({ className: '', html: '<div style="width:10px;height:10px;background:#00ff88;border-radius:50%;border:2px solid #00ff88;box-shadow:0 0 8px #00ff88"></div>', iconSize:[10,10], iconAnchor:[5,5] });
      const endIcon = L.divIcon({ className: '', html: '<div style="width:10px;height:10px;background:#ff2244;border-radius:50%;border:2px solid #ff2244;box-shadow:0 0 8px #ff2244"></div>', iconSize:[10,10], iconAnchor:[5,5] });
      L.marker(waypoints[0], { icon: startIcon }).bindPopup('<b>MISSION START</b>').addTo(gridGroup);
      L.marker(waypoints[waypoints.length-1], { icon: endIcon }).bindPopup('<b>MISSION END</b>').addTo(gridGroup);
    }
    App.surveyLayer = gridGroup;
    gridGroup.addTo(App.map);
  }
};

// ════════════════════════════════════════════════════════════
// SURVEY ENGINE
// ════════════════════════════════════════════════════════════
const SurveyEngine = {
  calculate() {
    if (!App.currentAOI) {
      Status.log('Draw an AOI first before generating survey grid', 'warn');
      return null;
    }
    const altitude    = parseFloat(document.getElementById('sur-altitude').value) || 120;
    const sideOverlap = parseFloat(document.getElementById('sur-side-overlap').value) || 70;
    const fwdOverlap  = parseFloat(document.getElementById('sur-fwd-overlap').value) || 80;
    const focalLength = parseFloat(document.getElementById('sur-focal').value) || 24;
    const speed       = parseFloat(document.getElementById('sur-speed').value) || 8;
    const cameraKey   = document.getElementById('sur-camera').value;
    const camera      = CAMERA_PROFILES[cameraKey] || CAMERA_PROFILES.phantom4pro;

    // Footprint
    const footW = (camera.sensorW * altitude) / focalLength;  // meters
    const footH = (camera.sensorH * altitude) / focalLength;  // meters

    // GSD
    const gsd = (camera.sensorW * altitude * 100) / (focalLength * camera.imgW);  // cm/px

    // Spacing
    const lineSpacing = footW * (1 - sideOverlap/100);   // meters between lines
    const photoSpacing = footH * (1 - fwdOverlap/100);  // meters between photos

    // Get polygon bounding box
    let bounds, latlngs;
    if (App.currentAOI instanceof L.Circle) {
      bounds = App.currentAOI.getBounds();
      latlngs = this._circleToPoly(App.currentAOI);
    } else {
      latlngs = App.currentAOI.getLatLngs()[0];
      bounds = App.currentAOI.getBounds();
    }

    const south = bounds.getSouth();
    const north = bounds.getNorth();
    const west  = bounds.getWest();
    const east  = bounds.getEast();
    const centerLat = (south + north) / 2;

    const lineSpacingDeg = metersToDegreesLat(lineSpacing);
    const photoSpacingDeg = metersToDegrees(photoSpacing, centerLat);

    const lines = [];
    const allWaypoints = [];

    let y = south + lineSpacingDeg * 0.5;
    let dir = 1;

    while (y <= north) {
      const intersections = this._scanlineIntersect(y, latlngs, west, east);
      if (intersections.length >= 2) {
        intersections.sort((a,b) => a[1]-b[1]);
        const xStart = intersections[0][1];
        const xEnd   = intersections[intersections.length-1][1];
        const p1 = dir > 0 ? [y, xStart] : [y, xEnd];
        const p2 = dir > 0 ? [y, xEnd]   : [y, xStart];
        lines.push([p1, p2]);
        allWaypoints.push(p1, p2);
      }
      y += lineSpacingDeg;
      dir *= -1;
    }

    if (lines.length === 0) {
      Status.log('AOI too small for current parameters — reduce overlap or increase altitude', 'warn');
      return null;
    }

    // Total distance
    let totalDist = 0;
    lines.forEach(l => {
      totalDist += haversineDistance(l[0][0], l[0][1], l[1][0], l[1][1]);
    });
    for (let i = 0; i < lines.length-1; i++) {
      totalDist += haversineDistance(
        lines[i][lines[i].length-1][0], lines[i][lines[i].length-1][1],
        lines[i+1][0][0], lines[i+1][0][1]
      );
    }

    // Area
    const areaSqM = polygonAreaSqMeters(latlngs.map ? latlngs : latlngs.map(p => ({lat:p[0], lng:p[1]})));
    const areaHa = areaSqM / 10000;

    // Images
    const imageCount = Math.max(1, Math.ceil(areaSqM / (lineSpacing * photoSpacing)));

    // Flight time
    const flightTimeSec = totalDist / speed;
    const flightTimeMin = flightTimeSec / 60;

    return {
      lines,
      waypoints: allWaypoints,
      totalDistance: totalDist,
      area: areaHa,
      imageCount,
      flightTime: flightTimeMin,
      gsd,
      footprintWidth: footW,
      footprintHeight: footH,
      lineCount: lines.length
    };
  },

  _circleToPoly(circle) {
    const c = circle.getLatLng();
    const r = circle.getRadius();
    const pts = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * 2 * Math.PI;
      pts.push({
        lat: c.lat + (r / 111320) * Math.cos(a),
        lng: c.lng + (r / (111320 * Math.cos(c.lat*Math.PI/180))) * Math.sin(a)
      });
    }
    return pts;
  },

  _scanlineIntersect(y, poly, west, east) {
    // Ray casting for scanline/polygon intersection
    const intersections = [];
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const j = (i+1) % n;
      const yi = poly[i].lat || poly[i][0];
      const yj = poly[j].lat || poly[j][0];
      const xi = poly[i].lng || poly[i][1];
      const xj = poly[j].lng || poly[j][1];
      if ((yi <= y && yj > y) || (yj <= y && yi > y)) {
        const x = xi + (y - yi) * (xj - xi) / (yj - yi);
        if (x >= west && x <= east) {
          intersections.push([y, x]);
        }
      }
    }
    return intersections;
  }
};

// ════════════════════════════════════════════════════════════
// FLEET MANAGER
// ════════════════════════════════════════════════════════════
const FleetManager = {
  render() {
    const list = document.getElementById('fleet-list');
    const search = (document.getElementById('fleet-search').value || '').toLowerCase();
    if (!list) return;
    list.innerHTML = '';

    const filtered = App.drones.filter(d =>
      d.name.toLowerCase().includes(search) ||
      d.model.toLowerCase().includes(search) ||
      d.manufacturer.toLowerCase().includes(search)
    );

    if (filtered.length === 0) {
      list.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-muted);font-family:var(--font-data);font-size:11px">No drones found</div>';
      return;
    }

    filtered.forEach(drone => {
      const el = document.createElement('div');
      el.className = 'drone-card' + (drone.id === App.activeDroneId ? ' active-drone' : '');
      el.innerHTML = `
        <div class="dc-header">
          <span class="dc-name">✈ ${drone.name}</span>
          <span class="dc-status status-${drone.status}">${drone.status.toUpperCase()}</span>
        </div>
        <div class="dc-meta">
          <span><i class="fa fa-helicopter"></i> ${drone.manufacturer} ${drone.model}</span>
          <span><i class="fa fa-clock"></i> ${drone.max_flight_time}min</span>
          ${drone.rtk ? '<span style="color:var(--accent-ok)"><i class="fa fa-satellite-dish"></i> RTK</span>' : ''}
        </div>`;
      el.addEventListener('click', () => this.openProfile(drone.id));
      list.appendChild(el);
    });

    // Update fleet badge
    const active = App.drones.filter(d => d.status === 'active').length;
    const badge = document.getElementById('fleet-badge');
    if (badge) {
      badge.textContent = `${App.drones.length} (${active} ACTIVE)`;
      badge.className = active > 0 ? 'badge badge-ok' : 'badge badge-warn';
    }

    // Update telemetry selector
    const sel = document.getElementById('telem-drone-sel');
    if (sel) {
      const cur = sel.value;
      sel.innerHTML = '<option value="">— Select Drone —</option>';
      App.drones.forEach(d => {
        const opt = document.createElement('option');
        opt.value = d.id;
        opt.textContent = `${d.name} (${d.status})`;
        if (d.id === cur) opt.selected = true;
        sel.appendChild(opt);
      });
    }

    // Mission drone dropdown
    const mfDrone = document.getElementById('mf-drone');
    if (mfDrone) {
      mfDrone.innerHTML = App.drones.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
    }
  },

  renderBatteries() {
    const list = document.getElementById('battery-list');
    if (!list) return;
    list.innerHTML = '';
    App.batteries.forEach(bat => {
      const pct = bat.health_pct;
      const color = pct > 70 ? '#00ff88' : pct > 40 ? '#ff9500' : '#ff2244';
      const cycleWarn = bat.charge_cycles > bat.max_cycles * 0.9;
      const el = document.createElement('div');
      el.className = 'battery-card';
      el.innerHTML = `
        <span class="bat-id">${bat.id}</span>
        <div class="bat-bar-wrap"><div class="bat-bar" style="width:${pct}%;background:${color}"></div></div>
        <span class="bat-pct" style="color:${color}">${pct}%</span>
        <span class="bat-cycles" style="color:${cycleWarn?'var(--accent-warn)':'var(--text-muted)'}">${bat.charge_cycles}/${bat.max_cycles}c</span>`;
      list.appendChild(el);
    });
  },

  openProfile(id) {
    const drone = App.drones.find(d => d.id === id);
    if (!drone) return;
    const modal = document.getElementById('modal-drone');
    const title = document.getElementById('modal-drone-title');
    const body  = document.getElementById('modal-drone-body');
    if (!modal || !title || !body) return;
    title.textContent = `DRONE PROFILE — ${drone.name}`;

    const faults = App.faults.filter(f => f.drone_id === id);
    const repairHistory = drone.repair_history || [];
    const componentStatus = drone.components || {};

    body.innerHTML = `
      <div class="drone-profile">
        <div class="dp-section">
          <h4>IDENTIFICATION</h4>
          <div class="dp-row"><span class="dp-key">Name</span><span class="dp-val highlight">${drone.name}</span></div>
          <div class="dp-row"><span class="dp-key">Manufacturer</span><span class="dp-val">${drone.manufacturer}</span></div>
          <div class="dp-row"><span class="dp-key">Model</span><span class="dp-val">${drone.model}</span></div>
          <div class="dp-row"><span class="dp-key">Serial No.</span><span class="dp-val">${drone.serial}</span></div>
          <div class="dp-row"><span class="dp-key">Firmware</span><span class="dp-val">${drone.firmware}</span></div>
          <div class="dp-row"><span class="dp-key">Status</span><span class="dp-val" style="color:${statusColor(drone.status)}">${drone.status.toUpperCase()}</span></div>
        </div>
        <div class="dp-section">
          <h4>PERFORMANCE</h4>
          <div class="dp-row"><span class="dp-key">Max Flight Time</span><span class="dp-val highlight">${drone.max_flight_time} min</span></div>
          <div class="dp-row"><span class="dp-key">Max Payload</span><span class="dp-val">${drone.payload_capacity} kg</span></div>
          <div class="dp-row"><span class="dp-key">Battery</span><span class="dp-val">${drone.battery_type}</span></div>
          <div class="dp-row"><span class="dp-key">RTK</span><span class="dp-val" style="color:${drone.rtk?'var(--accent-ok)':'var(--text-muted)'}">${drone.rtk ? 'YES' : 'NO'}</span></div>
          <div class="dp-row"><span class="dp-key">Total Flights</span><span class="dp-val">${drone.total_flights || 0}</span></div>
          <div class="dp-row"><span class="dp-key">Total Hours</span><span class="dp-val">${drone.total_hours || 0}h</span></div>
        </div>
        <div class="dp-section dp-full">
          <h4>SUBSYSTEM STATUS</h4>
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px">
            ${Object.entries(componentStatus).map(([k,v]) => `
              <div style="background:var(--bg-card);border:1px solid var(--border);border-radius:4px;padding:8px;text-align:center">
                <div style="font-family:var(--font-hud);font-size:8px;color:var(--text-muted);margin-bottom:4px">${k.toUpperCase()}</div>
                <div style="font-family:var(--font-data);font-size:11px;color:${v==='OK'?'var(--accent-ok)':v==='WARN'?'var(--accent-warn)':'var(--accent-danger)'}">${v}</div>
              </div>`).join('')}
          </div>
        </div>
        <div class="dp-section dp-full">
          <h4>FAULT LOG (${faults.length})</h4>
          ${faults.length === 0 ? '<div style="color:var(--accent-ok);font-family:var(--font-data);font-size:11px">No active faults</div>' :
            faults.map(f => `
              <div class="fault-card">
                <div class="fc-header">
                  <span class="fc-drone">${f.system} — ${f.component}</span>
                  <span class="fc-severity sev-${f.severity}">${f.severity.toUpperCase()}</span>
                </div>
                <div class="fc-desc">${f.description}</div>
                <div class="fc-date">${f.date}</div>
              </div>`).join('')}
        </div>
        <div class="dp-section dp-full">
          <h4>REPAIR HISTORY (${repairHistory.length})</h4>
          ${repairHistory.length === 0 ? '<div style="color:var(--text-muted);font-family:var(--font-data);font-size:11px">No repair records</div>' :
            repairHistory.map(r => `
              <div class="repair-entry">
                <div class="re-header">
                  <span class="re-type">${r.type}</span>
                  <span class="re-date">${r.date}</span>
                </div>
                <div class="re-desc">${r.description}</div>
                <div class="re-parts">Parts: ${r.parts_replaced || 'None'} — Technician: ${r.technician}</div>
              </div>`).join('')}
        </div>
        <div class="dp-section dp-full" style="text-align:right">
          <button class="action-btn btn-primary" style="display:inline-flex;width:auto;padding:8px 20px" onclick="TelemetryEngine.activateDrone('${id}');document.getElementById('modal-drone').classList.add('hidden')">
            <i class="fa fa-satellite-dish"></i>&nbsp;ACTIVATE TELEMETRY
          </button>
        </div>
      </div>`;

    modal.classList.remove('hidden');
  },

  addDrone(data) {
    const drone = {
      id: generateID('DRN'),
      name: data.name,
      manufacturer: data.manufacturer,
      model: data.model,
      serial: data.serial,
      firmware: data.firmware || 'v1.0.0',
      max_flight_time: parseInt(data.max_flight_time) || 30,
      payload_capacity: parseFloat(data.payload_capacity) || 0.5,
      battery_type: data.battery_type || 'LiPo',
      rtk: data.rtk || false,
      status: 'ready',
      total_flights: 0,
      total_hours: 0,
      components: { Motors: 'OK', ESC: 'OK', IMU: 'OK', GPS: 'OK', Camera: 'OK', FC: 'OK' },
      repair_history: []
    };
    App.drones.push(drone);
    this.render();
    Status.log(`Drone ${drone.name} added to fleet`, 'ok');
    Alerts.add('DRONE ADDED', `${drone.name} (${drone.model}) registered in fleet`, 'ok');
  }
};

// ════════════════════════════════════════════════════════════
// MISSION MANAGER
// ════════════════════════════════════════════════════════════
const MissionManager = {
  render() {
    const list = document.getElementById('mission-list');
    if (!list) return;
    list.innerHTML = '';
    const filter = App.missionFilter;
    const filtered = App.missions.filter(m => filter === 'all' || m.status === filter);

    if (filtered.length === 0) {
      list.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-muted);font-family:var(--font-data);font-size:11px">No missions found</div>';
      return;
    }

    filtered.forEach(m => {
      const drone = App.drones.find(d => d.id === m.drone_id);
      const el = document.createElement('div');
      el.className = 'mission-card';
      el.innerHTML = `
        <div class="mc-header">
          <span class="mc-id">${m.id}</span>
          <span class="mc-status ${missionStatusClass(m.status)}">${m.status.toUpperCase()}</span>
        </div>
        <div class="mc-meta">
          <div>
            <span><i class="fa fa-calendar"></i> ${m.date}</span>
            <span><i class="fa fa-helicopter"></i> ${drone ? drone.name : m.drone_id}</span>
            <span><i class="fa fa-user"></i> ${m.pilot}</span>
          </div>
          <div>
            <span><i class="fa fa-map-marker-alt"></i> ${m.area}</span>
            <span><i class="fa fa-camera"></i> ${m.images} imgs</span>
          </div>
        </div>`;
      el.addEventListener('click', () => this.openMission(m));
      list.appendChild(el);
    });

    this.updateAnalytics();
  },

  openMission(m) {
    const modal = document.getElementById('modal-mission');
    const title = document.getElementById('modal-mission-title');
    if (!modal || !title) return;
    title.textContent = `MISSION — ${m.id}`;
    document.getElementById('mf-id').value = m.id;
    document.getElementById('mf-date').value = m.date;
    document.getElementById('mf-drone').value = m.drone_id;
    document.getElementById('mf-pilot').value = m.pilot;
    document.getElementById('mf-area').value = m.area;
    document.getElementById('mf-status').value = m.status;
    document.getElementById('mf-images').value = m.images;
    document.getElementById('mf-notes').value = m.notes || '';
    modal._editId = m.id;
    modal.classList.remove('hidden');
  },

  saveMission(data) {
    const modal = document.getElementById('modal-mission');
    const editId = modal ? modal._editId : null;
    if (editId) {
      const i = App.missions.findIndex(m => m.id === editId);
      if (i !== -1) {
        App.missions[i] = { ...App.missions[i], ...data };
        Status.log(`Mission ${data.id} updated`, 'ok');
      }
      modal._editId = null;
    } else {
      const mission = { id: data.id || generateID('MSN'), ...data };
      App.missions.unshift(mission);
      Status.log(`Mission ${mission.id} created`, 'ok');
      Alerts.add('MISSION CREATED', `${mission.id} — ${mission.area}`, 'info');
    }
    this.render();
  },

  updateAnalytics() {
    document.getElementById('st-missions').textContent = App.missions.length;
    const totalHours = App.missions.reduce((s, m) => s + (m.flight_duration || 0), 0);
    document.getElementById('st-hours').textContent = totalHours.toFixed(1) + 'h';
    const totalImages = App.missions.reduce((s, m) => s + (m.images || 0), 0);
    document.getElementById('st-images').textContent = totalImages.toLocaleString();
    const totalArea = App.missions.reduce((s, m) => s + (m.coverage_ha || 0), 0);
    document.getElementById('st-area').textContent = totalArea.toFixed(1) + ' km²';

    // Simple status chart using canvas
    this.drawStatusChart();

    // Fleet utilization
    this.drawUtilBars();
  },

  drawStatusChart() {
    const canvas = document.getElementById('status-chart');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0,0,w,h);

    const counts = { planned: 0, active: 0, completed: 0, aborted: 0 };
    App.missions.forEach(m => { counts[m.status] = (counts[m.status] || 0) + 1; });
    const total = Object.values(counts).reduce((a,b)=>a+b,0) || 1;

    const colors = { planned: '#0080ff', active: '#00d4ff', completed: '#00ff88', aborted: '#ff2244' };
    const labels = Object.keys(counts);
    const barW = (w - 20) / labels.length;
    const maxH = h - 24;

    labels.forEach((k, i) => {
      const val = counts[k];
      const bh = (val / total) * maxH;
      const x = 10 + i * barW + 4;
      const y = h - 20 - bh;

      ctx.fillStyle = colors[k] + '33';
      ctx.strokeStyle = colors[k];
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.rect(x, y, barW - 8, bh);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = colors[k];
      ctx.font = '8px "Orbitron"';
      ctx.textAlign = 'center';
      ctx.fillText(val, x + (barW-8)/2, y - 3);

      ctx.fillStyle = 'rgba(106,138,168,0.8)';
      ctx.font = '7px "JetBrains Mono"';
      ctx.fillText(k.slice(0,4).toUpperCase(), x + (barW-8)/2, h - 5);
    });
  },

  drawUtilBars() {
    const container = document.getElementById('fleet-util-bars');
    if (!container) return;
    container.innerHTML = '';
    App.drones.slice(0, 6).forEach(d => {
      const flightCount = App.missions.filter(m => m.drone_id === d.id).length;
      const pct = Math.min(100, (flightCount / Math.max(1, App.missions.length)) * 100 * App.drones.length);
      const el = document.createElement('div');
      el.className = 'util-bar-item';
      el.innerHTML = `
        <span class="util-drone-name">${d.name}</span>
        <div class="util-bar-wrap"><div class="util-bar-fill" style="width:${pct.toFixed(0)}%"></div></div>
        <span class="util-pct">${pct.toFixed(0)}%</span>`;
      container.appendChild(el);
    });
  }
};

// ════════════════════════════════════════════════════════════
// MAINTENANCE MANAGER
// ════════════════════════════════════════════════════════════
const MaintenanceManager = {
  render() {
    this.renderAlerts();
    this.renderFaults();
    this.renderDiagnostics();
  },

  renderAlerts() {
    const container = document.getElementById('maint-alerts');
    if (!container) return;
    container.innerHTML = '';

    const alerts = [];

    // Battery cycle alerts
    App.batteries.forEach(bat => {
      if (bat.charge_cycles > bat.max_cycles * 0.9) {
        alerts.push({ type: 'warn', msg: `${bat.id}: ${bat.charge_cycles}/${bat.max_cycles} cycles — Replace soon` });
      }
      if (bat.health_pct < 70) {
        alerts.push({ type: 'danger', msg: `${bat.id}: Battery health ${bat.health_pct}% — Critical` });
      }
    });

    // Drone maintenance alerts
    App.drones.forEach(d => {
      if (d.status === 'maintenance') {
        alerts.push({ type: 'warn', msg: `${d.name}: Requires maintenance attention` });
      }
      if (d.components) {
        Object.entries(d.components).forEach(([k,v]) => {
          if (v === 'FAULT') alerts.push({ type: 'danger', msg: `${d.name} — ${k}: FAULT DETECTED` });
          if (v === 'WARN')  alerts.push({ type: 'warn', msg: `${d.name} — ${k}: Degraded performance` });
        });
      }
    });

    if (alerts.length === 0) {
      container.innerHTML = '<div class="maint-alert info"><i class="fa fa-check-circle"></i> All systems nominal</div>';
      return;
    }

    alerts.slice(0, 5).forEach(a => {
      const el = document.createElement('div');
      el.className = `maint-alert ${a.type}`;
      el.innerHTML = `<i class="fa fa-${a.type === 'danger' ? 'times-circle' : 'exclamation-triangle'}"></i> ${a.msg}`;
      container.appendChild(el);
    });
  },

  renderFaults() {
    const list = document.getElementById('fault-list');
    if (!list) return;
    list.innerHTML = '';
    if (App.faults.length === 0) {
      list.innerHTML = '<div style="padding:12px;color:var(--text-muted);font-family:var(--font-data);font-size:11px;text-align:center">No fault records</div>';
      return;
    }
    App.faults.forEach(f => {
      const drone = App.drones.find(d => d.id === f.drone_id);
      const el = document.createElement('div');
      el.className = 'fault-card';
      el.innerHTML = `
        <div class="fc-header">
          <span class="fc-drone">${drone ? drone.name : f.drone_id} — ${f.system}</span>
          <span class="fc-severity sev-${f.severity}">${f.severity.toUpperCase()}</span>
        </div>
        <div class="fc-desc">${f.description}</div>
        <div class="fc-date">${f.date} | ${f.component}</div>`;
      list.appendChild(el);
    });
  },

  renderDiagnostics() {
    const list = document.getElementById('diag-list');
    if (!list) return;
    list.innerHTML = '';
    App.maintenanceTemplates.forEach(t => {
      const el = document.createElement('div');
      el.className = 'diag-card';
      el.innerHTML = `
        <div class="diag-title"><i class="fa fa-cogs"></i> ${t.name}</div>
        <div class="diag-steps">${t.steps.join(' → ')}</div>`;
      el.addEventListener('click', () => this.runDiagnostic(t));
      list.appendChild(el);
    });
  },

  runDiagnostic(template) {
    Status.log(`Running diagnostic: ${template.name}`, 'info');
    Alerts.add('DIAGNOSTIC STARTED', `${template.name} — ${template.steps.length} steps`, 'info');
    let step = 0;
    const interval = setInterval(() => {
      if (step < template.steps.length) {
        Status.log(`[DIAG] ${template.steps[step]}`, 'info');
        step++;
      } else {
        clearInterval(interval);
        Status.log(`Diagnostic complete: ${template.name}`, 'ok');
        Alerts.add('DIAGNOSTIC COMPLETE', template.name + ' — All steps passed', 'ok');
      }
    }, 1200);
  }
};

// ════════════════════════════════════════════════════════════
// TELEMETRY ENGINE
// ════════════════════════════════════════════════════════════
const TelemetryEngine = {
  _state: {},
  _canvas: null,
  _ctx: null,

  init() {
    this._canvas = document.getElementById('attitude-canvas');
    if (this._canvas) this._ctx = this._canvas.getContext('2d');
  },

  activateDrone(id) {
    App.activeDroneId = id;
    const drone = App.drones.find(d => d.id === id);
    if (!drone) return;

    // Init telemetry state
    this._state = {
      lat: -1.286 + (Math.random()-0.5)*0.05,
      lon: 36.817 + (Math.random()-0.5)*0.05,
      altitude: randomBetween(50, 150),
      speed: randomBetween(3, 12),
      heading: randomBetween(0, 360),
      battery_v: randomBetween(14.4, 16.8),
      battery_pct: randomBetween(60, 95),
      signal_dbm: randomBetween(-60, -40),
      gps_sats: randomInt(10, 18),
      hdop: randomBetween(0.5, 1.2),
      roll: 0, pitch: 0,
      armed: true
    };

    // Update map marker
    MapEngine.addDroneMarker(drone, this._state.lat, this._state.lon);

    // Update drone selector
    const sel = document.getElementById('telem-drone-sel');
    if (sel) sel.value = id;

    Status.log(`Telemetry activated: ${drone.name}`, 'ok');
    Alerts.add('TELEMETRY ACTIVE', `Live data stream from ${drone.name}`, 'ok');

    // Mark drone active
    App.drones.forEach(d => d.status = d.id === id ? 'active' : d.status === 'active' ? 'ready' : d.status);
    App.drones.find(d => d.id === id).status = 'active';
    document.getElementById('sb-active-drone').textContent = drone.name + ' ACTIVE';
    FleetManager.render();
  },

  update() {
    if (!App.activeDroneId || !this._state.armed) return;
    const s = this._state;

    // Simulate flight
    const speed_ms = s.speed;
    const bearing_rad = s.heading * Math.PI / 180;
    s.lat += (speed_ms * 0.5 * Math.cos(bearing_rad)) / 111320;
    s.lon += (speed_ms * 0.5 * Math.sin(bearing_rad)) / (111320 * Math.cos(s.lat*Math.PI/180));

    // Random variation
    s.altitude  += (Math.random()-0.5) * 2;
    s.speed     += (Math.random()-0.5) * 0.5;
    s.heading   += (Math.random()-0.5) * 8;
    s.battery_v -= 0.001;
    s.battery_pct -= 0.02;
    s.signal_dbm += (Math.random()-0.5) * 3;
    s.gps_sats = clamp(s.gps_sats + (Math.random()>0.95 ? randomInt(-1,1) : 0), 6, 20);
    s.hdop += (Math.random()-0.5) * 0.05;
    s.roll = Math.sin(Date.now()/3000) * 8;
    s.pitch = Math.sin(Date.now()/4000) * 5;

    s.altitude  = clamp(s.altitude, 20, 300);
    s.speed     = clamp(s.speed, 1, 20);
    s.heading   = ((s.heading % 360) + 360) % 360;
    s.battery_v = Math.max(14.0, s.battery_v);
    s.battery_pct = Math.max(5, s.battery_pct);
    s.signal_dbm = clamp(s.signal_dbm, -85, -30);
    s.hdop = clamp(s.hdop, 0.4, 3.0);

    // Update map
    MapEngine.updateDronePosition(App.activeDroneId, s.lat, s.lon);

    // Update UI
    this.updateUI(s);

    // Alert checks
    if (s.battery_pct < 20) {
      this.triggerAlert('LOW BATTERY', `Battery at ${s.battery_pct.toFixed(0)}%`, 'danger', 'tc-battery');
    } else if (s.battery_pct < 30) {
      this.triggerAlert('BATTERY WARNING', `Battery at ${s.battery_pct.toFixed(0)}%`, 'warn', 'tc-battery');
    }
    if (s.signal_dbm < -75) {
      this.triggerAlert('WEAK SIGNAL', `${s.signal_dbm.toFixed(0)} dBm`, 'warn', 'tc-signal');
    }
    if (s.gps_sats < 8) {
      this.triggerAlert('GPS WEAK', `Only ${s.gps_sats} satellites`, 'warn', 'tc-gps');
    }
  },

  updateUI(s) {
    const set = (id, val) => { const e = document.getElementById(id); if (e) e.textContent = val; };
    const batColor = s.battery_pct < 20 ? 'var(--accent-danger)' : s.battery_pct < 30 ? 'var(--accent-warn)' : 'var(--text-primary)';

    set('tv-battery', s.battery_v.toFixed(2) + 'V');
    set('ts-battery', s.battery_pct.toFixed(0) + '%');
    document.getElementById('tv-battery').style.color = batColor;

    set('tv-altitude', s.altitude.toFixed(1) + ' m');
    set('tv-speed', s.speed.toFixed(1) + ' m/s');
    set('tv-signal', s.signal_dbm.toFixed(0) + ' dBm');
    set('tv-gps', s.gps_sats);
    set('ts-gps', 'HDOP: ' + s.hdop.toFixed(2));
    set('tv-heading', s.heading.toFixed(0) + '°');

    // Attitude canvas
    if (this._ctx) this.drawAttitude(s.roll, s.pitch);
  },

  drawAttitude(roll, pitch) {
    const ctx = this._ctx;
    const w = 160, h = 160, cx = 80, cy = 80, r = 74;

    ctx.clearRect(0,0,w,h);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(roll * Math.PI/180);

    // Sky
    ctx.beginPath();
    ctx.rect(-r, -r - pitch*2, r*2, r*2);
    ctx.fillStyle = 'rgba(0,80,160,0.4)';
    ctx.fill();

    // Ground
    ctx.beginPath();
    ctx.rect(-r, -pitch*2, r*2, r*2);
    ctx.fillStyle = 'rgba(100,60,20,0.4)';
    ctx.fill();

    // Horizon line
    ctx.beginPath();
    ctx.moveTo(-r, -pitch*2);
    ctx.lineTo(r, -pitch*2);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.restore();

    // Clip to circle
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.fill();
    ctx.restore();

    // Circle border
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI*2);
    ctx.strokeStyle = 'rgba(0,212,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Cross
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(0,212,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-30, 0); ctx.lineTo(-10, 0);
    ctx.moveTo(10, 0); ctx.lineTo(30, 0);
    ctx.moveTo(0, -10); ctx.lineTo(0, 10);
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI*2);
    ctx.fillStyle = 'rgba(0,212,255,1)';
    ctx.fill();
    ctx.restore();
  },

  triggerAlert(title, msg, type, cardId) {
    // Only log unique alerts (debounce)
    const key = title + msg;
    if (this._lastAlert === key) return;
    this._lastAlert = key;
    setTimeout(() => { this._lastAlert = null; }, 10000);

    Alerts.addEntry(`${title}: ${msg}`, type);
    const card = document.getElementById(cardId);
    if (card) {
      card.classList.remove('alert-card', 'warn-card');
      card.classList.add(type === 'danger' ? 'alert-card' : 'warn-card');
      setTimeout(() => card.classList.remove('alert-card','warn-card'), 8000);
    }
  }
};

// ════════════════════════════════════════════════════════════
// LAYER MANAGER
// ════════════════════════════════════════════════════════════
const LayerManager = {
  activeLayers: {},

  render() {
    const airspace = document.getElementById('airspace-layers');
    const operational = document.getElementById('operational-layers');
    if (!airspace || !operational) return;

    const airspaceItems = App.layersConfig.filter(l => l.group === 'airspace');
    const opItems = App.layersConfig.filter(l => l.group === 'operational');

    this._renderGroup(airspace, airspaceItems);
    this._renderGroup(operational, opItems);
  },

  _renderGroup(container, items) {
    container.innerHTML = '';
    items.forEach(layer => {
      const el = document.createElement('div');
      el.className = 'layer-item' + (layer.default ? ' active' : '');
      el.dataset.lid = layer.id;
      el.innerHTML = `
        <div class="layer-toggle"></div>
        <span class="layer-name">${layer.name}</span>
        <div class="layer-color" style="background:${layer.color}"></div>`;
      el.addEventListener('click', () => this.toggle(layer, el));
      container.appendChild(el);

      if (layer.default) {
        this.loadLayer(layer);
      }
    });
  },

  toggle(layer, el) {
    if (el.classList.contains('active')) {
      el.classList.remove('active');
      this.removeLayer(layer);
    } else {
      el.classList.add('active');
      this.loadLayer(layer);
    }
  },

  loadLayer(layer) {
    if (this.activeLayers[layer.id]) return;

    // For NFZ layers, use simulated data
    if (layer.id === 'nfz') {
      MapEngine.toggleNFZLayers(true);
      return;
    }

    // Try to load GeoJSON
    if (layer.url) {
      fetch(layer.url)
        .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
        .then(data => {
          const l = L.geoJSON(data, {
            style: { color: layer.color, weight: 1.5, fillOpacity: 0.1 },
            onEachFeature: (f, layer) => {
              if (f.properties && f.properties.name) {
                layer.bindPopup(`<b>${f.properties.name}</b>`);
              }
            }
          }).addTo(App.map);
          this.activeLayers[layer.id] = l;
          Status.log(`Layer loaded: ${layer.name}`, 'ok');
        })
        .catch(() => {
          // Graceful fail — show placeholder markers
          this.addPlaceholderLayer(layer);
          Status.log(`Layer ${layer.name}: using simulated data`, 'warn');
        });
    } else {
      this.addPlaceholderLayer(layer);
    }
  },

  addPlaceholderLayer(layer) {
    // Simulate some features around Nairobi
    const group = L.layerGroup();
    const base = { lat: -1.286, lon: 36.817 };
    for (let i = 0; i < 4; i++) {
      const lat = base.lat + (Math.random()-0.5) * 0.3;
      const lon = base.lon + (Math.random()-0.5) * 0.3;
      L.circle([lat, lon], {
        radius: 500 + Math.random()*2000,
        color: layer.color, fillColor: layer.color, fillOpacity: 0.08, weight: 1
      }).bindPopup(`<b style="color:${layer.color}">${layer.name} Feature</b>`).addTo(group);
    }
    group.addTo(App.map);
    this.activeLayers[layer.id] = group;
  },

  removeLayer(layer) {
    if (layer.id === 'nfz') { MapEngine.toggleNFZLayers(false); return; }
    if (this.activeLayers[layer.id]) {
      App.map.removeLayer(this.activeLayers[layer.id]);
      delete this.activeLayers[layer.id];
    }
  }
};

// ════════════════════════════════════════════════════════════
// PIPELINE MANAGER
// ════════════════════════════════════════════════════════════
const PipelineManager = {
  stages: ['RAW IMG', 'STITCH', 'ORTHO', 'DSM', 'PT CLOUD', 'FINAL'],

  render() {
    const container = document.getElementById('pipeline-jobs');
    if (!container) return;
    container.innerHTML = '';
    if (App.pipelineJobs.length === 0) {
      container.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-muted);font-family:var(--font-data);font-size:11px">No pipeline jobs</div>';
      return;
    }
    App.pipelineJobs.forEach(job => {
      const el = document.createElement('div');
      el.className = 'pipeline-job';
      const stageHTML = this.stages.map((s, i) => {
        const cls = i < job.currentStage ? 'done' : i === job.currentStage ? 'active' : 'pending';
        return `<div class="stage-item ${cls}">${s}</div>`;
      }).join('');
      const pct = Math.round((job.currentStage / (this.stages.length - 1)) * 100);
      const statusCls = job.status === 'processing' ? 'processing' : job.status === 'complete' ? 'complete' : 'queued';

      el.innerHTML = `
        <div class="pj-header">
          <span class="pj-name">${job.name}</span>
          <span class="pj-status-badge ${statusCls}">${job.status.toUpperCase()}</span>
        </div>
        <div class="pipeline-stages">${stageHTML}</div>
        <div class="pj-progress">
          <div class="pj-progress-bar"><div class="pj-progress-fill" style="width:${pct}%"></div></div>
          <div class="pj-pct">${pct}% — ${job.images || 0} images — ${job.size || '0'} GB</div>
        </div>`;
      container.appendChild(el);
    });
  },

  addJob(name, images, size) {
    const job = {
      id: generateID('JOB'),
      name,
      images,
      size,
      status: 'processing',
      currentStage: 0
    };
    App.pipelineJobs.unshift(job);
    this.render();
    this.progressJob(job);
    Status.log(`Pipeline job started: ${name}`, 'info');
  },

  progressJob(job) {
    const interval = setInterval(() => {
      if (job.currentStage < this.stages.length - 1) {
        job.currentStage++;
        this.render();
        Status.log(`[PIPELINE] ${job.name}: ${this.stages[job.currentStage]}`, 'info');
      } else {
        job.status = 'complete';
        this.render();
        Alerts.add('PIPELINE COMPLETE', `${job.name} — ${job.images} images processed`, 'ok');
        clearInterval(interval);
      }
    }, 3000 + Math.random() * 2000);
  }
};

// ════════════════════════════════════════════════════════════
// EXPORT ENGINE
// ════════════════════════════════════════════════════════════
const ExportEngine = {
  toGeoJSON() {
    const features = [];
    // AOI
    if (App.drawnItems) {
      App.drawnItems.eachLayer(layer => {
        try {
          features.push(layer.toGeoJSON());
        } catch(e) {}
      });
    }
    const geojson = { type: 'FeatureCollection', features };
    this.download(JSON.stringify(geojson, null, 2), 'uoeis_survey.geojson', 'application/json');
    Status.log('GeoJSON exported — Compatible with QGIS/ArcGIS', 'ok');
  },

  toKML() {
    let placemarks = '';
    if (App.drawnItems) {
      App.drawnItems.eachLayer(layer => {
        if (layer.getLatLngs) {
          const lls = layer.getLatLngs()[0] || layer.getLatLngs();
          const coords = lls.map(p => `${p.lng},${p.lat},0`).join(' ');
          placemarks += `<Placemark><name>AOI</name><Polygon><outerBoundaryIs><LinearRing><coordinates>${coords}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>`;
        }
      });
    }
    const kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
<Document><name>UOEIS Export</name>${placemarks}</Document>
</kml>`;
    this.download(kml, 'uoeis_survey.kml', 'application/vnd.google-earth.kml+xml');
    Status.log('KML exported — Compatible with Google Earth/ArcGIS', 'ok');
  },

  toMissionsCSV() {
    const headers = ['Mission ID','Date','Drone','Pilot','Area','Status','Images','Duration'];
    const rows = App.missions.map(m => {
      const drone = App.drones.find(d => d.id === m.drone_id);
      return [m.id, m.date, drone ? drone.name : m.drone_id, m.pilot, m.area, m.status, m.images, m.flight_duration || 0];
    });
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    this.download(csv, 'uoeis_missions.csv', 'text/csv');
    Status.log('Mission CSV exported', 'ok');
  },

  toFleetCSV() {
    const headers = ['ID','Name','Manufacturer','Model','Serial','Status','Max Flight Time','Payload','RTK','Firmware','Total Flights','Total Hours'];
    const rows = App.drones.map(d => [d.id, d.name, d.manufacturer, d.model, d.serial, d.status, d.max_flight_time, d.payload_capacity, d.rtk ? 'YES' : 'NO', d.firmware, d.total_flights, d.total_hours]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    this.download(csv, 'uoeis_fleet.csv', 'text/csv');
    Status.log('Fleet CSV exported', 'ok');
  },

  toMaintenanceCSV() {
    const headers = ['Drone ID','System','Component','Severity','Description','Date'];
    const rows = App.faults.map(f => [f.drone_id, f.system, f.component, f.severity, f.description, f.date]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    this.download(csv, 'uoeis_maintenance.csv', 'text/csv');
    Status.log('Maintenance CSV exported', 'ok');
  },

  toWaypointsCSV() {
    // Export any drawn waypoints
    const headers = ['WP_ID','Latitude','Longitude','Altitude'];
    const rows = [];
    if (App.drawnItems) {
      let i = 1;
      App.drawnItems.eachLayer(layer => {
        if (layer.getLatLngs) {
          const lls = layer.getLatLngs()[0] || layer.getLatLngs();
          lls.forEach(p => {
            rows.push([`WP${String(i).padStart(3,'0')}`, p.lat.toFixed(8), p.lng.toFixed(8), document.getElementById('sur-altitude').value || 120]);
            i++;
          });
        }
      });
    }
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    this.download(csv, 'uoeis_waypoints.csv', 'text/csv');
    Status.log('Waypoints CSV exported', 'ok');
  },

  toPDFReport() {
    const content = `UOEIS MISSION REPORT
Generated: ${new Date().toISOString()}

FLEET SUMMARY
=============
Total Drones: ${App.drones.length}
Active: ${App.drones.filter(d=>d.status==='active').length}
In Maintenance: ${App.drones.filter(d=>d.status==='maintenance').length}

MISSION SUMMARY
===============
Total Missions: ${App.missions.length}
Completed: ${App.missions.filter(m=>m.status==='completed').length}
Active: ${App.missions.filter(m=>m.status==='active').length}
Planned: ${App.missions.filter(m=>m.status==='planned').length}
Aborted: ${App.missions.filter(m=>m.status==='aborted').length}

MISSIONS
========
${App.missions.map(m => {
  const d = App.drones.find(x=>x.id===m.drone_id);
  return `${m.id} | ${m.date} | ${d?d.name:m.drone_id} | ${m.pilot} | ${m.status.toUpperCase()} | ${m.area} | ${m.images} images`;
}).join('\n')}

FAULT LOG
=========
${App.faults.map(f=>
  `${f.drone_id} | ${f.system} | ${f.component} | ${f.severity.toUpperCase()} | ${f.description}`
).join('\n') || 'No active faults'}

EXPORT COMPATIBILITY: ArcGIS, QGIS, Mission Planner
`;
    this.download(content, 'uoeis_report.txt', 'text/plain');
    Status.log('Mission report exported', 'ok');
  },

  download(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
};

// ════════════════════════════════════════════════════════════
// CLOCK
// ════════════════════════════════════════════════════════════
function startClock() {
  const update = () => {
    const now = new Date();
    const el = document.getElementById('sys-time');
    if (el) el.textContent = fmtTime(now);
    // Update wind
    const w = document.getElementById('wind-val');
    if (w) {
      const dirs = ['N','NE','E','SE','S','SW','W','NW'];
      const windDeg = parseInt(document.getElementById('sur-wind-dir').value || 0);
      const dir = dirs[Math.round(windDeg / 45) % 8];
      w.textContent = `${dir} ${windDeg}° 12kt`;
    }
  };
  update();
  App.clockInterval = setInterval(update, 1000);
}

// ════════════════════════════════════════════════════════════
// DATA LOADER
// ════════════════════════════════════════════════════════════
const DataLoader = {
  async load() {
    const [drones, templates, layers, missions] = await Promise.all([
      this.fetchJSON('drones.json'),
      this.fetchJSON('maintenance_templates.json'),
      this.fetchJSON('layers_config.json'),
      this.fetchJSON('missions.json')
    ]);

    App.drones = drones.drones || [];
    App.batteries = drones.batteries || [];
    App.faults = drones.faults || [];
    App.maintenanceTemplates = templates.templates || [];
    App.layersConfig = layers.layers || [];
    App.missions = missions.missions || [];

    // Seed some pipeline jobs
    App.pipelineJobs = missions.pipeline_jobs || [];
  },

  async fetchJSON(url) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    } catch(e) {
      console.warn(`Failed to load ${url}:`, e.message);
      return {};
    }
  }
};

// ════════════════════════════════════════════════════════════
// EVENT HANDLERS
// ════════════════════════════════════════════════════════════
function bindEvents() {
  // Panel tabs
  document.querySelectorAll('.ptab[data-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('#left-panel .ptab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('#left-panel .tab-pane').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const pane = document.getElementById('tab-' + tab);
      if (pane) pane.classList.add('active');
    });
  });

  // Right panel tabs
  document.querySelectorAll('.ptab[data-rpanel]').forEach(btn => {
    btn.addEventListener('click', () => {
      const panel = btn.dataset.rpanel;
      document.querySelectorAll('#right-panel .ptab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('#right-panel .rpane').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const pane = document.getElementById('rpane-' + panel);
      if (pane) pane.classList.add('active');
    });
  });

  // Modal close buttons
  document.querySelectorAll('.modal-close, [data-modal]').forEach(btn => {
    btn.addEventListener('click', () => {
      const modalId = btn.dataset.modal;
      if (modalId) {
        const m = document.getElementById(modalId);
        if (m) m.classList.add('hidden');
      }
    });
  });

  // Close modals on overlay click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) overlay.classList.add('hidden');
    });
  });

  // Map toolbar
  document.getElementById('btn-zoom-in')?.addEventListener('click', () => App.map.zoomIn());
  document.getElementById('btn-zoom-out')?.addEventListener('click', () => App.map.zoomOut());
  document.getElementById('btn-locate')?.addEventListener('click', () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(pos => {
        App.map.setView([pos.coords.latitude, pos.coords.longitude], 14);
        Status.log('Located: GPS position', 'ok');
      }, () => { Status.log('Geolocation denied or unavailable', 'warn'); });
    }
  });
  document.getElementById('btn-fullscreen')?.addEventListener('click', () => {
    const mapArea = document.getElementById('map-area');
    if (!document.fullscreenElement) mapArea.requestFullscreen();
    else document.exitFullscreen();
  });

  // Draw tools
  let currentDraw = null;
  function startDraw(type) {
    if (currentDraw) { App.map.removeControl(currentDraw); currentDraw = null; }
    const handlers = {
      polygon: L.Draw.Polygon, circle: L.Draw.Circle, line: L.Draw.Polyline, rectangle: L.Draw.Rectangle
    };
    const opts = {
      polygon: { shapeOptions: { color:'#00d4ff',weight:2,fillOpacity:0.1,dashArray:'5,5' }, showArea:true },
      circle: { shapeOptions: { color:'#00ffcc',weight:2,fillOpacity:0.08 } },
      line: { shapeOptions: { color:'#0080ff',weight:2,dashArray:'5,5' } },
      rectangle: { shapeOptions: { color:'#00d4ff',weight:2,fillOpacity:0.1,dashArray:'5,5' } }
    };
    if (handlers[type]) {
      const handler = new handlers[type](App.map, opts[type] || {});
      handler.enable();
    }
  }

  document.getElementById('btn-draw-polygon')?.addEventListener('click', () => {
    document.querySelectorAll('.maptool-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('btn-draw-polygon').classList.add('active');
    startDraw('polygon');
    Status.set('Click to draw AOI polygon — double-click to finish');
  });
  document.getElementById('btn-draw-circle')?.addEventListener('click', () => {
    document.querySelectorAll('.maptool-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('btn-draw-circle').classList.add('active');
    startDraw('circle');
    Status.set('Click and drag to draw circular AOI');
  });
  document.getElementById('btn-draw-line')?.addEventListener('click', () => {
    document.querySelectorAll('.maptool-btn').forEach(b => b.classList.remove('active'));
    document.getElementById('btn-draw-line').classList.add('active');
    startDraw('line');
    Status.set('Click to draw corridor survey line');
  });
  document.getElementById('btn-clear-draw')?.addEventListener('click', () => {
    document.querySelectorAll('.maptool-btn').forEach(b => b.classList.remove('active'));
    App.drawnItems.clearLayers();
    App.currentAOI = null;
    MapEngine.clearSurveyGrid();
    document.getElementById('sb-aoi').textContent = 'AOI: NONE';
    document.getElementById('nfz-warning').classList.add('hidden');
    document.getElementById('sb-nfz').textContent = 'NFZ: CLEAR';
    document.getElementById('sb-nfz').className = 'clear';
    Status.set('All drawings cleared');
  });

  // Survey controls
  document.getElementById('sur-side-overlap')?.addEventListener('input', e => {
    document.getElementById('sur-side-val').textContent = e.target.value + '%';
  });
  document.getElementById('sur-fwd-overlap')?.addEventListener('input', e => {
    document.getElementById('sur-fwd-val').textContent = e.target.value + '%';
  });

  document.getElementById('btn-draw-aoi')?.addEventListener('click', () => {
    // Switch to survey tab on map click
    document.getElementById('btn-draw-polygon').click();
    // Switch left panel to survey
    document.querySelectorAll('#left-panel .ptab').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('#left-panel .tab-pane').forEach(p => p.classList.remove('active'));
    document.querySelector('.ptab[data-tab="survey"]').classList.add('active');
    document.getElementById('tab-survey').classList.add('active');
    Status.set('Draw a polygon AOI on the map, then click GENERATE');
  });

  document.getElementById('btn-gen-grid')?.addEventListener('click', () => {
    const result = SurveyEngine.calculate();
    if (!result) return;

    MapEngine.drawSurveyGrid(result.lines, result.waypoints);

    document.getElementById('res-coverage').textContent = result.area.toFixed(2) + ' ha';
    document.getElementById('res-distance').textContent = (result.totalDistance/1000).toFixed(2) + ' km';
    document.getElementById('res-images').textContent = result.imageCount.toLocaleString();
    document.getElementById('res-time').textContent = result.flightTime.toFixed(1) + ' min';
    document.getElementById('res-gsd').textContent = result.gsd.toFixed(1) + ' cm/px';
    document.getElementById('res-footw').textContent = result.footprintWidth.toFixed(1) + ' m';
    document.getElementById('survey-results').classList.remove('hidden');

    Status.log(`Survey grid: ${result.lineCount} lines, ${result.imageCount} images, ${result.flightTime.toFixed(1)}min flight`, 'ok');
    Alerts.add('SURVEY GENERATED', `${result.area.toFixed(1)}ha AOI, ${result.imageCount} images, GSD ${result.gsd.toFixed(1)} cm/px`, 'ok');
  });

  document.getElementById('btn-clear-grid')?.addEventListener('click', () => {
    MapEngine.clearSurveyGrid();
    document.getElementById('survey-results').classList.add('hidden');
    Status.set('Survey grid cleared');
  });

  document.getElementById('btn-export-grid')?.addEventListener('click', () => {
    ExportEngine.toGeoJSON();
  });

  // Fleet
  document.getElementById('fleet-search')?.addEventListener('input', () => FleetManager.render());
  document.getElementById('btn-add-drone')?.addEventListener('click', () => {
    document.getElementById('modal-add-drone').classList.remove('hidden');
  });
  document.getElementById('add-drone-form')?.addEventListener('submit', e => {
    e.preventDefault();
    FleetManager.addDrone({
      name: document.getElementById('adf-name').value,
      manufacturer: document.getElementById('adf-mfr').value,
      model: document.getElementById('adf-model').value,
      serial: document.getElementById('adf-serial').value,
      firmware: document.getElementById('adf-firmware').value,
      max_flight_time: document.getElementById('adf-flighttime').value,
      payload_capacity: document.getElementById('adf-payload').value,
      battery_type: document.getElementById('adf-battery').value,
      rtk: document.getElementById('adf-rtk').checked
    });
    document.getElementById('modal-add-drone').classList.add('hidden');
    document.getElementById('add-drone-form').reset();
  });

  // Missions
  document.getElementById('btn-new-mission')?.addEventListener('click', () => {
    const modal = document.getElementById('modal-mission');
    if (modal) {
      modal._editId = null;
      document.getElementById('modal-mission-title').textContent = 'NEW MISSION';
      document.getElementById('mission-form').reset();
      document.getElementById('mf-date').value = fmtDate();
      document.getElementById('mf-id').value = 'MSN-' + Date.now().toString(36).toUpperCase();
      modal.classList.remove('hidden');
    }
  });
  document.getElementById('btn-create-mission')?.addEventListener('click', () => {
    document.getElementById('btn-new-mission').click();
  });

  document.querySelectorAll('.mission-filters .filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.mission-filters .filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      App.missionFilter = btn.dataset.filter;
      MissionManager.render();
    });
  });

  document.getElementById('mission-form')?.addEventListener('submit', e => {
    e.preventDefault();
    MissionManager.saveMission({
      id: document.getElementById('mf-id').value,
      date: document.getElementById('mf-date').value,
      drone_id: document.getElementById('mf-drone').value,
      pilot: document.getElementById('mf-pilot').value,
      area: document.getElementById('mf-area').value,
      status: document.getElementById('mf-status').value,
      images: parseInt(document.getElementById('mf-images').value) || 0,
      notes: document.getElementById('mf-notes').value,
      flight_duration: Math.round(Math.random() * 40 + 10),
      coverage_ha: Math.round(Math.random() * 50 + 5)
    });
    document.getElementById('modal-mission').classList.add('hidden');
  });

  // Export
  document.getElementById('btn-export-menu')?.addEventListener('click', () => {
    document.getElementById('modal-export').classList.remove('hidden');
  });
  document.getElementById('exp-geojson')?.addEventListener('click', () => { ExportEngine.toGeoJSON(); document.getElementById('modal-export').classList.add('hidden'); });
  document.getElementById('exp-kml')?.addEventListener('click', () => { ExportEngine.toKML(); document.getElementById('modal-export').classList.add('hidden'); });
  document.getElementById('exp-csv')?.addEventListener('click', () => { ExportEngine.toMissionsCSV(); document.getElementById('modal-export').classList.add('hidden'); });
  document.getElementById('exp-pdf')?.addEventListener('click', () => { ExportEngine.toPDFReport(); document.getElementById('modal-export').classList.add('hidden'); });
  document.getElementById('exp-fleet-csv')?.addEventListener('click', () => { ExportEngine.toFleetCSV(); document.getElementById('modal-export').classList.add('hidden'); });
  document.getElementById('exp-maint-csv')?.addEventListener('click', () => { ExportEngine.toMaintenanceCSV(); document.getElementById('modal-export').classList.add('hidden'); });
  document.getElementById('exp-png')?.addEventListener('click', () => {
    Status.log('Map PNG export: use browser print/screenshot', 'info');
    document.getElementById('modal-export').classList.add('hidden');
  });
  document.getElementById('exp-waypoints')?.addEventListener('click', () => { ExportEngine.toWaypointsCSV(); document.getElementById('modal-export').classList.add('hidden'); });

  // Telemetry drone selector
  document.getElementById('telem-drone-sel')?.addEventListener('change', e => {
    if (e.target.value) TelemetryEngine.activateDrone(e.target.value);
  });

  // Alerts panel
  document.getElementById('btn-alerts')?.addEventListener('click', () => {
    const panel = document.getElementById('alerts-panel');
    if (panel) panel.classList.toggle('hidden');
  });
  document.getElementById('close-alerts')?.addEventListener('click', () => {
    const panel = document.getElementById('alerts-panel');
    if (panel) panel.classList.add('hidden');
  });

  // Pipeline
  document.getElementById('imagery-drop')?.addEventListener('click', () => {
    document.getElementById('imagery-input').click();
  });
  document.getElementById('imagery-input')?.addEventListener('change', e => {
    const files = e.target.files;
    if (files.length > 0) {
      const name = `SURVEY_${fmtDate().replace(/-/g,'')}_${Math.floor(Math.random()*1000)}`;
      PipelineManager.addJob(name, files.length, (files.length * 0.012).toFixed(2));
      e.target.value = '';
      // Switch to pipeline panel
      document.querySelectorAll('#right-panel .ptab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('#right-panel .rpane').forEach(p => p.classList.remove('active'));
      document.querySelector('.ptab[data-rpanel="pipeline"]').classList.add('active');
      document.getElementById('rpane-pipeline').classList.add('active');
    }
  });
  document.getElementById('btn-new-pipeline')?.addEventListener('click', () => {
    PipelineManager.addJob(`BATCH_${Date.now().toString(36).toUpperCase()}`, randomInt(200,800), (Math.random()*2+0.5).toFixed(2));
  });

  // Change detection
  document.getElementById('btn-run-change')?.addEventListener('click', () => {
    const dateA = document.getElementById('change-date-a').value;
    const dateB = document.getElementById('change-date-b').value;
    const type = document.getElementById('change-type').value;
    const resultsEl = document.getElementById('change-results');

    if (!dateA || !dateB) {
      Status.log('Select both dates for change detection', 'warn');
      return;
    }

    const typeLabels = { urban: 'Urban Expansion', vegetation: 'Vegetation Loss', flooding: 'Flooding', construction: 'Construction' };
    const delta = Math.random() * 15 + 1;
    const area = Math.random() * 200 + 20;

    resultsEl.classList.remove('hidden');
    resultsEl.innerHTML = `
      <div style="font-family:var(--font-hud);font-size:9px;color:var(--accent-cyan);margin-bottom:8px;letter-spacing:2px">ANALYSIS RESULTS</div>
      <div class="change-result-item">
        <span class="cri-label">Analysis Type</span>
        <span class="cri-value">${typeLabels[type]}</span>
      </div>
      <div class="change-result-item">
        <span class="cri-label">Period</span>
        <span class="cri-value">${dateA} → ${dateB}</span>
      </div>
      <div class="change-result-item">
        <span class="cri-label">Changed Area</span>
        <span class="cri-value">${area.toFixed(1)} ha</span>
        <span class="cri-trend up">▲ ${delta.toFixed(1)}%</span>
      </div>
      <div class="change-result-item">
        <span class="cri-label">Confidence</span>
        <span class="cri-value">${(85+Math.random()*12).toFixed(0)}%</span>
      </div>
      <div class="change-result-item">
        <span class="cri-label">Status</span>
        <span class="cri-value text-ok">DETECTED</span>
      </div>`;

    Status.log(`Change detection: ${typeLabels[type]}, ${area.toFixed(1)} ha affected`, 'warn');
    Alerts.add('CHANGE DETECTED', `${typeLabels[type]}: ${area.toFixed(1)} ha over selected period`, 'warn');
  });

  // GeoJSON drop zone
  const dropZone = document.getElementById('geojson-drop');
  if (dropZone) {
    dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.style.borderColor = 'var(--accent-cyan)'; });
    dropZone.addEventListener('dragleave', () => { dropZone.style.borderColor = ''; });
    dropZone.addEventListener('drop', e => {
      e.preventDefault();
      dropZone.style.borderColor = '';
      const file = e.dataTransfer.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = evt => {
          try {
            const data = JSON.parse(evt.target.result);
            L.geoJSON(data, {
              style: { color: '#00ffcc', weight: 2, fillOpacity: 0.1 },
              onEachFeature: (f, l) => { if (f.properties?.name) l.bindPopup(f.properties.name); }
            }).addTo(App.map);
            Status.log(`Custom layer loaded: ${file.name}`, 'ok');
            Alerts.add('LAYER LOADED', file.name, 'ok');
          } catch(err) {
            Status.log(`Failed to parse ${file.name}: invalid GeoJSON`, 'danger');
          }
        };
        reader.readAsText(file);
      }
    });
    dropZone.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.geojson,.json,.kml';
      input.onchange = e => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = evt => {
          try {
            const data = JSON.parse(evt.target.result);
            L.geoJSON(data, {
              style: { color: '#00ffcc', weight: 2, fillOpacity: 0.1 }
            }).addTo(App.map);
            Status.log(`Layer loaded: ${file.name}`, 'ok');
          } catch(err) {
            Status.log(`Parse error: ${file.name}`, 'danger');
          }
        };
        reader.readAsText(file);
      };
      input.click();
    });
  }
}

// ════════════════════════════════════════════════════════════
// BOOTSTRAP
// ════════════════════════════════════════════════════════════
async function boot() {
  Status.set('Initializing UOEIS...');

  // Load data
  await DataLoader.load();

  // Init map
  MapEngine.init();
  Status.set('Map engine online');

  // Init telemetry canvas
  TelemetryEngine.init();

  // Render all panels
  FleetManager.render();
  FleetManager.renderBatteries();
  MissionManager.render();
  MaintenanceManager.render();
  LayerManager.render();
  PipelineManager.render();

  // Bind events
  bindEvents();

  // Start clock
  startClock();

  // Start telemetry simulation loop
  App.telemetryInterval = setInterval(() => TelemetryEngine.update(), 800);

  // Auto-activate first drone for demo
  if (App.drones.length > 0) {
    setTimeout(() => {
      TelemetryEngine.activateDrone(App.drones[0].id);
    }, 1500);
  }

  // Seed some demo pipeline jobs
  if (App.pipelineJobs.length === 0) {
    App.pipelineJobs = [
      { id: 'JOB-001', name: 'NAIROBI_SURVEY_20241115', images: 847, size: '12.4', status: 'complete', currentStage: 5 },
      { id: 'JOB-002', name: 'MOMBASA_COASTAL_20241118', images: 1243, size: '18.7', status: 'processing', currentStage: 2 }
    ];
    PipelineManager.render();
  }

  // Post initial alerts
  Alerts.add('SYSTEM ONLINE', 'UOEIS v2.4.1 initialized successfully', 'ok');
  Alerts.add('NFZ DATABASE', 'Airspace data loaded for operational area', 'info');
  setTimeout(() => {
    Alerts.add('SURVEY READY', 'Draw AOI on map to begin survey planning', 'info');
  }, 2000);

  Status.set('SYSTEM READY — UOEIS v2.4.1 operational');
  console.info('%c UOEIS ONLINE ', 'background:#00d4ff;color:#000;font-weight:bold;font-size:14px;padding:4px 8px;');
}

// Kick off when DOM is ready
document.addEventListener('DOMContentLoaded', boot);
