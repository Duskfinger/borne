// One 3D map sits behind the whole app: satellite pictures over real terrain, with the road drawn on top.
import * as M from '/vendor/maplibre-gl.mjs';
import { gradeColor } from './draw.js';
import { at, bearing } from '/shared/route.js';
M.setWorkerUrl('borne://app/vendor/maplibre-gl-worker.mjs');
const DEM = { type: 'raster-dem', encoding: 'terrarium', tileSize: 256, maxzoom: 14, tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], attribution: 'Terrain Mapzen, AWS' };
// Sentinel-2 pictures are free for non-commercial apps. With your own ArcGIS key you get the sharper Esri pictures instead.
const EOX = { type: 'raster', tileSize: 256, maxzoom: 14, tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg'], attribution: '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by <a href="https://eox.at">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2024)' };
const esri = key => ({ type: 'raster', tileSize: 256, maxzoom: 18, tiles: [`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(key)}`], attribution: 'Powered by <a href="https://www.esri.com">Esri</a>. Esri, Maxar, Earthstar Geographics' });
const satellite = key => ({ version: 8, sources: { sat: key ? esri(key) : EOX, shade: { ...DEM, attribution: '' } }, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#3A5145' } }, { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-fade-duration': 200, ...(key ? { 'raster-saturation': 0.06, 'raster-contrast': 0.06 } : { 'raster-brightness-min': 0.07, 'raster-contrast': 0.12, 'raster-saturation': 0.12 }) } }, ...(key ? [] : [{ id: 'shade', type: 'hillshade', source: 'shade', paint: { 'hillshade-exaggeration': 0.38, 'hillshade-shadow-color': '#0B1C22', 'hillshade-highlight-color': '#F4F1DA', 'hillshade-accent-color': '#0B1C22' } }])] });
const styleOf = (s, key) => s === 'map' ? 'https://tiles.openfreemap.org/styles/liberty' : satellite(key), none = { type: 'FeatureCollection', features: [] };
const turn = (a, b) => ((b - a + 540) % 360) - 180, HANDLERS = ['dragPan', 'dragRotate', 'scrollZoom', 'doubleClickZoom', 'keyboard', 'touchZoomRotate'];

export class World {
  constructor(el, style, pad, key) {
    this.pad = pad; this.style = style; this.key = key || ''; this.route = null;
    this.map = new M.Map({ container: el, style: styleOf(style, key), center: [6.45, 45.205], zoom: 12, pitch: 60, bearing: 160, maxPitch: 80, attributionControl: false, fadeDuration: 0, maxTileCacheSize: 500, canvasContextAttributes: { antialias: true } });
    this.map.addControl(new M.AttributionControl({ compact: false }), 'bottom-right');
    this.map.on('error', e => { this.lastError = e.error?.message; }); this.map.on('style.load', () => this.build());
    this.map.on('idle', () => { if (this.route && !this.riding && this.span) this.pins(...this.span); }); // heights arrive after the pins do
    const dot = c => { const d = document.createElement('div'); d.className = `dot ${c}`; return new M.Marker({ element: d, opacityWhenCovered: '0.4' }); };
    this.me = dot('me'); this.other = dot('ghost'); this.a = dot('end'); this.b2 = dot('end');
  }
  restyle(style, key = '') { if (style === this.style && key === this.key) return; this.style = style; this.key = key; this.up = false; this.map.setStyle(styleOf(style, key), { diff: false }); }
  build() {
    const m = this.map; if (!m.getSource('dem')) m.addSource('dem', DEM); m.setTerrain({ source: 'dem', exaggeration: 1.15 });
    m.setSky({ 'sky-color': '#5E9CC9', 'horizon-color': '#D9E8EF', 'fog-color': '#C9DCE4', 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.75 });
    m.addSource('road', { type: 'geojson', data: none, tolerance: 0.1 }); m.addSource('plan', { type: 'geojson', data: none });
    const width = k => ['interpolate', ['exponential', 1.6], ['zoom'], 10, 2.6 * k, 14, 5.5 * k, 17, 14 * k];
    m.addLayer({ id: 'plan', type: 'line', source: 'plan', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#fff', 'line-width': 2.5, 'line-dasharray': [0.1, 2.4] } });
    m.addLayer({ id: 'road-edge', type: 'line', source: 'road', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': 'rgb(10,24,31)', 'line-opacity': 0.55, 'line-width': width(1.7), 'line-blur': 1.5 } });
    m.addLayer({ id: 'road', type: 'line', source: 'road', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'c'], 'line-width': width(1) } });
    this.up = true; if (this.route) { this.draw(); if (!this.riding) this.fit(0); } else if (this.via) this.outline(this.via, 0);
  }
  draw() {
    const r = this.route, feats = []; let cur = null; const k = Math.max(5, Math.round(80 / r.step));
    for (let i = 0; i < r.n - 1; i += k) { const j = Math.min(r.n - 1, i + k), g = Math.round((r.ele[j] - r.ele[i]) / ((j - i) * r.step) * 200) / 2, pts = []; for (let q = i; q <= j; q++) pts.push([r.lng[q], r.lat[q]]); if (cur && Math.abs(cur.g - g) < 0.6 && (i - cur.i) * r.step < 500) cur.geometry.coordinates.push(...pts.slice(1)); else feats.push(cur = { type: 'Feature', g, i, properties: { c: gradeColor(g), d: i * r.step }, geometry: { type: 'LineString', coordinates: pts } }); }
    this.map.getSource('road').setData({ type: 'FeatureCollection', features: feats.map(({ g, i, ...f }) => f) }); this.map.getSource('plan').setData(none); this.section(0, r.total);
  }
  show(route, ms = 1700) { this.route = route; this.via = null; this.me.remove(); this.other.remove(); if (!this.up) return; this.draw(); if (ms != null) this.fit(ms); }
  clear() { this.route = null; for (const k of [this.me, this.other, this.a, this.b2]) k.remove(); if (this.up) this.map.getSource('road').setData(none); }
  outline(via, ms = 1700) { // where the ride goes, before the road itself is known
    this.clear(); this.via = via; if (!this.up || !via?.length) return; this.map.getSource('plan').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: via } });
    const b = via.reduce((q, p) => q.extend(p), new M.LngLatBounds(via[0], via[0])); this.map.fitBounds(b, { padding: this.pad(), pitch: 50, bearing: 0, maxZoom: 13, duration: ms });
  }
  look(lng, lat) { this.map.flyTo({ center: [lng, lat], zoom: 12.5, pitch: 60, padding: this.pad(), duration: 1900 }); }
  fit(ms = 1200) { const r = this.route, b = new M.LngLatBounds(); for (let i = 0; i < r.n; i += 5) b.extend([r.lng[i], r.lat[i]]); const p = at(r, 0), q = at(r, r.total), loop = Math.hypot(p.lat - q.lat, p.lng - q.lng) < 0.01; this.map.fitBounds(b, { padding: this.pad(), pitch: 54, bearing: loop ? 0 : bearing(p, q), duration: ms }); }
  pins(from, to) { const p = at(this.route, from), q = at(this.route, to); this.a.setLngLat([p.lng, p.lat]).addTo(this.map); this.b2.setLngLat([q.lng, q.lat]).addTo(this.map); }
  section(from, to) { if (!this.route) return; this.span = [from, to]; this.pins(from, to); if (this.up) this.map.setPaintProperty('road', 'line-opacity', from > 0 || to < this.route.total ? ['case', ['all', ['>=', ['get', 'd'], from - 60], ['<', ['get', 'd'], to]], 1, 0.28] : 1); }
  point(d) { if (d == null || !this.route) return this.me.remove(); const p = at(this.route, d); this.me.setLngLat([p.lng, p.lat]).addTo(this.map); }

  ride(on) { this.riding = on; this.b = this.p = null; this.checked = 0; this.a.remove(); this.b2.remove(); for (const h of HANDLERS) this.map[h]?.[on ? 'disable' : 'enable'](); this.map.stop(); this.map.setPadding({ top: 0, left: 0, right: 0, bottom: 0 }); if (!on) { this.other.remove(); this.me.remove(); } }
  // Follow the rider: look along the road a little way ahead, and swing round bends smoothly.
  follow(pos, ghostD, dt) {
    if (!this.up) return; const r = this.route, dir = pos.dir || 1, far = at(r, pos.d + dir * 260); let want = bearing(pos, Math.abs(far.d - pos.d) > 20 ? far : at(r, pos.d - dir * 100)); if (Math.abs(far.d - pos.d) <= 20) want = (want + 180) % 360;
    this.b = this.b == null ? want : (this.b + turn(this.b, want) * (1 - Math.exp(-dt / 2.2)) + 360) % 360;
    const zoom = this.close ? 17 : 16.1, now = performance.now(); if (!(now - this.checked < 400)) { this.checked = now; this.want = this.clearPitch(pos, this.b, zoom); }
    this.p = this.p == null ? this.want : this.p + (this.want - this.p) * (1 - Math.exp(-dt / 0.9));
    this.map.jumpTo({ center: this.aim(pos, this.b, this.p, zoom).c, bearing: this.b, pitch: this.p, zoom });
    this.me.setLngLat([pos.lng, pos.lat]).addTo(this.map);
    if (ghostD != null) { const g = at(r, ghostD); this.other.setLngLat([g.lng, g.lat]).addTo(this.map); } else this.other.remove();
  }
  // The camera points a little behind the rider, which lifts them clear of the numbers at the bottom of the screen.
  aim(pos, b, p, zoom) {
    const h = this.map.getContainer().clientHeight, mpp = 78271.5 * Math.cos(pos.lat * Math.PI / 180) / 2 ** zoom, back = h * 0.13 * mpp / Math.cos(p * Math.PI / 180), k = 111195, kx = k * Math.cos(pos.lat * Math.PI / 180), sx = Math.sin(b * Math.PI / 180), sy = Math.cos(b * Math.PI / 180);
    return { c: { lng: pos.lng - sx * back / kx, lat: pos.lat - sy * back / k }, dist: h * 1.5 * mpp, sx, sy, k, kx };
  }
  // Look from as low as possible without a hillside getting between the camera and the rider.
  clearPitch(pos, b, zoom) {
    const el = (lng, lat) => this.map.queryTerrainElevation([lng, lat]) ?? 0, er = el(pos.lng, pos.lat) + 5;
    for (const p of [66, 60, 54, 48, 42, 36, 30, 22]) {
      const a = this.aim(pos, b, p, zoom), back = a.dist * Math.sin(p * Math.PI / 180), up = el(a.c.lng, a.c.lat) + a.dist * Math.cos(p * Math.PI / 180), cx = a.c.lng - a.sx * back / a.kx, cy = a.c.lat - a.sy * back / a.k; let clear = up > er;
      for (let i = 1; i <= 24 && clear; i++) { const t = i / 24; if (el(pos.lng + (cx - pos.lng) * t, pos.lat + (cy - pos.lat) * t) > er + (up - er) * t) clear = false; }
      if (clear) return p;
    }
    return 8;
  }
}
