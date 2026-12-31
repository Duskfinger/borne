// A small reader and writer for FIT files, the format bike computers use.
const EPOCH = Date.UTC(1989, 11, 31) / 1000, T = [0x0000, 0xCC01, 0xD801, 0x1400, 0xF001, 0x3C00, 0x2800, 0xE401, 0xA001, 0x6C00, 0x7800, 0xB401, 0x5000, 0x9C01, 0x8801, 0x4400];
export function crc(buf, c = 0) { for (const b of buf) { c = (c >> 4) & 0x0FFF ^ T[c & 15] ^ T[b & 15]; c = (c >> 4) & 0x0FFF ^ T[c & 15] ^ T[b >> 4]; } return c; }
export const time = d => Math.round(d / 1000) - EPOCH;

// type: [base type code, size, write method, blank value]
const E = [0x00, 1, 'writeUInt8', 0xFF], U8 = [0x02, 1, 'writeUInt8', 0xFF], U16 = [0x84, 2, 'writeUInt16LE', 0xFFFF], S16 = [0x83, 2, 'writeInt16LE', 0x7FFF], U32 = [0x86, 4, 'writeUInt32LE', 0xFFFFFFFF], S32 = [0x85, 4, 'writeInt32LE', 0x7FFFFFFF], Z32 = [0x8C, 4, 'writeUInt32LE', 0];
export class FitWriter {
  constructor() { this.parts = []; this.defs = new Map(); }
  // fields: [number, type, value, scale, offset]. Blank values are written as "not recorded".
  message(global, fields) {
    const shape = `${global}:${fields.map(f => `${f[0]}/${f[1][0]}`).join()}`; let local = this.defs.get(shape);
    if (local == null) {
      local = this.defs.size; if (local > 15) throw new Error('Too many message types'); this.defs.set(shape, local);
      const d = Buffer.alloc(6 + fields.length * 3); d[0] = 0x40 | local; d.writeUInt16LE(global, 3); d[5] = fields.length; fields.forEach(([n, t], i) => { d[6 + i * 3] = n; d[7 + i * 3] = t[1]; d[8 + i * 3] = t[0]; }); this.parts.push(d);
    }
    const b = Buffer.alloc(1 + fields.reduce((s, f) => s + f[1][1], 0)); b[0] = local; let o = 1;
    for (const [, t, v, scale = 1, offset = 0] of fields) { const max = t[2].includes('UInt') ? 2 ** (t[1] * 8) - 1 : 2 ** (t[1] * 8 - 1) - 1, x = v == null || !Number.isFinite(v) ? t[3] : Math.max(t[2].includes('UInt') ? 0 : -max, Math.min(max - 1, Math.round((v + offset) * scale))); b[t[2]](x, o); o += t[1]; }
    this.parts.push(b);
  }
  finish() { const data = Buffer.concat(this.parts), h = Buffer.alloc(14); h[0] = 14; h[1] = 0x20; h.writeUInt16LE(21195, 2); h.writeUInt32LE(data.length, 4); h.write('.FIT', 8, 'latin1'); h.writeUInt16LE(crc(h.subarray(0, 12)), 12); const all = Buffer.concat([h, data]), c = Buffer.alloc(2); c.writeUInt16LE(crc(all)); return Buffer.concat([all, c]); }
}

export function writeRide({ samples: S, summary: U }) {
  const w = new FitWriter(), k = 2 ** 31 / 180, start = time(S[0].t), end = time(S[S.length - 1].t), timer = (at, type) => w.message(21, [[253, U32, at], [0, E, 0], [1, E, type]]);
  w.message(0, [[0, E, 4], [1, U16, 255], [2, U16, 1], [3, Z32, start], [4, U32, start]]);
  w.message(23, [[253, U32, start], [0, U8, 0], [2, U16, 255], [4, U16, 1], [5, U16, 0.3, 100]]);
  timer(start, 0); let prev = null;
  for (const s of S) {
    if (prev && s.t - prev.t > 4000) { timer(time(prev.t), 4); timer(time(s.t), 0); }
    w.message(20, [[253, U32, time(s.t)], [0, S32, s.lat == null ? null : s.lat * k], [1, S32, s.lng == null ? null : s.lng * k], [78, U32, s.e, 5, 500], [5, U32, s.d, 100], [73, U32, s.v, 1000], [7, U16, s.p], [3, U8, s.hr || null], [4, U8, s.c], [9, S16, s.g, 100]]); prev = s;
  }
  timer(end, 4);
  w.message(19, [[254, U16, 0], [253, U32, end], [0, E, 9], [1, E, 1], [2, U32, start], [7, U32, U.elapsed, 1000], [8, U32, U.moving, 1000], [9, U32, U.distance, 100], [11, U16, U.kj], [15, U8, U.avgHr], [16, U8, U.maxHr], [17, U8, U.avgCadence], [19, U16, U.avgPower], [20, U16, U.maxPower], [21, U16, U.climbed], [25, E, 2], [33, U16, U.normalised], [39, E, 58], [41, U32, U.kj, 1000], [110, U32, U.avgSpeed, 1000], [111, U32, U.maxSpeed, 1000]]);
  w.message(18, [[254, U16, 0], [253, U32, end], [0, E, 8], [1, E, 1], [2, U32, start], [5, E, 2], [6, E, 58], [7, U32, U.elapsed, 1000], [8, U32, U.moving, 1000], [9, U32, U.distance, 100], [11, U16, U.kj], [16, U8, U.avgHr], [17, U8, U.maxHr], [18, U8, U.avgCadence], [20, U16, U.avgPower], [21, U16, U.maxPower], [22, U16, U.climbed], [25, U16, 0], [26, U16, 1], [28, E, 0], [34, U16, U.normalised], [48, U32, U.kj, 1000], [124, U32, U.avgSpeed, 1000], [125, U32, U.maxSpeed, 1000]]);
  w.message(34, [[253, U32, end], [0, U32, U.moving, 1000], [1, U16, 1], [2, E, 0], [3, E, 26], [4, E, 1], [5, U32, end - new Date(S[S.length - 1].t).getTimezoneOffset() * 60]]);
  return w.finish();
}

export function readTrack(buf) { // just the GPS track and course name
  const bad = () => new Error('This FIT file is damaged.'), head = buf[0], end = Math.min(buf.length, head + buf.readUInt32LE(4)), defs = new Map(), points = []; let name = null, o = head; const k = 180 / 2 ** 31;
  const get = (p, size, le, signed) => { if (size !== 4 && size !== 2) return null; const v = signed ? (size === 4 ? (le ? buf.readInt32LE(p) : buf.readInt32BE(p)) : (le ? buf.readInt16LE(p) : buf.readInt16BE(p))) : (size === 4 ? (le ? buf.readUInt32LE(p) : buf.readUInt32BE(p)) : (le ? buf.readUInt16LE(p) : buf.readUInt16BE(p))); return v === (signed ? 2 ** (size * 8 - 1) - 1 : 2 ** (size * 8) - 1) ? null : v; };
  while (o < end) {
    const h = buf[o++];
    if (!(h & 0x80) && h & 0x40) {
      if (o + 5 > end) throw bad(); const le = buf[o + 1] === 0, n = buf[o + 4], d = { le, global: le ? buf.readUInt16LE(o + 2) : buf.readUInt16BE(o + 2), fields: [], size: 0 }; o += 5;
      for (let i = 0; i < n; i++, o += 3) { d.fields.push([buf[o], d.size, buf[o + 1]]); d.size += buf[o + 1]; } if (h & 0x20) { const m = buf[o++]; for (let i = 0; i < m; i++, o += 3) d.size += buf[o + 1]; } defs.set(h & 15, d); continue;
    }
    const d = defs.get(h & 0x80 ? h >> 5 & 3 : h & 15); if (!d || o + d.size > end) throw bad(); const f = n => d.fields.find(x => x[0] === n);
    if (d.global === 20) { const a = f(0), b = f(1), e = f(78) || f(2), lat = a && get(o + a[1], a[2], d.le, true), lng = b && get(o + b[1], b[2], d.le, true), raw = e && get(o + e[1], e[2], d.le, false); if (lat != null && lng != null) points.push({ lat: lat * k, lng: lng * k, ele: raw == null ? null : raw / 5 - 500 }); }
    if (d.global === 31) { const n = f(5); if (n) name = buf.toString('utf8', o + n[1], o + n[1] + n[2]).replace(/\0.*$/s, '') || null; }
    o += d.size;
  }
  return { name, points };
}
