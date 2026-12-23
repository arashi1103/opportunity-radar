const rx = s => new RegExp(s, 'i');
const LABEL = { 'ai-governance': 'AI governance', law: 'Law', 'women-in-tech': 'Women in tech / leadership', psychology: 'Psychology', conservation: 'Conservation', polar: 'Polar', glacier: 'Glaciers', geology: 'Geology', gis: 'GIS / mapping', hiking: 'Hiking / expeditions', aviation: 'Aviation', tech: 'Technology', leadership: 'Leadership', nature: 'Nature / climate' };

export function findTopics(it, cfg) {
  const inTitle = [], inText = [];
  for (const [k, p] of Object.entries(cfg.topicPatterns)) {
    const re = k === 'tech' ? new RegExp(p) : rx(p);
    if (re.test(it.title)) inTitle.push(k); else if (re.test(it.text || it.summary || '')) inText.push(k);
  }
  return { inTitle, inText };
}

export function scoreJob(it, p) {
  if (rx(p.jobExclude).test(it.title)) return null;
  const why = []; let s = 0;
  if (rx(p.jobStrong).test(it.title)) { s = 46; why.push('Role matches'); }
  else if (rx(p.jobWeak).test(it.title) && !/\bengineer(ing)?\b/i.test(it.title)) { s = 30; why.push('Related role'); }
  else return null;
  if (rx(p.jobBoost).test(it.title)) s += 10;
  if (rx(p.jobPenalty).test(it.title)) { s -= 14; why.push('Narrower specialism or senior academic post'); }
  if (it.brand) { s += it.brand * 5; if (it.brand > 2) why.push('Well-known brand'); }
  if (it.remote) { s += 10; why.push('Remote or hybrid'); }
  if (/\b(contract|contractor|fixed[- ]term|freelance|consultant|temporary)\b/i.test(it.title + ' ' + (it.employment || ''))) { s += 6; why.push('Contract / consulting'); }
  const w = it.work || {};
  if (w.sponsorship === 'yes') { s += 14; why.push('Says it sponsors visas'); }
  if (w.sponsorship === 'no') { s -= 22; why.push('Says no visa sponsorship'); }
  if (w.citizensOnly) { s -= 60; }
  if (w.licence === 'local' && p.field === 'legal') { s -= 10; why.push('May need a local bar licence'); }
  if ((it.flags || []).includes('Usually needs a PhD')) { s -= 14; why.push('Usually needs a PhD'); }
  const cs = it.countries || [];
  if (p.field === 'legal' && cs.some(c => ['HK', 'SG', 'GB', 'IE', 'AU'].includes(c))) { s += 8; why.push('Common-law location'); }
  if (p.field === 'geology' && cs.length === 1 && cs[0] === 'HK') s -= 15;
  if (p.field === 'geology' && /geotechnical/i.test(it.title)) s -= 8;
  return { score: Math.max(0, Math.min(100, s)), why };
}

export function scoreProgramme(it, p, id, cfg) {
  if (it.audience && !it.audience.includes(id)) return null;
  if (it.womenOnly && !p.allowWomenOnly) return null;
  if (it.studentOnly && !p.allowStudentOnly && it.kind !== 'phd') return null;
  if (it.kind === 'phd' && !p.phdBoost && it.source !== 'curated') return null;
  const t = it.topics ? { inTitle: it.topics, inText: [] } : findTopics(it, cfg);
  const pts = [...t.inTitle.map(k => [k, p.topics[k] || 0]), ...t.inText.map(k => [k, (p.topics[k] || 0) * 0.4])].filter(x => x[1]).sort((a, b) => b[1] - a[1]);
  if (!pts.length || (it.source !== 'curated' && pts[0][1] < 10)) return null;
  if (it.kind === 'phd' && it.source !== 'curated' && !pts.some(x => ['geology', 'gis', 'glacier', 'polar'].includes(x[0]) && x[1] >= 10)) return null;
  const why = pts.slice(0, 3).map(x => LABEL[x[0]]);
  let s = 8 + pts[0][1] + (pts[1]?.[1] || 0) * 0.5 + (pts[2]?.[1] || 0) * 0.25;
  s += { full: 20, within20k: 15, partial: 9, over: -10, unknown: 0 }[it.cost] ?? 0;
  if (it.cost === 'full') why.push('Fully funded');
  if (it.kind === 'phd' && p.phdBoost) { s += p.phdBoost; why.push('PhD route'); }
  if (it.source === 'curated') { s += 14; why.push('Checked by hand'); }
  if (it.deadlineState === 'closing' || it.deadlineState === 'open' || it.deadlineState === 'rolling') s += 8;
  if ((it.flags || []).includes('Aimed at PhD level')) s -= 14;
  if (it.deadlineState === 'closed-recurring') s -= 12;
  if (it.eligibility?.hksar?.v === 'yes') { s += 8; why.push('Open to HKSAR passport holders'); }
  if (it.eligibility?.hksar?.v === 'no') s -= 30;
  return { score: Math.round(Math.max(0, Math.min(100, s))), why };
}
