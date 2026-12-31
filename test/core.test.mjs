import test from 'node:test'; import assert from 'node:assert/strict';
import { buildRoute, at, foldDistance } from '../shared/route.js';
import { stepSpeed } from '../shared/physics.js';
import { fec, FecParser, ftms, parseFtmsBike, PowerParser, parseHeartRate } from '../shared/protocol.js';
import { parseWorkout, LIBRARY, duration, load, parseZwo, parseDuration, targetAt } from '../shared/workouts.js';
import { Session } from '../shared/session.js';
const hex = u => Buffer.from(u).toString('hex'), dv = b => new DataView(Uint8Array.from(b).buffer);
const line = (km, pct) => Array.from({ length: km * 20 + 1 }, (_, i) => ({ lat: 45 + i * 50 / 111195, lng: 6, ele: 500 + i * 50 * pct / 100 }));
const cfg = { rider: 75, bike: 8, ftp: 250 };

test('a constant slope comes out at the right length and gradient', () => {
  const r = buildRoute(line(10, 7)); assert.ok(Math.abs(r.total - 10000) < 30); assert.ok(Math.abs(at(r, 5000).grade - 7) < 0.1); assert.ok(Math.abs(r.ascent - 700) < 8);
  assert.equal(r.climbs.length, 1); assert.ok(Math.abs(at(r, 0).ele - 500) < 2 && Math.abs(at(r, r.total).ele - 1200) < 2);
});
test('noisy heights are smoothed without changing the climb', () => {
  const noisy = line(12, 7).map((p, i) => ({ ...p, ele: p.ele + Math.sin(i * 1.7) * 3 + (i % 37 === 0 ? 8 : 0) })), r = buildRoute(noisy, { smooth: 120 });
  assert.ok(Math.max(...r.grade) < 13, Math.max(...r.grade)); assert.ok(Math.abs(r.ascent - 840) < 45, r.ascent); assert.ok(Math.abs(buildRoute(noisy, { length: 12500 }).total - 12500) < 1);
});
test('steady speeds match standard cycling physics', () => {
  const run = (p, g) => { let v = 5; for (let i = 0; i < 400; i++) v = stepSpeed(v, p, g, 100, 1, { rider: 75, bike: 8 }); return v * 3.6; };
  assert.ok(Math.abs(run(200, 0) - 34.3) < 1.2, run(200, 0)); assert.ok(Math.abs(run(250, 8) - 12.4) < 0.6, run(250, 8)); assert.ok(run(0, -6) > 45); assert.equal(run(0, 5), 0); assert.ok(run(80, 15) > 1.5);
});
test('trainer messages have the documented bytes', () => {
  assert.equal(hex(fec.slope(0, 0.004)).slice(8, 24), '33ffffffff204e50'); // 0% = 20000
  assert.equal(hex(fec.slope(7.25)).slice(18, 22), 'f550'); assert.equal(hex(fec.power(250)).slice(8, 24), '31ffffffffffe803');
  for (const m of [fec.slope(-5), fec.power(133), fec.user({ rider: 75, bike: 8.5 }), fec.wind()]) { assert.equal(m.length, 13); assert.equal(m.reduce((a, b) => a ^ b, 0), 0); }
  assert.equal(hex(ftms.power(250)), '05fa00'); assert.equal(hex(ftms.slope(7.25)).slice(0, 10), '110000d502');
});
test('trainer data is read, even split across packets', () => {
  const p = [0x19, 1, 88, 0, 0, 0x04, 0x31, 0x20], m = [0xa4, 9, 0x4e, 5, ...p]; m.push(m.reduce((a, b) => a ^ b, 0));
  const f = new FecParser(); assert.deepEqual(f.push(dv(m.slice(0, 7))), {}); assert.deepEqual(f.push(dv(m.slice(7))), { power: 260, cadence: 88 });
  assert.deepEqual(f.push(dv([1, 2, 0xa4, 9, ...m.slice(2)])), { power: 260, cadence: 88 });
  const b = parseFtmsBike(dv([0x44, 0x02, 0x10, 0x0e, 0xb4, 0, 0x04, 0x01, 142])); assert.deepEqual(b, { wheelSpeed: 10, cadence: 90, power: 260, hr: 142 });
  const pp = new PowerParser(); pp.push(dv([0x20, 0, 200, 0, 10, 0, 0, 4]), 0); assert.equal(pp.push(dv([0x20, 0, 210, 0, 12, 0, 0x56, 0x09]), 1300).cadence, 90);
  assert.equal(parseHeartRate(dv([0, 151])), 151); assert.equal(parseHeartRate(dv([1, 0x2c, 1])), 300);
});
test('workout text is understood and mistakes are explained', () => {
  assert.equal(parseDuration('1m30'), 90); assert.equal(parseDuration('1h5m'), 3900); assert.ok(Number.isNaN(parseDuration('five')));
  const s = parseWorkout('10m 50-70%, 2x(3x(2m 95%, 1m 105%), 4m 50%), 5m 125w', 250); assert.equal(duration(s), 600 + 2 * (540 + 240) + 300); assert.equal(s.at(-1).from, 0.5);
  assert.ok(Math.abs(targetAt(s, 300).frac - 0.6) < 1e-9); for (const bad of ['5m', '3x(5m 90%', 'abc 90%', '5m fast', '']) assert.throws(() => parseWorkout(bad));
});
test('every built-in workout is valid and sensible', () => {
  assert.equal(new Set(LIBRARY.map(w => w.id)).size, LIBRARY.length);
  for (const w of LIBRARY) { const s = parseWorkout(w.text), m = duration(s) / 60, l = load(s); assert.ok(m >= 25 && m <= 100, `${w.name} ${m}`); if (!w.test) assert.ok(l.intensity > 0.45 && l.intensity < 1.02, `${w.name} ${l.intensity}`); }
});
test('Zwift workout files import', () => {
  const z = parseZwo('<workout_file><name>T</name><workout><Warmup Duration="600" PowerLow="0.5" PowerHigh="0.75"/><IntervalsT Repeat="4" OnDuration="60" OffDuration="120" OnPower="1.2" OffPower="0.5"/><SteadyState Duration="300" Power="0.6"/></workout></workout_file>');
  assert.equal(duration(parseWorkout(z.text)), 600 + 4 * 180 + 300);
});
test('a free ride follows the road, pauses and finishes', () => {
  const r = buildRoute(line(2, 6)), s = new Session({ route: r, settings: cfg }); let now = 0; const go = (n, p) => { for (let i = 0; i < n && !s.finished; i++) { now += 1000; s.tick(1, { power: p, cadence: p ? 85 : 0, hr: 140 }, now); } };
  go(5, 0); assert.equal(s.t, 0); go(60, 240); assert.ok(Math.abs(s.command().grade - 6) < 0.2 && s.command().mode === 'slope'); const d = s.d; go(60, 0); assert.ok(s.auto && s.v === 0 && s.d - d < 60);
  go(2000, 240); assert.ok(s.finished && s.d >= r.total); assert.ok(Math.abs(s.climbed - 120) < 6); s.keepRiding(); go(120, 240); assert.ok(s.pos.dir === -1 && s.pos.grade < 0);
});
test('a workout holds target power, eases when the cadence collapses, and ends', () => {
  const r = buildRoute(line(3, 5)), steps = parseWorkout('1m 60%, 2m 100%, 1m free, 1m 50%'), s = new Session({ route: r, settings: cfg, workout: { name: 'x', steps } }); let now = 0; const go = (n, p, c = 88) => { for (let i = 0; i < n; i++) { now += 1000; s.tick(1, { power: p, cadence: c }, now); } };
  go(30, 150); assert.deepEqual(s.command(), { mode: 'power', watts: 150 }); go(40, 250); assert.equal(s.command().watts, 250); s.bias = 0.9; assert.equal(s.command().watts, 225); s.bias = 1;
  go(6, 100, 35); assert.ok(s.command().watts < 200); go(20, 250, 88); assert.equal(s.command().watts, 250); s.skip(); go(2, 200); assert.equal(s.command().mode, 'slope'); go(130, 150); assert.ok(s.workoutDone && s.finished);
});
test('a workout runs without a route, on the flat, and records no position', () => {
  const s = new Session({ route: null, settings: cfg, workout: { name: 'x', steps: parseWorkout('1m 60%, 1m free') } }); let now = 0; const go = (n, p) => { for (let i = 0; i < n; i++) { now += 1000; s.tick(1, { power: p, cadence: 88 }, now); } };
  go(30, 150); assert.deepEqual(s.command(), { mode: 'power', watts: 150 }); go(40, 200); assert.deepEqual(s.command(), { mode: 'slope', grade: 0 }); go(60, 200); assert.ok(s.workoutDone && s.finished);
  assert.ok(s.samples.length > 100 && s.samples.every(x => x.lat === null && x.lng === null && x.e === null && x.g === 0)); const u = s.summary(); assert.ok(u.distance > 500 && u.climbed === 0 && u.avgPower > 150); s.keepRiding(); go(60, 200); assert.ok(!s.finished && s.d > u.distance);
});
test('the ghost gap has the right sign', () => {
  const r = buildRoute(line(5, 0)), s = new Session({ route: r, settings: cfg, ghost: { track: [[0, 0], [1000, 5000]] } }); let now = 0; for (let i = 0; i < 120; i++) { now += 1000; s.tick(1, { power: 250, cadence: 90 }, now); }
  assert.ok(s.d > s.ghostAt() && s.ghostGap() > 0); assert.equal(foldDistance(r, r.total + 100).dir, -1);
});
