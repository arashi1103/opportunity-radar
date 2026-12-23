'use strict';
const $ = s => document.querySelector(s);
const el = (t, a = {}, ...kids) => { const n = document.createElement(t); for (const [k, v] of Object.entries(a)) { if (v == null || v === false) continue; k === 'class' ? n.className = v : k.startsWith('on') ? n.addEventListener(k.slice(2), v) : n.setAttribute(k, v === true ? '' : v); } n.append(...kids.flat().filter(x => x != null && x !== false)); return n; };
const link = (href, text) => /^https?:\/\//i.test(href || '') ? el('a', { href, target: '_blank', rel: 'noopener' }, text) : document.createTextNode(text);
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('radar.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('radar.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const KIND = { job: 'Job', fellowship: 'Fellowship', scholarship: 'Scholarship', phd: 'PhD', expedition: 'Expedition', volunteering: 'Volunteering', course: 'Course', event: 'Event', grant: 'Grant' };
const COST = { full: 'Fully funded', partial: 'Partly funded', within20k: 'Within HK$20k', over: 'Over HK$20k', unknown: 'Cost unknown' };
const DUR = { lt2w: 'Up to 2 weeks', '2w-3m': '2 weeks to 3 months', '3-12m': '3 to 12 months', gt1y: 'Over 1 year', permanent: 'Permanent job', unknown: 'Length unknown' };
const TIER = { stated: 'Stated in the advert', company: 'Company estimate', field: 'Field estimate' };
const CATS = [['all', 'All'], ['soon', 'Closing soon'], ['new', 'New this week'], ['job', 'Jobs'], ['fellowship', 'Fellowships'], ['study', 'Scholarships & PhDs'], ['field', 'Expeditions & grants'], ['volunteering', 'Volunteering'], ['learn', 'Courses & events'], ['saved', 'Saved'], ['applied', 'Applied']];
const FILTERS = [['duration', 'Length', DUR], ['cost', 'Cost', COST], ['region', 'Region', null], ['hksar', 'HKSAR passport', { yes: 'Yes', check: 'Check', no: 'No' }], ['bno', 'BN(O)', { yes: 'Yes', check: 'Check', no: 'No' }], ['minpay', 'Minimum pay (HK$ a year)', { 300000: '300,000', 500000: '500,000', 800000: '800,000', 1200000: '1.2 million', 2000000: '2 million' }]];
const TICKS = [['remote', 'Remote or hybrid'], ['sponsor', 'Says it sponsors visas'], ['statedpay', 'Pay stated in the advert'], ['showover', 'Show over-budget items'], ['showhidden', 'Show items I hid']];
let D, shown = 40, marks = store.get('marks', {}), S = { profile: 'both', cat: 'all', q: '', sort: 'score', f: {}, ...store.get('view', {}), q: '' };

const num = n => Math.round(n).toLocaleString('en-GB');
const date = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const daysTo = d => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const score = i => S.profile === 'both' ? Math.max(...Object.values(i.scores).map(s => s.score)) : i.scores[S.profile]?.score ?? -1;
const payTop = i => Math.max(0, ...i.pays.map(p => p.hkd?.max || 0));
const isNew = i => i.firstSeen > '2000-01-01' && -daysTo(i.firstSeen) <= 7;
const inCat = (i, c) => ({ all: true, soon: i.deadline && daysTo(i.deadline) <= 14, new: isNew(i), study: ['scholarship', 'phd'].includes(i.kind), field: ['expedition', 'grant'].includes(i.kind), learn: ['course', 'event'].includes(i.kind), saved: marks[i.id] === 'saved', applied: marks[i.id] === 'applied' })[c] ?? i.kind === c;

function base() {
  const f = S.f, q = S.q.toLowerCase().split(/\s+/).filter(Boolean);
  return D.items.filter(i => score(i) >= 0 && !(i.deadline && daysTo(i.deadline) < 0)
    && (f.showover || i.cost !== 'over' || f.cost === 'over') && (f.showhidden || marks[i.id] !== 'hidden')
    && (!f.duration || i.duration === f.duration) && (!f.cost || i.cost === f.cost) && (!f.region || i.region === f.region)
    && (!f.hksar || i.eligibility.hksar.v === f.hksar) && (!f.bno || i.eligibility.bno.v === f.bno)
    && (!f.minpay || payTop(i) >= +f.minpay || (i.kind === 'job' && !i.pays.length)) && (!f.remote || i.remote) && (!f.sponsor || i.sponsorship === 'yes') && (!f.statedpay || i.pays[0]?.tier === 'stated')
    && (!q.length || (t => q.every(w => t.includes(w)))([i.title, i.org, i.location, i.summary, i.topics.join(' '), KIND[i.kind]].join(' ').toLowerCase())));
}
const SORT = { score: (a, b) => score(b) - score(a), deadline: (a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999') || score(b) - score(a), pay: (a, b) => payTop(b) - payTop(a), new: (a, b) => (b.firstSeen).localeCompare(a.firstSeen) };

function payLine(p) {
  const unit = p.period === 'total' ? ' in total' : ' a ' + p.period, r = p.min != null && p.max != null && p.min !== p.max ? `${num(p.min)} to ${num(p.max)}` : (p.from ? 'from ' : '') + num(p.mid ?? p.min ?? p.max);
  const h = p.hkd && p.currency !== 'HKD' || p.hkd && p.period !== 'year' ? `, about HK$${num(p.hkd.min)}${p.hkd.max !== p.hkd.min ? ' to ' + num(p.hkd.max) : ''} a year` : '';
  const how = { hour: '40 hours × 52 weeks', day: '230 working days', week: '52 weeks', month: '12 months' }[p.period];
  return el('p', { class: 'pay', title: `Before tax.${how ? ' Yearly figure assumes ' + how + '.' : ''}` }, el('b', {}, `${p.currency} ${r}${unit}`), h, el('br'), el('small', {}, TIER[p.tier], p.basis === 'total' ? ', total pay including bonus and shares' : p.basis === 'base' ? ', base salary' : '', p.country ? ` (${p.country})` : '', p.source ? [': ', link(p.sourceUrl, p.source), p.sourceDate ? `, ${p.sourceDate}` : ''] : '', p.old ? '. May be outdated' : '', p.note ? `. ${p.note}` : ''));
}
function when(i) {
  if (i.deadline) { const n = daysTo(i.deadline); return el('div', { class: 'when' + (n <= 14 ? ' soon' : '') }, el('b', {}, date(i.deadline)), n === 0 ? 'closes today' : `closes in ${n} day${n === 1 ? '' : 's'}`); }
  const t = { rolling: 'Rolling', 'closed-recurring': 'Closed for now', open: 'Open' }[i.deadlineState];
  return el('div', { class: 'when' }, t ? el('b', {}, t) : null, i.reopens || (t ? '' : i.kind === 'job' ? 'No closing date given' : 'Deadline not found'));
}
function card(i) {
  const e = i.eligibility, w = { yes: 'Yes', no: 'No', check: 'Check' }, why = [...new Set((S.profile === 'both' ? Object.values(i.scores) : [i.scores[S.profile]]).flatMap(s => s.why))];
  const mark = (m, on, off) => el('button', { class: 'act', type: 'button', 'aria-pressed': String(marks[i.id] === m), onclick: () => { marks[i.id] === m ? delete marks[i.id] : marks[i.id] = m; store.set('marks', marks); draw(); } }, marks[i.id] === m ? on : off);
  return el('li', { class: 'item' },
    el('div', {}, el('h2', {}, link(i.url, i.title)), el('p', { class: 'meta' }, [i.org, i.location].filter(Boolean).join(' · ') || 'See listing')), when(i),
    el('div', { class: 'body' },
      i.summary ? el('p', {}, i.summary) : null, i.pays.map(payLine),
      i.kind === 'job' && i.pays[0]?.tier !== 'stated' ? el('p', { class: 'note' }, i.pays.length ? '' : 'Pay not found. ', link('https://www.google.com/search?q=' + encodeURIComponent(`site:glassdoor.com ${i.org} ${i.title.replace(/[,(–-].*$/, '')} salary`), 'Check on Glassdoor')) : null,
      i.costNote ? el('p', { class: 'note' }, i.costNote) : null,
      el('div', { class: 'tags' }, el('span', { class: 'tag' }, KIND[i.kind]), i.cost !== 'na' ? el('span', { class: 'tag' + (i.cost === 'full' ? ' yes' : '') }, COST[i.cost]) : null, el('span', { class: 'tag' }, DUR[i.duration]), i.remote ? el('span', { class: 'tag' }, 'Remote or hybrid') : null, i.womenOnly ? el('span', { class: 'tag' }, 'For women') : null,
        i.sponsorship === 'yes' ? el('span', { class: 'tag yes' }, 'Sponsors visas') : i.sponsorship === 'no' ? el('span', { class: 'tag no' }, 'No visa sponsorship') : null, i.flags.map(f => el('span', { class: 'tag warn' }, f)),
        el('span', { class: 'tag ' + e.hksar.v }, 'HKSAR: ' + w[e.hksar.v]), el('span', { class: 'tag ' + e.bno.v }, 'BN(O): ' + w[e.bno.v])),
      el('div', { class: 'foot' }, el('details', {}, el('summary', {}, 'Why it matched and eligibility'), el('dl', {}, el('dt', {}, 'Match ' + score(i) + '/100'), el('dd', {}, why.join(', ')), el('dt', {}, 'HKSAR passport'), el('dd', {}, e.hksar.why), el('dt', {}, 'BN(O)'), el('dd', {}, e.bno.why), el('dt', {}, 'Source'), el('dd', {}, 'via ' + i.sourceName, i.checked ? `, checked ${date(i.checked)}` : '', i.sourceUrl ? [' (', link(i.sourceUrl, 'eligibility page'), ')'] : ''))),
        mark('saved', 'Saved', 'Save'), mark('applied', 'Applied', 'Mark applied'), mark('hidden', 'Hidden', 'Hide'))));
}
// Best match: let one employer lead with two roles, then ease its others down so more employers are visible.
function spread(list) {
  const n = {}, eff = new Map();
  for (const i of list) { const k = i.kind === 'job' && i.org ? i.org : i.id; n[k] = (n[k] || 0) + 1; eff.set(i, score(i) - 3 * Math.max(0, n[k] - 2)); }
  return list.sort((a, b) => eff.get(b) - eff.get(a));
}
function draw() {
  const { q, ...keep } = S; store.set('view', keep);
  const all = base(), sorted = all.filter(i => inCat(i, S.cat)).sort(SORT[S.sort]), list = S.sort === 'score' ? spread(sorted) : sorted;
  const n = p => D.items.filter(i => p === 'both' || i.scores[p]).length;
  $('#profiles').replaceChildren(...[['A', D.profiles.A], ['B', D.profiles.B], ['both', 'Both']].map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(S.profile === k), onclick: () => { S.profile = k; shown = 40; draw(); } }, el('b', {}, t), el('span', {}, n(k) + ' listings'))));
  $('#cats').replaceChildren(...CATS.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': String(S.cat === k), onclick: () => { S.cat = k; shown = 40; draw(); } }, `${t} ${all.filter(i => inCat(i, k)).length}`)));
  const on = Object.values(S.f).filter(Boolean).length; $('#fcount').textContent = on ? `(${on} on)` : '';
  $('#count').textContent = list.length ? `${list.length} match${list.length === 1 ? '' : 'es'}` : 'Nothing matches. Try another type or clear a filter.';
  $('#items').replaceChildren(...list.slice(0, shown).map(card)); $('#more').hidden = list.length <= shown;
  const ml = D.manualLinks.filter(l => S.profile === 'both' || l.for.includes(S.profile));
  $('#manual').replaceChildren(el('h2', { class: 'sec' }, 'Search these yourself'), el('p', { class: 'note' }, 'These sites block automated reading or have no public feed. The links open a ready-made search.'), el('ul', {}, ml.map(l => el('li', {}, link(l.url, l.name)))));
}
function filters() {
  const regions = Object.fromEntries([...new Set(D.items.map(i => i.region))].sort().map(r => [r, r])), upd = (k, v) => { v ? S.f[k] = v : delete S.f[k]; shown = 40; draw(); };
  $('#fgrid').replaceChildren(...FILTERS.map(([k, t, o]) => el('label', {}, t, el('select', { onchange: e => upd(k, e.target.value) }, el('option', { value: '' }, 'Any'), Object.entries(o || regions).map(([v, x]) => el('option', { value: v, selected: S.f[k] === v }, x))))),
    ...TICKS.map(([k, t]) => el('label', { class: 'tick' }, el('input', { type: 'checkbox', checked: !!S.f[k], onchange: e => upd(k, e.target.checked) }), t)),
    el('button', { class: 'act', type: 'button', onclick: () => { S.f = {}; filters(); draw(); } }, 'Clear filters'));
}
function guide() {
  const b = D.bno, polar = D.items.filter(i => i.polar), t = v => el('span', { class: 'tag ' + v }, { yes: 'Yes', no: 'No', check: 'Check' }[v]);
  const SEL = { nationality: 'Nationality', residence: 'Residence or work rights', institution: 'Your university or employer', membership: 'Membership', none: 'None stated', unknown: 'Not clear' };
  $('#bno').replaceChildren(el('h2', { class: 'sec' }, 'What BN(O) changes, and what it does not'), el('p', { class: 'note' }, `General information, not immigration advice. Last checked ${b.checked ? date(b.checked) : 'not yet'}.`),
    ...b.facts.map(f => el('div', { class: 'fact' }, el('h3', {}, f.heading), el('p', {}, f.text), el('p', { class: 'note' }, link(f.sourceUrl, f.sourceName || 'Source')))),
    el('h2', { class: 'sec' }, 'Polar programmes: who can apply'), el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Programme', 'Selects by', 'HKSAR', 'BN(O)', 'Why'].map(h => el('th', {}, h)))), el('tbody', {}, polar.map(i => el('tr', {}, el('td', {}, link(i.url, i.title)), el('td', {}, SEL[i.selectsBy] || 'Not clear'), el('td', {}, t(i.eligibility.hksar.v)), el('td', {}, t(i.eligibility.bno.v)), el('td', {}, i.eligibility.hksar.why === i.eligibility.bno.why ? i.eligibility.hksar.why : `HKSAR: ${i.eligibility.hksar.why} BN(O): ${i.eligibility.bno.why}`)))))));
}
function sources() {
  $('#sources').replaceChildren(el('h2', { class: 'sec' }, 'Where listings come from'), el('p', { class: 'note' }, 'If a source fails, its earlier listings stay until they expire.'), el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Source', 'Status', 'Kept', 'Last worked'].map(h => el('th', {}, h)))), el('tbody', {}, D.health.map(h => el('tr', {}, el('td', {}, h.url ? link(h.url, h.name) : h.name), el('td', {}, el('span', { class: 'tag ' + (h.ok ? 'yes' : 'no') }, h.ok ? 'Working' : 'Failed'), h.error ? ' ' + h.error : ''), el('td', {}, String(h.kept)), el('td', {}, h.lastOk ? date(h.lastOk.slice(0, 10)) : 'Never')))))),
    el('h2', { class: 'sec' }, 'Follow new matches'), el('p', {}, 'Add these to any RSS reader: ', el('a', { href: 'feed-a.xml' }, D.profiles.A), ' or ', el('a', { href: 'feed-b.xml' }, D.profiles.B), '.'), el('p', { class: 'note' }, 'HK$ figures use rates from ', link('https://www.exchangerate-api.com', 'ExchangeRate-API'), D.fxDate ? `, ${date(D.fxDate)}.` : '.'));
}
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => { document.querySelectorAll('nav button').forEach(x => x.toggleAttribute('aria-current', false)); b.setAttribute('aria-current', 'page'); for (const v of ['list', 'bno', 'sources']) $('#' + v).hidden = v !== b.dataset.view; }));
$('#q').addEventListener('input', e => { S.q = e.target.value; shown = 40; draw(); }); $('#sort').addEventListener('change', e => { S.sort = e.target.value; draw(); }); $('#more').addEventListener('click', () => { shown += 40; draw(); });
fetch('data/site.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => { D = d; const bad = d.health.filter(h => !h.ok).length; $('#updated').textContent = `Updated ${new Date(d.updated).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}${bad ? `. ${bad} source${bad > 1 ? 's' : ''} failed` : ''}`; $('#sort').value = S.sort; filters(); draw(); guide(); sources(); }).catch(() => { $('#updated').textContent = 'The listings could not be loaded. Refresh the page to try again.'; });
