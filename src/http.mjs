// Polite HTTP: generic identity, timeout, one retry, per-host pause, robots.txt check.
const UA = 'Mozilla/5.0 (compatible; opportunity-reader)';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const nextSlot = new Map(), robots = new Map();

async function raw(url, timeout) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: '*/*' }, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  if (!r.ok) { const e = new Error(`HTTP ${r.status}`); e.status = r.status; throw e; }
  return r;
}

export function robotsAllows(txt, path) {
  let group = false, sawRule = true, best = { len: -1, allow: true };
  for (const line of txt.replace(/&#xA;/g, '\n').split(/\r?\n/)) {
    const m = line.replace(/#.*/, '').trim().match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase(), val = m[2].trim();
    if (key === 'user-agent') { if (sawRule) group = false; if (val === '*') group = true; sawRule = false; continue; }
    if (key !== 'allow' && key !== 'disallow') continue;
    sawRule = true;
    if (!group || !val) continue;
    const re = new RegExp('^' + val.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*'));
    if (re.test(path) && (val.length > best.len || (val.length === best.len && key === 'allow'))) best = { len: val.length, allow: key === 'allow' };
  }
  return best.allow;
}

async function checkRobots(u) {
  if (!robots.has(u.origin)) robots.set(u.origin, raw(u.origin + '/robots.txt', 12000).then(r => r.text()).catch(() => ''));
  return robotsAllows(await robots.get(u.origin), u.pathname + u.search);
}

export async function get(url, { json = false, page = false, gap = 700, timeout = 45000 } = {}) {
  const u = new URL(url);
  if (page && !(await checkRobots(u))) throw new Error('robots.txt disallows this page');
  const at = Math.max(Date.now(), nextSlot.get(u.host) || 0);
  nextSlot.set(u.host, at + gap);
  await sleep(Math.max(0, at - Date.now()));
  for (let i = 0; ; i++) {
    try { const r = await raw(url, timeout); return json ? await r.json() : await r.text(); }
    catch (e) { if (i || (e.status && e.status < 500 && e.status !== 429)) throw e; await sleep(3000); }
  }
}

export async function pool(items, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
