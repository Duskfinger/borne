import { setAgent } from './net.js';
import { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, safeStorage, powerSaveBlocker, session as sessions, Menu } from 'electron';
import path from 'node:path'; import fs from 'node:fs'; import { pathToFileURL, fileURLToPath } from 'node:url';
import { Store, safeId } from './store.js'; import { CATALOG, SITES } from './catalog.js'; import { Strava, PORT } from './strava.js';
import { planRoad, trimToSummit, searchPlaces, searchCycleRoutes, cycleRoute, addHeights } from './sources.js';
import { readRoute, writeFit } from './files.js'; import { buildRoute } from '../shared/route.js'; import { LIBRARY, parseZwo, parseWorkout } from '../shared/workouts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
if (process.env.BORNE_DATA && !app.isPackaged) app.setPath('userData', process.env.BORNE_DATA);
app.setName('Borne'); setAgent(app.getVersion());
globalThis.__fetch = (u, i) => net.fetch(u, i);
protocol.registerSchemesAsPrivileged([{ scheme: 'borne', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
if (process.platform === 'linux') app.commandLine.appendSwitch('enable-blink-features', 'WebBluetooth');
if (!app.requestSingleInstanceLock()) app.quit();

let win, store, strava, awake = null;
const send = (ch, ...a) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a); };
const progress = text => send('progress', text);
const DEFAULTS = { rider: 75, bike: 8.5, ftp: 200, crr: 0.004, cda: 0.32, climbFeel: 1, descentFeel: 0.5, mapStyle: 'satellite', autoUpload: false, arcgisKey: '', devices: {} };

/* ---------- routes ---------- */
const metaCache = new Map();
function meta(r) {
  const b = buildRoute(r.points.map(([lat, lng, ele]) => ({ lat, lng, ele })), r), spark = [];
  for (let i = 0; i <= 90; i++) spark.push(Math.round(b.ele[Math.round(i / 90 * (b.n - 1))]));
  return { km: b.total / 1000, gain: b.ascent, top: b.maxEle, spark, climbs: b.climbs.length };
}
function describe(r, extra) {
  if (!metaCache.has(r.id)) metaCache.set(r.id, r.meta || meta(r));
  const { points, ghosts, ...rest } = r; return { ...rest, ...metaCache.get(r.id), ready: true, ...extra };
}
function library() {
  const mine = new Map(store.list('routes').map(id => [id, store.read(`routes/${id}.json`)]).filter(x => x[1]));
  const known = new Set(CATALOG.map(c => c.id));
  return [...[...mine.values()].filter(r => !known.has(r.id)).sort((a, b) => (b.added || 0) - (a.added || 0)).map(r => describe(r, { region: 'Yours', removable: true })),
    ...CATALOG.map(c => mine.has(c.id) ? describe(mine.get(c.id), { region: c.region, from: c.from, kind: c.kind }) : { ...c, place: c.from, ready: false })];
}
async function saveRoute(r) {
  let pts = r.points;
  if (pts.some(p => p.ele == null) && pts.filter(p => p.ele != null).length < pts.length * 0.5) { pts = await addHeights(pts, (a, b) => progress(`Adding heights, ${a} of ${b}`)); r.smooth ??= 100; }
  const taken = new Set([...store.list('routes'), ...CATALOG.map(c => c.id)]);
  let id = r.id; if (!id) { const base = safeId(r.name); id = base; for (let n = 2; taken.has(id); n++) id = `${base}-${n}`; }
  const out = { ...r, id, added: Date.now(), points: pts.map(p => [+p.lat.toFixed(6), +p.lng.toFixed(6), p.ele == null ? null : +p.ele.toFixed(1)]) };
  out.meta = meta(out); metaCache.set(id, out.meta); store.write(`routes/${id}.json`, out); return id;
}
async function openRoute(id) {
  let r = store.read(`routes/${id}.json`);
  if (!r) {
    const c = CATALOG.find(c => c.id === id); if (!c) throw new Error('That route is no longer in your library.');
    let points = await planRoad(c.via, (a, b) => progress(b > 1 ? `Fetching the road, part ${a + 1} of ${b}` : 'Fetching the road'));
    if (c.kind === 'Climb') points = trimToSummit(points);
    const built = buildRoute(points, {}), km = built.total / 1000; let warn = null;
    if (c.km && Math.abs(km - c.km) > Math.max(1.2, c.km * 0.12)) warn = `This came back as ${km.toFixed(1)} km, and the published distance is ${c.km} km. Check the map before you ride it.`;
    else if (c.top && Math.abs(built.maxEle - c.top) > 70) warn = `The highest point came back as ${Math.round(built.maxEle)} m, and it should be about ${c.top} m. Check the map before you ride it.`;
    await saveRoute({ id: c.id, name: c.name, place: c.from, kind: c.kind, source: 'Road from OpenStreetMap, planned by BRouter', warn, points });
    r = store.read(`routes/${id}.json`);
  }
  const mine = rideIndex().filter(x => x.route === id && x.complete), ghosts = [...(r.ghosts || [])], label = x => new Date(x.start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  if (mine.length) {
    const best = mine.reduce((a, b) => b.moving < a.moving ? b : a), last = mine.reduce((a, b) => b.start > a.start ? b : a);
    for (const [x, tag] of best === last ? [[best, 'Your last ride']] : [[best, 'Your best'], [last, 'Your last ride']]) { const d = store.read(`rides/${x.id}.json`); if (d) ghosts.unshift({ name: `${tag}, ${label(x)}`, time: x.moving, avgPower: x.avgPower, track: d.samples.filter((_, i) => i % 3 === 0).map(s => [s.s, s.d]) }); }
  }
  return { ...describe(r), points: r.points, ghosts };
}
async function importBuffer(name, data) {
  if (/\.borne$/i.test(name)) return restore(Buffer.from(data).toString('utf8'));
  const r = readRoute(Buffer.from(data), name); return saveRoute({ name: r.name.slice(0, 80), kind: 'Route', source: `Imported from ${path.basename(name)}`, points: r.points }); }

/* ---------- rides ---------- */
const rideIndex = () => store.read('rides.json', []);
function saveRide(ride, done = true) {
  const { samples, ...head } = ride; store.write(`rides/${ride.id}.json`, ride); if (done) store.remove('current.jsonl');
  const l = rideIndex().filter(r => r.id !== ride.id); l.unshift({ ...head, ...head.summary, summary: undefined }); store.write('rides.json', l); return head;
}
async function uploadRide(id) {
  const ride = store.read(`rides/${id}.json`); if (!ride) throw new Error('That ride isn’t on this computer any more.');
  const r = await strava.upload(writeFit(ride), { name: ride.name, id }); ride.strava = r.activity; saveRide(ride); return r;
}

/* ---------- backups: your routes, workouts, rides and settings in one file ---------- */
const OWN = { rider: [35, 180], bike: [4, 30], ftp: [60, 600], climbFeel: [0.25, 1], descentFeel: [0, 1] };
function backup() {
  const s = store.read('settings.json', {}), all = d => store.list(d).map(id => store.read(`${d}/${id}.json`)).filter(Boolean);
  return JSON.stringify({ borne: 1, settings: Object.fromEntries(Object.keys(OWN).filter(k => s[k] != null).map(k => [k, s[k]])), routes: all('routes'), workouts: store.read('workouts.json', []), rides: all('rides') });
}
function restore(text) {
  let d; try { d = JSON.parse(text); } catch { d = null; } if (d?.borne !== 1) throw new Error('This isn’t a Borne backup.');
  const out = { routes: 0, workouts: 0, rides: 0, first: null, settings: null }, good = p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]) && (p[2] == null || Number.isFinite(p[2])), text2 = (x, n = 120) => x == null ? x : String(x).slice(0, n);
  for (const r of d.routes || []) { if (!Array.isArray(r.points) || !r.points.every(good)) continue; const id = safeId(r.id || r.name), ghosts = (r.ghosts || []).filter(g => Array.isArray(g.track) && g.track.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]))).map(g => ({ name: text2(g.name), date: text2(g.date), time: +g.time || 0, avgPower: +g.avgPower || null, track: g.track })), x = { id, name: text2(r.name), place: text2(r.place), kind: text2(r.kind, 30), source: text2(r.source), warn: text2(r.warn, 300), smooth: Number.isFinite(r.smooth) ? r.smooth : undefined, length: Number.isFinite(r.length) ? r.length : undefined, added: +r.added || Date.now(), ghosts, points: r.points }; try { x.meta = meta(x); } catch { continue; } metaCache.set(id, x.meta); store.write(`routes/${id}.json`, x); out.routes++; if (!CATALOG.some(c => c.id === id)) out.first ??= id; }
  for (const w of d.workouts || []) try { api.saveWorkout({ id: safeId(w.id), name: w.name, about: w.about, text: String(w.text) }); out.workouts++; } catch { /* skip a workout that can't be read */ }
  for (const r of [...(d.rides || [])].sort((a, b) => a.start - b.start)) if (Array.isArray(r.samples) && r.samples.length && r.summary) { saveRide({ ...r, id: safeId(r.id) }, false); out.rides++; }
  const s = Object.fromEntries(Object.entries(OWN).filter(([k, [a, b]]) => d.settings?.[k] >= a && d.settings[k] <= b).map(([k]) => [k, d.settings[k]])); if (Object.keys(s).length) out.settings = s; return out;
}

/* ---------- window for browsing GPX sites ---------- */
function browse(url) {
  const part = sessions.fromPartition('persist:browse'), w = new BrowserWindow({ width: 1200, height: 820, parent: win, title: 'Find a GPX file', autoHideMenuBar: true, webPreferences: { partition: 'persist:browse', sandbox: true, contextIsolation: true, nodeIntegration: false } });
  const isFile = u => /\.(gpx|tcx|fit)(\?|#|$)/i.test(u), web = u => /^https?:/.test(u);
  part.setPermissionRequestHandler((_, __, cb) => cb(false));
  w.webContents.on('will-navigate', (e, u) => { if (!web(u)) e.preventDefault(); else if (isFile(u)) { e.preventDefault(); w.webContents.downloadURL(u); } });
  w.webContents.setWindowOpenHandler(({ url: u }) => { if (web(u)) isFile(u) ? w.webContents.downloadURL(u) : w.loadURL(u); return { action: 'deny' }; });
  part.removeAllListeners('will-download');
  part.on('will-download', (e, item) => {
    const name = item.getFilename(), ok = /\.(gpx|tcx|fit)$/i.test(name) || /gpx/i.test(item.getMimeType());
    if (!ok) { e.preventDefault(); return send('imported', { error: `${name} isn’t a route file, so it wasn’t saved. Look for a GPX download.` }); }
    const tmp = path.join(app.getPath('temp'), `borne-${Date.now()}-${safeId(name)}`); item.setSavePath(tmp);
    item.once('done', async (_, state) => {
      try { if (state !== 'completed') throw new Error('The download didn’t finish. Try it again.'); const id = await importBuffer(/\.\w{3}$/.test(name) ? name : `${name}.gpx`, fs.readFileSync(tmp)); send('imported', { id }); if (!w.isDestroyed()) w.close(); win.focus(); }
      catch (err) { send('imported', { error: err.message }); } finally { fs.rmSync(tmp, { force: true }); }
    });
  });
  w.loadURL(url);
}

/* ---------- everything the screens can ask for ---------- */
const api = {
  library, openRoute, importBuffer, sites: () => SITES,
  async importFiles() {
    const r = await dialog.showOpenDialog(win, { title: 'Add routes or workouts', properties: ['openFile', 'multiSelections'], filters: [{ name: 'Routes and workouts', extensions: ['gpx', 'tcx', 'fit', 'zwo', 'borne'] }] }), out = [];
    for (const f of r.filePaths) try { out.push(/\.zwo$/i.test(f) ? { workout: api.saveWorkout(parseZwo(fs.readFileSync(f, 'utf8'))) } : await importBuffer(f, fs.readFileSync(f)).then(x => typeof x === 'string' ? { id: x } : { restored: x })); } catch (e) { out.push({ error: `${path.basename(f)}: ${e.message}` }); }
    return out;
  },
  removeRoute(id) { store.remove(`routes/${safeId(id)}.json`); metaCache.delete(id); },
  smoothRoute(id, smooth) { const r = store.read(`routes/${id}.json`); r.smooth = smooth; r.meta = undefined; r.meta = meta(r); metaCache.set(id, r.meta); store.write(`routes/${id}.json`, r); return describe(r); },
  async find(q) { const [places, cycles] = await Promise.allSettled([searchPlaces(q), searchCycleRoutes(q)]); return { places: places.value || [], cycles: cycles.value || [], placesError: places.reason?.message, cyclesError: cycles.reason?.message }; },
  places: searchPlaces,
  async plan({ name, via }) { const points = await planRoad(via.map(v => v.at), (a, b) => progress(b > 1 ? `Planning, part ${a + 1} of ${b}` : 'Planning the road')); return saveRoute({ name, place: `${via[0].name} to ${via[via.length - 1].name}`, kind: 'Route', source: 'Road from OpenStreetMap, planned by BRouter', points }); },
  async addCycleRoute(id) { progress('Fetching the route'); const r = await cycleRoute(id); return saveRoute({ name: r.name, place: r.place, kind: 'Cycle route', source: 'OpenStreetMap, from Waymarked Trails', warn: r.note, points: r.points }); },
  browse(url) { if (/^https:\/\//.test(url)) browse(url); },

  settings: () => ({ ...DEFAULTS, ...store.read('settings.json', {}), fresh: !store.read('settings.json') }),
  saveSettings(s) { const { fresh, ...now } = api.settings(); store.write('settings.json', { ...now, ...s }); return api.settings(); },
  version: () => app.getVersion(),

  workouts: () => [...store.read('workouts.json', []).map(w => ({ ...w, group: 'Yours', mine: true })), ...LIBRARY],
  saveWorkout(w) { parseWorkout(w.text); const l = store.read('workouts.json', []), id = w.id || `mine-${Date.now().toString(36)}-${l.length}`, x = { id, name: String(w.name || 'My workout').slice(0, 60), about: String(w.about || '').slice(0, 300), text: w.text }; store.write('workouts.json', [x, ...l.filter(y => y.id !== id)]); return id; },
  removeWorkout(id) { store.write('workouts.json', store.read('workouts.json', []).filter(w => w.id !== id)); },

  rides: rideIndex, ride: id => store.read(`rides/${id}.json`), saveRide,
  removeRide(id) { store.remove(`rides/${id}.json`); store.write('rides.json', rideIndex().filter(r => r.id !== id)); },
  keep(head, lines) { const f = store.file('current.jsonl'); if (head) fs.writeFileSync(f, JSON.stringify(head) + '\n'); fs.appendFileSync(f, lines.map(l => JSON.stringify(l) + '\n').join('')); },
  recover() { try { const l = fs.readFileSync(store.file('current.jsonl'), 'utf8').trim().split('\n').map(x => { try { return JSON.parse(x); } catch { return null; } }).filter(Boolean); return l.length > 60 ? { ...l[0], samples: l.slice(1) } : null; } catch { return null; } },
  discard() { store.remove('current.jsonl'); },
  async exportRide(id) { const ride = store.read(`rides/${id}.json`), r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), `${safeId(ride.name)}-${new Date(ride.start).toISOString().slice(0, 10)}.fit`), filters: [{ name: 'FIT file', extensions: ['fit'] }] }); if (r.canceled) return null; fs.writeFileSync(r.filePath, writeFit(ride)); return r.filePath; },
  uploadRide,
  async saveBackup() { const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), `Borne backup ${new Date().toISOString().slice(0, 10)}.borne`), filters: [{ name: 'Borne backup', extensions: ['borne'] }] }); if (r.canceled) return null; fs.writeFileSync(r.filePath, backup()); return r.filePath; },

  strava: () => ({ ...strava.status(), port: PORT }), stravaApp(id, secret) { strava.setApp(id, secret); return strava.status(); },
  async stravaConnect() { const s = await strava.connect(); win.focus(); return s; }, stravaForget() { strava.forget(); return strava.status(); },
  stravaRides: p => strava.rides(p), stravaRoutes: () => strava.routes(),
  async addStravaRide(id) { progress('Fetching the ride from Strava'); const r = await strava.ride(id); return saveRoute({ ...r, kind: 'Your ride', source: 'Your Strava ride', smooth: 100 }); },
  async addStravaRoute(id, name) { progress('Fetching the route from Strava'); const r = readRoute(await strava.route(id), `${name}.gpx`); return saveRoute({ name, kind: 'Route', source: 'Your Strava route', points: r.points }); },

  awake(on) { if (on && awake == null) awake = powerSaveBlocker.start('prevent-display-sleep'); if (!on && awake != null) { powerSaveBlocker.stop(awake); awake = null; } },
  open(url) { if (/^https:\/\//.test(url)) shell.openExternal(url); },
  fullscreen() { win.setFullScreen(!win.isFullScreen()); },
};
ipcMain.handle('api', async (e, name, ...args) => {
  if (e.senderFrame?.url && !e.senderFrame.url.startsWith('borne://app/')) return { error: 'Not allowed' };
  if (!Object.hasOwn(api, name)) return { error: `Unknown request ${name}` };
  try { return { value: await api[name](...args) }; } catch (err) { console.error(name, err); return { error: err.message || String(err) }; }
});

/* ---------- Bluetooth ---------- */
let pick = null, wanted = null;
function bluetooth(w) {
  w.webContents.on('select-bluetooth-device', (e, list, cb) => {
    e.preventDefault(); pick = cb;
    const hit = wanted && list.find(d => d.deviceName === wanted); if (hit) { wanted = null; pick = null; return cb(hit.deviceId); }
    if (!wanted) send('bt', list.map(d => ({ id: d.deviceId, name: d.deviceName })));
  });
  w.webContents.session.setBluetoothPairingHandler?.((d, cb) => cb({ confirmed: d.pairingKind !== 'providePin' }));
}
ipcMain.on('bt-pick', (_, id) => { const p = pick; pick = null; wanted = null; p?.(id || ''); });
ipcMain.on('bt-want', (_, name) => { wanted = name; });
ipcMain.on('bt-auto', (_, kind) => win.webContents.executeJavaScript(`window.__connect(${JSON.stringify(kind)})`, true).catch(() => {})); // browsers only allow Bluetooth after a click, so this stands in for one

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'), { on: () => safeStorage.isEncryptionAvailable(), seal: s => safeStorage.encryptString(s), open: b => safeStorage.decryptString(b) });
  strava = new Strava(store, u => shell.openExternal(u));
  protocol.handle('borne', req => {
    const u = new URL(req.url), f = path.normalize(path.join(ROOT, u.pathname.startsWith('/shared/') ? '' : 'renderer', decodeURIComponent(u.pathname === '/' ? '/index.html' : u.pathname)));
    if (!f.startsWith(path.join(ROOT, 'renderer') + path.sep) && !f.startsWith(path.join(ROOT, 'shared') + path.sep)) return new Response('', { status: 403 });
    return net.fetch(pathToFileURL(f).toString());
  });
  const mac = process.platform === 'darwin', win32 = process.platform === 'win32';
  Menu.setApplicationMenu(Menu.buildFromTemplate([...(mac ? [{ role: 'appMenu' }] : []), { role: 'editMenu' }, { label: 'View', submenu: [{ role: 'togglefullscreen' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'reload' }, { role: 'toggleDevTools' }] }, { role: 'windowMenu' }]));
  win = new BrowserWindow({ width: 1360, height: 860, minWidth: 980, minHeight: 640, title: 'Borne', backgroundColor: '#2C4037', autoHideMenuBar: true, show: false, ...(mac ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 22, y: 28 } } : win32 ? { titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 44 } } : {}), webPreferences: { preload: path.join(ROOT, 'main', 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  bluetooth(win);
  win.webContents.on('will-navigate', e => e.preventDefault()); win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // Map tiles: identify the app, and allow the map to read them.
  win.webContents.session.webRequest.onHeadersReceived({ urls: ['https://*/*'] }, (d, cb) => cb({ responseHeaders: { ...Object.fromEntries(Object.entries(d.responseHeaders || {}).filter(([k]) => k.toLowerCase() !== 'access-control-allow-origin')), 'Access-Control-Allow-Origin': ['*'] } }));
  win.once('ready-to-show', () => win.show());
  win.loadURL('borne://app/index.html');
  globalThis.__win = win; if (process.env.BORNE_TEST && !app.isPackaged) import(pathToFileURL(process.env.BORNE_TEST).toString());
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('window-all-closed', () => app.quit());
