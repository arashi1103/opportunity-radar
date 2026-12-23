import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import * as N from '../src/normalise.mjs'; import { payFromText as pay, toHKD, resolvePay } from '../src/salary.mjs';
import { yearsAsked, experienceFit } from '../src/experience.mjs'; import { shape, carryOver } from '../src/fetch.mjs'; import { robotsAllows } from '../src/http.mjs';
import { parseRss, elsewhere, readFacts } from '../src/sources/feeds.mjs'; import { parseJobsAc, parseEgu } from '../src/sources/pages.mjs';
const cfg = JSON.parse(readFileSync(new URL('../config/profiles.json', import.meta.url))), today = '2026-12-23', eq = assert.deepEqual;
const ctx = { cfg, table: [], today, rates: { USD: 0.128, GBP: 0.1 } }, fx = f => readFileSync(new URL('fixtures/' + f, import.meta.url), 'utf8');
const prog = o => shape({ source: 'x', sourceName: 'X', url: 'https://e.org/a', kind: 'fellowship', title: 'Fellowship', text: '', ...o }, ctx);
const job = o => shape({ source: 'x', sourceName: 'X', url: 'https://e.org/j', org: 'Acme', title: 'Commercial Counsel', location: 'London, UK', brand: 3, text: '', ...o }, ctx);

test('dates', () => {
  eq(N.parseDate('18th January 2027'), '2027-01-18'); eq(N.parseDate('January 29, 2027'), '2027-01-29'); eq(N.parseDate('2027-02-05'), '2027-02-05');
  eq(N.parseDate('31 February 2027'), null); eq(N.parseDate('07 Jan', today), '2027-01-07'); eq(N.parseDate('no date'), null);
});
test('deadlines: typo year, start dates, several rounds', () => {
  eq(N.findDeadline('Deadline: December 20, 2027. The application deadline is December 20, 2026', today), '2026-12-20');
  eq(N.findDeadline('closely related field by the starting date, June 1st, 2027. deadline of January 22nd, 2027', today), '2027-01-22');
  eq(N.findDeadline('Round 1 deadline 1 October 2026. Round 2 deadline 1 March 2027', today), '2027-03-01'); eq(N.findDeadline('Starts 1 March 2027', today), null);
});
test('deadline states; expired dropped, recurring kept', () => {
  eq(N.deadlineState({ deadline: '2027-01-02' }, today), 'closing'); eq(N.deadlineState({ deadline: '2027-03-02' }, today), 'open'); eq(N.deadlineState({}, today), 'unknown');
  eq(prog({ title: 'AI governance fellowship fully funded', deadline: '2026-12-01' }), null);
  eq(prog({ title: 'AI governance fellowship', cost: 'full', deadline: '2026-12-01', recurring: true }).deadlineState, 'closed-recurring');
});
test('duration', () => {
  const d = N.findDuration; eq(d('a 10-day programme'), 'lt2w'); eq(d('a three-month fellowship'), '2w-3m'); eq(d('six month residency'), '3-12m'); eq(d('Duration: 4 years'), 'gt1y'); eq(d('founded 10 years ago'), 'unknown');
});
test('cost is never guessed', () => { eq(N.findCost('Fully funded'), 'full'); eq(N.findCost('partial scholarship'), 'partial'); eq(N.findCost('a great course'), 'unknown'); });
test('pay: ranges, currencies, periods', () => {
  const p = (s, o) => { const r = pay(s, o); return r && [r.min, r.max, r.currency, r.period]; };
  eq(p('The annual salary range is $180,000 - $225,000 USD'), [180000, 225000, 'USD', 'year']); eq(p('Salary: £38,000 to £45,500 per annum'), [38000, 45500, 'GBP', 'year']);
  eq(p('Base pay €80k–€95k'), [80000, 95000, 'EUR', 'year']); eq(p('Pay: $45 - $60 per hour'), [45, 60, 'USD', 'hour']); eq(p('Salary HK$60,000 - HK$80,000 per month'), [60000, 80000, 'HKD', 'month']);
  eq(p('salary range $100,000 - $120,000', { defaultCurrency: 'CAD' }), [100000, 120000, 'CAD', 'year']); assert.ok(pay('salary is no less than £71,476 per annum').from);
});
test('pay: no false matches', () => { for (const s of ['We raised $5 billion in funding, competitive salary', 'salary plus $2,000 sign-on', 'compensation team manages $50 million', 'over 100,000 customers and good pay', '401k and annual bonus', 'a budget of $100,000 per year']) eq(pay(s), null, s); });
test('HKD conversion', () => { eq(toHKD({ min: 40, max: 50, currency: 'USD', period: 'hour' }, { USD: 0.13 }), { min: 640000, max: 800000 }); eq(toHKD({ min: 1, max: 1, currency: 'XXX', period: 'year' }, {}), null); });
test('pay fallback order', () => {
  const e = o => ({ field: 'legal', level: 'any', country: 'GB', company: null, tier: 'field', min: 1, max: 2, mid: null, currency: 'GBP', period: 'year', basis: 'base', source: 's', sourceUrl: 'u', sourceDate: '2026', ...o }), t = [e({}), e({ tier: 'company', company: 'Acme', basis: 'total' })], it = { title: 'Counsel', org: 'Acme', countries: ['GB'] };
  eq(resolvePay({ ...it, pay: { tier: 'stated' } }, 'legal', t, today)[0].tier, 'stated'); eq(resolvePay(it, 'legal', t, today).map(x => x.tier), ['company']); eq(resolvePay({ ...it, org: 'Z' }, 'legal', t, today)[0].tier, 'field');
  eq(resolvePay({ ...it, countries: ['FR'] }, 'legal', t, today), []); eq(resolvePay({ ...it, org: 'Z' }, 'legal', [e({ sourceDate: '2024' })], today)[0].old, true);
});
test('women-only never reaches Profile B; student-only dropped', () => {
  const r = prog({ title: 'Women in polar science fellowship', cost: 'full', womenOnly: true }); assert.ok(r.scores.A); eq(r.scores.B, undefined); eq(prog({ title: 'AI governance fellowship', cost: 'full', studentOnly: true }), null);
});
test('eligibility defaults to check, yes only when stated', () => {
  eq(prog({ title: 'AI governance fellowship', cost: 'full' }).eligibility.hksar.v, 'check'); eq(prog({ title: 'AI governance fellowship', cost: 'full', text: 'Open to applicants of all nationalities' }).eligibility.hksar.v, 'yes');
  assert.match(job({}).eligibility.bno.why, /BN\(O\) visa can work/); eq(job({ location: 'Hong Kong' }).eligibility.hksar.v, 'yes');
});
test('visa, clearance and licence wording', () => {
  eq(N.workRules('We do sponsor visas!').sponsorship, 'yes'); eq(N.workRules('We are not able to sponsor visas').sponsorship, 'no'); eq(N.workRules('Join us').sponsorship, 'unknown'); eq(N.workRules('must be a U.S. citizen').citizensOnly, 'US');
  eq(N.workRules('JD degree and active member of a state bar').licence, 'local'); eq(N.workRules('admitted to the bar or qualified solicitor').licence, 'flexible'); eq(job({ text: 'You must be a U.S. person' }), null);
});
test('irrelevant jobs dropped', () => { for (const t of ['Software Engineer, Maps', 'Legal Assistant', 'Sales Manager']) eq(job({ title: t }), null); assert.ok(job({ title: 'Geospatial Analyst' }).scores.B); });
test('dedupe merges locations', () => { const r = N.dedupe([{ kind: 'job', org: 'A', title: 'Counsel', location: 'X' }, { kind: 'job', org: 'A', title: 'Counsel', location: 'Y' }, { kind: 'phd', title: 'Q' }]); eq(r.length, 2); eq(r[0].location, 'X · Y'); });
test('failed source keeps unexpired items', () => eq(carryOver({ items: [{ source: 's', id: 1 }, { source: 's', id: 2, deadline: '2026-01-01' }, { source: 't', id: 3 }] }, 's', today).map(i => i.id), [1]));
test('robots.txt', () => { const t = 'User-agent: Bot\nDisallow: /\n\nUser-agent: *\nDisallow: /search/\nDisallow: /*?s=\nAllow: /search/ok'; eq(robotsAllows(t, '/feed/'), true); eq(robotsAllows(t, '/search/x'), false); eq(robotsAllows(t, '/search/ok'), true); eq(robotsAllows(t, '/?s=1'), false); });
test('readers parse sample pages', () => {
  const r = parseRss(fx('feed.xml'))[0]; eq(r.title, 'AI Policy Fellowship | Fully Funded'); eq(r.url, 'https://example.org/a');
  const j = parseJobsAc(fx('jobsac.html'), today)[0]; eq([j.kind, j.org, j.location, j.deadline, j.posted, j.cost], ['phd', 'Example University', 'Leeds', '2027-01-07', '2026-10-15', 'partial']);
  const e = parseEgu(fx('egu.html'))[0]; eq([e.kind, e.org, e.location, e.posted], ['phd', 'Example Institute', 'Oslo, Norway', '2026-12-22']);
  eq(elsewhere('Grants for African Women'), true); eq(readFacts('T', 'Deadline: Ongoing enrollment').deadlineStatus, 'rolling');
});
test('countries', () => { const c = N.countries; eq(c('US-Remote'), ['US']); eq(c('San Francisco'), ['US']); eq(c('Denver, CO'), ['US']); eq(c('London, UK · Brussels'), ['GB', 'BE']); eq(c('Sydney, New South Wales'), ['AU']); eq(c('Remote'), []); eq(c('Cardiff, Wales'), ['GB']); });
test('years of experience: first real requirement, not other uses of "years"', () => {
  const y = s => { const r = yearsAsked(s); return r && [r.min, r.max]; };
  eq(y('5+ years of relevant experience in-house'), [5, null]); eq(y('2-4 years of PQE gained at a top firm'), [2, 4]); eq(y("approximately 3 years' PQE"), [3, null]); eq(y('What We Require 3+ years of operational experience'), [3, null]);
  eq(y('10+ years of legal experience, with 2+ years in-house'), [10, null]); eq(y('or PhD with 3+ years of industry experience\nor MS with 6+ years industry experience'), [6, null]);
  for (const s of ['compared to 30 years ago in the industry', 'In the eight years since founding, our industry', 'Best Workplaces for 7+ years and recognized by experience', 'travel once every 2 years', 'a two years fixed term', 'no numbers']) eq(y(s), null, s);
});
test('experience fit for 4 to 5 years', () => {
  const f = (t, s) => experienceFit(t, s).fit, x = n => `${n}+ years of experience`;
  eq([f('Counsel', x(3)), f('Counsel', x(5)), f('Counsel', x(7)), f('Counsel', x(8)), f('Senior Counsel', x(5)), f('Head of Legal', x(5)), f('Senior Counsel', ''), f('Counsel', ''), f('Counsel', '1 to 2 years of experience')], ['fit', 'fit', 'stretch', 'senior', 'fit', 'senior', 'stretch', 'unknown', 'junior']);
  assert.ok(job({ text: x(4) }).scores.A.score > job({ text: x(10) }).scores.A.score + 25);
});
test('earth science + technology roles', () => {
  const r = job({ title: 'Geospatial Analyst' }); assert.ok(r.geotech); eq(job({ title: 'Exploration Geologist' }).geotech, false);
  assert.ok(job({ title: 'Solutions Engineer', geo: true, brand: 2 }).scores.B); eq(job({ title: 'Solutions Engineer' }), null); eq(job({ title: 'Financial Data Analyst', geo: true }), null);
  assert.ok(job({ title: 'Geospatial Software Engineer' }).flags.includes('Coding-heavy role')); eq(job({ title: 'Software Engineer, Maps' }), null);
});
test('future windows show as upcoming, then open, then recur', () => { const w = { opens: '2027-03-04', deadline: '2027-05-18', recurring: true }; eq(['2026-12-23', '2027-03-04', '2027-06-01'].map(d => N.deadlineState(w, d)), ['upcoming', 'open', 'closed-recurring']); });
test('one programme under several headlines is kept once, hand-checked first', () => {
  const f = (title, source = 'x') => ({ kind: 'fellowship', title, source });
  eq(N.dedupe([f('Stanford University AI Governance Policy Fellowship 2027 in USA'), f('Stanford AI Governance Lab Policy Fellow 2027 in USA (Paid)')]).length, 1);
  eq(N.dedupe([f('SPAR Spring 2027: How to Apply for the Remote AI Safety Research Fellowship'), f('SPAR Research Fellowship, Spring 2027', 'curated')])[0].source, 'curated');
  eq(N.dedupe([f('IASC Fellowship Program'), f('SCAR Fellowships'), f('POLAR Fellowship Program 2027')]).length, 3);
});
test('mistyped pay range is ignored, not misread', () => eq(pay('The US base salary range is $140,00 - $240,000 (USD) plus equity'), null));
