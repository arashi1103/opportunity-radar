import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
const root = new URL('../', import.meta.url), at = p => new URL(p, root), json = async p => JSON.parse(await readFile(at(p), 'utf8'));
const x = s => String(s ?? '').replace(/[<>&"']/g, c => `&#${c.charCodeAt(0)};`);
const [d, cfg, src, bno] = await Promise.all([json('data/opportunities.json'), json('config/profiles.json'), json('config/sources.json'), json('data/bno.json').catch(() => ({ facts: [] }))]);
await rm(at('dist/'), { recursive: true, force: true }); await mkdir(at('dist/data/'), { recursive: true }); await cp(at('site/'), at('dist/'), { recursive: true });
const profiles = Object.fromEntries(Object.entries(cfg.profiles).map(([k, p]) => [k, p.name]));
await writeFile(at('dist/data/site.json'), JSON.stringify({ ...d, profiles, budget: cfg.budgetHKD, manualLinks: src.manualLinks, bno }));
await writeFile(at('dist/.nojekyll'), '');
const base = process.env.SITE_URL || '';
for (const [id, name] of Object.entries(profiles)) {
  const list = d.items.filter(i => i.scores[id] && i.firstSeen > '2000-01-01' && i.cost !== 'over').sort((a, b) => b.firstSeen.localeCompare(a.firstSeen) || b.scores[id].score - a.scores[id].score).slice(0, 60);
  await writeFile(at(`dist/feed-${id.toLowerCase()}.xml`), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>Opportunity Radar: ${x(name)}</title><link>${x(base || 'https://github.com')}</link><description>New matches</description>\n${list.map(i => `<item><title>${x(i.title)}</title><link>${x(i.url)}</link><guid isPermaLink="false">${x(i.id)}</guid><pubDate>${new Date(i.firstSeen).toUTCString()}</pubDate><description>${x([i.org, i.location, i.deadline && 'Deadline ' + i.deadline, i.summary].filter(Boolean).join(' · '))}</description></item>`).join('\n')}\n</channel></rss>\n`);
}
console.log(`Built dist/ with ${d.items.length} listings`);
