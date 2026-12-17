// faults.md E task 2 (19 November 2026): a walk fails when a screen's answer is already known (L23) or a screen offers
// an answer that cannot apply (L24). Rules from requirements rule 8, PRINCIPLES P5, P9, P16, P17, P63, Problem
// questions rows 4, 17 and 29, fly rows 1 and 15, and Daniel's trial 1 faults 6, 7, 17, 25, 40, 41, 44, 48, 49, 56, 57, 59.
// Used by walk.mjs (tester) and prototype/test/walk.mjs on every screen.
//   knownProblem(id, { answers, opts, fields }, pack) -> a sentence, or null
// answers: the answers so far; opts: the answer ids on screen; fields: the form boxes on screen; pack: the field's pack.
const has = (a, id) => !!a && Array.isArray(a.ids) && a.ids.includes(id);
const idOf = a => (a && typeof a === 'object' ? a.id : undefined);
export function knownProblem(id, { answers = {}, opts = [], fields = [] }, pack) {
  const A = q => answers[q], P = pack || {};
  const base = id.replace(/_\d+$/, '');
  // the field is chosen before the questions start, so "I work with ..." is never asked (fault 7)
  if (base === 'o_org') return 'asks the field, chosen on the way in';
  if (base === 's_amount' && idOf(A('o_amounts')) === 'one') return 'asks about amounts after "One amount only" (fault 40)';
  if (base === 'q_allow_age' && has(A('o_elig'), 'age')) return 'asks about age after "a set age" was ticked (fault 25, fly row 1)';
  if ((base === 's_low' || base === 's_high') && ['have', 'paper', 'no', 'dk'].includes(idOf(A('o_earlier')))) return `asks for usual values after "${idOf(A('o_earlier'))}" at o_earlier (fault 48, Problem row 29)`;
  if (base === 's_start' && idOf(A('s_runs')) === 'more') return 'asks for one start day after repeats on separate occasions (fault 44)';
  if (base === 's_live_new' && idOf(A('s_live_start')) === 'fresh') return 'asks about a new preparation after "a fresh streak from the frozen stock" (fault 56)';
  const form = (P.given_forms || []).find(f => f.id === idOf(A('o_form')));
  if (base === 's_live_same' && form) {
    const u = idOf(A('o_usual')), i = /^u\d+$/.test(u || '') ? Number(u.slice(1)) : -1, label = u === 'veh' ? 'the carrier' : (form.usual || [])[i] || '';
    if (u && !/type it/i.test(label)) return `asks about the other side's strain after "${label}" (fault 57)`;
  }
  const injected = idOf(A('o_differs')) === 'yes' && idOf(A('o_form')) === 'inj';
  if (injected && base === 'o_vehicle' && opts.some(o => o === 'food' || o === 'water')) return 'offers food or drinking water for an injection (fault 17)';
  if (injected && base === 's_whenday' && opts.includes('all')) return 'offers "All day and night" for an injection (fault 41)';
  if (['s_mday', 's_mtime', 's_mplace'].includes(base)) {
    const ms = (P.measures || []), chosen = ((A('o_measures') || {}).ids || []).map(x => ms.find(m => m.id === x)).filter(Boolean);
    const typed = !!String((A('o_measures') || {}).text || '').trim(), main = idOf(A('q_main'));
    const pick = main && main !== 'several' && chosen.some(m => m.id === main) ? chosen.filter(m => m.id === main) : chosen;
    if (!typed && pick.length && pick.every(m => m.auto || m.kind === 'time')) return 'asks when or where a machine-logged or time-to-event measure is read (fault 59, fly row 15)';
  }
  if (base === 'o_about' && idOf(A('o_sex')) === 'both' && fields.includes('n') && fields.includes('nf')) return 'asks for the total as well as females and males (fault 49, Problem row 4)';
  return null;
}
