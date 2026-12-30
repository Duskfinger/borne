export let UA = 'Borne (indoor cycling desktop app)';
export const setAgent = v => { UA = `Borne/${v} (indoor cycling desktop app)`; };
const wait = ms => new Promise(r => setTimeout(r, ms));
export async function get(url, { json = true, tries = 4, headers = {}, timeout = 30000, fetcher = globalThis.__fetch || fetch } = {}) {
  let last;
  for (let n = 0; n < tries; n++) {
    if (n) await wait(800 * 2 ** n);
    let res;
    try { res = await fetcher(url, { headers: { 'User-Agent': UA, ...headers }, signal: AbortSignal.timeout(timeout) }); }
    catch (e) { last = Object.assign(new Error('No connection. Check your internet and try again.'), { cause: e }); continue; }
    if (res.ok) return json ? res.json() : Buffer.from(await res.arrayBuffer());
    const body = await res.text().catch(() => '');
    last = Object.assign(new Error(res.status === 429 || res.status >= 500 || res.status === 403 ? 'The map service is busy. Try again in a minute.' : (body.slice(0, 160) || `The server answered ${res.status}.`)), { status: res.status, body });
    if (res.status !== 429 && res.status !== 403 && res.status < 500) break;
  }
  throw last;
}
