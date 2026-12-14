/* Madness Atlas UI. Data: window.ATLAS (data/game-data.js). Logic: window.AtlasEngine (engine.js). */
(function () {
  'use strict';
  const A = window.ATLAS;
  const E = window.AtlasEngine;
  const X = E.makeIndex(A);
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const gold = n => (n || n === 0) ? Number(n).toLocaleString('en-US') : '—';

  // ---------- lookups ----------
  const matByName = {};
  for (const [slug, m] of Object.entries(A.mats)) matByName[m.name] = { ...m, slug };
  const itemByName = X.itemByName;
  const lookupName = name => itemByName[name] || matByName[name] || null;
  const slugToName = slug => X.item[slug]?.name || A.mats[slug.replace(/^c:/, '')]?.name || slug.replace(/^c:/, '');

  function icon(name, cls = '') {
    const it = lookupName(name);
    const src = it?.icon;
    const label = esc(name);
    if (!src) return `<span class="icon-fallback ${cls}" title="${label}">${label}</span>`;
    return `<img class="${cls}" src="${esc(src)}" alt="" title="${label}" loading="lazy" onerror="this.outerHTML='<span class=&quot;icon-fallback&quot; title=&quot;${label}&quot;>${label}</span>'">`;
  }
  function svIcon(s) {
    return `<img src="${esc(s.icon)}" alt="" loading="lazy">`;
  }

  // ---------- state ----------
  const defaults = { hero: 'muerta', sv: '', diff: 1, insanity: 1, focus: 'auto', bag: [] };
  let state = { ...defaults };
  try { state = { ...state, ...JSON.parse(localStorage.getItem('madness-atlas') || '{}') }; } catch { /* ignore */ }
  readHash();
  if (!X.hero[state.hero]) state.hero = defaults.hero;

  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.get('h')) state.hero = p.get('h');
    if (p.has('s')) state.sv = p.get('s');
    if (p.get('d')) {
      const d = Math.max(1, parseInt(p.get('d'), 10) || 1);
      state.diff = Math.min(d, 6); state.insanity = d > 5 ? d - 5 : state.insanity;
    }
    if (p.get('f')) state.focus = p.get('f');
  }
  const difficulty = () => state.diff >= 6 ? 5 + Math.max(1, state.insanity | 0) : state.diff;
  function save() {
    localStorage.setItem('madness-atlas', JSON.stringify(state));
    const p = new URLSearchParams({ h: state.hero, s: state.sv || '', d: difficulty(), f: state.focus });
    history.replaceState(null, '', '#' + p.toString());
  }

  // ---------- setup: heroes ----------
  function renderHeroes() {
    const q = $('heroSearch').value.trim().toLowerCase();
    $('heroGrid').innerHTML = A.heroes
      .slice().sort((a, b) => a.name.localeCompare(b.name))
      .filter(h => !q || h.name.toLowerCase().includes(q) || h.role.toLowerCase().includes(q))
      .map(h => `<button class="hero-tile" role="option" data-hero="${h.id}" aria-selected="${h.id === state.hero}" title="${esc(h.name)} · ${esc(h.role)}">
        <img src="${esc(h.portrait)}" alt="" loading="lazy"><span>${esc(h.name)}</span></button>`).join('');
  }
  $('heroGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-hero]'); if (!b) return;
    if (state.hero !== b.dataset.hero) { state.hero = b.dataset.hero; state.sv = ''; }
    renderHeroes(); renderSouvenirs(); update();
  });
  $('heroSearch').addEventListener('input', renderHeroes);

  // ---------- setup: souvenirs ----------
  function renderSouvenirs() {
    const q = $('svSearch').value.trim().toLowerCase();
    const list = E.souvenirsForHero(A, state.hero);
    if (state.sv && !list.some(s => s.slug === state.sv)) state.sv = '';
    const rows = list.filter(s => !q || (s.name + ' ' + s.text + ' ' + s.tags.join(' ')).toLowerCase().includes(q));
    $('svList').innerHTML =
      `<button class="sv-opt" role="option" data-sv="" aria-selected="${!state.sv}">
        <span class="icon-fallback" style="width:40px;height:40px">?</span>
        <span><span class="name">Not chosen yet</span><span class="sub">Recommend from hero and difficulty only</span></span><span></span></button>` +
      rows.map(s => `<button class="sv-opt" role="option" data-sv="${s.slug}" aria-selected="${s.slug === state.sv}" title="${esc(s.text)}">
        ${svIcon(s)}
        <span><span class="name">${esc(s.name)}<span class="badge ${s.exclusive ? 'ex' : 'sh'}">${s.exclusive ? 'Exclusive' : 'Shared'}</span></span>
        <span class="sub">${esc(s.tags.join(' · '))} — ${esc(s.summary)}</span></span>
        <span class="picks" title="Published clears for this hero that used it">${s.picks || ''}</span></button>`).join('');
  }
  $('svList').addEventListener('click', e => {
    const b = e.target.closest('[data-sv]'); if (!b) return;
    state.sv = b.dataset.sv; renderSouvenirs(); update();
  });
  $('svSearch').addEventListener('input', renderSouvenirs);

  // ---------- setup: difficulty ----------
  function renderDiffButtons() {
    const opts = [...E.DIFFICULTIES.map(d => ({ n: d.n, name: d.name })), { n: 6, name: 'Insanity' }];
    $('diffButtons').innerHTML = opts.map(o => `<button class="diff-btn" role="radio" data-diff="${o.n}" aria-checked="${state.diff === o.n}">
      <small>Tier ${o.n}${o.n === 6 ? '+' : ''}</small><b>${o.name}</b></button>`).join('');
    $('insanityWrap').hidden = state.diff !== 6;
    $('insanityLevel').value = state.insanity;
    $('focus').value = state.focus;
  }
  $('diffButtons').addEventListener('click', e => {
    const b = e.target.closest('[data-diff]'); if (!b) return;
    state.diff = +b.dataset.diff; renderDiffButtons(); update();
  });
  $('insanityLevel').addEventListener('input', e => { state.insanity = Math.max(1, Math.min(30, +e.target.value || 1)); update(); });
  $('focus').addEventListener('change', e => { state.focus = e.target.value; update(); });

  function renderDiffBrief(info) {
    $('diffBrief').innerHTML = `
      <div class="diff-stats">
        <div><b>+${info.enemyHp}%</b><span>enemy HP</span></div>
        <div><b>+${info.enemyDmg}%</b><span>enemy damage</span></div>
        <div><b>${gold(info.lifeCost)}</b><span>gold / extra life</span></div>
      </div>
      <ul>${info.tips.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  }

  // ---------- result ----------
  let last = null;
  function update() {
    save();
    const r = E.recommend(A, { heroId: state.hero, souvenir: state.sv || null, difficulty: difficulty(), focus: state.focus, owned: state.bag });
    last = r;
    renderDiffBrief(r.difficulty);
    renderSummary(r);
    renderPhases(r);
    renderSouvenirPanel(r);
    renderAlternatives(r);
    renderSituational(r);
    renderRuns(r);
    renderAtlas(); renderCodex(); renderBag(); renderMine();
  }

  function renderSummary(r) {
    const ev = r.evidence;
    const confText = { high: 'Strong run data', medium: 'Some run data', low: 'Little run data, leaning on stat fit' }[ev.confidence];
    $('summary').innerHTML = `
      <img class="portrait" src="${esc(r.hero.portrait)}" alt="${esc(r.hero.name)}">
      <div>
        <h2>${esc(r.hero.name)} <small style="font:13px var(--body);color:var(--muted)">${esc(r.hero.role)}</small></h2>
        <p class="line">Starting with <b>${r.souvenir ? esc(r.souvenir.name) : 'any souvenir'}</b> on <b>${esc(r.difficulty.name)}</b>${state.focus !== 'auto' ? ` · focus <b>${esc(state.focus)}</b>` : ''}</p>
        <div class="pills">
          ${r.guide ? `<span class="pill guide ${r.guide.confidence}" title="Purchase order follows researched guides for this hero">Researched build · ${r.guide.confidence} agreement</span>` : ''}
          <span class="pill ${ev.confidence}" title="Effective sample size ${ev.nEff}">${confText}</span>
          <span class="pill">${ev.runs} published ${esc(r.hero.name)} clears</span>
          <span class="pill">${ev.near} near this difficulty</span>
          ${r.souvenir && ev.withSouvenir ? `<span class="pill">${ev.withSouvenir} with ${esc(r.souvenir.name)}</span>` : ''}
        </div>
        ${r.guide && (r.guide.variant || r.guide.difficultyNote) ? `<div class="guide-notes">
          ${r.guide.variant ? `<p><b>With ${esc(r.souvenir.name)}:</b> ${esc(r.guide.variant)}</p>` : ''}
          ${r.guide.difficultyNote ? `<p><b>${esc(r.difficulty.name)}:</b> ${esc(r.guide.difficultyNote)}</p>` : ''}
        </div>` : ''}
      </div>
      <div class="summary-side">
        <div class="gold">${gold(r.totalCost)}</div><small>gold for the six items</small>
        <button id="saveBtn" type="button">Customize &amp; save</button>
        <button id="shareBtn" type="button" class="ghost">Copy build link</button>
      </div>`;
    $('saveBtn').onclick = () => saveCurrentBuild(r);
    $('shareBtn').onclick = () => {
      navigator.clipboard?.writeText(location.href).then(() => toast('Link copied'), () => toast(location.href));
    };
  }

  function pickTile(p) {
    const it = p.item;
    const top = p.reasons[0]?.text || (it.summary || '');
    const pct = Math.round(Math.min(1, p.score) * 100);
    return `<button class="pick" data-item="${esc(it.name)}">
      ${icon(it.name)}
      <span>
        <span class="nm"><span>${esc(it.name)}</span><span class="cost">${gold(it.cost)}</span></span>
        <span class="why">${esc(top)}</span>
        <span class="tagline">${it.antique ? '<span class="antique">Antique</span> · ' : ''}${esc(it.role)}${p.usage ? ` · in ${Math.round(p.usage * 100)}% of weighted runs` : ''}</span>
        <span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
      </span></button>`;
  }

  function renderPhases(r) {
    $('phases').innerHTML = r.phases.map(ph => {
      const cost = ph.items.reduce((s, p) => s + (p.item.cost || 0), 0);
      return `<div class="phase"><h3>${ph.name}<small>${gold(cost)} gold</small></h3><p>${esc(ph.note)}</p>
        ${ph.items.map(pickTile).join('') || '<p class="hint">Nothing extra here.</p>'}</div>`;
    }).join('');
  }

  function renderSouvenirPanel(r) {
    const s = r.souvenir;
    const comps = r.companions.map(c => `<span class="chip" title="${esc(c.souvenir.text)}">${svIcon(c.souvenir)}${esc(c.souvenir.name)} <small>×${c.runs}</small></span>`).join('');
    $('souvenirPanel').innerHTML = s ? `
      <h3>Starting souvenir</h3>
      <div class="sv-feature">${svIcon(s)}
        <div><b>${esc(s.name)}</b> <span class="badge ${s.only ? 'ex' : 'sh'}">${s.only ? 'Exclusive' : 'Shared'}</span>
          <p>${esc(s.text)}${s.cooldown ? ` <span style="color:var(--muted)">Cooldown ${s.cooldown}s.</span>` : ''}</p>
          <div class="chips">${s.tags.map(t => `<span class="pill">${esc(t)}</span>`).join('')}</div>
        </div></div>
      ${s.augments.length ? `<h3 style="margin-top:14px">Its augments</h3><div class="augs">${s.augments.map(a => `<span class="aug"><b>${esc(a.name)}</b> ${esc(a.effect)}</span>`).join('')}</div>` : ''}
      <h3 style="margin-top:14px">Souvenirs to draft next</h3>
      ${comps ? `<div class="chips">${comps}</div><p class="hint">Most often paired with ${esc(s.name)} in ${esc(r.hero.name)} clears.</p>` : '<p class="empty">No published runs pair this souvenir with others yet.</p>'}
    ` : `
      <h3>Souvenirs top players draft</h3>
      ${comps ? `<div class="chips">${comps}</div>` : '<p class="empty">No souvenir data yet for this hero.</p>'}
      <p class="hint">Pick your starting souvenir in step 2 to tailor the items to its effect.</p>`;
  }

  function miniRow(p, extra) {
    return `<button class="mini" data-item="${esc(p.item.name)}">${icon(p.item.name)}
      <span>${esc(p.item.name)}<br><small>${esc(extra || p.reasons[0]?.text || p.item.summary || '')}</small></span>
      <small>${gold(p.item.cost)}</small></button>`;
  }
  function renderAlternatives(r) {
    const traps = (r.guide?.avoid || []).map(s => X.item[s]).filter(Boolean);
    $('altPanel').innerHTML = `<h3>Strong alternatives</h3><div class="mini-list">${r.alternatives.filter(p => !(r.guide?.avoid || []).includes(p.item.slug)).map(p => miniRow(p)).join('') || '<p class="empty">No other eligible items.</p>'}</div>`
      + (traps.length ? `<h3 class="traps-h">Usually a trap here</h3><div class="traps">${traps.map(it => `<button class="trap" data-item="${esc(it.name)}">${icon(it.name)}<span>${esc(it.name)}</span></button>`).join('')}</div>` : '');
  }
  function renderSituational(r) {
    $('situPanel').innerHTML = `<h3>Situational swaps</h3><div class="situ">` + r.situational.map(s =>
      `<h4>${esc(s.when)}</h4><div class="mini-list">${s.items.map(p => miniRow(p, p.item.summary)).join('') || '<p class="empty">Nothing better than the core build.</p>'}</div>`).join('') + `</div>`;
  }
  function renderRuns(r) {
    const rows = r.refRuns.map(b => `<tr>
      <td>${esc(b.title || 'Untitled run')}<br><small style="color:var(--muted)">${esc(E.difficultyName(b.diff))}${b.souvenirs.length ? ' · ' + esc(b.souvenirs.map(s => X.sv[s]?.name).filter(Boolean).join(', ')) : ''}</small></td>
      <td><div class="gear">${b.gear.map(g => icon(slugToName(g))).join('')}</div></td>
      <td class="num">${gold(b.boss)}</td></tr>`).join('');
    $('runsPanel').innerHTML = `<h3>Reference runs</h3>${rows ? `<table class="runs"><thead><tr><th>Run</th><th>Final items</th><th class="num">Boss dmg</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="hint">Closest recorded clears for this setup.</p>` : '<p class="empty">No published runs for this hero yet.</p>'}`;
  }

  // ---------- item dialog ----------
  function tree(name, depth = 0, seen = new Set()) {
    const it = lookupName(name);
    const owned = state.bag.includes(name);
    const cost = it?.cost;
    let routes = [];
    if (itemByName[name]) routes = itemByName[name].recipes.map(r => ({ parts: r.parts, recipe: r.recipe }));
    else if (matByName[name]?.parts?.length) routes = [{ parts: matByName[name].parts.map(s => A.mats[s]?.name || s), recipe: 0 }];
    const node = `<span class="node">${icon(name)}<span class="${owned ? 'owned' : ''}">${esc(name)}${owned ? ' ✓' : ''}</span><span class="c">${gold(cost)}</span></span>`;
    if (depth > 4 || seen.has(name) || !routes.length) return `<li>${node}</li>`;
    const s2 = new Set(seen).add(name);
    const first = routes[0];
    return `<li>${node}<ul>${first.parts.map(p => tree(p, depth + 1, s2)).join('')}${first.recipe ? `<li><span class="node"><span class="c">+ recipe scroll ${gold(first.recipe)}</span></span></li>` : ''}</ul></li>`;
  }
  function openItem(name) {
    const it = itemByName[name] || matByName[name];
    if (!it) return;
    const pick = last && [...last.picks, ...last.alternatives].find(p => p.item.name === name);
    const eligible = it.heroes ? (it.heroes.length ? it.heroes.map(h => X.hero[h]?.name).filter(Boolean) : ['All heroes']) : null;
    const routes = it.recipes || [];
    $('itemDialogBody').innerHTML = `
      <div class="dlg-head">${icon(name)}<div><h3>${esc(name)}</h3><p>${it.antique ? 'Antique · ' : ''}${esc(it.role || 'component')} · ${gold(it.cost)} gold${it.slots ? ` · ${it.slots} augment slots` : ''}</p></div></div>
      ${it.summary ? `<p>${esc(it.summary)}</p>` : ''}
      ${pick?.reasons?.length ? `<h4>Why it is suggested</h4><ul class="reasons">${pick.reasons.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>` : ''}
      ${it.stats?.length ? `<h4>Stats</h4><ul>${it.stats.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      ${it.effects?.length ? `<h4>Effects</h4><ul>${it.effects.map(e => `<li><b>${esc(e.name)}</b> (${esc(e.type)}): ${esc(e.text)}</li>`).join('')}</ul>` : ''}
      ${it.priorityNote ? `<h4>Notes</h4><p>${esc(it.priorityNote)}</p>` : ''}
      <h4>Recipe</h4>
      ${routes.length > 1 ? routes.map((r, i) => `<ul class="tree">${(i ? '<li class="route-or">or</li>' : '')}${r.parts.map(p => tree(p)).join('')}${r.recipe ? `<li><span class="node"><span class="c">+ recipe scroll ${gold(r.recipe)}</span></span></li>` : ''}</ul>`).join('')
        : `<ul class="tree">${tree(name)}</ul>`}
      ${it.upgradesInto?.length ? `<h4>Builds into</h4><p>${it.upgradesInto.map(u => `<a href="#" data-open="${esc(u)}">${esc(u)}</a>`).join(', ')}</p>` : ''}
      ${eligible ? `<h4>Who can get it</h4><p style="font-size:13px;color:var(--muted)">${esc(eligible.join(', '))}</p>` : ''}
      <div class="dlg-actions">
        <button type="button" data-track="${esc(name)}">${state.bag.includes(name) ? 'Owned ✓' : '+ Mark as owned'}</button>
      </div>`;
    if (!$('itemDialog').open) $('itemDialog').showModal();
  }
  document.addEventListener('click', e => {
    const open = e.target.closest('[data-item],[data-open]');
    if (open) { e.preventDefault(); openItem(open.dataset.item || open.dataset.open); return; }
    const tr = e.target.closest('[data-track]');
    if (tr) { addBag(tr.dataset.track); openItem(tr.dataset.track); }
  });

  // ---------- atlas ----------
  ['itemSearch', 'roleFilter', 'eligibleOnly', 'antiqueOnly'].forEach(id => $(id).addEventListener('input', renderAtlas));
  function renderAtlas() {
    const q = $('itemSearch').value.trim().toLowerCase();
    const role = $('roleFilter').value;
    const elig = $('eligibleOnly').checked, ant = $('antiqueOnly').checked;
    const list = A.items.filter(i =>
      (!elig || !i.heroes.length || i.heroes.includes(state.hero)) && (!ant || i.antique) && (!role || i.role === role) &&
      (!q || [i.name, i.summary, ...i.stats, ...i.recipes.flatMap(r => r.parts)].join(' ').toLowerCase().includes(q)))
      .sort((a, b) => (b.antique - a.antique) || a.name.localeCompare(b.name));
    $('itemGrid').innerHTML = list.map(i => `<button class="card" data-item="${esc(i.name)}">${icon(i.name)}
      <span><span class="nm">${esc(i.name)}</span> ${i.antique ? '<span class="badge ex">Antique</span>' : ''}
      <p>${gold(i.cost)} gold · ${esc(i.role)}</p><p>${esc(i.summary)}</p></span></button>`).join('') || '<p class="hint">No items match.</p>';
  }

  // ---------- codex ----------
  const allTags = [...new Set(A.souvenirs.flatMap(s => s.tags))].sort();
  $('codexTag').innerHTML += allTags.map(t => `<option>${esc(t)}</option>`).join('');
  ['codexSearch', 'codexTag', 'codexHeroOnly'].forEach(id => $(id).addEventListener('input', renderCodex));
  function renderCodex() {
    const q = $('codexSearch').value.trim().toLowerCase();
    const tag = $('codexTag').value, mine = $('codexHeroOnly').checked;
    const list = A.souvenirs.filter(s =>
      (!mine || s.only === state.hero || s.main.includes(state.hero) || s.flex.includes(state.hero)) && (!tag || s.tags.includes(tag)) &&
      (!q || (s.name + ' ' + s.text).toLowerCase().includes(q)));
    $('codexGrid').innerHTML = list.map(s => {
      const who = s.only ? X.hero[s.only]?.name : `${s.main.length + s.flex.length} heroes`;
      return `<button class="card" data-pick-sv="${s.slug}" title="Use as starting souvenir">${svIcon(s)}
        <span><span class="nm">${esc(s.name)}</span> <span class="badge ${s.only ? 'ex' : 'sh'}">${s.only ? 'Exclusive' : 'Shared'}</span>
        <p>${esc(who)} · ${esc(s.tags.join(', '))}</p><p>${esc(s.text)}</p></span></button>`;
    }).join('') || '<p class="hint">No souvenirs match.</p>';
  }
  $('codexGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-pick-sv]'); if (!b) return;
    const s = X.sv[b.dataset.pickSv];
    const canUse = s.only === state.hero || s.main.includes(state.hero) || s.flex.includes(state.hero);
    if (!canUse) { state.hero = s.only || s.main[0] || s.flex[0]; renderHeroes(); }
    state.sv = s.slug; renderSouvenirs(); update();
    document.querySelector('.result').scrollIntoView({ behavior: 'smooth' });
    toast(`Starting souvenir set to ${s.name}`);
  });

  // ---------- inventory ----------
  $('allNames').innerHTML = [...new Set([...A.items.map(i => i.name), ...Object.values(A.mats).map(m => m.name)])].sort()
    .map(n => `<option value="${esc(n)}">`).join('');
  function addBag(name) {
    name = name.trim();
    if (!name || state.bag.includes(name)) return;
    if (!lookupName(name)) { toast('Unknown item: ' + name); return; }
    state.bag.push(name); update(); toast(name + ' marked as owned');
  }
  $('bagForm').addEventListener('submit', e => { e.preventDefault(); addBag($('bagInput').value); $('bagInput').value = ''; });
  $('bagClear').addEventListener('click', () => { state.bag = []; update(); });
  $('bagList').addEventListener('click', e => {
    const b = e.target.closest('[data-remove]'); if (!b) return;
    state.bag = state.bag.filter(n => n !== b.dataset.remove); update();
  });
  function renderBag() {
    $('bagCount').textContent = state.bag.length ? `(${state.bag.length})` : '';
    $('bagList').innerHTML = state.bag.map(n => `<button data-remove="${esc(n)}" title="Remove">${esc(n)} ×</button>`).join('') || '<p class="hint">Nothing tracked yet.</p>';
  }

  // ---------- my builds (custom build creator) ----------
  const MINE_KEY = 'madness-atlas-builds';
  const MAX_ITEMS = 12;
  let mine = [];
  try { mine = JSON.parse(localStorage.getItem(MINE_KEY) || '[]'); if (!Array.isArray(mine)) mine = []; } catch { mine = []; }
  const storeMine = () => localStorage.setItem(MINE_KEY, JSON.stringify(mine));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  function showTab(name) { document.querySelector(`.tabs [data-tab="${name}"]`)?.click(); }
  const eligibleItems = heroId => A.items.filter(i => !i.heroes.length || i.heroes.includes(heroId));
  const canGet = (heroId, name) => eligibleItems(heroId).some(i => i.name === name);
  const autoName = d => `${X.hero[d.hero]?.name || 'Build'}${X.sv[d.sv] ? ' · ' + X.sv[d.sv].name : ''} · ${E.difficultyName(d.diff)}`;
  function buildText(b) {
    const h = X.hero[b.hero], s = X.sv[b.sv];
    return [b.name, `${h?.name || b.hero} · ${s ? s.name : 'any souvenir'} · ${E.difficultyName(b.diff)}`,
      ...b.items.map((n, i) => `${i + 1}. ${n}`), b.notes ? '\n' + b.notes : ''].join('\n').trim();
  }

  // editor state: a draft copy, so Cancel leaves the saved build untouched
  let draft = null;
  let nameTouched = false;
  function openEditor(d) {
    draft = { id: null, name: '', hero: state.hero, sv: '', diff: difficulty(), focus: 'auto', items: [], notes: '', ...JSON.parse(JSON.stringify(d || {})) };
    nameTouched = !!(d && d.id);
    $('edHero').innerHTML = A.heroes.slice().sort((a, b) => a.name.localeCompare(b.name)).map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('');
    const diffs = [1, 2, 3, 4, 5, ...Array.from({ length: 20 }, (_, i) => 6 + i)];
    $('edDiff').innerHTML = diffs.map(n => `<option value="${n}">${esc(E.difficultyName(n))}</option>`).join('');
    $('edItemSearch').value = ''; $('edRole').value = '';
    $('editor').hidden = false; $('mineBrowse').hidden = true;
    $('edTitle').textContent = draft.id ? 'Edit build' : 'New build';
    syncEditor(true);
    showTab('mine');
    $('editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function closeEditor() { draft = null; $('editor').hidden = true; $('mineBrowse').hidden = false; renderMine(); }
  function syncEditor(full) {
    if (full) {
      $('edHero').value = draft.hero; $('edDiff').value = String(Math.min(draft.diff, 25));
      $('edName').value = draft.name || autoName(draft); $('edNotes').value = draft.notes;
    }
    const svs = E.souvenirsForHero(A, draft.hero);
    $('edSv').innerHTML = `<option value="">Any / not chosen</option>` + svs.map(s => `<option value="${s.slug}">${esc(s.name)}${s.exclusive ? ' (exclusive)' : ''}</option>`).join('');
    if (draft.sv && !svs.some(s => s.slug === draft.sv)) draft.sv = '';
    $('edSv').value = draft.sv;
    if (!nameTouched) $('edName').value = autoName(draft);
    renderDraftItems(); renderPicker();
  }
  function renderDraftItems() {
    const cost = draft.items.reduce((t, n) => t + (itemByName[n]?.cost || 0), 0);
    $('edCount').textContent = `${draft.items.length}/${MAX_ITEMS} · ${gold(cost)} gold`;
    $('edItems').innerHTML = draft.items.map((n, i) => `<li class="${canGet(draft.hero, n) ? '' : 'not-ok'}">
        <button type="button" class="b-item" data-item="${esc(n)}">${icon(n)}<span>${esc(n)}</span><small>${gold(itemByName[n]?.cost)}</small></button>
        <span class="b-ctl">
          <button type="button" data-ed="up" data-i="${i}" aria-label="Move ${esc(n)} earlier" ${i ? '' : 'disabled'}>↑</button>
          <button type="button" data-ed="down" data-i="${i}" aria-label="Move ${esc(n)} later" ${i < draft.items.length - 1 ? '' : 'disabled'}>↓</button>
          <button type="button" data-ed="remove" data-i="${i}" aria-label="Remove ${esc(n)}">×</button>
        </span></li>`).join('') || '<li class="hint">No items yet. Click items below to add them in the order you buy them.</li>';
    const bad = draft.items.filter(n => !canGet(draft.hero, n));
    $('edWarn').textContent = bad.length ? `${X.hero[draft.hero].name} cannot get: ${bad.join(', ')}. Remove them or pick another hero.` : '';
  }
  function renderPicker() {
    const q = $('edItemSearch').value.trim().toLowerCase();
    const role = $('edRole').value;
    const list = eligibleItems(draft.hero)
      .filter(i => i.tier !== 'component')
      .filter(i => !role || (role === 'antique' ? i.antique : i.role === role))
      .filter(i => !q || (i.name + ' ' + (i.summary || '') + ' ' + (i.stats || []).join(' ')).toLowerCase().includes(q))
      .sort((a, b) => (a.cost || 0) - (b.cost || 0));
    $('edPicker').innerHTML = list.map(i => {
      const on = draft.items.includes(i.name);
      return `<button type="button" class="pk${on ? ' on' : ''}" data-add="${esc(i.name)}" aria-pressed="${on}" title="${esc(i.name)} · ${gold(i.cost)} gold${i.summary ? ' · ' + esc(i.summary) : ''}">
        ${icon(i.name)}<span class="pk-n">${esc(i.name)}</span><span class="pk-c">${gold(i.cost)}${i.antique ? ' · <b>A</b>' : ''}</span></button>`;
    }).join('') || '<p class="hint">No items match.</p>';
  }
  $('edHero').addEventListener('change', e => { draft.hero = e.target.value; syncEditor(false); });
  $('edSv').addEventListener('change', e => { draft.sv = e.target.value; if (!nameTouched) $('edName').value = autoName(draft); });
  $('edDiff').addEventListener('change', e => { draft.diff = +e.target.value; if (!nameTouched) $('edName').value = autoName(draft); });
  $('edName').addEventListener('input', () => { nameTouched = true; });
  $('edItemSearch').addEventListener('input', renderPicker);
  $('edRole').addEventListener('change', renderPicker);
  $('edPicker').addEventListener('click', e => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    e.stopPropagation();
    const n = b.dataset.add, i = draft.items.indexOf(n);
    if (i >= 0) draft.items.splice(i, 1);
    else if (draft.items.length >= MAX_ITEMS) { toast(`A build holds at most ${MAX_ITEMS} items`); return; }
    else draft.items.push(n);
    renderDraftItems(); renderPicker();
  });
  $('edItems').addEventListener('click', e => {
    const b = e.target.closest('[data-ed]'); if (!b) return;
    const i = +b.dataset.i, it = draft.items;
    if (b.dataset.ed === 'up' && i > 0) [it[i - 1], it[i]] = [it[i], it[i - 1]];
    if (b.dataset.ed === 'down' && i < it.length - 1) [it[i + 1], it[i]] = [it[i], it[i + 1]];
    if (b.dataset.ed === 'remove') it.splice(i, 1);
    renderDraftItems(); renderPicker();
  });
  $('edSuggest').addEventListener('click', () => {
    const r = E.recommend(A, { heroId: draft.hero, souvenir: draft.sv || null, difficulty: draft.diff, owned: [] });
    const add = r.phases.flatMap(p => p.items.map(x => x.item.name)).filter(n => !draft.items.includes(n));
    draft.items = [...draft.items, ...add].slice(0, MAX_ITEMS);
    renderDraftItems(); renderPicker(); toast(add.length ? `Added ${add.length} suggested item${add.length > 1 ? 's' : ''}` : 'Suggested items are already in');
  });
  $('edClear').addEventListener('click', () => { draft.items = []; renderDraftItems(); renderPicker(); });
  $('edCancel').addEventListener('click', closeEditor);
  $('editor').addEventListener('submit', e => {
    e.preventDefault();
    if (!draft.items.length) { toast('Add at least one item'); return; }
    if (draft.items.some(n => !canGet(draft.hero, n))) { toast('Remove the items this hero cannot get first'); return; }
    draft.name = $('edName').value.trim().slice(0, 80) || autoName(draft);
    draft.notes = $('edNotes').value.slice(0, 2000);
    const now = new Date().toISOString();
    const i = mine.findIndex(b => b.id === draft.id);
    if (i >= 0) mine[i] = { ...draft, updated: now };
    else mine.unshift({ ...draft, id: uid(), created: now });
    storeMine(); toast(i >= 0 ? 'Build updated' : 'Build saved'); closeEditor();
  });
  $('mineNew').addEventListener('click', () => openEditor({ hero: state.hero, sv: state.sv || '', diff: difficulty() }));

  // planner -> editor, pre-filled with the suggested build so it can be changed before saving
  function saveCurrentBuild(r) {
    openEditor({ hero: r.hero.id, sv: r.souvenir?.slug || '', diff: difficulty(), focus: state.focus,
      items: r.phases.flatMap(ph => ph.items.map(p => p.item.name)) });
  }

  function renderMine() {
    $('mineCount').textContent = mine.length ? `(${mine.length})` : '';
    if (draft) return;
    const q = $('mineSearch').value.trim().toLowerCase();
    const list = mine.filter(b => !q || (b.name + ' ' + (X.hero[b.hero]?.name || '') + ' ' + b.items.join(' ') + ' ' + b.notes).toLowerCase().includes(q));
    if (!mine.length) { $('mineList').innerHTML = '<p class="hint">No builds yet. Press <b>New build</b> to make your own, or <b>Customize &amp; save</b> next to a recommendation.</p>'; return; }
    $('mineList').innerHTML = list.map(b => {
      const h = X.hero[b.hero], s = X.sv[b.sv];
      const cost = b.items.reduce((t, n) => t + (itemByName[n]?.cost || 0), 0);
      return `<article class="build-card" data-build="${b.id}">
        <header>
          ${h ? `<img class="portrait" src="${esc(h.portrait)}" alt="">` : ''}
          <div class="b-head">
            <h4 class="b-title">${esc(b.name)}</h4>
            <small>${esc(h?.name || b.hero)} · ${s ? esc(s.name) : 'any souvenir'} · ${esc(E.difficultyName(b.diff))} · ${gold(cost)} gold</small>
          </div>
        </header>
        <div class="b-strip">${b.items.map((n, i) => `<button type="button" class="b-slot" data-item="${esc(n)}" title="${i + 1}. ${esc(n)}">${icon(n)}<i>${i + 1}</i></button>`).join('')}</div>
        ${b.notes ? `<p class="b-note">${esc(b.notes)}</p>` : ''}
        <div class="b-actions">
          <button type="button" data-act="edit">Edit</button>
          <button type="button" data-act="load" class="ghost">Open in planner</button>
          <button type="button" data-act="dup" class="ghost">Duplicate</button>
          <button type="button" data-act="copy" class="ghost">Copy text</button>
          <button type="button" data-act="delete" class="ghost danger">Delete</button>
        </div>
      </article>`;
    }).join('') || '<p class="hint">No builds match.</p>';
  }
  const findBuild = el => mine.find(b => b.id === el.closest('[data-build]')?.dataset.build);
  $('mineList').addEventListener('click', e => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const b = findBuild(btn); if (!b) return;
    const act = btn.dataset.act;
    if (act === 'edit') { openEditor(b); return; }
    if (act === 'dup') { openEditor({ ...b, id: null, name: b.name + ' (copy)' }); nameTouched = true; return; }
    if (act === 'load') {
      state.hero = b.hero; state.sv = b.sv; state.focus = b.focus || 'auto';
      state.diff = Math.min(b.diff, 6); if (b.diff > 5) state.insanity = b.diff - 5;
      renderHeroes(); renderSouvenirs(); renderDiffButtons(); update();
      document.querySelector('.result')?.scrollIntoView({ behavior: 'smooth' });
      toast(`Planner set to ${b.name}`); return;
    }
    if (act === 'copy') { navigator.clipboard?.writeText(buildText(b)).then(() => toast('Build copied as text'), () => toast('Copy failed')); return; }
    if (act === 'delete') {
      if (!confirm(`Delete "${b.name}"? This cannot be undone.`)) return;
      mine = mine.filter(x => x !== b); storeMine(); renderMine(); toast('Build deleted');
    }
  });
  $('mineSearch').addEventListener('input', renderMine);
  $('mineExport').addEventListener('click', () => {
    if (!mine.length) { toast('Nothing to export'); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify({ app: 'madness-atlas', version: 1, builds: mine }, null, 2)], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `madness-atlas-builds-${new Date().toISOString().slice(0, 10)}.json` });
    document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('mineImport').addEventListener('change', async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      const incoming = (Array.isArray(data) ? data : data.builds || []).filter(b => b && X.hero[b.hero] && Array.isArray(b.items));
      const have = new Set(mine.map(b => b.id));
      let added = 0;
      for (const b of incoming) {
        const clean = { id: have.has(b.id) || !b.id ? uid() : String(b.id), created: String(b.created || new Date().toISOString()), name: String(b.name || 'Imported build').slice(0, 80),
          hero: b.hero, sv: X.sv[b.sv] ? b.sv : '', diff: Math.max(1, parseInt(b.diff, 10) || 1), focus: String(b.focus || 'auto'),
          items: b.items.map(String).filter(n => itemByName[n]).slice(0, MAX_ITEMS), notes: String(b.notes || '').slice(0, 2000) };
        if (mine.some(m => m.name === clean.name && m.items.join() === clean.items.join())) continue;
        mine.push(clean); added++;
      }
      storeMine(); renderMine(); toast(`Imported ${added} build${added === 1 ? '' : 's'}`);
    } catch { toast('That file is not a Madness Atlas export'); }
  });

  // ---------- tabs ----------
  document.querySelector('.tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    document.querySelectorAll('.tabs [data-tab]').forEach(x => x.setAttribute('aria-selected', x === b));
    document.querySelectorAll('.tab-body').forEach(x => { x.hidden = x.dataset.body !== b.dataset.tab; });
  });

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200);
  }

  window.addEventListener('hashchange', () => { readHash(); renderHeroes(); renderSouvenirs(); renderDiffButtons(); update(); });

  // ---------- boot ----------
  const m = A.meta;
  $('meta').textContent = `Patch ${m.patch} · data ${m.updated} · ${m.builds.toLocaleString('en-US')} published clears · ${A.souvenirs.length} souvenirs · ${A.items.length} items`;
  $('footMeta').textContent = `Data generated ${m.generated}.`;
  renderHeroes(); renderSouvenirs(); renderDiffButtons(); update();
  document.querySelector(`[data-hero="${state.hero}"]`)?.scrollIntoView({ block: 'nearest' });
})();
