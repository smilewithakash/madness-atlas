/*
 * Madness Atlas recommendation engine.
 * Pure functions over window.ATLAS (data/game-data.js); also loadable in Node for testing.
 *
 * Score per eligible item = blend of
 *   1. evidence  - how often published clears for this hero built it, weighted toward runs
 *                  near the chosen difficulty, runs that took the chosen souvenir, and runs
 *                  with high boss damage;
 *   2. fit       - how well the item's role and stats match the souvenir's effect, the hero's
 *                  recommended paths (or a chosen focus) and the difficulty's pressures.
 * Evidence gets more weight the more matching runs exist.
 */
(function (root) {
  'use strict';

  const DIMS = ['attack', 'spell', 'survival', 'support', 'cooldown', 'mobility', 'mana'];

  const DIFFICULTIES = [
    { n: 1, name: 'Clown', rule: 'Cooldowns and Shrine HP fully refresh between rooms.' },
    { n: 2, name: 'Joker', rule: 'Cooldowns no longer refresh between encounters; Shrines no longer restore to full.' },
    { n: 3, name: 'Jester', rule: 'Eldritch augments (stat penalties) appear on door prizes, Crumpy souvenirs and shop augments.' },
    { n: 4, name: 'Harlequin', rule: 'Cogliacci gains Encore Phase 2; boss magic resistance scales higher (+3%/level Automaton, +6%/level final boss).' },
    { n: 5, name: 'Puppet King', rule: 'More Eldritch enemy spawns and elite modifiers. Clearing it unlocks Insanity.' },
  ];
  const LIFE_COST = [500, 600, 700, 800, 800, 800];

  function difficultyName(d) {
    return d <= 5 ? DIFFICULTIES[d - 1].name : `Insanity ${d - 5}`;
  }

  function difficultyInfo(d) {
    const steps = d - 1;
    const rules = DIFFICULTIES.filter(x => x.n <= Math.min(d, 5)).map(x => ({ tier: x.name, rule: x.rule }));
    if (d >= 6) rules.push({ tier: 'Insanity', rule: 'Endless climb; enemies and bosses keep scaling each level. Opens Rubick\'s portal to the hidden boss Aghanim.' });
    const tips = [];
    if (d === 1) tips.push('Cooldowns reset every room, so big-cooldown ultimates and burst items are at their strongest.');
    if (d >= 2) tips.push('No cooldown refresh: cooldown reduction and mana regen gain value (Spell Prism, Octarine Core, Quickening Charm).');
    if (d >= 3) tips.push('Eldritch augments trade stats for power; keep a defensive slot because max-HP penalties stack.');
    if (d >= 4) tips.push('Bosses gain magic resistance per level: physical/pure damage and armor reduction hold up better on bosses.');
    if (d >= 5) tips.push('Elite modifiers and more Eldritch spawns: plan one survival item (Satanic, Black King Bar, Arcanist\'s Armor) before luxury damage.');
    if (d >= 6) tips.push('Insanity scales without end: prioritise sustain and boss damage over wave-clear.');
    return {
      name: difficultyName(d),
      enemyHp: Math.round(steps * 9), enemyDmg: Math.round(steps * 6),
      lifeCost: LIFE_COST[Math.min(d, 6) - 1],
      rules, tips,
    };
  }

  // ---------- item and profile vectors ----------
  const ROLE_VEC = {
    weapon: { attack: 1 }, caster: { spell: 1, mana: 0.3 }, spell: { spell: 1, mana: 0.3 },
    defense: { survival: 1 }, support: { support: 1, survival: 0.3 }, mobility: { mobility: 1 },
    utility: { attack: 0.3, spell: 0.3, survival: 0.3, cooldown: 0.3 },
  };
  const STAT_RULES = [
    [/attack speed|critical|attack damage|\bdamage\b(?! (reduction|block))|agility|cleave|true strike|bash|evasion/i, 'attack', 0.5],
    [/spell amp|spell damage|intelligence|magic damage|magical damage/i, 'spell', 0.5],
    [/cooldown/i, 'cooldown', 0.9],
    [/mana/i, 'mana', 0.5],
    [/health|armor|magic resistance|lifesteal|status resistance|strength|barrier|heal/i, 'survival', 0.45],
    [/movement|blink|teleport|dash|charge/i, 'mobility', 0.45],
    [/aura|allies|ally|team/i, 'support', 0.5],
  ];

  function addVec(v, add, k = 1) { for (const d in add) v[d] = (v[d] || 0) + add[d] * k; return v; }
  function norm(v) {
    let s = 0; for (const d of DIMS) s += (v[d] || 0) ** 2; s = Math.sqrt(s) || 1;
    const o = {}; for (const d of DIMS) o[d] = (v[d] || 0) / s; return o;
  }
  function dot(a, b) { let s = 0; for (const d of DIMS) s += (a[d] || 0) * (b[d] || 0); return s; }

  const itemVecCache = new Map();
  function itemVector(it) {
    if (itemVecCache.has(it.slug)) return itemVecCache.get(it.slug);
    const v = addVec({}, ROLE_VEC[it.role] || {}, 1);
    const text = [it.summary, ...(it.stats || []), ...(it.effects || []).map(e => e.text)].join(' ');
    for (const [re, dim, w] of STAT_RULES) if (re.test(text)) v[dim] = (v[dim] || 0) + w;
    const n = norm(v);
    itemVecCache.set(it.slug, n);
    return n;
  }

  const PATH_VEC = {
    attack: { attack: 1 }, spells: { spell: 1, cooldown: 0.6, mana: 0.3 },
    survival: { survival: 1 }, resources: { support: 0.6, cooldown: 0.4, mana: 0.4 },
  };
  const FOCUS_VEC = {
    attack: { attack: 1, survival: 0.25 },
    spell: { spell: 1, cooldown: 0.7, mana: 0.35 },
    survival: { survival: 1, attack: 0.2, spell: 0.2 },
    support: { support: 1, cooldown: 0.5, survival: 0.4, mana: 0.3 },
  };
  const TAG_VEC = {
    Attack: { attack: 1 }, Spell: { spell: 1, cooldown: 0.3 }, Cooldown: { cooldown: 1 },
    Survival: { survival: 1 }, Heal: { support: 0.6, survival: 0.4 }, Support: { support: 1 },
    Lifesteal: { survival: 0.6, attack: 0.4 }, Mobility: { mobility: 1 }, Summon: { spell: 0.4, support: 0.3, attack: 0.3 },
    Damage: { attack: 0.4, spell: 0.4 }, Area: { spell: 0.3, attack: 0.3 }, Control: { spell: 0.3, cooldown: 0.4 },
    Active: { cooldown: 0.6, mana: 0.3 }, Ultimate: { cooldown: 0.6, spell: 0.3 }, Stats: { survival: 0.3, attack: 0.3, spell: 0.3 },
    Counter: { survival: 0.6, attack: 0.3 }, Slow: { spell: 0.3 }, Economy: {}, Scaling: {}, Transform: { attack: 0.3, survival: 0.3 },
    Combat: { attack: 0.4, survival: 0.3 },
  };
  const SV_TEXT_RULES = [
    [/\battacks?\b|attack speed|crit/i, { attack: 0.5 }],
    [/strength/i, { survival: 0.4, attack: 0.2 }],
    [/agility/i, { attack: 0.5 }],
    [/intelligence|spell amp|magic(al)? damage/i, { spell: 0.5 }],
    [/cooldown|recast|charges?/i, { cooldown: 0.5 }],
    [/mana/i, { mana: 0.5 }],
    [/max(imum)? health|barrier|armor|heal/i, { survival: 0.4 }],
    [/allies|ally|aura/i, { support: 0.4 }],
  ];

  function heroVector(hero, focus) {
    if (focus && FOCUS_VEC[focus]) return addVec({}, FOCUS_VEC[focus]);
    const v = {};
    const w = [1, 0.65, 0.45];
    hero.paths.filter(p => p !== 'power').forEach((p, i) => addVec(v, PATH_VEC[p] || {}, w[i] ?? 0.3));
    if (hero.paths.includes('power')) {
      // "power" = raw damage: lean on whichever damage path the hero already has
      if (hero.paths.includes('attack')) addVec(v, { attack: 0.5 });
      else addVec(v, { spell: 0.5 });
    }
    return v;
  }

  function souvenirVector(sv) {
    if (!sv) return {};
    const v = {};
    for (const t of sv.tags) addVec(v, TAG_VEC[t] || {}, t === sv.category ? 1 : 0.6);
    for (const [re, add] of SV_TEXT_RULES) if (re.test(sv.text)) addVec(v, add);
    return v;
  }

  function difficultyVector(d) {
    const v = {};
    if (d >= 2) addVec(v, { cooldown: 0.35, mana: 0.2 });
    if (d >= 3) addVec(v, { survival: 0.3 });
    if (d >= 4) addVec(v, { attack: 0.15 });
    if (d >= 5) addVec(v, { survival: 0.35 });
    if (d >= 6) addVec(v, { survival: Math.min(1, 0.08 * (d - 5)) });
    return v;
  }

  // ---------- helpers ----------
  const BOOTS = /boots|treads|greaves|sabatons|slippers/i;
  const family = name => name.replace(/\s\d+$/, '').replace(/^(Swift|Arcane|Overwhelming) Blink$/, 'Blink');

  function makeIndex(A) {
    if (A._idx) return A._idx;
    const item = Object.fromEntries(A.items.map(i => [i.slug, i]));
    const itemByName = Object.fromEntries(A.items.map(i => [i.name, i]));
    const hero = Object.fromEntries(A.heroes.map(h => [h.id, h]));
    const sv = Object.fromEntries(A.souvenirs.map(s => [s.slug, s]));
    const builds = A.builds.map(r => ({ hero: r[0], diff: r[1], gear: r[2], souvenirs: r[3], dmg: r[4], boss: r[5], deaths: r[6], id: r[7], title: r[8] }));
    const byHero = {};
    for (const b of builds) (byHero[b.hero] ||= []).push(b);
    // boss-damage percentile within hero
    for (const list of Object.values(byHero)) {
      const sorted = list.map(b => b.boss).sort((a, b) => a - b);
      for (const b of list) b.pct = list.length > 1 ? sorted.indexOf(b.boss) / (list.length - 1) : 0.5;
    }
    return (A._idx = { item, itemByName, hero, sv, builds, byHero });
  }

  function souvenirsForHero(A, heroId) {
    const X = makeIndex(A);
    const runs = X.byHero[heroId] || [];
    const count = {};
    for (const b of runs) for (const s of b.souvenirs) count[s] = (count[s] || 0) + 1;
    return A.souvenirs
      .filter(s => s.only === heroId || s.main.includes(heroId) || s.flex.includes(heroId))
      .map(s => ({ ...s, exclusive: s.only === heroId, picks: count[s.slug] || 0 }))
      .sort((a, b) => (b.exclusive - a.exclusive) || (b.picks - a.picks) || a.name.localeCompare(b.name));
  }

  function runWeight(b, d, svSlug) {
    const gap = b.diff - d;
    let w = gap >= 0 ? 1 / (1 + 0.12 * gap) : 1 / (1 + 0.7 * -gap);
    if (svSlug) w *= b.souvenirs.includes(svSlug) ? 3 : 1;
    w *= 0.75 + 0.5 * b.pct;
    return w;
  }

  // ---------- main ----------
  function recommend(A, { heroId, souvenir, difficulty = 1, focus = 'auto', owned = [] }) {
    const X = makeIndex(A);
    const hero = X.hero[heroId];
    if (!hero) throw new Error('Unknown hero ' + heroId);
    const sv = souvenir ? X.sv[souvenir] : null;
    const d = Math.max(1, difficulty | 0);

    const profileRaw = addVec(addVec(addVec({}, heroVector(hero, focus === 'auto' ? null : focus)), souvenirVector(sv), 0.8), difficultyVector(d));
    const profile = norm(profileRaw);

    // evidence
    const runs = X.byHero[heroId] || [];
    let wSum = 0, w2Sum = 0;
    const use = {};
    const svRuns = sv ? runs.filter(b => b.souvenirs.includes(sv.slug)) : [];
    const svUse = {};
    for (const b of runs) {
      const w = runWeight(b, d, sv && sv.slug);
      wSum += w; w2Sum += w * w;
      for (const g of new Set(b.gear)) use[g] = (use[g] || 0) + w;
    }
    for (const b of svRuns) for (const g of new Set(b.gear)) svUse[g] = (svUse[g] || 0) + 1;
    const nEff = wSum ? (wSum * wSum) / w2Sum : 0;
    const alpha = Math.min(0.65, (nEff / 12) * 0.65); // evidence weight
    const nearRuns = runs.filter(b => Math.abs(b.diff - d) <= 1 || (d >= 5 && b.diff >= 5));
    const ownedSet = new Set(owned);

    // researched guide build (data/expert-builds.js): purchase order, souvenir/difficulty variants, traps
    const guide = expertGuide(A, heroId, sv && sv.slug, d);
    const guideIdx = {};
    if (guide) guide.order.forEach((slug, i) => { guideIdx[slug] = i; });
    const guideW = guide ? ({ high: 0.6, medium: 0.45, low: 0.25 }[guide.confidence] || 0.3) : 0;
    const avoidSet = new Set(guide ? guide.avoid : []);

    const eligible = A.items.filter(i => i.heroes.length === 0 || i.heroes.includes(heroId));
    const maxUse = Math.max(1e-9, ...eligible.map(i => use[i.slug] || 0));

    const scored = eligible.map(it => {
      const usage = wSum ? (use[it.slug] || 0) / wSum : 0;
      const fit = Math.max(0, dot(itemVector(it), profile));
      let score = alpha * ((use[it.slug] || 0) / maxUse) + (1 - alpha) * fit;
      const reasons = [];
      if (usage > 0.04) {
        const raw = runs.filter(b => b.gear.includes(it.slug)).length;
        reasons.push({ kind: 'data', text: `Built in ${raw} of ${runs.length} published ${hero.name} clears (${Math.round(usage * 100)}% weighted toward ${difficultyName(d)}${sv ? ' and ' + sv.name : ''}).` });
      }
      if (sv && svRuns.length && svUse[it.slug]) {
        reasons.push({ kind: 'souvenir', text: `${svUse[it.slug]} of ${svRuns.length} clears that took ${sv.name} built it.` });
      }
      const iv = itemVector(it);
      const svv = norm(souvenirVector(sv));
      if (sv && dot(iv, svv) > 0.55) reasons.push({ kind: 'fit', text: `Stats line up with ${sv.name} (${sv.tags.slice(0, 2).join(', ')}).` });
      if (d >= 5 && iv.survival > 0.6) { score += 0.04; reasons.push({ kind: 'diff', text: `Survival matters at ${difficultyName(d)}.` }); }
      if (d >= 2 && iv.cooldown > 0.5) reasons.push({ kind: 'diff', text: 'Cooldown reduction: cooldowns stop refreshing from Joker up.' });
      if (guide && it.slug in guideIdx) {
        const gi = guideIdx[it.slug];
        score += guideW * (1 - gi * 0.04);
        reasons.unshift({ kind: 'guide', text: guide.why[it.slug] || `Core item in the researched ${hero.name} build (bought #${gi + 1}).` });
      }
      if (avoidSet.has(it.slug)) { score *= 0.4; reasons.push({ kind: 'avoid', text: guide.avoidWhy[it.slug] || 'Researched builds call this a trap for this hero.' }); }
      if (it.antique && it.priority) score += it.priority === 'S' ? 0.05 : it.priority === 'A' ? 0.025 : 0;
      if (it.cost && it.cost < 1500 && usage < 0.2) score *= 0.55; // cheap items rarely deserve a final slot
      // owned components push their upgrades up
      const partsOwned = Math.max(0, ...it.recipes.map(r => r.parts.filter(p => ownedSet.has(p)).length));
      if (partsOwned) { score += 0.08 * partsOwned; reasons.push({ kind: 'owned', text: `You already own ${partsOwned} component${partsOwned > 1 ? 's' : ''}.` }); }
      return { item: it, score, usage, fit, reasons, isBoots: BOOTS.test(it.name) };
    }).sort((a, b) => b.score - a.score);

    // ---- assemble 6 slots
    const picks = [];
    const usedFamilies = new Set();
    const blocked = new Set(ownedSet);
    const takeable = s => !blocked.has(s.item.name) && !usedFamilies.has(family(s.item.name)) && s.item.tier !== 'component';
    const take = s => {
      picks.push(s);
      usedFamilies.add(family(s.item.name));
      // block components of this item and items it builds from / into each other
      for (const r of s.item.recipes) for (const p of r.parts) blocked.add(p);
      for (const u of s.item.upgradesInto) blocked.add(u);
    };
    // earliest boots in the guide's order (a later guide boots item is its upgrade, e.g. Phase Boots -> Sabatons)
    const guideBoots = guide && scored.filter(s => s.isBoots && s.item.slug in guideIdx && takeable(s)).sort((a, b) => guideIdx[a.item.slug] - guideIdx[b.item.slug])[0];
    // a researched build without boots in its six items is respected (boots are bought early and sold or kept outside the six)
    const guideHasBoots = guide && guide.order.some(slug => BOOTS.test((X.item[slug] || {}).name || ''));
    const boots = guideBoots || (guide && !guideHasBoots ? null : scored.find(s => s.isBoots && takeable(s)));
    if (boots) take(boots);
    // researched items first, in purchase order; then the best-scoring rest
    const queue = guide ? [...guide.order.map(slug => scored.find(s => s.item.slug === slug)).filter(Boolean), ...scored] : scored;
    // researched upgrade paths: an early guide item that a later guide item is built from stays as a stepping stone
    const bootUpgrade = s => guide && s.item.slug in guideIdx && !usedFamilies.has(family(s.item.name)) && (!s.isBoots || boots)
      && picks.some(p => p.item.slug in guideIdx && guideIdx[p.item.slug] < guideIdx[s.item.slug] && s.item.recipes.some(r => r.parts.includes(p.item.name)));
    for (const s of queue) {
      if (picks.length >= 6) break;
      if (picks.includes(s)) continue;
      if (bootUpgrade(s)) { picks.push(s); usedFamilies.add(family(s.item.name)); continue; }
      if (s.isBoots || !takeable(s)) continue;
      // don't pick an item if a better pick already builds from it
      if (picks.some(p => p.item.recipes.some(r => r.parts.includes(s.item.name)))) continue;
      take(s);
    }

    // purchase phases. With a researched guide: follow its purchase order (items outside it go after).
    if (guide) {
      const pos = p => (p.item.slug in guideIdx ? guideIdx[p.item.slug] : p.isBoots ? -1 : 100 + (1 - p.score));
      const ordered = picks.slice().sort((a, b) => pos(a) - pos(b));
      const phasesG = [
        { name: 'Early', note: guide.early || 'First purchases, in order.', items: ordered.slice(0, 2) },
        { name: 'Core', note: 'Buy these next, in this order.', items: ordered.slice(2, 4) },
        { name: 'Late', note: guide.late || 'Finish the build; swap for a situational pick if needed.', items: ordered.slice(4) },
      ];
      return finish(phasesG);
    }
    const nonBoots = picks.filter(p => !p.isBoots);
    const early = nonBoots.filter(p => p.item.cost <= 3800).sort((a, b) => a.item.cost - b.item.cost).slice(0, 1);
    const rest = nonBoots.filter(p => !early.includes(p)).sort((a, b) => b.score - a.score);
    const firstCore = rest[0];
    return finish([
      {
        name: 'Early',
        note: early.length ? 'Boots and the most affordable key item first.'
          : firstCore ? `Boots, then start ${firstCore.item.name} with ${firstCore.item.recipes[0]?.parts[0] || 'its components'}.` : 'Boots first.',
        items: [boots, ...early].filter(Boolean),
      },
      { name: 'Core', note: 'Highest-impact items for this setup.', items: rest.slice(0, 2) },
      { name: 'Late', note: 'Finish the build; swap for a situational pick if needed.', items: rest.slice(2) },
    ]);

    function finish(phases) {

    const pickSet = new Set(picks.map(p => p.item.slug));
    const altFams = new Set(usedFamilies);
    const alternatives = scored.filter(s => {
      if (pickSet.has(s.item.slug) || blocked.has(s.item.name) || s.item.cost < 1500) return false;
      const f = family(s.item.name);
      if (altFams.has(f)) return false;
      altFams.add(f); return true;
    }).slice(0, 6);
    const text = it => [it.summary, ...(it.stats || []), ...(it.effects || []).map(e => e.text)].join(' ');
    const hits = (it, res) => res.filter(re => re.test(text(it))).length;
    const SURVIVE = [/lifesteal/i, /armor/i, /magic resistance/i, /\+\d+ (max )?health\b/i, /barrier|damage block|absorb/i, /status resistance|debuff immun|spell immun/i, /evasion/i];
    const COOLDOWN = [/cooldown reduction|reduces? (ability and item |ability |item )?cooldowns?/i, /refresh|resets? (the )?cooldown/i];
    const pickBy = (test, minCost = 2000) => {
      const fams = new Set();
      return scored.filter(s => {
        if (pickSet.has(s.item.slug) || blocked.has(s.item.name) || s.item.cost < minCost || !test(s)) return false;
        const f = family(s.item.name);
        if (fams.has(f)) return false;
        fams.add(f); return true;
      }).slice(0, 3);
    };
    const tanky = s => ['defense', 'support'].includes(s.item.role) ? hits(s.item, SURVIVE) >= 1 : hits(s.item, SURVIVE) >= 3;
    const situational = [
      { when: 'Dying too often', items: pickBy(tanky) },
      { when: 'Cooldowns feel long', items: pickBy(s => hits(s.item, COOLDOWN) >= 1) },
      { when: 'Boss fights too slow', items: pickBy(s => itemVector(s.item)[profile.spell > profile.attack ? 'spell' : 'attack'] > 0.6, 3500) },
    ];

    // souvenir companions: co-picked with the chosen souvenir in this hero's runs
    const companions = {};
    const base = sv && svRuns.length ? svRuns : runs;
    for (const b of base) for (const s of b.souvenirs) if (!sv || s !== sv.slug) companions[s] = (companions[s] || 0) + runWeight(b, d, null);
    const companionList = Object.entries(companions).sort((a, b) => b[1] - a[1]).slice(0, 6)
      .map(([slug, w]) => ({ souvenir: X.sv[slug], runs: base.filter(b => b.souvenirs.includes(slug)).length })).filter(c => c.souvenir);

    const refRuns = runs.slice().sort((a, b) => runWeight(b, d, sv && sv.slug) * (1 + b.pct) - runWeight(a, d, sv && sv.slug) * (1 + a.pct)).slice(0, 6);

    const confidence = nEff >= 10 ? 'high' : nEff >= 4 ? 'medium' : 'low';
    return {
      hero, souvenir: sv, difficulty: difficultyInfo(d), profile,
      picks, phases, alternatives, situational, companions: companionList, refRuns,
      evidence: { runs: runs.length, near: nearRuns.length, withSouvenir: svRuns.length, nEff: Math.round(nEff * 10) / 10, confidence, alpha },
      totalCost: picks.reduce((s, p) => s + (p.item.cost || 0), 0),
      guide: guide ? { confidence: guide.confidence, notes: guide.notes, difficultyNote: guide.difficultyNote, variant: guide.variant, avoid: guide.avoid } : null,
    };
    }
  }

  // Normalised researched build for hero / souvenir / difficulty, or null.
  function expertGuide(A, heroId, svSlug, d) {
    const g = A.expert && A.expert[heroId];
    if (!g || !g.order || !g.order.length) return null;
    let order = g.order.slice();
    let variant = null;
    const why = { ...(g.why || {}) };
    const apply = v => {
      if (v.order && v.order.length) order = v.order.slice();
      for (const [out, inn] of v.swaps || []) {
        const i = order.indexOf(out);
        if (i >= 0 && inn) order[i] = inn; else if (inn && !order.includes(inn)) order.push(inn);
      }
      Object.assign(why, v.why || {});
    };
    if (svSlug && g.variants && g.variants[svSlug]) { variant = g.variants[svSlug]; apply(variant); }
    let difficultyNote = null;
    if (d >= 6 && g.high) { apply(g.high); difficultyNote = g.high.note || null; }
    else if (d <= 2 && g.low) { apply(g.low); difficultyNote = g.low.note || null; }
    return { order, why, avoid: g.avoid || [], avoidWhy: g.avoidWhy || {}, early: g.early || '', late: g.late || '',
      confidence: g.confidence || 'low', notes: g.notes || '', difficultyNote, variant: variant ? variant.note || null : null };
  }

  const api = { recommend, souvenirsForHero, difficultyInfo, difficultyName, itemVector, makeIndex, DIFFICULTIES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.AtlasEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
