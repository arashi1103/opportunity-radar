const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', pound: '£', euro: '€', eacute: 'é' };
export const decode = s => String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1);
  return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
});
export const strip = h => decode(decode(String(h ?? '')).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/?(p|div|li|br|h\d|tr|td|ul)\b[^>]*>/gi, ' \n ').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
export const oneLine = s => strip(s).replace(/\s+/g, ' ');
export const trim = (s, n = 260) => { s = oneLine(s); return s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…'; };
export const slug = s => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 90);

const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const M = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*';
const iso = (y, m, d) => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 ? t.toISOString().slice(0, 10) : null; };
export function parseDate(s, today) {
  let m;
  if ((m = s.match(/\b(20\d\d)-(\d\d)-(\d\d)\b/))) return iso(+m[1], +m[2], +m[3]);
  const a = s.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)?[ -]${M}\\.?,?[ -](20\\d\\d)\\b`, 'i'));
  const b = s.match(new RegExp(`\\b${M}\\.? (\\d{1,2})(?:st|nd|rd|th)?,? (20\\d\\d)\\b`, 'i'));
  if (a && (!b || a.index <= b.index)) return iso(+a[3], MON[a[2].slice(0, 3).toLowerCase()], +a[1]);
  if (b) return iso(+b[3], MON[b[1].slice(0, 3).toLowerCase()], +b[2]);
  // day + month without a year: only used when the caller supplies today's date
  if (today && (m = s.match(new RegExp(`\\b(\\d{1,2}) ${M}\\b`, 'i')))) {
    const y = +today.slice(0, 4), mo = MON[m[2].slice(0, 3).toLowerCase()], d = iso(y, mo, +m[1]);
    return d && d < today ? iso(y + 1, mo, +m[1]) : d;
  }
  return null;
}
/** Every date that follows deadline wording. Sites often print two and get one wrong, so prefer the soonest future one. */
export function findDeadline(text, today = new Date().toISOString().slice(0, 10)) {
  const re = /\b(deadline|closing date|closes( on)?|apply by|applications? (close|due|must be (received|submitted))|last date|due date|submit(ted)? by)\b/gi, found = [];
  for (let m; (m = re.exec(text));) { const w = text.slice(m.index, m.index + 90), d = parseDate(w); if (d && !/\b(start(s|ing)? date|begins?|programme dates)\b/i.test(w)) found.push(d); }
  const past = found.filter(d => d < today).sort(), next = [...new Set(found)].filter(d => d >= today).sort();
  // same day and month a year apart: the later one is almost certainly a typo
  const real = next.filter(d => !past.some(p => p.slice(5) === d.slice(5)));
  return real[0] || past.at(-1) || null;
}
export const isRolling = t => /\b(rolling (basis|admission|deadline)|ongoing enrol|open until filled|no (fixed )?deadline|deadline:? (open|ongoing|rolling))/i.test(t);
export function deadlineState(it, today) {
  if (it.opens && it.opens > today) return 'upcoming';
  if (it.deadline) { if (it.deadline < today) return it.recurring ? 'closed-recurring' : 'expired'; return (Date.parse(it.deadline) - Date.parse(today)) / 864e5 <= 14 ? 'closing' : 'open'; }
  return ['rolling', 'open', 'closed-recurring'].includes(it.deadlineStatus) ? it.deadlineStatus : 'unknown';
}

const N = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
export function findDuration(text) {
  const m = text.match(/\b(\d{1,2}(?:\.\d)?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[ -](?:to[ -]\d+[ -])?(day|week|month|year)s?\b[ -]?(?:long |full[- ]time |residential |paid |in-person |international |professional )*(programm?e|fellowship|course|placement|expedition|residency|internship|scholarship|contract|trip|training|phd|event|summit|school|position)/i)
    || text.match(/\b(?:duration|lasts?|length|period of)\b[^.\n]{0,25}?\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)[ -](day|week|month|year)s?/i);
  if (!m) return 'unknown';
  const days = (N[m[1].toLowerCase()] ?? +m[1]) * { day: 1, week: 7, month: 30.4, year: 365 }[m[2].toLowerCase()];
  return days <= 14 ? 'lt2w' : days <= 93 ? '2w-3m' : days <= 366 ? '3-12m' : 'gt1y';
}
export const isOpenToAll = t => /\b(open to|applicants? from|candidates from|participants from)[^.\n]{0,30}\b(all (nationalities|countries|over the world)|any (nationality|country)|around the world|worldwide)|\ball nationalities\b|no (nationality|citizenship) restrictions?/i.test(t);
export const findCost = t => /\b(fully[- ]funded|full scholarship|all expenses (paid|covered))\b/i.test(t) && !/\bnot fully[- ]funded\b/i.test(t) ? 'full'
  : /\b(partially[- ]funded|partial (scholarship|funding)|partly funded|tuition (waiver|discount))\b/i.test(t) ? 'partial' : 'unknown';

const COUNTRY = [
  ['HK', /hong kong/i], ['SG', /singapore/i], ['TW', /taiwan|taipei/i], ['JP', /japan|tokyo/i], ['KR', /korea|seoul/i], ['CN', /\bchina\b|beijing|shanghai|shenzhen/i], ['IN', /\bindia\b|bengaluru|bangalore|mumbai|delhi|hyderabad|gurugram|pune/i],
  ['GB', /\buk\b|united kingdom|england|scotland|wales\b(?<!new south wales)|london(?!, on)|edinburgh|cambridge(?!, ma)|oxford|bristol|leeds|sheffield|manchester|glasgow|aberdeen|southampton|nottingham|durham(?!, nc)|birmingham(?!, al)|exeter|swansea|cardiff|belfast|plymouth|newcastle upon|norwich|leicester|liverpool/i],
  ['IE', /ireland|dublin/i], ['DE', /germany|berlin|munich|hamburg|potsdam|bremen/i], ['FR', /\bfrance\b|\bparis\b/i], ['NL', /netherlands|amsterdam|utrecht|delft/i], ['CH', /switzerland|zurich|zürich|lausanne|geneva|\bbern\b/i], ['NO', /norway|oslo|bergen|svalbard|tromsø/i], ['SE', /sweden|stockholm/i], ['DK', /denmark|copenhagen/i], ['FI', /finland|helsinki/i], ['IS', /iceland/i], ['ES', /spain|madrid|barcelona/i], ['IT', /\bitaly\b|milan|\brome\b/i], ['AT', /austria|vienna|innsbruck/i], ['BE', /belgium|brussels/i], ['PL', /poland|warsaw/i], ['PT', /portugal|lisbon/i], ['IL', /israel|tel aviv/i], ['AE', /\buae\b|united arab emirates|dubai|abu dhabi/i],
  ['AU', /australia|sydney|melbourne|brisbane|perth|hobart|canberra|new south wales/i], ['NZ', /new zealand|auckland|wellington|christchurch|dunedin/i], ['CA', /canada|toronto|vancouver|montr[eé]al|ottawa|calgary|\b(bc|on|qc|ab)\b, can/i], ['BR', /brazil|s[aã]o paulo/i], ['MX', /mexico/i],
  ['US', /united states|\busa?\b|\bu\.s\.|san francisco|new york|seattle|washington|boston|chicago|austin|los angeles|denver|houston|atlanta|palo alto|mountain view|san jose|menlo park/i],
  ['US', /, (AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|IA|ID|IL|IN|KS|KY|LA|MA|MD|ME|MI|MN|MO|MS|MT|NC|ND|NE|NH|NJ|NM|NV|NY|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VA|VT|WA|WI|WV|WY)\b/],
];
export const countries = loc => [...new Set(COUNTRY.filter(([, re]) => re.test(String(loc))).map(([c]) => c))];
export const region = cs => cs.some(c => ['HK', 'SG', 'TW', 'JP', 'KR', 'CN', 'IN'].includes(c)) ? 'Asia' : cs.some(c => ['GB', 'IE'].includes(c)) ? 'UK & Ireland' : cs.some(c => ['AU', 'NZ'].includes(c)) ? 'Oceania' : cs.some(c => ['US', 'CA', 'MX', 'BR'].includes(c)) ? 'Americas' : cs.some(c => ['AE', 'IL'].includes(c)) ? 'Middle East' : cs.length ? 'Europe' : 'Global / other';

// What a posting says about visas, licences and citizenship. Silence stays "unknown".
export function workRules(t) {
  const no = /\b(not|unable to|cannot|can't|won't|don't)\b[^.\n]{0,40}\bsponsor|\bno (visa )?sponsorship|sponsorship (is|are) (not|un)|without (the need for |requiring |current or future )?(visa |employer )?sponsorship/i.test(t);
  const yes = !no && /\b(we|do|does|can|will|able to|happy to)\b[^.\n]{0,25}\bsponsor (work )?visas?|visa sponsorship( is|:)? (available|provided|offered|yes)|(offer|provide)s? (visa|immigration) (sponsorship|support)|we do sponsor/i.test(t);
  const usOnly = /must be (a |an )?(U\.?S\.?|United States) (citizen|person|national)|U\.?S\.? citizenship (is )?required|(requires?|obtain|active|maintain)[^.\n]{0,40}(security clearance|TS\/SCI)|(U\.?S\.? persons?|ITAR)[^.\n]{0,60}(required|requirement|only)/i.test(t);
  const ukOnly = /must be (a )?British (citizen|national)|UK nationals? only|(SC|DV) clearance (is )?required/i.test(t);
  const lic = /(admi(tted|ssion) to|licen[sc]ed (to practi[cs]e|in)|member (of|in good standing)[^.\n]{0,25}|active)[^.\n]{0,60}\b(state )?bar\b|\bJ\.?D\.? (degree|from|and)\b|bar admission/i.test(t);
  const foreignOk = /(or (foreign|international|local|jurisdictional) equivalent|common law (jurisdiction|qualified)|any (common law )?jurisdiction|qualified (solicitor|lawyer)|LL\.?B|or equivalent (legal )?qualification|dual[- ]qualified)/i.test(t);
  return { sponsorship: no ? 'no' : yes ? 'yes' : 'unknown', citizensOnly: usOnly ? 'US' : ukOnly ? 'UK' : null, licence: lic && !foreignOk ? 'local' : lic ? 'flexible' : null, localRights: /(must (have|be)|legally|right to work|authori[sz]ed to work)[^.\n]{0,40}(work in|right to work|authori[sz])/i.test(t) };
}

export function dedupe(items) {
  const by = new Map();
  const rank = i => (i.source === 'curated' ? 3 : 0) + (i.deadline ? 1 : 0) + (i.pay ? 1 : 0);
  for (const it of items) {
    const key = it.kind === 'job' ? 'j|' + slug(it.org) + '|' + slug(it.title) + '|' + (it.exp?.min ?? '')
      : 'p|' + slug(it.title).split('-').filter(w => !/^(the|a|in|for|and|of|to|fully|funded|apply|now|open|call|applications?|usa|uk|programm?e|\d+)$/.test(w)).sort().join('-');
    const old = by.get(key);
    if (!old) { by.set(key, it); continue; }
    const [keep, drop] = rank(it) > rank(old) ? [it, old] : [old, it];
    if (keep.kind === 'job' && drop.location) {
      const locs = [...new Set([keep.location, drop.location].flatMap(l => (l || '').split(' · ')).filter(Boolean))];
      if (locs.length > 1 && keep.pay && drop.pay && (keep.pay.min !== drop.pay.min || keep.pay.currency !== drop.pay.currency)) keep.pay.note ||= `Range shown is for ${keep.location}; other locations differ.`;
      keep.location = locs.join(' · ');
    }
    by.set(key, keep);
  }
  // The same programme often appears on several listing sites under a different headline.
  const kept = [], words = t => new Set(slug(t).replace(/fellowships?/g, 'fellow').split('-').filter(w => w.length > 1 && !/^(the|in|for|and|of|to|at|how|with|apply|now|open|call|applications?|opens?|fully|funded|paid|remote|free|new|usa|uk|programm?e?|programs?|spring|summer|autumn|fall|winter|university|\d+)$/.test(w)));
  for (const it of [...by.values()].sort((a, b) => rank(b) - rank(a))) {
    if (it.kind === 'job' || it.kind === 'phd') { kept.push(it); continue; }
    const w = words(it.title);
    const twin = it.source !== 'curated' && kept.some(k => { if (!k.words) return false; const both = [...w].filter(x => k.words.has(x)).length, small = Math.min(w.size, k.words.size); return both >= 3 && (both === small || both / (w.size + k.words.size - both) >= 0.6); });
    if (!twin) kept.push({ ...it, words: w });
  }
  return kept.map(({ words: _, ...i }) => i);
}
