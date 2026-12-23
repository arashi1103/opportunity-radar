import { get } from '../http.mjs';
import { strip } from '../normalise.mjs';
import { payFromText } from '../salary.mjs';
// Both APIs ask for a link back and a mention of their name; the site shows "via ..." on every card.
export async function readRemotive(wanted) {
  const j = await get('https://remotive.com/api/remote-jobs?category=legal', { json: true });
  return j.jobs.filter(x => wanted(x.title)).map(x => ({ title: x.title, org: x.company_name, url: x.url, location: x.candidate_required_location || 'Remote', remote: true, employment: x.job_type, posted: (x.publication_date || '').slice(0, 10), text: strip(x.description), pay: payFromText(x.salary || '', { trusted: true }) }));
}
export async function readRemoteOk(wanted) {
  const j = await get('https://remoteok.com/api', { json: true });
  return j.filter(x => x.position && wanted(x.position)).map(x => ({ title: x.position, org: x.company, url: x.url, location: x.location || 'Remote', remote: true, posted: (x.date || '').slice(0, 10), text: strip(x.description), pay: x.salary_max > 0 ? { tier: 'stated', min: x.salary_min || x.salary_max, max: x.salary_max, currency: 'USD', period: 'year' } : null }));
}
