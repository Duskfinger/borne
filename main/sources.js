// Where routes come from: road planning (BRouter), place names (OpenStreetMap), marked cycle routes (Waymarked Trails), heights (AWS terrain tiles).
import { PNG } from 'pngjs';
import { get } from './net.js';
import { haversine } from '../shared/route.js';

const ll = ([lng, lat]) => `${lng.toFixed(5)},${lat.toFixed(5)}`;
export async function planRoad(via, onProgress = () => {}) { // one leg at a time, which is what the public server expects
  const points = [];
  for (let i = 0; i < via.length - 1; i++) {
    onProgress(i, via.length - 1);
    let j;
    try { j = await get(`https://brouter.de/brouter?lonlats=${encodeURIComponent(`${ll(via[i])}|${ll(via[i + 1])}`)}&profile=fastbike&alternativeidx=0&format=geojson`, { timeout: 60000 }); }
    catch (e) { if (e.status === 400) throw new Error('No road found between two of those places. Try somewhere closer to a road.'); throw e; }
    const c = j?.features?.[0]?.geometry?.coordinates; if (!c?.length) throw new Error('The planner sent back an empty route.');
    for (const [lng, lat, ele] of c) points.push({ lat, lng, ele: ele ?? null });
  }
  return points;
}

export function trimToSummit(points) { // the planner can overshoot a pass by a few metres
  let top = 0; points.forEach((p, i) => { if (p.ele > points[top].ele) top = i; });
  let rest = 0; for (let i = top + 1; i < points.length; i++) rest += haversine(points[i - 1], points[i]);
  return rest > 5 && rest < 1500 && top > points.length / 2 ? points.slice(0, top + 1) : points;
}

let lastPlace = 0;
export async function searchPlaces(q) {
  const gap = 1100 - (Date.now() - lastPlace); if (gap > 0) await new Promise(r => setTimeout(r, gap)); lastPlace = Date.now();
  try {
    const r = await get(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=en&q=${encodeURIComponent(q)}`, { tries: 2 });
    return r.map(x => ({ name: x.name || x.display_name.split(',')[0], detail: x.display_name.split(',').slice(1).map(s => s.trim()).filter(Boolean).slice(-3).join(', '), at: [+x.lon, +x.lat], pass: x.type === 'saddle' || x.type === 'mountain_pass' || x.type === 'peak' }));
  } catch (e) {
    const r = await get(`https://photon.komoot.io/api?limit=8&lang=en&q=${encodeURIComponent(q)}`, { tries: 1 }).catch(() => { throw e; });
    return r.features.map(f => ({ name: f.properties.name, detail: [f.properties.city, f.properties.state, f.properties.country].filter(Boolean).join(', '), at: f.geometry.coordinates, pass: /saddle|pass|peak/.test(f.properties.osm_value) }));
  }
}

const NET = { INT: 'International', NAT: 'National', REG: 'Regional', LOC: 'Local' };
export async function searchCycleRoutes(q) {
  const r = await get(`https://cycling.waymarkedtrails.org/api/v1/list/search?limit=20&query=${encodeURIComponent(q)}`, { tries: 2 });
  return (r.results || []).map(x => ({ id: x.id, name: x.name || x.ref || 'Unnamed route', ref: x.ref, detail: [NET[x.group], x.itinerary?.join(' – ')].filter(Boolean).join(', ') }));
}

const toLL = ([x, y]) => ({ lng: x / 20037508.342789244 * 180, lat: Math.atan(Math.sinh(y / 20037508.342789244 * Math.PI)) * 180 / Math.PI, ele: null });
export function stitch(route) { // flatten the nested route, then keep the longest unbroken stretch
  const pieces = [];
  (function walk(n) {
    if (!n) return; if (Array.isArray(n)) return n.forEach(walk);
    if (n.route_type === 'split') return walk(n.forward);
    if (n.geometry) return pieces.push(n.geometry.coordinates.map(toLL));
    walk(n.main); walk(n.ways);
  })(route);
  const len = c => { let s = 0; for (let i = 1; i < c.length; i++) s += haversine(c[i - 1], c[i]); return s; };
  const chains = [];
  for (const p of pieces) {
    const c = chains.find(c => haversine(c[c.length - 1], p[0]) < 300) ; if (c) { c.push(...p); continue; }
    const h = chains.find(c => haversine(c[0], p[0]) < 5); if (h) { h.unshift(...p.slice().reverse()); continue; }
    chains.push([...p]);
  }
  for (let again = true; again;) { again = false; // join chains whose ends meet
    outer: for (const a of chains) for (const b of chains) if (a !== b && haversine(a[a.length - 1], b[0]) < 300) { a.push(...b); chains.splice(chains.indexOf(b), 1); again = true; break outer; } }
  chains.sort((a, b) => len(b) - len(a));
  return { points: chains[0] || [], used: chains[0] ? len(chains[0]) : 0, whole: pieces.reduce((s, p) => s + len(p), 0) };
}
export async function cycleRoute(id) {
  const r = await get(`https://cycling.waymarkedtrails.org/api/v1/details/relation/${+id}`, { tries: 3, timeout: 60000 });
  const s = stitch(r.route); if (s.points.length < 2) throw new Error('This route has no road in the map data yet.');
  if (s.used > 400000) throw new Error(`${r.name || 'This route'} is ${Math.round(s.used / 1000)} km long. Search for one of its stages, or plan a section between two towns on it.`);
  return { name: r.name || r.ref || 'Cycle route', place: r.tags?.from && r.tags?.to ? `${r.tags.from} to ${r.tags.to}` : '', points: s.points, note: s.used < s.whole * 0.85 ? `The map data has gaps, so this is the longest unbroken stretch: ${(s.used / 1000).toFixed(0)} km of ${(s.whole / 1000).toFixed(0)} km.` : null };
}

export const pixel = (lat, lng, z) => { const n = 2 ** z, s = Math.sin(lat * Math.PI / 180); return [(lng / 360 + 0.5) * n * 256, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n * 256]; };
export async function addHeights(points, onProgress = () => {}, z = 13) { // for tracks that come without heights
  const tiles = new Map(), at = (tx, ty) => `${tx}/${ty}`;
  const need = new Set(); for (const p of points) { const [x, y] = pixel(p.lat, p.lng, z); for (const dx of [-0.5, 0.5]) for (const dy of [-0.5, 0.5]) need.add(at((x + dx) >> 8, (y + dy) >> 8)); }
  const list = [...need]; let done = 0;
  const worker = async () => { while (list.length) { const k = list.pop(); tiles.set(k, PNG.sync.read(await get(`https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${k}.png`, { json: false }))); onProgress(++done, need.size); } };
  await Promise.all(Array.from({ length: 6 }, worker));
  const h = (px, py) => { const t = tiles.get(at(px >> 8, py >> 8)), o = ((py & 255) * 256 + (px & 255)) * 4; return t.data[o] * 256 + t.data[o + 1] + t.data[o + 2] / 256 - 32768; };
  return points.map(p => { const [x0, y0] = pixel(p.lat, p.lng, z), x = x0 - 0.5, y = y0 - 0.5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; return { ...p, ele: +((h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g).toFixed(1) }; });
}
