import { get } from '../http.mjs';
import { oneLine, strip, parseDate, findDeadline, isRolling, isOpenToAll } from '../normalise.mjs';
import { payFromText } from '../salary.mjs';
import { kindOf } from './feeds.mjs';

export function parseJobsAc(html, today) {
  return html.split(/<div class="j-search-result__result\b/).slice(1).map(x => {
    const a = x.match(/<a href="(\/job\/[^"]+)">([\s\S]*?)<\/a>/); if (!a) return null;
    const pick = re => oneLine(x.match(re)?.[1] || '');
    const salary = pick(/Salary:\s*<\/strong>([\s\S]*?)<\/div>/), title = oneLine(a[2]);
    const phd = /\bph\.?d\b|studentship|doctoral/i.test(title) && !/post-?doc/i.test(title);
    return { kind: phd ? 'phd' : 'job', title, url: 'https://www.jobs.ac.uk' + a[1], org: pick(/__employer">([\s\S]*?)<\/div>/) || 'See advert', location: pick(/<div>Location:([\s\S]*?)<\/div>/),
      posted: parsePast(pick(/Date Placed:\s*<\/strong>([\s\S]*?)<\/div>/), today), deadline: parseDate(pick(/date--blue[^>]*>([\s\S]*?)<\/span>/), today),
      text: `${title}. ${pick(/__department">([\s\S]*?)<\/div>/)}. ${salary}`, summary: [pick(/__department">([\s\S]*?)<\/div>/), salary].filter(Boolean).join('. '),
      pay: payFromText(salary, { trusted: true }), cost: phd && /stipend|funded/i.test(salary) ? (/home (tuition )?fees|home students/i.test(salary) ? 'partial' : 'full') : undefined,
      costNote: phd && /home (tuition )?fees|home students/i.test(salary) ? 'Funding covers UK home-rate fees only; the international difference may be yours to pay.' : undefined };
  }).filter(Boolean);
}
const parsePast = (s, today) => { const d = parseDate(s, today); if (!d) return ''; return d > today ? `${+d.slice(0, 4) - 1}${d.slice(4)}` : d; };
export async function readJobsAc(keywords, today) {
  const out = [];
  for (const k of keywords) out.push(...parseJobsAc(await get('https://www.jobs.ac.uk/search/?keywords=' + encodeURIComponent(k), { page: true, gap: 2000 }), today));
  if (!out.length) throw new Error('Page layout may have changed: no adverts found');
  return out;
}

export function parseEgu(html) {
  return html.split(/<div class="media-body">/).slice(1).map(x => {
    const a = x.match(/<h2[^>]*><a href="(\/jobs\/\d+\/[^"]*)">([\s\S]*?)<\/a>/); if (!a) return null;
    const title = oneLine(a[2]), text = strip(x.match(/<p>([\s\S]*?)<\/p>/)?.[1] || '');
    return { kind: /\bph\.?d\b|doctoral (candidate|researcher|position|student)/i.test(title) && !/post-?doc/i.test(title) ? 'phd' : 'job', title, url: 'https://www.egu.eu' + a[1], org: oneLine(x.match(/fa-university"><\/i>([\s\S]*?)<\/li>/)?.[1] || ''), location: oneLine(x.match(/fa-globe"><\/i>([\s\S]*?)<\/li>/)?.[1] || ''), posted: x.match(/datetime="(\d{4}-\d\d-\d\d)/)?.[1] || '', text: `${title}. ${text}`, summary: text, deadline: findDeadline(text), pay: null };
  }).filter(Boolean);
}
export async function readEgu({ relevant, cache }) {
  const out = [];
  for (const n of [1, 2, 3]) out.push(...parseEgu(await get('https://www.egu.eu/jobs/' + (n > 1 ? '?page=' + n : ''), { page: true, gap: 2000 })));
  if (!out.length) throw new Error('Page layout may have changed: no adverts found');
  for (const i of out.filter(relevant)) {   // the list has no deadlines, so open the relevant adverts once
    if (!cache[i.url]) try {
      const t = strip((await get(i.url, { page: true, gap: 1200 })).match(/<main[\s\S]*<\/main>|<body[\s\S]*<\/body>/i)?.[0] || '');
      cache[i.url] = { deadline: findDeadline(t), deadlineStatus: isRolling(t) ? 'rolling' : 'unknown', pay: payFromText(t), openToAll: isOpenToAll(t) };
    } catch { continue; }
    Object.assign(i, cache[i.url]);
  }
  return out;
}

export async function readGovAi() {
  const html = await get('https://www.governance.ai/opportunities', { page: true });
  const links = [...new Set([...html.matchAll(/href="(?:https:\/\/www\.governance\.ai)?(\/post\/[a-z0-9-]+)"/g)].map(m => m[1]))].slice(0, 20), out = [];
  if (!links.length) throw new Error('Page layout may have changed: no openings found');
  for (const l of links) {
    const h = await get('https://www.governance.ai' + l, { page: true, gap: 1500 });
    const title = oneLine(h.match(/<title>([\s\S]*?)<\/title>/)?.[1] || '').replace(/\s*\|\s*GovAI.*$/, '');
    const text = strip(h.match(/<body[\s\S]*<\/body>/i)?.[0] || h).slice(0, 14000);
    const job = !/fellowship|program(me)?\b(?! manager)|scholar/i.test(title);
    out.push({ kind: job ? 'job' : kindOf(title), title, org: 'GovAI', url: 'https://www.governance.ai' + l, text, topics: job ? undefined : ['ai-governance'], summary: oneLine(h.match(/<meta (?:content="([^"]*)" name="description"|name="description" content="([^"]*)")/)?.slice(1).find(Boolean) || ''), location: /\bDC\b|u-?s-?/i.test(title + l) ? 'Washington, DC, USA' : 'London, UK', deadline: findDeadline(text), deadlineStatus: isRolling(text) ? 'rolling' : 'unknown', pay: payFromText(text) });
  }
  return out;
}
