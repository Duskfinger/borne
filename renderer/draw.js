// Charts: road profiles, workout blocks and finished rides.
import { zone } from '/shared/workouts.js';
const RAMP = [[-9, 84, 124, 178], [-2.5, 108, 166, 198], [1, 84, 200, 176], [4, 170, 212, 120], [6, 244, 212, 98], [8, 247, 163, 78], [10.5, 240, 96, 84], [14, 186, 70, 152], [20, 120, 62, 168]];
export function gradeColor(g, a = 1) { // green for easy, through amber and red, to purple for brutal
  let i = 0; while (i < RAMP.length - 2 && g > RAMP[i + 1][0]) i++; const [p, q] = [RAMP[i], RAMP[i + 1]], f = Math.max(0, Math.min(1, (g - p[0]) / (q[0] - p[0]))), c = k => Math.round(p[k] + (q[k] - p[k]) * f); return `rgb(${c(1)} ${c(2)} ${c(3)}/${a})`;
}
export const ZONES = ['#6D8693', '#6D8693', '#5FAECF', '#54C8B0', '#F4D462', '#F7A34E', '#F06054', '#B65BD0'];
const TEXT = '#F3F8FA', MUTE = '#A9BDC7', F = (w, s) => `${w} ${s}px Instrument`;

export function canvas(c) {
  const r = c.getBoundingClientRect(), k = devicePixelRatio || 1, w = Math.round(r.width * k), h = Math.round(r.height * k);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, r.width, r.height); return { x, w: r.width, h: r.height };
}
export function profile(c, route, { from = 0, to = route.total, at = null, ghost = null, axis = true, unit = null, section = null, hover = null, done = null } = {}) {
  const { x, w, h } = canvas(c); if (w < 10) return null; const top = unit ? 26 : 14, base = axis ? h - 20 : h - 1, len = to - from, step = route.step, idx = d => Math.max(0, Math.min(route.n - 1, Math.round(d / step)));
  let lo = Infinity, hi = -Infinity; for (let i = idx(from); i <= idx(to); i++) { lo = Math.min(lo, route.ele[i]); hi = Math.max(hi, route.ele[i]); }
  const span = Math.max(hi - lo, len * 0.025, 30), X = d => (d - from) / len * w, Y = e => base - 10 - (e - lo) / span * (base - top - 10), D = px => from + px / w * len;
  const line = new Path2D(), pts = Math.max(2, Math.ceil(w / 2)); for (let k = 0; k <= pts; k++) { const d = from + len * k / pts; line[k ? 'lineTo' : 'moveTo'](X(d), Y(route.ele[idx(d)])); }
  const area = new Path2D(line); area.lineTo(w, base); area.lineTo(0, base); area.closePath();
  const paint = a => { const g = x.createLinearGradient(0, 0, w, 0), n = Math.min(70, Math.max(8, Math.round(w / 14))), win = Math.max(len / 32, 160); for (let k = 0; k <= n; k++) { const d = from + len * k / n, p = idx(d - win / 2), q = idx(d + win / 2); g.addColorStop(k / n, gradeColor(q > p ? (route.ele[q] - route.ele[p]) / ((q - p) * step) * 100 : 0, a)); } return g; };
  x.save(); x.fillStyle = paint(1); x.fill(area); x.globalCompositeOperation = 'destination-in'; const v = x.createLinearGradient(0, top, 0, base); v.addColorStop(0, 'rgb(0 0 0/.88)'); v.addColorStop(1, 'rgb(0 0 0/.34)'); x.fillStyle = v; x.fillRect(0, 0, w, h); x.restore();
  x.lineWidth = 3; x.lineJoin = 'round'; x.strokeStyle = paint(1); x.stroke(line);
  const veil = (a, b) => { if (b > a) { x.save(); x.globalCompositeOperation = 'destination-out'; x.fillStyle = 'rgb(0 0 0/.72)'; x.fillRect(X(a), 0, X(b) - X(a), base + 1); x.restore(); } };
  if (done != null) veil(from, done); if (section) { veil(from, section[0]); veil(section[1], to); }
  if (axis) { x.font = F(400, 12); x.fillStyle = MUTE; x.textAlign = 'center'; const st = [0.5, 1, 2, 5, 10, 20, 50].find(s => len / 1000 / s <= Math.max(3, w / 80)) || 100; for (let k = Math.ceil(from / 1000 / st + 0.001) * st; k < to / 1000 - st * 0.2; k += st) x.fillText(`${+k.toFixed(1)} km`, X(k * 1000), h - 4); }
  if (unit) { x.font = F(600, 13); x.textAlign = 'center'; x.fillStyle = TEXT; for (let d = Math.floor(from / unit) * unit; d < to; d += unit) { const a = Math.max(from, d), b = Math.min(to, d + unit); if (X(b) - X(a) < 30) continue; let m = 0; for (let i = idx(a); i <= idx(b); i++) m = Math.max(m, route.ele[i]); x.fillText(`${Math.round((route.ele[idx(b)] - route.ele[idx(a)]) / (b - a) * 100) || 0}%`, (X(a) + X(b)) / 2, Math.max(12, Y(m) - 9)); } }
  if (section) for (const d of section) { const px = Math.max(5, Math.min(w - 5, X(d))); x.fillStyle = TEXT; x.beginPath(); x.roundRect(px - 1, 8, 2, base - 8, 1); x.fill(); x.beginPath(); x.roundRect(px - 5, base / 2 - 13, 10, 28, 5); x.fill(); }
  const mark = (d, col, r) => { if (d == null || d < from || d > to) return; const y = Y(route.ele[idx(d)]), px = Math.max(r + 3, Math.min(w - r - 3, X(d))); x.strokeStyle = 'rgb(255 255 255/.55)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, y); x.lineTo(px, base); x.stroke(); x.fillStyle = col; x.strokeStyle = '#fff'; x.lineWidth = 3; x.beginPath(); x.arc(px, y, r, 0, 7); x.fill(); x.stroke(); };
  mark(hover, '#12252F', 5); mark(ghost, '#5B7684', 5); mark(at, '#E8437F', 7); return { X, D, w };
}
export function blocks(c, steps, { at = null, ftp = 250, trace = null, bias = 1, line = true } = {}) {
  const { x, w, h } = canvas(c); if (w < 10) return; const end = steps[steps.length - 1], total = end.start + end.dur, peak = Math.max(1.15, ...steps.map(s => Math.max(s.from ?? 0, s.to ?? 0) * bias)) * 1.05, X = t => t / total * w, Y = f => h - f / peak * h;
  for (const s of steps) {
    const a = X(s.start), wide = X(s.start + s.dur) - a, b = a + Math.max(1.2, wide - (wide > 5 ? 2 : wide > 2.5 ? 0.8 : 0)), r = Math.min(5, (b - a) / 2); x.globalAlpha = at != null && s.start + s.dur <= at ? 0.35 : 1;
    if (s.free) { x.fillStyle = 'rgb(255 255 255/.16)'; x.beginPath(); x.roundRect(a, Y(0.42), b - a, h, [r, r, 2, 2]); x.fill(); x.strokeStyle = 'rgb(255 255 255/.5)'; x.setLineDash([3, 4]); x.lineWidth = 1.5; x.beginPath(); x.moveTo(a + r, Y(0.42)); x.lineTo(b - r, Y(0.42)); x.stroke(); x.setLineDash([]); continue; }
    if (s.from === s.to) { x.fillStyle = ZONES[zone(s.from)]; x.beginPath(); x.roundRect(a, Y(s.from * bias), b - a, h, [r, r, 2, 2]); x.fill(); }
    else { const g = x.createLinearGradient(a, 0, b, 0); g.addColorStop(0, ZONES[zone(s.from)]); g.addColorStop(1, ZONES[zone(s.to)]); x.fillStyle = g; x.beginPath(); x.moveTo(a, h); x.lineTo(a, Y(s.from * bias)); x.lineTo(b, Y(s.to * bias)); x.lineTo(b, h); x.fill(); }
  }
  x.globalAlpha = 1; if (line) { x.strokeStyle = 'rgb(255 255 255/.38)'; x.lineWidth = 1; x.setLineDash([2, 5]); x.beginPath(); x.moveTo(0, Y(1)); x.lineTo(w, Y(1)); x.stroke(); x.setLineDash([]); x.font = F(400, 12); x.fillStyle = MUTE; x.textAlign = 'right'; x.fillText(`FTP ${ftp} W`, w, Y(1) - 5); }
  if (trace?.length > 1) { x.strokeStyle = '#fff'; x.lineWidth = 2; x.lineJoin = 'round'; x.beginPath(); trace.forEach(([t, p], i) => x[i ? 'lineTo' : 'moveTo'](X(t), Y(Math.min(peak, p / ftp)))); x.stroke(); }
  if (at != null) { x.fillStyle = '#fff'; x.beginPath(); x.roundRect(X(at) - 1.5, 0, 3, h, 1.5); x.fill(); }
}
export function rideChart(c, S, ftp) { // power and heart rate, with the road behind
  const { x, w, h } = canvas(c); if (w < 10) return; const n = S.length, base = h - 20, X = i => i / (n - 1) * w, k = Math.max(1, Math.ceil(n / (w / 2))), bins = []; for (let i = 0; i < n; i += k) { const b = S.slice(i, i + k), m = f => { const v = b.map(f).filter(q => q != null); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; }; bins.push({ i, p: m(s => s.p), h: m(s => s.hr), e: m(s => s.e) }); }
  const lo = Math.min(...bins.map(b => b.e)), hi = Math.max(...bins.map(b => b.e), lo + 60), pm = Math.max(ftp * 1.2, ...bins.map(b => b.p)) * 1.05;
  if (bins.some(b => b.e != null)) { x.fillStyle = 'rgb(255 255 255/.1)'; x.beginPath(); x.moveTo(0, base); bins.forEach(b => x.lineTo(X(b.i), base - 4 - (b.e - lo) / (hi - lo) * base * 0.8)); x.lineTo(w, base); x.fill(); }
  const line = (f, y, col, lw) => { x.strokeStyle = col; x.lineWidth = lw; x.lineJoin = 'round'; x.beginPath(); let on = false; bins.forEach(b => { if (f(b) == null) { on = false; return; } x[on ? 'lineTo' : 'moveTo'](X(b.i), y(f(b))); on = true; }); x.stroke(); };
  line(b => b.p, p => base - p / pm * (base - 6), '#7CC7E4', 1.6); line(b => b.h, q => base - (q - 60) / 140 * (base - 6), '#FF8DB8', 2.2);
  x.font = F(400, 12); x.fillStyle = MUTE; x.textAlign = 'center'; const mins = S[n - 1].s / 60, st = [1, 2, 5, 10, 15, 30, 60].find(s => mins / s < 12) || 120; let last = -99; for (let m = st; m < mins - st * 0.3; m += st) { const i = S.findIndex(s => s.s >= m * 60), px = X(i); if (px - last > 48) { x.fillText(`${m} min`, px, h - 4); last = px; } }
}
