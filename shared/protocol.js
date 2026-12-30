// Bluetooth message formats: Tacx FE-C over Bluetooth (older Neo firmware), FTMS (newer), cycling power and heart rate.
export const UUID = {
  FEC: '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e', FEC_RX: '6e40fec2-b5a3-f393-e0a9-e50e24dcca9e', FEC_TX: '6e40fec3-b5a3-f393-e0a9-e50e24dcca9e',
  FTMS: 0x1826, FTMS_BIKE: 0x2ad2, FTMS_CONTROL: 0x2ad9, FTMS_STATUS: 0x2ada,
  POWER: 0x1818, POWER_MEASURE: 0x2a63, HR: 0x180d, HR_MEASURE: 0x2a37, BATTERY: 0x180f,
};
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- Tacx FE-C ---------- */
function ant(payload) {
  const m = [0xa4, 0x09, 0x4f, 0x05, ...payload];
  m.push(m.reduce((a, b) => a ^ b, 0));
  return Uint8Array.from(m);
}
export const fec = {
  user({ rider, bike }) { // page 55: lets the trainer scale hills to your weight
    const r = clamp(Math.round(rider * 100), 0, 65533), b = clamp(Math.round(bike / 0.05), 0, 1000);
    return ant([0x37, r & 255, r >> 8, 0xff, ((b & 15) << 4) | 0x0f, (b >> 4) & 255, 70, 0x00]);
  },
  slope(grade, crr = 0.004) { // page 51
    const g = clamp(Math.round((grade + 200) * 100), 0, 40000), c = clamp(Math.round(crr / 5e-5), 0, 254);
    return ant([0x33, 0xff, 0xff, 0xff, 0xff, g & 255, g >> 8, c]);
  },
  wind(cda = 0.32, rho = 1.2) { // page 50: drag coefficient, no wind, no drafting
    return ant([0x32, 0xff, 0xff, 0xff, 0xff, clamp(Math.round(0.5 * rho * cda / 0.01), 0, 186), 127, 100]);
  },
  power(watts) { // page 49, quarter watts
    const p = clamp(Math.round(watts * 4), 0, 4000 * 4);
    return ant([0x31, 0xff, 0xff, 0xff, 0xff, 0xff, p & 255, p >> 8]);
  },
};

// Bluetooth can split a message over two packets, so keep the leftovers.
export class FecParser {
  constructor() { this.buf = []; }
  push(view) {
    for (let i = 0; i < view.byteLength; i++) this.buf.push(view.getUint8(i));
    const out = {};
    while (this.buf.length) {
      if (this.buf[0] !== 0xa4) { this.buf.shift(); continue; }
      if (this.buf.length < 2) break;
      const len = this.buf[1] + 4;
      if (len > 24) { this.buf.shift(); continue; }
      if (this.buf.length < len) break;
      const m = this.buf.slice(0, len);
      if (m.reduce((a, b) => a ^ b, 0) !== 0) { this.buf.shift(); continue; }
      this.buf.splice(0, len);
      const p = m.slice(4, 12);
      if (p[0] === 0x19) { // page 25: trainer data
        const w = p[5] | ((p[6] & 15) << 8);
        if (w !== 0xfff) out.power = w;
        if (p[2] !== 0xff) out.cadence = p[2];
      } else if (p[0] === 0x10) { // page 16: general data
        const s = p[4] | (p[5] << 8);
        if (s !== 0xffff) out.wheelSpeed = s / 1000;
        if (p[6] !== 0xff && (p[7] & 3)) out.hr = p[6];
      }
    }
    return out;
  }
}

/* ---------- FTMS ---------- */
export const ftms = {
  requestControl: () => Uint8Array.from([0x00]),
  start: () => Uint8Array.from([0x07]),
  power(watts) { const v = new DataView(new ArrayBuffer(3)); v.setUint8(0, 0x05); v.setInt16(1, clamp(Math.round(watts), 0, 4000), true); return new Uint8Array(v.buffer); },
  slope(grade, crr = 0.004, cda = 0.32, rho = 1.2) {
    const v = new DataView(new ArrayBuffer(7));
    v.setUint8(0, 0x11); v.setInt16(1, 0, true); v.setInt16(3, clamp(Math.round(grade * 100), -4000, 4000), true);
    v.setUint8(5, clamp(Math.round(crr / 0.0001), 0, 255)); v.setUint8(6, clamp(Math.round(0.5 * rho * cda / 0.01), 0, 255));
    return new Uint8Array(v.buffer);
  },
};

export function parseFtmsBike(v) {
  const f = v.getUint16(0, true), out = {}; let i = 2;
  const has = b => f & (1 << b);
  if (!has(0)) { out.wheelSpeed = v.getUint16(i, true) / 360; i += 2; }
  if (has(1)) i += 2;
  if (has(2)) { out.cadence = v.getUint16(i, true) / 2; i += 2; }
  if (has(3)) i += 2;
  if (has(4)) i += 3;
  if (has(5)) i += 2;
  if (has(6)) { out.power = v.getInt16(i, true); i += 2; }
  if (has(7)) i += 2;
  if (has(8)) i += 5;
  if (has(9)) { const h = v.getUint8(i); if (h) out.hr = h; }
  return out;
}

/* ---------- Cycling power ---------- */
export class PowerParser {
  push(v, now = Date.now()) {
    const f = v.getUint16(0, true), out = { power: v.getInt16(2, true) }; let i = 4;
    if (f & 1) i += 1;
    if (f & 4) i += 2;
    if (f & 16) i += 6;
    if (f & 32 && v.byteLength >= i + 4) {
      const revs = v.getUint16(i, true), t = v.getUint16(i + 2, true);
      if (this.last) {
        const dr = (revs - this.last.revs) & 0xffff, dt = ((t - this.last.t) & 0xffff) / 1024;
        if (dr && dt > 0) { const c = dr / dt * 60; if (c < 220) this.cadence = Math.round(c); this.seen = now; }
        else if (now - this.seen > 2500) this.cadence = 0;
      } else { this.seen = now; }
      this.last = { revs, t };
      if (this.cadence != null) out.cadence = this.cadence;
    }
    return out;
  }
}

export function parseHeartRate(v) {
  return v.getUint8(0) & 1 ? v.getUint16(1, true) : v.getUint8(1);
}
