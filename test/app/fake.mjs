// Stand-ins for the internet, so the app can be tested offline: made-up roads, terrain, pictures and search results.
import { protocol } from 'electron'; import { PNG } from 'pngjs';
let P = [[45.07, 6.05, 900]]; const K = Math.cos(45.2 * Math.PI / 180), cache = new Map();
const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); }, vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const fbm = (x, y, o = 5) => { let a = 0.5, s = 0; for (let i = 0; i < o; i++) { s += a * (1 - Math.abs(2 * vn(x, y) - 1)); x = x * 2.03 + 17; y = y * 2.03 + 9; a *= 0.5; } return s; };
export function height(lat, lng) { let b = 1e12, sw = 0, s = 0; for (const [a, o, h] of P) { const dx = (lng - o) * K * 111195, dy = (lat - a) * 111195, d = dx * dx + dy * dy; if (d < b) b = d; const w = 1 / (d + 400) ** 2; sw += w; s += w * h; } const d = Math.sqrt(b), far = Math.min(1, d / 3800); return s / sw * (1 - far * 0.35) + (fbm(lng * 26, lat * 36) - 0.42) * 2700 * far ** 1.15 + (fbm(lng * 160, lat * 220, 3) - 0.45) * Math.min(60, d * 0.07); }
export function install() {
  protocol.handle('https', async req => {
    const u = req.url; let m = /terrarium\/(\d+)\/(\d+)\/(\d+)/.exec(u), sat = false; if (!m) { const n = /(?:tile|\/g)\/(\d+)\/(\d+)\/(\d+)/.exec(u); if (n) { m = [0, n[1], n[3], n[2]]; sat = true; } }
    if (!m) return new Response('', { status: 503 }); const key = u; if (cache.has(key)) return new Response(cache.get(key), { headers: { 'content-type': 'image/png' } });
    const [z, tx, ty] = m.slice(1).map(Number), N = sat ? 64 : 64, p = new PNG({ width: 256, height: 256 }), g = new Float32Array((N + 1) ** 2), ll = (i, j) => { const x = (tx + i / N) / 2 ** z, y = (ty + j / N) / 2 ** z; return [Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI, x * 360 - 180]; };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) g[j * (N + 1) + i] = height(...ll(i, j));
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const fx = x / 256 * N, fy = y / 256 * N, i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, h = (g[j * (N + 1) + i] * (1 - a) + g[j * (N + 1) + i + 1] * a) * (1 - b) + (g[(j + 1) * (N + 1) + i] * (1 - a) + g[(j + 1) * (N + 1) + i + 1] * a) * b, o = (y * 256 + x) * 4; if (sat) { const [la, lo] = ll(x / 4, y / 4), sx = (g[j * (N + 1) + i + 1] - g[j * (N + 1) + i]), sy = (g[(j + 1) * (N + 1) + i] - g[j * (N + 1) + i]), cell = 40075000 * K / 2 ** z / N, sh = Math.max(-1, Math.min(1, (sx * 0.8 + sy * 0.6) / cell)), t = vn(lo * 2600, la * 3600), t2 = vn(lo * 260 + 5, la * 370) * 0.8 + vn(lo * 1500, la * 2100) * 0.2, hh = h + (t2 - 0.5) * 380; let c = hh > 2500 ? [226, 230, 234] : hh > 2050 ? [128, 122, 112] : t2 > 0.56 && hh > 900 ? [88, 104, 66] : [58, 78, 54]; if (t > 0.62 && hh < 2050) c = c.map(v => v * 0.94); const q = (1 - sh * 0.55) * (0.93 + t * 0.14); p.data[o] = Math.min(255, c[0] * q); p.data[o + 1] = Math.min(255, c[1] * q); p.data[o + 2] = Math.min(255, c[2] * q); } else { const v = h + 32768; p.data[o] = v >> 8; p.data[o + 1] = v & 255; p.data[o + 2] = (v % 1) * 256; } p.data[o + 3] = 255; }
    const b = PNG.sync.write(p); cache.set(key, b); return new Response(b, { headers: { 'content-type': 'image/png' } });
  });
  // Stand-ins for the online services
  const real = globalThis.__fetch;
  globalThis.__fetch = async (u, i) => {
    const J = o => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
    if (u.includes('brouter.de')) { // a wiggly road at a steady 7%
      const [a, b] = decodeURIComponent(new URL(u).searchParams.get('lonlats')).split('|').map(q => q.split(',').map(Number)), n = 240, km = Math.hypot((b[0] - a[0]) * K, b[1] - a[1]) * 111.2 * 1.25, c = Array.from({ length: n + 1 }, (_, k) => [a[0] + (b[0] - a[0]) * k / n + Math.sin(k / 7) * 0.0022, a[1] + (b[1] - a[1]) * k / n + Math.sin(k / 23) * 0.002, 700 + k / n * km * 70 + Math.sin(k / 11) * 6]);
      P = c.filter((_, k) => k % 3 === 0).map(([lng, lat, h]) => [lat, lng, h]); cache.clear(); return J({ features: [{ properties: {}, geometry: { coordinates: c } }] });
    }
    if (u.includes('nominatim')) return J([{ name: 'Passo Giau', display_name: 'Passo Giau, Colle Santa Lucia, Belluno, Veneto, Italy', lat: '46.4828', lon: '12.0531', type: 'saddle' }, { name: 'Giau', display_name: 'Giau, Cortina, Veneto, Italy', lat: '46.5', lon: '12.06', type: 'hamlet' }]);
    if (u.includes('waymarked')) return J({ results: [{ id: 1, name: 'Ciclabile delle Dolomiti', group: 'REG' }] });
    if (u.includes('terrarium')) return real(u, i);
    return new Response('', { status: 503 });
  };
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
