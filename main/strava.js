// Your own Strava connection: sign in through the browser, upload rides, fetch your rides and saved routes.
import http from 'node:http'; import crypto from 'node:crypto';
import { UA } from './net.js';
export const PORT = 47815;
const BASES = ['https://www.strava.com/api/v3', 'https://api-v3.strava.com']; // Strava moves to the second address during 2027
const f = (...a) => (globalThis.__fetch || fetch)(...a);

export class Strava {
  constructor(store, open) { this.store = store; this.open = open; }
  get auth() { return this.store.secret('strava') || {}; }
  status() { const a = this.auth; return { ready: !!(a.id && a.secret), connected: !!a.refresh, athlete: a.athlete || null }; }
  setApp(id, secret) { this.store.setSecret('strava', { id: String(id).trim(), secret: String(secret).trim() }); }
  forget() { const { id, secret } = this.auth; this.store.setSecret('strava', { id, secret }); }

  async connect() {
    const a = this.auth, state = crypto.randomBytes(12).toString('hex'); if (!a.id) throw new Error('Add your Strava client ID and secret first.');
    this.server?.close();
    const code = await new Promise((resolve, reject) => {
      const done = (fn, v) => { clearTimeout(timer); this.server?.close(); this.server = null; fn(v); };
      const timer = setTimeout(() => done(reject, new Error('Strava sign-in timed out. Try again.')), 5 * 60000);
      this.server = http.createServer((req, res) => {
        const u = new URL(req.url, `http://localhost:${PORT}`); if (u.pathname !== '/strava') { res.writeHead(404); return res.end(); }
        const ok = u.searchParams.get('state') === state && u.searchParams.get('code'), scope = u.searchParams.get('scope') || '';
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!doctype html><title>Borne</title><body style="font:18px system-ui;padding:3rem">${ok ? 'Strava is connected. You can close this tab and go back to Borne.' : 'Strava was not connected. Go back to Borne and try again.'}`);
        if (!ok) return done(reject, new Error('Strava sign-in was cancelled.'));
        if (!scope.includes('activity:write')) return done(reject, new Error('Borne needs permission to upload. Connect again and leave that box ticked.'));
        done(resolve, u.searchParams.get('code'));
      }).on('error', () => done(reject, new Error('Another program is using the sign-in port. Restart Borne and try again.'))).listen(PORT, '127.0.0.1');
      this.open(`https://www.strava.com/oauth/authorize?client_id=${encodeURIComponent(a.id)}&response_type=code&redirect_uri=${encodeURIComponent(`http://localhost:${PORT}/strava`)}&approval_prompt=auto&scope=read,activity:write,activity:read_all,read_all&state=${state}`);
    });
    await this.token({ grant_type: 'authorization_code', code }); return this.status();
  }
  async token(body) {
    const a = this.auth;
    const r = await f('https://www.strava.com/oauth/token', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA }, body: JSON.stringify({ client_id: a.id, client_secret: a.secret, ...body }) });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 400 ? 'Strava didn’t accept that sign-in. Check the client ID and secret, then connect again.' : 'Strava isn’t answering. Try again shortly.');
    const t = await r.json();
    this.store.setSecret('strava', { ...a, access: t.access_token, refresh: t.refresh_token, expires: t.expires_at, athlete: t.athlete ? [t.athlete.firstname, t.athlete.lastname].filter(Boolean).join(' ') : a.athlete });
  }
  async api(path, init = {}) {
    if (!this.auth.refresh) throw new Error('Connect Strava in Settings first.');
    if ((this.auth.expires || 0) < Date.now() / 1000 + 120) await this.token({ grant_type: 'refresh_token', refresh_token: this.auth.refresh });
    let r;
    for (const base of BASES) {
      try { r = await f(base + path, { ...init, headers: { ...init.headers, 'User-Agent': UA, Authorization: `Bearer ${this.auth.access}` } }); } catch { throw new Error('No connection to Strava. The ride is saved here, so you can upload it later.'); }
      if (r.status !== 404 && r.status !== 410) break;
    }
    if (r.status === 401) throw new Error('Strava has signed you out. Connect it again in Settings.');
    if (r.status === 429) throw new Error('Strava’s limit is used up for now. Try again in 15 minutes.');
    return r;
  }
  async upload(fit, { name, id, description }) {
    const form = new FormData();
    form.set('file', new Blob([fit]), `${id}.fit`); form.set('data_type', 'fit'); form.set('name', name); form.set('sport_type', 'VirtualRide'); form.set('external_id', `borne-${id}`); // trainer is left out, because it hides the map
    if (description) form.set('description', description);
    const r = await this.api('/uploads', { method: 'POST', body: form }); let j = await r.json().catch(() => ({}));
    for (let i = 0; i < 40; i++) {
      if (j.error) { const dup = /duplicate of.*?(\d{6,})/i.exec(j.error); if (dup) return { activity: dup[1], duplicate: true }; throw new Error(`Strava couldn’t read the ride: ${String(j.error).replace(/<[^>]+>/g, '')}`); }
      if (j.activity_id) return { activity: String(j.activity_id) };
      if (!r.ok) throw new Error(j.message ? `Strava refused the upload: ${j.message}` : 'Strava refused the upload.');
      await new Promise(x => setTimeout(x, 1500)); j = await (await this.api(`/uploads/${j.id}`)).json();
    }
    throw new Error('Strava is still processing the ride. Look for it there in a few minutes.');
  }
  async rides(page = 1) {
    const l = await (await this.api(`/athlete/activities?per_page=100&page=${page}`)).json();
    return { more: l.length === 100, rides: l.filter(a => /Ride/.test(a.sport_type) && a.start_latlng?.length && a.distance > 1000).map(a => ({ id: String(a.id), name: a.name, date: a.start_date_local, km: a.distance / 1000, gain: a.total_elevation_gain })) };
  }
  async ride(id) {
    const [a, s] = [await (await this.api(`/activities/${id}`)).json(), await (await this.api(`/activities/${id}/streams?keys=latlng,altitude,time,distance&key_by_type=true`)).json()];
    if (!s.latlng?.data?.length || !s.altitude) throw new Error('That ride has no GPS track.');
    const D = s.distance.data, T = s.time.data, date = a.start_date_local.slice(0, 10);
    return { name: a.name, length: D[D.length - 1], points: s.latlng.data.map((l, i) => ({ lat: l[0], lng: l[1], ele: s.altitude.data[i] })), ghosts: [{ name: `You on ${new Date(a.start_date_local.replace('Z', '')).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`, date, time: T[T.length - 1], track: T.map((t, i) => [t, Math.round(D[i])]).filter((_, i) => i % 3 === 0 || i === T.length - 1) }] };
  }
  async routes() {
    const me = await (await this.api('/athlete')).json(), l = await (await this.api(`/athletes/${me.id}/routes?per_page=100`)).json();
    return l.filter(r => r.type === 1 || r.type == null).map(r => ({ id: r.id_str || String(r.id), name: r.name, km: r.distance / 1000, gain: r.elevation_gain }));
  }
  async route(id) { const r = await this.api(`/routes/${id}/export_gpx`); if (!r.ok) throw new Error('Strava couldn’t export that route.'); return Buffer.from(await r.arrayBuffer()); }
}
