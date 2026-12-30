// Workouts are plain text: "10m 50-70%, 5x(3m 118%, 3m 50%), 10m 60-40%".
// Durations: 30s, 5m, 1m30, 1h. Targets: % of FTP, watts (220w), a ramp (50-70%), or "free" to ride the road's own gradient.
export function parseDuration(s) {
  const m = /^(?:(\d+)h)?(?:(\d+(?:\.\d+)?)m(?:(\d+)s?)?)?(?:(\d+)s)?$/i.exec(s.trim());
  if (!m || !s.trim()) return NaN;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) + (+m[4] || 0);
}

export function parseWorkout(text, ftp = 250) {
  const src = text.replace(/\n/g, ','); let i = 0;
  const fail = msg => { throw new Error(msg); };
  const ws = () => { while (i < src.length && /[\s,;+]/.test(src[i])) i++; };
  function list(depth) {
    const out = [];
    for (;;) {
      ws();
      if (i >= src.length) { if (depth) fail('A bracket is opened but never closed.'); return out; }
      if (src[i] === ')') { if (!depth) fail('There is a closing bracket with no opening one.'); i++; return out; }
      const rep = /^(\d+)\s*[x×]\s*\(/i.exec(src.slice(i));
      if (rep) {
        i += rep[0].length; const inner = list(depth + 1), n = +rep[1];
        if (n < 1 || n > 60) fail('Repeats need to be between 1 and 60.');
        for (let k = 0; k < n; k++) for (const s of inner) out.push({ ...s, rep: s.rep ?? [k + 1, n] });
        continue;
      }
      const end = src.slice(i).search(/[,;)]/), chunk = src.slice(i, end < 0 ? undefined : i + end).trim();
      i = end < 0 ? src.length : i + end;
      const p = /^(\S+)\s+(.+)$/.exec(chunk) || fail(`"${chunk}" needs a duration and a target, such as 5m 90%.`);
      const dur = parseDuration(p[1]); if (!(dur > 0)) fail(`"${p[1]}" isn't a duration. Try 30s, 5m or 1m30.`);
      if (/^free/i.test(p[2])) { out.push({ dur, free: true }); continue; }
      const t = /^(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?)\s*)?(%|w)?$/i.exec(p[2].trim()) || fail(`"${p[2]}" isn't a target. Try 90%, 220w or 50-70%.`);
      const k = /w/i.test(t[3] || '') ? 1 / ftp : 0.01, from = +t[1] * k, to = t[2] ? +t[2] * k : from;
      if (Math.max(from, to) > 4) fail(`${p[2]} is over 400% of your FTP.`);
      out.push({ dur, from, to });
    }
  }
  const steps = list(0); if (!steps.length) fail('Add at least one step.');
  let t = 0; for (const s of steps) { s.start = t; t += s.dur; }
  if (t > 8 * 3600) fail('That workout is over 8 hours long.');
  return steps;
}

export const duration = steps => steps.reduce((a, s) => a + s.dur, 0);
export function targetAt(steps, t) {
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (t < s.start + s.dur) return { i, step: s, left: s.start + s.dur - t, frac: s.free ? null : s.from + (s.to - s.from) * (t - s.start) / s.dur };
  }
  return null;
}
export function load(steps) { // estimated intensity and training stress from the plan
  const total = duration(steps), x = [];
  for (let t = 0; t < total; t++) x.push(targetAt(steps, t).frac ?? 0.7);
  let sum = 0, acc = 0, n = 0;
  for (let t = 0; t < total; t++) { acc += x[t]; if (t >= 30) acc -= x[t - 30]; if (t >= 29) { sum += (acc / 30) ** 4; n++; } }
  const intensity = n ? (sum / n) ** 0.25 : x.reduce((a, b) => a + b, 0) / (total || 1);
  return { intensity, tss: total / 3600 * intensity * intensity * 100 };
}
export function zone(frac) {
  if (frac == null) return 0;
  return frac < 0.56 ? 1 : frac < 0.76 ? 2 : frac < 0.88 ? 3 : frac < 0.95 ? 4 : frac < 1.06 ? 5 : frac < 1.21 ? 6 : 7;
}

export function parseZwo(xml) { // workouts exported for Zwift
  const tag = n => (new RegExp(`<${n}>([\\s\\S]*?)</${n}>`, 'i').exec(xml) || [])[1]?.trim();
  const body = (/<workout>([\s\S]*?)<\/workout>/i.exec(xml) || [])[1]; if (!body) throw new Error('This .zwo file has no workout in it.');
  const parts = [], pc = x => `${+(x * 100).toFixed(1)}%`;
  for (const m of body.matchAll(/<(Warmup|Cooldown|Ramp|SteadyState|IntervalsT|FreeRide|MaxEffort)\b([^>]*)>/gi)) {
    const a = Object.fromEntries([...m[2].matchAll(/(\w+)\s*=\s*"([^"]*)"/g)].map(x => [x[1].toLowerCase(), x[2]]));
    const k = m[1].toLowerCase(), d = `${Math.round(+a.duration || 0)}s`;
    if (k === 'steadystate') parts.push(`${d} ${pc(+a.power || (+a.powerlow + +a.powerhigh) / 2)}`);
    else if (k === 'intervalst') parts.push(`${a.repeat || 1}x(${Math.round(+a.onduration)}s ${pc(+a.onpower || +a.poweronhigh || 1)}, ${Math.round(+a.offduration)}s ${pc(+a.offpower || +a.poweroffhigh || 0.5)})`);
    else if (k === 'freeride' || k === 'maxeffort') parts.push(`${d} free`);
    else parts.push(`${d} ${pc(+a.powerlow || +a.power)}-${pc(+a.powerhigh || +a.power)}`.replace(/%-/, '-'));
  }
  return { name: tag('name') || 'Imported workout', about: (tag('description') || '').replace(/<[^>]+>/g, '').slice(0, 300), text: parts.join(', ') };
}

const W = (id, group, name, about, text, extra) => ({ id, group, name, about, text, ...extra });
export const LIBRARY = [
  W('recovery-30', 'Easy', 'Recovery spin', 'Half an hour with no strain. Good the day after a hard run.', '5m 40-50%, 20m 52%, 5m 50-40%'),
  W('endurance-60', 'Easy', 'Steady hour', 'Conversational riding that builds your base.', '8m 50-65%, 47m 68%, 5m 60-45%'),
  W('endurance-90', 'Easy', 'Endurance with lifts', 'Ninety minutes in zone 2 with four short lifts to break it up.', '10m 50-65%, 4x(13m 67%, 4m 80%), 7m 65%, 5m 60-45%'),
  W('tempo-2x15', 'Tempo', 'Tempo 2 × 15', 'Two comfortably hard blocks.', '10m 50-75%, 2x(15m 82%, 5m 55%), 5m 55-45%'),
  W('tempo-3x12', 'Tempo', 'Tempo waves', 'Tempo that rises and falls, like rolling hills.', '10m 50-75%, 3x(3m 78%, 3m 86%, 3m 78%, 3m 88%, 4m 55%), 5m 55-45%'),
  W('tempo-45', 'Tempo', 'Long climb tempo', 'Forty-five minutes without a break, the feel of one big pass.', '12m 50-75%, 15m 80%, 15m 83%, 15m 86%, 8m 60-45%'),
  W('sweetspot-3x10', 'Sweet spot', 'Sweet spot 3 × 10', 'Just under threshold. A lot of benefit for the fatigue.', '10m 50-75%, 3x(10m 90%, 4m 55%), 6m 55-45%'),
  W('sweetspot-2x20', 'Sweet spot', 'Sweet spot 2 × 20', 'The classic long version.', '10m 50-75%, 2x(20m 90%, 6m 55%), 5m 55-45%'),
  W('four-passes', 'Sweet spot', 'Four passes', 'Four climbs with a push over each summit, then a short descent. Made with the Dolomites in mind.', '10m 50-75%, 4x(12m 88%, 1m 108%, 5m 50%), 6m 55-45%'),
  W('threshold-4x8', 'Threshold', 'Threshold 4 × 8', 'Eight-minute efforts right at your FTP.', '12m 50-80%, 4x(8m 100%, 4m 50%), 6m 55-45%'),
  W('threshold-2x20', 'Threshold', 'Threshold 2 × 20', 'Two long efforts at your limit. Come to this one fresh.', '12m 50-80%, 2x(20m 97%, 8m 50%), 5m 55-45%'),
  W('over-unders', 'Threshold', 'Over-unders', 'Swing just below and just above threshold to practise clearing fatigue.', '12m 50-80%, 3x(4x(2m 95%, 1m 106%), 5m 50%), 6m 55-45%'),
  W('vo2-5x3', 'VO2 max', 'VO2 5 × 3', 'Three-minute efforts with equal rest. The standard starting point.', '12m 50-80%, 2x(30s 110%, 1m 50%), 2m 50%, 5x(3m 116%, 3m 50%), 8m 55-45%'),
  W('vo2-4x4', 'VO2 max', 'VO2 4 × 4', 'Longer efforts, slightly lower power.', '12m 50-80%, 2x(30s 110%, 1m 50%), 2m 50%, 4x(4m 111%, 4m 50%), 7m 55-45%'),
  W('vo2-3015', 'VO2 max', '30/15s', 'Three sets of thirteen short efforts. Easier on the legs, hard on the lungs.', '14m 50-80%, 3x(13x(30s 120%, 15s 50%), 3m30 50%), 8m 55-45%'),
  W('vo2-4020', 'VO2 max', '40/20s', 'Three sets of eight, with less rest than it looks.', '14m 50-80%, 3x(8x(40s 120%, 20s 50%), 5m 50%), 7m 55-45%'),
  W('vo2-6x2', 'VO2 max', 'VO2 6 × 2', 'Shorter and sharper.', '12m 50-80%, 2x(30s 110%, 1m 50%), 2m 50%, 6x(2m 122%, 3m 50%), 7m 55-45%'),
  W('intervals-1min', 'Sprints', 'One-minute intervals', 'Eight hard minutes, well above VO2.', '14m 50-80%, 8x(1m 140%, 3m 50%), 8m 55-45%'),
  W('sprints-15s', 'Sprints', 'Sprints 10 × 15s', 'Full gas for fifteen seconds, then a proper rest.', '14m 50-80%, 10x(15s 200%, 2m45 50%), 7m 55-45%'),
  W('tabata', 'Sprints', 'Tabata', 'Two sets of eight, twenty seconds on and ten off. Short and brutal.', '14m 50-80%, 2x(8x(20s 165%, 10s 45%), 6m 50%), 6m 55-45%'),
  W('mixed-60', 'Mixed', 'Mixed hour', 'Tempo first, then VO2, then sprints, so every system gets some work.', '10m 50-75%, 12m 84%, 3m 50%, 4x(2m 116%, 2m 50%), 2m 50%, 5x(20s 175%, 1m40 50%), 7m 55-45%'),
  W('mixed-75', 'Mixed', 'Mixed long', 'Sweet spot, over-unders and VO2 in one session.', '10m 50-75%, 12m 90%, 4m 50%, 4x(2m 95%, 1m 106%), 4m 50%, 5x(2m 118%, 2m 50%), 13m 68%, 7m 55-45%'),
  W('pyramid', 'Mixed', 'Pyramid', 'Up from one minute to four and back down. Power drops as the efforts get longer.', '12m 50-80%, 1m 125%, 1m 50%, 2m 118%, 2m 50%, 3m 112%, 3m 50%, 4m 106%, 4m 50%, 3m 112%, 3m 50%, 2m 118%, 2m 50%, 1m 125%, 8m 55-45%'),
  W('race-day', 'Mixed', 'Race day', 'Tempo with surges, then a long pull and a sprint finish.', '10m 50-80%, 6x(3m 82%, 20s 150%, 1m 95%), 5m 60%, 10m 98%, 3m 88%, 20s 200%, 7m 50-40%'),
  W('hills-and-tempo', 'Mixed', 'Tempo and road', 'Tempo blocks with free riding between, where the road sets the resistance.', '10m 50-75%, 3x(8m 84%, 6m free), 6m 55-45%'),
  W('ramp-test', 'Test', 'Ramp test', 'Power rises every minute until you can’t hold it. Stop when you’re done, and the app works out your FTP.', `5m 45%, ${Array.from({ length: 22 }, (_, i) => `1m ${46 + i * 6}%`).join(', ')}`, { test: true }),
];
