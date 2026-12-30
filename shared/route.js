// Turns raw GPS points into a clean, rideable route: evenly spaced, smoothed, with gradients and climbs.
const R = 6371008.8, rad = Math.PI / 180;
export const STEP = 10; // metres between resampled points

export function haversine(a, b) {
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function bearing(a, b) {
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

function median(arr, half) {
  if (!half) return Float64Array.from(arr);
  const out = new Float64Array(arr.length);
  for (let i = 0; i < arr.length; i++) {
    const w = Array.from(arr.slice(Math.max(0, i - half), i + half + 1)).sort((x, y) => x - y);
    out[i] = w[w.length >> 1];
  }
  return out;
}

// Gaussian smoothing that extends the end slopes, so the start and finish heights stay put.
function gaussian(arr, sigma) {
  const n = arr.length, half = Math.ceil(sigma * 3), k = [];
  for (let i = -half; i <= half; i++) k.push(Math.exp(-(i * i) / (2 * sigma * sigma)));
  const sum = k.reduce((a, b) => a + b, 0);
  const get = i => i < 0 ? 2 * arr[0] - arr[Math.min(n - 1, -i)] : i >= n ? 2 * arr[n - 1] - arr[Math.max(0, 2 * (n - 1) - i)] : arr[i];
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = -half; j <= half; j++) s += get(i + j) * k[j + half]; out[i] = s / sum; }
  return out;
}

export function ascent(ele, threshold = 2) {
  let up = 0, down = 0, ref = ele[0];
  for (let i = 1; i < ele.length; i++) {
    const d = ele[i] - ref;
    if (d >= threshold) { up += d; ref = ele[i]; } else if (d <= -threshold) { down -= d; ref = ele[i]; }
  }
  const tail = ele[ele.length - 1] - ref;
  if (tail > 0) up += tail; else down -= tail;
  return { up, down };
}

export function buildRoute(points, { smooth = 60, length = null } = {}) {
  const pts = [];
  for (const p of points) {
    const q = { lat: +p.lat, lng: +p.lng, ele: p.ele == null ? NaN : +p.ele };
    if (!Number.isFinite(q.lat) || !Number.isFinite(q.lng)) continue;
    if (pts.length && haversine(pts[pts.length - 1], q) < 0.5) continue;
    pts.push(q);
  }
  if (pts.length < 2) throw new Error('This file has no usable track in it.');
  const known = pts.filter(p => Number.isFinite(p.ele)).length;
  if (known < pts.length) { // fill gaps between known heights
    if (!known) throw Object.assign(new Error('This route has no height data.'), { code: 'NO_ELEVATION' });
    let last = pts.find(p => Number.isFinite(p.ele)).ele;
    for (let i = 0; i < pts.length; i++) {
      if (Number.isFinite(pts[i].ele)) { last = pts[i].ele; continue; }
      let j = i; while (j < pts.length && !Number.isFinite(pts[j].ele)) j++;
      const next = j < pts.length ? pts[j].ele : last;
      for (let k = i; k < j; k++) pts[k].ele = last + (next - last) * (k - i + 1) / (j - i + 1);
      i = j - 1;
    }
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + haversine(pts[i - 1], pts[i]));
  if (length) { const k = length / cum[cum.length - 1]; for (let i = 0; i < cum.length; i++) cum[i] *= k; }
  const total = cum[cum.length - 1];
  if (total < 100) throw new Error('This route is under 100 m long.');
  const n = Math.max(2, Math.round(total / STEP) + 1), step = total / (n - 1);
  const lat = new Float64Array(n), lng = new Float64Array(n), raw = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) {
    const d = i === n - 1 ? total : i * step;
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const f = Math.min(1, Math.max(0, (d - cum[j]) / (cum[j + 1] - cum[j] || 1)));
    lat[i] = pts[j].lat + (pts[j + 1].lat - pts[j].lat) * f;
    lng[i] = pts[j].lng + (pts[j + 1].lng - pts[j].lng) * f;
    raw[i] = pts[j].ele + (pts[j + 1].ele - pts[j].ele) * f;
  }
  const ele = gaussian(median(raw, 3), smooth / step);
  const grade = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    grade[i] = Math.max(-25, Math.min(25, (ele[b] - ele[a]) / ((b - a) * step) * 100));
  }
  const { up, down } = ascent(ele);
  let max = -Infinity, min = Infinity; for (const e of ele) { if (e > max) max = e; if (e < min) min = e; }
  const route = { n, step, total, lat, lng, ele, grade, ascent: up, descent: down, maxEle: max, minEle: min };
  route.climbs = findClimbs(route);
  return route;
}

export function at(route, d) {
  d = Math.max(0, Math.min(route.total, d));
  const x = d / route.step, i = Math.min(route.n - 2, Math.floor(x)), f = x - i;
  const mix = a => a[i] + (a[i + 1] - a[i]) * f;
  return { d, lat: mix(route.lat), lng: mix(route.lng), ele: mix(route.ele), grade: mix(route.grade), i };
}

// A climb starts where the road turns up and ends at the last high point before a real descent or a long flat.
export function findClimbs(route, { minGain = 80, minLength = 1000, minGrade = 3, drop = 35, flat = 1500 } = {}) {
  const { ele, step, n } = route, climbs = [];
  let start = 0, top = 0;
  const close = () => {
    let s = start;
    // Tighten the start: skip any flat run-in below 2%.
    while (s + 50 < top && (ele[Math.min(top, s + 50)] - ele[s]) / (50 * step) < 0.02) s++;
    const gain = ele[top] - ele[s], length = (top - s) * step;
    if (gain >= minGain && length >= minLength && gain / length * 100 >= minGrade)
      climbs.push({ start: s * step, end: top * step, gain, length, avg: gain / length * 100, topEle: ele[top] });
  };
  for (let i = 1; i < n; i++) {
    if (ele[i] > ele[top]) { top = i; continue; }
    if (ele[i] < ele[start] && top === start) { start = top = i; continue; }
    if (ele[top] - ele[i] > drop || (i - top) * step > flat) { close(); start = top = i; }
  }
  close();
  return climbs;
}

// For workouts longer than the road: turn round at each end so the position stays continuous.
export function foldDistance(route, d) {
  const lap = Math.floor(d / route.total), r = d - lap * route.total;
  return lap % 2 ? { d: route.total - r, dir: -1, lap } : { d: r, dir: 1, lap };
}
