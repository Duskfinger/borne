// Talks to the trainer and the heart rate strap over Bluetooth.
import { UUID, fec, FecParser, ftms, parseFtmsBike, PowerParser, parseHeartRate } from '/shared/protocol.js';
const wait = ms => new Promise(r => setTimeout(r, ms));

export class Devices extends EventTarget {
  constructor() {
    super();
    this.trainer = { status: 'off', name: null }; this.hr = { status: 'off', name: null };
    this.r = { power: 0, cadence: null, hr: null, powerAt: 0, cadenceAt: 0, hrAt: 0 }; this.user = { rider: 75, bike: 8.5, crr: 0.004, cda: 0.32 };
    this.command = { mode: 'slope', grade: 0 }; this.demo = null; this.log = [];
    setInterval(() => this.pump(), 500);
  }
  note(m) { this.log.push(`${new Date().toLocaleTimeString()} ${m}`); if (this.log.length > 200) this.log.shift(); }
  changed() { this.dispatchEvent(new Event('change')); }
  set(kind, o) { Object.assign(this[kind], o); this.note(`${kind}: ${this[kind].status}${o.problem ? ' ' + o.problem : ''}`); this.changed(); }

  readings() {
    if (this.demo) return this.demo.read(this.command);
    const now = Date.now(), r = this.r, on = this.trainer.status === 'on' && now - r.powerAt < 3500;
    // Neo trainers sometimes drop the cadence reading for a moment, so hold the last one briefly while there is power.
    const cad = r.cadence > 0 && now - r.cadenceAt < (r.power > 40 ? 4000 : 1500) ? r.cadence : on && r.cadence != null ? (r.power > 40 ? null : 0) : null;
    return { power: on ? r.power : 0, cadence: cad, hr: now - r.hrAt < 6000 ? r.hr : null, live: on };
  }
  take(x, fromStrap) {
    const now = Date.now(), r = this.r;
    if (x.power != null) { r.power = Math.max(0, x.power); r.powerAt = now; }
    if (x.cadence != null) { if (x.cadence > 0) { r.cadence = Math.round(x.cadence); r.cadenceAt = now; } else if (now - r.cadenceAt > 1500) r.cadence = 0; }
    if (x.hr && (fromStrap || this.hr.status !== 'on')) { r.hr = x.hr; r.hrAt = now; }
  }

  async connect(kind, { remembered } = {}) { // must run from a click
    const optional = [UUID.FTMS, UUID.FEC, UUID.POWER, UUID.HR, UUID.BATTERY];
    const filters = kind === 'hr' ? [{ services: [UUID.HR] }] : [{ services: [UUID.FTMS] }, { services: [UUID.FEC] }, { services: [UUID.POWER] }, { namePrefix: 'Tacx' }];
    if (!navigator.bluetooth) throw new Error('Bluetooth isn’t available on this computer.');
    if (!remembered) window.borne.want(null);
    let device;
    try { device = await navigator.bluetooth.requestDevice({ filters, optionalServices: optional }); }
    catch (e) { this.note(`${kind}: ${e.name} ${e.message}`); if (e.name === 'NotFoundError' && !/adapter/i.test(e.message)) return null; throw new Error(/adapter|globally|turned off/i.test(e.message) ? 'Bluetooth is off. Turn it on and try again.' : e.message); }
    await this.disconnect(kind); const slot = this[kind]; slot.device = device; slot.wanted = true;
    device.addEventListener('gattserverdisconnected', () => { if (slot.wanted && slot.device === device && slot.status !== 'connecting') this.retry(kind); });
    const label = device.name || (kind === 'hr' ? 'Heart rate strap' : 'Trainer'); this.set(kind, { status: 'connecting', name: label, problem: null });
    try { await this.open(kind); } catch (e) { slot.wanted = false; this.set(kind, { status: 'off', problem: e.message }); throw new Error(e.friendly || `Couldn’t connect to ${label}. Close any other app that’s using it, then try again.`); }
    return label;
  }
  async retry(kind) {
    const slot = this[kind]; this.set(kind, { status: 'lost' });
    for (let n = 0; slot.wanted; n++) { await wait(Math.min(15000, 1000 * 2 ** n)); if (!slot.wanted) return; try { await this.open(kind); return; } catch (e) { this.note(`${kind} retry: ${e.message}`); try { slot.device.gatt.disconnect(); } catch {} } }
  }
  async disconnect(kind) { const s = this[kind]; s.wanted = false; try { s.device?.gatt.disconnect(); } catch {} s.device = null; if (s.status !== 'off') this.set(kind, { status: 'off', name: null }); }

  async open(kind) {
    const slot = this[kind], gatt = await slot.device.gatt.connect();
    const listen = async (svc, uuid, fn) => { const c = await svc.getCharacteristic(uuid); c.addEventListener('characteristicvaluechanged', e => { try { fn(e.target.value); } catch (err) { this.note(`read: ${err.message}`); } }); await c.startNotifications(); return c; };
    const service = async id => { try { return await gatt.getPrimaryService(id); } catch { return null; } };
    if (kind === 'hr') {
      const s = await service(UUID.HR); if (!s) throw Object.assign(new Error('no heart rate service'), { friendly: 'That device doesn’t share heart rate over Bluetooth.' });
      await listen(s, UUID.HR_MEASURE, v => this.take({ hr: parseHeartRate(v) }, true)); return this.set('hr', { status: 'on' });
    }
    slot.control = null; slot.lastSent = 0; slot.sent = null; slot.busy = false; slot.fails = 0;
    const fm = await service(UUID.FTMS), fe = await service(UUID.FEC), cp = await service(UUID.POWER);
    if (fm) try {
      const c = await listen(fm, UUID.FTMS_CONTROL, v => this.note(`control reply ${[...new Uint8Array(v.buffer)].map(b => b.toString(16)).join(' ')}`));
      await c.writeValueWithResponse(ftms.requestControl()); await c.writeValueWithResponse(ftms.start());
      await listen(fm, UUID.FTMS_BIKE, v => this.take(parseFtmsBike(v))); slot.control = { type: 'ftms', char: c };
    } catch (e) { this.note(`ftms: ${e.message}`); }
    if (!slot.control && fe) {
      const p = new FecParser(); await listen(fe, UUID.FEC_RX, v => this.take(p.push(v))); const c = await fe.getCharacteristic(UUID.FEC_TX);
      slot.control = { type: 'fec', char: c }; await this.write(fec.user(this.user)); await this.write(fec.wind(this.user.cda));
    }
    if (cp && !(slot.control?.type === 'fec')) { const p = new PowerParser(); await listen(cp, UUID.POWER_MEASURE, v => { const x = p.push(v); if (slot.control) delete x.power; this.take(x); }).catch(() => {}); }
    if (!slot.control && !cp) throw Object.assign(new Error('no trainer services'), { friendly: 'That device isn’t a trainer or power meter.' });
    this.set('trainer', { status: 'on', problem: slot.control ? null : 'This one can be read but not controlled, so hills won’t change the resistance.', protocol: slot.control?.type || 'power only' });
  }
  async write(bytes) { // a dead link can leave a write hanging, so give up after four seconds
    const c = this.trainer.control.char, w = c.properties.writeWithoutResponse && this.trainer.control.type === 'fec' ? c.writeValueWithoutResponse(bytes) : c.writeValueWithResponse(bytes); return Promise.race([w, wait(4000).then(() => { throw new Error('no reply'); })]);
  }

  async pump() { // send the newest command, and repeat it now and then in case one was missed
    const t = this.trainer, c = this.command; if (t.status !== 'on' || !t.control || t.busy) return;
    const key = c.mode === 'power' ? `p${c.watts}` : `s${c.grade.toFixed(1)}`, now = Date.now();
    if (key === t.sent && now - t.lastSent < 4000) return;
    if (c.mode === 'slope' && t.sent?.[0] === 's' && now - t.lastSent < 900) return;
    t.busy = true;
    try {
      const u = this.user, k = t.control.type === 'ftms' ? ftms : fec;
      await this.write(c.mode === 'power' ? k.power(c.watts) : t.control.type === 'ftms' ? ftms.slope(c.grade, u.crr, u.cda) : fec.slope(c.grade, u.crr)); t.sent = key; t.lastSent = now; t.fails = 0;
    } catch (e) { this.note(`write: ${e.message}`); t.fails++; if (t.fails === 2 && t.control.type === 'ftms') try { await this.write(ftms.requestControl()); } catch {} if (t.fails >= 4) { t.fails = 0; this.note('trainer: not answering, reconnecting'); try { t.device.gatt.disconnect(); } catch {} } }
    t.busy = false;
  }
}

// A pretend rider, for trying the app without a trainer.
export class Demo {
  constructor(watts = 230) { this.watts = watts; this.p = 0; this.hr = 95; this.last = Date.now(); this.stopped = false; }
  read(cmd) {
    const now = Date.now(), dt = Math.min(1, (now - this.last) / 1000); this.last = now;
    const goal = this.stopped ? 0 : cmd.mode === 'power' ? cmd.watts : this.watts;
    this.p += (goal - this.p) * Math.min(1, dt * 1.6); const p = this.p < 3 ? 0 : Math.max(0, this.p + (Math.random() - 0.5) * 12);
    this.hr += ((this.stopped ? 95 : 88 + this.p * 0.31) - this.hr) * Math.min(1, dt / 25);
    return { power: Math.round(p), cadence: p > 10 ? Math.round(cmd.mode === 'slope' && cmd.grade > 7 ? 74 : 88) : 0, hr: Math.round(this.hr), live: true };
  }
}
