// Speed on the road from power, gradient, weight, rolling resistance and air drag.
export const DEFAULTS = { rider: 75, bike: 8.5, crr: 0.004, cda: 0.32, efficiency: 0.975, maxSpeed: 75 / 3.6 };
const G = 9.80665;

export function airDensity(ele) { return 1.225 * Math.exp(-(ele || 0) / 8500); }

export function stepSpeed(v, power, gradePct, ele, dt, opts = {}) {
  const o = { ...DEFAULTS, ...opts }, m = o.rider + o.bike, mEff = m + 1.2; // wheels add a little inertia
  const slope = Math.atan(gradePct / 100), rho = airDensity(ele);
  const resist = m * G * (Math.sin(slope) + o.crr * Math.cos(slope));
  const p = Math.max(0, power) * o.efficiency;
  for (let left = dt; left > 1e-9;) {
    const h = Math.min(0.02, left); left -= h;
    const f = p / Math.max(v, 0.3) - resist - 0.5 * rho * o.cda * v * v;
    v = Math.max(0, Math.min(o.maxSpeed, v + f / mEff * h));
  }
  return v;
}
