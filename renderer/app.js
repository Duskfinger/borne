import { buildRoute, at } from '/shared/route.js';
import { Session } from '/shared/session.js';
import { parseWorkout, duration, load, zone } from '/shared/workouts.js';
import { Devices, Demo } from './devices.js';
import { profile, blocks, rideChart, gradeColor, ZONES } from './draw.js';
import { World } from './map.js';
import { icon } from './icons.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)], call = window.borne.call;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hms = s => { s = Math.max(0, Math.round(s)); const h = s / 3600 | 0, m = s % 3600 / 60 | 0, x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const mins = s => { const m = Math.round(s / 60); return m >= 60 ? `${m / 60 | 0} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`; };
const len = s => s % 60 === 0 ? `${s / 60} min` : s < 60 ? `${s} s` : `${s / 60 | 0} min ${s % 60} s`;
const km = (k, d = 1) => k.toFixed(k >= 100 ? 0 : d), n0 = x => Math.round(x).toLocaleString('en-GB'), day = (t, y = true) => new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}) });
const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'");
const S = { tab: null, settings: {}, lib: [], q: '', kind: 'All', wq: 'All', workouts: [], via: [{}, {}], route: null, ride: null };
const dev = new Devices(), panel = $('#panel'), card = $('#card');
document.documentElement.dataset.os = window.borne.os;

let toastT; function toast(m, ms = 5000) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); if (ms) toastT = setTimeout(() => t.classList.remove('show'), ms); }
const calm = () => $('#toast').classList.remove('show');
async function busy(fn, done) { try { const v = await fn(); calm(); if (done) toast(done); return v; } catch (e) { toast(e.message, 9000); return undefined; } }
function ask(title, html, acts, wide) { // resolves with the chosen action
  const d = $('#dlg'); d.innerHTML = `<h2>${esc(title)}</h2>${html}<div class="acts">${acts.map(([v, t, main]) => `<button class="btn ${main ? 'main' : ''}" data-v="${v}">${esc(t)}</button>`).join('')}</div>`;
  if (d.open) d.close(); d.showModal();
  return new Promise(r => { const end = v => { d.onclick = d.oncancel = null; if (d.open) d.close(); r(v); }; d.onclick = e => { const b = e.target.closest('[data-v]'); if (b) end(b.dataset.v); }; d.oncancel = e => { e.preventDefault(); end(acts[acts.length - 1][0]); }; });
}

/* ---------- frame ---------- */
const pad = () => { const p = panel.getBoundingClientRect(), c = card.hidden ? 0 : card.getBoundingClientRect().height; return { left: p.right + 40, right: 60, top: 100, bottom: Math.min(innerHeight * 0.62, c + 50) }; };
let world; try { world = new World($('#world'), 'satellite', pad); } catch (e) { dev.note(`map: ${e.message}`); world = new Proxy({}, { get: (_, k) => k === 'up' ? false : () => {} }); }
window.__app = { S, dev, world };
const TABS = { routes: 'Routes', workouts: 'Workouts', find: 'Find', rides: 'Rides', settings: 'Settings' };
const bare = on => document.body.classList.toggle('bare', on); // hides the map, for workouts ridden without a road
function go(tab, arg) { if (tab !== S.tab) S.fitted = null; S.tab = tab; bare(/workouts|build/.test(tab) && !S.onRoad); $('#nav').innerHTML = Object.entries(TABS).map(([k, t]) => `<button data-go="${k}" ${k === (tab === 'build' ? 'workouts' : tab) ? 'aria-current="page"' : ''}>${t}</button>`).join(''); return VIEWS[tab](arg); }
function show(html) { S.paint = null; if (html == null) { card.hidden = true; card.innerHTML = ''; } else { card.hidden = false; card.innerHTML = html; } foot(); }
function foot() { if (S.ride) return document.documentElement.style.setProperty('--foot', `${($('.dock')?.getBoundingClientRect().height || 0) + 24}px`); const c = card.hidden ? 0 : card.getBoundingClientRect().height + 16; document.documentElement.style.setProperty('--foot', `${c + 8}px`); }
new ResizeObserver(foot).observe(card);
const paint = fn => { S.paint = fn; requestAnimationFrame(() => S.paint === fn && fn()); };
const mark = (key, id) => $$(`[data-${key}]`, panel).forEach(b => b.dataset[key] === id ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'));
const facts = l => `<div class="facts">${l.filter(x => x && x[0] != null && x[0] !== '').map(([a, b, c]) => `<div><b>${a}${b ? `<i>${b}</i>` : ''}</b><span>${c}</span></div>`).join('')}</div>`;
function kit() {
  const chip = (k, name) => { const d = dev[k], c = { on: 'on', connecting: 'busy', lost: 'lost', off: '' }[d.status], t = { on: d.name, connecting: 'Connecting', lost: 'Reconnecting', off: `Connect ${name}` }[d.status]; return `<button class="glass ${c}" data-kit="${k}">${icon(k)}<span>${esc(t)}</span></button>`; };
  $('#kit').innerHTML = dev.demo ? `<button class="glass busy" data-act="demo">${icon('rider')}<span>Demo rider is on</span></button>` : chip('trainer', 'trainer') + chip('hr', 'heart rate');
}
dev.addEventListener('change', kit);
async function connect(kind) {
  if (dev[kind].status !== 'off') { if (await ask(dev[kind].name || 'Device', `<p>${dev[kind].status === 'on' ? 'Connected.' : 'Trying to reach it.'} ${esc(dev[kind].problem || '')}</p>`, [['off', 'Disconnect'], ['x', 'Close']]) === 'off') { await dev.disconnect(kind); call('saveSettings', { devices: { ...S.settings.devices, [kind]: null } }).then(s => S.settings = s); } return; }
  const d = $('#dlg'), what = kind === 'hr' ? 'heart rate strap' : 'trainer', tip = kind === 'hr' ? 'Wear the strap so it wakes up. Straps that only use ANT+ won’t show here.' : 'Turn the pedals to wake the trainer. Close Tacx or Zwift first, because the trainer talks to one app at a time.';
  d.innerHTML = `<h2>Connect your ${what}</h2><p>${tip}</p><div id="found"><p style="padding:0 10px">Looking for devices nearby</p></div><div class="acts"><button class="btn" data-v="">Cancel</button></div>`;
  d.onclick = e => { const b = e.target.closest('[data-v]'); if (b) { window.borne.pick(b.dataset.v); d.close(); } }; d.oncancel = () => window.borne.pick(''); d.showModal();
  try { const name = await dev.connect(kind); if (name) { toast(`${name} is connected.`); S.settings = await call('saveSettings', { devices: { ...S.settings.devices, [kind]: dev[kind].device?.name || null } }); if (kind === 'trainer' && dev.trainer.problem) toast(dev.trainer.problem, 9000); } } catch (e) { toast(e.message, 9000); } finally { if (d.open && $('#found')) d.close(); }
}
window.borne.onDevices(l => { const f = $('#found'); if (f) f.innerHTML = l.map(x => `<button class="row" data-v="${esc(x.id)}"><b>${esc(x.name || 'Unnamed device')}</b></button>`).join('') || '<p style="padding:0 10px">Looking for devices nearby</p>'; });
window.__connect = async kind => { const name = S.settings.devices?.[kind]; if (!name || dev[kind].status !== 'off') return; window.borne.want(name); const t = setTimeout(() => window.borne.pick(''), 25000); try { await dev.connect(kind, { remembered: true }); } catch (e) { dev.note(`auto ${e.message}`); } clearTimeout(t); if (kind === 'trainer') window.borne.auto('hr'); };

/* ---------- routes ---------- */
const roadOf = r => buildRoute(r.points.map(([lat, lng, ele]) => ({ lat, lng, ele })), r);
const row = (key, id, a, b, r1 = '', r2 = '', extra = '') => `<button class="row" data-${key}="${esc(id)}"><b>${a}</b><span class="r">${r1}</span><small>${b}</small><small class="r">${r2}</small>${extra}</button>`;
async function select(id, { fly = true } = {}) { // show a route on the map, with its card
  S.sel = id; mark('route', id); const r0 = S.lib.find(r => r.id === id) || {}; S.route = null;
  if (!r0.ready) { show(`<div class="lead"><div><h1>${esc(r0.name || 'Route')}</h1><p class="mute">${esc(r0.from || '')}</p>${facts([[r0.km && km(r0.km), 'km', 'distance'], [r0.gain && n0(r0.gain), 'm', 'climbing'], [r0.top && n0(r0.top), 'm', 'highest point']])}</div><div class="do"><button class="btn main go" disabled>${icon('play')}Ride</button></div></div><div class="skel"></div>`); if (r0.via) world.outline(r0.via); }
  let r; try { r = await call('openRoute', id); calm(); } catch (e) { calm(); if (S.sel !== id) return; $('.skel', card)?.remove(); card.insertAdjacentHTML('beforeend', `<p class="warn err">${esc(e.message)}</p><div class="opts"><button class="btn" data-route="${esc(id)}">Try again</button></div>`); return; }
  if (S.sel !== id || S.tab !== 'routes') return; const fresh = !r0.ready; if (fresh) { S.lib = await call('library'); S.drawList?.(); mark('route', id); }
  const road = roadOf(r); S.route = { ...r, road, from: 0, to: road.total }; routeCard(r, S.lib.find(x => x.id === id) || r0); if (fly) world.show(road);
}
function routeCard(r, r0) {
  const road = S.route.road, c = road.climbs, W = S.workouts;
  show(`<div class="lead"><div><h1>${esc(r.name)}</h1><p class="mute">${esc(r0.from || r.place || r.source || '')}</p><div id="facts"></div></div>
    <div class="do"><button class="btn icon" popovertarget="more" aria-label="More options">${icon('more')}</button><button class="btn main go" data-act="start">${icon('play')}Ride</button></div></div>
    ${r.warn ? `<p class="warn">${esc(r.warn)}</p>` : ''}
    <div class="prof"><canvas id="prof"></canvas><div class="tip" id="tip" hidden></div></div>
    ${c.length > 1 ? `<div class="climbs chips">${c.map((x, i) => `<button data-climb="${i}" aria-pressed="false"><i style="width:9px;height:9px;border-radius:50%;background:${gradeColor(x.avg)}"></i>${km(x.length / 1000)} km at ${x.avg.toFixed(1)}%</button>`).join('')}</div>` : ''}
    <div class="opts"><label>Against <select id="gh"><option value="">Nobody</option>${r.ghosts.map((g, i) => `<option value="${i}" ${i === 0 ? 'selected' : ''}>${esc(g.name)}, ${hms(g.time)}</option>`).join('')}</select></label>
    <label>Workout <select id="wo"><option value="">None, follow the hills</option>${groups(W).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map(w => `<option value="${esc(w.id)}">${esc(w.name)}, ${mins(duration(steps(w)))}</option>`).join('')}</optgroup>`).join('')}</select></label></div>
    <div id="more" popover><div class="form"><div class="line"><label for="s0">Start at</label><span class="u"><input type="number" id="s0" min="0" step="0.1">km</span></div><div class="line"><label for="s1">Finish at</label><span class="u"><input type="number" id="s1" min="0" step="0.1">km</span></div>
      <div class="line"><label for="sm">Smoothing</label><select id="sm">${[[30, 'A little'], [60, 'Normal'], [120, 'A lot'], [200, 'The most']].map(([k, t]) => `<option value="${k}" ${k === ([30, 60, 120, 200].reduce((a, b) => Math.abs(b - (r.smooth ?? 60)) < Math.abs(a - (r.smooth ?? 60)) ? b : a)) ? 'selected' : ''}>${t}</option>`).join('')}</select><small>Evens out bumps in the height data.</small></div>
      ${r.source ? `<p class="mute" style="font-size:13px">${esc(r.source)}</p>` : ''}${r.removable || r0.removable ? '<div><button class="link" data-act="remove-route">Remove from library</button></div>' : ''}</div></div>`);
  let hover = null, view = null, drag = null; const cv = $('#prof'), tip = $('#tip'), whole = () => S.route.from <= 0 && S.route.to >= road.total;
  const draw = () => { view = profile(cv, road, { unit: road.total < 25000 ? 1000 : null, section: [S.route.from, S.route.to], hover }); };
  const sync = () => { const a = S.route.from, b = S.route.to, up = whole() ? road.ascent : climbed(road, a, b); $('#facts').innerHTML = facts([[km((b - a) / 1000), 'km', whole() ? 'distance' : 'of this section'], [n0(up), 'm', 'climbing'], [n0(road.maxEle), 'm', 'highest point'], [Math.max(...road.grade).toFixed(0), '%', 'steepest']]); $('#s0').value = (a / 1000).toFixed(1); $('#s1').value = (b / 1000).toFixed(1); $('#gh').disabled = !whole(); world.section(a, b); $$('[data-climb]', card).forEach(k => { const x = c[+k.dataset.climb]; k.setAttribute('aria-pressed', !whole() && Math.abs(x.start - a) < 60 && Math.abs(x.end - b) < 60); }); };
  S.setSection = (a, b) => { a = Math.max(0, Math.min(road.total - 500, a)); b = Math.min(road.total, Math.max(a + 500, b)); if (road.total - b < 40) b = road.total; S.route.from = a; S.route.to = b; sync(); draw(); };
  cv.onpointermove = e => {
    if (!view) return; const px = e.offsetX, d = Math.max(0, Math.min(road.total, view.D(px))), near = [S.route.from, S.route.to].map(q => Math.abs(Math.max(5, Math.min(view.w - 5, view.X(q))) - px)); cv.style.cursor = drag != null || Math.min(...near) < 13 ? 'ew-resize' : 'crosshair';
    if (drag === 0) S.setSection(d, S.route.to); else if (drag === 1) S.setSection(S.route.from, d);
    hover = d; const p = at(road, d); tip.hidden = false; tip.textContent = drag != null ? `${km(d / 1000)} km` : `${km(d / 1000)} km, ${n0(p.ele)} m, ${p.grade.toFixed(1)}%`; tip.style.left = `${Math.max(70, Math.min(view.w - 70, px))}px`; world.point(d); draw();
  };
  cv.onpointerdown = e => { const near = [S.route.from, S.route.to].map(q => Math.abs(Math.max(5, Math.min(view.w - 5, view.X(q))) - e.offsetX)), i = near[0] <= near[1] ? 0 : 1; if (near[i] < 13) { drag = i; cv.setPointerCapture(e.pointerId); } };
  cv.onpointerup = () => { drag = null; }; cv.onpointerleave = () => { if (drag != null) return; hover = null; tip.hidden = true; world.point(null); draw(); };
  $('#s0').onchange = e => S.setSection(+e.target.value * 1000, S.route.to); $('#s1').onchange = e => S.setSection(S.route.from, +e.target.value * 1000); $('#sm').onchange = async e => { await busy(() => call('smoothRoute', r.id, +e.target.value)); select(r.id, { fly: false }); };
  sync(); paint(draw);
}
function climbed(road, a, b) { let up = 0; for (let i = Math.round(a / road.step) + 1; i <= Math.min(road.n - 1, Math.round(b / road.step)); i++) up += Math.max(0, road.ele[i] - road.ele[i - 1]); return up; }

const VIEWS = {
  async routes(id) {
    S.lib = await call('library'); if (S.tab !== 'routes') return;
    panel.innerHTML = `<div class="head"><div class="search">${icon('search')}<input type="search" id="rq" placeholder="Search your library" aria-label="Search your library" value="${esc(S.q)}"></div><div class="chips">${['All', 'Climbs', 'Big rides', 'Yours'].map(k => `<button data-kind="${k}" aria-pressed="${S.kind === k}">${k}</button>`).join('')}<button data-act="import" style="margin-left:auto" aria-label="Add a GPX file">${icon('plus').replace('<svg', '<svg width="15" height="15"')}GPX</button></div></div><div class="body" id="list"></div>`;
    S.drawList = () => {
      const q = plain(S.q), fit = r => (!q || plain(`${r.name} ${r.from || ''} ${r.place || ''} ${r.region}`).includes(q)) && (S.kind === 'All' || (S.kind === 'Yours' ? r.region === 'Yours' : S.kind === 'Climbs' ? r.kind === 'Climb' : r.kind === 'Big ride' || r.kind === 'Sportive'));
      const g = new Map(); for (const r of S.lib.filter(fit)) g.set(r.region, [...(g.get(r.region) || []), r]); const top = $('#list').scrollTop;
      $('#list').innerHTML = [...g].map(([name, l]) => `<h3 class="set">${esc(name)}</h3>${l.map(r => row('route', r.id, esc(r.name), esc(r.from || r.place || r.source || ''), r.km ? `${km(r.km)} km` : '', r.gain ? `${n0(r.gain)} m up` : '')).join('')}`).join('') || `<div class="empty"><h2>No match</h2><p class="mute" style="margin-top:6px">“${esc(S.q)}” isn’t in your library yet.</p><button class="btn" data-act="findit">Search for it online</button></div>`; $('#list').scrollTop = top; mark('route', S.sel);
    };
    S.drawList(); $('#rq').oninput = e => { S.q = e.target.value; S.drawList(); };
    const want = id || S.sel || (S.lib.some(r => r.id === S.settings.lastRoad) ? S.settings.lastRoad : S.lib.find(r => r.ready)?.id || 'alpe-dhuez'); await select(want); $(`[data-route="${CSS.escape(want)}"]`, panel)?.scrollIntoView({ block: 'nearest' });
  },

  async workouts(id) {
    S.workouts = await call('workouts'); const g = groups(S.workouts); if (S.tab !== 'workouts') return;
    panel.innerHTML = `<div class="head"><div class="chips">${['All', ...g.map(x => x[0])].map(k => `<button data-wq="${esc(k)}" aria-pressed="${S.wq === k}">${esc(k)}</button>`).join('')}</div></div><div class="body">${g.filter(([k]) => S.wq === 'All' || S.wq === k).map(([k, l]) => `<h3 class="set">${esc(k)}</h3>${l.map(w => row('wo', w.id, esc(w.name), w.test ? 'Finds your FTP' : `Training load ${Math.round(load(steps(w)).tss)}`, mins(duration(steps(w))), '', `<canvas data-blocks="${esc(w.id)}"></canvas>`)).join('')}`).join('')}<div class="pad"><button class="btn" data-act="new-workout" style="width:100%;margin-top:12px">${icon('plus')}Make your own</button></div></div>`;
    requestAnimationFrame(() => $$('[data-blocks]').forEach(c => blocks(c, steps(S.workouts.find(w => w.id === c.dataset.blocks)), { line: false })));
    const shown = S.workouts.filter(w => S.wq === 'All' || w.group === S.wq), want = id || (shown.some(w => w.id === S.wsel) ? S.wsel : (shown.find(w => w.id === 'mixed-60') || shown[0])?.id); await workoutCard(want); $(`[data-wo="${CSS.escape(want)}"]`, panel)?.scrollIntoView({ block: 'nearest' });
  },
  build(w) {
    w ??= { name: '', about: '', text: '10m 50-75%, 12m 84%, 3m 50%, 5x(2m 116%, 2m 50%), 8m 55-45%' }; S.editing = w;
    panel.innerHTML = `<div class="head"><h2 style="padding:4px 4px 0">${w.id ? 'Edit workout' : 'New workout'}</h2></div><div class="body pad"><div class="form"><input id="wn" value="${esc(w.name)}" maxlength="60" placeholder="Name" aria-label="Name"><input id="wa" value="${esc(w.about)}" maxlength="300" placeholder="Notes" aria-label="Notes"><textarea id="wt" rows="9" spellcheck="false" aria-label="Steps">${esc(w.text.replace(/,\s*(?![^(]*\))/g, '\n'))}</textarea></div>
      <div class="mute" style="margin-top:16px;display:grid;gap:9px;font-size:14px"><p>One step per line: how long, then how hard.</p><p><code>5m 90%</code> five minutes at 90% of FTP</p><p><code>10m 50-75%</code> a ramp</p><p><code>4x(3m 115%, 3m 50%)</code> repeats</p><p><code>5m 220w</code> exact watts</p><p><code>6m free</code> no target</p></div></div>`;
    show(`<div class="lead"><div><h1 id="bn"></h1><div id="bf"></div></div><div class="do"><button class="btn" data-go="workouts">Cancel</button><button class="btn main" data-act="save-workout">Save workout</button></div></div><canvas id="wb" style="height:150px;margin-top:18px"></canvas>`);
    const draw = () => { $('#bn').textContent = $('#wn').value || 'My workout'; try { const s = parseWorkout($('#wt').value, S.settings.ftp), q = load(s); $('#bf').innerHTML = facts([[mins(duration(s)), '', 'duration'], [Math.round(q.tss), '', 'training load'], [Math.round(q.intensity * 100), '%', 'of FTP overall']]); blocks($('#wb'), s, { ftp: S.settings.ftp }); S.good = true; } catch (e) { $('#bf').innerHTML = `<p class="warn err">${esc(e.message)}</p>`; S.good = false; } $('[data-act=save-workout]').disabled = !S.good; }; $('#wt').oninput = $('#wn').oninput = draw; paint(draw);
  },

  async find(q = '') {
    const sites = await call('sites'), st = await call('strava'); if (S.tab !== 'find') return; show(null);
    panel.innerHTML = `<div class="head"><form id="fq" class="search">${icon('search')}<input type="search" id="fi" value="${esc(q)}" placeholder="Climb, town or cycle route" aria-label="Search for routes"></form></div><div class="body"><div id="hits"></div>
      <h2>Plan a ride</h2><div class="box"><form id="plan"></form></div>
      <h2>Browse GPX sites</h2>${sites.map(s => `<button class="row" data-site="${esc(s.url)}"><b>${esc(s.name)}</b><span></span><small style="white-space:normal">${esc(s.about)}</small></button>`).join('')}<p class="mute pad" style="font-size:13px">Anything you download there goes straight into your library.</p>
      <h2>From Strava</h2>${st.connected ? '<div class="pad chips"><button data-act="strava-rides">Your rides</button><button data-act="strava-routes">Your saved routes</button></div><div id="sl"></div>' : '<p class="pad mute">Connect Strava in <button class="link" data-go="settings">Settings</button> to ride your own rides and saved routes.</p>'}</div>`;
    planner(); $('#fq').onsubmit = e => { e.preventDefault(); search($('#fi').value.trim()); }; if (q) search(q); else $('#fi').focus();
  },

  async rides(id) {
    const l = await call('rides'); if (S.tab !== 'rides') return;
    if (!l.length) { panel.innerHTML = '<div class="empty"><h2>No rides yet</h2><p class="mute" style="margin-top:6px">Finished rides are kept here, ready to send to Strava.</p><button class="btn main" data-go="routes">Pick a route</button></div>'; return show(null); }
    panel.innerHTML = `<div class="body" style="padding-top:8px">${l.map(r => row('ride', r.id, esc(r.name), `${day(r.start, new Date(r.start).getFullYear() !== new Date().getFullYear())}${r.demo ? ', demo' : r.strava ? ', on Strava' : ''}`, hms(r.moving), `${km(r.distance / 1000)} km, ${r.avgPower} W`)).join('')}</div>`; await rideCard(id || l[0].id);
  },

  async settings() {
    const s = S.settings, st = await call('strava'); if (S.tab !== 'settings') return; show(null);
    const f = (k, l, u, a, note = '') => `<div class="line"><label for="f-${k}">${l}</label><span class="u"><input type="number" id="f-${k}" data-set="${k}" value="${s[k]}" ${a}>${u}</span>${note ? `<small>${note}</small>` : ''}</div>`, pct = (k, l, note) => `<div class="line"><label for="f-${k}">${l}</label><select id="f-${k}" data-set="${k}">${[0, 0.25, 0.5, 0.75, 1].filter(x => k === 'descentFeel' || x).map(x => `<option value="${x}" ${x === s[k] ? 'selected' : ''}>${x * 100}%</option>`).join('')}</select><small>${note}</small></div>`;
    panel.innerHTML = `<div class="body" style="padding-top:18px"><h2>You</h2><div class="box">${f('rider', 'Your weight', 'kg', 'min="35" max="180" step="0.1"')}${f('bike', 'Bike and kit', 'kg', 'min="4" max="30" step="0.1"', 'Together these decide how fast you climb.')}${f('ftp', 'FTP', 'W', 'min="60" max="600"', 'Sets workout targets. The ramp test measures it.')}</div>
      <h2>Feel</h2><div class="box">${pct('climbFeel', 'Climbs', 'Lower this if you run out of gears. Your speed stays true to the real gradient.')}${pct('descentFeel', 'Descents', 'How much the trainer eases off going down.')}</div>
      <h2>Map</h2><div class="box"><div class="line"><label for="f-mapStyle">Style</label><select id="f-mapStyle" data-set="mapStyle"><option value="satellite" ${s.mapStyle === 'satellite' ? 'selected' : ''}>Satellite</option><option value="map" ${s.mapStyle === 'map' ? 'selected' : ''}>Drawn map</option></select></div><input id="ak" type="password" autocomplete="off" placeholder="ArcGIS key (optional)" aria-label="ArcGIS key" value="${esc(s.arcgisKey || '')}" style="width:100%"><p class="mute" style="font-size:13px">For sharper satellite pictures, paste a free key from <button class="link" data-open="https://location.arcgis.com">ArcGIS Location Platform</button> with the basemap tiles permission.</p></div>
      <h2>Strava</h2><div class="box">${st.connected ? `<p>Connected${st.athlete ? ` as ${esc(st.athlete)}` : ''}.</p><div class="line"><label for="au">Upload rides when I save them</label><input type="checkbox" class="sw" id="au" data-set="autoUpload" ${s.autoUpload ? 'checked' : ''}></div><button class="link" data-act="strava-forget">Disconnect</button>` : `<p>Strava gives each personal app its own key. You only do this once.</p><ol><li>Open <button class="link" data-open="https://www.strava.com/settings/api">your Strava API page</button> and create an app with any name and website.</li><li>For the callback domain, enter <code>localhost</code>.</li><li>Copy the client ID and secret here.</li></ol><input id="sid" inputmode="numeric" autocomplete="off" placeholder="Client ID" aria-label="Client ID" style="width:100%"><input id="ssc" type="password" autocomplete="off" placeholder="Client secret" aria-label="Client secret" style="width:100%"><button class="btn main" data-act="strava-connect" style="width:100%">Connect Strava</button>${st.ready ? '<p class="mute" style="font-size:13px">Your key is saved, so you can leave the boxes empty.</p>' : ''}`}</div>
      <h2>Try it without the trainer</h2><div class="box"><div class="line"><label for="dm">Demo rider</label><input type="checkbox" class="sw" id="dm" ${dev.demo ? 'checked' : ''}><small>Pedals for you. Demo rides can’t go to Strava.</small></div></div>
      <h2>Connection trouble</h2><div class="box"><p class="mute">Copies a short log of what the trainer and strap sent, which helps work out what went wrong.</p><button class="btn" data-act="copy-log">Copy the connection log</button></div>
      <h2>Your data</h2><div class="box"><p class="mute">Everything stays on this computer. A backup holds your routes, workouts, rides, weight and FTP, but not your Strava sign-in.</p><div class="chips"><button data-act="backup">Save a backup</button><button data-act="import">Load a backup</button></div></div>
      <h2>About</h2><div class="box" style="font-size:14px"><p>Borne ${esc(await call('version'))}</p><p class="mute">Roads and places © <button class="link" data-open="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</button>, planned by <button class="link" data-open="https://brouter.de">BRouter</button>. Cycle routes from <button class="link" data-open="https://cycling.waymarkedtrails.org">Waymarked Trails</button>. Heights from AWS Terrain Tiles.</p><p class="mute">Borne isn’t connected with Garmin, Tacx, Strava or Zwift.</p></div></div>`;
    $('#ak').onchange = async e => { S.settings = await call('saveSettings', { arcgisKey: e.target.value.trim() }); world.restyle(S.settings.mapStyle, S.settings.arcgisKey); };
    $('#dm').onchange = e => { dev.demo = e.target.checked ? new Demo() : null; kit(); };
  },
};

/* ---------- workout and ride cards ---------- */
async function workoutCard(id) {
  const w = S.workouts.find(x => x.id === id), s = steps(w), q = load(s), f = S.settings.ftp; S.wsel = id; mark('wo', id); if (!S.lib.length) S.lib = await call('library'); const ready = S.lib.filter(r => r.ready); if (S.tab !== 'workouts') return;
  const on = S.onRoad && S.lib.find(r => r.id === S.onRoad); if (!on) S.onRoad = ''; bare(!on);
  show(`<div class="lead"><div><h1>${esc(w.name)}</h1><p class="mute">${esc(w.about)}</p>${facts([[mins(duration(s)), '', 'duration'], !w.test && [Math.round(q.tss), '', 'training load'], !w.test && [Math.round(q.intensity * 100), '%', 'of FTP overall']])}</div><div class="do"><button class="btn main go" data-act="start-workout">${icon('play')}Start</button></div></div>
    <canvas id="wb" style="height:132px;margin-top:18px"></canvas><div class="chips" style="margin-top:14px">${phrases(w.text, f).slice(0, 14).map(p => `<span class="chip n">${p}</span>`).join('')}${phrases(w.text, f).length > 14 ? '<span class="chip">and so on</span>' : ''}</div>
    <div class="opts"><label>On <select id="on"><option value="">No Map</option>${ready.length ? `<optgroup label="On a road">${ready.map(r => `<option value="${esc(r.id)}" ${r === on ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</optgroup>` : ''}<optgroup label="Fetched when you pick them">${S.lib.filter(r => !r.ready && r.kind === 'Climb').map(r => `<option value="${esc(r.id)}" ${r === on ? 'selected' : ''}>${esc(r.name)}, ${esc(r.from)}</option>`).join('')}</optgroup></select></label><button class="btn" data-act="edit-workout" style="height:42px">${w.mine ? 'Edit' : 'Copy and change'}</button>${w.mine ? '<button class="btn" data-act="remove-workout" style="height:42px">Delete</button>' : ''}</div>`);
  paint(() => blocks($('#wb'), s, { ftp: f })); const road = async (rid, ms) => { S.onRoad = rid; const r = await busy(() => call('openRoute', rid)); if (r && S.tab === 'workouts' && S.onRoad === rid) world.show(roadOf(r), ms); }; $('#on').onchange = async e => { const v = S.onRoad = e.target.value; bare(!v); if (v) road(v); S.settings = await call('saveSettings', { workoutOn: v }); }; if (on && (S.fitted !== 'workouts' || S.moved || !world.route || world.via)) { S.moved = false; road(on.id); } S.fitted = 'workouts';
}
async function rideCard(id) {
  const r = await call('ride', id), st = await call('strava'); if (!r || S.tab !== 'rides') return; const u = r.summary, test = r.test && u.best[60] ? Math.round(u.best[60] * 0.75) : null; S.sum = r; mark('ride', id); const placed = r.samples.some(s => s.lat != null); bare(!placed);
  show(`<div class="lead"><div><h1>${esc(r.name)}</h1><p class="mute">${day(r.start)}${r.versus ? `. ${esc(r.versus)}` : ''}</p></div><div class="do">${r.demo ? '' : r.strava ? `<button class="btn main" data-open="https://www.strava.com/activities/${esc(r.strava)}">View on Strava</button>` : st.connected ? `<button class="btn main" data-act="upload">${icon('up')}Upload to Strava</button>` : '<button class="btn main" data-go="settings">Connect Strava</button>'}<button class="btn icon" style="width:44px;height:44px" popovertarget="more" aria-label="More options">${icon('more')}</button></div></div>
    ${facts([[hms(u.moving), '', 'time'], [km(u.distance / 1000), 'km', 'distance'], [placed ? n0(u.climbed) : null, 'm', 'climbing'], [u.avgPower, 'W', 'average'], [u.normalised, 'W', 'normalised'], [u.avgHr, 'bpm', 'average'], [u.maxHr, 'bpm', 'highest'], [u.avgCadence, 'rpm', 'cadence'], [n0(u.kj), 'kJ', 'work'], [u.best[300], 'W', 'best 5 min'], [u.best[1200], 'W', 'best 20 min']])}
    ${test ? `<p class="warn">Your best minute was ${u.best[60]} W, which puts your FTP at about ${test} W. ${S.settings.ftp === test ? 'That’s what the app is using.' : `<button class="link" data-act="set-ftp" data-ftp="${test}">Use ${test} W</button>`}</p>` : ''}
    <canvas id="rc" style="height:170px;margin-top:16px"></canvas><div class="mute" style="display:flex;gap:18px;font-size:13px;margin-top:8px"><span><b style="color:#7CC7E4">Power</b></span><span><b style="color:#FF8DB8">Heart rate</b></span></div>
    <div id="more" popover style="width:220px"><div class="form"><button class="link" data-act="export">Save as a FIT file</button><button class="link" data-act="rename">Rename</button><button class="link" data-act="delete-ride">Delete</button></div></div>`);
  paint(() => rideChart($('#rc'), r.samples, S.settings.ftp)); if (placed) try { world.show(buildRoute(r.samples.map(s => ({ lat: s.lat, lng: s.lng, ele: s.e })), { smooth: 80 })); S.moved = true; } catch { world.clear(); }
}
const cache = new Map();
function steps(w) { const k = `${w.id}|${w.text}|${S.settings.ftp}`; if (!cache.has(k)) cache.set(k, parseWorkout(w.text, S.settings.ftp)); return cache.get(k); }
function groups(l) { const g = new Map(); for (const w of l) g.set(w.group, [...(g.get(w.group) || []), w]); return [...g]; }
function phrases(text, f) { // the plan in words, with watts worked out
  const parts = []; let depth = 0, cur = ''; for (const ch of text.replace(/\n/g, ',')) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch; } parts.push(cur);
  const W = (x, u) => Math.round(/w/i.test(u) ? +x : +x / 100 * f); return parts.map(p => esc(p.trim())).filter(Boolean).map(p => p.replace(/(\d[\dhms]*)\s+(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*(%|w)/gi, (_, d, a, b, u) => `${d} at ${b ? `${W(a, u)} to ${W(b, u)}` : W(a, u)} W`).replace(/(\d+)\s*[x×]\s*\(/gi, '$1 × (').replace(/(\d[\dhms]*)\s+free/gi, '$1 free riding'));
}

/* ---------- finding routes ---------- */
async function search(q) {
  if (!q) return; const h = $('#hits'); h.innerHTML = '<p class="mute pad">Searching</p>'; if (!S.lib.length) S.lib = await call('library'); const low = plain(q);
  const r = await busy(() => call('find', q)); if (!r || !$('#hits')) return; S.places = r.places; const own = S.lib.filter(x => plain(`${x.name} ${x.from || ''}`).includes(low)).slice(0, 5), simple = (k, v, a, b) => `<button class="row" data-${k}="${esc(v)}"><b>${esc(a)}</b><span></span><small style="white-space:normal">${esc(b)}</small></button>`;
  h.innerHTML = [own.length && `<h3 class="set">In your library</h3>${own.map(x => simple('route', x.id, x.name, x.from || x.place || '')).join('')}`, r.places.length && `<h3 class="set">Places</h3>${r.places.map((p, i) => simple('place', i, p.name, p.detail)).join('')}`, r.cycles.length && `<h3 class="set">Signed cycle routes</h3>${r.cycles.map(c => simple('cycle', c.id, c.name, c.detail)).join('')}`].filter(Boolean).join('') || `<p class="mute pad">${r.placesError && r.cyclesError ? esc(r.placesError) : `Nothing found for “${esc(q)}”. Try a town or pass on its own.`}</p>`;
  if (r.places[0]) world.look(...r.places[0].at);
}
function planner() {
  const f = $('#plan'); if (!f) return; const n = S.via.length;
  f.innerHTML = S.via.map((p, i) => `<div class="via"><label for="v${i}">${i === 0 ? 'From' : i === n - 1 ? 'To' : 'Via'}</label><input id="v${i}" data-via="${i}" value="${esc(p.text ?? (p.name ? `${p.name}${p.detail ? `, ${p.detail.split(', ').pop()}` : ''}` : ''))}" class="${p.at ? 'ok' : ''}" placeholder="${i === 0 ? 'Town or address' : 'Town, pass or address'}" autocomplete="off">${n > 2 && i > 0 && i < n - 1 ? `<button type="button" class="x" data-act="drop-via" data-i="${i}" aria-label="Remove">${icon('x')}</button>` : ''}</div>`).join('') + `<div id="opts"></div><div class="chips" style="margin:12px 0 4px 52px"><button type="button" data-act="add-via">Add a stop</button><button type="button" data-act="loop">Back to the start</button></div><button class="btn main" style="width:100%;margin-top:10px">Plan this ride</button>`;
  f.oninput = e => { const i = e.target.dataset.via; if (i != null) S.via[i] = { text: e.target.value }; e.target.classList.remove('ok'); };
  f.onsubmit = async e => {
    e.preventDefault();
    for (let i = 0; i < S.via.length; i++) { const p = S.via[i]; if (p.at) continue; const t = (p.text || '').trim(); if (!t) return toast(i === 0 ? 'Add a start.' : 'Fill in every stop, or remove the empty one.'); toast(`Looking up ${t}`, 0); const l = await busy(() => call('places', t)); if (!l) return; if (!l.length) return toast(`Couldn’t find ${t}. Try adding the country.`, 8000); if (l.length === 1) { S.via[i] = l[0]; continue; } S.choose = { i, l }; planner(); $('#opts').innerHTML = `<p class="mute" style="margin:12px 0 4px">Which ${esc(t)}?</p>` + l.slice(0, 5).map((x, k) => `<button type="button" class="row" data-choose="${k}"><b>${esc(x.name)}</b><span></span><small style="white-space:normal">${esc(x.detail)}</small></button>`).join(''); return; }
    planner(); const v = S.via, name = v[0].name === v[v.length - 1].name ? `${v[0].name} loop` : `${v[0].name} to ${v[v.length - 1].name}`; world.outline(v.map(x => x.at)); const id = await busy(() => call('plan', { name, via: v })); if (id) { S.via = [{}, {}]; S.kind = 'All'; S.q = ''; go('routes', id); }
  };
}

/* ---------- riding ---------- */
addEventListener('resize', foot);
function crop(r) { if (r.from <= 0 && r.to >= r.road.total) return r.road; const k = r.road, a = Math.round(r.from / k.step), b = Math.round(r.to / k.step), pts = []; for (let i = a; i <= b; i++) pts.push({ lat: k.lat[i], lng: k.lng[i], ele: k.ele[i] }); return buildRoute(pts, { smooth: 1, length: (b - a) * k.step }); }
async function startRide(r, workout, ghost) { // r is null for a workout without a road
  if (!dev.demo && dev.trainer.status !== 'on') { const a = await ask('Your trainer isn’t connected', '<p>Connect it now, or let the demo rider pedal while you look around.</p>', [['c', 'Connect trainer', 1], ['d', 'Use the demo rider'], ['x', 'Cancel']]); if (a === 'x') return; if (a === 'd') { dev.demo = new Demo(); kit(); } else { await connect('trainer'); if (dev.trainer.status !== 'on') return; } }
  const whole = !!r && r.from <= 0 && r.to >= r.road.total, road = r && crop(r), s = S.settings; Object.assign(dev.user, { rider: s.rider, bike: s.bike, crr: s.crr, cda: s.cda }); if (!whole || workout) ghost = null;
  const w = workout && { ...workout, steps: steps(workout) }, ses = new Session({ route: road, settings: s, workout: w, ghost }), id = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'), box = $('#ride'), long = road?.total > 9000; bare(!road);
  const head = { id, name: w && r ? `${w.name} on ${r.name}` : (w || r).name, route: whole && !w ? r.id : null, routeName: r?.name || null, workout: w?.id || null, test: !!w?.test, start: Date.now(), demo: !!dev.demo }, B = (k, i, l) => `<button class="btn icon" data-r="${k}" aria-label="${l}" title="${l}">${icon(i)}</button>`;
  box.innerHTML = `<div class="tile trip"><div class="mute">${esc((r || w).name)}</div><div class="t" id="t-t">0:00</div><div class="d"><span id="t-d">0.0 km</span><span id="t-u"></span></div>${ghost ? `<div class="vs" id="vs"><b id="t-g">Level</b><span>against ${esc(ghost.name.replace(/^You/, 'you').replace(/^Your/, 'your'))}</span></div>` : ''}</div>
  ${w ? '<div class="tile block"><div class="c" id="w-left"></div><div class="w" id="w-now"></div><div class="x2" id="w-next"></div><div class="k"><button data-r="easier">Easier</button><span id="w-bias">100%</span><button data-r="harder">Harder</button><button class="last" data-r="skip">Skip</button></div></div>' : ''}
  ${road ? '<div class="tile hill"><div class="g"><span id="b-g">0</span><i>%</i></div><b id="b-l"></b><p id="b-w"></p><p id="b-x"></p></div>' : '<div class="tile stage"><canvas id="f-w"></canvas></div>'}
  <div class="note" id="note">Start pedalling</div>
  <div class="tile dock"><div class="nums"><div class="pw"><div><b id="g-p">0</b><span>watts</span></div><div class="gauge" id="gauge"><div class="bar"><div class="fill" id="g-f"></div>${w ? '<div class="aim" id="g-a"></div>' : ''}</div><span id="g-t"></span></div></div><div><b id="g-h">–</b><span>bpm</span></div><div><b id="g-c">–</b><span>rpm</span></div><div><b id="g-v" style="min-width:2.1em">0.0</b><span>km/h</span></div>
    <div class="ctl">${dev.demo ? '<button class="btn" data-r="less">−20 W</button><button class="btn" data-r="more">+20 W</button>' : ''}${road ? B('view', 'view', 'Move the camera') : ''}${B('full', 'full', 'Full screen')}${B('pause', 'pause', 'Pause')}${B('end', 'end', 'End ride')}</div></div>
    ${road ? `<div class="road ${long || w ? '' : 'one'}">${w ? '<canvas id="f-w"></canvas>' : long ? '<canvas id="f-n"></canvas>' : ''}<canvas id="f-a"></canvas></div>` : ''}</div>`;
  document.body.classList.add('riding'); box.hidden = false; call('awake', true); if (road) { world.show(road, null); world.ride(true); }
  const R = S.ride = { ses, head, world, kept: 0, raf: 0, last: performance.now(), shown: 0, trace: [] }; foot(); await call('keep', head, []);
  R.tick = setInterval(() => { const now = performance.now(), dt = Math.min(2, (now - R.last) / 1000); R.last = now; ses.tick(dt, dev.readings()); dev.command = ses.command(); if (w && ses.samples.length !== R.n) { R.n = ses.samples.length; R.trace.push([ses.wt, ses.power3s()]); } paintHud(R); if (ses.samples.length - R.kept >= 10) { const k = ses.samples.slice(R.kept); R.kept = ses.samples.length; call('keep', null, k).catch(() => {}); } if (ses.finished && !R.asking) endRide(true); }, 250);
  if (!road) return; let f0 = performance.now(); const frame = t => { R.raf = requestAnimationFrame(frame); const dt = Math.min(0.1, (t - f0) / 1000); f0 = t; const goal = ses.d + ses.v * Math.min(0.5, (t - R.last) / 1000); R.shown += ses.v * dt; R.shown += (goal - R.shown) * Math.min(1, dt * 3); const fold = Math.floor(R.shown / road.total), x = R.shown - fold * road.total, p = at(road, fold % 2 ? road.total - x : x); p.dir = fold % 2 ? -1 : 1; world.follow(p, ghost ? ses.ghostAt() : null, dt); }; R.raf = requestAnimationFrame(frame);
}
const put = (id, v) => { const e = document.getElementById(id); if (e && e.textContent !== String(v)) e.textContent = v; };
function paintHud(R) {
  const s = R.ses, w = !!s.workout, x = dev.readings(), p = s.pos, road = s.route, ftp = s.settings.ftp, watts = s.power3s(), aim = s.target();
  put('g-p', watts); put('g-h', x.hr || '–'); put('g-c', x.cadence ?? '–'); put('g-v', (s.v * 3.6).toFixed(1)); put('t-t', hms(s.t)); put('t-d', `${(s.d / 1000).toFixed(s.d < 100000 ? 2 : 1)} km`); put('t-u', road ? `${n0(s.climbed)} m up` : `${hms(s.workout.total - s.wt)} left`);
  const full = 1.5, fill = $('#g-f'); if (fill) { const f = watts / ftp; fill.style.width = `${Math.min(100, f / full * 100)}%`; fill.style.background = ZONES[zone(f)]; } const off = aim && !s.stopped && Math.abs(watts - aim) > Math.max(15, aim * 0.08); $('#gauge')?.classList.toggle('off', !!off); const A = $('#g-a'); if (A) { A.hidden = !aim; A.style.left = `${Math.min(100, aim / ftp / full * 100)}%`; } put('g-t', aim ? (off ? (watts > aim ? 'ease off a little' : 'push a little more') : `on target, ${Math.round(aim)} W`) : `${Math.round(watts / ftp * 100)}% of FTP`);
  const g = s.ghostGap(), V = $('#vs'); if (g != null && V) { const a = Math.round(Math.abs(g)); put('t-g', a < 1 ? 'Level' : `${hms(a)} ${g > 0 ? 'ahead' : 'behind'}`); V.classList.toggle('up', a >= 1 && g > 0); V.classList.toggle('down', a >= 1 && g < 0); }
  if (road) {
  const G = $('#b-g'); put('b-g', p.grade.toFixed(1).replace('-', '−')); if (G) G.parentElement.style.color = gradeColor(p.grade + 0.5);
  const climb = p.dir > 0 ? road.climbs.find(c => p.d >= c.start - 1 && p.d < c.end) : null, end = climb ? climb.end : p.dir > 0 ? road.total : 0, left = Math.abs(end - p.d) / 1000, k2 = p.dir > 0 ? Math.min(road.total, p.d + 1000) : Math.max(0, p.d - 1000), gn = Math.abs(k2 - p.d) > 150 ? (at(road, k2).ele - p.ele) / Math.abs(k2 - p.d) * 100 : null;
  put('b-l', `${left < 10 ? left.toFixed(1) : Math.round(left)} km to the ${climb ? 'top' : 'finish'}`); put('b-w', climb ? `${n0(Math.max(0, climb.topEle - p.ele))} m still to climb` : `At ${n0(p.ele)} m`); put('b-x', gn == null ? 'Nearly there' : `Next km ${gn.toFixed(1).replace('-', '−')}%`);
  }
  const n = $('#note'), msg = s.paused ? 'Paused. Press space to carry on' : !x.live && !dev.demo ? (dev.trainer.status === 'lost' ? 'Lost the trainer. Reconnecting' : 'Waiting for the trainer') : s.auto ? (s.t ? 'Paused. Pedal to carry on' : 'Start pedalling') : s.ease < 0.95 ? 'Easing off while you find your cadence' : ''; if (n) { n.hidden = !msg; if (msg) n.textContent = msg; }
  if (w) { const c = s.current(); if (c) { put('w-left', hms(Math.ceil(c.left))); const T = z => z.free ? 'Free riding' : z.from === z.to ? `${Math.round(z.from * ftp * s.bias)} W` : `${Math.round(z.from * ftp * s.bias)} to ${Math.round(z.to * ftp * s.bias)} W`; put('w-now', `${T(c.step)}${c.step.rep ? `, ${c.step.rep[0]} of ${c.step.rep[1]}` : ''}`); const nx = s.workout.steps[c.i + 1]; put('w-next', nx ? `Then ${len(nx.dur)} ${nx.free ? 'free riding' : `at ${T(nx)}`}` : 'Last one'); put('w-bias', `${Math.round(s.bias * 100)}%`); } }
  if ((R.pt = (R.pt || 0) + 1) % 2 === 1) { const gh = s.ghost && !w ? s.ghostAt() : null, fwd = p.dir > 0; if (road) profile($('#f-a'), road, { at: p.d, ghost: gh, done: fwd ? p.d : null }); const N = $('#f-n'); if (N) { const a = Math.max(0, Math.min(road.total - 3000, p.d - 300)); profile(N, road, { from: a, to: a + 3000, at: p.d, ghost: gh, unit: 500, done: fwd ? p.d : null }); } const K = $('#f-w'); if (K) blocks(K, s.workout.steps, { at: s.wt, ftp, trace: R.trace, bias: s.bias }); }
}
async function endRide(auto) {
  const R = S.ride; if (!R || R.asking) return; R.asking = true; const s = R.ses; if (!auto) s.pause(); dev.command = { mode: 'slope', grade: 0 }; let a;
  if (s.samples.length < 20) a = await ask('End this ride?', '<p>It’s too short to save.</p>', [['drop', 'End ride', 1], ['on', 'Keep riding']]);
  else a = await ask(auto ? (s.workoutDone ? 'Workout done' : 'You made it') : 'End this ride?', `<p>${hms(s.t)}, ${km(s.d / 1000)} km${s.route ? ` and ${n0(s.climbed)} m of climbing` : ''} at ${s.summary().avgPower} W.</p>`, [['save', 'Save ride', 1], ['on', 'Keep riding'], ['drop', 'Throw it away']]);
  if (a === 'on') { R.asking = false; if (auto) s.keepRiding(); s.resume(); return; }
  if (a === 'drop' && s.samples.length > 300 && await ask('Throw this ride away?', '<p>It can’t be brought back.</p>', [['y', 'Throw it away'], ['n', 'Go back', 1]]) !== 'y') { R.asking = false; return endRide(auto); }
  clearInterval(R.tick); cancelAnimationFrame(R.raf); if (s.route) world.ride(false); document.body.classList.remove('riding'); $('#ride').hidden = true; $('#ride').innerHTML = ''; S.moved = !!s.route || S.moved; S.ride = null; call('awake', false);
  if (a === 'drop') { await call('discard'); return go(s.route ? 'routes' : 'workouts'); }
  const gap = s.ghost && s.d >= s.route.total * 0.99 ? s.ghost.time - s.t : null, ride = { ...R.head, complete: !!R.head.route && !R.head.demo && s.d >= s.route.total * 0.99 && !s.extended, samples: s.samples, summary: s.summary(), versus: gap == null ? null : `${hms(Math.abs(gap))} ${gap >= 0 ? 'quicker' : 'slower'} than ${s.ghost.name.replace(/^You/, 'you').replace(/^Your/, 'your')}.` };
  await busy(() => call('saveRide', ride)); await go('rides', ride.id); if (S.settings.autoUpload && !ride.demo && (await call('strava')).connected) upload();
}
async function upload() { toast('Sending to Strava', 0); const r = await busy(() => call('uploadRide', S.sum.id)); if (r) { toast(r.duplicate ? 'This ride was already on Strava.' : 'It’s on Strava.'); go('rides', S.sum.id); } }
const RIDE = { pause() { const s = S.ride.ses; s.paused ? s.resume() : s.pause(); const b = $('[data-r=pause]'); b.innerHTML = icon(s.paused ? 'play' : 'pause'); b.title = b.ariaLabel = s.paused ? 'Carry on' : 'Pause'; }, end: () => endRide(false), full: () => { document.body.classList.toggle('full'); call('fullscreen'); }, view() { world.close = !world.close; }, easier() { const s = S.ride.ses; s.bias = Math.max(0.5, +(s.bias - 0.05).toFixed(2)); }, harder() { const s = S.ride.ses; s.bias = Math.min(1.5, +(s.bias + 0.05).toFixed(2)); }, skip: () => S.ride.ses.skip(), more() { dev.demo.watts += 20; }, less() { dev.demo.watts = Math.max(0, dev.demo.watts - 20); } };
addEventListener('keydown', e => { if (!S.ride || $('#dlg').open || e.metaKey || e.ctrlKey) return; const k = { ' ': 'pause', Escape: 'end', f: 'full', c: 'view', '-': 'easier', '=': 'harder', '+': 'harder' }[e.key]; if (!k || (/easier|harder/.test(k) && !S.ride.ses.workout)) return; e.preventDefault(); RIDE[k](); });

/* ---------- actions ---------- */
const ACT = {
  async import() { const l = await busy(() => call('importFiles')); if (!l?.length) return; const bad = l.filter(x => x.error); if (bad.length) toast(bad.map(b => b.error).join(' '), 10000); const back = l.find(x => x.restored); if (back) return restored(back.restored); const ok = l.find(x => x.id), w = l.find(x => x.workout); if (ok) { S.kind = 'All'; go('routes', ok.id); } else if (w) { S.wq = 'All'; go('workouts', w.workout); } },
  findit: () => go('find', S.q),
  async start() { if (!S.route) return; const w = $('#wo').value, gi = $('#gh').value; S.settings = await call('saveSettings', { lastRoad: S.route.id }); startRide(S.route, w ? S.workouts.find(x => x.id === w) : null, gi !== '' ? S.route.ghosts[+gi] : null); },
  async 'start-workout'() { const w = S.workouts.find(x => x.id === S.wsel), id = $('#on').value; if (!id) return startRide(null, w); const r = await busy(() => call('openRoute', id)); if (!r) return; S.settings = await call('saveSettings', { lastRoad: id }); const road = roadOf(r); startRide({ ...r, road, from: 0, to: road.total }, w); },
  async 'remove-route'() { if (await ask('Remove this route?', '<p>Your rides on it are kept.</p>', [['y', 'Remove', 1], ['n', 'Cancel']]) === 'y') { await call('removeRoute', S.sel); S.sel = null; go('routes'); } },
  'new-workout': () => go('build'), 'edit-workout'() { const w = S.workouts.find(x => x.id === S.wsel); go('build', w.mine ? w : { ...w, id: null, name: `${w.name}, mine` }); },
  async 'save-workout'() { const id = await busy(() => call('saveWorkout', { id: S.editing.id, name: $('#wn').value.trim() || 'My workout', about: $('#wa').value.trim(), text: $('#wt').value.trim() })); if (id) { S.wq = 'All'; go('workouts', id); } },
  async 'remove-workout'() { if (await ask('Delete this workout?', '', [['y', 'Delete', 1], ['n', 'Cancel']]) === 'y') { await call('removeWorkout', S.wsel); S.wsel = null; go('workouts'); } },
  'add-via'() { S.via.splice(S.via.length - 1, 0, {}); planner(); }, 'drop-via'(b) { S.via.splice(+b.dataset.i, 1); planner(); }, loop() { S.via.push({ ...S.via[0] }); planner(); },
  async 'strava-rides'() { const r = await busy(() => call('stravaRides', 1)); if (r) $('#sl').innerHTML = r.rides.map(x => row('sride', x.id, esc(x.name), day(x.date), `${km(x.km)} km`, `${n0(x.gain)} m up`)).join('') || '<p class="mute pad">No outdoor rides in your last 100 activities.</p>'; },
  async 'strava-routes'() { const r = await busy(() => call('stravaRoutes')); S.sroutes = r; if (r) $('#sl').innerHTML = r.map(x => row('sroute', x.id, esc(x.name), 'Saved route', `${km(x.km)} km`, `${n0(x.gain)} m up`)).join('') || '<p class="mute pad">You have no saved cycling routes on Strava.</p>'; },
  async 'strava-connect'() { const a = $('#sid').value.trim(), b = $('#ssc').value.trim(); if (a || b) { if (!a || !b) return toast('Fill in both boxes.'); await call('stravaApp', a, b); } toast('Finish signing in with your browser', 0); if (await busy(() => call('stravaConnect'))) { toast('Strava is connected.'); go('settings'); } },
  async 'strava-forget'() { await call('stravaForget'); go('settings'); }, upload, async export() { const f = await busy(() => call('exportRide', S.sum.id)); if (f) toast(`Saved to ${f}`); },
  async rename() { const p = ask('Rename this ride', `<input id="nn" value="${esc(S.sum.name)}" maxlength="100" aria-label="Name">`, [['y', 'Save', 1], ['n', 'Cancel']]), i = $('#nn'); let v = i.value; i.oninput = () => v = i.value; i.select(); if (await p === 'y' && v.trim()) { await call('saveRide', { ...S.sum, name: v.trim() }); go('rides', S.sum.id); } },
  async 'delete-ride'() { if (await ask('Delete this ride?', '<p>It can’t be brought back here. Anything already on Strava stays there.</p>', [['y', 'Delete', 1], ['n', 'Cancel']]) === 'y') { await call('removeRide', S.sum.id); go('rides'); } },
  async 'set-ftp'(b) { S.settings = await call('saveSettings', { ftp: +b.dataset.ftp }); toast(`Workouts now use ${b.dataset.ftp} W.`); go('rides', S.sum.id); },
  async backup() { const f = await busy(() => call('saveBackup')); if (f) toast(`Saved to ${f}`); },
  demo() { dev.demo = null; kit(); if (S.tab === 'settings') go('settings'); toast('Demo rider is off.'); }, async 'copy-log'() { await navigator.clipboard.writeText(dev.log.join('\n') || 'Nothing has connected yet.'); toast('Copied.'); },
};
async function restored(r) {
  if (r.settings && await ask('Use the weight and FTP from this file?', `<p>${[r.settings.rider && `${r.settings.rider} kg`, r.settings.bike && `${r.settings.bike} kg bike`, r.settings.ftp && `FTP ${r.settings.ftp} W`].filter(Boolean).join(', ')}. Choose no if the file came from someone else.</p>`, [['y', 'Yes, they’re mine', 1], ['n', 'No, keep my own']]) === 'y') S.settings = await call('saveSettings', r.settings);
  const c = (n, w) => n ? `${n} ${w}${n > 1 ? 's' : ''}` : '', l = [c(r.routes, 'route'), c(r.workouts, 'workout'), c(r.rides, 'ride')].filter(Boolean); toast(l.length ? `Added ${l.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : 'Nothing new in that file.'); S.workouts = await call('workouts'); cache.clear(); S.kind = 'All'; S.q = ''; go('routes', r.first || undefined);
}
const added = id => { if (id && typeof id === 'object') return restored(id); if (id) { S.kind = 'All'; S.q = ''; go('routes', id); } };
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || b.closest('dialog')) return; const d = b.dataset; if (b.closest('[popover]')) b.closest('[popover]').hidePopover();
  if (d.go) go(d.go); else if (d.kit) connect(d.kit); else if (d.route) S.tab === 'routes' ? select(d.route) : added(d.route); else if (d.wo) workoutCard(d.wo); else if (d.kind) { S.kind = d.kind; $$('[data-kind]').forEach(x => x.setAttribute('aria-pressed', x === b)); S.drawList(); } else if (d.wq) { S.wq = d.wq; go('workouts'); } else if (d.ride) rideCard(d.ride); else if (d.open) call('open', d.open); else if (d.site) call('browse', d.site); else if (d.r) { RIDE[d.r](b); b.blur(); }
  else if (d.climb) { const c = S.route.road.climbs[+d.climb]; b.getAttribute('aria-pressed') === 'true' ? S.setSection(0, S.route.road.total) : S.setSection(c.start, c.end); }
  else if (d.cycle) added(await busy(() => call('addCycleRoute', d.cycle))); else if (d.place) { const p = S.places[+d.place]; world.look(...p.at); S.via = S.via[0].at || S.via[0].text || p.pass ? [S.via[0], ...S.via.slice(1, -1), p] : [p, ...S.via.slice(1)]; planner(); $('#plan').scrollIntoView({ block: 'center', behavior: 'smooth' }); const empty = $$('#plan input').find(i => !i.value); empty?.focus({ preventScroll: true }); toast(`${p.name} is in your plan. ${empty ? 'Now add the other end.' : 'Press Plan this ride.'}`); }
  else if (d.choose) { S.via[S.choose.i] = S.choose.l[+d.choose]; planner(); $('#plan').requestSubmit(); } else if (d.sride) added(await busy(() => call('addStravaRide', d.sride))); else if (d.sroute) added(await busy(() => call('addStravaRoute', d.sroute, S.sroutes.find(x => x.id === d.sroute).name))); else if (d.act) ACT[d.act]?.(b);
});
document.addEventListener('change', async e => { const k = e.target.dataset?.set; if (!k) return; const el = e.target, v = el.type === 'checkbox' ? el.checked : k === 'mapStyle' ? el.value : +el.value; if (typeof v === 'number' && (!Number.isFinite(v) || (el.min && v < +el.min) || (el.max && v > +el.max))) { el.value = S.settings[k]; return toast(`That needs to be between ${el.min} and ${el.max}.`); } S.settings = await call('saveSettings', { [k]: v }); if (k === 'mapStyle') world.restyle(v, S.settings.arcgisKey); });
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', async e => { e.preventDefault(); if (S.ride) return; let id; for (const f of e.dataTransfer.files) id = await busy(async () => call('importBuffer', f.name, await f.arrayBuffer())) || id; added(id); });
addEventListener('resize', () => { if (S.ride) foot(); else try { S.paint?.(); } catch {} });
window.borne.onProgress(t => toast(t, 0)); window.borne.onImported(r => { if (r.error) toast(r.error, 9000); else { toast('Added to your library.'); added(r.id); } });

S.settings = await call('settings'); S.onRoad = S.settings.workoutOn || ''; world.restyle(S.settings.mapStyle, S.settings.arcgisKey); S.workouts = await call('workouts'); kit(); await document.fonts.load('600 20px Instrument'); await go('routes');
if (S.settings.fresh) { // first time: two numbers make every ride and workout right
  const p = ask('Welcome to Borne', `<p>Two numbers make the hills and workouts right for you. You can change them later in Settings.</p><div class="form" style="margin-top:16px"><div class="line"><label for="w1">Your weight</label><span class="u"><input type="number" id="w1" min="35" max="180" step="0.1" value="75" style="margin:0">kg</span></div><div class="line"><label for="w2">FTP</label><span class="u"><input type="number" id="w2" min="60" max="600" value="200" style="margin:0">W</span><small>The power you could hold for about an hour. Leave it if you don’t know, and try the ramp test under Workouts.</small></div></div>`, [['y', 'Get started', 1]]); const v = {}; for (const [id, k] of [['w1', 'rider'], ['w2', 'ftp']]) { const i = $(`#${id}`); v[k] = +i.value; i.oninput = () => { const x = +i.value; if (x >= +i.min && x <= +i.max) v[k] = x; }; } $('#w1').select(); await p; S.settings = await call('saveSettings', v); cache.clear(); }
const lost = await call('recover'); if (lost) { const { summarise } = await import('/shared/session.js'); let up = 0; lost.samples.forEach((s, i, a) => { if (i && s.e > a[i - 1].e) up += s.e - a[i - 1].e; }); if (await ask('You have an unsaved ride', `<p>${esc(lost.name)}, ${day(lost.start)}, ${hms(lost.samples.at(-1).s)}.</p>`, [['y', 'Save it', 1], ['n', 'Throw it away']]) === 'y') { await call('saveRide', { ...lost, summary: summarise(lost.samples, { climbed: up }) }); go('rides', lost.id); } else await call('discard'); }
if (S.settings.devices?.trainer) window.borne.auto('trainer'); else if (S.settings.devices?.hr) window.borne.auto('hr');
window.__ready = true;
