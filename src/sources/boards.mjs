import { get } from '../http.mjs';
import { oneLine, strip } from '../normalise.mjs';

const unit = s => /hour/i.test(s) ? 'hour' : /month/i.test(s) ? 'month' : /week/i.test(s) ? 'week' : /day/i.test(s) ? 'day' : 'year';
const span = (ranges) => {           // one currency + one period only; never blend different ones
  const ok = ranges.filter(r => r.max > 0 && r.currency);
  if (!ok.length) return null;
  const same = ok.filter(r => r.currency === ok[0].currency && r.period === ok[0].period);
  const p = { tier: 'stated', min: Math.min(...same.map(r => r.min || r.max)), max: Math.max(...same.map(r => r.max)), currency: ok[0].currency, period: ok[0].period };
  if (ok.length > 1) p.note = 'The advert lists several ranges, usually by location.';
  return p;
};

export async function readBoard(b, wanted) {
  if (b.type === 'greenhouse') {
    const j = await get(`https://boards-api.greenhouse.io/v1/boards/${b.slug}/jobs?content=true&pay_transparency=true`, { json: true, gap: 300 });
    return j.jobs.filter(x => wanted(x.title)).map(x => ({
      title: x.title, url: x.absolute_url, location: x.location?.name || '', posted: (x.first_published || x.updated_at || '').slice(0, 10),
      text: strip(x.content), pay: span((x.pay_input_ranges || []).map(r => ({ min: r.min_cents / 100, max: r.max_cents / 100, currency: r.currency_type, period: r.max_cents < 100000 ? 'hour' : unit(r.title || '') }))),
    }));
  }
  if (b.type === 'ashby') {
    const j = await get(`https://api.ashbyhq.com/posting-api/job-board/${b.slug}?includeCompensation=true`, { json: true, gap: 300, timeout: 90000 });
    return j.jobs.filter(x => x.isListed !== false && wanted(x.title)).map(x => ({
      title: x.title, url: x.jobUrl, location: [x.location, ...(x.secondaryLocations || []).map(l => l.location)].filter(Boolean).join(' · '),
      posted: (x.publishedAt || '').slice(0, 10), remote: !!x.isRemote || /remote|hybrid/i.test(x.workplaceType || ''), employment: x.employmentType,
      text: x.descriptionPlain || strip(x.descriptionHtml),
      pay: span((x.compensation?.summaryComponents || []).filter(c => /salary/i.test(c.compensationType || '')).map(c => ({ min: c.minValue, max: c.maxValue, currency: c.currencyCode, period: unit(c.interval || '') }))),
    }));
  }
  if (b.type === 'lever') {
    const j = await get(`https://api.lever.co/v0/postings/${b.slug}?mode=json`, { json: true, gap: 300 });
    return j.filter(x => wanted(x.text)).map(x => ({
      title: x.text, url: x.hostedUrl, location: (x.categories?.allLocations || [x.categories?.location]).filter(Boolean).join(' · '),
      posted: x.createdAt ? new Date(x.createdAt).toISOString().slice(0, 10) : '', remote: /remote|hybrid/i.test(x.workplaceType || ''), employment: x.categories?.commitment,
      text: oneLine([x.descriptionPlain, ...(x.lists || []).map(l => l.text + ' ' + l.content), x.additionalPlain, x.salaryDescriptionPlain].join(' ')),
      pay: x.salaryRange ? span([{ ...x.salaryRange, period: unit(x.salaryRange.interval || '') }]) : null,
    }));
  }
  throw new Error('Unknown board type ' + b.type);
}
