import { oneLine } from './normalise.mjs';
export const ASSUME = { hour: [2080, '40 hours × 52 weeks'], day: [230, '230 working days'], week: [52, '52 weeks'], month: [12, '12 months'], year: [1, ''], total: [1, 'one-off total'] };
const CUR = { '£': 'GBP', '€': 'EUR', 'HK$': 'HKD', 'S$': 'SGD', 'A$': 'AUD', 'AU$': 'AUD', 'C$': 'CAD', 'CA$': 'CAD', 'NZ$': 'NZD', 'US$': 'USD', '$': 'USD', '¥': 'JPY', 'NT$': 'TWD' };
const CODES = 'USD|GBP|EUR|HKD|SGD|AUD|CAD|NZD|CHF|JPY|NOK|SEK|DKK|AED|INR|TWD|PLN|KRW';
const SYM = '(?:HK|AU|CA|NZ|US|NT|A|C|S)?\\$|£|€|¥';
const NUM = '(\\d{1,3}(?:[,\\u202f ]\\d{3})+|\\d+(?:\\.\\d+)?)(?:\\.\\d\\d)?\\s?(k\\b)?';
const RE = new RegExp(`(?:\\b(${CODES})\\s?)?(${SYM})?\\s?${NUM}(?:\\s?(?:${CODES}))?(?:\\s*(?:-|–|—|to|and)\\s*(?:(?:${CODES})\\s?)?(?:${SYM})?\\s?${NUM})?(?:\\s?\\(?(${CODES})\\b)?`, 'gi');
const val = (n, k) => +n.replace(/[,\s\u202f]/g, '') * (k ? 1000 : 1);
export const periodOf = t => /\b(per|an|\/) ?(hour|hr)\b|hourly/i.test(t) ? 'hour' : /\b(per|a) month\b|\bmonthly\b|\/ ?month|p\.?c\.?m\b/i.test(t) ? 'month' : /\bper week\b|weekly|\/ ?week/i.test(t) ? 'week' : /\bper day\b|daily rate|\/ ?day/i.test(t) ? 'day' : null;
const LIMIT = { year: [9000, 3e6], month: [500, 3e5], week: [150, 2e4], day: [50, 1e4], hour: [5, 1000] };

/** Read a pay range from advert text. Needs a currency plus pay wording nearby, and a plausible size. */
export function payFromText(text, { defaultCurrency = null, trusted = false } = {}) {
  text = String(text || '').replace(/[$£€]\s?\d{2,3},\d{2}(?!\d)\s*(?:-|–|—|to)\s*[$£€]?\s?[\d,]+/g, ' ');   // mistyped ranges such as "$140,00 - $240,000"
  text = oneLine(text);
  RE.lastIndex = 0;
  let best = null;
  for (let m; (m = RE.exec(text));) {
    if (!m[0].trim()) { RE.lastIndex++; continue; }
    const [all, c1, sym, n1, k1, n2, k2, c2] = m, end = m.index + all.length;
    if (!c1 && !sym && !c2) continue;
    if (/^\s?(m|bn?|mm|million|billion|trillion|\+? ?(million|billion))\b/i.test(text.slice(end))) continue;
    const before = text.slice(Math.max(0, m.index - 130), m.index), after = text.slice(end, end + 45), near = before + ' ' + after;
    if (!trusted && !/salar|compensation|pay (range|scale|band)|base pay|\bpay\b|stipend|wage|per (year|annum|hour|month)|annual|\bOTE\b|remunerat/i.test(near)) continue;
    if (/(sign[- ]?on|referral|bonus of|raised|funding|revenue|valuation|budget of|benefit|allowance|reimburs|401|insurance|equipment|up to)\W{0,12}$/i.test(before)) continue;
    let min = val(n1, k1 || (k2 && val(n1) < 1000)), max = n2 ? val(n2, k2) : null;
    if (max !== null && max < min) max = null;
    let currency = (c2 || c1 || '').toUpperCase() || CUR[(sym || '').toUpperCase()];
    if (sym === '$' && !c1 && !c2 && defaultCurrency) currency = defaultCurrency;
    const hi = max ?? min, period = periodOf(after) || periodOf(before.slice(-60)) || (hi < 400 ? 'hour' : 'year');
    const f = ['JPY', 'KRW', 'INR', 'TWD'].includes(currency) ? 60 : ['HKD', 'NOK', 'SEK', 'DKK'].includes(currency) ? 8 : 1;
    const [lo, up] = LIMIT[period];
    if (hi < lo || hi > up * f || (max && max > min * 5)) continue;
    const cand = { tier: 'stated', min, max: max ?? min, currency, period };
    if (max === null && /(no less than|from|starting (at|from)|minimum( of)?|at least)\W*$/i.test(before)) cand.from = true;
    if (max !== null) return cand;
    best ||= cand;
  }
  return best;
}
export const dollarFor = c => ({ CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', HK: 'HKD' })[c] || 'USD';

export function toHKD(p, rates) {
  if (!p || !rates || !(p.currency === 'HKD' || rates[p.currency])) return null;
  const r = p.currency === 'HKD' ? 1 : rates[p.currency], [mult] = ASSUME[p.period] || [1];
  const f = v => v == null ? null : Math.round(v * mult / r / 1000) * 1000;
  return { min: f(p.min ?? p.mid), max: f(p.max ?? p.mid) };
}
const levelOf = t => /\b(senior|sr\.?|lead|principal|staff|head|director|associate general counsel|general counsel)\b/i.test(t) ? 'senior' : 'mid';
export const fieldOf = (it, profileField) => profileField === 'legal' ? 'legal' : /remote sensing|earth observation|satellite|imagery/i.test(it.title) ? 'remote-sensing' : /\bGIS\b|geospatial|mapping|maps?\b|cartograph|geodata/i.test(it.title) ? 'gis' : /geo|glaci|cryo|mineral|hydro|subsurface|terrain|polar|field guide|climate|earth science|exploration/i.test(it.title) ? 'geology' : 'none';

/** stated -> company estimate -> field estimate -> null. Every estimate keeps its source. */
export function resolvePay(it, field, table, today) {
  if (it.pay) return [it.pay];
  const lvl = levelOf(it.title), cs = it.countries || [], rank = e => (e.level === lvl ? 0 : e.level === 'any' ? 1 : 2);
  const pick = list => {
    if (!list.length) return null;
    list.sort((a, b) => rank(a) - rank(b));
    const top = list.filter(e => rank(e) === rank(list[0]) && e.country === list[0].country);
    return top.slice(0, 2).map(e => ({ tier: e.tier, min: e.min, mid: e.mid, max: e.max, currency: e.currency, period: e.period, basis: e.basis, country: e.country, source: e.source, sourceUrl: e.sourceUrl, sourceDate: e.sourceDate, note: e.note, old: (Date.parse(today) - Date.parse(e.sourceDate.length === 4 ? e.sourceDate + '-12-31' : e.sourceDate)) / 864e5 > 365 }));
  };
  const inField = e => e.field === field || (field === 'remote-sensing' && e.field === 'gis');
  for (const c of cs.length ? cs : []) {
    const co = pick(table.filter(e => e.tier === 'company' && inField(e) && e.country === c && e.company && it.org.toLowerCase().includes(e.company.toLowerCase())));
    if (co) return co;
  }
  for (const c of cs) { const f = pick(table.filter(e => e.tier === 'field' && inField(e) && e.country === c)); if (f) return f; }
  return [];
}
