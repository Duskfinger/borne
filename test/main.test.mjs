import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
import { PNG } from 'pngjs';
import { readRoute, writeFit } from '../main/files.js';
import { stitch, planRoad, trimToSummit, addHeights, pixel } from '../main/sources.js';
import { CATALOG } from '../main/catalog.js';
import { Strava, PORT } from '../main/strava.js';
import { Store, safeId } from '../main/store.js';
import { buildRoute, haversine } from '../shared/route.js';
import { Session } from '../shared/session.js';
import { parseWorkout } from '../shared/workouts.js';

// A made-up hairpin climb and a made-up rider
const climb = Array.from({ length: 700 }, (_, i) => ({ lat: 45 + i * 0.00012, lng: 6 + Math.sin(i / 25) * 0.004, ele: 700 + i * 1.1 }));
function rideIt() {
  const route = buildRoute(climb), s = new Session({ route, settings: { rider: 75, bike: 8, ftp: 250 } });
  for (let t = 0; t < 9000 && !s.finished; t++) s.tick(1, { power: 220 + Math.round(Math.sin(t / 40) * 30), hr: 130 + Math.min(35, t / 30 | 0), cadence: 80 }, 1.8e12 + t * 1000 + (t > 900 ? 60000 : 0));
  return { route, ride: { samples: s.samples, summary: s.summary() } };
}
const python = ['python3', 'python'].find(p => { try { execFileSync(p, ['-c', 'import fitdecode'], { stdio: 'ignore' }); return true; } catch { return false; } }); // on Windows, python3 is often only a shortcut to the Microsoft Store
test('a ride writes a FIT file that reads back the same', () => {
  const { route, ride } = rideIt(), buf = writeFit(ride), back = readRoute(buf, 'x.fit');
  assert.equal(back.points.length, ride.samples.length); assert.ok(haversine(back.points[0], ride.samples[0]) < 0.2); assert.ok(Math.abs(back.points.at(-1).ele - ride.samples.at(-1).e) < 0.2); assert.ok(Math.abs(ride.samples.at(-1).d - route.total) < 15);
  assert.throws(() => readRoute(buf.subarray(0, 300), 'x.fit')); const blank = writeFit({ ...ride, samples: ride.samples.map(s => ({ ...s, hr: null, c: null })), summary: { ...ride.summary, avgHr: null, maxHr: null, avgCadence: null } }); assert.equal(readRoute(blank, 'x.fit').points.length, ride.samples.length);
});
test('an independent FIT reader agrees', { skip: !python && 'needs Python with fitdecode' }, () => {
  const { route, ride } = rideIt(), out = path.join(os.tmpdir(), 'borne-test.fit'); fs.writeFileSync(out, writeFit(ride));
  const py = JSON.parse(execFileSync(python, ['-c', `
import fitdecode,json,sys
r=[];s={};lap={};act={};kinds=[];ev=[]
v=lambda m:{x.name:(x.value if isinstance(x.value,(int,float,str)) else str(x.value)) for x in m.fields}
with fitdecode.FitReader(sys.argv[1],check_crc=fitdecode.CrcCheck.RAISE) as f:
  for m in f:
    if isinstance(m,fitdecode.FitDataMessage):
      kinds.append(m.name)
      if m.name=='record': r.append(v(m))
      if m.name=='session': s=v(m)
      if m.name=='lap': lap=v(m)
      if m.name=='activity': act=v(m)
      if m.name=='event': ev.append(m.get_value('event_type'))
      if m.name=='file_id': fid=v(m)
print(json.dumps({'n':len(r),'last':r[-1],'s':s,'lap':lap,'act':act,'ev':ev,'fid':fid,'kinds':sorted(set(kinds))}))`, out]).toString()), U = ride.summary, S = ride.samples.at(-1);
  assert.equal(py.n, ride.samples.length); assert.deepEqual(py.kinds, ['activity', 'device_info', 'event', 'file_id', 'lap', 'record', 'session']); assert.deepEqual(py.ev, ['start', 'stop_all', 'start', 'stop_all']); assert.equal(py.fid.type, 'activity');
  assert.equal(py.s.sport, 'cycling'); assert.equal(py.s.sub_sport, 'virtual_activity'); assert.ok(Math.abs(py.s.total_distance - U.distance) < 0.1); assert.equal(py.s.avg_power, U.avgPower); assert.equal(py.s.normalized_power, U.normalised); assert.equal(py.s.total_ascent, U.climbed); assert.equal(py.s.max_heart_rate, U.maxHr); assert.ok(Math.abs(py.s.enhanced_avg_speed - U.avgSpeed) < 0.01); assert.ok(Math.abs(py.s.total_timer_time - U.moving) < 0.01);
  assert.equal(py.lap.avg_power, U.avgPower); assert.equal(py.lap.sub_sport, 'virtual_activity'); assert.equal(py.act.type, 'manual'); assert.equal(py.act.event, 'activity'); assert.equal(py.last.power, S.p); assert.equal(py.last.heart_rate, S.hr); assert.ok(Math.abs(py.last.enhanced_altitude - S.e) < 0.2 && Math.abs(py.last.enhanced_speed - S.v) < 0.01 && Math.abs(py.last.grade - S.g) < 0.02); assert.ok(route.total > 5000);
});
test('a workout without a map leaves positions out of the FIT file', { skip: !python && 'needs Python with fitdecode' }, () => {
  const s = new Session({ route: null, settings: { rider: 75, bike: 8, ftp: 250 }, workout: { name: 'x', steps: parseWorkout('2m 60%') } }); for (let t = 0; t < 150; t++) s.tick(1, { power: 150, hr: 120, cadence: 85 }, 1.8e12 + t * 1000);
  const buf = writeFit({ samples: s.samples, summary: s.summary() }), out = path.join(os.tmpdir(), 'borne-test-nomap.fit'); fs.writeFileSync(out, buf); assert.throws(() => readRoute(buf, 'x.fit'), /no GPS track/);
  const r = JSON.parse(execFileSync(python, ['-c', `
import fitdecode,json,sys
with fitdecode.FitReader(sys.argv[1],check_crc=fitdecode.CrcCheck.RAISE) as f:
  print(json.dumps([[m.get_value(k,fallback=None) for k in ('position_lat','position_long','enhanced_altitude','power','heart_rate')] for m in f if isinstance(m,fitdecode.FitDataMessage) and m.name=='record']))`, out]).toString());
  assert.equal(r.length, s.samples.length); assert.ok(r.every(x => x[0] === null && x[1] === null && x[2] === null)); assert.deepEqual(r.at(-1).slice(3), [150, 120]);
});
test('GPX and TCX files are read, and bad files get a clear message', () => {
  const g = readRoute(Buffer.from('<?xml version="1.0"?><gpx><trk><name>Test &amp; hill</name><trkseg><trkpt lat="45" lon="6"><ele>500</ele></trkpt><trkpt lat="45.01" lon="6"/></trkseg></trk></gpx>'), 'a.gpx'); assert.equal(g.name, 'Test & hill'); assert.equal(g.points[1].ele, null);
  const t = readRoute(Buffer.from('<TrainingCenterDatabase><Courses><Course><Name>C</Name><Track><Trackpoint><Position><LatitudeDegrees>45</LatitudeDegrees><LongitudeDegrees>6</LongitudeDegrees></Position><AltitudeMeters>3</AltitudeMeters></Trackpoint></Track></Course></Courses></TrainingCenterDatabase>'), 'a.tcx'); assert.equal(t.points[0].ele, 3);
  assert.throws(() => readRoute(Buffer.from('hello'), 'a.gpx'), /isn’t a GPX/);
});
test('the library entries are complete', () => {
  assert.equal(new Set(CATALOG.map(c => c.id)).size, CATALOG.length);
  for (const c of CATALOG) { assert.ok(c.via.every(p => p?.length === 2), c.id); let crow = 0; for (let i = 1; i < c.via.length; i++) crow += haversine({ lng: c.via[i - 1][0], lat: c.via[i - 1][1] }, { lng: c.via[i][0], lat: c.via[i][1] }) / 1000; if (c.km) assert.ok(crow < c.km && crow > c.km * 0.2, `${c.id} crow ${crow.toFixed(1)} of ${c.km}`); }
});
test('road planning joins legs, and a climb stops at the summit', async () => {
  const urls = []; globalThis.__fetch = async u => { urls.push(u); const [a, b] = decodeURIComponent(new URL(u).searchParams.get('lonlats')).split('|').map(s => s.split(',').map(Number)); return new Response(JSON.stringify({ features: [{ geometry: { coordinates: [[...a, 100], [...b, 200]] } }] })); };
  const p = await planRoad([[6, 45], [6.1, 45], [6.2, 45]]); assert.equal(urls.length, 2); assert.equal(p.length, 4);
  const hill = Array.from({ length: 60 }, (_, i) => ({ lat: 45 + i * 0.0009, lng: 6, ele: i < 55 ? 500 + i * 7 : 885 - (i - 55) * 5 })); assert.equal(trimToSummit(hill).length, 55 + 1);
});
test('marked cycle routes are stitched together', () => {
  const g = (...c) => ({ route_type: 'base', geometry: { coordinates: c } });
  const r = stitch({ main: [{ route_type: 'linear', ways: [g([0, 0], [1000, 0]), g([1000, 0], [2000, 0])] }, { route_type: 'split', forward: [{ route_type: 'linear', ways: [g([2000, 0], [3000, 0])] }], backward: [{ ways: [g([2000, 0], [3000, 9])] }] }, { route_type: 'linear', ways: [g([90000, 0], [91000, 0])] }] });
  assert.ok(Math.abs(r.used - 3000) < 5 && Math.abs(r.whole - 4000) < 8);
});
test('missing heights are filled from terrain tiles', async () => {
  globalThis.__fetch = async u => { const [z, x, y] = u.match(/(\d+)\/(\d+)\/(\d+)\.png/).slice(1).map(Number), p = new PNG({ width: 256, height: 256 }); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const h = 1000 + ((x * 256 + i + 0.5) % 5000) / 10 + 32768, o = (j * 256 + i) * 4; p.data[o] = h >> 8; p.data[o + 1] = h & 255; p.data[o + 2] = (h % 1) * 256; p.data[o + 3] = 255; } return new Response(PNG.sync.write(p)); };
  const pts = [{ lat: 46.5, lng: 11.8 }, { lat: 46.501, lng: 11.83 }], out = await addHeights(pts); for (const q of out) assert.ok(Math.abs(q.ele - (1000 + (pixel(q.lat, q.lng, 13)[0] % 5000) / 10)) < 0.2);
});
test('Strava sign-in, upload and ride download work against a stand-in server', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'borne-')), store = new Store(dir, { on: () => false }), calls = []; let poll = 0;
  globalThis.__fetch = async (u, init = {}) => {
    calls.push([init.method || 'GET', u, init]); const J = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (u.endsWith('/oauth/token')) return J({ access_token: 'A', refresh_token: 'R', expires_at: Date.now() / 1000 + 9999, athlete: { firstname: 'H', lastname: 'F' } });
    if (u.endsWith('/uploads')) { assert.equal(init.body.get('sport_type'), 'VirtualRide'); assert.equal(init.body.get('data_type'), 'fit'); assert.equal(init.body.get('trainer'), null); return J({ id: 5, error: null, activity_id: null }, 201); }
    if (u.includes('/uploads/5')) return J(++poll > 1 ? { id: 5, error: null, activity_id: 99 } : { id: 5, error: null });
    if (u.includes('/streams')) return J({ latlng: { data: [[45, 6], [45.1, 6]] }, altitude: { data: [1, 2] }, time: { data: [0, 9] }, distance: { data: [0, 11119] } });
    return J({ name: 'R', start_date_local: '2026-05-01T09:00:00Z' });
  };
  const s = new Strava(store, u => { const q = new URL(u).searchParams; setTimeout(() => fetch(`http://127.0.0.1:${PORT}/strava?code=c&scope=read,activity:write&state=${q.get('state')}`).then(r => r.text()), 20); });
  s.setApp('1', 's'); assert.equal((await s.connect()).athlete, 'H F'); assert.deepEqual(await s.upload(Buffer.from('x'), { name: 'n', id: 'i' }), { activity: '99' }); assert.equal((await s.ride('1')).ghosts[0].name, 'You on 1 May 2026');
  assert.equal(safeId('Col du Télégraphe!'), 'col-du-telegraphe'); fs.rmSync(dir, { recursive: true });
});
