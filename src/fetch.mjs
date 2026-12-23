import { readFile, writeFile } from 'node:fs/promises';
import { get, pool } from './http.mjs';
import * as N from './normalise.mjs';
import { payFromText, dollarFor, resolvePay, fieldOf, toHKD } from './salary.mjs';
import { scoreJob, scoreProgramme, findTopics } from './score.mjs';
import { experienceFit } from './experience.mjs';
import { readBoard } from './sources/boards.mjs';
import { readRss } from './sources/feeds.mjs';
import { readRemotive, readRemoteOk } from './sources/remote.mjs';
import { readJobsAc, readEgu, readGovAi } from './sources/pages.mjs';

const root = new URL('../', import.meta.url);
const load = async (p, d) => { try { return JSON.parse(await readFile(new URL(p, root), 'utf8')); } catch (e) { if (d !== undefined && e.code === 'ENOENT') return d; throw e; } };

/** Turn a raw listing into the shape the site uses, scored for each profile. null = not relevant. */
export function shape(r, { cfg, table, today, rates }) {
  const text = r.text || r.summary || '', it = { ...r, kind: r.kind || 'job' };
  it.countries = r.countries || N.countries(r.location || '');
  if (!it.countries.length && it.kind === 'job') it.countries = N.countries(r.title);
  it.region = N.region(it.countries);
  it.remote = !!r.remote || /\b(remote|hybrid|distributed)\b/i.test(`${r.title} ${r.location}`);
  it.deadlineState = N.deadlineState(it, today);
  if (it.deadlineState === 'expired') return null;
  if (it.deadlineState === 'closed-recurring') it.deadline = null;
  const flags = [], el = structuredClone(r.eligibility || {}), check = why => ({ v: 'check', why });
  if (it.kind === 'job') {
    it.exp = experienceFit(r.title, text, cfg.experienceYears);
    if (/\b(software|developer)\b/i.test(r.title)) flags.push('Coding-heavy role');
    it.work = N.workRules(text); it.duration = /fixed[- ]term|contract\b|temporary/i.test(`${r.title} ${r.employment || ''}`) ? 'unknown' : 'permanent'; it.cost = 'na';
    if (it.pay === undefined || it.pay === null) it.pay = payFromText(text, { defaultCurrency: dollarFor(it.countries[0]) });
    if (it.work.citizensOnly) { const o = it.work.citizensOnly; flags.push(`${o} citizenship or clearance`); el.hksar = { v: 'no', why: `The advert asks for ${o} citizenship, "US person" status or clearance.` }; el.bno = o === 'US' ? el.hksar : check('The advert asks for a British national or UK clearance. BN(O) is a form of British nationality but not British citizenship, so ask the employer.'); }
    if (it.work.licence) flags.push(it.work.licence === 'local' ? 'Local bar licence mentioned' : 'Bar licence or foreign equivalent');
    if (/post-?doc|research (associate|fellow)|professor|lecturer|research chair|\bchair\b/i.test(r.title)) flags.push('Usually needs a PhD');
    if (it.work.localRights) flags.push('Work rights mentioned');
    el.hksar ||= check(it.work.sponsorship === 'yes' ? 'The advert says visa sponsorship is available.' : it.work.sponsorship === 'no' ? 'The advert says it will not sponsor a visa, so you would need your own right to work.' : it.countries.includes('HK') ? 'Hong Kong role: right of abode is enough.' : 'The advert does not settle whether it sponsors a visa.');
    if (it.countries.length === 1 && it.countries[0] === 'HK') el.hksar = { v: 'yes', why: 'Hong Kong role: no visa needed with right of abode.' };
    el.bno ||= it.countries.includes('GB') ? check('UK role: someone holding the BN(O) visa can work without employer sponsorship. BN(O) status alone is not enough.') : check('BN(O) status gives no extra work rights outside the UK.');
  } else {
    const gen = N.findCost(`${r.title} ${text}`);
    it.cost = r.cost || gen; it.duration = r.duration || N.findDuration(text);
    if (it.kind === 'volunteering' && it.cost === 'full' && (it.remote || r.local)) it.cost = 'free';   // nothing to pay, but nobody is sponsoring it either
    const open = r.openToAll ?? N.isOpenToAll(text);
    const e = open ? { v: 'yes', why: 'The listing says applicants of any nationality can apply. Confirm on the official page.' } : check('The listing does not settle this. Check the official page.');
    el.hksar ||= e; el.bno ||= e;
    if (r.phdLevel) flags.push('Aimed at PhD level');
  }
  it.eligibility = el; it.flags = flags;
  if (!it.topics) { const t = findTopics({ ...it, text }, cfg); it.showTopics = [...t.inTitle, ...t.inText]; } else it.showTopics = it.topics;
  it.scores = {};
  for (const [id, p] of Object.entries(cfg.profiles)) {
    const s = it.kind === 'job' && r.source !== 'curated' ? scoreJob(it, p) : scoreProgramme({ ...it, text }, p, id, cfg);
    if (s && (r.source === 'curated' || (s.relevance ?? s.score) >= cfg.minScore)) it.scores[id] = { score: s.score, why: s.why };
  }
  if (!Object.keys(it.scores).length) return null;
  const pf = cfg.profiles[Object.keys(it.scores)[0]].field;
  const pays = it.kind === 'job' ? resolvePay(it, fieldOf(it, pf), table, today) : it.pay ? [{ tier: 'stated', ...it.pay }] : [];
  for (const p of pays) if (p.period !== 'total') p.hkd = toHKD(p, rates);
  return {
    id: r.id || `${r.source}-${N.slug(r.url.replace(/^https?:\/\/[^/]+/, '')).slice(-70)}`, source: r.source, sourceName: r.sourceName, kind: it.kind,
    title: N.oneLine(r.title), org: N.oneLine(r.org || ''), url: r.url, location: N.trim(r.location || '', 140), region: it.region, countries: it.countries, remote: it.remote,
    summary: N.trim(r.summary || (it.kind === 'job' ? '' : text), 260), posted: r.posted || '', deadline: it.deadline || null, opens: it.deadlineState === 'upcoming' ? r.opens : null, deadlineState: it.deadlineState, reopens: r.reopens || null,
    cost: it.cost, costNote: r.costNote || null, duration: it.duration, womenOnly: !!r.womenOnly, sponsorship: it.work?.sponsorship || null, flags, topics: it.showTopics,
    pays, eligibility: el, selectsBy: r.selectsBy || null, polar: !!r.polar, exp: it.exp || null, geotech: Object.values(it.scores).some(s => s.why.includes('Combines earth science or maps with technology')), fromHome: it.kind !== 'job' && (!!r.local || it.countries.includes('HK') || it.remote), sourceUrl: r.sourceUrl || null, checked: r.checked || null, scores: it.scores,
  };
}

/** If a source fails, keep what it gave last time (minus expired items) and record the failure. */
export function carryOver(prev, sourceId, today) { return (prev.items || []).filter(i => i.source === sourceId && !(i.deadline && i.deadline < today)); }

async function main() {
  const today = new Date().toISOString().slice(0, 10), now = new Date().toISOString();
  const [cfg, src, curated, sal, prev, cache, oldFx] = await Promise.all([load('config/profiles.json'), load('config/sources.json'), load('data/curated.json', []), load('data/salaries.json', { entries: [] }), load('data/opportunities.json', { items: [], health: [] }), load('data/page-cache.json', {}), load('data/fx.json', null)]);
  let fx = oldFx;
  try { const j = await get('https://open.er-api.com/v6/latest/HKD', { json: true }); if (j.result === 'success') { fx = { date: new Date(j.time_last_update_unix * 1000).toISOString().slice(0, 10), rates: j.rates }; await writeFile(new URL('data/fx.json', root), JSON.stringify(fx)); } } catch (e) { console.warn('Exchange rates: kept previous (' + e.message + ')'); }
  const ctx = { cfg, table: sal.entries, today, rates: fx?.rates };
  const P = Object.values(cfg.profiles), wanted = (t, geo) => P.some(p => scoreJob({ title: t, brand: 3, remote: true, geo }, p));
  const wantedProg = i => Object.entries(cfg.profiles).some(([id, p]) => scoreProgramme({ ...i, cost: 'full' }, p, id, cfg));
  const jobs = [
    ...src.boards.map(b => ({ id: `${b.type}-${b.slug}`, name: b.company, url: { greenhouse: 'https://job-boards.greenhouse.io/', ashby: 'https://jobs.ashbyhq.com/', lever: 'https://jobs.lever.co/' }[b.type] + b.slug, run: async () => (await readBoard(b, t => wanted(t, b.geo))).map(x => ({ ...x, org: b.company, brand: b.brand, geo: !!b.geo })) })),
    ...src.rss.map(s => ({ id: s.id, name: s.name, url: s.url, rolling: true, run: () => readRss(s, { wanted: wantedProg, cache }) })),
    { id: 'remotive', name: 'Remotive', url: 'https://remotive.com', run: () => readRemotive(wanted) },
    { id: 'remoteok', name: 'Remote OK', url: 'https://remoteok.com', run: () => readRemoteOk(wanted) },
    { id: 'jobs-ac-uk', name: 'jobs.ac.uk', url: 'https://www.jobs.ac.uk', run: () => readJobsAc(src.jobsAcUk, today) },
    { id: 'egu', name: 'EGU jobs', url: 'https://www.egu.eu/jobs/', run: () => readEgu({ cache, relevant: i => i.kind === 'job' ? wanted(i.title) : wantedProg(i) }) },
    { id: 'govai', name: 'GovAI', url: 'https://www.governance.ai/opportunities', run: readGovAi },
    { id: 'curated', name: 'Hand-checked list', url: '', run: async () => curated.map(c => ({ ...c, kind: c.category, recurring: c.deadlineStatus !== 'one-off' })) },
  ];
  const health = [], all = await pool(jobs, 8, async j => {
    const before = (prev.health || []).find(h => h.id === j.id);
    if ((process.env.RADAR_SKIP || '').split(',').includes(j.id) && before) { health.push(before); return carryOver(prev, j.id, today); } // for repeated local tests
    try {
      const raw = await j.run(), kept = raw.map(r => shape({ ...r, source: j.id, sourceName: j.name }, ctx)).filter(Boolean);
      if (j.rolling) { // feeds only show their newest posts, so keep earlier finds until they expire or go stale
        const have = new Set(kept.map(i => i.url));
        kept.push(...carryOver(prev, j.id, today).filter(i => !have.has(i.url) && (i.deadline || Date.parse(today) - Date.parse(i.posted || i.firstSeen) < 45 * 864e5)));
      }
      health.push({ id: j.id, name: j.name, url: j.url, ok: true, read: raw.length, kept: kept.length, lastOk: now });
      return kept;
    } catch (e) {
      const kept = carryOver(prev, j.id, today);
      health.push({ id: j.id, name: j.name, url: j.url, ok: false, error: String(e.message).slice(0, 120), read: 0, kept: kept.length, lastOk: before?.lastOk || null });
      return kept;
    }
  });
  if (!health.some(h => h.ok && h.id !== 'curated')) throw new Error('Every online source failed. Nothing was changed.');
  const seen = new Map((prev.items || []).map(i => [i.id, i.firstSeen])), first = !(prev.items || []).length;
  let items = N.dedupe(all.flat().map(i => ({ ...i, pay: i.pays?.[0]?.tier === 'stated' ? i.pays[0] : null })));
  items = items.map(({ pay, ...i }) => ({ ...i, firstSeen: seen.get(i.id) || (first ? (i.posted && i.posted <= today ? i.posted : '2000-01-01') : today) }));
  items.sort((a, b) => Math.max(...Object.values(b.scores).map(s => s.score)) - Math.max(...Object.values(a.scores).map(s => s.score)));
  const ids = new Set(); items = items.filter(i => !ids.has(i.id) && ids.add(i.id));
  for (const id of Object.keys(cfg.profiles)) items.filter(i => i.kind === 'job' && i.scores[id]).sort((a, b) => b.scores[id].score - a.scores[id].score).slice(cfg.maxPerProfileJobs).forEach(i => delete i.scores[id]);
  items = items.filter(i => Object.keys(i.scores).length);
  health.sort((a, b) => a.ok - b.ok || a.name.localeCompare(b.name));
  await writeFile(new URL('data/opportunities.json', root), JSON.stringify({ updated: now, fxDate: fx?.date || null, health, items }, null, 1));
  await writeFile(new URL('data/page-cache.json', root), JSON.stringify(Object.fromEntries(Object.entries(cache).slice(-300))));
  for (const h of health) console.log(`${h.ok ? 'ok  ' : 'FAIL'} ${h.name}: read ${h.read}, kept ${h.kept}${h.error ? ' — ' + h.error : ''}`);
  console.log(`${items.length} listings (A ${items.filter(i => i.scores.A).length}, B ${items.filter(i => i.scores.B).length})`);
}
export { load };
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').slice(-2).join('/'))) await main();
