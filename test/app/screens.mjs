// Walks through every screen with the demo rider and saves pictures to test/app/shots. Look at them after any visual change.
import { app, dialog } from 'electron'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { fileURLToPath } from 'node:url'; import { install, sleep } from './fake.mjs';
if (!process.env.LIVE) install(); // LIVE=1 uses the real maps and services
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shots'); fs.mkdirSync(out, { recursive: true });
const win = globalThis.__win, wc = win.webContents, js = c => wc.executeJavaScript(c, true); let bad = 0;
const wait = async (c, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(c).catch(() => false)) return true; await sleep(150); } console.log('FAIL timed out waiting for', c); bad++; return false; };
const still = () => wait('__app.world.map.areTilesLoaded() && !__app.world.map.isMoving()'), hit = async s => { await js(`document.querySelector(${JSON.stringify(s)}).click()`); await sleep(600); };
const shot = async n => { await js('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))'); await sleep(1000); fs.writeFileSync(path.join(out, `${n}.png`), (await wc.capturePage()).toPNG()); console.log('ok   picture', n); };
const jump = async (d, t, up) => { await js(`(()=>{const s=__app.S.ride.ses;s.d=${d};s.t=${t};s.climbed=${up};__app.S.ride.shown=${d};__app.world.b=null})()`); for (let i = 0; i < 6; i++) { await sleep(600); await js('(()=>{const W=__app.world;W.checked=0;W.p=W.want})()'); } await wait('__app.world.map.areTilesLoaded()'); };
wc.on('console-message', e => { if (e.level === 'error') { console.log('FAIL console:', String(e.message).slice(0, 300)); bad++; } });
try {
  win.setContentSize(1440, 900); await wait('document.querySelector("#dlg").open'); await shot('01-welcome'); await hit('#dlg [data-v=y]'); await wait('!!__app.S.route'); await still(); await shot('02-routes');
  await js('__app.S.setSection(2000,7000)'); await shot('03-section'); await js('__app.S.setSection(0,1e9)');
  await hit('[data-go=workouts]'); await still(); await shot('04-workouts'); await hit('[data-act=edit-workout]'); await shot('05-build');
  await hit('[data-go=find]'); await wait('!!document.querySelector("#fi")'); await js(`document.querySelector('#fi').value='passo giau';document.querySelector('#fq').requestSubmit()`); await wait('!!document.querySelector("[data-place]")'); await still(); await shot('06-find');
  await hit('[data-go=settings]'); await wait('!!document.querySelector("#dm")'); await shot('07-settings'); await hit('#dm');
  await hit('[data-go=routes]'); await still(); await hit('[data-act=start]'); await wait('!!__app.S.ride'); await jump(4000, 1100, 270); await shot('08-ride'); await hit('[data-r=pause]'); await shot('09-paused'); await hit('[data-r=pause]'); await sleep(22000); await hit('[data-r=end]'); await shot('10-end'); await hit('#dlg [data-v=save]'); await wait('!!document.querySelector("#rc")'); await still(); await shot('11-summary');
  await hit('[data-go=workouts]'); await hit('[data-wo=over-unders]'); await hit('[data-act=start-workout]'); await wait('!!__app.S.ride'); await sleep(2000); await js('__app.S.ride.ses.wt=1150'); await jump(3000, 1150, 200); await shot('12-workout-ride'); win.setContentSize(1000, 680); await sleep(1500); await shot('13-small-window'); await hit('[data-r=end]'); await js(`document.querySelector('#dlg [data-v=drop]').click()`); await sleep(800);
  const f = path.join(os.tmpdir(), 'borne-check.borne'); dialog.showSaveDialog = async () => ({ filePath: f }); await js(`borne.call('saveBackup')`); const b = JSON.parse(fs.readFileSync(f)); fs.rmSync(f); const ok = b.rides.length === 1 && b.routes.length > 0 && !/secret|refresh/.test(Object.keys(b.settings).join()); console.log(ok ? 'ok   backup holds the ride and routes, and no sign-in' : 'FAIL backup'); if (!ok) bad++;
} catch (e) { console.log('FAIL', e); bad++; }
app.exit(bad ? 1 : 0);
