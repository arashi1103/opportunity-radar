import { get } from '../http.mjs';
import { decode, oneLine, strip, findDeadline, findCost, findDuration, isOpenToAll, isRolling } from '../normalise.mjs';
import { payFromText } from '../salary.mjs';

const tag = (x, t) => { const m = x.match(new RegExp(`<${t}(?:\\s[^>]*)?>([\\s\\S]*?)</${t}>`, 'i')); return m ? m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1') : ''; };
export const parseRss = xml => [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([x]) => ({
  title: oneLine(tag(x, 'title')), url: decode(tag(x, 'link')).trim(), date: tag(x, 'pubDate'),
  categories: [...x.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)].map(m => oneLine(m[1].replace(/<!\[CDATA\[|\]\]>/g, ''))),
  text: strip(tag(x, 'content:encoded') || tag(x, 'description')), summary: oneLine(tag(x, 'description')),
}));
export const kindOf = t => /\bphd\b|doctoral|doctorate/i.test(t) ? 'phd' : /\b(fellowship|fellows)\b/i.test(t) ? 'fellowship' : /scholarship|master'?s/i.test(t) ? 'scholarship' : /volunteer/i.test(t) ? 'volunteering' : /expedition/i.test(t) ? 'expedition' : /\b(grants?|award|prize|fund)\b/i.test(t) ? 'grant' : /course|training|summer school|workshop/i.test(t) ? 'course' : /conference|summit|forum|event|exchange/i.test(t) ? 'event' : 'fellowship';
const iso = d => { const t = Date.parse(d); return t ? new Date(t).toISOString().slice(0, 10) : ''; };

// Calls limited by title to other nationalities or places, or aimed at organisations.
export const elsewhere = t => /\b(in africa|african|africans|nigerian?s?|kenyans?|ghanaians?|south africans?|indian (students|nationals|citizens)|pakistani|bangladeshi|filipino|indonesian|latin american|caribbean|european citizens|u\.?s\.? citizens|americans only|canadians? only|commonwealth|diplomats?)\b/i.test(t);
const undergradOnly = (title, text) => /\b(undergraduate|high school|technical student|student fellowship|internship)\b/i.test(title) || /\b(eligib\w*|open to)[^.]{0,200}\bundergraduate (students|and)|summer student fellow/i.test(text) || (/\b(currently enrolled|must be enrolled|current(ly)? (undergraduate|students?))\b/i.test(text) && !/professional|graduates|practi[cs]ing/i.test(text));

export const readFacts = (title, text) => ({
  deadline: findDeadline(text), deadlineStatus: isRolling(text) ? 'rolling' : 'unknown', cost: findCost(title + ' ' + text), duration: findDuration(text), openToAll: isOpenToAll(text), studentOnly: undergradOnly(title, text),
  womenOnly: /\b(for|open to) (young )?wom[ae]n\b|women[- ]only|female (applicants|candidates) only|\bwom[ae]n in\b/i.test(title),
});

export async function readRss(src, { wanted, cache }) {
  const items = [];
  for (let n = 1; n <= (src.pages || 1); n++) {
    try { items.push(...parseRss(await get(src.url + (n > 1 ? '?paged=' + n : ''), { page: true, gap: 1500 }))); } catch (e) { if (n === 1) throw e; break; }
  }
  if (!items.length) throw new Error('Feed returned no items');
  const out = [];
  for (const i of items) {
    if (src.titleMust && !new RegExp(src.titleMust, 'i').test(i.title)) continue;
    if (src.maxAgeDays && Date.now() - Date.parse(i.date) > src.maxAgeDays * 864e5) continue;
    if (src.titleNot && new RegExp(src.titleNot, 'i').test(i.title)) continue;
    if (/round-?up|new scholarships in|^top \d+|\b\d+ (best|fully|scholarships)/i.test(i.title + ' ' + i.categories.join(' '))) continue;
    if (src.jobs) {
      const [, payLine = '', org = ''] = i.summary.match(/(\$[^-]*(?:- ?\$[\d,.]+)?[^-]*)?--\s*(.*)$/) || [];
      const loc = (i.url.match(/job-listing-(.*)\/\d+$/)?.[1] || '').split('-').slice(-2).join(' ');
      out.push({ kind: 'job', title: i.title, org: org || src.name, url: i.url, location: loc ? loc.replace(/\b\w/g, c => c.toUpperCase()) + ', USA' : 'USA', posted: iso(i.date), text: i.text, pay: payFromText(payLine, { trusted: true }) });
      continue;
    }
    if (elsewhere(i.title)) continue;
    if (src.individualsOnly && !/fellowship|scholarship|award|residency|expedition|individuals? /i.test(i.title)) continue;
    const base = { kind: kindOf(i.title), title: i.title, text: i.text };
    if (!wanted(base)) continue;
    let facts = cache[i.url];
    if (!facts) {
      let text = i.text;
      if (src.readPages) try {
        const h = await get(i.url, { page: true, gap: 1500 });
        text = strip((h.match(/<article[\s\S]*?<\/article>/i) || [h])[0]).slice(0, 9000);
      } catch { /* keep the feed excerpt */ }
      facts = readFacts(i.title, text);
      if (src.readPages) cache[i.url] = facts;   // facts only: article text is never stored
    }
    out.push({ ...base, org: '', url: i.url, posted: iso(i.date), summary: i.summary, ...facts });
  }
  return out;
}
