/* Tally species names: how a species is written in the report, the legends and the title row (polish, 5 Dec 2026).
   Rule and sources: tally/docs/jobs/polish-2026-12-05/NOTES.md. Latin parts italic (genus, epithet, the epithet after a
   rank word); rank words (sp., spp., subsp., var., ...), strains and lines, and common names plain, as typed. In one
   unit (Methods, Results, a legend, a table title) the first mention is in full, later ones "B. mori"; a genus alone is
   never shortened, and nothing is shortened when two names in the text share a genus initial.
   - TallySpecies.runs(name)        -> [{ text, italic }] the name in full
   - TallySpecies.isLatin(name)     -> true when any part is italic
   - TallySpecies.unit(names)       -> { say(name) -> runs }: full first, shortened after, for one unit
   - TallySpecies.apply(runs, names, u) -> runs, each italic run that is one of `names` said by the rule of unit u (a new one if none)
   Display text only: whoever draws it escapes it. MIT License, Copyright (c) 2026 Daniel Brady. */
(function (root) {
  'use strict';
  const RANK = /^(sp|spp|subsp|ssp|var|f|cv|cf|aff|sect|nov)\.$/;
  /* common words that start a common name typed with a capital ("Mouse", "Fruit fly"): never taken for a genus */
  const COMMON = new Set(('mouse mice rat rats fly flies fruit house guinea zebrafish zebra silkworm silkworms larva larvae maize corn wheat rice barley oat oats rye '
    + 'human humans people yeast cell cells plant plants tomato potato pig pigs cow cows cattle sheep goat chicken chickens hen dog dogs cat cats frog frogs '
    + 'toad worm worms bee bees honey honeybee pea peas bean beans soybean soy cotton tobacco rabbit rabbits monkey monkeys macaque fish salmon trout cod '
    + 'tilapia carp horse horses moth moths butterfly ant ants mosquito mosquitoes nematode bacteria bacterium virus fungus fungi mould mold algae alga '
    + 'grape apple oak pine poplar birch clover grass sorghum millet cassava banana coffee tea cocoa sunflower canola rapeseed lettuce cabbage carrot onion').split(' '));
  const clean = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  const GENUS = /^[A-Z][a-z]+$/, SHORT = /^[A-Z][a-z]?\.$/, EPITHET = /^[a-z][a-z-]+$/, HYB = /^[×x]$/;
  /* English nouns of common names: a second word that is one of these makes the name a common one ("Laboratory mouse",
     "Wistar rat", "Golden hamster"); an epithet is Latin, never an English noun (science review, 5 Dec 2026) */
  const NOUN = new Set([...COMMON].concat('hamster hamsters gerbil gerbils ferret ferrets vole voles shrew shrews bat bats deer goose geese duck ducks quail turkey pigeon finch sparrow zebrafinch lizard snake turtle salamander newt axolotl worm beetle beetles aphid aphids locust cricket wasp spider mite mites tick ticks snail slug clam oyster mussel shrimp crab lobster squid octopus coral sponge jellyfish starfish urchin fern moss liverwort lichen seaweed kelp tree trees shrub herb weed bush vine lily rose daisy orchid tulip palm cactus line strain'.split(' ')));
  const OPEN = /^(cf|aff)\.$/;
  /* an author citation after the name ("Linnaeus, 1758", "(Linnaeus, 1758)", "L."): plain, and left out of the shortened form;
     a strain or line has none of these marks and is kept */
  const AUTHOR = /^\(?[A-Z][A-Za-z'-]*\.?(?:,? (?:&|and|et|ex) [A-Z][A-Za-z'-]*\.?)*(?:,? \d{4})?\)?$/;
  const isAuthor = t => AUTHOR.test(t) && (/\d{4}/.test(t) || /\.\)?$/.test(t));

  /* the parts of a name: { parts: [{ text, italic, tight, author }], genus, epithet, latin }. tight: no space after it (the
     hybrid sign joined to an epithet, "×aestivum") */
  function parse(name) {
    const s = clean(name), w = s ? s.split(' ') : [], plain = { parts: s ? [{ text: s, italic: false }] : [], genus: '', latin: false };
    if (!w.length) return plain;
    const out = [];
    let i = 0;
    if (HYB.test(w[0]) && w.length > 1) { out.push({ text: '×', italic: false }); i = 1; }   /* a hybrid genus: "× Triticosecale" (ICN H.3) */
    const g = w[i];
    /* a common word as the first word ("Tilapia", "Fruit fly") is a common name, unless a Latin epithet follows it ("Tilapia zillii"; round 3, 5 Dec 2026) */
    const latinNext = EPITHET.test(w[i + 1] || '') && !NOUN.has(w[i + 1]) && !RANK.test(w[i + 1]);
    if (!g || !(GENUS.test(g) || SHORT.test(g)) || (COMMON.has(g.toLowerCase()) && !latinNext)) return plain;
    out.push({ text: g, italic: true }); i++;
    let epithet = false;
    /* an epithet: Latin, lower case, never an English noun; "×aestivum" or "× aestivum" for a hybrid species */
    const take = () => {
      if (i < w.length && HYB.test(w[i]) && EPITHET.test(w[i + 1] || '') && !NOUN.has(w[i + 1])) { out.push({ text: w[i], italic: false });   /* the sign as typed, with its spaces */ out.push({ text: w[i + 1], italic: true }); i += 2; return true; }
      const m = i < w.length ? /^×([a-z][a-z-]+)$/.exec(w[i]) : null;
      if (m) { out.push({ text: '×', italic: false, tight: true }); out.push({ text: m[1], italic: true }); i++; return true; }
      if (i < w.length && EPITHET.test(w[i]) && !RANK.test(w[i]) && !NOUN.has(w[i])) { out.push({ text: w[i], italic: true }); i++; return true; }
      return false;
    };
    if (i < w.length && EPITHET.test(w[i]) && NOUN.has(w[i])) return plain;   /* "Laboratory mouse" */
    if (i < w.length && OPEN.test(w[i])) { out.push({ text: w[i], italic: false }); i++; epithet = take(); }   /* "Bacillus cf. subtilis" */
    else epithet = take();
    if (epithet && take()) { /* a zoological trinomial: "Mus musculus domesticus", "Homo sapiens sapiens" */ }
    /* a hybrid of two Latin names written with a plain x: "Mus musculus musculus x castaneus", "Populus tremula x alba", "Mus musculus x Mus spretus";
       the x roman, both sides italic. A cross of strains ("C57BL/6J x DBA/2J") is not Latin and stays roman (round 3, 5 Dec 2026) */
    while (epithet && i + 1 < w.length && HYB.test(w[i])) {
      const a = w[i + 1], b = w[i + 2] || '';
      if (EPITHET.test(a) && !NOUN.has(a) && !RANK.test(a)) { out.push({ text: w[i], italic: false }); out.push({ text: a, italic: true }); i += 2; }
      else if (GENUS.test(a) && !COMMON.has(a.toLowerCase()) && EPITHET.test(b) && !NOUN.has(b) && !RANK.test(b)) { out.push({ text: w[i], italic: false }); out.push({ text: a, italic: true }); out.push({ text: b, italic: true }); i += 3; }
      else break;
    }
    if (!epithet && i < w.length && !RANK.test(w[i]) && !/^['‘’"“]/.test(w[i])) {
      /* a capitalised first word and then neither an epithet, a rank word nor a cultivar in quotes: a strain may follow a genus ("Arabidopsis Col-0"), anything else is a common name ("Fruit Fly") */
      if (!/[0-9/()-]|[A-Z].*[A-Z]/.test(w.slice(i).join(' '))) return plain;
    }
    if (SHORT.test(g) && !epithet) return plain;   /* "E." alone is no name */
    /* rank words and their epithets ("var. capitata"); then whatever is left: a cultivar in quotes ("Rosa 'Peace'"), a strain or line, an author, all plain */
    while (i < w.length && RANK.test(w[i])) {
      out.push({ text: w[i], italic: false }); i++;
      if (epithet && !take()) break;
    }
    if (i < w.length) { const rest = w.slice(i).join(' '); out.push({ text: rest, italic: false, author: isAuthor(rest) }); }
    return { parts: out, genus: g, epithet, latin: true };
  }
  /* parts to runs: a space between parts unless the one before is tight; neighbours of the same kind joined */
  const join = parts => parts.reduce((a, p, k) => {
    const gap = k > 0 && !parts[k - 1].tight ? ' ' : '', last = a[a.length - 1];
    if (last && last.italic === p.italic) last.text += gap + p.text;
    else if (last && p.italic) { last.text += gap; a.push({ text: p.text, italic: true }); }
    else a.push({ text: gap + p.text, italic: !!p.italic });
    return a;
  }, []);
  const runs = name => join(parse(name).parts.map(p => Object.assign({}, p)));
  const isLatin = name => parse(name).latin === true;
  /* the shortened form: the genus's initial, the rest as in full, without an author citation ("M. musculus") */
  const short = p => (p.latin && p.epithet && GENUS.test(p.genus) && p.parts[0].text === p.genus
    ? join([{ text: p.genus[0] + '.', italic: true }].concat(p.parts.slice(1).filter(x => !x.author).map(x => Object.assign({}, x)))) : null);
  /* one unit: the names it may hold (to see clashes of initials), then each name said in turn */
  function unit(names) {
    const all = [...new Set((names || []).map(clean).filter(Boolean))].map(parse).filter(p => p.latin);
    const key = p => p.parts.filter(x => x.italic).slice(0, 2).map(x => x.text).join(' ');
    const clash = p => all.some(q => key(q) !== key(p) && q.genus[0] === p.genus[0]);
    const seen = new Set();
    return {
      say(name) {
        const p = parse(name);
        if (!p.latin) return runs(name);
        const k = key(p), s = seen.has(k) && !clash(p) ? short(p) : null;
        seen.add(k);
        return s || runs(name);
      },
    };
  }
  /* a unit's runs (strings and { text, italic } or { italic: 'text' }): each italic run that is one of `names` said by the rule */
  function apply(list, names, one) {
    const u = one || unit(names), want = new Set((names || []).map(clean).filter(Boolean));
    const out = [];
    for (const r of Array.isArray(list) ? list : [list]) {
      const t = r && typeof r === 'object' ? (r.text != null ? String(r.text) : typeof r.italic === 'string' ? r.italic : null) : null;
      const it = r && typeof r === 'object' && (r.italic === true || typeof r.italic === 'string');
      if (it && t !== null && want.has(clean(t))) { const extra = Object.assign({}, r); delete extra.text; delete extra.italic; for (const x of u.say(t)) out.push(Object.assign({}, extra, { text: x.text }, x.italic ? { italic: true } : {})); }
      else out.push(r);
    }
    return out;
  }
  const api = Object.freeze({ runs, isLatin, unit, apply, parse });
  root.TallySpecies = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
