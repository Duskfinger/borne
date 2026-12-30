import fs from 'node:fs'; import path from 'node:path';
export class Store {
  constructor(dir, crypt) { this.dir = dir; this.crypt = crypt; for (const d of ['routes', 'rides']) fs.mkdirSync(path.join(dir, d), { recursive: true }); }
  file(...p) { return path.join(this.dir, ...p); }
  read(name, fallback) { try { return JSON.parse(fs.readFileSync(this.file(name), 'utf8')); } catch { return fallback; } }
  write(name, data) { const f = this.file(name), t = f + '.tmp'; fs.writeFileSync(t, JSON.stringify(data)); fs.renameSync(t, f); }
  list(dir) { return fs.readdirSync(this.file(dir)).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)); }
  remove(name) { fs.rmSync(this.file(name), { force: true }); }
  secret(k) { const v = this.read('secrets.json', {})[k]; if (!v) return null; try { return JSON.parse(this.crypt.on() ? this.crypt.open(Buffer.from(v, 'base64')) : Buffer.from(v, 'base64').toString()); } catch { return null; } }
  setSecret(k, v) { const all = this.read('secrets.json', {}), s = JSON.stringify(v); all[k] = (this.crypt.on() ? this.crypt.seal(s) : Buffer.from(s)).toString('base64'); this.write('secrets.json', all); }
}
export const safeId = s => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'route';
