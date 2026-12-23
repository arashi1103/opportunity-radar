// How many years of experience an advert asks for, and how that compares with someone early in their career.
const W = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15 };
const NUM = '(\\d{1,2}|' + Object.keys(W).join('|') + ')', n = s => W[s.toLowerCase()] ?? +s;
const RE = new RegExp(`(?<![\\d.$£€])\\b${NUM}\\s*(?:\\(\\d+\\)\\s*)?(\\+|plus\\b)?\\s*(?:(?:-|–|—|to)\\s*${NUM}\\s*\\+?\\s*)?years?\\b['’]?`, 'gi');
const EXP = /experience|\bPQE\b|post[- ]?qualif|practi[cs]|attorney|lawyer|in-house|law firm|industry|working (in|on|with|as)|manag|progressive|relevant/i;
const NOT = /^\s*(ago|old|since|from now|of (growth|history|age|funding|operation)|in a row|and recogni[sz]ed|term|contract|programm?e|fixed|warranty|statute)\b/i;

/** First stated requirement, as { min, max }. null = the advert does not say. */
export function yearsAsked(text) {
  const t = String(text || ''), found = [];
  for (const m of t.matchAll(RE)) {
    const before = t.slice(Math.max(0, m.index - 60), m.index), after = t.slice(m.index + m[0].length, m.index + m[0].length + 110);
    if (NOT.test(after) || /\b(every|once|past|last|next|over the|for (more than|over)|founded|raised|within|compared to)\s*$/i.test(before) || /years? since/i.test(m[0] + after.slice(0, 8))) continue;
    if (!EXP.test(after.split(/\n/)[0]) && !EXP.test(before.split(/\n/).pop())) continue;
    const min = n(m[1]), max = m[3] ? n(m[3]) : null;
    if (min > 25 || (max && max < min)) continue;
    found.push({ min, max, phd: /ph\.?d[^.\n]{0,25}$/i.test(before) });
  }
  const f = found[0]?.phd ? found.find(x => !x.phd) || found[0] : found[0];   // "PhD with 3 years, or MS with 6": read the MS line
  return f ? { min: f.min, max: f.max } : null;
}

const TOP = /\b(general counsel|head of|director|vice president|vp|chief|managing counsel|lead counsel|principal|staff)\b/i, SENIOR = /\b(senior|sr\.?|lead|manager ii+)\b/i;
/** fit | stretch | senior | junior | unknown, judged against `have`, the years the person has. */
export function experienceFit(title, text, have = { min: 4, max: 5 }) {
  const y = yearsAsked(text), deputy = /\b(deputy|associate|assistant) general counsel\b/i.test(title);
  const asked = y ? `Asks for ${y.max ? `${y.min} to ${y.max}` : `${y.min}+`} years` : null;
  if (y) {
    if (TOP.test(title) && !deputy && y.min >= have.min) return { fit: 'senior', min: y.min, label: asked };
    if (y.min > have.max + 2) return { fit: 'senior', min: y.min, label: asked };
    if (y.min > have.max) return { fit: 'stretch', min: y.min, label: asked };
    if ((y.max ?? 99) < have.min - 1) return { fit: 'junior', min: y.min, label: asked };
    return { fit: 'fit', min: y.min, label: asked };
  }
  if (TOP.test(title)) return { fit: 'senior', min: null, label: 'Senior title, years not stated' };
  if (SENIOR.test(title)) return { fit: 'stretch', min: null, label: 'Senior title, years not stated' };
  return { fit: 'unknown', min: null, label: 'Years of experience not stated' };
}
