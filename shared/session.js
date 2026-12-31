// One ride: moves you along the road, runs the workout, tells the trainer what to do, records everything.
// A workout can also run without a route. Then the road is flat, and no position or height is recorded.
import { at, foldDistance } from './route.js';
import { stepSpeed } from './physics.js';
import { targetAt, duration } from './workouts.js';

const fix = (x, n) => x == null ? null : +x.toFixed(n);

export class Session {
  constructor({ route, settings, workout = null, ghost = null, startAt = Date.now() }) {
    Object.assign(this, { route, settings, ghost, startAt });
    this.workout = workout && { ...workout, total: duration(workout.steps) };
    this.t = 0; this.wt = 0; this.d = 0; this.v = 0; this.climbed = 0; this.kj = 0; this.maxPower = 0; this.maxV = 0;
    this.samples = []; this.pauses = []; this.paused = false; this.auto = true; this.idle = 0;
    this.erg = true; this.bias = 1; this.finished = false; this.workoutDone = false; this.ease = 1; this.recent = []; this.low = 0;
    this.pos = this.locate();
  }
  locate() {
    if (!this.route) return { d: this.d, lat: null, lng: null, ele: null, grade: 0, dir: 1, lap: 0 };
    const f = foldDistance(this.route, this.d), p = at(this.route, f.d);
    return { ...p, grade: p.grade * f.dir, dir: f.dir, lap: f.lap };
  }
  get stopped() { return this.paused || this.auto; }
  pause() { this.paused = true; this.v = 0; }
  resume() { this.paused = false; this.auto = false; this.idle = 0; }
  skip() { const x = this.workout && targetAt(this.workout.steps, this.wt); if (x) this.wt = x.step.start + x.step.dur; }

  tick(dt, sensors, now = Date.now()) {
    const power = Math.max(0, sensors.power || 0);
    this.sensors = { ...sensors, power };
    this.recent.push([now, power]); while (this.recent.length && now - this.recent[0][0] > 3000) this.recent.shift();
    if (this.paused || this.finished) return;
    const pedalling = power >= 10;
    if (this.auto) { if (!pedalling) return; this.auto = false; this.idle = 0; }
    this.idle = pedalling ? 0 : this.idle + dt;
    this.v = stepSpeed(this.v, power, this.pos.grade, this.pos.ele ?? 0, dt, this.settings);
    const limit = this.workout && !this.workoutDone ? 5 : 3;
    if (this.idle > limit && (this.v < 0.3 || (this.workout && !this.workoutDone))) { this.auto = true; this.v = 0; return; }

    const before = this.pos;
    this.t += dt; this.d += this.v * dt; this.kj += power * dt / 1000;
    this.pos = this.locate();
    if (this.pos.ele > before.ele && this.pos.lap === before.lap) this.climbed += this.pos.ele - before.ele;
    this.maxPower = Math.max(this.maxPower, power); this.maxV = Math.max(this.maxV, this.v);

    if (this.workout && !this.workoutDone) {
      this.wt += dt;
      if (this.wt >= this.workout.total) { this.workoutDone = true; this.finished = true; }
    } else if (this.route && !this.workout && this.d >= this.route.total && !this.extended) { this.finished = true; }

    // If your cadence collapses against a fixed target, let the target go and bring it back as you recover.
    const cad = sensors.cadence;
    if (cad != null && this.target() > 0.6 * this.settings.ftp) {
      this.low = cad < 45 ? this.low + dt : 0;
      if (this.low > 3) this.ease = Math.max(0.4, this.ease - 0.25 * dt); else if (cad > 60) this.ease = Math.min(1, this.ease + 0.12 * dt);
    } else this.ease = Math.min(1, this.ease + 0.12 * dt);

    const last = this.samples[this.samples.length - 1];
    if (!last || now - last.t >= 990) this.samples.push({
      t: now, lat: fix(this.pos.lat, 6), lng: fix(this.pos.lng, 6), e: fix(this.pos.ele, 1), d: +this.d.toFixed(1), v: +this.v.toFixed(2),
      p: Math.round(power), hr: sensors.hr || null, c: sensors.cadence ?? null, g: +this.pos.grade.toFixed(1), w: this.target() ? Math.round(this.target()) : null, s: +this.t.toFixed(1),
    });
  }
  keepRiding() { this.finished = false; this.extended = true; }
  power3s() { const r = this.recent; return r.length ? Math.round(r.reduce((a, x) => a + x[1], 0) / r.length) : 0; }

  current() { return this.workout && !this.workoutDone ? targetAt(this.workout.steps, this.wt) : null; }
  target() { const c = this.current(); return c && this.erg && c.frac != null ? c.frac * this.settings.ftp * this.bias : 0; }
  // What the trainer should do right now.
  command() {
    const w = this.target();
    if (w && !this.stopped) return { mode: 'power', watts: Math.round(w * this.ease) };
    if (w) return { mode: 'power', watts: 50 };
    const g = this.pos.grade, s = this.settings;
    return { mode: 'slope', grade: +(g * (g >= 0 ? (s.climbFeel ?? 1) : (s.descentFeel ?? 0.5))).toFixed(2) };
  }

  ghostAt(t = this.t) {
    const k = this.ghost?.track; if (!k?.length) return null;
    if (t >= k[k.length - 1][0]) return k[k.length - 1][1];
    let lo = 0, hi = k.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m][0] <= t) lo = m; else hi = m; }
    return k[lo][1] + (k[hi][1] - k[lo][1]) * (t - k[lo][0]) / (k[hi][0] - k[lo][0] || 1);
  }
  ghostGap() { // seconds: positive means you are ahead
    const k = this.ghost?.track; if (!k?.length || this.d <= 0 || this.d > k[k.length - 1][1]) return null;
    let lo = 0, hi = k.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m][1] < this.d) lo = m; else hi = m; }
    return k[lo][0] + (k[hi][0] - k[lo][0]) * (this.d - k[lo][1]) / (k[hi][1] - k[lo][1] || 1) - this.t;
  }
  summary() { return summarise(this.samples, { climbed: this.climbed, kj: this.kj }); }
}

export function summarise(samples, extra = {}) {
  if (!samples.length) return null;
  const p = samples.map(s => s.p), hr = samples.map(s => s.hr).filter(Boolean), c = samples.map(s => s.c).filter(x => x > 0);
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  let acc = 0, sum = 0, n = 0, best = {};
  for (let i = 0; i < p.length; i++) { acc += p[i]; if (i >= 30) acc -= p[i - 30]; if (i >= 29) { sum += (acc / 30) ** 4; n++; } }
  for (const w of [60, 300, 1200]) { let a = 0, m = 0; for (let i = 0; i < p.length; i++) { a += p[i]; if (i >= w) a -= p[i - w]; if (i >= w - 1) m = Math.max(m, a / w); } best[w] = p.length >= w ? Math.round(m) : null; }
  const last = samples[samples.length - 1];
  const moving = last.s ?? samples.length, kj = extra.kj ?? p.reduce((a, b) => a + b, 0) / 1000;
  return { moving, elapsed: (last.t - samples[0].t) / 1000, distance: last.d, avgSpeed: last.d / (moving || 1), maxSpeed: Math.max(...samples.map(s => s.v)), avgPower: Math.round(avg(p)), normalised: n ? Math.round((sum / n) ** 0.25) : Math.round(avg(p)), maxPower: Math.max(...p), avgHr: hr.length ? Math.round(avg(hr)) : null, maxHr: hr.length ? Math.max(...hr) : null, avgCadence: c.length ? Math.round(avg(c)) : null, climbed: Math.round(extra.climbed ?? 0), kj: Math.round(kj), best };
}
