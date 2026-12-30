// Pairs with a pretend Tacx Neo 2 and heart rate strap through Chromium's real Bluetooth code, and checks what the app sends.
// NEO=fec is Tacx's own protocol (older firmware), NEO=ftms is the standard one (newer firmware).
import { app } from 'electron'; import { install, sleep } from './fake.mjs';
install(); await sleep(2500);
const wc = globalThis.__win.webContents, js = c => wc.executeJavaScript(c, true), mode = process.env.NEO || 'fec'; let bad = 0;
const check = (what, ok, got = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${got}`); if (!ok) bad++; };
const wait = async (c, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(c).catch(() => false)) return true; await sleep(100); } check(`waiting for ${c}`, false); return false; };
wc.on('console-message', e => { if (e.level === 'error') console.log('console:', String(e.message).slice(0, 200)); });

/* ---------- the pretend devices, driven through Chrome's Bluetooth test tools ---------- */
const info = await (await fetch(`http://127.0.0.1:${process.env.PORT || 9333}/json/version`)).json(), ws = new WebSocket(info.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
let n = 0; const pending = new Map(), full = x => `0000${x}-0000-1000-8000-00805f9b34fb`;
const cmd = (m, params = {}) => new Promise((ok, no) => { pending.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method: `BluetoothEmulation.${m}`, params })); });
const NEO = 'AA:BB:CC:00:00:01', HRM = 'AA:BB:CC:00:00:02', FEC = '6e40fec1-b5a3-f393-e0a9-e50e24dcca9e', chars = {}, writes = [];
const service = async (address, serviceUuid) => (await cmd('addService', { address, serviceUuid })).serviceId;
const add = async (k, serviceId, characteristicUuid, properties) => { chars[k] = (await cmd('addCharacteristic', { serviceId, characteristicUuid, properties })).characteristicId; await cmd('addDescriptor', { characteristicId: chars[k], descriptorUuid: full('2902') }).catch(() => {}); };
const build = {
  async [NEO]() {
    if (mode === 'fec') { const s = await service(NEO, FEC); await add('rx', s, FEC.replace('fec1', 'fec2'), { notify: true }); await add('tx', s, FEC.replace('fec1', 'fec3'), { write: true, writeWithoutResponse: true }); }
    else { const s = await service(NEO, full('1826')); await add('ctl', s, full('2ad9'), { write: true, indicate: true }); await add('bike', s, full('2ad2'), { notify: true }); }
    await add('cps', await service(NEO, full('1818')), full('2a63'), { notify: true });
  },
  async [HRM]() { await add('hr', await service(HRM, full('180d')), full('2a37'), { notify: true }); },
};
ws.onmessage = async e => {
  const m = JSON.parse(e.data), p = m.params; if (m.id) { const [ok, no] = pending.get(m.id); pending.delete(m.id); return m.error ? no(new Error(m.error.message)) : ok(m.result); }
  try {
    if (m.method === 'BluetoothEmulation.gattOperationReceived') { if (p.type === 'connection') await build[p.address]?.(); await cmd('simulateGATTOperationResponse', { address: p.address, type: p.type, code: 0 }); }
    if (m.method === 'BluetoothEmulation.characteristicOperationReceived') { const write = p.type.startsWith('write'); if (write) writes.push(Buffer.from(p.data || '', 'base64')); await cmd('simulateCharacteristicOperationResponse', { characteristicId: p.characteristicId, type: write ? 'write' : p.type, code: 0 }).catch(() => {}); }
  } catch (err) { console.log('console: emulator', m.method, err.message); }
};
const last = () => writes[writes.length - 1] || Buffer.alloc(13);

try {
  await wait('window.__ready===true');
  // The emulator can't send live readings, so put them in where the browser would.
  await js(`(()=>{const P=BluetoothRemoteGATTCharacteristic.prototype,o=P.startNotifications;window.__ch={};P.startNotifications=function(){__ch[this.uuid.slice(0,8)]=this;return o.call(this)};window.__say=(k,b)=>{const c=__ch[k];if(!c)return;Object.defineProperty(c,'value',{configurable:true,value:new DataView(Uint8Array.from(b).buffer)});c.dispatchEvent(new Event('characteristicvaluechanged'))}})()`);
  await cmd('enable', { state: 'powered-on', leSupported: true }); const extra = [{ key: 89, data: 'AAA=' }], main = mode === 'fec' ? FEC : full('1826');
  await cmd('simulatePreconnectedPeripheral', { address: NEO, name: 'Tacx Neo 2 12345', manufacturerData: extra, knownServiceUuids: [main, full('1818')] }); await cmd('simulatePreconnectedPeripheral', { address: HRM, name: 'HRM-Dual:123456', manufacturerData: extra, knownServiceUuids: [full('180d')] });
  const say = (deviceAddress, name, uuid) => cmd('simulateAdvertisement', { entry: { deviceAddress, rssi: -50, scanRecord: { name, uuids: [uuid], appearance: 0, txPower: 0, manufacturerData: extra } } }).catch(() => {}); setInterval(() => { say(NEO, 'Tacx Neo 2 12345', main); say(HRM, 'HRM-Dual:123456', full('180d')); }, 700);
  for (const k of ['trainer', 'hr']) { js(`document.querySelector('[data-kit=${k}]').click()`); await wait("!!document.querySelector('#found button')"); await sleep(1600); await js("document.querySelector('#found button').click()"); await wait(`__app.dev.${k}.status==='on'`); check(`${k} connects`, await js(`__app.dev.${k}.status==='on'`), await js(`__app.dev.${k}.name`)); }
  check('the right protocol is used', await js('__app.dev.trainer.protocol') === mode, mode);

  const fe = (w, c) => { const m = [0xa4, 9, 0x4e, 5, 0x19, 0, c, 0, 0, w & 255, 0x20 | w >> 8, 0x20]; m.push(m.reduce((a, b) => a ^ b, 0)); return m; }, tell = (k, b) => js(`__say('${k}',${JSON.stringify(b)})`).catch(() => {});
  const pump = setInterval(() => { tell('6e40fec2', fe(251, 86)); tell('00002ad2', [0x44, 0, 0x10, 0x0e, 172, 0, 251, 0]); tell('00002a37', [0, 148]); }, 250); await sleep(1000);
  const r = await js('__app.dev.readings()'); check('power, cadence and heart rate are read', r.power === 251 && r.cadence === 86 && r.hr === 148, JSON.stringify(r));

  await js("document.querySelector('[data-route=alpe-dhuez]').click()"); await wait('__app.S.route?.id==="alpe-dhuez"'); await js("document.querySelector('[data-act=start]').click()"); await wait('!!__app.S.ride'); await sleep(2500); await js('__app.S.ride.ses.d=5000'); await sleep(4000);
  const grade = await js('__app.S.ride.ses.pos.grade'), sent = mode === 'fec' ? last().readUInt16LE(9) / 100 - 200 : last().readInt16LE(3) / 100; check('resistance follows the road', last()[mode === 'fec' ? 4 : 0] === (mode === 'fec' ? 0x33 : 0x11) && Math.abs(sent - grade) < 0.6, `sent ${sent.toFixed(2)}%, road ${grade.toFixed(2)}%`);
  await js("document.querySelector('[data-r=end]').click()"); await wait('document.querySelector("#dlg").open'); await js("document.querySelector('#dlg [data-v=drop]').click()"); await wait('!__app.S.ride');

  await js("document.querySelector('[data-go=workouts]').click()"); await wait("!!document.querySelector('[data-wo=vo2-5x3]')"); await js("document.querySelector('[data-wo=vo2-5x3]').click()"); await sleep(500); await js("document.querySelector('[data-act=start-workout]').click()"); await wait('!!__app.S.ride'); await sleep(2000); await js('__app.S.ride.ses.wt=1200'); await sleep(3000);
  const aim = await js('__app.S.ride.ses.target()'), watts = mode === 'fec' ? last().readUInt16LE(10) / 4 : last().readInt16LE(1); check('a workout sets the target power', last()[mode === 'fec' ? 4 : 0] === (mode === 'fec' ? 0x31 : 0x05) && Math.abs(watts - aim) <= 1, `sent ${watts} W, target ${aim} W`);

  clearInterval(pump); await sleep(4500); check('power drops to zero when the trainer goes quiet', (await js('__app.dev.readings()')).power === 0);
  await cmd('simulateGATTDisconnection', { address: NEO }); await sleep(1500); writes.length = 0; for (let i = 0; i < 90 && !(writes.length && await js("__app.dev.trainer.status==='on'")); i++) await sleep(500); check('it reconnects by itself and carries on', writes.length > 0, await js('__app.dev.log.slice(-4).join(" | ")'));
  { const d = await js("borne.call('settings').then(s=>s.devices)"), names = await js('[__app.dev.trainer.device?.name, __app.dev.hr.device?.name]'); check('named devices are remembered', (!names[0] || d.trainer === names[0]) && (!names[1] || d.hr === names[1]), JSON.stringify(d)); }
} catch (e) { check('no errors', false, e.stack); }
app.exit(bad ? 1 : 0);
