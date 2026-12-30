// Starts the real app with a test script inside it: node test/app/run.mjs screens | trainer | fec | ftms (fec and ftms are the two halves of trainer, and can run at the same time)
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url'; import electron from 'electron';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..'), linux = process.platform === 'linux'; let failed = false;
function run(script, env = {}, args = [], settings) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'borne-test-')); if (settings) fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(settings));
  console.log(`\n${script} ${Object.entries(env).map(e => e.join('=')).join(' ')}`);
  const r = spawnSync(electron, ['.', ...args, ...(linux ? ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : [])], { cwd: root, env: { ...process.env, ...env, BORNE_TEST: path.join(here, `${script}.mjs`), BORNE_DATA: data }, encoding: 'utf8', timeout: 300000 });
  console.log((r.stdout || '').split(/\r?\n/).filter(l => /^(ok|FAIL|console)/.test(l)).join('\n')); if (r.status !== 0) { failed = true; console.log((r.stderr || '').split('\n').filter(l => l && !/dbus|DevTools listening/.test(l)).slice(-15).join('\n')); } fs.rmSync(data, { recursive: true, force: true });
}
const which = process.argv[2];
for (const [NEO, PORT] of [['fec', '9333'], ['ftms', '9334']]) if (!which || which === 'trainer' || which === NEO) run('trainer', { NEO, PORT }, [`--remote-debugging-port=${PORT}`], { rider: 75, ftp: 250 });
if (!which || which === 'screens') run('screens');
process.exit(failed ? 1 : 0);
