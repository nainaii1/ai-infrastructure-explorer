// AI Infrastructure Explorer — all page logic. Reads window.DATA (data.js) and
// window.DESK (desk.js, private) or window.DESK_PUBLIC (desk-public.js, the public slice), renders the desk and guide views and a company drawer. Hash-routed so
// every company and narrative has a link that works from file://.
(function () {
  'use strict';
  const D = window.DATA;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const byTicker = {}; D.companies.forEach(c => { byTicker[c.ticker] = c; });
  const byLayer = {}; D.layers.forEach(l => { byLayer[l.id] = l; });
  const byNarr = {}; D.narratives.forEach(n => { byNarr[n.id] = n; });
  const devs = D.developments.slice().sort((a, b) => b.date.localeCompare(a.date));
  const today = new Date().toISOString().slice(0, 10);

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!m) return iso; // period strings like "Q2 2026" pass through
    return `${m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`;
  }
  function fmtMonth(iso) { return `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}`; }
  function host(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
  const SRC = { filing: 'Filing', company: 'Company', press: 'Press', analyst: 'X post' };
  function srcLabel(d) { return `${SRC[d.sourceType] || 'Source'} · ${host(d.source)}`; }

  // `deco` (map lenses) is { cls, badge } added to the chip.
  function chip(c, small, deco) {
    const label = c.listed === false ? esc(c.name) : esc(c.ticker);
    return `<button class="chip${small ? ' sm' : ''}${c.listed === false ? ' private' : ''}${deco && deco.cls ? ' ' + deco.cls : ''}" data-t="${esc(c.ticker)}" title="${esc(c.name)}"><b>${label}</b>${c.listed === false ? '' : `<span>${esc(c.name)}</span>`}${deco && deco.badge ? `<i class="lb">${deco.badge}</i>` : ''}</button>`;
  }
  function chipsFor(tickers, small) {
    return `<div class="chips">${tickers.map(t => byTicker[t]).filter(Boolean).map(c => chip(c, small)).join('')}</div>`;
  }
  function matches(c, q) {
    if (!q) return true;
    q = q.toLowerCase();
    return c.ticker.toLowerCase().includes(q) || c.name.toLowerCase().includes(q);
  }
  function devsFor(ticker) { return devs.filter(d => d.companies.includes(ticker)); }

  // ---------- map, with lenses that lay the desk over the chain ----------
  // plain: the guide · desk: the desk's calls, watchlist and watch names · mood: analysts' live stances · news: logged developments
  const LENSES = {
    plain: { label: 'Plain', note: 'The chain as the guide describes it.' },
    desk: { label: 'Desk names', note: 'Names on the latest memo: green ring = accumulate call, blue = watchlist, dashed = watch. Shows where the desk is concentrated.' },
    mood: { label: 'Analyst mood', note: `Live stances from the roster (seen in the last ${45} days): ▲ bull, ▼ bear. Green = net bull, red = net bear, amber = split.` },
    news: { label: 'News flow', note: 'Dated developments logged in the last 90 days. Darker = busier.' }
  };
  if (!(window.DESK && DESK.memos && DESK.memos.length)) { delete LENSES.desk; delete LENSES.mood; } // public site: no desk data
  let lens = 'plain';
  try { lens = localStorage.getItem('aie-lens') || 'plain'; } catch (e) { /* storage blocked: default lens */ }
  if (!LENSES[lens]) lens = 'plain';
  function daysAgo(n) { return new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); }
  let lensData = null;
  function lensIndex() {
    if (lensData) return lensData;
    const act = {}, mood = {}, news = {};
    if (window.DESK && DESK.memos && DESK.memos.length) {
      if (DESK.issue) DESK.issue.ideas.forEach(i => { act[i.ticker] = i.verdict; });
      else DESK.memos[0].accumulate.forEach(a => { act[a.ticker] = a.action; });
      const cut = daysAgo(45);
      (DESK.track || []).forEach(a => a.rows.forEach(r => {
        if (r.ended || r.lastSeen < cut) return;
        const m = mood[r.ticker] = mood[r.ticker] || { bull: 0, bear: 0, mixed: 0, who: [] };
        m[r.stance]++; m.who.push(`@${r.handle} ${r.stance}`);
      }));
    }
    const cut90 = daysAgo(90);
    devs.forEach(d => { if (d.date >= cut90 && d.date <= today) d.companies.forEach(t => { news[t] = (news[t] || 0) + 1; }); });
    return (lensData = { act, mood, news });
  }
  const ACT_SHORT = { buy:'Buy', hold:'Hold', short:'Short', exit:'Exit', accumulate: 'call', track: 'watchlist', watch: 'watch', trim: 'trim', avoid: 'avoid' };
  function lensDeco(t) {
    const L = lensIndex();
    if (lens === 'desk' && L.act[t]) return { cls: 'lz-' + L.act[t], badge: ACT_SHORT[L.act[t]] };
    if (lens === 'mood' && L.mood[t]) {
      const m = L.mood[t], net = m.bull - m.bear;
      return { cls: net > 0 ? 'lm-bull' : net < 0 ? 'lm-bear' : 'lm-split', badge: `${m.bull ? m.bull + '▲' : ''}${m.bear ? ' ' + m.bear + '▼' : ''}${m.mixed ? ' ' + m.mixed + '◆' : ''}`.trim() };
    }
    if (lens === 'news' && L.news[t]) { const n = L.news[t]; return { cls: 'ln-' + (n >= 6 ? 3 : n >= 3 ? 2 : 1), badge: String(n) }; }
    return lens === 'plain' ? null : { cls: 'l-dim' };
  }
  // One number per layer for the strip and the layer header.
  function layerStat(l) {
    const L = lensIndex(), ts = D.companies.filter(c => c.layer === l.id).map(c => c.ticker);
    if (lens === 'desk') {
      if (K?.issue) {
        const calls = ts.filter(t => L.act[t]);
        return {v:calls.length, text:calls.length ? calls.map(t => t + ' · ' + ACT_SHORT[L.act[t]]).join(', ') : 'No published call'};
      }
      const n = { accumulate: 0, track: 0, watch: 0 }; ts.forEach(t => { if (n[L.act[t]] != null) n[L.act[t]]++; });
      const parts = [n.accumulate && `${n.accumulate} call${n.accumulate > 1 ? 's' : ''}`, n.track && `${n.track} on the watchlist`, n.watch && `${n.watch} watch`].filter(Boolean);
      return { v: n.accumulate + n.track, text: parts.join(' · ') || 'nothing on the desk' };
    }
    if (lens === 'mood') {
      let b = 0, r = 0; ts.forEach(t => { if (L.mood[t]) { b += L.mood[t].bull; r += L.mood[t].bear; } });
      return { v: b + r, net: b - r, text: b + r ? `${b}▲ ${r}▼` : 'no live stances' };
    }
    if (lens === 'news') { const n = ts.reduce((s, t) => s + (L.news[t] || 0), 0); return { v: n, text: `${n} in 90 days` }; }
    return { v: ts.length, text: `${ts.length} companies` };
  }

  // ---------- pictograms, flow map and motion (Nov 2026) ----------
  const REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ICON = {
    demand: '<path d="M7 18h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 7 9.5 4.25 4.25 0 0 0 7 18z"/>',
    neoclouds: '<rect x="4" y="5" width="16" height="5" rx="1"/><rect x="4" y="14" width="16" height="5" rx="1"/><path d="M7 7.5h.01M7 16.5h.01"/>',
    accelerators: '<rect x="7" y="7" width="10" height="10" rx="1"/><rect x="10" y="10" width="4" height="4"/><path d="M9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    systems: '<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 9h16M4 14h16M7 6.5h.01M7 11.5h.01M7 16.5h.01"/>',
    networking: '<circle cx="12" cy="5" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="18" r="2"/><path d="M12 7v4M12 11l-6 5M12 11l6 5"/>',
    optics: '<path d="M3 12h8M13 12l8-6M13 12h8M13 12l8 6"/><circle cx="12" cy="12" r="1.6"/>',
    memory: '<rect x="4" y="4" width="16" height="4" rx="1"/><rect x="4" y="10" width="16" height="4" rx="1"/><rect x="4" y="16" width="16" height="4" rx="1"/>',
    foundry: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17M6 6l12 12"/>',
    equipment: '<path d="M12 3v6M8 9h8l-2 4h-4zM12 13v8M8 21h8"/>',
    materials: '<path d="M12 3l7 6-3 12H8L5 9z"/><path d="M5 9h14M12 3l-3 6 3 12 3-12z"/>',
    power: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
    robotics: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2.2 2.2M16.8 16.8L19 19M19 5l-2.2 2.2M7.2 16.8L5 19"/>'
  };
  const icon = (id, size) => `<svg class="ico" width="${size || 20}" height="${size || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[id] || ''}</svg>`;
  const FLOW_NODES = {
    demand: [100, 70, 'Labs & hyperscalers'], neoclouds: [100, 180, 'Neoclouds'], robotics: [100, 290, 'Physical AI & robotics'],
    accelerators: [380, 70, 'Accelerators'], systems: [380, 180, 'Systems'], networking: [380, 290, 'Networking'],
    foundry: [640, 70, 'Foundry & packaging'], memory: [640, 180, 'Memory'], optics: [640, 290, 'Optics & lasers'],
    equipment: [830, 70, 'Fab equipment'], materials: [830, 180, 'Substrates'], power: [830, 290, 'Power & cooling']
  };
  const FLOW_EDGES = [['demand', 'accelerators'], ['demand', 'networking'], ['neoclouds', 'accelerators'], ['neoclouds', 'systems'],
    ['robotics', 'accelerators'], ['robotics', 'systems'],
    ['accelerators', 'foundry'], ['accelerators', 'memory'], ['systems', 'memory'], ['networking', 'optics'], ['systems', 'power'],
    ['foundry', 'equipment'], ['foundry', 'materials'], ['memory', 'materials'], ['optics', 'power']];
  function flowMap(stats, heat) {
    const R = 27;
    const paths = FLOW_EDGES.map(([a, b], i) => {
      const [x1, y1] = FLOW_NODES[a], [x2, y2] = FLOW_NODES[b], mx = (x1 + x2) / 2;
      return { d: `M${x1 + R} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2 - R} ${y2}`, i, st: (D.layers.find(l => l.id === b) || {}).stage };
    });
    const edges = paths.map(p => `<path class="fedge" id="fe${p.i}" d="${p.d}"/>`).join('');
    const dots = REDUCED ? '' : paths.map(p => `<circle class="fdot" r="2.6"><animateMotion dur="${(5 + (p.i % 4) * 1.1).toFixed(1)}s" begin="-${(p.i * 0.9).toFixed(1)}s" repeatCount="indefinite"><mpath href="#fe${p.i}"/></animateMotion></circle>`).join('');
    const nodes = D.layers.map(l => {
      const n = FLOW_NODES[l.id]; if (!n) return '';
      const s = stats[l.id], h = heat(s), tone = lens === 'mood' && s.v ? (s.net > 0 ? 'bull' : s.net < 0 ? 'bear' : 'split') : '';
      return `<g class="fnode${tone ? ' t-' + tone : ''}" data-layer="${esc(l.id)}" data-stage="${esc(l.stage)}" tabindex="0" role="button" aria-label="${esc(l.name)}: ${esc(s.text)}" transform="translate(${n[0]} ${n[1]})">
        ${lens !== 'plain' ? `<circle class="fheat" r="${(R + 5 + h * 15).toFixed(1)}" style="opacity:${(0.15 + h * 0.55).toFixed(2)}"/>` : ''}
        <circle class="fbody" r="${R}"/><g transform="translate(-12 -12)" class="fico" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[l.id] || ''}</g>
        <text class="fname" y="${R + 15}" text-anchor="middle">${esc(n[2])}</text><text class="fstat" y="${R + 28}" text-anchor="middle">${esc(s.text)}</text></g>`;
    }).join('');
    const cols = [['DEMAND', 100, 'demand'], ['COMPUTE', 380, 'compute'], ['SUPPLY', 735, 'supply']].map(([t, x, st]) => `<text class="fcol" data-stage="${st}" x="${x}" y="16" text-anchor="middle">${t}</text>`).join('');
    return `<div class="flowmap"><svg viewBox="0 0 940 372" role="group" aria-label="Flow map of the AI supply chain: spending flows from demand through compute to supply">
      ${cols}${edges}${dots}${nodes}</svg>
      <div class="flow-cap" id="flow-cap" aria-live="polite"><span class="muted">Dots show capex flowing from the buyers of compute down to the physical inputs. Hover or focus a layer to read its constraint; click to jump to it.</span></div></div>`;
  }
  // Reveal on scroll and draw price lines in as they come into view. Everything is visible without JS motion.
  let revealIO = null, drawIO = null;
  function motion(root) {
    countUp(root);
    if (REDUCED || !('IntersectionObserver' in window)) return;
    if (revealIO) revealIO.disconnect(); if (drawIO) drawIO.disconnect();
    revealIO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); revealIO.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
    const below = [];
    root.querySelectorAll('.dsec, .idea, .event, .layer, .cp-row').forEach(el => { if (el.getBoundingClientRect().top > window.innerHeight * 0.9) { el.classList.add('rv'); below.push(el); revealIO.observe(el); } });
    setTimeout(() => below.forEach(el => el.classList.add('in')), 2500);
    drawIO = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return; const p = e.target; drawIO.unobserve(p);
      let len = 0; try { len = p.getTotalLength(); } catch (err) { return; }
      if (!len) return;
      p.style.transition = 'none'; p.style.strokeDasharray = len; p.style.strokeDashoffset = len; p.getBoundingClientRect();
      p.style.transition = 'stroke-dashoffset 1.3s cubic-bezier(.25,.6,.2,1)'; p.style.strokeDashoffset = 0;
      setTimeout(() => { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; p.style.transition = ''; }, 1500);
    }), { threshold: 0.2 });
    root.querySelectorAll('svg path.pl, svg path.cl').forEach(p => drawIO.observe(p));
  }
  // Top of the guide: the latest logged developments and, when a weekly note exists, its opening line.
  // ---------- narratives ----------
  // Pulse: developments per week over the last 12 weeks, for one narrative.
  const dayN = iso => Math.floor(Date.parse(iso) / 864e5);
  function pulse(id) {
    const t = dayN(today), wk = Array(12).fill(0);
    devs.forEach(d => { if (!d.narratives.includes(id)) return; const k = Math.floor((t - dayN(d.date)) / 7); if (k >= 0 && k < 12) wk[11 - k]++; });
    const mx = Math.max(1, ...wk), total = wk.reduce((a, b) => a + b, 0), last4 = wk.slice(8).reduce((a, b) => a + b, 0), prev4 = wk.slice(4, 8).reduce((a, b) => a + b, 0);
    const bars = wk.map((v, i) => `<rect x="${i * 9}" y="${(26 - (v / mx) * 24).toFixed(1)}" width="6" height="${Math.max(v ? 2 : 1, (v / mx) * 24).toFixed(1)}" rx="1.5" class="${v ? 'pb' : 'pb0'}"/>`).join('');
    const dir = last4 > prev4 ? 'up' : last4 < prev4 ? 'down' : 'flat';
    return { total, dir, svg: `<svg class="pulse" width="106" height="28" viewBox="0 0 106 28" role="img" aria-label="${total} developments in the last 12 weeks">${bars}</svg>`, last4, prev4 };
  }
  const SHORTN = { 'memory-squeeze': 'Memory squeeze', 'laser-shortage': 'Laser shortage', 'copper-to-optics': 'Copper to optics', 'custom-silicon': 'Custom silicon', financing: 'Financing', 'power-constraint': 'Power', packaging: 'Packaging', 'gpu-residual': 'GPU residuals', china: 'China', 'physical-ai': 'Physical AI' };
  function overlap() {
    const cols = D.narratives, rows = D.companies.map(c => ({ c, ns: cols.filter(n => n.companies.includes(c.ticker)) })).filter(r => r.ns.length >= 2).sort((a, b) => b.ns.length - a.ns.length || a.c.name.localeCompare(b.c.name));
    if (!rows.length) return '';
    return `<section class="overlap"><h2>Who sits in several storylines</h2>
      <p class="muted small">A company in many columns is exposed to many of these bets at once, so one development can move several stories. Click a name for its dossier.</p>
      <div class="scroll"><table class="ovt"><thead><tr><th></th>${cols.map(n => `<th class="ovh"><span>${esc(SHORTN[n.id] || n.title)}</span></th>`).join('')}<th class="ovn">#</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${chip(r.c, true)}</td>${cols.map(n => `<td class="ovc">${r.ns.includes(n) ? `<i class="dot s-${esc(n.status)}" title="${esc(n.title)} · ${esc(n.status)}"></i>` : ''}</td>`).join('')}<td class="ovn">${r.ns.length}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  // ---------- timeline ----------
  let tlNarr = '';
  // Lanes: one row per narrative, one dot per development, on a shared time axis. Click a dot to jump to it.
  function lanes() {
    const NS = D.narratives, W = 940, L = 150, R = 16, T = 22, ROW = 28, H = T + NS.length * ROW + 24;
    const t0 = dayN(devs[devs.length - 1].date), tN = dayN(today), t1 = Math.max(tN, dayN(devs[0].date)) + 4;
    const x = iso => L + (dayN(iso) - t0) / (t1 - t0) * (W - L - R);
    let months = '';
    for (let d = new Date(Date.UTC(+devs[devs.length - 1].date.slice(0, 4), +devs[devs.length - 1].date.slice(5, 7) - 1, 1)); dayN(d.toISOString().slice(0, 10)) <= t1; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const iso = d.toISOString().slice(0, 10), xx = x(iso); if (xx < L) continue;
      months += `<line class="lg" x1="${xx.toFixed(1)}" x2="${xx.toFixed(1)}" y1="${T - 6}" y2="${H - 22}"/><text class="lm" x="${(xx + 4).toFixed(1)}" y="${T - 8}">${MONTHS[d.getUTCMonth()]}</text>`;
    }
    const rows = NS.map((n, i) => {
      const y = T + i * ROW + ROW / 2, col = `var(--s${(i % 8) + 1})`, on = !tlNarr || tlNarr === n.id;
      const mine = devs.map((d, k) => [d, k]).filter(([d]) => d.narratives.includes(n.id));
      return `<g class="lane${on ? '' : ' dim'}"><text class="ll" x="${L - 10}" y="${y + 4}" text-anchor="end" data-n="${esc(n.id)}" role="button" tabindex="0">${esc(SHORTN[n.id] || n.title)}</text>
        <line class="lrow" x1="${L}" x2="${W - R}" y1="${y}" y2="${y}"/>
        ${mine.map(([d, k]) => `<circle class="ldot${d.date > today ? ' fut' : ''}" cx="${x(d.date).toFixed(1)}" cy="${y}" r="5" style="--c:${col}" data-dev="${k}" tabindex="0" role="button" aria-label="${esc(d.date + ': ' + d.title)}"><title>${esc(fmtDate(d.date) + ': ' + d.title)}</title></circle>`).join('')}</g>`;
    }).join('');
    const tx = x(today).toFixed(1);
    return `<div class="scroll"><svg class="lanes" viewBox="0 0 ${W} ${H}" role="group" aria-label="Developments by narrative over time">${months}${rows}<line class="ltoday" x1="${tx}" x2="${tx}" y1="${T - 6}" y2="${H - 22}"/><text class="lm" x="${tx}" y="${H - 8}" text-anchor="middle">today</text></svg></div>
      <p class="muted small lanes-note">Each dot is one dated development. Click a dot to jump to it, or a storyline name to filter the list.</p>`;
  }
  // ---------- the guide, design D (1 Dec 2026): the chain from the money to the metal ----------
  // One idea runs through the three pages: the chain as eleven layers, each drawn as the real thing it makes
  // or runs on. The Chain page walks it top to bottom; Storylines are the arguments that move it; the
  // Timeline is what changed and when. Every word comes from data.js; nothing here is a number of its own.
  const LAYER_ART = { demand: 'hall', neoclouds: 'rack', robotics: 'actuator', accelerators: 'gpu', systems: 'server', networking: 'switch', optics: 'optic', memory: 'dram', foundry: 'wafer', equipment: 'litho', materials: 'substrate', power: 'pylon' };
  const STAGE_LINE = { demand: ['Demand', 'Who pays for the compute'], compute: ['Compute', 'What the money builds'], supply: ['Supply', 'What it is made from, and runs on'] };
  const layerArt = id => objSVG(LAYER_ART[id] || 'chip', (byLayer[id] || {}).name || id);
  const pad2 = n => String(n).padStart(2, '0');
  function firstSentence(s) { const m = /^(.+?[.;])(\s|$)/.exec(s || ''); return m ? m[1].replace(/[.;]$/, '') : s; }
  function coTile(c) {
    const ini = () => c.name.replace(/\(.*\)/, '').split(/[\s-]+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase();
    const lab = c.listed === false || /^\d/.test(c.ticker) ? ini() : shortT(c.ticker).slice(0, 4);
    return `<span class="co-tile st-${esc((byLayer[c.layer] || {}).stage || 'supply')}" aria-hidden="true">${esc(lab)}</span>`;
  }
  function news90(t) { return lensIndex().news[t] || 0; }
  // Private only: what the desk thinks of a name, as quiet marks.
  function deskMark(t) {
    if (!(window.DESK && DESK.memos && DESK.memos.length)) return '';
    const L = lensIndex(), act = L.act[t], m = L.mood[t];
    const a = act ? `<span class="dk dk-${esc(act)}">${esc(ACT_SHORT[act] || act)}</span>` : '';
    const md = m ? `<span class="mood" title="${esc(m.who.join(', '))}">${m.bull ? `<i class="mb"></i>${m.bull}` : ''}${m.bear ? `<i class="mr"></i>${m.bear}` : ''}${m.mixed ? `<i class="mm"></i>${m.mixed}` : ''}</span>` : '';
    return a + md;
  }
  const SRC_ICON = {
    filing: '<path d="M7 3.5h7l4.5 4.5v12.5H7z"/><path d="M14 3.5V8h4.5M9.5 12.5h6M9.5 16h6"/>',
    company: '<path d="M4 20.5h16M6 20.5V8l6-4 6 4v12.5"/><path d="M10 20.5v-5h4v5M9.5 10.5h1M13.5 10.5h1"/>',
    press: '<rect x="3.5" y="5" width="14" height="15" rx="1.5"/><path d="M17.5 9h3v9.5a1.5 1.5 0 0 1-3 0M6.5 9h8M6.5 12.5h8M6.5 16h5"/>',
    analyst: '<path d="M4 19.5h16"/><path d="M6 15.5l4-4 3 3 5-6"/><circle cx="18" cy="8.5" r="1.2"/>'
  };
  const SRC_WORD = { filing: 'Filing', company: 'Company release', press: 'Press', analyst: 'Analyst' };
  const srcIcon = t => `<svg class="ic src-ic" viewBox="0 0 24 24" aria-hidden="true">${SRC_ICON[t] || SRC_ICON.press}</svg>`;

  // ---------- the chain as a mind map (6 Dec 2026) ----------
  // Direction. Product: a research guide to the AI supply chain, read on a computer. Character: a researcher's
  // wall chart, dense and exact, drawn in ink. World: the chain pinned up as one spine, the money at the top
  // and the metal at the bottom, each layer's companies branching off it. Moments: a storyline lights up
  // across the map; the panel reads a layer beside the map without leaving it. Signature: the blue selection
  // box with square handles, only around the layer that is open. Every word comes from data.js.
  let mmSel = null;      // what the panel reads: { kind: 'layer' | 'narr', id }, or null for the overview
  let mmLit = '';        // the storyline lit on the map
  let mmAnim = true;     // the map fills in and the branches draw once per visit
  let mmRO = null;
  const devLayers = d => d.companies.map(t => byTicker[t] && byTicker[t].layer).filter(Boolean);
  function mmCo(c, on) {
    const nn = news90(c.ticker);
    return `<button class="mm-co ch-name${on ? '' : ' off'}" type="button" data-t="${esc(c.ticker)}" data-tip="${esc(c.what)}">${coTile(c)}<span class="mm-cn">${esc(c.name)}</span>${nn ? `<span class="mm-new" title="${nn} development${nn > 1 ? 's' : ''} logged in the last 90 days">${nn}</span>` : ''}</button>`;
  }
  const narrChip = n => `<button class="mm-lite" type="button" data-lite="${esc(n.id)}" aria-pressed="${mmLit === n.id}"><i class="s-dot s-${esc(n.status)}"></i>${esc(SHORTN[n.id] || n.title)}<small>${n.companies.filter(t => byTicker[t]).length}</small></button>`;
  const devItem = d => `<li><button type="button" data-dev="${devs.indexOf(d)}"><time>${fmtDate(d.date)}</time><span>${esc(d.title)}</span><small>${srcIcon(d.sourceType)}${esc(SRC_WORD[d.sourceType] || 'Source')}${d.companies.length ? ' · ' + d.companies.map(t => byTicker[t]).filter(Boolean).slice(0, 4).map(c => esc(c.listed === false ? c.name : shortT(c.ticker))).join(', ') : ''}</small></button></li>`;

  function layerTemp(id) {
    if (!window.DESK) return null;
    const src = (DESK.weekly || DESK.issue || {}).chain || [];
    const hit = src.find(c => c.layer === id);
    if (hit) return hit;
    const sl = ((DESK.scan || {}).layers || []).find(c => c.layer === id);
    return sl ? { layer: id, temp: sl.temp, g3: sl.g3, change: sl.change } : null;
  }
  function renderMap(q) {
    const cosOf = id => D.companies.filter(c => c.layer === id);
    let n = 0;
    const map = ['demand', 'compute', 'supply'].map(st => `<p class="mm-st"><span class="mm-st-in"><span class="stage-pill st-${st}">${STAGE_LINE[st][0]}</span>${esc(STAGE_LINE[st][1])}</span></p>
      ${D.layers.filter(l => l.stage === st).map(l => {
        const i = D.layers.indexOf(l), list = cosOf(l.id), half = Math.ceil(list.length / 2);
        const side = arr => arr.map(c => mmCo(c, matches(c, q))).join('');
        const lt = layerTemp(l.id), tCls = lt && lt.temp && lt.temp !== 'unknown' ? ` mm-t-${lt.temp}` : '';
        const tTag = lt && lt.temp && lt.temp !== 'unknown' ? `<span class="mm-temp t-${esc(lt.temp)}" title="Live factory supply-chain read">${esc(TEMP_WORD[lt.temp] || lt.temp)}</span>` : '';
        return `<div class="mm-row st-${st}" data-row="${esc(l.id)}" style="--i:${n++}">
          <div class="mm-side mm-l">${side(list.slice(0, half))}</div>
          <button class="mm-layer${tCls}" type="button" data-layer="${esc(l.id)}" aria-label="${esc(l.name)}: ${esc(firstSentence(l.constraint))}. Open it in the panel.">
            <i class="hd" aria-hidden="true"></i><i class="hd" aria-hidden="true"></i><i class="hd" aria-hidden="true"></i><i class="hd" aria-hidden="true"></i>
            <span class="mm-art">${layerArt(l.id)}</span>
            <span class="mm-lt"><small>${pad2(i + 1)}${tTag}</small><b>${esc(l.name)}</b><em><i class="gc-dot short"></i>${esc(firstSentence(l.constraint))}</em></span>
            <span class="mm-n" data-cnt="${list.length}" title="Companies on this layer">${list.length}</span></button>
          <div class="mm-side mm-r">${side(list.slice(half))}</div></div>`;
      }).join('')}`).join('');
    const dek = q ? `Companies matching “${esc(q)}” stay in ink; the rest step back.`
      : 'From the labs that pay for compute down to the power that runs it. Money flows down the spine; what is short flows back up as price.';
    $('#map').innerHTML = `<div class="guide mm-page">
      <header class="mm-top"><div class="dwrap">
        <div class="mm-title"><h1>The chain</h1><p>${dek}</p></div>
        <p class="mm-facts"><span>Updated ${fmtDate(D.meta.updated)}</span><span><b>${D.layers.length}</b> layers</span><span><b>${D.companies.length}</b> companies</span><span><b>${D.narratives.length}</b> storylines</span><span><b>${D.developments.length}</b> developments</span></p>
      </div></header>
      <div class="mm-bar"><div class="dwrap"><span class="mm-bar-l">Light up a storyline</span><div class="mm-lites">${D.narratives.map(narrChip).join('')}</div></div></div>
      <div class="dwrap mm-grid">
        <figure class="mm${mmAnim && !REDUCED ? ' anim' : ''}" id="mm" aria-label="The AI supply chain as a map: twelve layers on one spine, each with its companies">
          <svg class="mm-wires" aria-hidden="true"></svg>${map}
        </figure>
        <aside class="mm-panel" id="mm-panel" aria-live="polite" aria-label="Reading panel"></aside>
      </div></div>`;
    mmLight(mmLit, true); mmPanel(false);
    const box = $('#mm');
    if (mmRO) mmRO.disconnect();
    if ('ResizeObserver' in window) { mmRO = new ResizeObserver(() => mmWires()); mmRO.observe(box); }
    mmWires();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => mmWires());
    if (box.classList.contains('anim')) setTimeout(() => box.classList.remove('anim'), 2200);
    mmAnim = false;
  }
  // The branches: one curve from each layer to each of its companies, plus the spine between layers. Drawn
  // from the laid-out boxes, so they follow the page at any width (side by side, or stacked on a phone).
  function mmWires() {
    const box = $('#mm'), svg = box && box.querySelector('.mm-wires'); if (!svg) return;
    const r0 = box.getBoundingClientRect(); if (!r0.width) return;
    const rel = el => { const r = el.getBoundingClientRect(); return { l: r.left - r0.left, r: r.right - r0.left, t: r.top - r0.top, b: r.bottom - r0.top, cx: (r.left + r.right) / 2 - r0.left, cy: (r.top + r.bottom) / 2 - r0.top }; };
    const f = v => v.toFixed(1), out = [];
    const nodes = [...box.querySelectorAll('.mm-layer')].map(el => ({ id: el.dataset.layer, r: rel(el) }));
    const stacked = window.matchMedia && matchMedia('(max-width: 719px)').matches;
    nodes.forEach((nd, i) => {
      if (i) {
        const a = nodes[i - 1].r, b = nd.r, my = (a.b + b.t) / 2, ax = stacked ? a.l + 20 : a.cx, bx = stacked ? b.l + 20 : b.cx;
        out.push(`<path class="mm-spine" pathLength="1" d="M${f(ax)} ${f(a.b)} C${f(ax)} ${f(my)} ${f(bx)} ${f(my)} ${f(bx)} ${f(b.t)}"/>`);
        if (!stacked && b.t - a.b > 30) out.push(`<path class="mm-chev" d="M${f((ax + bx) / 2 - 4)} ${f(my - 2)} l4 4 l4 -4"/>`);
      }
      const stg = (byLayer[nd.id] || {}).stage || 'supply';
      box.querySelectorAll(`.mm-row[data-row="${CSS.escape(nd.id)}"] .mm-co`).forEach(co => {
        const c = rel(co), a = nd.r; let d;
        if (c.t >= a.b - 1) {   // stacked under the layer (narrow screens): an elbow down its left edge
          const x = a.l + 20, k = Math.min(10, (c.cy - a.b) / 2);
          d = `M${f(x)} ${f(a.b)} L${f(x)} ${f(c.cy - k)} Q${f(x)} ${f(c.cy)} ${f(x + k)} ${f(c.cy)} L${f(c.l)} ${f(c.cy)}`;
        } else {
          const left = c.r <= a.l + 1, x1 = left ? a.l : a.r, x2 = left ? c.r : c.l, mx = (x1 + x2) / 2;
          d = `M${f(x1)} ${f(a.cy)} C${f(mx)} ${f(a.cy)} ${f(mx)} ${f(c.cy)} ${f(x2)} ${f(c.cy)}`;
        }
        out.push(`<path class="mm-br b-${stg}${co.classList.contains('on') ? ' on' : ''}" pathLength="1" data-bt="${esc(co.dataset.t)}" d="${d}"/>`);
      });
    });
    svg.setAttribute('viewBox', `0 0 ${f(r0.width)} ${f(r0.height)}`);
    svg.setAttribute('width', f(r0.width)); svg.setAttribute('height', f(r0.height));
    svg.innerHTML = out.join('');
  }
  // Light a storyline: its companies and their branches stay in ink, every other name steps back.
  function mmLight(id, keep) {
    mmLit = keep ? id : (id === mmLit ? '' : id);
    const box = $('#mm'); if (!box) return;
    const nr = byNarr[mmLit], set = new Set(nr ? nr.companies : []);
    box.classList.toggle('lit', !!nr);
    box.querySelectorAll('.mm-co').forEach(el => el.classList.toggle('on', set.has(el.dataset.t)));
    box.querySelectorAll('.mm-br').forEach(el => el.classList.toggle('on', set.has(el.dataset.bt)));
    box.querySelectorAll('.mm-layer').forEach(el => {
      const cnt = el.querySelector('.mm-n'), k = D.companies.filter(c => c.layer === el.dataset.layer && set.has(c.ticker)).length;
      el.classList.toggle('on', k > 0);
      cnt.textContent = nr ? `${k}/${cnt.dataset.cnt}` : cnt.dataset.cnt;
      cnt.title = nr ? `${k} of the ${cnt.dataset.cnt} companies here are in this storyline` : 'Companies on this layer';
    });
    document.querySelectorAll('[data-lite]').forEach(b => b.setAttribute('aria-pressed', b.dataset.lite === mmLit));
  }
  function mmPanel(scroll) {
    const p = $('#mm-panel'); if (!p) return;
    document.querySelectorAll('.mm-layer').forEach(el => el.classList.toggle('is-open', !!mmSel && mmSel.kind === 'layer' && mmSel.id === el.dataset.layer));
    const l = mmSel && mmSel.kind === 'layer' && byLayer[mmSel.id], nr = mmSel && mmSel.kind === 'narr' && byNarr[mmSel.id];
    if (mmSel && !l && !nr) mmSel = null;
    p.classList.toggle('open', !!mmSel);
    p.innerHTML = l ? panelLayer(l) : nr ? panelNarr(nr) : panelHome();
    if (scroll !== false) p.scrollTop = 0;
  }
  function panelLayer(l) {
    const i = D.layers.indexOf(l), list = D.companies.filter(c => c.layer === l.id);
    const ns = D.narratives.filter(n => n.companies.some(t => byTicker[t] && byTicker[t].layer === l.id));
    const ld = devs.filter(d => d.date <= today && devLayers(d).includes(l.id)).slice(0, 4);
    const lt = layerTemp(l.id), sl = window.DESK && DESK.scan && (DESK.scan.layers || []).find(c => c.layer === l.id);
    const livePulse = lt ? `<div class="mp-pulse t-${esc(lt.temp || 'unknown')}"><div class="mp-ptop"><span class="i-temp"><i></i>${esc(TEMP_WORD[lt.temp] || 'No read')}</span>${sl && sl.g3 != null ? `<span class="mono">3m avg ${pct(sl.g3)} · accel ${pct(sl.change)}</span>` : ''}</div>${lt.line ? `<p>${esc(lt.line)} ${lt.source ? srcLink(lt.source) : ''}</p>` : ''}</div>` : '';
    return `<div class="mp-head"><span class="mp-k">${pad2(i + 1)} of ${D.layers.length}</span><span class="stage-pill st-${esc(l.stage)}">${STAGE_LINE[l.stage][0]}</span><button class="mp-x" type="button" data-mmclose aria-label="Close the panel">×</button></div>
      <h2>${esc(l.name)}</h2>
      ${l.id === 'robotics' && HAS_DESK && K.issue ? '<p class="mp-sum"><a href="#week/robotics">Compare supplier sales and share prices →</a></p>' : ''}
      ${livePulse}
      <p class="mp-sum">${esc(l.summary)}</p>
      <div class="mp-c"><h3><i class="gc-dot short"></i>What is short now</h3><p>${esc(l.constraint)}</p></div>
      <div class="mp-c"><h3><i class="gc-dot watch"></i>What would change it</h3><p>${esc(l.watch)}</p></div>
      <h3 class="mp-h">Who sits here <small>${list.length}</small></h3>
      <div class="mp-cos">${list.map(c => `<button class="mp-co ch-name" type="button" data-t="${esc(c.ticker)}">${coTile(c)}<span class="mp-cb"><b>${esc(c.name)}</b><small>${c.listed === false ? 'Private' : esc(c.ticker)}, ${esc(c.hq)}</small><em>${esc(c.what)}</em></span><span class="co-x">${deskMark(c.ticker)}${news90(c.ticker) ? `<span class="co-news">${news90(c.ticker)} new</span>` : ''}</span></button>`).join('')}</div>
      ${ns.length ? `<h3 class="mp-h">Storylines that run through it</h3><div class="mp-ns">${ns.map(narrChip).join('')}</div>` : ''}
      ${ld.length ? `<h3 class="mp-h">Latest on this layer</h3><ul class="mp-devs">${ld.map(devItem).join('')}</ul>` : ''}`;
  }
  function panelNarr(n) {
    const touched = n.companies.map(t => byTicker[t]).filter(Boolean);
    const layers = D.layers.filter(l => touched.some(c => c.layer === l.id));
    const ld = devs.filter(d => d.date <= today && d.narratives.includes(n.id)).slice(0, 4);
    return `<div class="mp-head">${statusPill(n.status)}<span class="mp-k">Lit on the map</span><button class="mp-x" type="button" data-mmclose aria-label="Close the panel">×</button></div>
      <h2>${esc(n.title)}</h2>
      <p class="mp-sum">${esc(n.summary)}</p>
      <div class="mp-c mp-case"><h3>The case</h3><p>${esc(n.case)}</p></div>
      <div class="mp-c mp-counter"><h3>The counter</h3><p>${esc(n.counter)}</p></div>
      <h3 class="mp-h">What would settle it</h3><ol class="mp-sign">${n.signposts.map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      <h3 class="mp-h">Who it touches <small>${touched.length} on ${layers.length} layer${layers.length === 1 ? '' : 's'}</small></h3>
      <div class="mp-touch">${layers.map(l => `<p><button type="button" class="mp-tl" data-layer="${esc(l.id)}">${esc(l.name)}</button>${touched.filter(c => c.layer === l.id).map(c => `<button class="gd-co ch-name" type="button" data-t="${esc(c.ticker)}">${esc(c.listed === false ? c.name : shortT(c.ticker))}</button>`).join('')}</p>`).join('')}</div>
      ${ld.length ? `<h3 class="mp-h">Latest in this storyline</h3><ul class="mp-devs">${ld.map(devItem).join('')}</ul>` : ''}
      <p class="mp-more"><a href="#n/${esc(n.id)}">The full storyline</a><button type="button" data-n="${esc(n.id)}">Every development</button></p>`;
  }
  function panelHome() {
    const latest = devs.filter(d => d.date <= today).slice(0, 5);
    const note = window.DESK && DESK.memos && DESK.memos.length ? { date: DESK.memos[0].date, line: (DESK.memos[0].picture.now || [])[0] }
      : window.DESK_PUBLIC && DESK_PUBLIC.issues && DESK_PUBLIC.issues.length ? { date: DESK_PUBLIC.issues[0].date, line: (DESK_PUBLIC.issues[0].now || [])[0] } : null;
    return `<p class="mp-how">Click a layer to read it here, light a storyline to see who it touches, or click a company for its dossier.</p>
      <h3 class="mp-h">What changed lately <a href="#timeline">Timeline</a></h3>
      <ul class="mp-devs">${latest.map(devItem).join('')}</ul>
      ${note && note.line ? `<div class="mp-note"><h3 class="mp-h">From the weekly note of ${fmtDate(note.date)}</h3><p>${lead(note.line)} <a href="#week">Read the note</a></p></div>` : ''}`;
  }

  // ---------- storylines ----------
  const STATUS_WORD = { building: 'Building', consensus: 'Consensus', contested: 'Contested', fading: 'Fading' };
  const statusPill = s => `<span class="st-pill s-${esc(s)}"><i></i>${esc(STATUS_WORD[s] || s)}</span>`;
  function renderNarratives(openId) {
    const by = {}; D.narratives.forEach(n => { by[n.status] = (by[n.status] || 0) + 1; });
    const counts = ['building', 'consensus', 'contested', 'fading'].filter(s => by[s]).map(s => `${by[s]} ${STATUS_WORD[s].toLowerCase()}`).join(', ');
    const lastOf = id => devs.find(d => d.narratives.includes(id) && d.date <= today);
    $('#narratives').innerHTML = `<div class="guide">
      <section class="g-hero canvasbg g-hero-s"><div class="dwrap g-hero-row">
        <div><p class="dateline">The guide</p><h1>Storylines, <span class="g">the arguments that move the chain</span></h1>
          <p class="lede">${D.narratives.length} stories that explain most of what happens on the chain: ${counts}. Each is written both ways, with the signposts that would settle it.</p></div>
        <div class="g-hero-art">${layerArt('memory')}${layerArt('optics')}${layerArt('power')}</div>
      </div></section>
      <section class="g-sec"><div class="dwrap">
        <div class="g-index" role="table" aria-label="Every storyline">
          <div class="gi-row gi-head" role="row"><span role="columnheader">Storyline</span><span role="columnheader">Where it stands</span><span role="columnheader">Logged, last 12 weeks</span><span role="columnheader">Latest</span></div>
          ${D.narratives.map(n => { const p = pulse(n.id), ld = lastOf(n.id); return `<button class="gi-row" type="button" role="row" data-narr="${esc(n.id)}"><span role="cell"><b>${esc(n.title)}</b><small>${esc(firstSentence(n.summary))}</small></span><span role="cell">${statusPill(n.status)}</span><span role="cell" class="gi-pulse">${p.svg}<small>${p.total}</small></span><span role="cell" class="gi-date">${ld ? fmtDate(ld.date) : '—'}</span></button>`; }).join('')}
        </div>
        <p class="g-fine">The bars count developments this guide has logged per week, not how much news exists.</p>
      </div></section>
      ${D.narratives.map(n => {
        const recent = devs.filter(d => d.narratives.includes(n.id) && d.date <= today).slice(0, 4);
        return `<article class="g-story" id="narr-${esc(n.id)}"><div class="dwrap">
          <header class="gs-head">${statusPill(n.status)}<h2>${esc(n.title)}</h2><p>${esc(n.summary)}</p></header>
          <div class="gs-debate"><div class="gs-case"><h3>The case</h3><p>${esc(n.case)}</p></div><div class="gs-counter"><h3>The counter</h3><p>${esc(n.counter)}</p></div></div>
          <div class="gs-grid">
            <div><h3>What would settle it</h3><ol class="gs-sign">${n.signposts.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
            <div><h3>Who it touches</h3><div class="gs-cos">${n.companies.map(t => byTicker[t]).filter(Boolean).map(c => `<button class="gs-co ch-name" type="button" data-t="${esc(c.ticker)}">${coTile(c)}<span>${esc(c.name)}</span></button>`).join('')}</div>
              <h3 class="gs-h-rec">Latest developments</h3><ul class="gs-rec">${recent.map(d => `<li><button type="button" data-dev="${devs.indexOf(d)}"><time>${fmtDate(d.date)}</time>${esc(d.title)}</button></li>`).join('') || '<li class="muted">None logged yet.</li>'}</ul>
              <button class="a-more gs-all" type="button" data-n="${esc(n.id)}">Every development in this storyline</button></div>
          </div></div></article>`;
      }).join('')}
      <section class="g-sec g-overlap"><div class="dwrap">${overlap()}</div></section>
    </div>`;
    if (openId) { const el = document.getElementById('narr-' + openId); if (el) setTimeout(() => el.scrollIntoView({ block: 'start' }), 0); }
  }

  // ---------- timeline ----------
  let tlSrc = '';
  function renderTimeline(q) {
    $('#tl-lanes').innerHTML = ''; $('#tl-filters').innerHTML = '';
    const list = devs.filter(d => (!tlNarr || d.narratives.includes(tlNarr)) && (!tlSrc || d.sourceType === tlSrc) &&
      (!q || d.companies.some(t => byTicker[t] && matches(byTicker[t], q)) || d.title.toLowerCase().includes(q.toLowerCase())));
    const months = []; list.forEach(d => { const m = d.date.slice(0, 7); let g = months[months.length - 1]; if (!g || g.m !== m) months.push(g = { m, ds: [] }); g.ds.push(d); });
    const srcCount = t => devs.filter(d => (!tlNarr || d.narratives.includes(tlNarr)) && d.sourceType === t).length;
    $('#timeline').innerHTML = `<div class="guide">
      <section class="g-hero canvasbg g-hero-s"><div class="dwrap g-hero-row">
        <div><p class="dateline">The guide</p><h1>Timeline, <span class="g">what changed and when</span></h1>
          <p class="lede">Every dated development this guide has logged, newest first: ${D.developments.length} so far, each with the filing, release or report behind it.</p></div>
        <div class="g-hero-art">${layerArt('foundry')}${layerArt('accelerators')}${layerArt('demand')}</div>
      </div></section>
      <div class="g-filters"><div class="dwrap">
        <label class="g-sel"><span>Storyline</span><select id="tl-narr"><option value="">All storylines</option>${D.narratives.map(n => `<option value="${esc(n.id)}"${tlNarr === n.id ? ' selected' : ''}>${esc(n.title)}</option>`).join('')}</select></label>
        <div class="g-seg" role="group" aria-label="Source">${[['', 'All sources']].concat(Object.keys(SRC_WORD).map(k => [k, SRC_WORD[k]])).map(([k, w]) => `<button type="button" data-src="${k}" aria-pressed="${tlSrc === k}">${k ? srcIcon(k) : ''}${esc(w)}${k ? `<small>${srcCount(k)}</small>` : ''}</button>`).join('')}</div>
        <span class="g-count">${list.length} shown</span>
      </div></div>
      <section class="g-sec g-tl"><div class="dwrap">
        ${months.map(g => `<div class="g-month"><h2 class="g-mh">${fmtMonth(g.m + '-01')}<small>${g.ds.length} logged</small></h2>
          ${g.ds.map(d => `<article class="g-dev${d.date > today ? ' future' : ''}" id="dev-${devs.indexOf(d)}">
            <div class="gd-date"><b>${+d.date.slice(8)}</b><small>${MONTHS[+d.date.slice(5, 7) - 1]}</small></div>
            <div class="gd-spine" aria-hidden="true"><i class="src-${esc(d.sourceType)}">${srcIcon(d.sourceType)}</i></div>
            <div class="gd-body"><p class="gd-src">${esc(SRC_WORD[d.sourceType] || 'Source')}, ${esc(host(d.source))}</p><h3>${esc(d.title)}</h3><p>${esc(d.summary)}</p>
              <div class="gd-meta">${d.companies.map(t => byTicker[t]).filter(Boolean).map(c => `<button class="gd-co ch-name" type="button" data-t="${esc(c.ticker)}">${esc(c.listed === false ? c.name : shortT(c.ticker))}</button>`).join('')}${d.narratives.map(id => byNarr[id] ? `<button class="gd-n" type="button" data-n="${esc(id)}">${esc(byNarr[id].title)}</button>` : '').join('')}<a class="gd-link" href="${esc(d.source)}" target="_blank" rel="noopener">Read the source</a></div></div>
          </article>`).join('')}</div>`).join('') || '<p class="empty">Nothing matches.</p>'}
      </div></section></div>`;
    const sel = $('#tl-narr');
    if (sel) sel.addEventListener('change', () => { tlNarr = sel.value; history.replaceState(null, '', '#timeline' + (tlNarr ? '/' + tlNarr : '')); renderTimeline(q); });
    $('#timeline').querySelectorAll('[data-src]').forEach(b => b.addEventListener('click', () => { tlSrc = b.dataset.src; renderTimeline(q); }));
  }

  // ---------- desk (weekly memo, generated into desk.js by desk/build.py) ----------
  const K = window.DESK || null;
  let deskIdx = 0;
  const STANCE = { bull: '▲ Bull', bear: '▼ Bear', mixed: '◆ Mixed' };
  function tick(t) { return byTicker[t] ? chip(byTicker[t], true) : `<button class="chip sm desk-only" data-t="${esc(t)}" title="${esc(nameOf(t))}"><b>${esc(t)}</b></button>`; }
  function pct(v) { return v == null ? '—' : `<span class="${v >= 0 ? 'up' : 'dn'}">${v >= 0 ? '+' : ''}${v.toFixed(1)}%</span>`; }
  function num(v) { return v == null ? '—' : v.toLocaleString('en-US', { maximumFractionDigits: 2 }); }
  function link(url, label) { return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label || host(url))} ↗</a>` : ''; }
  function paras(list) { return (list || []).map(p => `<p>${esc(p)}</p>`).join(''); }

  const ZONE = { add: 'In the add zone', buy: 'In the zone', hold: 'Above the zone: hold', above: "Above the zone: don't add", trim: 'Above the trim level' };
  function zoneOf(price, lv) {
    const top = lv.stopAbove || lv.buyBelow;
    if (lv.addBelow != null && price <= lv.addBelow) return 'add';
    if (price <= lv.buyBelow) return 'buy';
    if (price <= top) return 'hold';
    return lv.trimAbove != null && price > lv.trimAbove ? 'trim' : 'above';
  }
  // ---------- desk charts (daily closes from desk.js `history`, written by build.py) ----------
  const HIST = (K && K.history) || {};
  const LV = (K && K.levels) || {};
  const MYT = 8 * 3600e3;
  const todayMYT = new Date(Date.now() + MYT).toISOString().slice(0, 10);
  function fmtMYT(iso) {
    if (!iso) return '';
    const d = new Date(Date.parse(iso) + MYT), p = n => String(n).padStart(2, '0');
    return `${p(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} MYT`;
  }
  function dayDiff(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
  function nameOf(t) {
    if (byTicker[t]) return byTicker[t].name;
    if (LV[t]) return LV[t].name;
    const a = K && K.memos && K.memos.length && K.memos[0].accumulate.find(x => x.ticker === t);
    return a ? a.name : t;
  }
  function shortT(t) { return t.replace(/\.(KS|HK)$/, ''); }
  // Closes for a ticker, with the latest sheet quote appended when it is newer than the last bar.
  function publishedQuote(t, date) {
    return K.issueHistory?.find(i => i.date === date)?.snapshot?.prices?.[t];
  }
  function closes(t, days, asOf) {
    if (asOf) {
      const price = publishedQuote(t, asOf);
      const past = (HIST[t] || []).filter(([day]) => day < asOf);
      if (price != null) past.push([asOf, price]);
      return past.slice(-(days || 9999));
    }
    const h = (HIST[t] || []).slice(-(days || 9999));
    const q = K && (K.quotes || {})[t], qd = K && K.pricesAsOf && K.pricesAsOf.slice(0, 10);
    if (h.length && q && q.price != null && qd > h[h.length - 1][0]) h.push([qd, q.price]);
    return h;
  }

  // ---------- charts (1 Dec 2026) ----------
  // Big charts are drawn at their box's real width (fitBox + fitCharts), so text stays 11px and lines 2px at
  // any size. One hover layer serves every chart: a crosshair that snaps to the nearest close, one tooltip
  // (values first), and on the calls chart the nearest line lit while the others step back.
  const CHARTS = {}; let chartSeq = 0;
  function regChart(spec) { const id = 'ch' + (++chartSeq); CHARTS[id] = spec; return id; }
  const FITS = {}; let fitSeq = 0;
  function fitBox(cls, draw, o, before, after) {
    const id = 'f' + (++fitSeq); FITS[id] = { draw, o, w: o.w };
    return `<div class="chart ${cls}" data-fit="${id}">${before || ''}<div class="chart-svg">${draw(o.w, o)}</div>${after || ''}</div>`;
  }
  function fitCharts() {
    document.querySelectorAll('.chart[data-fit]').forEach(el => {
      const f = FITS[el.dataset.fit], box = el.querySelector('.chart-svg'); if (!f || !box) return;
      const w = Math.round(box.clientWidth);
      if (w > 80 && Math.abs(w - f.w) > 4) { f.w = w; box.innerHTML = f.draw(w, f.o); }
    });
  }
  let fitQueued = false;
  function queueFit() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitCharts(); }); }
  const RANGES = [['1M', 22], ['3M', 65], ['6M', 130], ['All', 9999]];
  function rangeCtl(days) {
    const on = RANGES.reduce((b, r) => Math.abs(r[1] - days) < Math.abs(b[1] - days) ? r : b);
    return `<div class="chart-rng" role="group" aria-label="Time range">${RANGES.map(r => `<button type="button" data-days="${r[1]}" aria-pressed="${r === on}">${r[0]}</button>`).join('')}</div>`;
  }
  function onRange(e) {
    const b = e.target.closest && e.target.closest('.chart-rng button'); if (!b) return;
    const el = b.closest('.chart[data-fit]'), f = el && FITS[el.dataset.fit]; if (!f) return;
    e.preventDefault(); e.stopPropagation();
    f.o.days = +b.dataset.days;
    el.querySelectorAll('.chart-rng button').forEach(x => x.setAttribute('aria-pressed', x === b));
    el.querySelector('.chart-svg').innerHTML = f.draw(f.w, f.o);
  }
  function niceStep(span, n) { const raw = span / n || 1, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }
  function tickFmt(v, step) { return (Math.abs(v) < step / 1e6 ? 0 : v).toLocaleString('en-US', { maximumFractionDigits: step >= 1 ? 0 : step >= 0.1 ? 1 : 2 }); }
  // Keep labels near their own y, at least `gap` apart, inside [top, bottom].
  function spread(items, gap, top, bottom) {
    items.sort((a, b) => a.y - b.y);
    items.forEach((it, i) => { it.ly = Math.max(it.y, top); if (i && it.ly - items[i - 1].ly < gap) it.ly = items[i - 1].ly + gap; });
    for (let i = items.length - 1; i >= 0; i--) { const lim = i === items.length - 1 ? bottom : items[i + 1].ly - gap; if (items[i].ly > lim) items[i].ly = lim; }
    return items;
  }
  const TXW = 6.7; // px per character of 11px mono, for sizing tags and gutters
  function hairs(T, Bt) { return `<line class="hair" x1="0" x2="0" y1="${T}" y2="${Bt}" opacity="0"/><line class="hair-y" x1="0" x2="0" y1="0" y2="0" opacity="0"/><circle class="hdot" r="4" cx="0" cy="0" opacity="0"/>`; }
  function monthTicks(ts, x, yText, xMax) {
    let out = '', last = -99;
    if (ts.length <= 30) {
      const every = Math.max(1, Math.round(ts.length / 4));
      ts.forEach((tm, i) => { if (i % every || i === 0) return; const d = new Date(tm).toISOString().slice(0, 10), tx = x(tm); if (tx < xMax - 18) out += `<text class="xt" x="${tx.toFixed(1)}" y="${yText}">${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}</text>`; });
      return out;
    }
    let mo = '';
    ts.forEach((tm, i) => { const m = new Date(tm).toISOString().slice(0, 7); if (m === mo) return; mo = m; const tx = x(tm); if (i > 1 && tx - last > 34 && tx < xMax - 14) { last = tx; out += `<text class="xt" x="${tx.toFixed(1)}" y="${yText}">${MONTHS[+m.slice(5) - 1]}</text>`; } });
    return out;
  }

  function clearHover() {
    document.querySelectorAll('svg[data-ch] .hair, svg[data-ch] .hair-y, svg[data-ch] .hdot').forEach(h => h.setAttribute('opacity', 0));
    document.querySelectorAll('svg.hlon').forEach(s => s.classList.remove('hlon'));
    document.querySelectorAll('[data-s].hl').forEach(g => g.classList.remove('hl'));
  }
  function lightSeries(svg, i) {
    svg.classList.add('hlon');
    const box = svg.closest('.chart') || svg;
    box.querySelectorAll('[data-s]').forEach(g => g.classList.toggle('hl', g.dataset.s === String(i)));
  }
  function onChartMove(e) {
    const tip = $('#tip'); if (!tip) return;
    const leg = e.target.closest && e.target.closest('.legend [data-s]');
    if (leg) { const svg = leg.closest('.chart') && leg.closest('.chart').querySelector('svg[data-ch]'); clearHover(); if (svg) lightSeries(svg, leg.dataset.s); tip.hidden = true; return; }
    const svg = e.target.closest && e.target.closest('svg[data-ch]');
    if (!svg) { if (!tip.hidden || document.querySelector('svg.hlon')) { tip.hidden = true; clearHover(); } return; }
    const c = CHARTS[svg.dataset.ch]; if (!c) return;
    const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * c.W, vy = (e.clientY - r.top) / r.height * c.H;
    const tm = c.t0 + (Math.max(c.x0, Math.min(c.x1, vx)) - c.x0) / (c.x1 - c.x0) * (c.t1 - c.t0);
    const rows = c.series.map((s, i) => {
      let best = null; s.pts.forEach(p => { if (!best || Math.abs(p[0] - tm) < Math.abs(best[0] - tm)) best = p; });
      return best && Math.abs(best[0] - tm) < 6 * 864e5 ? { s, i, p: best } : null;
    }).filter(Boolean);
    if (!rows.length) { tip.hidden = true; clearHover(); return; }
    const at = rows[0].p[0], hx = c.x(at);
    const hair = svg.querySelector('.hair'); if (hair) { hair.setAttribute('x1', hx); hair.setAttribute('x2', hx); hair.setAttribute('opacity', 1); }
    let lit = rows[0];
    if (rows.length > 1) { lit = rows.reduce((b, rw) => Math.abs(c.y(rw.p[1]) - vy) < Math.abs(c.y(b.p[1]) - vy) ? rw : b); lightSeries(svg, lit.i); }
    const hy = c.y(lit.p[1]), hyl = svg.querySelector('.hair-y'), dot = svg.querySelector('.hdot');
    if (hyl && rows.length === 1) { hyl.setAttribute('x1', c.x0); hyl.setAttribute('x2', c.x1); hyl.setAttribute('y1', hy); hyl.setAttribute('y2', hy); hyl.setAttribute('opacity', 1); }
    if (dot) { dot.setAttribute('cx', c.x(lit.p[0])); dot.setAttribute('cy', hy); dot.setAttribute('opacity', 1); dot.style.stroke = lit.s.color || ''; }
    const list = rows.length > 1 ? rows.slice().sort((a, b) => b.p[1] - a.p[1]) : rows;
    tip.innerHTML = `<div class="tip-d">${fmtDate(new Date(at).toISOString().slice(0, 10))}</div>` +
      list.map(({ s, p }) => `<div class="tip-r${rows.length > 1 && s === lit.s ? ' on' : ''}">${s.color ? `<span class="sw" style="background:${s.color}"></span>` : ''}<b>${c.fmt(p[1])}</b><span>${esc(s.label)}</span></div>`).join('') +
      (c.note ? `<div class="tip-n">${esc(c.note(lit.p[1]))}</div>` : '');
    tip.hidden = false;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const left = e.clientX + 16 + tw > window.innerWidth ? e.clientX - tw - 16 : e.clientX + 16;
    const top = e.clientY + 16 + th > window.innerHeight ? e.clientY - th - 16 : e.clientY + 16;
    tip.style.left = Math.max(8, left) + 'px'; tip.style.top = Math.max(8, top) + 'px';
  }

  // Price against the desk's zones: bands for add / buy / hold / stop adding / trim, the close as a line.
  // o = { w, h, days, labels, call, tight, focus } · tight: scale to the closes and the buy line only (sparklines)
  // focus (the issue's call sheets): closes, the buy zone and the break line; no averages, no far-off stop or trim
  // With `labels` the chart sits in a fitBox with a 1M / 3M / 6M / All switch and price tags in a right gutter.
  function zoneChart(t, lv, o) {
    if (!o.labels) return zoneSvg(t, lv, o);
    if (!lv || closes(t, o.days || 130, o.asOf).length < 5) return '';
    const base = Object.assign({}, o);
    const draw = (w, oo) => zoneSvg(t, lv, Object.assign({}, oo, { w, h: Math.round(Math.max(base.h * .9, Math.min(base.h * 1.3, base.h * w / base.w))) }));
    return fitBox('zchart', draw, base, rangeCtl(o.days || 130));
  }
  const ZTAG = { add: 'Add', buy: 'Buy', stop: 'Stop', trim: 'Trim', break: 'Break', revisit: 'Revisit' };
  function zoneSvg(t, lv, o) {
    const bars = closes(t, o.days || 130, o.asOf);
    if (bars.length < 5 || !lv) return '';
    const big = !!o.labels, watch = lv.action === 'watch' || lv.stopAbove == null;
    const ts = bars.map(b => Date.parse(b[0])), vs = bars.map(b => b[1]);
    const buy = lv.buyBelow, add = lv.addBelow != null ? lv.addBelow : buy, top = lv.stopAbove || buy, trim = lv.trimAbove;
    const brk = o.focus ? lv.breakBelow : null;
    let lo = o.tight ? Math.min(...vs, buy) : Math.min(...vs, add), hi = o.tight ? Math.max(...vs) : o.focus ? Math.max(...vs, buy) : Math.max(...vs, top);
    if (brk != null) lo = Math.min(lo, brk);
    const callRef = o.call && !o.focus ? (o.call.refAdj || o.call.refPrice) : null;
    if (callRef) { lo = Math.min(lo, callRef); hi = Math.max(hi, callRef); }
    const trimIn = !o.tight && !o.focus && trim != null && trim <= hi * 1.2;
    if (trimIn) hi = Math.max(hi, trim);   // never let the line leave the frame
    const TA = big && !o.focus && K && K.ta && K.ta.names ? K.ta.names[t] : null;
    const d0 = bars[0][0];
    const maRows = TA ? TA.support.concat(TA.resistance).filter(r => r.series && /^SMA (50|200)d$/.test(r.label)) : [];
    const tested = TA ? TA.support.filter(r => r.n > 0).slice(0, 2) : [];
    if (TA) {
      maRows.forEach(r => r.series.forEach(([d, v]) => { if (d >= d0) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
      tested.forEach(r => { lo = Math.min(lo, r.value); hi = Math.max(hi, r.value); });
    }
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const last = vs[vs.length - 1];
    // The levels drawn and tagged, and the gutter wide enough for the longest tag.
    // capTag: an issue idea, whose one line is its buy-up-to price (a valuation, not a timing line), plus its exit line if it has one.
    const lvls = !big ? [] : o.capTag ? [['cap', buy]].concat(brk != null ? [['break', brk]] : []) : (watch ? [['revisit', buy]] : [['add', add], ['buy', buy]].concat(o.focus ? [] : [['stop', top]], trimIn ? [['trim', trim]] : [], brk != null ? [['break', brk]] : []))
      .filter((v, i, arr) => v[1] != null && arr.findIndex(z => z[1] === v[1]) === i);
    const tagTxt = (k, v) => k === 'now' ? num(v) : `${k === 'cap' ? o.capTag : ZTAG[k]} ${num(v)}`;
    const W = o.w, H = o.h, L = big ? 0 : 2, T = big ? 10 : 6, B = big ? 24 : 3;
    const R = big ? Math.max(64, Math.round(Math.max(...lvls.map(([k, v]) => tagTxt(k, v).length), tagTxt('now', last).length) * TXW + 22)) : 3;
    const t0 = ts[0], t1 = ts[ts.length - 1];
    const x = tm => L + (tm - t0) / (t1 - t0 || 1) * (W - L - R);
    const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const cy = v => Math.max(T, Math.min(H - B, y(v)));
    const band = (a, b, cls) => { const y1 = cy(b), y2 = cy(a); return y2 - y1 > 0.4 ? `<rect class="${cls}" x="${L}" y="${y1.toFixed(1)}" width="${(W - L - R).toFixed(1)}" height="${(y2 - y1).toFixed(1)}"/>` : ''; };
    const bands = watch ? band(lo, buy, 'z-buy')
      : band(lo, add, 'z-add') + band(add, buy, 'z-buy') + band(buy, top, 'z-hold') + band(top, trim != null ? trim : hi, 'z-above') + (trim != null ? band(trim, hi, 'z-trim') : '');
    const line = vs.map((v, i) => `${i ? 'L' : 'M'}${x(ts[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const pts = ts.map((tm, i) => [tm, vs[i]]);
    const id = regChart({ W, H, x0: L, x1: W - R, t0, t1, x, y, series: [{ label: shortT(t), pts }],
      fmt: v => num(v) + (lv.currency ? ' ' + lv.currency : ''),
      note: big && buy ? v => `${v >= buy ? '+' : ''}${((v / buy - 1) * 100).toFixed(1)}% vs the ${o.capTag ? 'price' : watch ? 'revisit' : 'buy'} line` : null });
    const aria = `${esc(nameOf(t))}: ${bars.length} daily closes against the desk's zones; last ${num(last)}`;
    if (!big) {
      return `<svg class="zc" data-ch="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${aria}">${bands}<path class="pl" d="${line}"/><circle class="pd" cx="${x(t1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="3"/>${hairs(T, H - B)}</svg>`;
    }
    const tags = spread(lvls.map(([k, v]) => ({ k, v, y: y(v) })).concat([{ k: 'now', v: last, y: y(last) }]), 18, T + 8, H - B - 8);
    const step = niceStep(hi - lo, H < 160 ? 3 : 4);
    let grid = '';
    for (let g = Math.ceil(lo / step) * step; g <= hi; g += step) {
      const gy = y(g); if (gy < T - 1 || gy > H - B + 1) continue;
      grid += `<line class="gl" x1="${L}" x2="${W - R}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}"/>` +
        (tags.some(tg => Math.abs(tg.ly - gy) < 13) ? '' : `<text class="yt" x="${W - R + 10}" y="${(gy + 3.8).toFixed(1)}">${tickFmt(g, step)}</text>`);
    }
    const lvlLines = lvls.map(([k, v]) => `<line class="lvl lv-${k}" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`).join('');
    const tagSvg = tags.map(tg => {
      const txt = tagTxt(tg.k, tg.v), tw = txt.length * TXW + 12;
      return `<g class="tag tg-${tg.k}"><rect x="${W - R + 4}" y="${(tg.ly - 9).toFixed(1)}" width="${tw.toFixed(1)}" height="18" rx="5"/><text x="${W - R + 10}" y="${(tg.ly + 3.9).toFixed(1)}">${esc(txt)}</text></g>`;
    }).join('');
    let callMark = '';
    if (callRef && Date.parse(o.call.opened) >= t0) {
      const ox = x(Date.parse(o.call.opened)), right = ox > (W - R) - 110;
      callMark = `<line class="cm" x1="${ox.toFixed(1)}" x2="${ox.toFixed(1)}" y1="${T}" y2="${H - B}"/><circle class="cmd" cx="${ox.toFixed(1)}" cy="${y(callRef).toFixed(1)}" r="3.5"/><text class="cmt" x="${(right ? ox - 6 : ox + 6).toFixed(1)}" y="${T + 10}" text-anchor="${right ? 'end' : 'start'}">Call opened ${num(callRef)}</text>`;
    }
    const mas = maRows.map(r => { const p = r.series.filter(([d]) => d >= d0); return p.length > 1 ? `<path class="ma ma${r.label.match(/\d+/)[0]}" d="${p.map(([d, v], i) => `${i ? 'L' : 'M'}${x(Date.parse(d)).toFixed(1)} ${y(v).toFixed(1)}`).join('')}"/><text class="mal" x="${(x(Date.parse(p[p.length - 1][0])) - 4).toFixed(1)}" y="${(y(p[p.length - 1][1]) - 6).toFixed(1)}" text-anchor="end">${esc(r.label.replace('SMA ', ''))} MA</text>` : ''; }).join('');
    const tl = tested.map(r => `<line class="tl" x1="${L}" x2="${W - R}" y1="${y(r.value).toFixed(1)}" y2="${y(r.value).toFixed(1)}"/><text class="tlt" x="${L + 6}" y="${(y(r.value) - 6).toFixed(1)}">${esc(r.label)} ${num(r.value)} · held ${r.held}/${r.n}</text>`).join('');
    return `<svg class="zc big" data-ch="${id}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${aria}">
      ${bands}${grid}${monthTicks(ts, x, H - 7, W - R)}${lvlLines}${callMark}${mas}${tl}<path class="pl" d="${line}"/><circle class="pd" cx="${x(t1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="3.5"/>${tagSvg}${hairs(T, H - B)}</svg>`;
  }

  // Each accumulate call's return minus SMH's, from the call's own reference prices, over daily closes.
  const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)', 'var(--s8)'];
  function callsChart() {
    const smh = closes(K.bench); if (!smh.length || !K.calls.length) return '';
    const smhAt = d => { let v = null; for (const [sd, sv] of smh) { if (sd > d) break; v = sv; } return v; };
    const series = K.calls.map((c, i) => {
      const ref = c.refAdj || c.refPrice;
      if (!ref || !c.benchRef) return null;
      const end = c.closed ? c.closed.date : '9999-12-31';
      const pts = closes(c.ticker).filter(([d]) => d >= c.opened && d <= end).map(([d, v]) => {
        const b = smhAt(d); return b ? [Date.parse(d), ((v / ref) - (b / c.benchRef)) * 100] : null;
      }).filter(Boolean);
      return pts.length > 1 ? { c, pts, color: SERIES[i % SERIES.length], label: shortT(c.ticker) + (c.closed ? ' (closed)' : '') } : null;
    }).filter(Boolean);
    if (!series.length) return '';
    const legend = `<div class="legend">${series.map((s, i) => `<span data-s="${i}"><i style="background:${s.color}"></i>${esc(nameOf(s.c.ticker))}${s.c.closed ? ' · closed' : ''}</span>`).join('')}</div>`;
    return fitBox('rchart', w => callsSvg(series, w), { w: 640 }, '', legend);
  }
  function callsSvg(series, W) {
    const H = Math.round(Math.max(230, Math.min(340, W * 0.44)));
    const pct = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
    const labs = series.map(s => `${shortT(s.c.ticker)} ${pct(s.pts[s.pts.length - 1][1])}`);
    const L = 38, T = 12, B = 26, R = Math.round(Math.max(...labs.map(l => l.length)) * TXW + 34);
    const all = series.flatMap(s => s.pts);
    const t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0]));
    let lo = Math.min(0, ...all.map(p => p[1])), hi = Math.max(0, ...all.map(p => p[1]));
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const x = tm => L + (tm - t0) / (t1 - t0 || 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const step = niceStep(hi - lo, H < 270 ? 4 : 5); let grid = '';
    for (let g = Math.ceil(lo / step) * step; g <= hi; g += step) {
      const z = Math.abs(g) < step / 1e6;
      grid += `<line class="${z ? 'zero' : 'gl'}" x1="${L}" x2="${W - R}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}"/><text class="yt" x="${L - 8}" y="${(y(g) + 3.8).toFixed(1)}">${z ? '0' : (g > 0 ? '+' : '−') + tickFmt(Math.abs(g), step)}</text>`;
    }
    const days = []; for (let tm = t0; tm <= t1; tm += 864e5) days.push(tm);
    const lines = series.map((s, i) => { const e = s.pts[s.pts.length - 1]; return `<g class="cs${s.c.closed ? ' closed' : ''}" data-s="${i}"><path class="cl" style="stroke:${s.color}" d="${s.pts.map((p, j) => `${j ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('')}"/><circle class="ce" cx="${x(e[0]).toFixed(1)}" cy="${y(e[1]).toFixed(1)}" r="3.5" style="fill:${s.color}"/></g>`; }).join('');
    const ends = spread(series.map((s, i) => { const e = s.pts[s.pts.length - 1]; return { i, s, y: y(e[1]), ex: x(e[0]) }; }), 17, T + 6, H - B - 4);
    const gx = W - R;
    const labels = ends.map(e => `<g class="eg" data-s="${e.i}">${Math.abs(e.ly - e.y) > 2 || gx - e.ex > 8 ? `<path class="lead" d="M${(e.ex + 5).toFixed(1)} ${e.y.toFixed(1)} L${(gx + 3).toFixed(1)} ${e.ly.toFixed(1)}" style="stroke:${e.s.color}"/>` : ''}<line class="ek" x1="${gx + 6}" x2="${gx + 16}" y1="${e.ly.toFixed(1)}" y2="${e.ly.toFixed(1)}" style="stroke:${e.s.color}"/><text class="el" x="${gx + 21}" y="${(e.ly + 4).toFixed(1)}">${esc(labs[e.i])}</text></g>`).join('');
    const id = regChart({ W, H, x0: L, x1: W - R, t0, t1, x, y, fmt: v => `${pct(v)} pts`, series: series.map(s => ({ label: s.label, color: s.color, pts: s.pts })) });
    return `<svg class="rc" data-ch="${id}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Each call's return minus ${esc(K.bench)}'s since it opened, in percentage points">${grid}${monthTicks(days, x, H - 8, W - R)}<text class="zl" x="${L + 6}" y="${(y(0) - 6).toFixed(1)}">${esc(K.bench)} = 0</text>${lines}${labels}${hairs(T, H - B)}</svg>`;
  }

  const ZSHORT = { add: 'Add zone', buy: 'Buy zone', hold: 'Hold', above: 'No adding', trim: 'Trim zone' };

  // ---------- Signals (desk.js `brain`, written by desk/build.py from desk/plan.py and desk/setups.py) ----------
  // The tide, what needs a look, one card per name with its state against its lines, the trade lab and the voices.
  // No money here since 5 Dec 2026: sizing, cash and positions live in the separate portfolio dashboard, which
  // reads the desk's one-way feed (desk/store/signals.json).
  const B = (K && K.brain) || {};
  const TIDE = { in: 'Tide in', turning: 'Tide turning', out: 'Tide out', unknown: 'Tide unknown' };
  const WL = '<i class="wl" title="On the watchlist">watchlist</i>';
  // SEC filings (desk/filings.py, Phase 2, 5 Dec 2026): share sales, open-market insider trades, late notices.
  // Information only, not tested yet: nothing here moves a line or freezes a name.
  const FIL = (K && K.filings) || {};
  const usdS = v => v == null ? 'amount not given' : v >= 1e9 ? `$${(v / 1e9).toFixed(2)}bn` : v >= 1e6 ? `$${(v / 1e6).toFixed(2)}m` : `$${Math.round(v / 1e3)}k`;
  const KIND = { shares: 'new shares', convertible: 'convertible', unclear: 'open it', unread: 'not read yet', registration: 'registration', resale: 'holders selling', unregistered: 'private placement' };
  function filLine(t) {
    const f = (FIL.names || {})[t];
    if (!f) return '';
    if (!f.covered) return `<div class="nc-fil muted">${esc(f.label || 'Filings: not covered')}</div>`;
    const bits = [];
    if (f.lastShareSale) bits.push(`share sale ${fmtDate(f.lastShareSale.date)} (${esc(f.lastShareSale.form)}${KIND[f.lastShareSale.kind] ? ', ' + KIND[f.lastShareSale.kind] : ''})${f.shareSales12m > 1 ? `, ${f.shareSales12m} in 12 months` : ''}`);
    if (f.lastInsiderBuy) bits.push(`insider buy ${usdS(f.lastInsiderBuy.valueUSD)} ${fmtDate(f.lastInsiderBuy.date)}`);
    if (f.lastInsiderSell) bits.push(`insider sale ${usdS(f.lastInsiderSell.valueUSD)} ${fmtDate(f.lastInsiderSell.date)}${f.lastInsiderSell.plan10b5 ? ' (pre-set plan)' : ''}`);
    if (f.late12m) bits.push(`${f.late12m} late-filing notice${f.late12m > 1 ? 's' : ''}`);
    const pend = f.insiderPending ? ` · ${f.insiderPending} insider form${f.insiderPending > 1 ? 's' : ''} still to read` : '';
    return `<div class="nc-fil" title="SEC filings, 12 months. Information only, not tested yet."><b>SEC</b> ${bits.length ? bits.join(' · ') : f.insiderPending ? 'no share sale in 12 months; insider trades not read yet' : 'no share sale or insider market trade in 12 months'}${pend}</div>`;
  }
  function ccCard(r) {
    const lv = LV[r.ticker], L = r.levels || {}, cur = r.currency || '';
    let where = '';
    if (r.state === 'frozen') where = `Closed at ${num(r.frozen.close)} on ${fmtDate(r.frozen.since)}, below the break line ${num(r.frozen.line)}. No buying until it closes back above.`;
    else if (r.state === 'trigger') where = `Closed above the trigger ${num(L.buyAbove)}: the plan's buy-on-strength step.`;
    else if (r.state === 'exit1' || r.state === 'exit2') where = `Closed below its exit step ${r.state.slice(-1)} line ${num(L[r.state])}.`;
    else if (r.distBuy != null) where = r.distBuy <= 0 ? `In the zone: buy line ${num(L.buyBelow)}${L.addBelow != null ? `, add line ${num(L.addBelow)}` : ''}` : `${r.distBuy.toFixed(1)}% above its ${r.action === 'watch' ? 'revisit level' : 'buy line'} ${num(L.buyBelow)}`;
    const exits = L.exit1 != null ? `<div class="nc-note">Capped: exit steps ${num(L.exit1)}${L.exit2 != null ? ` and ${num(L.exit2)}` : ''} on a daily close${L.buyBack != null ? `, buy back above ${num(L.buyBack)}` : ''}.</div>` : '';
    return `<a class="nc st-${esc(r.state)}" href="#c/${encodeURIComponent(r.ticker)}">
      <div class="nc-top"><b>${esc(shortT(r.ticker))}</b><span>${esc(r.name.split(' (')[0])}</span>${r.onWatchlist ? WL : ''}<em class="stt">${esc(r.stateText)}</em></div>
      <div class="nc-px"><b>${r.price == null ? 'no price' : num(r.price) + ' ' + esc(cur)}</b>${r.swing ? `<small>typical day ±${r.swing}%</small>` : ''}${r.priceFrom && r.priceFrom !== 'sheet' ? `<small>${esc(r.priceFrom)}</small>` : ''}</div>
      ${lv && lv.buyBelow != null ? `<div class="nc-chart">${zoneChart(r.ticker, lv, { w: 280, h: 46, days: 66, tight: true })}</div>` : ''}
      <div class="nc-where">${where}${L.breakBelow != null && r.state !== 'frozen' ? ` · break line ${num(L.breakBelow)}` : ''}</div>
      ${exits}
      ${r.note ? `<div class="nc-note">${esc(r.note)}</div>` : ''}
      ${r.next ? `<div class="nc-next"><b>${dayDiff(todayMYT, r.next.date) <= 0 ? 'today' : dayDiff(todayMYT, r.next.date) + 'd'}</b> ${esc(r.next.text)}</div>` : ''}
      ${filLine(r.ticker)}
    </a>`;
  }
  // The tape (desk/tape.py, Phase 3, 5 Dec 2026): official factory numbers the day they print. Korea chip exports,
  // the Taiwan panel's monthly revenue (exchange tables, checked by the exchanges' open-data feeds), DRAM and NAND
  // contract price direction from TrendForce. Information only, not tested yet. Private: never on the public site.
  const TP = (K && K.tape) || null;
  const SC = (K && K.scan) || null;   // the discovery scan (desk/scan.py): layer temperatures, leads, the crowd read
  function tpMonth(p) { return /^\d{4}-\d{2}$/.test(p || '') ? `${MONTHS[+p.slice(5, 7) - 1]} ${p.slice(0, 4)}` : /^\d{4}Q\d$/.test(p || '') ? `${p.slice(-1)}Q${p.slice(2, 4)}` : esc(p || ''); }
  function tpVal(e) {
    if (!e) return '—';
    if (e.direction) {
      const r = e.low != null && e.high != null ? [Math.abs(e.low), Math.abs(e.high)].sort((a, b) => a - b) : null;
      const u = (e.unit || '').replace(/^%\s*/, '% ');
      return `${e.direction === 'up' ? 'Rising' : e.direction === 'down' ? 'Falling' : 'Flat'}${r ? ` ${r[0] === r[1] ? r[0] : r[0] + '–' + r[1]}${u.startsWith('%') ? u : ' ' + u}` : ''}`;
    }
    if (e.value == null) return 'not given';
    if (e.unit === 'NT$ m') return e.value >= 1000 ? `NT$${(e.value / 1000).toFixed(1)}bn` : `NT$${Math.round(e.value)}m`;
    if (e.unit === 'US$ bn') return `US$${e.value.toFixed(2)}bn`;
    return `${num(e.value)} ${esc(e.unit || '')}`;
  }
  function tpSpark(pts, w, h) {
    const v = pts.map(p => p.value).filter(x => x != null);
    if (v.length < 2) return '<span class="muted small">history builds monthly</span>';
    const lo = Math.min(...v), hi = Math.max(...v), sx = (w - 6) / (v.length - 1), sy = hi > lo ? (h - 6) / (hi - lo) : 0;
    const xy = v.map((x, i) => [3 + i * sx, h - 3 - (x - lo) * sy]);
    const last = xy[xy.length - 1];
    return `<svg class="tp-spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="Revenue, ${esc(tpMonth(pts[0].period))} to ${esc(tpMonth(pts[pts.length - 1].period))}"><title>${esc(tpMonth(pts[0].period))} to ${esc(tpMonth(pts[pts.length - 1].period))}: low ${esc(tpVal(Object.assign({}, pts[0], { value: lo })))}, high ${esc(tpVal(Object.assign({}, pts[0], { value: hi })))}</title><polyline points="${xy.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ')}"/><circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="2.4"/></svg>`;
  }
  function tapeSection() {
    if (!TP || !TP.series) return '';
    const S = Object.fromEntries(TP.series.map(s => [s.id, s]));
    const lastOf = s => s && s.points.length ? s.points[s.points.length - 1] : null;
    const wk3 = daysAgo(21);
    const prints = [];
    TP.series.forEach(s => s.points.forEach(p => { if (!p.backfill && (p.date || '') >= wk3) prints.push(Object.assign({ s }, p)); }));
    prints.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.s.id.localeCompare(b.s.id));
    const who = s => s.group === 'taiwan' ? esc(s.short) : s.group === 'korea' ? `Korea chips, ${esc(s.short)}` : `${esc(s.short)} contract`;
    const strip = prints.length ? `<ol class="tp-strip" aria-label="Newest prints">${prints.slice(0, 12).map(p => `<li><time>${esc(fmtDate(p.date).replace(/ \d{4}$/, ''))}</time><b>${who(p.s)}</b> <span>${tpMonth(p.period)}</span> <em>${tpVal(p)}</em>${p.yoy != null ? ` ${pct(p.yoy)}` : ''}</li>`).join('')}</ol>` : '<p class="muted small">No new print in the last three weeks.</p>';
    const due = TP.due || [], waitKr = due.filter(d => d.agent && d.series.startsWith('kr.') && d.status !== 'in');
    const kr = ['kr.chips.month', 'kr.chips.20d', 'kr.chips.10d'].map(id => S[id]).filter(Boolean);
    const korea = `<div class="tp-box"><h4 class="sub">Korea chip exports</h4><ul class="tp-rows">${kr.map(s => { const e = lastOf(s); return `<li><span>${esc(s.short[0].toUpperCase() + s.short.slice(1))}</span>${e ? `<b>${tpVal(e)}</b><i class="tp-yoy">${e.yoy != null ? pct(e.yoy) + ' y/y' : 'y/y not printed'}</i><small class="tp-note">${tpMonth(e.period)} · ${esc(fmtDate(e.date))} · ${link(e.source, 'source')}${e.note ? ' · ' + esc(e.note) : ''}</small>` : '<small class="muted">not logged yet</small>'}</li>`; }).join('')}</ul>
      <p class="small muted">${waitKr.length ? `Not out yet: ${waitKr.map(d => esc(d.label)).join('; ')}. ` : ''}Next print ${TP.next ? `${esc(fmtDate(TP.next.date))} (${esc(S[TP.next.series] ? S[TP.next.series].short : '')}, ${tpMonth(TP.next.period)})` : '—'}. Customs or the trade ministry, via Yonhap.</p></div>`;
    const mem = ['dram.contract', 'nand.contract'].map(id => S[id]).filter(Boolean);
    const memory = `<div class="tp-box"><h4 class="sub">Memory contract prices</h4><ul class="tp-rows">${mem.map(s => { const e = lastOf(s); return `<li><span>${esc(s.short)}</span>${e ? `<b class="${e.direction === 'up' ? 'up' : e.direction === 'down' ? 'dn' : ''}">${e.direction === 'up' ? '↑' : e.direction === 'down' ? '↓' : '→'} ${tpVal(e)}</b><i class="tp-yoy">${tpMonth(e.period)}</i><small class="tp-note">${esc(fmtDate(e.date))} · ${link(e.source, 'TrendForce')}${e.note ? ' · ' + esc(e.note) : ''}</small>` : '<small class="muted">no TrendForce note logged yet</small>'}</li>`; }).join('')}</ul>
      <p class="small muted">Direction of the next quarter's contract prices, as TrendForce's public notes state it. A range shows only when the note gives one.</p></div>`;
    const order = (D.layers || []).map(l => l.id);
    const panel = (TP.panel || []).slice().sort((a, b) => order.indexOf(a.layer) - order.indexOf(b.layer));
    const twDue = Object.fromEntries(due.filter(d => d.series.startsWith('tw.rev.')).map(d => [d.series, d]));
    const tw = `<h4 class="sub">Taiwan panel: monthly revenue</h4>
      <div class="scroll"><table class="tat tp-tw"><thead><tr><th>Company</th><th>Where on the chain</th><th>Latest month</th><th>Revenue</th><th>vs a year ago</th><th>vs last month</th><th>Two years</th></tr></thead><tbody>
      ${panel.map(p => { const s = S['tw.rev.' + p.code] || { points: [] }, e = lastOf(s), d = twDue['tw.rev.' + p.code];
        const wait = d && d.status !== 'in' ? `<small>${tpMonth(d.period)} ${d.status === 'late' ? 'late, not out yet' : 'not out yet'}</small>` : '';
        return `<tr title="${esc(p.why)}"><td><b>${esc(p.name)}</b><small>${esc(p.code)} · ${esc(p.board === 'otc' ? 'TPEx' : 'TWSE')}</small></td><td>${esc(p.role)}<small>${esc((byLayer[p.layer] || {}).name || p.layer)}</small></td>
          <td>${e ? `${tpMonth(e.period)}${e.checked ? ' <i class="tp-ok" title="Matches the exchange’s open-data feed">✓</i>' : ''}` : '—'}${wait}</td><td class="num">${e ? link(e.source, tpVal(e)).replace(' ↗', '') : '—'}</td><td class="num">${e ? pct(e.yoy) : '—'}</td><td class="num">${e ? pct(e.mom) : '—'}</td><td>${tpSpark(s.points.slice(-24), 120, 26)}</td></tr>`; }).join('')}</tbody></table></div>`;
    const probs = (TP.problems || []).filter(x => (x.at || '') >= daysAgo(2));
    return `<section class="dsec cc-sec tp-sec" id="cc-tape"><h2>The tape</h2>
      <p class="muted small">Official factory numbers the day they print, before anyone relays them. Information only, not tested yet: nothing here moves a line.</p>
      ${strip}<div class="tp-grid">${korea}${memory}</div>${tw}
      <p class="small muted">Taiwan: the exchange's monthly revenue table (TWSE, TPEx), read on every collector run; ✓ means the exchange's open-data feed shows the same figure. Revenue in New Taiwan dollars; hover a row for why the name is on the panel. Panel approved ${TP.approved ? esc(fmtDate(TP.approved)) : ''}.${TP.lastRun ? ` Last read ${esc(fmtMYT(TP.lastRun))}.` : ''}</p>
      ${probs.length ? `<p class="small flag">Could not read: ${probs.map(x => esc(x.text)).join('; ')}. Nothing was estimated.</p>` : ''}</section>`;
  }
  // The labs (Workings) and the voices (the old memos). Signals builds its own tide bar and list since 5 Dec 2026.
  function commandCentre() {
    if (!B.plan) return null;
    const S = B.setups || {};
    const fundLab = (S.fund || []).map(f => `<div class="scroll"><table class="tat"><thead><tr><th>${esc(f.ticker)}: one unit of cash a month since ${esc(fmtDate(f.from))}</th><th>Return on money set aside</th><th>Share invested</th><th>Worst drop</th></tr></thead><tbody>
      ${[['monthly', 'Buy every month, whatever happens'], ['above200', 'Buy only while above the 200-day'], ['washout', 'Buy only after a washout reversal']].map(([k, l]) => `<tr><td>${l}</td><td class="num">${pct(f.modes[k].ret)}</td><td class="num">${f.modes[k].invested}%</td><td class="num">${f.modes[k].worst}%</td></tr>`).join('')}</tbody></table></div>`).join('');

    const lab = (S.lab || {}).rows || [], tk = S.lab ? S.lab.tide : 'out';
    const good = lab.filter(r => r.tradable);
    const orders = (S.orders || []).slice(0, 8), rec = S.record || {};
    const trades = `<section class="dsec cc-sec" id="cc-trades"><h2>Quick trades</h2>
      <div class="watch"><b>${good.length ? `${good.length} setup${good.length > 1 ? 's are' : ' is'} tradable today: ${good.map(r => esc(r.label)).join(', ')}.` : 'No setup is tradable today.'}</b> ${good.length ? '' : `With entries you can really get (an order resting at the line, or the next morning's open) none of the six setups beat simply buying on any day, over ${lab.length ? lab[lab.length - 1].all.n : 0} baseline trades on ${(S.lab || { pool: [] }).pool.length} names.`} Every fill is logged to the paper record below so a setup can prove itself first.</div>
      <div class="scroll"><table class="tat lab"><thead><tr><th>Setup</th><th>Entry</th><th>Trades</th><th>Wins</th><th>Average result</th><th>vs any day</th><th>Tide ${esc(tk)}</th><th>Verdict</th></tr></thead><tbody>
      ${lab.map(r => `<tr class="${r.tradable ? 'ok' : r.setup === 'anyday' ? 'base' : 'no'}"><td title="${esc(r.what)}"><b>${esc(r.label)}</b></td><td>${esc(r.how)}</td><td class="num">${r.all.n}</td><td class="num">${r.all.winRate}%</td><td class="num">${r.all.avgR >= 0 ? '+' : ''}${r.all.avgR.toFixed(2)}R</td><td class="num">${r.all.edge == null ? '—' : (r.all.edge >= 0 ? '+' : '') + r.all.edge.toFixed(2) + 'R'}</td><td class="num">${r[tk] && r[tk].n ? (r[tk].avgR >= 0 ? '+' : '') + r[tk].avgR.toFixed(2) + 'R <small>of ' + r[tk].n + '</small>' : '—'}</td><td>${r.setup === 'anyday' ? 'the bar to beat' : r.tradable ? (r.thin ? 'tradable, thin edge' : 'tradable') : 'no edge'}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">One trade: stop one typical daily range below the entry, target two above (2 for 1), out after 15 sessions. R is the amount risked, so +0.10R means ten sen earned per ringgit risked, on average. A 2-for-1 trade needs to win more than 33% of the time just to break even. Four years of daily bars, no look-ahead, no costs. Position size is set in your portfolio dashboard, not here.</p>
      ${orders.length ? `<h4 class="sub">Order sheet: where a limit order would rest</h4><div class="scroll"><table class="tat"><thead><tr><th>Name</th><th>Limit at</th><th>From price</th><th>Stop</th><th>Target</th><th>Status</th></tr></thead><tbody>
      ${orders.map(o => `<tr class="${o.tradable && !o.blocked ? 'ok' : 'no'}"><td><b>${esc(shortT(o.ticker))}</b> <small>${esc(o.kind)}</small></td><td class="num">${num(o.entry)}</td><td class="num">${o.away == null ? '—' : o.away + '%'}</td><td class="num">${num(o.stop)}</td><td class="num">${num(o.target)}</td><td>${o.blocked ? 'blocked: ' + esc(o.blocked) : o.tradable ? 'tradable' : 'watch only: no edge'}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <p class="small"><b>Paper record</b> since ${rec.since ? esc(fmtDate(rec.since)) : 'today'}: ${rec.closed || 0} closed trade${rec.closed === 1 ? '' : 's'} on tradable setups (${rec.wins || 0} won, ${(rec.totalR || 0) >= 0 ? '+' : ''}${(rec.totalR || 0).toFixed(2)}R), ${rec.open || 0} open.</p></section>`;

    const V = B.voices || [], ch = B.chatter || [], RH = B.rosterHealth || { seats: [], cited: [] };
    const role = h => { const a = K.analysts.find(x => x.handle === h); return a && a.role ? a.role : ''; };
    const mx = Math.max(1, ...ch.map(c => c.share));
    const voices = `<section class="dsec cc-sec" id="cc-voices"><h2>Voices</h2>
      ${V.length ? `<div class="cards v">${V.map(v => `<div class="vc"><div class="nc-top"><b>@${esc(v.handle)}</b><span>${esc(role(v.handle))}</span><em class="stt d-${esc(v.doing.replace(' ', '-'))}">${esc(v.doing)}</em></div><p>${esc(v.note)} ${link(v.url, 'post')}</p>${v.change ? `<p class="small"><b>Changed ${v.change.date ? fmtDate(v.change.date) : ''}:</b> ${esc(v.change.text)}</p>` : ''}${v.conflict ? `<p class="small flag">Conflict of interest: ${esc(v.conflict)}</p>` : ''}</div>`).join('')}</div>` : '<p class="muted small">What each seat is doing (long, hedged, adding, raising cash), with changes and conflicts of interest, is written by the weekly memo. The first one under the new rules is due 14 Nov 2026.</p>'}
      <h4 class="sub">Hedge chatter</h4><p class="muted small">Share of the roster's own posts each week that talk about hedges, shorts or raising cash. A rising bar means the voices are getting defensive.</p>
      <div class="chat">${ch.map(c => `<div title="${c.hedge} of ${c.posts} posts"><i style="height:${Math.round(c.share / mx * 100)}%"></i><b>${c.share}%</b><small>${esc(fmtDate(c.week).replace(/ \d{4}$/, ''))}</small></div>`).join('')}</div>
      <h4 class="sub">Roster health, last 31 days</h4>
      <div class="scroll"><table class="tat"><thead><tr><th>Seat</th><th>Role</th><th>Posts</th><th>Replies</th><th>Median length</th><th>On tracked names</th><th>Hedge talk</th><th>Hit rate</th><th>Edge vs ${esc(K.bench)}</th></tr></thead><tbody>
      ${RH.seats.map(x => `<tr><td>@${esc(x.handle)}</td><td>${esc(role(x.handle))}</td><td class="num">${x.posts}</td><td class="num">${x.replies}</td><td class="num">${x.medianLen}</td><td class="num">${x.onTracked != null ? x.onTracked : '—'}</td><td class="num">${x.hedgeTalk}</td><td class="num">${x.hitRate == null ? '—' : x.hitRate + '%'}</td><td class="num">${pct(x.avgEdge)}</td></tr>`).join('')}</tbody></table></div>
      ${RH.cited.length ? `<p class="small muted">Outside accounts the roster cites most: ${RH.cited.map(c => `@${esc(c.handle)} (${c.bySeats} seats, ${c.times}×)`).join(' · ')}.</p>` : ''}</section>`;

    const md = ((S.fund || [])[0] || {}).modes, plainWins = md && md.monthly.ret >= md.above200.ret && md.monthly.ret >= md.washout.ret;
    const fund = fundLab ? `<section class="dsec cc-sec" id="cc-fund"><h2>Fund lab</h2><p class="muted small">Three ways of stepping into the index fund over the same history: every month, only while above the 200-day average, or only after a washout reversal. ${md ? (plainWins ? 'Plain monthly buying returned the most, so the fund is bought in steps, not timed.' : 'A timing rule returned more than plain monthly buying on this history; one history is not proof.') : ''}</p>${fundLab}</section>` : '';
    return { trades, voices, fund };
  }

  // A horizontal ladder: add zone, accumulate zone, hold band, stop-adding, trim, with today's price marked.
  // With `chartOpt` the bar becomes a real price chart (zoneChart) above the same legend.
  function ladder(t, lv, action, chartOpt) {
    const watch = action && action !== 'accumulate' && action !== 'track';
    const q = (K.quotes || {})[t]; const price = q && q.price;
    const top = lv.stopAbove || lv.buyBelow;
    const trim = lv.trimAbove;
    const pts = [lv.addBelow, lv.buyBelow, top, trim, price].filter(v => v != null);
    const lo = Math.min(...pts) * 0.92, hi = Math.max(...pts) * 1.08, w = v => ((v - lo) / (hi - lo) * 100).toFixed(2);
    const seg = (a, b, cls, label) => b > a ? `<span class="lz ${cls}" style="left:${w(a)}%;width:${(w(b) - w(a)).toFixed(2)}%" title="${esc(label)}"></span>` : '';
    const add = lv.addBelow != null ? lv.addBelow : lv.buyBelow;
    const z = price != null ? zoneOf(price, lv) : null;
    const chart = chartOpt ? zoneChart(t, Object.assign({ action }, lv), chartOpt) : '';
    return `<div class="ladder${chart ? ' with-chart' : ''}" role="img" aria-label="Price ${price != null ? num(price) : 'unknown'} against the zones">
      ${chart || `<div class="lbar">${seg(lo, add, 'z-add', 'add zone')}${seg(add, lv.buyBelow, 'z-buy', 'accumulate zone')}${seg(lv.buyBelow, top, 'z-hold', 'hold')}${seg(top, trim != null ? trim : hi, 'z-above', 'stop adding')}${trim != null ? seg(trim, hi, 'z-trim', 'trim') : ''}
        ${[add, lv.buyBelow, top, trim].filter(v => v != null).map(v => `<span class="ltick" style="left:${w(v)}%"></span>`).join('')}
        ${price != null ? `<span class="lmark" style="left:${w(price)}%"></span>` : ''}</div>`}
      <div class="llegend">${watch ? `<span class="k z-buy"></span>revisit ≤ ${num(lv.buyBelow)}` : `<span class="k z-add"></span>add ≤ ${num(add)} <span class="k z-buy"></span>buy ≤ ${num(lv.buyBelow)} <span class="k z-above"></span>stop adding &gt; ${num(top)}${trim != null ? ` <span class="k z-trim"></span>trim &gt; ${num(trim)}` : ''}`}</div>
      <div class="lnow">${price != null ? `Now ${num(price)} ${esc(lv.currency)} · <b class="zn ${watch ? (z === 'add' || z === 'buy' ? 'buy' : 'hold') : z}">${watch ? (z === 'add' || z === 'buy' ? 'At the revisit level' : 'Above the revisit level') : ZONE[z]}</b> · alerts on` : 'No price in the sheet'}</div>
    </div>`;
  }


  // Zone history: where every name stood on each memo date, judged against that memo's own lines.
  function zoneHistory(m) {
    const memos = K.memos.slice().reverse();
    if (memos.length < 2) return '';
    const closeOn = (t, d) => { let v = null; for (const [hd, hv] of (HIST[t] || [])) { if (hd > d) break; v = hv; } return v; };
    const short = d => `${+d.slice(8)} ${MONTHS[+d.slice(5, 7) - 1]}`;
    const rows = m.accumulate.filter(a => a.levels).map(a => {
      const cells = memos.map(mm => {
        const b = mm.accumulate.find(x => x.ticker === a.ticker), p = b && b.levels ? closeOn(a.ticker, mm.date) : null;
        if (!b || !b.levels) return '<span class="zc0" title="not on the list that week">·</span>';
        if (p == null) return `<span class="zc0" title="no price history">${num(b.levels.buyBelow)}</span>`;
        const watch = b.action === 'watch', z = watch ? (p <= b.levels.buyBelow ? 'buy' : 'hold') : zoneOf(p, b.levels);
        return `<button class="zcell z-${z}${mm.date === m.date ? ' now' : ''}" data-memo="${memos.length - 1 - memos.indexOf(mm)}" title="${esc(shortT(a.ticker))} on ${esc(fmtDate(mm.date))}: ${num(p)}, ${esc(watch ? 'revisit ' : 'buy line ')}${num(b.levels.buyBelow)}, ${esc(ZSHORT[z])}">${num(b.levels.buyBelow)}</button>`;
      }).join('');
      return `<div class="zrow act-${esc(a.action)}"><span class="zname">${tick(a.ticker)}</span>${cells}</div>`;
    }).join('');
    return `<section class="dsec" id="d-history"><h2>Zone history</h2>
      <p class="muted small">Where each name stood on each memo date, coloured by its zone against <b>that week's</b> lines. The number is that week's buy line, so you can see the lines move. Click a column to open that memo.</p>
      <div class="zh" style="--cols:${memos.length}"><div class="zrow zhead"><span></span>${memos.map(mm => `<button class="zdate" data-memo="${memos.length - 1 - memos.indexOf(mm)}">${short(mm.date)}</button>`).join('')}</div>${rows}</div>
      <div class="cp-key"><span class="k z-add"></span>add <span class="k z-buy"></span>buy <span class="k z-hold"></span>hold <span class="k z-above"></span>no adding <span class="k z-trim"></span>trim</div>
    </section>`;
  }

  // The back-tested lines for one name (desk/ta.py): what held, how often, what followed.
  function taBlock(t, compact) {
    const TA = K && K.ta && K.ta.names ? K.ta.names[t] : null;
    if (!TA) return '';
    const rec = h => h.map(x => `<i class="tk ${x.held ? 'ok' : 'no'}" title="${esc(fmtDate(x.d))}: ${x.held ? 'held' : 'broke'} · 10 sessions later ${x.fwd == null ? 'n/a' : (x.fwd >= 0 ? '+' : '') + x.fwd + '%'} · worst ${x.mae}%">${x.held ? '✓' : '✗'}</i>`).join('');
    const row = (r, side) => `<tr class="${side}"><td>${esc(r.label)}${r.kind === 'floor' && r.formed ? `<small>formed ${esc(r.formed.slice(-2).map(fmtDate).join(', '))}</small>` : ''}</td>
      <td class="num">${num(r.value)}</td><td class="num">${r.dist > 0 ? '+' : ''}${r.dist}%</td>
      <td>${r.n ? `<b>${r.held}/${r.n}</b> ${rec(r.hist || [])}${r.recent && r.recent.n ? `<small>last year ${r.recent.held}/${r.recent.n}</small>` : '<small>last year: not tested</small>'}` : '<span class="muted" title="No touch old enough to judge: a touch needs 5 sessions after it">no judged test</span>'}</td>
      <td class="num">${side === 'sup' ? r.shrunk + '%' : ''}</td>
      <td class="num">${r.fwd == null ? '—' : pct(r.fwd)}${r.edge == null ? '' : `<small>${r.edge >= 0 ? '+' : ''}${r.edge} vs trend</small>`}</td>
      <td>${r.last ? fmtDate(r.last) : '—'}</td></tr>`;
    const sup = TA.support.slice(0, compact ? 3 : 5), res = TA.resistance.slice(0, 2);
    return `<div class="ta"><div class="ta-head"><b>Tested lines</b><span class="muted small">Every time the price came down to each line since ${esc(fmtDate(TA.from))} (${TA.bars} sessions; ✓✗ shows the latest eight). ✓ held: no close more than 2% below it in the next 5 sessions. Score: the hold rate, pulled towards the all-names rate for that kind of line when the sample is small.</span></div>
      <div class="scroll"><table class="tat"><thead><tr><th>Line</th><th>Level</th><th>From price</th><th>Record</th><th>Score</th><th>10 sessions after</th><th>Last test</th></tr></thead>
      <tbody>${sup.map(r => row(r, 'sup')).join('')}${res.map(r => row(r, 'res')).join('')}</tbody></table></div>
      ${TA.best ? `<p class="small">Best-tested support with two or more tests: <b>${esc(TA.best)}</b>.</p>` : '<p class="small muted">No line below the price has been tested twice in this window, so the chart cannot vouch for any floor here.</p>'}</div>`;
  }
  function labVerdict(rows) {
    const best = rows[0], ma200 = (rows.find(r => r[0] === 'SMA 200d') || [])[1];
    const coin = rows.every(([, v]) => (v.rate || 0) < 60);
    const shift = ma200 && ma200.recent && ma200.recent.n ? `The 200-day average held ${ma200.rate}% of ${ma200.n} touches over the whole history but only ${ma200.recent.rate}% of ${ma200.recent.n} in the last year: the line that worked in 2023-25 has not worked in this market.` : '';
    return `<div class="watch"><b>What it says.</b> ${coin ? 'No kind of line held much more often than a coin flip.' : ''} The best record is <b>${esc(best[0])}</b> at ${best[1].rate}% of ${best[1].n} touches. ${shift} So a line on its own is not a reason to buy. A tested line is worth more when it has held before on this name, is still holding in the last year, and the stock's own named test still passes.</div>`;
  }
  // Level lab: the pooled record of each kind of line across every name, and what it means.
  function levelLab() {
    const P = K && K.ta && K.ta.pooled; if (!P) return '';
    const rows = Object.entries(P).sort((a, b) => (b[1].rate || 0) - (a[1].rate || 0));
    const rf = s => s && s.n ? `${s.rate}% of ${s.n}` : '—';
    return `<section class="dsec" id="d-lab"><h2>Level lab</h2>
      <p class="muted small">Do moving averages and chart floors actually hold? Every touch of every line on every name in the sheet's price history (about four years of daily bars), tested with no look-ahead. A touch holds if there is no close more than 2% below the line in the next 5 sessions. "vs trend" is the 10-session return after the touch minus that stock's own average 10-session return, so a positive number means the touch added something beyond the trend.</p>
      <div class="scroll"><table class="tat lab"><thead><tr><th>Line</th><th>Touches</th><th>Held</th><th>Last year</th><th>10 sessions after</th><th>vs trend</th><th>Worst dip below</th><th>Line rising</th><th>Line falling</th></tr></thead>
      <tbody>${rows.map(([k, s]) => `<tr><td><b>${esc(k)}</b></td><td class="num">${s.n}</td><td class="num"><span class="bar"><i style="width:${s.rate || 0}%"></i></span>${s.rate}%</td><td class="num">${rf(s.recent)}</td><td class="num">${pct(s.fwd)}</td><td class="num">${pct(s.edge)}</td><td class="num">${s.mae}%</td><td class="num">${rf(s.rising)}</td><td class="num">${rf(s.falling)}</td></tr>`).join('')}</tbody></table></div>
      ${labVerdict(rows)}
      <p class="muted small">Limits: about four years of daily bars (from late 2022; names listed more recently have less). Results are pooled across names that move together, so touches are not independent. Older years may not repeat: compare the "Last year" column with the full record.</p>
    </section>`;
  }
  let stressId = null;
  // The old weekly memos (24 Sep to 5 Dec 2026), superseded by the issue: each memo in full, folded, with a picker.
  function oldMemoHTML(issueDate) {
    const m = K.memos[Math.min(deskIdx, K.memos.length - 1)];
    const open = {}; K.calls.filter(c => !c.closed).forEach(c => { open[c.ticker] = c; });
    const handles = K.analysts.map(a => a.handle);
    const pick = K.memos.length > 1 ? `<select id="memo-pick" aria-label="Memo date">${K.memos.map((x, i) => `<option value="${i}"${i === deskIdx ? ' selected' : ''}>${fmtDate(x.date)}</option>`).join('')}</select>` : '';

    const acc = m.accumulate.map(a => {
      const c = open[a.ticker];
      return `<article class="idea ${esc(a.action)}">
        <div class="idea-head">${tick(a.ticker)}<h3>${esc(a.name)}</h3><span class="pill act-${esc(a.action)}">${esc(a.action === 'track' ? 'watchlist' : a.action)}</span><span class="conf">${esc(a.confidence)} confidence</span></div>
        <p class="thesis">${esc(a.thesis)}</p>
        <dl class="kv">
          <dt>Why it's cheap</dt><dd>${esc(a.whyCheap)}</dd>
          <dt>Valuation</dt><dd>${esc(a.valuation.text)} ${link(a.valuation.source)}</dd>
          <dt>Catalyst</dt><dd>${esc(a.catalyst)}</dd>
          <dt>Accumulate zone</dt><dd>${a.levels ? ladder(a.ticker, a.levels, a.action, { w: 600, h: 190, days: 130, labels: true, call: c }) : ''}${taBlock(a.ticker)}<details class="zone-text"><summary>The memo's reasoning behind the lines</summary>${esc(a.zone)}</details></dd>
          <dt>Kills the idea</dt><dd>${esc(a.invalidation)}</dd>
          ${a.premortem ? `<dt>How it loses money</dt><dd class="premortem">${esc(a.premortem)}</dd>` : ''}
          ${a.test ? `<dt>${a.action === 'watch' ? 'Re-entry test' : 'What decides it'}</dt><dd>${esc(a.test.metric)}: ${esc(a.test.threshold)}${a.test.by ? ' · by ' + fmtDate(a.test.by) : ''} ${link(a.test.source, a.test.sourceName)}</dd>` : ''}
          ${c ? `<dt>Scorecard</dt><dd>Opened ${fmtDate(c.opened)} at ${num(c.refAdj || c.refPrice)}${c.refAdj ? '<sup title="adjusted for a share split">s</sup>' : ''} ${esc(c.currency || '')} · now ${num(c.lastPrice)} · ${pct(c.ret)} vs ${esc(K.bench)} ${pct(c.benchRet)}</dd>` : ''}
        </dl>
        <div class="idea-foot">${(a.analysts || []).map(h => `<span class="who">@${esc(h)}</span>`).join('')}${(a.sources || []).map(u => link(u)).join(' ')}</div>
      </article>`;
    }).join('') || '<p class="muted">Nothing meets the bar this week.</p>';

    // Trust weight: 1 until an analyst has 8+ scored calls, then 1 + average edge/20, held between 0.25 and 1.5.
    const W8 = {}; (K.track || []).forEach(a => { W8[a.handle] = a.scored >= 8 && a.avgEdge != null ? Math.min(1.5, Math.max(0.25, 1 + a.avgEdge / 20)) : 1; });
    const lean = b => {
      let n = 0, w = 0, bu = 0, be = 0;
      b.views.forEach(v => { const s = v.stance === 'bull' ? 1 : v.stance === 'bear' ? -1 : 0; n += s; w += s * (W8[v.handle] == null ? 1 : W8[v.handle]); bu += s > 0; be += s < 0; });
      return { n, w, bu, be };
    };
    const leanCell = b => {
      const l = lean(b), cls = l.w > 0.4 ? 'bull' : l.w < -0.4 ? 'bear' : 'mixed';
      return `<td class="lean"><span class="st ${cls}">${l.bu}▲ ${l.be}▼</span><div class="note">record-weighted ${l.w >= 0 ? '+' : ''}${l.w.toFixed(1)}${l.n !== 0 && Math.sign(l.n) !== Math.sign(Math.round(l.w * 10) / 10) ? ' · <em class="flag">flips the headcount</em>' : ''}</div></td>`;
    };
    const cols = handles.filter(h => m.board.some(b => b.views.some(v => v.handle === h)));
    const board = m.board.length ? `<div class="scroll"><table class="board">
      <thead><tr><th>Ticker</th>${cols.map(h => `<th>@${esc(h)}</th>`).join('')}<th>Lean</th><th>Desk read</th></tr></thead>
      <tbody>${m.board.map(b => `<tr><td>${tick(b.ticker)}</td>${cols.map(h => {
        const v = b.views.find(x => x.handle === h);
        return v ? `<td><a class="st ${esc(v.stance)}" href="${esc(v.url)}" target="_blank" rel="noopener" title="${esc(v.note)}">${STANCE[v.stance]}</a><div class="note">${esc(v.note)}</div></td>` : '<td class="muted">·</td>';
      }).join('')}${leanCell(b)}<td class="read">${esc(b.read)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No stances this week.</p>';

    const TR = (K.track || []).filter(a => a.calls), track = analystTable();
    const young = !TR.some(a => a.rows.some(r => r.since < m.date));

    // Stress test: the desk's 0-3 exposure of each name to one shock, with the room each has before its buy line.
    const EX = K.exposures || {}, SH = EX.shocks || [];
    if (stressId == null || !SH.some(x => x.id === stressId)) stressId = SH.length ? SH[0].id : null;
    const stress = SH.length && deskIdx === 0 ? (() => {
      const sh = SH.find(x => x.id === stressId);
      const rows = m.accumulate.map(a => {
        const e = (EX.rows || {})[a.ticker], lv = LV[a.ticker] || a.levels, p = ((K.quotes || {})[a.ticker] || {}).price;
        if (!e) return null;
        const d = lv && p != null ? (p / lv.buyBelow - 1) * 100 : null;
        return { a, x: e[stressId] || 0, d, z: lv && p != null ? zoneOf(p, lv) : null };
      }).filter(Boolean).sort((p, q) => q.x - p.x || (p.d == null) - (q.d == null) || p.d - q.d);
      const hit = rows.filter(r => r.x >= 2 && r.a.action !== 'watch'), safe = rows.filter(r => r.x === 0 && r.a.action !== 'watch');
      const calls = hit.filter(r => r.a.action === 'accumulate').length, openCalls = rows.filter(r => r.a.action === 'accumulate').length;
      return `<section class="dsec" id="d-stress"><h2>Stress test</h2>
        <p class="muted small">Pick a shock. Names are ordered by how directly it hits them (the desk's judgement, 0 to 3, not measured) and then by how close they already sit to their buy line. No return is forecast: it shows where the desk's names are exposed and which named test would tell you first.</p>
        <div class="shocks" role="tablist">${SH.map(x => `<button role="tab" data-shock="${esc(x.id)}" aria-selected="${x.id === stressId}">${esc(x.label)}</button>`).join('')}</div>
        <p class="shock-text">${esc(sh.text)}</p>
        <p class="shock-sum"><b>${calls} of ${openCalls}</b> open call${calls === 1 ? ' is' : 's are'} directly exposed (2 or 3), and <b>${safe.length}</b> row${safe.length === 1 ? '' : 's'} on the list ${safe.length === 1 ? 'is' : 'are'} untouched.</p>
        <div class="scroll"><table class="stress"><tbody>${rows.map(r => `<tr class="st-row act-${esc(r.a.action)}"><td>${tick(r.a.ticker)}</td><td>${esc(r.a.name)}</td><td class="exp x${r.x}" title="exposure ${r.x} of 3">${'●'.repeat(r.x)}${'○'.repeat(3 - r.x)}</td><td class="num">${r.d == null ? '<span class="muted">no price</span>' : r.d <= 0 ? 'in zone' : '+' + r.d.toFixed(1) + '% to buy line'}</td><td class="muted small">${r.a.test ? esc(r.a.test.metric) : esc(r.a.invalidation)}</td></tr>`).join('')}</tbody></table></div>
      </section>`;
    })() : '';

    const until = deskIdx > 0 ? K.memos[deskIdx - 1].date : (issueDate || '9999-12-31');
    const evs = (K.events || []).filter(e => e.date >= m.date && e.date < until).sort((x, y) => y.date.localeCompare(x.date));
    const events = eventsHTML(evs);

    const mk = m.market;
    const movers = (mk.movers || []).length ? `<table class="movers"><tbody>${mk.movers.map(x => `<tr><td>${tick(x.ticker)}</td><td class="num">${pct(x.chg1w)}</td><td>${esc(x.why || '')} ${link(x.source)}</td></tr>`).join('')}</tbody></table>` : '';
    const posn = (mk.positioning || []).length ? `<ul class="devlist">${mk.positioning.map(x => `<li>${esc(x.text)} ${link(x.source)}</li>`).join('')}</ul>` : '';
    const cal = (mk.calendar || []).length ? `<ul class="devlist">${mk.calendar.map(x => `<li><time>${fmtDate(x.date)}</time>${esc(x.event)} ${link(x.source)}</li>`).join('')}</ul>` : '';

    const cc = deskIdx === 0 ? commandCentre() : null;
    return `<div class="wk-band wk-old"><h2 class="wk-h" id="w-old">Old memos</h2>
      <p class="i-super">Superseded. These are the weekly memos the issue replaced on ${issueDate ? fmtDate(issueDate) : '5 Dec 2026'}. Their calls and lines no longer stand; they stay readable, losses included. ${pick}</p>
      <div class="wk-oldhead"><p class="memo-meta">Memo of ${fmtDate(m.date)} · posts ${fmtDate(m.window.from)} to ${fmtDate(m.window.to)}</p><h3>${esc(m.headline)}</h3></div>
      ${events ? `<section class="dsec" id="d-since"><h2>Since this memo</h2><p class="muted small">Event updates between this memo and the next. They could move the alert levels; only the weekly memo opened or closed calls.</p>${events}</section>` : ''}
      <section class="dsec" id="d-picture"><h2>1 · The supply-chain picture</h2>
        <div class="two"><div><h4>Now</h4>${paras(m.picture.now)}</div><div><h4>Next</h4>${paras(m.picture.next)}</div></div></section>
      <section class="dsec" id="d-list"><h2>2 · Accumulate list</h2>
        <p class="muted small">The lines as that memo drew them. Prices from the Google Sheet${K.pricesAsOf ? ' as of ' + esc(K.pricesAsOf.slice(0, 10)) : ''}.</p>${acc}</section>
      <section class="dsec" id="d-board"><h2>3 · Analyst board</h2><p class="muted small">Each cell links to the post. <b>Lean</b> counts the heads, then re-weights each by that analyst's record against ${esc(K.bench)}: weight 1 until 8 scored calls, then 1 + average edge ÷ 20, held between 0.25 and 1.5. A lean that flips the headcount means the track record disagrees with the crowd. It is a rule of thumb, not a forecast.</p>${board}</section>
      ${cc ? cc.voices : ''}
      <section class="dsec" id="d-track"><h2>Analyst track record</h2><p class="muted small">Every stance on the board, from the day it was first recorded, against ${esc(K.bench)}. A bull call earns the stock's move minus ${esc(K.bench)}'s; a bear call the reverse; mixed calls are not scored. Local-currency returns, adjusted for share splits. Frozen on the switch to the issue.${young ? ' Everything was recorded this week, so it all reads 0% for now.' : ''}</p>${track}</section>
      ${stress}
      <section class="dsec" id="d-wrap"><h2>4 · Market wrap</h2>${paras(mk.summary)}${movers}${posn ? '<h4 class="sub">Positioning: squeeze or re-rating?</h4>' + posn : ''}${cal ? '<h4 class="sub">Coming up</h4>' + cal : ''}</section>
      <section class="dsec pushback" id="d-pushback"><h2>The desk's pushback</h2><p class="muted small">Every analyst on the roster leans bullish. This is the other side.</p>${paras(m.pushback)}</section>
      ${m.flags.length ? `<section class="dsec" id="d-flags"><h2>Flags</h2><ul>${m.flags.map(f => `<li>${esc(f)}</li>`).join('')}</ul></section>` : ''}
    </div>`;
  }

  // ---------- Workings (rebuilt 5 Dec 2026): the issue's full working first, the labs, then the old memos ----------
  const EVER = { confirms: 'Confirms the call', mixed: 'Mixed', breaks: 'Breaks the call' };
  function eventsHTML(evs) {
    return evs.map(e => `<article class="event ${esc(e.verdict)}">
        <div class="idea-head">${tick(e.ticker)}<h3>${esc(e.event)}</h3><span class="pill ver-${esc(e.verdict)}">${EVER[e.verdict] || esc(e.verdict)}</span><time>${fmtDate(e.date)}</time></div>
        <p class="thesis">${esc(e.headline)}</p>${paras(e.summary)}
        ${(e.numbers || []).length ? `<ul class="nums">${e.numbers.map(n => `<li>${esc(n.text)} ${link(n.source)}</li>`).join('')}</ul>` : ''}
        ${e.callImpact ? `<p><b>Call:</b> ${esc(e.callImpact)}</p>` : ''}
        ${e.levels ? ladder(e.ticker, e.levels, 'accumulate', { w: 600, h: 170, days: 90, labels: true }) : ''}
        <div class="idea-foot">${(e.sources || []).map(u => link(u)).join(' ')}</div></article>`).join('');
  }
  const srcList = us => `<ul class="i-list">${(us || []).map(u => `<li>${srcLink(u, u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 80))}</li>`).join('')}</ul>`;
  const kv = (k, v) => v ? `<dt>${k}</dt><dd>${v}</dd>` : '';
  function wkIdea(x, fcs) {
    const q = (K.quotes || {})[x.ticker] || {}, cur = x.currency || q.currency || '', nc = x.nextCheck || {}, so = x.secondOpinion || {};
    const cap = CAPW[x.verdict] || 'Price line', lvI = LV[x.ticker];
    const rec = ((K.record || {}).ideas || []).find(i => i.ticker === x.ticker && !i.closedOn);
    const recText = !rec ? '' : rec.mark ? `Opened ${fmtDate(rec.opened)}; entry ${num(rec.entry.price)} on ${fmtDate(rec.entry.date)}. ${pct(rec.mark.ret)} against ${esc(benchName())} ${pct(rec.mark.benchRet)}: ${ptsOf(rec.mark.excess)} points.`
      : rec.note ? esc(rec.note) : `Opened ${fmtDate(rec.opened)}; not priced yet. It waits for the first daily close after the issue.`;
    const chart = lvI && lvI.buyBelow != null ? zoneChart(x.ticker, lvI, { w: 600, h: 170, days: 130, labels: true, focus: true, capTag: cap }) : '';
    const fc = (x.forecasts || []).map(f => fcRow(Object.assign({ ticker: x.ticker }, f, fcs[(f.q || '').trim()] || {}), true)).join('');
    return `<details class="dsec wk-idea" id="w-${esc(x.ticker)}">
      <summary><div class="wk-sum"><div class="a-top"><h3>${esc(x.name)}</h3><span class="tk">${esc(x.ticker)}</span></div>
        <p class="i-pills">${vPill(x.verdict)}<span class="pillx">${hzText(x.horizon, x.until)}</span><span class="pillx">${esc(x.confidence || '')} confidence</span>${x.crowd ? `<span class="pillx">${CROWD_WORD[x.crowd] || esc(x.crowd)}</span>` : ''}</p>
        <p class="wk-plain">${esc(x.plain || '')}</p></div>${objectSVG(x.ticker)}</summary>
      <div class="wk-body">
        <dl class="i-nums"><div><dt>Last</dt><dd>${num(q.price)} <small>${esc(cur)}</small></dd></div><div><dt>${esc(cap)}</dt><dd>${num(x.buyUpTo)} <small>${esc(cur)}</small></dd></div>
          <div><dt>${x.exitBelow != null ? 'Exit below' : 'Where it is'}</dt><dd>${x.exitBelow != null ? `${num(x.exitBelow)} <small>${esc(cur)}</small>` : `<small>${esc(vsBuy(q.price, x.buyUpTo))}</small>`}</dd></div></dl>
        ${chart}
        <dl class="wk-kv">
          ${kv('What the price assumes', esc(x.assumes))}
          ${x.valuation ? kv('Valuation', `${esc(x.valuation.text)} ${link(x.valuation.source)}`) : ''}
          ${kv('Where the desk differs', esc(x.think))}
          ${kv('Why now', esc(x.whyNow))}
          ${kv('What ends it', esc(x.exitIf))}
          ${kv('Next check', nc.what ? `<b>${nc.date ? fmtDate(nc.date) : 'No date'}:</b> ${esc(nc.what)}. ${esc(nc.threshold || '')} ${link(nc.source)}` : '')}
          ${kv(`How the ${esc(cap.toLowerCase())} price was set`, esc(x.buyUpToLogic))}
          ${kv('The case against', esc(x.caseAgainst))}
          ${kv('The crowd', x.crowd ? `${CROWD_WORD[x.crowd] || esc(x.crowd)}. ${esc(x.crowdWhy || '')}` : '')}
          ${kv('In the record', recText)}
        </dl>
        ${fc ? `<h4 class="sub">Forecasts the record will score</h4><ol class="fcs">${fc}</ol>` : ''}
        ${so.how ? `<h4 class="sub">The blind second opinion</h4><p class="wk-so">${so.date ? `<b>${fmtDate(so.date)}.</b> ` : ''}${esc(so.how)}.${so.verdict ? ` Their verdict: ${esc(so.verdict)}.` : ''}${so.checked ? ` Checked: ${esc(so.checked)}` : ''}</p>` : ''}
        <details class="i-fold"><summary>Sources (${(x.sources || []).length})</summary>${srcList(x.sources)}</details>
      </div></details>`;
  }
  function wkTrack(a) {
    const T = a.test, U = a.upside;
    return `<details class="dsec wk-idea wk-track" id="w-${esc(a.ticker)}">
      <summary><div class="wk-sum"><div class="a-top"><h3>${esc(a.name.split(' (')[0])}</h3><span class="tk">${esc(a.ticker)}</span></div>
        <p class="i-pills"><span class="pillx">Watchlist</span>${a.confidence ? `<span class="pillx">${esc(a.confidence)} confidence</span>` : ''}</p>
        <p class="wk-plain">${esc(firstSentence(a.thesis || ''))}.</p></div></summary>
      <div class="wk-body">
        ${a.levels ? ladder(a.ticker, a.levels, a.action, { w: 600, h: 170, days: 130, labels: true }) : ''}
        <dl class="wk-kv">
          ${kv('The case', esc(a.thesis))}
          ${kv('Why it could be cheap', esc(a.whyCheap))}
          ${a.valuation ? kv('Valuation', `${esc(a.valuation.text)} ${link(a.valuation.source)}`) : ''}
          ${kv('Catalyst', esc(a.catalyst))}
          ${kv('How the lines were drawn', esc(a.zone))}
          ${kv('Kills the idea', esc(a.invalidation))}
          ${T ? kv('What decides it', `${esc(T.metric)}: ${esc(T.threshold)}${T.by ? ` · by ${fmtDate(T.by)}` : ''} ${link(T.source, T.sourceName)}`) : ''}
          ${U ? kv('Upside case', `${esc(U.case)}${U.multiple ? ` About ${esc(U.multiple)}x by ${esc(U.by || '—')}.` : ''} ${esc(U.math || '')} ${(U.sources || []).map(u => link(u)).join(' ')}`) : ''}
          ${(a.milestones || []).length ? kv('Milestones', `<ul class="i-list">${a.milestones.map(s => `<li>${esc(s.what)} <span class="muted">(${esc(s.status || 'pending')})</span> ${link(s.source)}</li>`).join('')}</ul>`) : ''}
          ${(a.analysts || []).length ? kv('Analysts on it', a.analysts.map(h => `@${esc(h)}`).join(', ')) : ''}
        </dl>
        ${taBlock(a.ticker, true)}
        ${(a.sources || []).length ? `<details class="i-fold"><summary>Sources (${a.sources.length})</summary>${srcList(a.sources)}</details>` : ''}
      </div></details>`;
  }
  let oldPending = false;
  function renderDesk() {
    const el = $('#memo');
    if (!K || !K.memos || !K.memos.length) { el.innerHTML = '<p class="empty">No desk memo yet. The collector is gathering posts; the first issue appears after the weekly run.</p>'; return; }
    const replay = (K.issueHistory || []).find(x => x.date === location.hash.split('/')[1]);
    if (replay) {
      el.innerHTML = `<header class="pg-head"><p class="kicker">Workings · ${fmtDate(replay.date)}</p>
        <h1>Evidence behind this issue</h1><p class="dek">Published arguments, sources and price history through this date.
        <a href="#week/issue/${replay.date}">Full issue</a> · <a href="#week/weekly/${K.issueHistory.filter(x => x.date <= replay.date && x.kind === 'weekly').at(-1)?.date || ''}">Weekly review</a> · <a href="#workings">Latest research &amp; tests</a></p></header>
        <section class="dsec"><h2>Supply chain</h2>${(replay.chain || []).map(c => `<p><b>${esc(layerName(c.layer))}</b> ${esc(c.line)} ${srcLink(c.source)}</p>`).join('')}</section>
        <section class="dsec"><h2>Published ideas</h2>${(replay.ideas || []).map(i => ideaCard(i,replay.date)).join('')}</section>`;
      wireLensTabs(el);
      arrive(el);
      return;
    }
    const keep = [...el.querySelectorAll('details[open][id], .fold.open[id]')].map(n => n.id);
    const x = K.issue, cc = commandCentre();
    const labs = `${levelLab()}${cc ? cc.trades + cc.fund : ''}`;
    const labBand = labs ? `<div class="wk-band"><h2 class="wk-h" id="w-labs">The labs</h2><p class="muted small wk-note">Does timing work at all? The desk's own back-tests, kept up to date by every build. Information, not signals: no line here is tradable unless its lab says so.</p>${labs}</div>` : '';
    if (!x) {
      el.innerHTML = `<header class="pg-head"><p class="kicker">Workings</p><h1>No issue yet.</h1><p class="dek">The old memos are below.</p></header>${labBand}${oldMemoHTML(null)}`;
    } else {
      const fcs = {}; ((K.record || {}).forecasts || []).forEach(f => { fcs[(f.q || '').trim()] = f; });
      const ideas = x.ideas || [], opps = x.opportunities || [], track = x.track || [];
      const since = (K.events || []).filter(e => e.date >= x.date).sort((a, b) => b.date.localeCompare(a.date));
      const moved = (K.changes || []).filter(c => c.kind !== 'issue');
      const alerts = (K.alerts || []).filter(a => (a.at || '').slice(0, 10) >= x.date).slice(0, 8);
      const extraFc = (x.forecasts || []).map(f => fcRow(Object.assign({}, f, fcs[(f.q || '').trim()] || {}))).join('');
      const settled = (x.resolved || []).length;
      const cal = (x.calendar || []).slice().sort((a, b) => a.date.localeCompare(b.date));
      const kind = x.kind === 'monthly' ? 'monthly issue' : x.kind === 'update' ? 'update' : 'issue';
      el.innerHTML = `<header class="pg-head"><p class="kicker">Workings · the full ${kind} of ${fmtDate(x.date)}</p>
          <h1 class="headline">${esc(x.headline)}</h1>
          <p class="dek">The evidence behind each call. Check the sources, opposing views and forecasts here. The labs show how the rules performed in past tests. <a href="#week/weekly">Compare weekly reviews →</a></p></header>
        <nav class="dnav" aria-label="Workings sections">${[['w-changed', 'What changed'], since.length && ['w-since', 'Since the issue'], ['w-ideas', 'The ideas'], ['w-opps', 'Opportunities'], ['w-chain', 'The chain'], ['w-cal', 'Dates'], track.length && ['w-track', 'Watchlist rows'], labBand && ['w-labs', 'The labs'], ['w-old', 'Old memos']].filter(Boolean).map(([id, l]) => `<button data-jump="${id}">${l}</button>`).join('')}</nav>
        <section class="dsec" id="w-changed"><h2>What changed</h2><ol class="wk-ch">${(x.changed || []).map(c => `<li>${lead(c)}</li>`).join('')}</ol>
          ${moved.length ? `<ul class="chg">${moved.map(c => `<li class="k-${esc(c.kind)}">${esc(c.text)}</li>`).join('')}</ul>` : ''}
          ${alerts.length ? `<h4 class="sub">Price alerts since the issue</h4><ul class="chg">${alerts.map(a => `<li class="k-alert"><time>${esc(fmtMYT(a.at))}</time> ${esc(a.text)}</li>`).join('')}</ul>` : ''}</section>
        ${since.length ? `<section class="dsec" id="w-since"><h2>Since the issue</h2><p class="muted small">Event reads written by the daily check. They can settle forecasts; only an issue changes a verdict.</p>${eventsHTML(since)}</section>` : ''}
        <div class="wk-band"><h2 class="wk-h" id="w-ideas">The ideas, in full</h2><p class="muted small wk-note">Open one for its whole working: what the price assumes, where the desk differs, what ends it, how its price was set, the case against, the forecasts and the blind second opinion. Research support, not advice.</p>
          ${ideas.map(i => wkIdea(i, fcs)).join('') || '<p class="muted">No idea in this issue.</p>'}</div>
        <section class="dsec" id="w-opps"><h2>Next opportunities</h2><p class="muted small">Found in the official numbers. Each becomes an idea only after a valuation check, a price on the sheet and a blind second opinion.</p>
          ${opps.length ? `<div class="wk-opps">${opps.map(o => `<article class="wk-opp"><div class="a-top"><h3>${esc(o.name)}</h3><span class="tk">${esc(o.ticker)}</span></div>
            <p class="i-pills"><span class="pillx">${esc(layerName(o.layer))}</span>${o.crowd ? `<span class="pillx">${CROWD_WORD[o.crowd] || esc(o.crowd)}</span>` : ''}</p>
            <p>${esc(o.what)}</p><p class="i-next"><b>Check by ${o.by ? fmtDate(o.by) : '—'}:</b> ${esc(o.check || '')}</p>${(o.sources || []).length ? `<p class="wk-src">${o.sources.map(u => link(u)).join(' ')}</p>` : ''}</article>`).join('')}</div>` : '<p class="muted">Nothing new worth adding this week.</p>'}</section>
        <section class="dsec" id="w-chain"><h2>The chain, layer by layer</h2><p class="muted small">The issue's read of each layer, from Taiwan's monthly sales and the official export numbers. Where the desk overrides the rule, the rule's own read is shown. The scan's numbers are in Signals.</p>
          <ul class="i-chain">${(x.chain || []).map(c => `<li class="t-${esc(c.temp)}"><span class="i-temp"><i></i>${TEMP_WORD[c.temp] || esc(c.temp)}</span><b>${esc(layerName(c.layer))}</b><span>${esc(c.line)}${c.ruleTemp && c.ruleTemp !== c.temp ? ` <span class="muted">(the numbers alone say ${esc((TEMP_WORD[c.ruleTemp] || c.ruleTemp).toLowerCase())})</span>` : ''} ${srcLink(c.source)}</span></li>`).join('')}</ul></section>
        <section class="dsec" id="w-cal"><h2>Dates the issue is watching</h2>
          ${cal.length ? `<ul class="devlist wk-cal">${cal.map(c => `<li><time>${fmtDate(c.date)}</time>${c.ticker ? `<b class="tkr">${esc(shortT(c.ticker))}</b> ` : ''}${esc(c.event)} ${link(c.source)}</li>`).join('')}</ul>` : '<p class="muted small">No dates in this issue.</p>'}
          ${extraFc ? `<h4 class="sub">Other forecasts in this issue</h4><ol class="fcs">${extraFc}</ol>` : ''}
          ${settled ? `<p class="small">${settled} forecast${settled === 1 ? '' : 's'} settled in this issue; the Record shows each with its outcome.</p>` : ''}</section>
        ${track.length ? `<div class="wk-band"><h2 class="wk-h" id="w-track">The watchlist rows</h2><p class="muted small wk-note">Tracked names, copied into the issue with support-based lines. Never scored as ideas.</p>${track.map(wkTrack).join('')}</div>` : ''}
        ${labBand}
        ${(K.issues || []).length > 1 ? `<section class="dsec" id="w-issues"><h2>Earlier issues</h2><ul class="devlist">${K.issues.slice(1).map(i => `<li><time>${fmtDate(i.date)}</time>${esc(i.headline || '')}</li>`).join('')}</ul><p class="muted small">Only the newest issue is shown in full here; every issue is kept in the desk's files.</p></section>` : ''}
        ${oldMemoHTML(x.date)}`;
    }
    el.insertAdjacentHTML('beforeend', `<p class="muted small">Collector last ran ${K.collectorLastRun ? esc(fmtMYT(K.collectorLastRun)) : 'never'} · following ${K.analysts.map(a => '@' + esc(a.handle)).join(', ')}</p>`);
    // The labs and the old memos start folded: tap a heading (or a button in the bar) to open one.
    el.querySelectorAll('.wk-band > section.dsec').forEach(s => {
      const h = s.querySelector(':scope > h2'); if (!h) return;
      s.classList.add('fold'); h.setAttribute('role', 'button'); h.setAttribute('tabindex', '0'); h.setAttribute('aria-expanded', 'false');
    });
    keep.forEach(id => { const n = document.getElementById(id); if (!n || !el.contains(n)) return; if (n.tagName === 'DETAILS') n.open = true; else { n.classList.add('open'); const h = n.querySelector(':scope > h2'); if (h) h.setAttribute('aria-expanded', 'true'); } });
    motion(el);
    const sel = $('#memo-pick');
    if (sel) sel.addEventListener('change', () => { deskIdx = +sel.value; renderDesk(); const h = $('#w-old'); if (h) h.scrollIntoView({ block: 'start' }); });
    if (oldPending) { oldPending = false; setTimeout(() => { const h = $('#w-old'); if (h) h.scrollIntoView({ block: 'start' }); }, 0); }
  }
  // ---------- This week · Record · Signals ----------
  // This week is the issue: one verdict, what changed, the calls, the record, where the squeeze is, what is next.
  // It shows only the desk's own calls and watch names: the watchlist and the fund plan live in Signals. No money anywhere.
  const isCall = a => a.action === 'accumulate';
  const isWatch = a => a.action === 'watch' && a.sleeve !== 'fund';
  const isMine = (m, t) => m.accumulate.some(a => a.ticker === t && !isCall(a) && !isWatch(a));
  function closeOn(t, d) { let v = null; for (const [hd, hv] of (HIST[t] || [])) { if (hd > d) break; v = hv; } return v; }
  // "The binding constraint has not moved: memory ... are short." -> lead in bold, the rest plain.
  function lead(p) { const x = /^(.{12,}?[.:])\s+(.+)$/.exec(p); return x ? `<b>${esc(x[1])}</b> <span class="rest">${esc(x[2])}</span>` : esc(p); }
  function money(v, cur) { return v == null ? '—' : `${num(v)} <small>${esc(cur || '')}</small>`; }

  // The record in three numbers: calls ahead of the benchmark, average gap, timing setups that passed the lab.
  function recordStats() {
    const rows = (K.calls || []).filter(c => c.ret != null && c.benchRet != null).map(c => Object.assign({ edge: c.ret - c.benchRet }, c));
    const S = B.setups || {}, lab = ((S.lab || {}).rows || []).filter(r => r.setup !== 'anyday');
    return {
      rows, n: rows.length, ahead: rows.filter(r => r.edge > 0).length,
      avg: rows.length ? rows.reduce((s, r) => s + r.edge, 0) / rows.length : null,
      labN: lab.length, labPassed: lab.filter(r => r.tradable).length,
      fund: (S.fund || [])[0] || null, split: rows.some(r => r.refAdj)
    };
  }
  function sgn(v, d) { return v == null ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d == null ? 1 : d)}`; }
  function bigNumbers(st) {
    return `<div class="bignums">
      <div><b class="serif">${st.ahead} of ${st.n}</b><span>calls ahead of ${esc(K.bench)}</span></div>
      <div><b class="serif ${st.avg >= 0 ? 'up' : 'dn'}">${sgn(st.avg)}</b><span>points ${st.avg >= 0 ? 'ahead of' : 'behind'} ${esc(K.bench)}, on average</span></div>
      ${st.labN ? `<div><b class="serif">${st.labPassed} of ${st.labN}</b><span>timing setups passed the back-test</span></div>` : ''}
    </div>`;
  }
  function recordTable(rows, compact) {
    return `<div class="scroll"><table class="rec"><thead><tr><th>Call</th><th class="op">Opened</th>${compact ? '' : '<th class="r">From</th><th class="r">Now / exit</th>'}<th class="r">Call</th><th class="r">${esc(K.bench)}</th><th class="r">Ahead / behind</th>${compact ? '' : '<th>Status</th>'}</tr></thead><tbody>
      ${rows.slice().sort((a, b) => b.opened.localeCompare(a.opened)).map(c => `<tr><td><a href="#c/${encodeURIComponent(c.ticker)}">${esc(nameOf(c.ticker).split(' (')[0])}</a></td><td class="num op">${fmtDate(c.opened)}</td>
        ${compact ? '' : `<td class="num r">${num(c.refAdj || c.refPrice)}${c.refAdj ? '<sup title="adjusted for a share split">s</sup>' : ''}</td><td class="num r">${num(c.closed ? c.closed.price : c.lastPrice)}</td>`}
        <td class="num r ${c.ret >= 0 ? 'up' : 'dn'}">${sgn(c.ret)}%</td><td class="num r">${sgn(c.benchRet)}%</td><td class="num r ${c.edge > 0 ? 'up' : 'dn'}">${sgn(c.edge)}</td>
        ${compact ? '' : `<td>${c.closed ? 'closed ' + fmtDate(c.closed.date) : 'open'}</td>`}</tr>`).join('')}</tbody></table></div>`;
  }
  function honesty(st) {
    const f = st.fund, md = f && f.modes;
    return [st.split ? 'Returns are adjusted for share splits.' : '',
      md ? `In the fund lab, buying ${esc(f.ticker)} every month returned ${sgn(md.monthly.ret)}%, against ${sgn(md.above200.ret)}% and ${sgn(md.washout.ret)}% for the two timing rules, so the fund is bought in steps, not timed.` : '',
      st.labN ? `${st.labPassed === 0 ? 'None' : st.labPassed} of the ${st.labN} quick-trade setups beat buying on any day with entries you could really get.` : '',
      'Calls are opened and closed only by the weekly memo and are never edited after the fact.'].filter(Boolean).join(' ');
  }

  // A call's state for the issue: live from the brain on the latest issue, from that week's close on an old one.
  const STAMP = { frozen: ['Frozen', 'f'], buy: ['Buy zone', 'l'], add: ['Add zone', 'l'], trigger: ['Trigger', 'l'], exit1: ['Exit step', 'f'], exit2: ['Exit step', 'f'] };
  function callState(m, a, latest) {
    const lv = a.levels || {}, cur = (lv.currency || '');
    const r = latest && B.plan ? B.plan.find(x => x.ticker === a.ticker) : null;
    if (r) {
      const [label, cls] = STAMP[r.state] || ['Waiting', 'w'];
      let text;
      if (r.state === 'frozen') text = `Closed ${num(r.frozen.close)} ${esc(cur)} on ${fmtDate(r.frozen.since)}, under its ${num(r.frozen.line)} break line. No buying until it closes back above ${num(lv.buyBelow)}.`;
      else if (r.state === 'buy' || r.state === 'add') text = `${num(r.price)} ${esc(cur)}, inside the buy zone (buy line ${num(lv.buyBelow)}${lv.addBelow != null ? `, add line ${num(lv.addBelow)}` : ''}).${B.tide && B.tide.state === 'out' ? ' Tide out: a first step only.' : ''}`;
      else text = r.price == null ? 'No price in the sheet.' : `${num(r.price)} ${esc(cur)}, ${r.distBuy.toFixed(1)}% above the ${num(lv.buyBelow)} buy line. Nothing to do until it gets there.`;
      return { label, cls, text, state: r.state };
    }
    const p = closeOn(a.ticker, m.date);
    if (p == null || lv.buyBelow == null) return { label: 'On the list', cls: 'w', text: '', state: '' };
    const z = zoneOf(p, lv);
    return z === 'buy' || z === 'add' ? { label: z === 'add' ? 'Add zone' : 'Buy zone', cls: 'l', text: `Closed ${num(p)} ${esc(cur)} that week, inside the buy zone.`, state: z }
      : { label: 'Waiting', cls: 'w', text: `Closed ${num(p)} ${esc(cur)} that week, ${((p / lv.buyBelow - 1) * 100).toFixed(1)}% above the buy line.`, state: 'wait' };
  }
  function callSheet(m, a, latest) {
    const s = callState(m, a, latest), lv = LV[a.ticker] && latest ? LV[a.ticker] : a.levels && Object.assign({ action: a.action, currency: (a.levels || {}).currency }, a.levels);
    const open = (K.calls || []).find(c => c.ticker === a.ticker && !c.closed);
    const chart = lv ? zoneChart(a.ticker, lv, { w: 520, h: 130, days: 90, labels: true, focus: true }) : '';
    return `<article class="sheet st-${esc(s.state)}">
      <div class="sh-top"><span class="tkr">${esc(shortT(a.ticker))}</span><h3>${esc(a.name.split(' (')[0])}</h3><span class="stamp ${s.cls}">${esc(s.label)}</span></div>
      ${s.text ? `<p class="sh-state ${s.cls}">${s.text}</p>` : ''}
      <p class="sh-case">${esc(a.thesis)}</p>
      ${chart ? `<div class="sh-chart">${chart}</div>` : ''}
      <dl class="sh-kv">
        <dt>Wrong if</dt><dd>${esc(a.invalidation)}</dd>
        ${a.test ? `<dt>Tested by</dt><dd>${esc(a.test.metric)}: ${esc(a.test.threshold)}${a.test.by ? ` · due ${fmtDate(a.test.by)}` : ''} ${link(a.test.source, a.test.sourceName)}</dd>` : ''}
        <dt>Valuation</dt><dd>${esc(a.valuation.text)} ${link(a.valuation.source)}</dd>
      </dl>
      <a class="sh-more" href="#c/${encodeURIComponent(a.ticker)}">The full case, the analysts and the tested lines →</a>
    </article>`;
  }
  // The opening line. A memo may carry its own `verdict` (first sentence plain, the rest bold); otherwise the
  // latest issue builds one from the tide and the calls' live states, and an old issue falls back to its headline.
  const TIDE_LEAD = { out: 'The tide is out.', turning: 'The tide is turning.', in: 'The tide is in.' };
  function verdict(m, latest, states) {
    if (m.verdict) { const x = /^(.+?[.!?])\s+(.+)$/.exec(m.verdict); return x ? `${esc(x[1])} <strong>${esc(x[2])}</strong>` : `<strong>${esc(m.verdict)}</strong>`; }
    if (!latest || !B.tide || !states.length) return null;
    const n = k => states.filter(s => k.includes(s)).length, fz = n(['frozen']), inz = n(['buy', 'add', 'trigger']), wait = states.length - fz - inz;
    const said = [fz && `${fz} frozen`, inz && `${inz} in the buy zone`, wait && `${wait} waiting`].filter(Boolean).join(', ');
    return `${esc(TIDE_LEAD[B.tide.state] || 'No read on the tide.')} <strong>${states.length} call${states.length === 1 ? '' : 's'}: ${esc(said)}.</strong>`;
  }
  function issuePick(id) {
    return K.memos.length > 1 ? `<select id="${id}" aria-label="Issue date">${K.memos.map((x, i) => `<option value="${i}"${i === deskIdx ? ' selected' : ''}>${fmtDate(x.date)}</option>`).join('')}</select>` : '';
  }
  function noDesk(el) { el.innerHTML = '<p class="empty">No desk memo yet. The collector is gathering posts; the first issue appears after the weekly run.</p>'; }

  // renderWeek: replaced on 1 Dec 2026 by renderWeekD (design D, below); the old version is in git before that date.

  // ---------- Record (rebuilt 5 Dec 2026 on the new record, desk/ledger.py) ----------
  // The new record first: every idea the issues opened, priced at the first close after the issue that opened it and
  // measured against the bench, by horizon; the equal-weight paper list and its worst fall (percentages only, never
  // sizing); the forecasts and their Brier score against the base rate. Below it the Sep-Dec scorecard, frozen.
  const vCls = v => v === 'buy' ? 'buy' : v === 'short' || v === 'avoid' || v === 'exit' ? 'frozen' : '';
  const vPill = v => `<span class="pillx ${vCls(v)}"><i></i>${VERB[v] || esc(v || '')}</span>`;
  const hzText = (h, until) => h === 'short' ? `Short term${until ? `, until ${dShort(until)}` : ''}` : 'Long term';
  const datesIn = s => esc(s || '').replace(/\d{4}-\d{2}-\d{2}/g, d => fmtDate(d));
  const ptsOf = v => v == null ? '—' : `<span class="${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${sgn(v)}</span>`;
  const RX_HOW = { close: 'first daily close after it', approx: 'weekly price snapshot, approx' };
  const benchName = () => (K && K.bench) || 'SMH';
  function rxLine(i, mx) {
    const m = i.mark, e = i.entry, x = i.exit, cur = i.currency || '', bn = esc(benchName());
    const priced = p => `<b>${num(p.price)} <small>${esc(cur)}</small></b><small>${fmtDate(p.date)}, ${RX_HOW[p.how] || esc(p.how || '')}</small>`;
    const entry = e ? priced(e) : i.note ? `<b class="muted">Not scored</b><small class="flag">${esc(i.note)}</small>` : `<b class="muted">Not priced yet</b><small>waits for the first close after ${fmtDate(i.opened)}</small>`;
    const out = i.closedOn
      ? (x ? priced(x) : `<b class="muted">Closing</b><small>waits for the first close after ${fmtDate(i.closedOn)}</small>`) + `<small>${datesIn(i.reason)}</small>`
      : `<b>Open</b><small>${m ? `marked at the close of ${fmtDate(m.asOf)}` : 'still on the list'}</small>`;
    const steps = (i.steps || []).length > 1 ? `<small class="rx-steps">${i.steps.map(s => `${esc(VERB[s.verdict] || s.verdict)}, ${esc(s.horizon)} term from ${dShort(s.date)}`).join(' → ')}</small>` : '';
    return `<li class="rx-line${i.closedOn ? ' closed' : ''}">
      <div class="rx-id"><div class="rx-nm"><a href="#c/${encodeURIComponent(i.ticker)}">${esc(i.name)}</a><span class="tk">${esc(i.ticker)}</span></div>
        <p class="i-pills">${vPill(i.verdict)}<span class="pillx">${hzText(i.horizon, i.until)}</span>${i.confidence ? `<span class="pillx">${esc(i.confidence)} confidence</span>` : ''}</p>
        <small>Opened in the issue of ${fmtDate(i.opened)}</small>${steps}</div>
      <div class="rx-leg"><span>Entry</span>${entry}</div>
      <div class="rx-leg"><span>${i.closedOn ? 'Exit' : 'Now'}</span>${out}</div>
      <div class="rx-ret"><span>Return</span><b>${m ? pct(m.ret) : '—'}</b><small>${bn} ${m ? pct(m.benchRet) : '—'}</small></div>
      <div class="rx-ex"><span>Against ${bn}</span><b>${m ? ptsOf(m.excess) : '—'}</b>${m ? divBar(m.excess, mx) : ''}<small>${m ? 'points' : 'not marked yet'}</small></div>
    </li>`;
  }
  function rxHorizon(R) {
    const S = R.summary || {}, ideas = R.ideas || [], first = i => ((i.steps || [])[0] || i).horizon;
    const row = (key, label, xs) => {
      const s = S[key] || {}, po = xs.filter(i => !i.closedOn && i.mark).length, pc = xs.filter(i => i.closedOn && i.mark).length;
      return `<tr><th scope="row">${label}</th><td class="num">${s.open || 0}</td><td class="num">${s.closed || 0}</td>
        <td class="num">${po ? `${s.openAhead || 0} of ${po}` : '—'}</td><td class="num">${s.openAvg != null ? ptsOf(s.openAvg) : '—'}</td>
        <td class="num">${pc ? `${s.closedHit || 0} of ${pc}` : '—'}</td><td class="num">${s.closedAvg != null ? ptsOf(s.closedAvg) : '—'}</td></tr>`;
    };
    return `<div class="scroll"><table class="tat rx-hz"><thead><tr><th>Horizon</th><th>Open</th><th>Closed</th><th>Open, ahead of ${esc(benchName())}</th><th>Open, average</th><th>Closed, ahead</th><th>Closed, average</th></tr></thead><tbody>
      ${row('long', 'Long term <small>12 to 36 months</small>', ideas.filter(i => first(i) === 'long'))}${row('short', 'Short term <small>weeks to 3 months</small>', ideas.filter(i => first(i) === 'short'))}${row('all', 'All ideas', ideas)}</tbody></table></div>
      <p class="note">Averages are in points against ${esc(benchName())}. An idea is counted under the horizon it opened with, so a later switch cannot flatter it. A dash means nothing is priced there yet.</p>`;
  }
  // A plain line chart of % paths from a common start (the paper list against the bench), with the shared hover.
  function lineSvg(series, W) {
    const H = Math.round(Math.max(200, Math.min(300, W * 0.4)));
    const f = v => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}`;
    const labs = series.map(s => `${s.short} ${f(s.pts[s.pts.length - 1][1])}%`);
    const L = 38, T = 12, B = 26, R = Math.round(Math.max(...labs.map(l => l.length)) * TXW + 34);
    const all = series.flatMap(s => s.pts);
    const t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0]));
    let lo = Math.min(0, ...all.map(p => p[1])), hi = Math.max(0, ...all.map(p => p[1]));
    const pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    const x = tm => L + (tm - t0) / (t1 - t0 || 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const step = niceStep(hi - lo, 4); let grid = '';
    for (let g = Math.ceil(lo / step) * step; g <= hi; g += step) {
      const z = Math.abs(g) < step / 1e6;
      grid += `<line class="${z ? 'zero' : 'gl'}" x1="${L}" x2="${W - R}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}"/><text class="yt" x="${L - 8}" y="${(y(g) + 3.8).toFixed(1)}">${z ? '0' : (g > 0 ? '+' : '−') + tickFmt(Math.abs(g), step)}</text>`;
    }
    const lines = series.map((s, i) => { const e = s.pts[s.pts.length - 1]; return `<g class="cs" data-s="${i}"><path class="cl" style="stroke:${s.color}" d="${s.pts.map((p, j) => `${j ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('')}"/><circle class="ce" cx="${x(e[0]).toFixed(1)}" cy="${y(e[1]).toFixed(1)}" r="3.5" style="fill:${s.color}"/></g>`; }).join('');
    const gx = W - R, ends = spread(series.map((s, i) => { const e = s.pts[s.pts.length - 1]; return { i, s, y: y(e[1]), ex: x(e[0]) }; }), 17, T + 6, H - B - 4);
    const labels = ends.map(e => `<g class="eg" data-s="${e.i}"><line class="ek" x1="${gx + 6}" x2="${gx + 16}" y1="${e.ly.toFixed(1)}" y2="${e.ly.toFixed(1)}" style="stroke:${e.s.color}"/><text class="el" x="${gx + 21}" y="${(e.ly + 4).toFixed(1)}">${esc(labs[e.i])}</text></g>`).join('');
    const id = regChart({ W, H, x0: L, x1: W - R, t0, t1, x, y, fmt: v => `${f(v)}%`, series: series.map(s => ({ label: s.label, color: s.color, pts: s.pts })) });
    return `<svg class="rc" data-ch="${id}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="The equal-weight paper list against ${esc(benchName())}, % since it started">${grid}${monthTicks(series[0].pts.map(p => p[0]), x, H - 8, W - R)}${lines}${labels}${hairs(T, H - B)}</svg>`;
  }
  function rxList(L) {
    const bn = esc(benchName());
    const what = `An equal-weight paper list of every open buy and hold idea, from its entry close to its exit close, against ${bn} over the same days. Percentages only: it measures the ideas, it never sizes anything.`;
    if (!L || !L.days) return `<p class="sec-note">${what}</p><p class="muted">Not started: it begins with the first daily close after an idea opens${L && L.start ? ` (${fmtDate(L.start)})` : ''}.</p>${(L && L.leftOut || []).length ? `<p class="note">Left out, no daily closes on the sheet: ${L.leftOut.map(t => esc(t)).join(', ')}.</p>` : ''}`;
    const path = (L.path || []).filter(p => p[1] != null && p[2] != null);
    const series = [{ label: 'The list, equal weight', short: 'List', color: 'var(--purple)', pts: path.map(p => [Date.parse(p[0]), (p[1] - 1) * 100]) },
      { label: benchName(), short: benchName(), color: 'var(--muted)', pts: path.map(p => [Date.parse(p[0]), (p[2] - 1) * 100]) }];
    const chart = path.length > 1 ? fitBox('rchart', w => lineSvg(series, w), { w: 640 }, '', `<div class="legend">${series.map((s, i) => `<span data-s="${i}"><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`) : '';
    return `<p class="sec-note">${what}</p>
      <div class="bignums"><div><b class="serif ${L.ret >= 0 ? 'up' : 'dn'}">${sgn(L.ret)}</b><span>% for the list since ${fmtDate(L.start)}</span></div><div><b class="serif">${sgn(L.benchRet)}</b><span>% for ${bn} over the same ${L.days} session${L.days === 1 ? '' : 's'}</span></div>
        <div><b class="serif dn">${sgn(L.worst)}</b><span>% worst fall from a peak, the list</span></div><div><b class="serif">${sgn(L.benchWorst)}</b><span>% worst fall from a peak, ${bn}</span></div></div>
      ${chart}${(L.leftOut || []).length ? `<p class="note">Left out, no daily closes on the sheet: ${L.leftOut.map(t => esc(t)).join(', ')}.</p>` : ''}`;
  }
  function fcRow(f, bare) {   // bare: inside an idea's own working, so the name is not repeated
    const p = Math.round(f.p * 100), b = f.base != null ? Math.round(f.base * 100) : null, o = f.outcome == null ? null : f.outcome ? 1 : 0;
    const who = f.ticker ? (nameOf(f.ticker) || f.ticker).split(' (')[0] : 'The chain';
    const st = o == null ? `<span class="fc-st">Open<small>due ${f.by ? fmtDate(f.by) : 'no date'}</small></span>`
      : `<span class="fc-st ${o ? 'yes' : 'no'}">${o ? 'Yes' : 'No'}<small>settled ${fmtDate(f.resolvedOn)}</small></span>`;
    const sc = o == null ? '' : `<small class="fc-sc">score ${((f.p - o) ** 2).toFixed(2)}${b != null ? `, base rate ${((f.base - o) ** 2).toFixed(2)}` : ''}</small>`;
    return `<li class="fc${o == null ? '' : ' done'}"><div class="fc-q">${bare ? '' : `<b>${esc(who)}</b> `}${esc(f.q)} <span class="fc-src">${link(f.source, 'where it settles')}${f.resolvedSource ? ' · ' + link(f.resolvedSource, 'what settled it') : ''}</span></div>
      <div class="fc-bar" role="img" aria-label="Desk ${p}%${b != null ? `, base rate ${b}%` : ''}"><span class="fc-track">${b != null ? `<i class="fc-base" style="left:${b}%" title="Base rate ${b}%"></i>` : ''}<i class="fc-p" style="left:${p}%" title="The desk ${p}%"></i>${o != null ? `<i class="fc-o" style="left:${o * 100}%"></i>` : ''}</span><small>desk <b>${p}%</b>${b != null ? ` · base rate ${b}%` : ''}</small></div>
      <div class="fc-out">${st}${sc}</div></li>`;
  }
  function rxForecasts(R) {
    const F = R.forecasts || [], S = R.forecastScore || {};
    const done = F.filter(f => f.outcome != null).sort((a, b) => (b.resolvedOn || '').localeCompare(a.resolvedOn || ''));
    const open = F.filter(f => f.outcome == null).sort((a, b) => (a.by || '9').localeCompare(b.by || '9'));
    const firstDue = open.length ? open.filter(f => f.by === open[0].by).length : 0;
    const head = S.resolved
      ? `<div class="bignums"><div><b class="serif">${S.resolved}</b><span>of ${S.made} forecasts settled</span></div><div><b class="serif">${S.right}</b><span>called the right side (over or under 50%)</span></div>
          <div><b class="serif">${S.brier.toFixed(2)}</b><span>the desk's Brier score</span></div><div><b class="serif">${S.baseBrier != null ? S.baseBrier.toFixed(2) : '—'}</b><span>what the base rates alone would have scored</span></div></div>
        <p class="note">${S.skill == null ? 'No base rates to compare with yet.' : S.skill > 0 ? `Better than the base rates by ${Math.round(S.skill * 100)}%: the desk's probabilities added something.` : `No better than the base rates (${Math.round(S.skill * 100)}%): so far the desk's probabilities added nothing beyond them.`}</p>`
      : `<p class="muted">${S.made || 0} forecasts made, none settled yet.${firstDue ? ` The first ${firstDue === 1 ? 'one is' : firstDue + ' are'} due ${fmtDate(open[0].by)}.` : ''}</p>`;
    return `<p class="sec-note">Each idea carries two or three dated yes-or-no questions with the desk's probability and a base rate (how often such a thing happens anyway). The Brier score is the average squared gap between the probability and what happened, 1 for yes and 0 for no: 0 is perfect and 0.25 is what always saying 50% earns. The desk shows skill only if it scores lower than the base rates.</p>
      ${head}
      <div class="fc-key"><span><i class="fc-p"></i>the desk</span><span><i class="fc-base"></i>base rate</span><span><i class="fc-o"></i>what happened</span></div>
      ${done.length ? `<h4 class="sub">Settled, newest first</h4><ol class="fcs">${done.map(f => fcRow(f)).join('')}</ol>` : ''}
      ${open.length ? `<h4 class="sub">Still open, soonest first</h4><ol class="fcs">${open.map(f => fcRow(f)).join('')}</ol>` : ''}`;
  }
  // The Sep-Dec analysts' record (stances against the bench), shared by Record and the old memos in Workings.
  function analystTable() {
    const TR = (K.track || []).filter(a => a.calls);
    return TR.length ? `<div class="scroll"><table class="track"><thead><tr><th>Analyst</th><th>Stances</th><th>Scored</th><th>Avg edge vs ${esc(K.bench)}</th><th>Hit rate</th><th>Best / worst call so far</th></tr></thead><tbody>${
      TR.map(a => {
        const sc = a.rows.filter(r => r.edge != null).sort((x, y) => y.edge - x.edge);
        const bw = sc.length ? `${esc(sc[0].ticker)} ${pct(sc[0].edge)}${sc.length > 1 ? ` · ${esc(sc[sc.length - 1].ticker)} ${pct(sc[sc.length - 1].edge)}` : ''}` : '<span class="muted">—</span>';
        return `<tr><td>@${esc(a.handle)}</td><td class="num">${a.calls}</td><td class="num">${a.scored}</td><td class="num">${pct(a.avgEdge)}</td><td class="num">${a.hitRate == null ? '—' : a.hitRate + '%'}</td><td>${bw}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<p class="muted">No stances recorded yet.</p>';
  }
  function rxLegacy(R) {
    const st = recordStats(), m = K.memos && K.memos[0];
    const frozenOn = R && R.legacyFrozen;
    const shut = frozenOn ? (K.calls || []).filter(c => c.closed && c.closed.date === frozenOn).length : 0;
    const left = (K.track || []).reduce((n, a) => n + a.rows.filter(r => r.excluded).length, 0);
    const listed = m ? Object.assign({}, m, { accumulate: m.accumulate.filter(a => isCall(a) || isWatch(a)) }) : null;
    return `<div class="legacy" id="r-legacy">
      <div class="lg-head"><h2>The legacy record, <span class="g">September to December 2026</span></h2>
        <p class="i-super">Frozen${frozenOn ? ` on ${fmtDate(frozenOn)}` : ''}. Nothing opens here any more${shut ? `; the ${shut} call${shut === 1 ? '' : 's'} still open that day ${shut === 1 ? 'was' : 'were'} closed at that day's price` : ''}${left ? `, and ${left} analyst stance${left === 1 ? ' is' : 's are'} left out because ${left === 1 ? 'its' : 'their'} price row failed a data check` : ''}. Kept as it was, losses included.</p></div>
      ${st.n ? bigNumbers(st) : ''}
      <section class="isec"><h2>Each call against ${esc(K.bench)}</h2><p class="sec-note">Each call's return minus ${esc(K.bench)}'s from the day it opened to the day it closed, in points. Above the line is beating the index. Daily closes; hover for the date.</p>${callsChart() || '<p class="muted small">No price history yet.</p>'}</section>
      <section class="isec"><h2>The scorecard</h2>${st.n ? recordTable(st.rows, false) : '<p class="muted">No calls.</p>'}<p class="note">${honesty(st)}</p></section>
      <section class="isec"><h2>The analysts' record</h2><p class="sec-note">Every stance the old memos' analyst board recorded, against ${esc(K.bench)}: a bull stance earns the stock's move minus ${esc(K.bench)}'s, a bear stance the reverse; mixed stances are not scored. Ended on the freeze.</p>${analystTable()}</section>
      ${listed ? zoneHistory(listed) : ''}
    </div>`;
  }
  function rxFund(F) {
    const bn = esc(benchName());
    if (!F || !F.days) return `<p class="muted">The paper fund starts scoring on the first ${bn} close after ${F && F.targetFrom ? fmtDate(F.targetFrom) : 'its first issue'}.</p>`;
    const path = (F.path || []).filter(p => p[1] != null && p[2] != null);
    const series = [{ label: 'Model portfolio', short: 'Portfolio', color: 'var(--purple)', pts: path.map(p => [Date.parse(p[0]), (p[1] - 1) * 100]) },
      { label: benchName(), short: benchName(), color: 'var(--muted)', pts: path.map(p => [Date.parse(p[0]), (p[2] - 1) * 100]) }];
    const chart = path.length > 1 ? fitBox('rchart', w => lineSvg(series, w), { w: 640 }, '', `<div class="legend">${series.map((s, i) => `<span data-s="${i}"><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`) : '';
    const ex = F.exposure || {}, at = F.attribution || {};
    return `<p class="sec-note">Simulated model portfolio rebalanced to each issue's target weights at the next ${bn} close and drifted until the next issue. Long/Short + cash in percentages only.</p>
      <div class="bignums">
        <div><b class="serif ${F.ret >= 0 ? 'up' : 'dn'}">${sgn(F.ret)}</b><span>% model portfolio since ${fmtDate(F.start)}</span></div>
        <div><b class="serif">${sgn(F.benchRet)}</b><span>% ${bn} over ${F.days} session${F.days === 1 ? '' : 's'}</span></div>
        <div><b class="serif dn">${sgn(F.worst)}</b><span>% worst drawdown (${bn} ${sgn(F.benchWorst)}%)</span></div>
        ${ex.gross != null ? `<div><b class="serif">${ex.net >= 0 ? '+' : ''}${ex.net}%</b><span>net exposure (${ex.long}% L / ${ex.short}% S)</span></div>` : ''}
      </div>
      ${at.longPts != null ? `<p class="note">Attribution: Long book ${pct(at.longPts)} pts · Short book ${pct(at.shortPts)} pts.</p>` : ''}
      ${chart}`;
  }
  function renderRecord() {
    const el = $('#record');
    if (!K || !K.memos || !K.memos.length) { noDesk(el); return; }
    const R = K.record;
    if (!R) { el.innerHTML = `<header class="pg-head"><p class="kicker">The record</p><h1>The new record is not built yet.</h1><p class="dek">Run desk/build.py.</p></header>${rxLegacy(null)}`; motion(el); return; }
    const ideas = (R.ideas || []).slice().sort((a, b) => (!!a.closedOn - !!b.closedOn) || b.opened.localeCompare(a.opened) || a.name.localeCompare(b.name));
    const S = (R.summary || {}).all || {}, FS = R.forecastScore || {}, bn = esc(benchName());
    const priced = ideas.filter(i => i.mark), ahead = priced.filter(i => i.mark.excess > 0).length;
    const mx = Math.max(1, ...priced.map(i => Math.abs(i.mark.excess)));
    el.innerHTML = `${trustBar()}<header class="pg-head"><p class="kicker">The record · prices ${esc(fmtMYT(K.pricesAsOf))}</p>
        <h1>Every idea, <strong>losses included.</strong></h1>
        <p class="dek">The record started ${R.started ? fmtDate(R.started) : 'with the first issue'}. Each idea is priced at the first daily close after the issue that opened it, so no price a reader could not have had, and is measured against ${bn} from that day. It closes when an issue drops it, turns it the other way, or its short-term end date passes. Nothing is edited after the fact.</p></header>
      <div class="stats i-stats rx-stats"><div class="stat"><b>${S.open || 0}</b><span>idea${S.open === 1 ? '' : 's'} open</span></div><div class="stat"><b>${S.closed || 0}</b><span>closed</span></div>
        <div class="stat"><b>${priced.length ? `${ahead} of ${priced.length}` : '—'}</b><span>${priced.length ? `ahead of ${bn}` : `none priced yet: each waits for its first close`}</span></div>
        <div class="stat"><b>${FS.resolved || 0} of ${FS.made || 0}</b><span>forecasts settled${FS.resolved && FS.brier != null ? `, Brier ${FS.brier.toFixed(2)} against ${FS.baseBrier != null ? FS.baseBrier.toFixed(2) : '—'}` : ''}</span></div></div>
      <nav class="dnav" aria-label="Record sections">${[R.fund && ['r-fund', 'Model portfolio'], ['r-ideas', 'Each idea'], ['r-horizon', 'By horizon'], ['r-list', 'Equal-weight list'], ['r-fc', 'Forecasts'], ['r-legacy', 'Legacy record']].filter(Boolean).map(([id, l]) => `<button data-jump="${id}">${l}</button>`).join('')}</nav>
      ${R.fund ? `<section class="isec" id="r-fund"><h2>Model portfolio vs ${bn}</h2>${rxFund(R.fund)}</section>` : ''}
      <section class="isec" id="r-ideas"><h2>Each idea, entry to exit</h2>
        <p class="sec-note">Return is the stock's own move in its own currency, split-adjusted. Against ${bn} is that move minus ${bn}'s over the same days, in points; for a short, avoid or exit idea the sign flips, so it scores when the stock trails ${bn}.</p>
        ${ideas.length ? `<ol class="rx">${ideas.map(i => rxLine(i, mx)).join('')}</ol>` : '<p class="muted">No idea opened yet.</p>'}</section>
      <section class="isec" id="r-horizon"><h2>By horizon</h2>${rxHorizon(R)}</section>
      <section class="isec" id="r-list"><h2>The equal-weight list and its worst fall</h2>${rxList(R.list)}</section>
      <section class="isec" id="r-fc"><h2>Forecasts</h2>${rxForecasts(R)}</section>
      ${rxLegacy(R)}`;
    const zh = el.querySelector('#d-history');
    if (zh) { const h = zh.querySelector('h2'); zh.classList.add('fold'); h.setAttribute('role', 'button'); h.setAttribute('tabindex', '0'); h.setAttribute('aria-expanded', 'false'); }
    wireTrust(el);
    motion(el); arrive(el);
  }

  // ---------- Signals (rebuilt 5 Dec 2026 on the weekly issue) ----------
  // The tide, what needs a look, the issue's names grouped by verdict and horizon, the watchlist's track rows, the
  // tape and the discovery scan. No money: sizing lives in the portfolio dashboard, which reads signals.json.
  const CAPW = { buy: 'Buy up to', hold: 'Add only under', short: 'Short above', avoid: 'Look again under', exit: 'Look again under' };
  const GNOTE = { buy: 'Buy up to the price on each card.', hold: 'Keep; add only under the price on each card.', short: 'Short / puts above the price on each card.', avoid: 'Stay out; look again only under the price on each card.', exit: 'Get out; look again only under the price on each card.' };
  const HZ_SPAN = { long: '12 to 36 months', short: 'weeks to 3 months, each with an end date' };
  function sgStamp(x, r, price) {
    if (r && ['frozen', 'exit1', 'exit2'].includes(r.state)) return { cls: 'st-frozen', text: r.stateText };
    if (price == null || x.buyUpTo == null) return { cls: 'st-noprice', text: 'No price' };
    if (price <= x.buyUpTo) return x.verdict === 'buy' ? { cls: 'st-buy', text: 'In range' } : x.verdict === 'hold' ? { cls: 'st-buy', text: 'Under its add line' } : { cls: 'st-trim', text: 'At its look-again price' };
    return { cls: 'st-wait', text: 'Above its price' };
  }
  function sgCard(x, r) {
    const q = (K.quotes || {})[x.ticker] || {}, cur = x.currency || q.currency || '', price = r && r.price != null ? r.price : q.price;
    const s = sgStamp(x, r, price), lv = LV[x.ticker], nc = x.nextCheck || {}, cap = CAPW[x.verdict] || 'Price line';
    const d = price != null && x.buyUpTo ? (price / x.buyUpTo - 1) * 100 : null;
    const where = s.cls === 'st-frozen' && r.frozen ? `Closed ${num(r.frozen.close)} on ${fmtDate(r.frozen.since)}, under its exit line ${num(r.frozen.line)}. No buying until it closes back above.`
      : d == null ? 'No price on the sheet.' : d <= 0 ? `${Math.abs(d).toFixed(1)}% under its ${cap.toLowerCase()} price.` : `${d.toFixed(1)}% above its ${cap.toLowerCase()} price.`;
    const cr = SC && (SC.crowd || []).find(c => c.ticker === x.ticker), nd = nc.date ? dayDiff(todayMYT, nc.date) : null;
    return `<a class="nc sg ${s.cls}" href="#c/${encodeURIComponent(x.ticker)}">
      <div class="nc-top"><b>${esc(shortT(x.ticker))}</b><span>${esc(x.name)}</span>${r && r.onWatchlist ? WL : ''}<em class="stt">${esc(s.text)}</em></div>
      <div class="nc-px"><b>${price == null ? 'no price' : num(price) + ' ' + esc(cur)}</b><small>${esc(cap)} ${num(x.buyUpTo)}</small>${x.exitBelow != null ? `<small>exit below ${num(x.exitBelow)}</small>` : ''}</div>
      ${lv && lv.buyBelow != null ? `<div class="nc-chart">${zoneChart(x.ticker, lv, { w: 280, h: 46, days: 66, tight: true })}</div>` : ''}
      <div class="nc-where">${where}${x.confidence ? ` ${esc(x.confidence[0].toUpperCase() + x.confidence.slice(1))} confidence.` : ''}</div>
      ${nc.date ? `<div class="nc-next"><b>${nd < 0 ? 'past due' : nd === 0 ? 'today' : nd + 'd'}</b> ${esc(nc.what || '')}${nc.threshold ? `<small class="nc-th">${esc(nc.threshold)}</small>` : ''}</div>` : ''}
      ${cr ? `<div class="nc-note">${esc(CROWD_WORD[cr.read] || cr.read)}: ${cr.accounts14} of the roster's accounts, ${cr.mentions14} mentions in 14 days</div>` : ''}
      ${filLine(x.ticker)}
    </a>`;
  }
  function sgGroups(ideas, planOf) {
    const groups = [];
    ['buy', 'hold', 'short', 'avoid', 'exit'].forEach(v => ['long', 'short'].forEach(h => { const xs = ideas.filter(x => x.verdict === v && (x.horizon || 'long') === h); if (xs.length) groups.push({ v, h, xs }); }));
    const missV = ['buy', 'hold', 'short', 'avoid', 'exit'].filter(v => !ideas.some(x => x.verdict === v)).map(v => VERB[v].toLowerCase());
    const none = [missV.length && `no ${missV.join(' or ')} call`, !ideas.some(x => x.horizon === 'short') && 'no short-term idea'].filter(Boolean);
    return groups.map(g => `<div class="sg-g"><div class="sg-gh">${vPill(g.v)}<b>${g.h === 'short' ? 'Short term' : 'Long term'}</b><span>${HZ_SPAN[g.h]}. ${GNOTE[g.v]}</span></div>
        <div class="cards">${g.xs.map(x => sgCard(x, planOf[x.ticker])).join('')}</div></div>`).join('') +
      (none.length ? `<p class="muted small sg-none">This issue has ${none.join(' and ')}. The desk never forces a call.</p>` : '');
  }
  // Six months of a layer's median revenue growth, oldest to newest, each row on its own scale; zero is the hairline.
  function scBars(med) {
    const v = (med || []).slice().reverse(), w = 76, h = 26, n = v.length; if (!n) return '';
    const hi = Math.max(0, ...v), lo = Math.min(0, ...v), sy = hi > lo ? (h - 4) / (hi - lo) : 0, z = 2 + hi * sy, bw = w / n - 3;
    return `<svg class="sc-bars" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><line x1="0" x2="${w}" y1="${z.toFixed(1)}" y2="${z.toFixed(1)}"/>${v.map((x, i) => `<rect class="${x < 0 ? 'neg' : ''}${i === n - 1 ? ' last' : ''}" x="${(i * (bw + 3)).toFixed(1)}" y="${(x >= 0 ? z - x * sy : z).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, Math.abs(x) * sy).toFixed(1)}" rx="1.5"/>`).join('')}</svg>`;
  }
  function ntd(m) { return m == null ? '—' : m >= 1000 ? `NT$${(m / 1000).toFixed(1)}bn` : `NT$${Math.round(m)}m`; }
  function scanSection(ideas, planOf) {
    if (!SC) return '';
    const byL = {}; (SC.layers || []).forEach(l => { byL[l.layer] = l; });
    const issueRead = {}; ((K.issue || {}).chain || []).forEach(c => { issueRead[c.layer] = c; });
    const ms = SC.months || [], span = ms.length ? `${tpMonth(ms[ms.length - 1])} to ${tpMonth(ms[0])}` : '';
    const layers = D.layers.filter(l => byL[l.id]).map(l => {
      const s = byL[l.id], c = issueRead[l.id], differs = c && c.temp !== s.temp;
      const read = differs ? `<small class="sc-diff">The issue: ${esc((TEMP_WORD[c.temp] || c.temp).toLowerCase())}</small>` : '';
      if (s.g3 == null) return `<tr class="t-unknown"><td><span class="i-temp"><i></i>No read</span>${read}</td><td><b>${esc(l.name)}</b><small>${esc(s.why || 'no Taiwan basket')}</small></td><td></td><td class="num">—</td><td class="num">—</td><td class="num">—</td><td class="num">—</td></tr>`;
      const mem = Object.values(s.members || {});
      return `<tr class="t-${esc(s.temp)}"><td><span class="i-temp"><i></i>${TEMP_WORD[s.temp] || esc(s.temp)}</span>${read}</td><td><b>${esc(l.name)}</b><small title="${esc(mem.join(', '))}">${esc(mem.slice(0, 4).join(', '))}${mem.length > 4 ? ` and ${mem.length - 4} more` : ''}</small></td>
        <td>${scBars(s.median)}</td><td class="num">${pct(s.median[0])}</td><td class="num">${pct(s.g3)}</td><td class="num">${pct(s.change)}</td><td class="num">${s.up} of ${s.of}</td></tr>`;
    }).join('');
    const names = {}; (SC.layers || []).forEach(l => Object.entries(l.members || {}).forEach(([c, n]) => { names[c] = n; })); ((TP && TP.panel) || []).forEach(p => { names[p.code] = p.name; });
    const nm = r => `<b>${esc(names[r.code] && names[r.code] !== r.zh ? names[r.code] : r.zh)}</b><small>${esc(r.code)} · ${r.board === 'otc' ? 'TPEx' : 'TWSE'}${names[r.code] && names[r.code] !== r.zh ? ' · ' + esc(r.zh) : ''}</small>`;
    const leadRow = r => `<tr><td>${nm(r)}</td><td>${esc(r.industry)}</td><td class="num">${ntd(r.revenueNTm)}</td><td class="num">${(r.yoy || []).slice().reverse().map(v => pct(v)).join(' ')}</td><td class="num">${pct(r.g3)}</td><td class="num">${ptsOf(r.accel)}</td></tr>`;
    const leadHead = '<thead><tr><th>Company</th><th>Industry</th><th>Newest month</th><th>Last 3 months, y/y</th><th>3-month average</th><th>Speed-up, points</th></tr></thead>';
    const leads = SC.leads || [], early = SC.early || [];
    const leadsHTML = leads.length ? `<div class="scroll"><table class="tat sc-leads">${leadHead}<tbody>${leads.slice(0, 10).map(leadRow).join('')}</tbody></table></div>
      ${leads.length > 10 ? `<details class="i-fold sc-more"><summary>The other ${leads.length - 10} shown leads</summary><div class="scroll"><table class="tat sc-leads">${leadHead}<tbody>${leads.slice(10).map(leadRow).join('')}</tbody></table></div></details>` : ''}` : '<p class="muted small">No company passes the lead rule this month.</p>';
    const earlyHTML = early.length ? `<h4 class="sub">Early reporters for ${tpMonth(SC.partial)}</h4><p class="muted small">The month is still filling in. These reported already, well above their own trend: at least 20 points over their last three months.</p>
      <div class="scroll"><table class="tat sc-leads"><thead><tr><th>Company</th><th>Industry</th><th>${tpMonth(SC.partial)}</th><th>vs a year ago</th><th>Last 3 months, average</th><th>Jump, points</th></tr></thead><tbody>${early.map(r => `<tr><td>${nm(r)}</td><td>${esc(r.industry)}</td><td class="num">${ntd(r.revenueNTm)}</td><td class="num">${pct(r.yoy)}</td><td class="num">${pct(r.g3)}</td><td class="num">${ptsOf(r.jump)}</td></tr>`).join('')}</tbody></table></div>` : '';
    const onList = new Set(ideas.map(x => x.ticker)), wl = new Set(Object.values(planOf).filter(r => r.onWatchlist).map(r => r.ticker));
    const crowdTag = c => `<a class="cw" href="#c/${encodeURIComponent(c.ticker)}" title="${c.mentions14} mentions by ${c.accounts14} accounts in 14 days; about ${Math.round(c.before14)} in a usual fortnight before"><b>${esc(shortT(c.ticker))}</b><small>${c.accounts14} acc · ${c.mentions14}</small>${onList.has(c.ticker) ? '<i class="cw-on">on the list</i>' : wl.has(c.ticker) ? WL : ''}${c.new ? '<i class="cw-new">new</i>' : ''}</a>`;
    const cr = SC.crowd || [], crowded = cr.filter(c => c.read === 'crowded'), building = cr.filter(c => c.read === 'building');
    return `<section class="dsec cc-sec sc-sec" id="sg-scan"><h2>The scan</h2>
      <p class="muted small">Every Taiwan-listed electronics and power company's monthly sales, from the exchange's own tables, read for where the chain is speeding up before the crowd notices. Information only, not tested yet: a lead is where to look, never a buy. Built ${esc(fmtMYT(SC.built))}.</p>
      <h4 class="sub">Layer temperatures</h4>
      <p class="muted small">A fixed basket of Taiwan suppliers per layer. The bars are the median member's revenue against a year earlier, ${esc(span)}, oldest first. Heating when the last three months grew 5% or more faster than the three before (growth compared as multiples); cooling when 5% or more slower, or the newest month is not up on the year. Where the issue reads a layer differently, its read is shown under the temperature.</p>
      <div class="scroll"><table class="tat sc-layers"><thead><tr><th>The numbers say</th><th>Layer and basket</th><th>Six months</th><th>${ms.length ? tpMonth(ms[0]) : 'Newest'}, y/y</th><th>3-month average</th><th>vs the 3 before</th><th>Up on the year</th></tr></thead><tbody>${layers}</tbody></table></div>
      <h4 class="sub">Leads: ${leads.length} of ${SC.leadCount || leads.length}, fastest speed-up first</h4>
      <p class="muted small">At least NT$300m of sales in the newest month and NT$100m a year earlier, three-month growth of 30% or more (each month capped at +200% for ranking) and a speed-up of 10 points or more on the three months before. Complete months only. ${link(SC.source, 'the exchange table')}</p>
      ${leadsHTML}${earlyHTML}
      <h4 class="sub">The crowd read</h4>
      <p class="muted small">Who the roster on X is talking about: cashtags and names in their own posts, the last 14 days against the 8 weeks before. It shows the retail story, not the decision. ${esc((SC.crowdRule || '').replace(/scan\.ALIASES/g, "the desk's short list of company names"))}</p>
      ${crowded.length ? `<div class="cw-row"><span class="cw-h">Crowded <small>${crowded.length}</small></span>${crowded.map(crowdTag).join('')}</div>` : ''}
      ${building.length ? `<div class="cw-row"><span class="cw-h">Building <small>${building.length}</small></span>${building.map(crowdTag).join('')}</div>` : ''}
      ${!crowded.length && !building.length ? '<p class="muted small">Every name is quiet.</p>' : ''}</section>`;
  }
  function renderSignals() {
    const el = $('#signals');
    if (!K || !K.memos || !K.memos.length) { noDesk(el); return; }
    const x = K.issue || { ideas: [] }, ideas = x.ideas || [], plan = B.plan || [], td = B.tide || {};
    const planOf = {}; plan.forEach(r => { planOf[r.ticker] = r; });
    const isIdea = new Set(ideas.map(i => i.ticker));
    const track = plan.filter(r => !isIdea.has(r.ticker) && r.action === 'track'), other = plan.filter(r => !isIdea.has(r.ticker) && r.action !== 'track');
    const priceOf = i => { const r = planOf[i.ticker]; return r && r.price != null ? r.price : ((K.quotes || {})[i.ticker] || {}).price; };
    const stamps = ideas.map(i => ({ i, s: sgStamp(i, planOf[i.ticker], priceOf(i)) }));
    const lineRows = plan.filter(r => !isIdea.has(r.ticker));
    const count = sts => lineRows.filter(r => sts.includes(r.state)).length;
    const nFrozen = stamps.filter(o => o.s.cls === 'st-frozen').length + count(['frozen']), nIn = stamps.filter(o => o.s.cls === 'st-buy').length + count(['buy', 'add', 'trigger']), nExit = count(['exit1', 'exit2']);
    const nexts = []; ideas.forEach(i => { if (i.nextCheck && i.nextCheck.date >= todayMYT) nexts.push({ date: i.nextCheck.date, t: i.ticker, text: i.nextCheck.what }); });
    (x.calendar || []).forEach(c => { if (c.date >= todayMYT) nexts.push({ date: c.date, t: c.ticker, text: c.event }); });
    lineRows.forEach(r => { if (r.next && r.next.date >= todayMYT) nexts.push({ date: r.next.date, t: r.ticker, text: r.next.text }); });
    nexts.sort((a, b) => a.date.localeCompare(b.date));
    const nd = nexts.length ? dayDiff(todayMYT, nexts[0].date) : null;
    const kpi = (label, v, small, cls) => `<div class="kpi${cls ? ' ' + cls : ''}"><span>${label}</span><b>${v}</b><small>${small}</small></div>`;
    const bar = `<div class="cc-bar">
      <div class="tide t-${esc(td.state)}"><b>${TIDE[td.state] || 'Tide'}</b><small>${esc(td.rule || '')}</small></div>
      ${kpi('Frozen', nFrozen, 'closed under an exit or break line: no buying', nFrozen ? 'bad' : '')}
      ${kpi('In range', nIn, 'at or under its price line, or a trigger hit', nIn ? 'good' : '')}
      ${kpi('Exit steps', nExit, 'closed under an exit step line', nExit ? 'bad' : '')}
      ${nexts.length ? kpi('Next date', nd <= 0 ? 'today' : nd + (nd === 1 ? ' day' : ' days'), `${nexts[0].t ? esc(shortT(nexts[0].t)) + ' · ' : ''}${esc((nexts[0].text || '').slice(0, 60))}`) : kpi('Next date', '—', 'nothing dated in the issue')}
    </div><p class="muted small cc-tide">${esc(td.text || '')}</p>`;
    const look = stamps.filter(o => o.s.cls === 'st-frozen' || o.s.cls === 'st-buy').map(o => `<li class="${o.s.cls}"><em class="stt">${esc(o.s.text)}</em> <b>${esc(o.i.name)}</b> ${esc(VERB[o.i.verdict] || '')}, ${num(priceOf(o.i))} against ${esc((CAPW[o.i.verdict] || '').toLowerCase())} ${num(o.i.buyUpTo)}</li>`)
      .concat(lineRows.filter(r => ['exit2', 'exit1', 'frozen', 'trigger', 'add', 'buy'].includes(r.state)).map(r => `<li class="st-${esc(r.state)}"><em class="stt">${esc(r.stateText)}</em> <b>${esc(r.name.split(' (')[0])}</b> at ${num(r.price)}${r.onWatchlist ? ' ' + WL : ''}</li>`));
    const soon = nexts.filter(n => dayDiff(todayMYT, n.date) <= 2).map(n => { const k = dayDiff(todayMYT, n.date); return `<li class="ev"><em class="stt">${k <= 0 ? 'Today' : 'In ' + k + 'd'}</em> ${n.t ? `<b>${esc(nameOf(n.t).split(' (')[0])}</b> ` : ''}${esc(n.text)}</li>`; });
    const wk = daysAgo(7), recent = (K.alerts || []).filter(a => (a.at || '').slice(0, 10) >= wk).slice(0, 5);
    const secWeek = (FIL.recent || []).filter(f => f.date >= wk && (f.notable || f.cls === 'holder' || f.cls === 'late')).slice(0, 8);
    const todaySec = `<section class="dsec cc-sec" id="sg-today"><h2>Needs a look</h2>
      ${look.length ? `<div class="sel sg-sel">${HANDLES}<span class="tag blue sel-tag">Waiting on you</span><ul class="today">${look.join('')}</ul></div>` : '<p class="muted">Nothing needs a look today: every name is above its line.</p>'}
      ${soon.length ? `<h4 class="sub">In the next two days</h4><ul class="today">${soon.join('')}</ul>` : ''}
      ${recent.length ? `<h4 class="sub">Price alerts, last 7 days</h4><ul class="chg">${recent.map(a => `<li class="k-alert"><time>${esc(fmtMYT(a.at))}</time> ${esc(a.text)}</li>`).join('')}</ul>` : ''}
      ${secWeek.length ? `<h4 class="sub">SEC filings, last 7 days <small class="muted">information only, not tested yet</small></h4><ul class="chg">${secWeek.map(f => `<li class="k-sec"><time>${esc(fmtDate(f.date))}</time> ${esc(f.text)}${f.backfill && !f.alerted ? ' <small class="muted">(first read, not sent)</small>' : ''} ${link(f.url, 'filing')}</li>`).join('')}</ul>` : ''}</section>`;
    const list = `<section class="dsec cc-sec" id="sg-list"><h2>The list, by verdict</h2>
      <p class="muted small">Every idea in the issue of ${x.date ? fmtDate(x.date) : '—'}, grouped by direction and horizon. Research support, not advice.</p>
      ${ideas.length ? sgGroups(ideas, planOf) : '<p class="muted">No issue yet: the first weekly issue fills this in.</p>'}</section>`;
    const radar = `<section class="dsec cc-sec" id="sg-radar"><h2>Quiet vs. Loud &amp; Hype Radar</h2>
      <p class="muted small">Supply-chain factory acceleration against X analyst loudness, plus the most talked-about public names and AI lab narrative drivers mapped to liquid proxies.</p>
      ${quadrantHTML()}${hypeHTML()}</section>`;
    const hunterSec = hunterSignalsSection();
    el.innerHTML = `${trustBar()}<header class="pg-head"><p class="kicker">Live terminal · prices ${esc(fmtMYT(K.pricesAsOf))}</p>
        <h1>Signals</h1>
        ${K.issue ? '<p><a href="#week/analysts">Daily analyst updates →</a> · <a href="#week/alerts">Price alerts &amp; Telegram →</a></p>' : ''}
        <p class="dek">Feed health, the market tide, Trade Hunter microstructure &amp; GitHub velocity, what needs a look, active Long/Short ideas, Quiet vs. Loud radar, Hype Radar, official factory tape, and discovery scan.</p></header>
      <nav class="dnav" aria-label="Signals sections">${[['sg-today', 'Needs a look'], hunterSec && ['sg-hunter', 'Trade Hunter'], ['sg-list', 'The list'], ['sg-radar', 'Radar & Hype'], TP && ['cc-tape', 'The tape'], SC && ['sg-scan', 'The scan']].filter(Boolean).map(([id, l]) => `<button data-jump="${id}">${l}</button>`).join('')}</nav>
      <div class="cc" id="d-command">${B.plan ? bar : ''}${todaySec}${hunterSec}${list}${radar}${tapeSection()}${scanSection(ideas, planOf)}</div>`;
    wireTrust(el);
    wireHunter(el);
    wireQuadrant(el);
    motion(el);
  }

  // ---------- hero visual: this issue's names placed on the chain, light running down the links ----------
  function chainHero(tickers, noun) {
    noun = noun || 'names';
    const at = {}, seen = new Set();
    tickers.forEach(t => {
      const c = byTicker[t], l = c && byLayer[c.layer];
      if (!l || seen.has(t)) return; seen.add(t);
      (at[l.id] = at[l.id] || []).push(c);
    });
    if (seen.size < 2) return '';
    const STAGES = [['demand', 'Demand', 'who pays for compute'], ['compute', 'Compute', 'the chips and the boxes'], ['supply', 'Supply', 'what those are built from']];
    const per = {}; STAGES.forEach(([st]) => { per[st] = D.layers.filter(l => l.stage === st).reduce((k, l) => k + (at[l.id] || []).length, 0); });
    const total = seen.size, top = STAGES.slice().sort((a, b) => per[b[0]] - per[a[0]])[0];
    const topLayer = D.layers.filter(l => (at[l.id] || []).length >= 2).sort((a, b) => at[b.id].length - at[a.id].length)[0];
    const said = per[top[0]] === total ? `All ${total} ${noun} sit in ${top[1]}` : per[top[0]] * 2 > total ? `Most ${noun} sit in ${top[1]} (${per[top[0]]} of ${total})` : `The ${total} ${noun} are spread along the chain`;
    const note = `<p class="chain-note"><b>${said}</b>${topLayer ? `, ${per[top[0]] === total || per[top[0]] * 2 > total ? 'mostly' : 'most in'} ${esc(topLayer.name)} (${at[topLayer.id].length})` : ''}. Money flows left to right: buyers pay for chips, chips need the parts on the right.</p>`;
    const col = ([st, name, what]) => `<div class="ch-col" data-stage="${st}"><span class="ch-st"><i></i>${name}<small>${what}</small></span>
      ${D.layers.filter(l => l.stage === st).map(l => { const cs = at[l.id] || []; return `<div class="ch-layer${cs.length ? '' : ' empty'}"><span class="ch-ln">${esc(l.name)}</span>${cs.map(c => `<button class="ch-name" data-t="${esc(c.ticker)}" title="${esc(c.name)}"><b>${esc(c.listed === false ? c.name : shortT(c.ticker))}</b></button>`).join('')}</div>`; }).join('')}</div>`;
    const link = k => `<div class="ch-link" aria-hidden="true"><i style="--d:${k * 0.45}s"></i><i style="--d:${k * 0.45 + 1.5}s"></i></div>`;
    return `<div class="chain-wrap">${note}<div class="chain" role="group" aria-label="Where these ${noun} sit on the chain">${col(STAGES[0])}${link(0)}${col(STAGES[1])}${link(1)}${col(STAGES[2])}</div></div>`;
  }
  // The record's figures count up once when they come into view (still under reduced motion).
  function countUp(root) {
    if (REDUCED || !('IntersectionObserver' in window)) return;
    root.querySelectorAll('.bignums b').forEach(b => {
      const m = /^([−+-]?)(\d+(?:\.\d+)?)$/.exec(b.textContent.trim());
      if (!m) return;
      const sign = m[1], end = parseFloat(m[2]), dec = (m[2].split('.')[1] || '').length;
      b.textContent = sign + (0).toFixed(dec);
      const io = new IntersectionObserver(es => {
        if (!es[0].isIntersecting) return; io.disconnect();
        const t0 = performance.now(), dur = 1100;
        const step = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
          b.textContent = sign + (end * e).toFixed(dec); if (k < 1) requestAnimationFrame(step); };
        requestAnimationFrame(step);
      }, { threshold: 0.6 });
      io.observe(b);
    });
  }

  // ---------- public desk (desk-public.js, the whitelisted slice desk/public.py writes) ----------
  // The public site has no desk.js. It shows the weekly note and the record from window.DESK_PUBLIC:
  // no watchlist, plans, amounts, zones or entry prices ever reach this file.
  const P = (!K && window.DESK_PUBLIC && DESK_PUBLIC.issues && DESK_PUBLIC.issues.length) ? DESK_PUBLIC : null;
  let pubIdx = 0;
  function pubStats() {
    const rows = (P.record || []).map(c => Object.assign({ edge: c.ret - c.benchRet }, c));
    return { rows, n: rows.length, ahead: rows.filter(r => r.edge > 0).length,
      avg: rows.length ? rows.reduce((s, r) => s + r.edge, 0) / rows.length : null };
  }
  function pubBig(st) {
    return `<div class="bignums">
      <div><b class="serif">${st.ahead} of ${st.n}</b><span>calls ahead of ${esc(P.bench)}</span></div>
      <div><b class="serif ${st.avg >= 0 ? 'up' : 'dn'}">${sgn(st.avg)}</b><span>points ${st.avg >= 0 ? 'ahead of' : 'behind'} ${esc(P.bench)}, on average</span></div>
    </div>`;
  }
  function pubTable(rows) {
    return `<div class="scroll"><table class="rec"><thead><tr><th>Call</th><th class="op">Opened</th><th class="r">Call</th><th class="r">${esc(P.bench)}</th><th class="r">Ahead / behind</th><th>Status</th></tr></thead><tbody>
      ${rows.slice().sort((a, b) => b.opened.localeCompare(a.opened)).map(c => `<tr><td><a href="#c/${encodeURIComponent(c.ticker)}">${esc((byTicker[c.ticker] ? byTicker[c.ticker].name : c.name || c.ticker).split(' (')[0])}</a>${c.split ? '<sup title="adjusted for a share split">s</sup>' : ''}</td><td class="num op">${fmtDate(c.opened)}</td>
        <td class="num r ${c.ret >= 0 ? 'up' : 'dn'}">${sgn(c.ret)}%</td><td class="num r">${sgn(c.benchRet)}%</td><td class="num r ${c.edge > 0 ? 'up' : 'dn'}">${sgn(c.edge)}</td>
        <td>${c.closed ? 'closed ' + fmtDate(c.closed) : 'open'}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function pubTick(t) { return byTicker[t] ? chip(byTicker[t], true) : `<span class="tkr">${esc(shortT(t))}</span>`; }
  const STANCE_W = { bull: 'bull', bear: 'bear', mixed: 'mixed' };
  // Bulls against bears as a tug-of-war: bears pull left, bulls right, the knot sits at the balance.
  function initials(h) { const w = String(h || '?').replace(/^@/, '').split(/[_\d]+|(?=[A-Z][a-z])/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 2)).toUpperCase(); }
  function pubBoard(m) {
    if (!m.board.length) return '<p class="muted">No stances this week.</p>';
    return `<div class="tug">${m.board.map(b => {
      const bu = b.views.filter(v => v.stance === 'bull'), be = b.views.filter(v => v.stance === 'bear'), mx = b.views.filter(v => v.stance !== 'bull' && v.stance !== 'bear');
      const n = b.views.length || 1, knot = 50 + 28 * (bu.length - be.length) / n;
      const dot = (v, x) => `<a class="tg-dot ${esc(STANCE_W[v.stance] || 'mixed')}" style="left:${x}%" href="${esc(v.url || '#')}" target="_blank" rel="noopener" title="@${esc(v.handle)}: ${esc(v.note || '')}">${esc(initials(v.handle))}</a>`;
      const dots = be.map((v, i) => dot(v, 6 + i * 9)).concat(bu.map((v, i) => dot(v, 94 - i * 9))).concat(mx.map((v, i) => dot(v, 44 + i * 12)));
      const lean = bu.length > be.length ? 'Bulls ahead' : be.length > bu.length ? 'Bears ahead' : 'Split';
      return `<details class="tg-row"><summary>
          <span class="tg-name">${pubTick(b.ticker)}</span>
          <span class="tg-track" aria-label="${bu.length} bull, ${be.length} bear, ${mx.length} mixed"><i class="tg-rope"></i><i class="tg-knot" style="left:${knot.toFixed(1)}%"></i>${dots.join('')}</span>
          <span class="tg-score"><b class="up">${bu.length}▲</b> <b class="dn">${be.length}▼</b><em>${lean}</em></span>
        </summary>
        <div class="tg-body">${b.read ? `<p class="tg-read">${esc(b.read)}</p>` : ''}
          <ul>${b.views.map(v => `<li><a class="st ${esc(STANCE_W[v.stance] || 'mixed')}" href="${esc(v.url || '#')}" target="_blank" rel="noopener">${STANCE[v.stance] || esc(v.stance)}</a> ${who(v.handle)} ${esc(v.note || '')}</li>`).join('')}</ul></div>
      </details>`;
    }).join('')}</div>`;
  }
  // Skim shows the lead line of everything; Read shows it all. Remembered per browser.
  let mode = 'read';
  try { mode = localStorage.getItem('aie-mode') || 'read'; } catch (e) { /* default */ }
  function modeSwitch() {
    return `<div class="mode" role="group" aria-label="Reading mode"><button data-mode="skim" class="${mode === 'skim' ? 'on' : ''}" aria-pressed="${mode === 'skim'}">Skim<small>60 sec</small></button><button data-mode="read" class="${mode === 'read' ? 'on' : ''}" aria-pressed="${mode === 'read'}">Read<small>full</small></button></div>`;
  }
  function daysTo(iso) { return Math.round((Date.parse(iso + 'T00:00:00+08:00') - Date.parse(todayMYT + 'T00:00:00+08:00')) / 864e5); }
  // Analysts appear as cursor tags, like collaborators' cursors on a shared canvas. One colour per handle, stable.
  const TAGC = ['#ff7a45', '#34d399', '#7b6cff', '#ffb547', '#ff5fa2', '#2fd4d0', '#d4ff3a', '#5aa9ff'];
  function hueOf(h) { let k = 0; String(h).split('').forEach(ch => { k = (k * 31 + ch.charCodeAt(0)) >>> 0; }); return TAGC[k % TAGC.length]; }
  function who(h) { return `<span class="ctag" style="--c:${hueOf(h)}">${esc(h)}</span>`; }
  function isoWeek(iso) { const d = new Date(iso + 'T00:00:00Z'); const day = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - day + 3); const y = new Date(Date.UTC(d.getUTCFullYear(), 0, 4)); return 1 + Math.round(((d - y) / 864e5 - 3 + ((y.getUTCDay() + 6) % 7)) / 7); }

  // ---------- the app, 29 Nov 2026: analysts as stories ----------
  // A row of circles at the top of This week, one per analyst. The ring shows their stances
  // (green bull, amber mixed, red bear) and greys out once read. Tap for a full-screen card:
  // tap right or left to move, hold to pause, swipe down or Esc to close.
  let STORY = [], storyDate = '', svIdx = 0, svPress = 0, svY0 = null;
  function storyList(m) {
    const by = {};
    (m.board || []).forEach(b => (b.views || []).forEach(v => { (by[v.handle] = by[v.handle] || []).push({ t: b.ticker, stance: v.stance, note: v.note, url: v.url }); }));
    const out = [], seen = new Set();
    (m.voices || []).forEach(v => { if (!v.handle || seen.has(v.handle)) return; seen.add(v.handle); out.push({ h: v.handle, doing: v.doing, note: v.note, change: v.change, url: v.url, calls: by[v.handle] || [] }); });
    Object.keys(by).forEach(h => { if (!seen.has(h)) { seen.add(h); out.push({ h, calls: by[h] }); } });
    const quiet = s => !s.calls.length && /quiet/i.test(s.doing || '');
    return out.filter(s => s.note || s.calls.length).sort((a, b) => quiet(a) - quiet(b) || b.calls.length - a.calls.length);
  }
  function seenSet() { try { return new Set(JSON.parse(localStorage.getItem('aie-seen-' + storyDate) || '[]')); } catch (e) { return new Set(); } }
  function markSeen(h) { const x = seenSet(); x.add(h); try { localStorage.setItem('aie-seen-' + storyDate, JSON.stringify([...x])); } catch (e) { /* not kept */ } }
  function ringOf(calls) {
    const n = calls.length; if (!n) return '';
    const bu = calls.filter(c => c.stance === 'bull').length, be = calls.filter(c => c.stance === 'bear').length;
    return `;--ring:conic-gradient(var(--bull) 0 ${(bu / n * 100).toFixed(1)}%, var(--mixed) 0 ${((n - be) / n * 100).toFixed(1)}%, var(--bear) 0 100%)`;
  }
  function storiesRow(m) {
    STORY = storyList(m); storyDate = m.date;
    if (!STORY.length) return '';
    const seen = seenSet();
    return `<div class="stories" aria-label="This week's analysts, as stories">${STORY.map((s, i) => `<button class="st-av${seen.has(s.h) ? ' seen' : ''}" data-story="${i}" style="--c:${hueOf(s.h)}${ringOf(s.calls)}" aria-label="@${esc(s.h)}: open their week"><span class="av"><i>${esc(initials(s.h))}</i></span><small>${esc(s.h)}</small></button>`).join('')}</div>`;
  }
  function storyOpen(i) {
    let el = $('#story');
    if (!el) {
      el = document.createElement('div'); el.id = 'story'; el.className = 'story';
      el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', "The analysts' week");
      document.body.appendChild(el);
      el.addEventListener('pointerdown', e => { svPress = Date.now(); svY0 = e.clientY; el.classList.add('paused'); });
      el.addEventListener('pointermove', e => { if (svY0 == null) return; const dy = Math.max(0, e.clientY - svY0); el.style.setProperty('--dy', dy + 'px'); });
      const up = e => { el.classList.remove('paused'); if (svY0 == null) return; const dy = e.clientY - svY0; svY0 = null; el.style.setProperty('--dy', '0px'); if (dy > 90) { svPress = 0; storyClose(); } };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
      el.addEventListener('click', e => {
        if (e.target.closest('a')) return;
        if (e.target.closest('[data-sv-close]')) { storyClose(); return; }
        const nv = e.target.closest('[data-sv]');
        if (nv && Date.now() - svPress < 350) storyShow(svIdx + (+nv.dataset.sv));
      });
    }
    el.hidden = false; document.body.classList.add('story-on'); storyShow(i);
  }
  function storyShow(i) {
    const el = $('#story');
    if (i < 0) i = 0;
    if (i >= STORY.length) { storyClose(); return; }
    svIdx = i; const s = STORY[i]; markSeen(s.h);
    el.style.setProperty('--c', hueOf(s.h));
    el.innerHTML = `<div class="sv-card">
      <div class="sv-bars">${STORY.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"><b></b></i>`).join('')}</div>
      <header class="sv-head"><span class="av" style="--c:${hueOf(s.h)}${ringOf(s.calls)}"><i>${esc(initials(s.h))}</i></span><span class="sv-who"><b>@${esc(s.h)}</b><small>${s.doing ? esc(s.doing) + ' · ' : ''}${i + 1} of ${STORY.length}</small></span><button class="sv-x" data-sv-close aria-label="Close">×</button></header>
      <div class="sv-body">
        ${s.note ? `<p class="sv-note">${esc(s.note)}</p>` : ''}
        ${s.change && s.change.text ? `<p class="sv-chg"><b>Changed ${s.change.date ? fmtDate(s.change.date) : ''}</b> ${esc(s.change.text)}</p>` : ''}
        ${s.calls.length ? `<ul class="sv-calls">${s.calls.map(c => `<li><span class="sv-t">${esc(shortT(c.t))}</span><span class="st ${esc(STANCE_W[c.stance] || 'mixed')}">${STANCE[c.stance] || esc(c.stance)}</span><p>${esc(c.note || '')}</p></li>`).join('')}</ul>` : ''}
      </div>
      <footer class="sv-foot">${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">Open the post ↗</a>` : '<span></span>'}<span class="sv-hint">Tap to move · hold to pause</span></footer>
    </div>
    <button class="sv-nav prev" data-sv="-1" aria-label="Previous analyst"></button><button class="sv-nav next" data-sv="1" aria-label="Next analyst"></button>`;
    const bar = el.querySelector('.sv-bars i.on b');
    if (bar && !REDUCED) bar.addEventListener('animationend', () => { if (!el.hidden && svIdx === i) storyShow(i + 1); });
  }
  function storyClose() {
    const el = $('#story'); if (!el || el.hidden) return;
    el.hidden = true; document.body.classList.remove('story-on');
    const seen = seenSet();
    document.querySelectorAll('.st-av').forEach(b => { const s = STORY[+b.dataset.story]; if (s) b.classList.toggle('seen', seen.has(s.h)); });
  }
  document.addEventListener('keydown', e => {
    const el = $('#story'); if (!el || el.hidden) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); storyClose(); }
    else if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); storyShow(svIdx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); storyShow(svIdx - 1); }
  }, true);
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-story]'); if (!b || e.target.closest('a')) return;
    e.preventDefault(); storyOpen(+b.dataset.story);
  });

  // ---------- the app: the front tiles ----------
  function ringTile(ahead, n) {
    const p = n ? ahead / n : 0;
    return `<span class="ring"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="rg-b" cx="22" cy="22" r="18"/><circle class="rg-f" cx="22" cy="22" r="18" stroke-dasharray="${(p * 113.1).toFixed(1)} 113.1"/></svg><b>${ahead}<small>/${n}</small></b></span>`;
  }
  function calPage(iso) { return `<span class="calpg"><small>${MONTHS[+iso.slice(5, 7) - 1]}</small><b>${+iso.slice(8, 10)}</b></span>`; }
  // renderPubWeek: replaced on 1 Dec 2026 by renderPubWeekD (design D, below); the old version is in git before that date.

  function renderPubRecord() {
    const el = $('#record'), st = pubStats();
    const A = (P.analysts || []).filter(a => a.scored).sort((a, b) => (b.avgEdge || 0) - (a.avgEdge || 0));
    el.innerHTML = `<header class="pg-head"><p class="kicker">The record${P.pricesAsOf ? ` · marked at ${esc(fmtMYT(P.pricesAsOf))}` : ''}</p>
        <h1>Every call, <strong>losses included.</strong></h1>
        <p class="dek">${st.n} call${st.n === 1 ? '' : 's'}, each marked against ${esc(P.bench)} from the day it opened. A record you can check is the reason to read the rest.</p></header>
      ${st.n ? pubBig(st) : ''}
      <section class="isec"><h2>The scorecard</h2>${st.n ? pubTable(st.rows) : '<p class="muted">No calls yet.</p>'}</section>
      ${A.length ? `<section class="isec"><h2>The analysts' own record</h2>
        <p class="sec-note">Every stance an analyst took on a name, scored against ${esc(P.bench)} since they took it. A bear call scores when the stock lags. Edge is in points.</p>
        <div class="scroll"><table class="rec"><thead><tr><th>Analyst</th><th class="r">Stances</th><th class="r">Scored</th><th class="r">Hit rate</th><th class="r">Avg edge</th></tr></thead><tbody>
        ${A.map(a => `<tr><td>${who(a.handle)}${a.name ? ` <span class="muted small">${esc(a.name)}</span>` : ''}</td><td class="num r">${a.calls}</td><td class="num r">${a.scored}</td><td class="num r">${a.hitRate == null ? '—' : a.hitRate + '%'}</td><td class="num r ${a.avgEdge >= 0 ? 'up' : 'dn'}">${sgn(a.avgEdge)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}`;
    motion(el);
  }
  // In the company drawer on the public site: what the analysts said about this name in the latest note.
  function pubBlock(t) {
    if (!P) return '';
    const m = P.issues[0], b = m.board.find(x => x.ticker === t);
    if (!b) return '';
    return `<section class="desk-block"><div class="db-head"><h4>In the weekly note</h4><span class="conf">${fmtDate(m.date)}</span></div>
      <ul class="devlist">${b.views.map(v => `<li><a class="st ${esc(v.stance)}" href="${esc(v.url || '#')}" target="_blank" rel="noopener">${STANCE[v.stance] || esc(v.stance)}</a> <span class="who">@${esc(v.handle)}</span> ${esc(v.note || '')}</li>`).join('')}</ul>
      ${b.read ? `<div class="watch"><b>Desk read.</b> ${esc(b.read)}</div>` : ''}</section>`;
  }

  // ---------- This week, design D (1 Dec 2026): the desk as a shared canvas ----------
  // The analysts are named cursors: on the first screen they gather around what waits on you, and on each
  // call's chart they sit on the day and price where they took a side. The signature, a blue selection box
  // with square handles, marks only what waits on you. Purple is the desk's own colour: its logo, its cursor,
  // the live price and the drawings of the real things each company makes.
  const ARROW = '<svg viewBox="0 0 18 20" aria-hidden="true"><path d="M1 1 L1 15 L5 11.5 L8 18 L10.6 16.8 L7.7 10.4 L13 10.2 Z"/></svg>';
  const HANDLES = '<i class="h h1"></i><i class="h h2"></i><i class="h h3"></i><i class="h h4"></i>';
  const dShort = iso => `${+iso.slice(8, 10)} ${MONTHS[+iso.slice(5, 7) - 1]}`;
  const roster = () => (K && K.analysts) || (P && P.analysts) || [];
  const anName = h => { const a = roster().find(x => x.handle === h); return a && a.name ? a.name.replace(/ \(.*\)$/, '') : h; };
  const anRole = h => (roster().find(x => x.handle === h) || {}).role || '';
  const isSceptic = h => /sceptic/.test(anRole(h));
  const doingOf = v => /long|adding|buy/i.test(v.doing || '') ? 'bull' : /cash|short|sell/i.test(v.doing || '') ? 'bear' : /mixed/i.test(v.doing || '') ? 'mixed' : 'quiet';
  // The hero head: a short line to set large. A long headline that opens "A relief week: ..." gives the part
  // before the colon to the head and the rest to the paragraph under it.
  function heroHead(text) {
    const t = String(text || '').trim(), ci = t.indexOf(':');
    if (t.length > 90 && ci > 0 && ci < 48) { const rest = t.slice(ci + 1).trim(); return { k: t.slice(0, ci) + '.', g: '', rest: rest.charAt(0).toUpperCase() + rest.slice(1) }; }
    const ps = t.split(/(?<=[.!?])\s+/);
    return { k: ps[0] || '', g: ps.slice(1).join(' '), rest: '' };
  }
  function wordsIn(text, cls) { return esc(text).split(/(\s+)/).map((w, i) => /^\s+$/.test(w) ? w : `<span class="${cls}" style="--i:${i}">${w}</span>`).join(''); }

  // The real things these companies make, drawn in ink with the desk's purple. One per call.
  const OBJ_OF = { MU: 'dram', '005930.KS': 'hbm', '000660.KS': 'hbm', SNDK: 'ssd', COHR: 'optic', TSM: 'wafer' };
  const OBJ_LAYER = { memory: 'dram', optics: 'optic', foundry: 'wafer', accelerators: 'chip', networking: 'optic', robotics: 'actuator' };
  const OBJ_NAME = { dram: 'a DRAM module', hbm: 'a stack of HBM memory', ssd: 'an NVMe flash drive', optic: 'an optical transceiver', wafer: 'a silicon wafer', chip: 'a chip package', hall: 'a data centre', rack: 'a rack of GPU servers', gpu: 'an accelerator with its HBM', server: 'an open server tray', switch: 'a network switch', litho: 'a lithography machine', substrate: 'package substrates', pylon: 'a power line', actuator: 'a harmonic actuator joint' };
  function objKind(t) { return OBJ_OF[t] || OBJ_LAYER[(byTicker[t] || {}).layer] || 'chip'; }
  function objectSVG(t) { return objSVG(objKind(t), nameOf(t).split(' (')[0]); }
  function objSVG(k, label) {
    let g = '';
    if (k === 'dram') {
      g = `<rect class="ob-pcb" x="6" y="24" width="148" height="44" rx="3"/>` +
        [0, 1, 2, 3].map(i => `<rect class="ob-chip" x="${15 + i * 34}" y="31" width="26" height="19" rx="1.5"/><circle class="ob-pin1" cx="${18.5 + i * 34}" cy="34.5" r="1.1"/>`).join('') +
        `<rect class="ob-label" x="15" y="54" width="44" height="5" rx="1"/>` +
        Array.from({ length: 22 }, (_, i) => `<rect class="ob-gold" x="${10 + i * 6.3 + (i > 10 ? 5 : 0)}" y="61" width="4" height="7" rx=".6"/>`).join('') +
        `<rect class="ob-gap" x="77" y="62" width="5" height="7"/>`;
    } else if (k === 'hbm') {
      const face = (y, cls) => `<polygon class="${cls}" points="42,${y} 112,${y} 128,${y - 11} 58,${y - 11}"/><rect class="${cls} ob-side" x="42" y="${y}" width="70" height="5"/><polygon class="${cls} ob-side2" points="112,${y} 128,${y - 11} 128,${y - 6} 112,${y + 5}"/>`;
      g = `<polygon class="ob-metal" points="20,82 140,82 152,72 32,72"/><rect class="ob-metal ob-side" x="20" y="82" width="120" height="4"/>` +
        [0, 1, 2, 3, 4].map(i => face(70 - i * 9, i === 4 ? 'ob-top' : 'ob-die')).join('') +
        `<polygon class="ob-chip" points="118,74 140,74 146,69 124,69"/>`;
    } else if (k === 'ssd') {
      g = `<rect class="ob-pcb" x="6" y="36" width="148" height="30" rx="2"/><circle class="ob-hole" cx="9" cy="51" r="5"/>` +
        `<rect class="ob-chip" x="22" y="41" width="22" height="20" rx="1.5"/><rect class="ob-nand" x="52" y="40" width="38" height="22" rx="1.5"/><rect class="ob-nand" x="96" y="40" width="38" height="22" rx="1.5"/>` +
        `<text class="ob-print" x="71" y="54">NAND</text><text class="ob-print" x="115" y="54">NAND</text>` +
        Array.from({ length: 6 }, (_, i) => `<rect class="ob-gold" x="140" y="${39 + i * 4.4}" width="11" height="2.6" rx=".5"/>`).join('') + `<rect class="ob-gap" x="140" y="48" width="14" height="3"/>`;
    } else if (k === 'optic') {
      g = `<path class="ob-fibre" d="M8 30 C 22 30, 22 44, 34 46"/><path class="ob-fibre" d="M8 40 C 20 40, 22 50, 34 52"/>` +
        `<rect class="ob-metal" x="32" y="36" width="92" height="28" rx="4"/>` +
        [0, 1, 2, 3, 4, 5].map(i => `<line class="ob-rib" x1="${46 + i * 8}" x2="${46 + i * 8}" y1="40" y2="60"/>`).join('') +
        `<rect class="ob-chip" x="98" y="41" width="18" height="18" rx="2"/><circle class="ob-light" cx="107" cy="50" r="3.2"/>` +
        `<path class="ob-tab" d="M124 42 h18 a8 8 0 0 1 0 16 h-18"/><line class="ob-beam" x1="142" x2="156" y1="50" y2="50"/>`;
    } else if (k === 'wafer') {
      const cells = []; for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) { const x = 44 + c * 8, y = 14 + r * 8, dx = x + 4 - 80, dy = y + 4 - 50; if (dx * dx + dy * dy < 34 * 34) cells.push(`<rect class="${(r * 3 + c * 5) % 11 === 0 ? 'ob-diehi' : 'ob-cell'}" x="${x + .6}" y="${y + .6}" width="6.8" height="6.8" rx=".8"/>`); }
      g = `<circle class="ob-wafer" cx="80" cy="50" r="40"/><circle class="ob-ring" cx="80" cy="50" r="36.5"/>${cells.join('')}<path class="ob-notch" d="M76.5 90 L80 86 L83.5 90 Z"/>`;
    } else if (k === 'hall') {
      g = [0, 1, 2, 3].map(i => `<rect class="ob-metal" x="${24 + i * 30}" y="14" width="24" height="14" rx="2"/><circle class="ob-fan" cx="${36 + i * 30}" cy="21" r="4.6"/><line class="ob-line" x1="${36 + i * 30}" x2="${36 + i * 30}" y1="16.4" y2="25.6"/>`).join('') +
        `<rect class="ob-roof" x="12" y="28" width="136" height="7" rx="1.5"/><rect class="ob-wall" x="16" y="35" width="128" height="53" rx="1"/>` +
        [0, 1].map(r => [0, 1, 2, 3, 4, 5].map(c => `<rect class="ob-chip" x="${26 + c * 19}" y="${43 + r * 21}" width="13" height="15" rx="1"/>${(r * 7 + c * 3) % 4 === 0 ? `<circle class="ob-led" cx="${32.5 + c * 19}" cy="${47 + r * 21}" r="1.5"/>` : ''}`).join('')).join('') +
        `<line class="ob-ground" x1="4" x2="156" y1="88" y2="88"/>`;
    } else if (k === 'rack') {
      g = `<rect class="ob-chip" x="50" y="5" width="60" height="88" rx="3"/>` +
        Array.from({ length: 7 }, (_, i) => `<rect class="ob-sled" x="55" y="${11 + i * 11.4}" width="50" height="8.6" rx="1"/><line class="ob-vent" x1="59" x2="84" y1="${15.3 + i * 11.4}" y2="${15.3 + i * 11.4}"/><circle class="ob-led" cx="99" cy="${15.3 + i * 11.4}" r="1.6"/>`).join('') +
        `<rect class="ob-chip" x="54" y="93" width="8" height="3"/><rect class="ob-chip" x="98" y="93" width="8" height="3"/><line class="ob-ground" x1="20" x2="140" y1="96" y2="96"/>`;
    } else if (k === 'gpu') {
      g = `<rect class="ob-sub" x="20" y="10" width="120" height="80" rx="4"/>` +
        [[32, 22], [32, 52], [110, 22], [110, 52]].map(([x, y]) => `<rect class="ob-chip" x="${x}" y="${y}" width="18" height="26" rx="1.5"/><line class="ob-vent" x1="${x + 3}" x2="${x + 15}" y1="${y + 9}" y2="${y + 9}"/><line class="ob-vent" x1="${x + 3}" x2="${x + 15}" y1="${y + 17}" y2="${y + 17}"/>`).join('') +
        `<rect class="ob-top" x="56" y="24" width="48" height="52" rx="2"/><path class="ob-dieline" d="M56 41h48M56 58h48M72 24v52M88 24v52"/>` +
        Array.from({ length: 8 }, (_, i) => `<rect class="ob-gold" x="${28 + i * 14}" y="82" width="6" height="3" rx=".6"/><rect class="ob-gold" x="${28 + i * 14}" y="14" width="6" height="3" rx=".6"/>`).join('');
    } else if (k === 'server') {
      g = `<rect class="ob-metal" x="8" y="14" width="144" height="72" rx="3"/><rect class="ob-pcb" x="14" y="20" width="132" height="44" rx="2"/>` +
        [0, 1, 2, 3].map(i => `<rect class="ob-sink" x="${22 + i * 31}" y="26" width="24" height="32" rx="1.5"/>${[0, 1, 2, 3, 4].map(f => `<line class="ob-fin" x1="${26 + i * 31 + f * 4}" x2="${26 + i * 31 + f * 4}" y1="29" y2="55"/>`).join('')}`).join('') +
        Array.from({ length: 6 }, (_, i) => `<circle class="ob-fan" cx="${24 + i * 22.4}" cy="75" r="7"/><circle class="ob-hub" cx="${24 + i * 22.4}" cy="75" r="2"/>`).join('');
    } else if (k === 'switch') {
      const lit = [0, 3, 4, 7, 9, 10, 13, 18, 20, 22];
      g = `<rect class="ob-chip" x="6" y="26" width="148" height="40" rx="3"/>` +
        [0, 1].map(r => Array.from({ length: 12 }, (_, i) => `<rect class="ob-port" x="${14 + i * 11}" y="${33 + r * 15}" width="8" height="9" rx="1"/>${lit.includes(r * 12 + i) ? `<circle class="ob-led" cx="${18 + i * 11}" cy="${31 + r * 15}" r="1.1"/>` : ''}`).join('')).join('') +
        [[1, 0], [4, 0], [9, 1], [10, 1]].map(([i, r]) => `<path class="ob-cable" d="M${18 + i * 11} ${42 + r * 15} C ${18 + i * 11} ${74 + r * 4}, ${30 + i * 11} ${80}, ${40 + i * 12} 96"/>`).join('');
    } else if (k === 'litho') {
      g = `<rect class="ob-metal" x="10" y="56" width="140" height="32" rx="3"/><rect class="ob-metal2" x="60" y="8" width="40" height="50" rx="3"/>` +
        [20, 31, 42].map(y => `<ellipse class="ob-lens" cx="80" cy="${y}" rx="15" ry="3.6"/>`).join('') +
        `<path class="ob-beamv" d="M80 46 V 64"/><ellipse class="ob-top" cx="80" cy="67" rx="18" ry="4.5"/>` +
        `<rect class="ob-chip" x="20" y="63" width="28" height="17" rx="1.5"/><path class="ob-screen" d="M24 74 l5 -4 4 3 6 -6 5 3"/><rect class="ob-chip" x="116" y="64" width="22" height="6" rx="1"/><rect class="ob-chip" x="116" y="74" width="22" height="6" rx="1"/><line class="ob-ground" x1="4" x2="156" y1="88" y2="88"/>`;
    } else if (k === 'substrate') {
      const slab = (y, cls) => `<polygon class="${cls}" points="28,${y} 116,${y} 136,${y - 14} 48,${y - 14}"/><rect class="${cls} ob-side" x="28" y="${y}" width="88" height="5"/><polygon class="${cls} ob-side2" points="116,${y} 136,${y - 14} 136,${y - 9} 116,${y + 5}"/>`;
      const balls = []; for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) balls.push(`<circle class="ob-ball" cx="${(36 + c * 9.6 + r * 5).toFixed(1)}" cy="${(48 - r * 3.4).toFixed(1)}" r="1.9"/>`);
      g = slab(82, 'ob-glass') + slab(68, 'ob-sub') + slab(54, 'ob-sub2') + balls.join('');
    } else if (k === 'pylon') {
      g = `<path class="ob-line" d="M80 6 L62 92 M80 6 L98 92 M70 46 L90 46 M66 66 L94 66 M68 46 L92 66 M92 46 L66 66 M73 30 L87 30 M73 30 L89 46 M87 30 L71 46 M66 66 L96 90 M94 66 L64 90"/>` +
        `<path class="ob-line" d="M46 20 H114 M52 34 H108"/>` +
        [46, 114, 52, 108].map((x, i) => `<line class="ob-line" x1="${x}" x2="${x}" y1="${i < 2 ? 20 : 34}" y2="${(i < 2 ? 20 : 34) + 6}"/>`).join('') +
        `<path class="ob-wire" d="M46 26 C 30 40, 14 42, 2 38"/><path class="ob-wire" d="M114 26 C 130 40, 146 42, 158 38"/><path class="ob-wire" d="M52 40 C 34 54, 16 56, 2 52"/><path class="ob-wire" d="M108 40 C 126 54, 144 56, 158 52"/>` +
        `<circle class="ob-led" cx="24" cy="38.6" r="2.2"/><circle class="ob-led" cx="136" cy="52.6" r="2.2"/><line class="ob-ground" x1="4" x2="156" y1="92" y2="92"/>`;
    } else if (k === 'actuator') {
      const teeth = Array.from({ length: 12 }, (_, i) => {
        const a = (i * 30) * Math.PI / 180, x1 = (80 + 27 * Math.cos(a)).toFixed(1), y1 = (50 + 27 * Math.sin(a)).toFixed(1);
        const x2 = (80 + 32 * Math.cos(a)).toFixed(1), y2 = (50 + 32 * Math.sin(a)).toFixed(1);
        return `<line class="ob-line" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
      }).join('');
      g = `<rect class="ob-metal" x="12" y="38" width="38" height="24" rx="3"/><rect class="ob-metal" x="110" y="38" width="38" height="24" rx="3"/>` +
        `<line class="ob-rib" x1="24" x2="24" y1="42" y2="58"/><line class="ob-rib" x1="34" x2="34" y1="42" y2="58"/>` +
        `<line class="ob-rib" x1="126" x2="126" y1="42" y2="58"/><line class="ob-rib" x1="136" x2="136" y1="42" y2="58"/>` +
        `<circle class="ob-wafer" cx="80" cy="50" r="32"/>${teeth}<circle class="ob-ring" cx="80" cy="50" r="24"/>` +
        `<circle class="ob-chip" cx="80" cy="50" r="14"/><circle class="ob-top" cx="80" cy="50" r="6"/>` +
        `<circle class="ob-led" cx="19" cy="44" r="1.8"/><circle class="ob-led" cx="141" cy="56" r="1.8"/>`;
    } else {
      g = [0, 1, 2, 3, 4].map(i => `<rect class="ob-gold" x="${56 + i * 10}" y="16" width="4" height="10" rx=".6"/><rect class="ob-gold" x="${56 + i * 10}" y="74" width="4" height="10" rx=".6"/>`).join('') +
        `<rect class="ob-pkg" x="48" y="24" width="64" height="52" rx="5"/><rect class="ob-top" x="62" y="34" width="36" height="32" rx="2"/>`;
    }
    return `<svg class="obj obj-${k}" viewBox="0 0 160 100" role="img" aria-label="${esc(label)}: ${OBJ_NAME[k] || 'a drawing'}">${g}</svg>`;
  }

  // The room: analysts seated around the card in the middle, never on it. Five above, five below, one on the left.
  const SEATS = [[2, 2, 0], [27, 9, 0], [50, 1, 0], [72, 8, 0], [97, 3, 1], [0, 46, 0], [1, 74, 0], [25, 84, 0], [50, 75, 0], [73, 85, 0], [97, 76, 1]];
  function roomHTML(voices, centre) {
    const vs = voices.filter(v => v.handle).slice(0, SEATS.length).map(v => ({ v, n: anName(v.handle).length }));
    if (vs.length) { const s = vs.reduce((a, b) => b.n < a.n ? b : a); vs.splice(vs.indexOf(s), 1); vs.splice(Math.min(5, vs.length), 0, s); }
    const curs = vs.map(({ v }, i) => {
      const [x, y, fl] = SEATS[i], s = doingOf(v);
      return `<button class="cur s-${s}${isSceptic(v.handle) ? ' sceptic' : ''}${fl ? ' flip' : ''}" type="button" data-h="${esc(v.handle)}" style="left:${x}%;top:${y}%;--i:${i};--dx:${((x - 50) * .9).toFixed(0)}px;--dy:${((y - 46) * .9).toFixed(0)}px" aria-label="${esc(anName(v.handle))}: ${esc(v.doing || 'no post this week')}">${ARROW}<span class="pill">${esc(anName(v.handle))}</span></button>`;
    }).join('');
    const key = `<p class="room-key"><span><i class="k-bull"></i>Long or adding</span><span><i class="k-bear"></i>Raising cash</span><span><i class="k-mixed"></i>Mixed</span><span><i class="k-quiet"></i>Quiet</span>${voices.some(v => isSceptic(v.handle)) ? '<span>Outlined: a sceptic seat</span>' : ''}</p>`;
    return `<div class="room" aria-label="This week's analysts, around what waits on you"><div class="waiting">${centre}</div>${curs}${key}</div>`;
  }
  function deskCursor(x, y) { return `<span class="cur desk" style="left:${x}px;top:${y}px" aria-hidden="true">${ARROW}<span class="pill">Desk</span></span>`; }

  // The speech bubble for whoever you point at or tap.
  let bub = null;
  function say(el, html) {
    if (!bub) { bub = document.createElement('div'); bub.className = 'dbubble'; bub.setAttribute('role', 'status'); document.body.appendChild(bub); }
    bub.innerHTML = html; bub.hidden = false;
    const r = el.getBoundingClientRect(), bw = bub.offsetWidth, bh = bub.offsetHeight;
    let left = r.left + 12, top = r.bottom + 10;
    if (left + bw > innerWidth - 12) left = innerWidth - bw - 12;
    if (top + bh > innerHeight - 12) top = r.top - bh - 10;
    bub.style.left = Math.max(12, left) + 'px'; bub.style.top = Math.max(12, top) + 'px';
  }
  const hush = () => { if (bub) bub.hidden = true; };
  let VOICES = [];
  function voiceHTML(h) {
    const v = VOICES.find(x => x.handle === h) || {}, role = anRole(h);
    return `<b>${esc(anName(h))}</b><div class="who">@${esc(h)}${role ? `, ${esc(role === 'sceptic' ? 'sceptic seat' : role)}` : ''}${v.doing ? `, this week: ${esc(v.doing)}` : ''}</div><div class="q">${esc(v.note || 'Nothing posted this week.')}</div>${v.conflict ? `<div class="meta">Discloses: ${esc(v.conflict)}</div>` : ''}`;
  }
  function stanceHTML(r, price, cur) {
    const p0 = r.priceAdj || r.price, since = price != null && p0 ? (price / p0 - 1) * 100 : null;
    const right = since == null ? '' : r.stance === 'bull' ? (since >= 0 ? 'so far right' : 'so far wrong') : r.stance === 'bear' ? (since <= 0 ? 'so far right' : 'so far wrong') : '';
    return `<b>${esc(anName(r.handle))}, ${esc(r.stance)}</b><div class="who">${dShort(r.since)} at ${num(p0)}${r.priceAdj ? '<sup title="adjusted for a share split">s</sup>' : ''} ${esc(cur || '')}</div><div class="q">${esc(r.note || '')}</div>${since != null ? `<div class="meta">Since then <span class="since">${since >= 0 ? '+' : '−'}${Math.abs(since).toFixed(1)}%</span>${right ? `, ${right}` : ''}</div>` : ''}`;
  }
  document.addEventListener('pointerover', e => {
    const c = e.target.closest && e.target.closest('.cur[data-h], .cur[data-r]'); if (!c) return;
    if (c.dataset.h) say(c, voiceHTML(c.dataset.h));
    else { const s = STAGE.find(x => x.t === c.dataset.t) || {}; say(c, stanceHTML(JSON.parse(c.dataset.r), s.price, s.cur)); }
  });
  document.addEventListener('pointerout', e => { if (e.pointerType !== 'touch' && e.target.closest && e.target.closest('.cur[data-h], .cur[data-r]')) hush(); });
  document.addEventListener('click', e => {
    const c = e.target.closest && e.target.closest('.cur[data-h], .cur[data-r]');
    if (!c) { hush(); return; }
    c.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
  });
  document.addEventListener('focusin', e => { const c = e.target.closest && e.target.closest('.cur[data-h], .cur[data-r]'); if (c) c.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); });
  document.addEventListener('focusout', e => { if (e.target.closest && e.target.closest('.cur')) hush(); });
  window.addEventListener('scroll', hush, { passive: true });

  // ---------- the calls: a slide sorter and one artifact on its field ----------
  let STAGE = [], stageT = '', stageDays = 130, stageW = 0;
  const FIELD = { buy: 'f-buy', wait: 'f-wait', frozen: 'f-frozen' };
  function stageWords(c) { return c.st === 'buy' ? (c.label === 'Add zone' ? 'In the add zone' : 'In the buy zone') : c.st === 'frozen' ? c.label : c.lv.buyBelow != null ? `Waiting for ${num(c.lv.buyBelow)}` : 'On the list'; }
  function mini(t) {
    const b = closes(t, 65); if (b.length < 2) return '';
    const v = b.map(x => x[1]), lo = Math.min(...v), hi = Math.max(...v);
    return `<svg viewBox="0 0 120 30" preserveAspectRatio="none" aria-hidden="true"><path d="${v.map((y, i) => `${i ? 'L' : 'M'}${(i / (v.length - 1) * 120).toFixed(1)} ${(28 - (y - lo) / (hi - lo || 1) * 26).toFixed(1)}`).join('')}"/></svg>`;
  }
  function sorterHTML() {
    return STAGE.map(c => {
      const card = `<span class="mini"><span class="tn"><b>${esc(c.name)}</b><small>${esc(c.s)}</small></span><span class="ts">${esc(stageWords(c))}</span>${mini(c.t)}</span>`;
      return `<button class="thumb ${FIELD[c.st]}" role="tab" type="button" data-t="${esc(c.t)}" aria-selected="false">${c.st === 'buy' ? `<span class="sel">${HANDLES}${card}</span>` : card}</button>`;
    }).join('');
  }
  function stagePick(t, scroll) {
    const c = STAGE.find(x => x.t === t) || STAGE[0]; if (!c) return; stageT = c.t;
    document.querySelectorAll('.thumb').forEach(b => b.setAttribute('aria-selected', b.dataset.t === c.t));
    const fld = $('#dfield'), art = $('#dart'); if (!fld || !art) return;
    fld.className = 'field ' + FIELD[c.st];
    const test = c.a.test || {};
    art.innerHTML = `
      <div class="a-head"><div><div class="a-top"><h3>${esc(c.name)}</h3><span class="tk">${esc(c.s)}</span><span class="pillx ${c.st}"><i></i>${esc(stageWords(c))}</span></div>
        <p class="a-why">${c.text || ''}</p></div>${objectSVG(c.t)}</div>
      <div class="a-bar"><div class="rng" role="group" aria-label="Time range">${[['1M', 22], ['3M', 65], ['6M', 130], ['All', 9999]].map(([k, d]) => `<button type="button" data-days="${d}" aria-pressed="${d === stageDays}">${k}</button>`).join('')}</div>
        <p class="a-key"><span><i class="k-bull"></i>Bull</span><span><i class="k-bear"></i>Bear</span><span><i class="k-mixed"></i>Mixed</span><span>Outlined: sceptic seat</span></p></div>
      <div class="plot" id="dplot"></div><p class="plot-note">Each arrow is an analyst's stance. Tap one to see who, and how it has gone since.</p>
      <div class="a-cols"><div><h4>The case</h4><p>${esc(c.a.thesis)}</p></div><div><h4>Wrong if</h4><p>${esc(c.a.invalidation)}</p></div><div><h4>Tested by</h4><p>${test.threshold ? `${esc(test.metric)}: ${esc(test.threshold)}${test.by ? `, due ${fmtDate(test.by)}` : ''}` : 'No named test yet'}</p></div></div>
      <a class="a-more" href="#c/${encodeURIComponent(c.t)}">The full case, the valuation and every tested line</a>`;
    art.classList.remove('swap'); void art.offsetWidth; art.classList.add('swap');
    stageDraw();
    if (scroll) fld.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
  }
  // The main chart: price, the buy zone, the break line, tags in the gutter, the analysts where they spoke.
  function stageDraw() {
    const el = $('#dplot'); if (!el) return;
    const W = Math.round(el.clientWidth); if (W < 80) return; stageW = W;
    const narrow = W < 560; el.classList.toggle('narrow', narrow);
    const c = STAGE.find(x => x.t === stageT), lv = c.lv, bars = closes(c.t, stageDays);
    if (bars.length < 5) { el.innerHTML = '<p class="muted">No price history for this name yet.</p>'; return; }
    const ts = bars.map(b => Date.parse(b[0])), vs = bars.map(b => b[1]), last = vs[vs.length - 1], t0 = ts[0], t1 = ts[ts.length - 1];
    const rows = ((K && K.track) || []).flatMap(a => a.rows || []).filter(r => r.ticker === c.t && Date.parse(r.since) >= t0 && r.price).map(r => Object.assign({}, r, { at: r.priceAdj || r.price }));
    const latestBy = Object.values(rows.reduce((a, r) => { if (!a[r.handle] || r.since > a[r.handle].since) a[r.handle] = r; return a; }, {}));
    const buy = lv.buyBelow, add = lv.addBelow != null ? lv.addBelow : buy, brk = lv.breakBelow;
    let lo = Math.min(...vs, add != null ? add : Infinity, brk != null ? brk : Infinity, ...latestBy.map(r => r.at)), hi = Math.max(...vs, buy != null ? buy : -Infinity, ...latestBy.map(r => r.at));
    const pad = (hi - lo) * .1; lo -= pad; hi += pad * 1.4;
    const H = Math.round(Math.max(280, Math.min(430, W * .5))), L = 0, T = 18, B = 28;
    const tagList = [['buy', 'Buy', buy], ['add', 'Add', add], ['break', 'Break', brk]].filter((v, i, a) => v[2] != null && a.findIndex(z => z[2] === v[2]) === i).map(([k, w, v]) => ({ k, txt: `${w} ${num(v)}`, v })).concat([{ k: 'now', txt: num(last), v: last }]);
    const R = Math.max(72, Math.round(Math.max(...tagList.map(s => s.txt.length)) * 7.4 + 26));
    const x = tm => L + (tm - t0) / (t1 - t0 || 1) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const cyy = v => Math.max(T, Math.min(H - B, y(v)));
    const rect = (a, b, cls) => a == null || b == null ? '' : (() => { const y1 = cyy(b), y2 = cyy(a); return y2 - y1 > .4 ? `<rect class="${cls}" x="${L}" y="${y1.toFixed(1)}" width="${(W - L - R).toFixed(1)}" height="${(y2 - y1).toFixed(1)}"/>` : ''; })();
    const step = niceStep(hi - lo, H < 340 ? 3 : 4); let grid = '';
    for (let g = Math.ceil(lo / step) * step; g <= hi; g += step) { const gy = y(g); if (gy < T || gy > H - B) continue; grid += `<line class="d-grid" x1="${L}" x2="${W - R}" y1="${gy.toFixed(1)}" y2="${gy.toFixed(1)}"/><text class="d-yt" x="${L + 2}" y="${(gy - 6).toFixed(1)}">${tickFmt(g, step)}</text>`; }
    const line = vs.map((v, i) => `${i ? 'L' : 'M'}${x(ts[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const area = `${line}L${x(t1).toFixed(1)} ${H - B}L${x(t0).toFixed(1)} ${H - B}Z`;
    const lvl = (v, cls) => v == null ? '' : `<line class="${cls}" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`;
    const tags = spread(tagList.map(tg => Object.assign(tg, { y: y(tg.v) })), 26, T + 11, H - B - 11);
    const tagHTML = tags.map((tg, i) => `<span class="ltag lt-${tg.k}" style="left:${W - R + 12}px;top:${tg.ly.toFixed(1)}px;--i:${i}">${esc(tg.txt)}</span>`).join('');
    const leads = tags.filter(tg => Math.abs(tg.ly - tg.y) > 2).map(tg => `<path class="d-lead" d="M${W - R} ${tg.y.toFixed(1)} L${W - R + 6} ${tg.ly.toFixed(1)}"/>`).join('');
    const placed = tags.map(tg => ({ x: W - R + 6, y: tg.ly - 12, w: R, h: 24 }));
    const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const curs = latestBy.sort((a, b) => a.since < b.since ? -1 : 1).map(r => {
      const px = x(Date.parse(r.since)), py = y(r.at), nm = anName(r.handle), w = narrow ? 0 : nm.length * 7 + 18, h = narrow ? 0 : 22;
      const flip = px + 13 + w > W - R - 4; const box = { x: flip ? px - 9 - w : px + 13, y: py + 13, w, h };
      for (let k = 0; k < 8 && placed.some(p => hit(p, box)); k++) box.y += (k % 2 ? -1 : 1) * 26 * (k + 1);
      box.y = Math.max(T, Math.min(H - B - h, box.y)); placed.push(box);
      return { r, px, py, flip, dy: box.y - (py + 13) };
    });
    const curHTML = curs.map((k, i) => `<button class="cur s-${esc(k.r.stance)}${isSceptic(k.r.handle) ? ' sceptic' : ''}${k.flip ? ' flip' : ''}" type="button" data-t="${esc(c.t)}" data-r="${esc(JSON.stringify(k.r))}" style="left:${k.px.toFixed(1)}px;top:${k.py.toFixed(1)}px;--i:${i}" aria-label="${esc(anName(k.r.handle))}, ${esc(k.r.stance)} on ${dShort(k.r.since)}">${ARROW}<span class="pill" style="top:${(13 + k.dy).toFixed(1)}px">${esc(anName(k.r.handle))}</span></button>`).join('');
    let sel = '';
    if (c.st === 'buy') {
      const nowTag = tags.find(tg => tg.k === 'now'), bx = x(t1) - 22, by = Math.min(y(last), nowTag.ly) - 18;
      sel = `<div class="sel" style="left:${bx.toFixed(1)}px;top:${by.toFixed(1)}px;width:${(W - R + 12 + nowTag.txt.length * 7.4 + 18 - bx + 8).toFixed(1)}px;height:${(Math.abs(y(last) - nowTag.ly) + 36).toFixed(1)}px"><span class="tag blue sel-tag">Waiting on you</span>${HANDLES}</div>`;
    }
    const id = regChart({ W, H, x0: L, x1: W - R, t0, t1, x, y, series: [{ label: c.s, pts: ts.map((tm, i) => [tm, vs[i]]) }], fmt: v => `${num(v)} ${c.cur}`, note: buy ? v => `${v >= buy ? '+' : '−'}${Math.abs((v / buy - 1) * 100).toFixed(1)}% vs the buy line` : null });
    el.innerHTML = `<svg class="dz" data-ch="${id}" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.name)}: ${bars.length} daily closes against its buy zone and break line, with ${curs.length} analyst stances marked">
        ${rect(add, buy, 'd-band')}${rect(brk != null ? brk : lo, add, 'd-band2')}${grid}${monthTicks(ts, x, H - 8, W - R)}${lvl(add, 'd-add')}${lvl(buy, 'd-buy')}${lvl(brk, 'd-break')}<path class="d-area" d="${area}"/><path class="d-line" pathLength="1" d="${line}"/>${leads}<circle class="d-dot" cx="${x(t1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="4.5"/>${hairs(T, H - B)}</svg>
      <div class="over">${tagHTML}${sel}${curHTML}</div>`;
  }
  let stageRO = null;
  function stageWire() {
    const s = $('#dsorter'), a = $('#dart'), f = $('#dfield'); if (!s || !a) return;
    s.addEventListener('click', e => { const b = e.target.closest('.thumb'); if (b) stagePick(b.dataset.t); });
    s.addEventListener('keydown', e => {
      if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const all = [...s.querySelectorAll('.thumb')], i = all.indexOf(document.activeElement); if (i < 0) return;
      e.preventDefault(); const n = all[(i + (e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]; n.focus(); stagePick(n.dataset.t);
    });
    a.addEventListener('click', e => { const b = e.target.closest('.rng button'); if (b) { stageDays = +b.dataset.days; stagePick(stageT); } });
    if (stageRO) stageRO.disconnect();
    stageRO = new ResizeObserver(() => { const el = $('#dplot'); if (el && Math.abs(el.clientWidth - stageW) > 4) stageDraw(); });
    stageRO.observe(f);
  }

  // ---------- the record, the calendar and the close ----------
  function divBar(v, max) { const w = Math.min(50, Math.abs(v) / (max || 1) * 50); return `<span class="div"><i class="${v >= 0 ? 'up' : 'dn'}" style="${v >= 0 ? 'left:50%' : `left:${(50 - w).toFixed(1)}%`};width:${w.toFixed(1)}%"></i></span>`; }
  function recordD(rows, analysts, bench, stats) {
    const ed = rows.slice().sort((a, b) => b.edge - a.edge), mx = Math.max(...ed.map(e => Math.abs(e.edge)), 1);
    const an = analysts.filter(t => t.scored > 0 && t.avgEdge != null).sort((a, b) => b.avgEdge - a.avgEdge), amx = Math.max(...an.map(t => Math.abs(t.avgEdge)), 1);
    return `<div class="stats">${stats.map(s => `<div class="stat"><b>${s[0]}</b><span>${s[1]}</span></div>`).join('')}</div>
      <div class="lists">
        <div><h3>Each call against ${esc(bench)}</h3><p class="sub">Points ahead or behind since it opened</p><div class="rows">${ed.map(r => `<a class="drow" href="#c/${encodeURIComponent(r.ticker)}"><span class="nm"><b>${esc((nameOf(r.ticker) || r.name || r.ticker).split(' (')[0])}</b><small>opened ${dShort(r.opened)}${r.closed ? ', closed' : ''}</small></span>${divBar(r.edge, mx)}<span class="v">${sgn(r.edge)}</span></a>`).join('')}</div></div>
        ${an.length ? `<div><h3>Whose stances have worked</h3><p class="sub">Average points against ${esc(bench)} on each analyst's scored stances</p><div class="rows">${an.map(t => `<div class="drow"><span class="nm"><b>${esc(anName(t.handle))}</b><small>${t.scored} scored, ${t.hitRate}% right${isSceptic(t.handle) ? ', sceptic seat' : ''}</small></span>${divBar(t.avgEdge, amx)}<span class="v">${sgn(t.avgEdge)}</span></div>`).join('')}</div></div>` : ''}
      </div>`;
  }
  function calD(evs, today) {
    const d0 = new Date(today + 'T00:00:00Z'); d0.setUTCDate(d0.getUTCDate() - ((d0.getUTCDay() + 6) % 7));
    let out = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div class="dow">${d}</div>`).join('');
    for (let i = 0; i < 14; i++) {
      const d = new Date(d0); d.setUTCDate(d0.getUTCDate() + i); const iso = d.toISOString().slice(0, 10), here = evs.filter(e => e.date === iso);
      out += `<div class="day${iso < today ? ' past' : ''}${iso === today ? ' today' : ''}${here.length ? ' has' : ''}"><span class="dnum">${i === 0 || d.getUTCDate() === 1 ? dShort(iso) : d.getUTCDate()}</span>${here.map(e => `<div class="ev">${e.t ? `<b>${esc(shortT(e.t))}</b>` : ''}${esc(e.text)}</div>`).join('')}</div>`;
    }
    const later = evs.filter(e => { const end = new Date(d0); end.setUTCDate(end.getUTCDate() + 14); return e.date >= end.toISOString().slice(0, 10); }).slice(0, 4);
    return `<div class="wcal">${out}</div>${later.length ? `<ul class="later">${later.map(e => `<li><time>${dShort(e.date)}</time>${e.t ? `<b>${esc(shortT(e.t))}</b> ` : ''}${esc(e.text)}</li>`).join('')}</ul>` : ''}`;
  }
  const GLASSES = '<svg class="glasses" viewBox="0 0 220 120" aria-hidden="true"><circle pathLength="1" cx="58" cy="70" r="36"/><circle pathLength="1" cx="162" cy="70" r="36"/><path pathLength="1" d="M94 66c10-8 22-8 32 0"/><path pathLength="1" d="M22 62 6 34"/><path pathLength="1" d="M198 62l16-28"/><path pathLength="1" d="M40 60c6-10 16-14 26-12"/><path pathLength="1" d="M144 60c6-10 16-14 26-12"/></svg>';
  function closeD(pushback, more) {
    const pb = (pushback || []).filter(Boolean).slice(0, 2);
    return pb.length ? `<section class="dsec2 dclose reveal" id="d-close"><div class="dwrap dclose-in">${GLASSES}<div><h2>What would make this week wrong?</h2>${pb.map(p => `<p>${esc(p)}</p>`).join('')}${more || ''}</div></div></section>` : '';
  }
  // One-time arrivals: record bars grow and the glasses draw themselves when they first come into view.
  function arrive(root) {
    root.querySelectorAll('.stats b').forEach(b => b.classList.add('cnt'));
    if (REDUCED || !('IntersectionObserver' in window)) { root.querySelectorAll('.reveal').forEach(s => s.classList.add('in')); return; }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .25 });
    root.querySelectorAll('.reveal').forEach(s => io.observe(s));
    root.querySelectorAll('.stats b').forEach(b => {
      const m = /^([−+-]?)(\d+(?:\.\d+)?)(.*)$/.exec(b.textContent.trim()); if (!m) return;
      const end = parseFloat(m[2]), dec = (m[2].split('.')[1] || '').length, tail = m[3];
      const o = new IntersectionObserver(es => { if (!es[0].isIntersecting) return; o.disconnect(); const t0 = performance.now();
        const f = now => { const k = Math.min(1, (now - t0) / 1000), e = 1 - Math.pow(1 - k, 3); b.textContent = m[1] + (end * e).toFixed(dec) + tail; if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { threshold: .6 });
      b.textContent = m[1] + (0).toFixed(dec) + tail; o.observe(b);
    });
  }

  // ---------- the private issue ----------
  // ---------- the weekly issue & NY hedge fund terminal (format v3, upgraded 17 Dec 2026) ----------
  let issueView = true;

  let quadFilter = 'all';      // all | us | ideas | hunt | short
  let quadSel = null;          // currently selected ticker in Quiet vs. Loud Quadrant
  const VERB = { buy: 'Buy', hold: 'Hold', short: 'Short', avoid: 'Avoid', exit: 'Exit' };
  const VERB_LONG = { buy: 'buy up to', hold: 'add only under', short: 'short above', avoid: 'look again under', exit: 'look again under' };
  const FIELD_OF = { buy: 'f-buy', hold: 'f-wait', short: 'f-frozen', avoid: 'f-frozen', exit: 'f-frozen' };
  const TEMP_WORD = { heating: 'Heating', steady: 'Steady', cooling: 'Cooling', unknown: 'No read' };
  const CROWD_WORD = { quiet: 'Quiet on X', building: 'Building on X', crowded: 'Crowded on X' };
  const layerName = id => (byLayer[id] || {}).name || id;
  const srcLink = (u, label) => u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(label || 'source')}</a>` : '';
  function vsBuy(price, cap, verdict) {
    if (price == null || cap == null) return 'No price on the sheet';
    const d = (price / cap - 1) * 100;
    if (verdict === 'short') return d >= 0 ? 'At or above short trigger' : `${Math.abs(d).toFixed(1)}% below short level`;
    return d <= 0 ? 'At or under the buy-up-to price' : `${d.toFixed(1)}% above the buy-up-to price`;
  }

  const CCY_SYM = { USD: '$', TWD: 'NT$', KRW: '₩', HKD: 'HK$', EUR: '€', GBP: '£', JPY: '¥', SEK: 'SEK ', CAD: 'C$', CNY: 'CN¥' };
  function ccyPx(v, cur) {
    if (v == null) return '—';
    const sym = CCY_SYM[cur] || (cur ? cur + ' ' : '');
    const dec = (cur === 'KRW' || cur === 'TWD' || cur === 'JPY' || v >= 500) ? 0 : 2;
    return sym + v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
  }
  function splitHeadline(hl) {
    const s = String(hl || '').trim();
    let depth = 0, cut = -1;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') depth = Math.max(0, depth - 1);
      else if (depth === 0 && s[i] === ';' && s[i + 1] === ' ' && i >= 24) { cut = i; break; }
    }
    if (cut > 0 && s.length > 85) {
      const rest = s.slice(cut + 2).trim();
      return { k: s.slice(0, cut) + '.', g: '', rest: rest ? rest[0].toUpperCase() + rest.slice(1) : '' };
    }
    if (s.length > 105) {
      // Split at first colon outside parens if long
      depth = 0;
      for (let i = 0; i < s.length - 1; i++) {
        if (s[i] === '(') depth++;
        else if (s[i] === ')') depth = Math.max(0, depth - 1);
        else if (depth === 0 && s[i] === ':' && s[i + 1] === ' ' && i >= 24 && i <= 80) {
          const rest = s.slice(i + 2).trim();
          return { k: s.slice(0, i) + '.', g: '', rest: rest ? rest[0].toUpperCase() + rest.slice(1) : '' };
        }
      }
    }
    return heroHead(s);
  }
  function quadLabelName(p) {
    if (/^\d/.test(p.ticker)) return (p.name || p.ticker).split(/\s+(?:Technology|Technologies|Electronics|Optoelectronics|Semiconductor|Holding|Inc|Corp|ATE)\b/i)[0].split(' (')[0].trim().slice(0, 14);
    return shortT(p.ticker);
  }
  // Highlight key numbers/multiples/tickers and turn dense paragraphs into crisp scannable bullet points
  function hiNums(s) {
    return esc(s).replace(/((?:US\$|NT\$|HK\$|\$|₩|€|£)?\d[\d,.]*(?:\s*(?:–|-|to)\s*(?:US\$|NT\$|HK\$|\$|₩)?\d[\d,.]*)?(?:%|x|bn|m|B|M|k|bps|pts)?(?:\s*y\/y|\s*m\/m|\s*q\/q)?)/g,
      m => /\d/.test(m) && (/[%$₩€£x]|bn|bps|pts|y\/y|m\/m|q\/q|\d,\d|\d\.\d/i.test(m)) ? `<strong class="num-hi">${m}</strong>` : m);
  }
  function splitSentences(text) {
    const s = String(text || '').trim();
    if (!s) return [];
    const out = [];
    let buf = '', depth = 0;
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      buf += ch;
      if (depth === 0 && (ch === '.' || ch === ';') && (i + 1 === s.length || /\s/.test(s[i + 1]))) {
        // Avoid splitting on decimals/abbreviations like "U.S." or "vs." or "e.g."
        if (/\b(?:vs|e\.g|i\.e|est|approx|inc|corp|co|ltd|dr|mr|no|q[1-4]|fy\d+|us)\.$/i.test(buf.trim())) continue;
        const clean = buf.trim().replace(/;$/, '');
        if (clean.length > 3) out.push(clean);
        buf = '';
      }
    }
    if (buf.trim().length > 3) out.push(buf.trim());
    return out;
  }
  function bulletsHTML(text, cls) {
    const items = splitSentences(text);
    if (!items.length) return '';
    if (items.length === 1) return `<p class="${cls || 'sc-p'}">${hiNums(items[0])}</p>`;
    return `<ul class="sc-ul ${cls || ''}">${items.map(it => `<li>${hiNums(it)}</li>`).join('')}</ul>`;
  }
  function metricChips(valObj) {
    if (!valObj || !valObj.text) return '';
    // Split semicolon / comma-separated valuation facts into crisp metric pills
    const raw = String(valObj.text).replace(/^[^:]+:\s*/, '');
    const chunks = raw.split(/[.;]\s+|,\s+(?=(?:net cash|ROE|EV\/EBITDA|P\/E|gross margin|op margin|operating margin|FCF|debt|market cap|forward))/i)
      .map(s => s.trim()).filter(s => s.length >= 4 && s.length <= 72);
    if (!chunks.length) return '';
    return `<div class="m-chips">${chunks.slice(0, 6).map(c => `<span class="m-chip">${hiNums(c)}</span>`).join('')}${valObj.source ? `<span class="m-src">${srcLink(valObj.source, 'source')}</span>` : ''}</div>`;
  }

  // ---------- Live Data Trust Bar (compact 1-row header strip + expandable audit) ----------
  function trustBar() {
    const T = K && K.trust;
    if (!T) return '';
    const dot = st => `<i class="tr-dot st-${esc(st || 'ok')}"></i>`;
    const px = T.prices || {}, xp = T.x || {}, tp = T.tape || {}, sc = T.sec || {}, ht = T.hunter || {};
    const flagCnt = (px.suspects || []).length + (px.barFlags || []).length;
    const pxTxt = flagCnt ? `${px.count} px · ${flagCnt} flag${flagCnt > 1 ? 's' : ''}` : `${px.count || 0} px`;
    const xTxt = `${xp.ok || 0}/${xp.total || 0} X OK`;
    const tpTxt = tp.period ? `TW ${tp.in}/${tp.total} (${tpMonth(tp.period).replace(' 20', " '")})` : 'TW tape';
    const secTxt = `${sc.covered || 0} SEC${sc.pending ? ` · ${sc.pending} unread` : ''}`;
    const htTxt = ht.tickers ? `${ht.tickers} hunt · ${ht.githubOk || 0} GH` : 'Hunter off';
    const tamp = (px.tampered || []).length;
    const lockTxt = tamp ? `${tamp} tampered!` : `${px.hashedIssues || 0} locked`;
    const handleRows = Object.entries(xp.handles || {}).map(([h, v]) => {
      const f = v.fails || 0;
      return `<li class="${f ? 'bad' : 'ok'}"><b>@${esc(h)}</b><span>${f ? `${f} fail${f > 1 ? 's' : ''}${v.lastErr ? ' · ' + esc(v.lastErr.slice(0, 44)) : ''}` : 'OK'}</span></li>`;
    }).join('');
    const suspRows = (px.suspects || []).map(s => `<li><b>${esc(s.ticker)}</b> (${esc(fmtDate(s.date))}): ${esc(s.reason)} — excluded from scoring</li>`)
      .concat((px.barFlags || []).map(f => `<li><b>${esc(f.ticker)}</b> (${esc(fmtDate(f.date))}): ${esc(f.reason)}</li>`))
      .concat((px.tampered || []).map(t => `<li><b>TAMPERED ISSUE ${esc(t.date)}</b>: scored contract hash changed after lock!</li>`)).join('');
    return `<div class="trust-wrap"><div class="dwrap">
      <div class="trust-bar" role="region" aria-label="Feed health and data trust">
        <span class="tr-brand">Trust</span>
        <button class="tr-pill st-${esc(px.status)}" type="button" data-tr-toggle>${dot(px.status)}<span>${esc(pxTxt)}</span></button>
        <button class="tr-pill st-${esc(xp.status)}" type="button" data-tr-toggle>${dot(xp.status)}<span>${esc(xTxt)}</span></button>
        <button class="tr-pill st-${esc(tp.status)}" type="button" data-tr-toggle>${dot(tp.status)}<span>${esc(tpTxt)}</span></button>
        <button class="tr-pill st-${esc(sc.status)}" type="button" data-tr-toggle>${dot(sc.status)}<span>${esc(secTxt)}</span></button>
        ${ht.tickers ? `<button class="tr-pill st-${esc(ht.status)}" type="button" data-tr-toggle title="Free yfinance microstructure + GitHub Physical AI velocity">${dot(ht.status)}<span>${esc(htTxt)}</span></button>` : ''}
        <button class="tr-pill st-${tamp ? 'err' : 'ok'}" type="button" data-tr-toggle title="SHA-256 hash lock on historical issues">${dot(tamp ? 'err' : 'ok')}<span>${esc(lockTxt)}</span></button>
        <button class="tr-exp" type="button" data-tr-toggle aria-expanded="false">Audit</button>
      </div>
      <div class="trust-detail" hidden>
        <div class="tr-grid">
          <div><h4>X feed health <small>${xp.lastRun ? 'last pass ' + esc(fmtMYT(xp.lastRun)) : ''}</small></h4>
            <ul class="tr-handles">${handleRows}</ul>
            <p class="tr-note">Free fxtwitter API (5 retries, self-thread parent recovery, 0 duplicates). Crowding scales over healthy feeds only so outages don't distort signals.</p></div>
          <div><h4>Price, bar &amp; hash-lock audit</h4>
            <p class="tr-meta">Sheet: <b>${esc(fmtMYT(px.asOf) || '—')}</b> (${px.count || 0} tickers).${ht.asOf ? ` Hunter (yfinance + GitHub): <b>${esc(fmtMYT(ht.asOf))}</b> (${ht.tickers} tickers, ${ht.githubOk}/${ht.githubTotal} repos).` : ''}${tp.koreaLast ? ` Korea chips: <b>${esc(tpMonth(tp.koreaLast.period))}</b> (${pct(tp.koreaLast.yoy)} y/y).` : ''}${sc.lastRun ? ` SEC: <b>${esc(fmtMYT(sc.lastRun))}</b>.` : ''} Hash-locked issues: <b>${px.hashedIssues || 0}</b> (${tamp ? tamp + ' changed!' : '0 tampered'}).</p>
            ${suspRows ? `<ul class="tr-flags">${suspRows}</ul><p class="tr-note">Suspect tickers are automatically excluded from paper fund and idea scoring.</p>` : '<p class="tr-note">0 daily bar anomalies, 0 stale active bars, 0 tampered issues.</p>'}
          </div>
        </div>
      </div>
    </div></div>`;
  }
  function wireTrust(root) {
    root.querySelectorAll('[data-tr-toggle]').forEach(btn => btn.addEventListener('click', () => {
      const wrap = btn.closest('.trust-wrap'); if (!wrap) return;
      const det = wrap.querySelector('.trust-detail'), exp = wrap.querySelector('.tr-exp');
      if (!det) return;
      det.hidden = !det.hidden;
      if (exp) { exp.setAttribute('aria-expanded', String(!det.hidden)); exp.textContent = det.hidden ? 'Audit' : 'Hide'; }
    }));
  }

  // ---------- Interactive Quiet vs. Loud Quadrant (symlog Y, unified growth-multiple units, direct vs proxy split) ----------
  const QUAD_META = {
    hunt: { label: 'Quiet & Accelerating', sub: 'Long hunt — factory speeding up before X crowds in', cls: 'q-hunt' },
    'crowd-hot': { label: 'Crowded & Accelerating', sub: 'Consensus leaders — check valuation & crowding', cls: 'q-hot' },
    'crowd-fade': { label: 'Crowded & Slowing', sub: 'Short / exit radar — loud X chatter, cooling tape', cls: 'q-fade' },
    'quiet-cool': { label: 'Quiet & Slowing', sub: 'Wait — cooling factory tape, low attention', cls: 'q-cool' }
  };
  const POL_BADGE = { bull: ['▲ Bull', 'up'], bear: ['▼ Bear', 'dn'], mixed: ['◆ Split', ''], neutral: ['· Neutral', 'muted'] };
  function quadPoints(filter) {
    const all = (K && K.quadrant) || [];
    if (filter === 'direct') return all.filter(p => p.basis === 'company');
    if (filter === 'us') return all.filter(p => p.isUS);
    if (filter === 'ideas') return all.filter(p => p.verdict && p.verdict !== 'opp');
    if (filter === 'hunt') return all.filter(p => p.quad === 'hunt');
    if (filter === 'short') return all.filter(p => p.quad === 'crowd-fade');
    return all;
  }
  function quadTearsheet(p) {
    if (!p) return '<div class="qd-sheet empty"><p class="muted">Click any dot or label on the radar to inspect its factory acceleration, X crowding, and live technicals.</p></div>';
    const qm = QUAD_META[p.quad] || {};
    const vBadge = p.verdict === 'opp' ? '<span class="pillx">Opportunity</span>' : p.verdict ? vPill(p.verdict) : '<span class="pillx">Guide name</span>';
    const pxStr = p.price != null ? ccyPx(p.price, p.currency) : 'Not on price sheet';
    const basisTxt = p.basis === 'company' ? 'Direct company MOPS growth-multiple acceleration (solid dot)' : `${layerName(p.layer)} multi-name Taiwan factory basket (hollow ring proxy)`;
    const pol = POL_BADGE[p.polarity || 'neutral'] || POL_BADGE.neutral;
    return `<div class="qd-sheet">
      <div class="qd-sh-top"><div><span class="tk">${esc(p.ticker)}</span><h3>${esc(p.name)}</h3></div>${vBadge}</div>
      <p class="qd-qtag ${esc(qm.cls || '')}"><b>${esc(qm.label || '')}</b> · ${esc(qm.sub || '')}</p>
      ${p.divergence ? `<p class="qd-div">Live divergence: <b>${esc(p.divergence)}</b> (5D ${pct(p.chg5d)}${p.rs20 != null ? ` · 20D RS vs SMH ${sgn(p.rs20)} pts` : ''})</p>` : ''}
      <dl class="qd-kv">
        <div><dt>Factory growth accel</dt><dd class="${p.accel >= 5 ? 'up' : p.accel < 0 ? 'dn' : ''}">${p.accel >= 0 ? '+' : ''}${p.accel.toFixed(1)}%</dd><small>${esc(basisTxt)}</small></div>
        <div><dt>X loudness &amp; 72h pulse</dt><dd>${p.accounts14}/${p.roster || 11} healthy <small class="qd-pol ${pol[1]}">${pol[0]}</small></dd><small>${p.mentions14} in 14d (${p.mentions72h || 0} in 72h · was ${p.before14}/14d)</small></div>
        <div><dt>Price &amp; relative strength</dt><dd>${esc(pxStr)}</dd><small>${esc(layerName(p.layer))}${p.isUS ? ' · US liquid' : ' · non-US'}${p.rs20 != null ? ` · 20D RS ${sgn(p.rs20)} pts` : ''}</small></div>
      </dl>
      <div class="qd-sh-foot">
        <a class="a-more" href="#c/${encodeURIComponent(p.ticker)}">Open full dossier</a>
        ${p.verdict && p.verdict !== 'opp' ? `<a class="a-more" href="#week" data-goto-idea="${esc(p.ticker)}">Open 3-Lens idea</a>` : ''}
      </div>
    </div>`;
  }
  function quadSvg(pts, selTicker) {
    if (!pts.length) return '<p class="muted">No companies match this filter.</p>';
    const W = 680, H = 390, L = 70, R = 28, T = 30, B = 44;
    const maxAcc = Math.max(10, ...pts.map(p => p.accounts14)) + 0.6;
    const crowdBar = (pts[0] && pts[0].crowdBar) || 5;
    // Symlog Y-scale so dense points near 0 breathe cleanly while +70% outliers stay in frame
    const sym = v => Math.sign(v) * Math.log10(1 + Math.abs(v) / 8);
    const ys = pts.map(p => p.accel);
    const sMin = Math.min(sym(-16), Math.min(...ys.map(sym)) - 0.14);
    const sMax = Math.max(sym(40), Math.max(...ys.map(sym)) + 0.16);
    const x = v => L + (v / maxAcc) * (W - L - R);
    const y = v => T + (sMax - sym(v)) / (sMax - sMin || 1) * (H - T - B);
    const xMid = x(crowdBar - 0.5), yMid = y(5);
    const buckets = {};
    const plotted = pts.map(p => {
      const key = `${p.accounts14}|${Math.round(p.accel)}`;
      const idx = buckets[key] = (buckets[key] || 0) + 1;
      const dx = idx === 1 ? 0 : ((idx % 2 === 0 ? 1 : -1) * Math.ceil((idx - 1) / 2) * 0.2);
      const pyRaw = y(p.accel) + (idx === 1 ? 0 : ((idx % 3) - 1) * 9);
      const px = x(Math.max(0.35, Math.min(maxAcc - 0.35, p.accounts14 + dx)));
      // Keep dots strictly inside the plot safe zone (away from top/bottom corner labels)
      const py = Math.max(T + 26, Math.min(H - B - 24, pyRaw));
      return Object.assign({ px, py }, p);
    });
    const rects = `
      <rect class="qd-bg qd-bg-hunt" x="${L}" y="${T}" width="${Math.max(0, xMid - L).toFixed(1)}" height="${Math.max(0, yMid - T).toFixed(1)}"/>
      <rect class="qd-bg qd-bg-fade" x="${xMid.toFixed(1)}" y="${yMid.toFixed(1)}" width="${Math.max(0, W - R - xMid).toFixed(1)}" height="${Math.max(0, H - B - yMid).toFixed(1)}"/>`;
    const grid = `
      <line class="qd-axis" x1="${xMid.toFixed(1)}" x2="${xMid.toFixed(1)}" y1="${T}" y2="${H - B}"/>
      <line class="qd-axis" x1="${L}" x2="${W - R}" y1="${yMid.toFixed(1)}" y2="${yMid.toFixed(1)}"/>
      <line class="qd-frame" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>
      <line class="qd-frame" x1="${L}" x2="${L}" y1="${T}" y2="${H - B}"/>`;
    const corners = `
      <text class="qd-cl qd-cl-hunt" x="${L + 8}" y="${T + 14}">QUIET &amp; ACCELERATING · LONG HUNT</text>
      <text class="qd-cl" x="${W - R - 8}" y="${T + 14}" text-anchor="end">CROWDED &amp; ACCELERATING · CONSENSUS</text>
      <text class="qd-cl qd-cl-fade" x="${W - R - 8}" y="${H - B - 7}" text-anchor="end">CROWDED &amp; SLOWING · SHORT RADAR</text>
      <text class="qd-cl" x="${L + 8}" y="${H - B - 7}">QUIET &amp; SLOWING · WAIT</text>`;
    const xTicks = [0, 2, 4, 6, 8, 10].filter(v => v <= maxAcc).map(v => `<text class="xt" x="${x(v).toFixed(1)}" y="${H - B + 16}" text-anchor="middle">${v}</text>`).join('');
    const yTickVals = [-10, 0, 5, 15, 30, 60, 120].filter(v => sym(v) >= sMin + 0.04 && sym(v) <= sMax - 0.04);
    const yTicks = yTickVals.map(v => `<line class="d-grid" x1="${L}" x2="${W - R}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text class="yt" x="${L - 8}" y="${(y(v) + 3.5).toFixed(1)}" text-anchor="end">${v >= 0 ? '+' : ''}${v}%</text>`).join('');
    const axisLabels = `<text class="qd-al" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">X loudness (distinct accounts in 14 days; crowded ≥ ${crowdBar})</text>
      <text class="qd-al" transform="translate(14 ${(T + H - B) / 2}) rotate(-90)" text-anchor="middle">Factory growth accel (symlog % ↑)</text>`;
    const placedLbl = [];
    const hitLbl = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const hasSel = !!selTicker;
    // Render non-selected first so selected dot/label sits cleanly on top
    const ordered = plotted.slice().sort((a, b) => (a.ticker === selTicker) - (b.ticker === selTicker));
    const dots = ordered.map(p => {
      const isSel = p.ticker === selTicker;
      const r = p.verdict && p.verdict !== 'opp' ? 7 : p.verdict === 'opp' ? 6 : 5;
      const cls = `qd-pt qd-${p.quad} basis-${p.basis}${p.verdict ? ' has-v v-' + p.verdict : ''}${p.divergence ? ' has-div' : ''}${isSel ? ' sel-pt' : hasSel ? ' dim-pt' : ''}`;
      // Label only active ideas, opportunities, divergences, or selected dot — human names
      const showLbl = isSel || p.verdict || p.divergence;
      const lbl = quadLabelName(p), lw = lbl.length * 6.4 + 6, lh = 13;
      const align = p.px > W - R - 84 ? 'end' : 'start';
      const lx = align === 'end' ? p.px - r - 5 : p.px + r + 5;
      let ly = p.py + 3.5, drawLbl = showLbl;
      if (drawLbl) {
        const bx = align === 'end' ? lx - lw : lx;
        let box = { x: bx, y: ly - 10, w: lw, h: lh };
        for (let k = 0; k < 8 && placedLbl.some(o => hitLbl(o, box)); k++) {
          ly = p.py + 3.5 + (k % 2 ? -1 : 1) * 13 * Math.ceil((k + 1) / 2);
          box = { x: bx, y: ly - 10, w: lw, h: lh };
        }
        if (ly < T + 24 || ly > H - B - 18 || placedLbl.some(o => hitLbl(o, box))) drawLbl = isSel;
        if (drawLbl) placedLbl.push(box);
      }
      return `<g class="${cls}" data-qt="${esc(p.ticker)}" tabindex="0" role="button" aria-label="${esc(p.name)}: ${p.accel >= 0 ? '+' : ''}${p.accel}%, ${p.accounts14} analysts">
        <circle cx="${p.px.toFixed(1)}" cy="${p.py.toFixed(1)}" r="${r}"/>
        ${drawLbl ? `<text class="qd-lbl" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${align}">${esc(lbl)}</text>` : ''}
      </g>`;
    }).join('');
    return `<svg class="qd-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Quiet vs Loud scatter plot: factory growth acceleration versus X loudness">${rects}${yTicks}${grid}${corners}${xTicks}${axisLabels}${dots}</svg>`;
  }
  function quadrantHTML() {
    const all = (K && K.quadrant) || [];
    if (!all.length) return '';
    const pts = quadPoints(quadFilter);
    if (!quadSel || !pts.some(p => p.ticker === quadSel)) quadSel = (pts.find(p => p.quad === 'crowd-fade') || pts[0] || {}).ticker || null;
    const cur = pts.find(p => p.ticker === quadSel) || pts[0] || null;
    const deg = (SC && SC.degraded) || [];
    const filters = [
      ['all', `All (${all.length})`],
      ['direct', `Direct MOPS (${all.filter(p => p.basis === 'company').length})`],
      ['us', `US liquid (${all.filter(p => p.isUS).length})`],
      ['ideas', `Active ideas (${all.filter(p => p.verdict && p.verdict !== 'opp').length})`],
      ['hunt', `Long hunt (${all.filter(p => p.quad === 'hunt').length})`],
      ['short', `Short radar (${all.filter(p => p.quad === 'crowd-fade').length})`]
    ];
    return `<div class="qd-wrap" data-quad>
      <div class="qd-bar" role="group" aria-label="Filter radar">
        ${filters.map(([k, l]) => `<button type="button" data-qf="${k}" aria-pressed="${quadFilter === k}">${esc(l)}</button>`).join('')}
      </div>
      ${deg.length ? `<p class="qd-warn">Partial X feed: ${deg.length} handle${deg.length > 1 ? 's' : ''} offline (${deg.map(h => '@' + esc(h)).join(', ')}) — crowding threshold scaled to ${(SC && SC.healthyRoster) || 11} healthy feeds.</p>` : ''}
      <div class="qd-grid">
        <div class="qd-plot">${quadSvg(pts, cur && cur.ticker)}</div>
        <div class="qd-side">${quadTearsheet(cur)}</div>
      </div>
      <p class="qd-foot muted small"><b>Solid circles</b> = direct company MOPS monthly acceleration. <b>Hollow rings</b> = multi-name Taiwan factory layer proxy (6 layers with 4–8 suppliers each). Thin 1–2 name baskets (GPU/ASIC accelerators &amp; networking) are omitted as US proxies to avoid relative-alpha distortion.</p>
    </div>`;
  }
  function wireQuadrant(root) {
    root.querySelectorAll('[data-quad]').forEach(box => {
      box.addEventListener('click', e => {
        const fb = e.target.closest('[data-qf]');
        if (fb) {
          quadFilter = fb.dataset.qf;
          const pts = quadPoints(quadFilter);
          if (!pts.some(p => p.ticker === quadSel)) quadSel = (pts[0] || {}).ticker || null;
          box.querySelectorAll('[data-qf]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.qf === quadFilter)));
          box.querySelector('.qd-plot').innerHTML = quadSvg(pts, quadSel);
          box.querySelector('.qd-side').innerHTML = quadTearsheet(pts.find(p => p.ticker === quadSel));
          return;
        }
        const gi = e.target.closest('[data-goto-idea]');
        if (gi) {
          e.preventDefault();
          const tkr = gi.dataset.gotoIdea;
          location.hash = 'week/ideas/' + encodeURIComponent(tkr);
          return;
        }
        const pt = e.target.closest('[data-qt]');
        if (pt) {
          quadSel = pt.dataset.qt;
          const pts = quadPoints(quadFilter);
          box.querySelector('.qd-plot').innerHTML = quadSvg(pts, quadSel);
          box.querySelector('.qd-side').innerHTML = quadTearsheet(pts.find(p => p.ticker === quadSel));
        }
      });
    });
  }

  // ---------- Hype & Narrative Radar (72h velocity, polarity, and price-vs-tape divergences) ----------
  function hypeHTML() {
    const H = SC && SC.hype, crAll = (SC && SC.crowdAll) || [];
    if (!H && !crAll.length) return '';
    const divs = ((K && K.quadrant) || []).filter(p => p.divergence);
    const divStrip = divs.length ? `<div class="hp-divs"><span class="hp-dlbl">Price vs. tape divergences</span>${divs.map(p => `<button class="hp-div-chip ch-name" type="button" data-t="${esc(p.ticker)}"><b>${esc(quadLabelName(p))}</b> <span class="${p.chg5d >= 0 ? 'up' : 'dn'}">${pct(p.chg5d)} 5D</span> · <small>${esc(p.divergence)}</small></button>`).join('')}</div>` : '';
    const drivers = (H && H.drivers) || [];
    const drvCards = drivers.map(d => {
      const deltaStr = d.deltaPct > 0 ? `+${Math.round(d.deltaPct)}% vs 8w` : d.deltaPct < 0 ? `${Math.round(d.deltaPct)}% vs 8w` : 'flat vs 8w';
      const pol = POL_BADGE[d.polarity || 'neutral'] || POL_BADGE.neutral;
      const proxies = (d.proxies || []).map(t => `<button class="gd-co ch-name" type="button" data-t="${esc(t)}">${esc(shortT(t))}</button>`).join('');
      const snips = (d.samples || []).length ? `<details class="i-fold"><summary>Latest public chatter (${d.samples.length})</summary><ul class="hp-snips">${d.samples.map(s => `<li><time>${dShort(s.date)}</time> <b>@${esc(s.handle)}</b>: ${esc(s.text)} ${srcLink(s.url, 'post')}</li>`).join('')}</ul></details>` : '';
      return `<article class="hp-card">
        <div class="hp-top"><div><h3>${esc(d.name)}${d.ticker ? ` <span class="tk">$${esc(d.ticker)}</span>` : ''}</h3><small class="hp-stage">${esc(d.stage)} · <em class="${pol[1]}">${pol[0]}</em> (${d.bull14 || 0}B/${d.bear14 || 0}S)</small></div>
          <div class="hp-stat"><b class="mono">${d.mentions14} <small class="hp-72">${d.mentions72h || 0} in 72h</small></b><small>${d.accounts14}/${H.roster || 11} acc · <span class="${d.deltaPct >= 25 ? 'up' : d.deltaPct <= -25 ? 'dn' : ''}">${esc(deltaStr)}</span></small></div></div>
        <p class="hp-why">${esc(d.why)}</p>
        <div class="hp-prox"><span>Liquid proxies:</span>${proxies}</div>
        ${snips}
      </article>`;
    }).join('');
    const topPub = crAll.slice(0, 14), maxM = Math.max(1, ...topPub.map(r => r.mentions14));
    const pubRows = topPub.map(r => {
      const surge = r.before14 >= 1 ? Math.round((r.mentions14 / r.before14 - 1) * 100) : (r.mentions14 >= 2 ? 100 : 0);
      const w = Math.round((r.mentions14 / maxM) * 100);
      const pol = POL_BADGE[r.polarity || 'neutral'] || POL_BADGE.neutral;
      return `<li><button class="hp-pub-row ch-name" type="button" data-t="${esc(r.ticker)}">
        <span class="hp-ptk"><b>${esc(shortT(r.ticker))}</b><small>${esc((byTicker[r.ticker] || {}).name || '')}</small></span>
        <span class="hp-pbar"><i class="rd-${esc(r.read)}" style="width:${w}%"></i></span>
        <span class="hp-pnum mono"><b>${r.mentions14} <small class="hp-72">${r.mentions72h || 0}/72h</small></b><small><em class="${pol[1]}">${pol[0].split(' ')[0]}</em> ${r.accounts14}acc · <em class="${surge >= 25 ? 'up' : surge <= -25 ? 'dn' : ''}">${surge >= 0 ? '+' : ''}${surge}%</em></small></span>
      </button></li>`;
    }).join('');
    return `${divStrip}<div class="hp-wrap">
      <div class="hp-col">
        <h3 class="hp-h">AI Lab &amp; IPO Narrative Drivers</h3>
        <p class="muted small">14-day mentions + 72h velocity &amp; bull/bear polarity across public X posts, mapped to liquid supply-chain proxies.</p>
        <div class="hp-cards">${drvCards}</div>
      </div>
      <div class="hp-col">
        <h3 class="hp-h">Most Talked-About Public Stocks</h3>
        <p class="muted small">Auto-ranked every run from the deduplicated X store with 72h velocity and sentiment tilt.</p>
        <ol class="hp-pub">${pubRows}</ol>
      </div>
    </div>`;
  }

  // ---------- Station 3: Interactive 3-Lens Idea Cards (with live Tech KPIs, Guide link & <7d Catalyst Playbook) ----------
  function ideaCard(x, asOfDate) {
    const q = asOfDate ? {} : (K.quotes || {})[x.ticker] || {}, cur = x.currency || q.currency || '', nc = x.nextCheck || {};
    const livePx = asOfDate ? publishedQuote(x.ticker, asOfDate) : q.price;
    const tm = !asOfDate && K && K.tech ? K.tech[x.ticker] : null;
    const isShort = x.verdict === 'short';
    const refLvl = isShort ? (x.shortAbove != null ? x.shortAbove : x.buyUpTo) : x.buyUpTo;
    const refLbl = isShort ? 'Short above' : (x.verdict === 'buy' ? 'Buy up to' : x.verdict === 'hold' ? 'Add only under' : 'Look again under');
    const stopLvl = isShort ? x.exitAbove : x.exitBelow;
    const stopLbl = isShort ? 'Stop above' : 'Exit below';
    const fc = (x.forecasts || []).map(f => `<li>${esc(f.q)} <span class="muted">${Math.round(f.p * 100)}% (base ${Math.round(f.base * 100)}%), by ${dShort(f.by)}</span></li>`).join('');
    const ta = !asOfDate && K.ta?.names?.[x.ticker];
    const lv = (!asOfDate && LV[x.ticker]) || (refLvl != null ? { currency: cur, buyBelow: refLvl, breakBelow: stopLvl } : null);
    const techChart = lv ? zoneChart(x.ticker, lv, { w: 520, h: 120, days: 90, labels: true, focus: true, capTag: refLbl, asOf: asOfDate }) : '';
    const techObj = typeof x.technical === 'object' && x.technical ? x.technical : (x.technical ? { summary: x.technical } : null);
    const narObj = typeof x.narrative === 'object' && x.narrative ? x.narrative : (x.narrative ? { story: x.narrative } : null);
    const nd = nc.date ? dayDiff(todayMYT, nc.date) : null;
    const hotCat = !asOfDate && nd != null && nd >= 0 && nd <= 7;
    const playbook = (narObj && narObj.playbook && narObj.playbook.length)
      ? narObj.playbook.map(pb => `<li><b>If:</b> ${esc(pb.if)} → <b>Then:</b> ${esc(pb.then)}</li>`).join('')
      : `${nc.threshold ? `<li><b>Catalyst threshold (${nc.date ? dShort(nc.date) : 'TBA'}):</b> ${esc(nc.threshold)}</li>` : ''}<li><b>Invalidation / stop rule:</b> ${esc(x.exitIf)}</li>${tm && tm.atr14Pct != null ? `<li><b>Realized volatility context:</b> 14d ATR is <b>${ccyPx(tm.atr14, cur)}/day (±${tm.atr14Pct}%)</b>.</li>` : ''}`;
    const taSup = ta && ta.support && ta.support.length ? ta.support.slice(0, 2).map(r => `${r.label} ${ccyPx(r.value, cur)} (${r.n ? `${r.held}/${r.n} held` : 'untested'})`).join(' · ') : '';
    const taRes = ta && ta.resistance && ta.resistance.length ? ta.resistance.slice(0, 1).map(r => `${r.label} ${ccyPx(r.value, cur)}`).join('') : '';
    const techKpis = tm ? `<div class="tech-kpis mono">
      <div><span>1D / 5D</span><b>${pct(tm.chg1d)} / ${pct(tm.chg5d)}</b></div>
      <div><span>20D RS vs SMH</span><b>${tm.rs20 != null ? `<span class="${tm.rs20 >= 0 ? 'up' : 'dn'}">${sgn(tm.rs20)} pts</span>` : '—'}</b></div>
      <div><span>ATR (14d)</span><b>${tm.atr14 != null ? `${ccyPx(tm.atr14, cur)} (±${tm.atr14Pct}%)` : '—'}</b></div>
      <div><span>RSI (14d)</span><b>${tm.rsi14 != null ? tm.rsi14 : '—'}</b></div>
      <div><span>vs 50d MA</span><b>${tm.dist50 != null ? pct(tm.dist50) : '—'}</b></div>
    </div>` : '';
    return `<article class="field ${FIELD_OF[x.verdict] || 'f-wait'} i-field" id="i-${esc(x.ticker)}"><div class="artifact">
      <div class="a-head"><div>
        <div class="a-top"><h3>${esc(x.name)}</h3><span class="tk">${esc(x.ticker)}</span>${!asOfDate && byTicker[x.ticker] ? `<a class="a-dos" href="#c/${encodeURIComponent(x.ticker)}">Dossier →</a>` : ''}</div>
        <p class="i-pills"><span class="pillx ${x.verdict === 'buy' ? 'buy' : ['short', 'avoid', 'exit'].includes(x.verdict) ? 'frozen' : ''}"><i></i>${VERB[x.verdict] || esc(x.verdict)}</span>
          <span class="pillx">${x.horizon === 'short' ? `Short term${x.until ? `, until ${dShort(x.until)}` : ''}` : 'Long term'}</span>
          <span class="pillx">${esc(x.confidence)} confidence</span>
          ${x.crowd ? `<span class="pillx">${CROWD_WORD[x.crowd] || esc(x.crowd)}</span>` : ''}
          ${hotCat ? `<span class="pillx hot-cat">${nd === 0 ? 'Catalyst today' : `Catalyst in ${nd}d`}</span>` : ''}
          ${x.expression ? `<span class="pillx">${esc(x.expression)}</span>` : ''}</p>
      </div>${objectSVG(x.ticker)}</div>
      <div class="a-why-box">${bulletsHTML(x.plain || x.think || '', 'a-why')}</div>
      <dl class="i-nums"><div><dt>${asOfDate ? 'Issue quote' : 'Sheet · ' + fmtMYT(K.pricesAsOf)}</dt><dd>${esc(ccyPx(livePx, cur))}${tm && tm.chg1d != null ? ` <small class="${tm.chg1d >= 0 ? 'up' : 'dn'}">${sgn(tm.chg1d)}%</small>` : ''}</dd></div>
        <div><dt>${esc(refLbl)}</dt><dd>${esc(ccyPx(refLvl, cur))}</dd></div>
        <div><dt>${stopLvl != null ? esc(stopLbl) : 'vs line'}</dt><dd>${stopLvl != null ? esc(ccyPx(stopLvl, cur)) : `<small>${esc(vsBuy(livePx, refLvl, x.verdict))}</small>`}</dd></div></dl>
      <div class="i-next${hotCat ? ' hot' : ''}"><b>Next check${nc.date ? `, ${dShort(nc.date)}` : ''}${nd != null && !asOfDate ? ` (${nd <= 0 ? 'today' : nd + 'd'})` : ''}:</b> ${hiNums(nc.what || '')}${nc.threshold ? ` — ${hiNums(nc.threshold)}` : ''} ${srcLink(nc.source)}</div>

      <div class="lens-box" data-lens-box>
        <div class="lens-tabs" role="tablist">
          <button type="button" role="tab" data-ltab="fund" aria-selected="${hotCat ? 'false' : 'true'}">1 · Fundamental</button>
          <button type="button" role="tab" data-ltab="tech" aria-selected="false">2 · Technical${tm && tm.rs20 != null ? ` (${sgn(tm.rs20)} RS)` : ''}</button>
          <button type="button" role="tab" data-ltab="narr" aria-selected="${hotCat ? 'true' : 'false'}">3 · Narrative &amp; Playbook${hotCat ? ' ●' : ''}</button>
        </div>
        <div class="lens-pane" data-lpane="fund"${hotCat ? ' hidden' : ''}>
          ${metricChips(x.valuation)}
          <div class="fund-grid">
            <div class="fund-col">
              <div class="fund-blk"><h4>What the price assumes</h4>${bulletsHTML(x.assumes)}</div>
              <div class="fund-blk"><h4>Why we disagree (the edge)</h4>${bulletsHTML(x.think)}</div>
            </div>
            <div class="fund-col">
              <div class="fund-blk"><h4>How the target price is set</h4>${bulletsHTML(x.shortAboveLogic || x.buyUpToLogic || '')}</div>
              <div class="fund-blk fund-kill"><h4>What kills the trade (exit trigger)</h4>${bulletsHTML(x.exitIf)}</div>
            </div>
          </div>
          ${!asOfDate ? filLine(x.ticker) : ''}
        </div>
        <div class="lens-pane" data-lpane="tech" hidden>
          ${techKpis}
          ${techChart ? `<div class="lens-ch">${techChart}</div>` : '<p class="muted small">No daily bar chart on the sheet for this ticker yet.</p>'}
          <dl class="lens-kv">
            ${techObj && techObj.summary ? `<dt>Structure &amp; trend</dt><dd>${bulletsHTML(techObj.summary)}</dd>` : ''}
            ${taSup ? `<dt>Tested support</dt><dd>${hiNums(taSup)}</dd>` : ''}
            ${taRes ? `<dt>Overhead resistance</dt><dd>${hiNums(taRes)}</dd>` : ''}
            ${ta && ta.best ? `<dt>Best-tested floor</dt><dd><b>${esc(ta.best)}</b> (4y daily bars, no look-ahead)</dd>` : ''}
            ${x.expression ? `<dt>Expression</dt><dd>${esc(x.expression)} <span class="muted">(research support, never sizing)</span></dd>` : ''}
          </dl>
        </div>
        <div class="lens-pane" data-lpane="narr"${hotCat ? '' : ' hidden'}>
          <div class="cat-play${hotCat ? ' is-hot' : ''}"><h4>${hotCat ? `Imminent Catalyst Playbook (${nd === 0 ? 'today' : nd + 'd'})` : 'Catalyst Playbook'}</h4><ul class="sc-ul">${playbook}</ul></div>
          <div class="fund-grid">
            <div class="fund-blk"><h4>Why now / catalyst</h4>${bulletsHTML(x.whyNow)}</div>
            <div class="fund-blk"><h4>Crowd read · ${esc(CROWD_WORD[x.crowd] || x.crowd || '')}</h4>${bulletsHTML(x.crowdWhy || '')}</div>
          </div>
          <div class="lens-rt">
            <div><h4>The bear / counter case</h4>${bulletsHTML(x.caseAgainst || 'Not stated.')}</div>
            <div><h4>Blind second opinion</h4>${x.secondOpinion ? `${x.secondOpinion.verdict ? `<p class="so-v"><b>Independent verdict:</b> ${esc(x.secondOpinion.verdict)}</p>` : ''}${bulletsHTML(x.secondOpinion.how || '')}${x.secondOpinion.checked ? `<p class="muted small">Checked: ${esc(x.secondOpinion.checked)}</p>` : ''}` : '<p class="muted">Not run yet.</p>'}</div>
          </div>
          ${fc ? `<h4 class="sub">Scored forecasts</h4><ul class="sc-ul">${fc}</ul>` : ''}
        </div>
      </div>
      <details class="i-fold"><summary>Sources (${(x.sources || []).length})</summary><ul class="i-list">${(x.sources || []).map(u => `<li>${srcLink(u, u.replace(/^https?:\/\/(www\.)?/, '').slice(0, 70))}</li>`).join('')}</ul></details>
    </div></article>`;
  }
  function wireLensTabs(root) {
    root.querySelectorAll('[data-lens-box]').forEach(box => {
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-ltab]'); if (!b) return;
        const k = b.dataset.ltab;
        box.querySelectorAll('[data-ltab]').forEach(t => t.setAttribute('aria-selected', String(t === b)));
        box.querySelectorAll('[data-lpane]').forEach(p => { p.hidden = p.dataset.lpane !== k; });
        queueFit();
      });
    });
  }
  function recordIssue(R) {
    if (!R) return '<p class="muted">The record is not built yet.</p>';
    const ideas = R.ideas || [], s = (R.summary || {}).all || {}, fs = R.forecastScore || {};
    const marked = ideas.filter(i => i.mark);
    const rows = ideas.map(i => {
      const m = i.mark, st = i.closedOn ? `closed ${dShort(i.closedOn)}` : 'open';
      return `<tr><td><b>${esc(i.name)}</b> <span class="muted">${esc(VERB[i.verdict] || i.verdict)}, ${esc(i.horizon)}</span></td><td>${dShort(i.opened)}</td><td>${st}</td>
        <td class="r">${m && m.ret != null ? pct(m.ret) : '—'}</td><td class="r">${m && m.excess != null ? pct(m.excess) : '<span class="muted">waits for its first close</span>'}</td></tr>`;
    }).join('');
    return `<div class="stats i-stats"><div class="stat"><b>${s.open || 0}</b><span>ideas open</span></div><div class="stat"><b>${s.closed || 0}</b><span>closed</span></div>
        <div class="stat"><b>${fs.made || 0}</b><span>forecasts made</span></div><div class="stat"><b>${fs.resolved || 0}</b><span>settled${fs.resolved ? `, Brier ${fs.brier != null ? fs.brier.toFixed(2) : '—'} vs ${fs.baseBrier != null ? fs.baseBrier.toFixed(2) : '—'} for the base rate` : ''}</span></div></div>
      <p class="muted">The new record started ${R.started ? fmtDate(R.started) : 'not yet'}. Each idea is scored against ${esc(K.bench || 'SMH')} from the first close after the issue that opened it, so nothing is marked until then${marked.length ? '' : '; none has its first close yet'}. The September to December scorecard is frozen as the legacy record${R.legacyFrozen ? ` (${fmtDate(R.legacyFrozen)})` : ''}, losses included.</p>
      ${rows ? `<div class="i-table"><table class="rec"><thead><tr><th>Idea</th><th>Opened</th><th>State</th><th class="r">Return</th><th class="r">Against ${esc(K.bench || 'SMH')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}`;
  }
  // The Long/Short Paper Model Fund (upgraded 17 Dec 2026: unfunded shorts, borrow drag, FX note)
  function fundSec(x, R, isHist) {
    const f = x.fund, rf = !isHist ? (R || {}).fund : null;
    if (!f) return '';
    const moved = {}; (f.moves || []).forEach(m => { moved[m.ticker] = m; });
    const nameOf = t => t === 'SMH' ? 'Semiconductor ETF (SMH)' : ((x.ideas || []).find(i => i.ticker === t) || {}).name || t;
    const nowL = (rf && rf.now && rf.now.weights) || {}, nowS = (rf && rf.now && rf.now.shorts) || {};
    const ws = (f.weights || []).slice().sort((a, b) => ((a.side || 'long') === 'short') - ((b.side || 'long') === 'short') || b.weight - a.weight);
    const longTot = ws.filter(w => (w.side || 'long') !== 'short').reduce((s, w) => s + w.weight, 0);
    const shortTot = ws.filter(w => w.side === 'short').reduce((s, w) => s + w.weight, 0);
    const gross = longTot + shortTot, net = longTot - shortTot;
    const barScale = Math.max(100, gross + f.cash);
    const balBar = `<div class="fn-bal">
      <div class="fn-bar" role="img" aria-label="Target allocation: ${longTot}% long, ${shortTot}% short, ${f.cash}% cash">
        ${longTot ? `<span class="fb-l" style="width:${(longTot / barScale * 100).toFixed(1)}%">Long ${longTot}%</span>` : ''}
        ${shortTot ? `<span class="fb-s" style="width:${(shortTot / barScale * 100).toFixed(1)}%">Short ${shortTot}%</span>` : ''}
        ${f.cash ? `<span class="fb-c" style="width:${(f.cash / barScale * 100).toFixed(1)}%">Cash ${f.cash}%</span>` : ''}
      </div>
      <div class="fn-exp mono"><span>Gross <b>${gross}%</b></span><span>Net <b>${net >= 0 ? '+' : ''}${net}%</b></span><span>Long <b>${longTot}%</b></span><span>Short <b>${shortTot}%</b></span><span>Cash <b>${f.cash}%</b></span></div>
    </div>`;
    const rows = ws.map(w => {
      const m = moved[w.ticker], isS = w.side === 'short', nowVal = isS ? nowS[w.ticker] : nowL[w.ticker];
      return `<tr><td><span class="side-tag ${isS ? 's-short' : 's-long'}">${isS ? 'SHORT' : 'LONG'}</span> <b>${esc(nameOf(w.ticker))}</b> <span class="tk">${esc(shortT(w.ticker))}</span><small>${esc(w.why || '')}</small></td>
        <td class="r"><b>${isS ? '−' : ''}${w.weight}%</b>${m ? `<small>${m.from}% → ${m.to}%</small>` : ''}</td><td class="r">${!isHist && nowVal != null ? (isS ? '−' : '') + nowVal + '%' : '—'}</td></tr>`;
    }).join('');
    const outs = (f.moves || []).filter(m => !(f.weights || []).some(w => w.ticker === m.ticker));
    const at = rf && rf.attribution;
    const path = rf && (rf.path || []).filter(p => p[1] != null && p[2] != null);
    const curve = !isHist && path && path.length > 1 ? fitBox('rchart', w => lineSvg([
      { label: 'Model portfolio', short: 'Portfolio', color: 'var(--purple)', pts: path.map(p => [Date.parse(p[0]), (p[1] - 1) * 100]) },
      { label: benchName(), short: benchName(), color: 'var(--muted)', pts: path.map(p => [Date.parse(p[0]), (p[2] - 1) * 100]) }
    ], w), { w: 640 }, '', '<div class="legend"><span data-s="0"><i style="background:var(--purple)"></i>Model portfolio</span><span data-s="1"><i style="background:var(--muted)"></i>' + esc(benchName()) + '</span></div>') : '';
    const perf = isHist ? `<p class="muted small">Historical target weights as published on ${fmtDate(x.date)}. Switch back to latest for live mark-to-market.</p>`
      : rf && rf.days ? `<div class="stats i-stats"><div class="stat"><b>${pct(rf.ret)}</b><span>model portfolio since ${dShort(rf.start)}</span></div>
        <div class="stat"><b>${pct(rf.benchRet)}</b><span>${esc(K.bench || 'SMH')} over the same days</span></div>
        <div class="stat"><b>${pct(rf.worst)}</b><span>worst drawdown (${esc(K.bench || 'SMH')} ${sgn(rf.benchWorst)}%)</span></div>
        ${at ? `<div class="stat"><b>${pct(at.longPts)} / ${pct(at.shortPts)}</b><span>long / short P&amp;L pts${at.borrowDragPts ? ` (${at.borrowDragPts} borrow)` : ''}</span></div>` : ''}</div>${curve}`
      : `<p class="muted">The model portfolio is scored from the first close after ${fmtDate((rf && rf.targetFrom) || x.date)}; nothing is marked until then.</p>`;
    return `<section class="dsec2" id="i-fund" aria-labelledby="i-fund-h"><div class="dwrap">
      <div class="sec-h"><h2 id="i-fund-h">Model portfolio, <span class="g">simulated track record vs ${esc(K.bench || 'SMH')}</span></h2><p>Simulated % allocation (no real money yet) to prove the track record before you follow. Long = bet it rises, Short = bet it falls, Net = Long minus Short.</p></div>
      <div class="fn-dir">${bulletsHTML(f.direction)}</div>
      ${balBar}
      <div class="i-table"><table class="rec"><thead><tr><th>Position</th><th class="r">Target</th><th class="r">${isHist ? 'Published' : 'Live drift'}</th></tr></thead><tbody>${rows}
        <tr><td><span class="side-tag s-cash">CASH</span> <b>Cash reserve</b>${f.cashWhy ? `<small>${esc(f.cashWhy)}</small>` : ''}</td><td class="r"><b>${f.cash}%</b>${moved.CASH ? `<small>${moved.CASH.from}% → ${moved.CASH.to}%</small>` : ''}</td><td class="r">${!isHist && rf && rf.now && rf.now.cash != null ? rf.now.cash + '%' : '—'}</td></tr></tbody></table></div>
      ${outs.filter(m => m.ticker !== 'CASH').length ? `<p class="muted">Closed out: ${outs.filter(m => m.ticker !== 'CASH').map(m => `${esc(nameOf(m.ticker))} (${m.from}% → 0%: ${esc(m.why)})`).join('; ')}.</p>` : ''}
      ${perf}
      ${rf && rf.fxNote ? `<p class="muted small">${esc(rf.fxNote)}</p>` : ''}
      ${rf && rf.leftOut && rf.leftOut.length ? `<p class="muted small">Held as cash in the score (no daily closes or suspect price): ${rf.leftOut.map(esc).join(', ')}.</p>` : ''}
    </div></section>`;
  }

  // ---------- Inline Time Machine inside .dateline (saves ~85px top chrome) ----------
  function inlineTimeMachine(hist, curIdx) {
    if (!hist || hist.length < 2) return '';
    const isHist = curIdx < hist.length - 1;
    return `<span class="tm-inline" role="group" aria-label="Time machine — replay past issues">
      <span class="tm-lbl">Replay</span>
      ${hist.map((h, i) => `<button type="button" data-tm="${i}" aria-pressed="${i === curIdx}">${dShort(h.date)}</button>`).join('')}
      ${isHist ? `<button class="tm-now" type="button" data-tm="${hist.length - 1}">Latest ↺</button>` : ''}
    </span>`;
  }

  // ---------- Trade Hunter (Escalator: free yfinance breakouts, short float, options IV, SEC traps & GitHub velocity) ----------
  let hunterFilter = 'all';
  const HT_LBL = { breakout: 'Breakout', extended: 'Extended', trap: 'Trap / Overhang', coiling: 'Coiling', watch: 'Watch' };
  const HT_CLS = { breakout: 'ht-brk', extended: 'ht-ext', trap: 'ht-trap', coiling: 'ht-coil', watch: 'ht-w' };

  function riskFlags(r) {
    const dilution = r.sec?.dilution;
    const filing = dilution ? srcLink(dilution.url, dilution.form + ' · ' + fmtDate(dilution.date)) : '';
    const nav = r.navPremPct != null ? `NAV ${pct(r.navPremPct)} · ${r.navAsOf ? fmtDate(r.navAsOf) : 'date unavailable'}` : '';
    return [r.hasTrap && '<b class="dn">Risk flag</b>', nav, filing].filter(Boolean).join(' · ');
  }

  function hunterTableRows(rows, flt) {
    const list = rows.filter(r => {
      if (flt === 'all') return true;
      if (flt === 'asia') return r.region !== 'US';
      if (flt === 'trap') return r.hasTrap || r.bucket === 'trap';
      return r.bucket === flt;
    });
    if (!list.length) return '<tr><td colspan="9" class="muted">No stocks in this filter today.</td></tr>';
    return list.map(r => {
      const stp = r.bucket === 'breakout' ? `Stop ${esc(ccyPx(r.stop12, r.currency))}` : '';
      const tag = [riskFlags(r), stp].filter(Boolean).join(' · ') || '—';
      return `<tr>
        <td><b>${esc(r.symbol)}</b><small>${esc((r.name || '').slice(0, 22))}</small><small>${esc(fmtDate(r.date))}</small></td>
        <td><span class="ht-pill ${HT_CLS[r.bucket] || ''}">${HT_LBL[r.bucket] || esc(r.bucket)}</span></td>
        <td class="r mono">${esc(ccyPx(r.close, r.currency))}</td>
        <td class="r mono ${r.ret20dPct >= 0 ? 'up' : 'dn'}">${r.ret20dPct >= 0 ? '+' : ''}${r.ret20dPct}%</td>
        <td class="r mono ${r.vs50dPct >= 25 ? 'dn' : r.vs50dPct >= 0 ? 'up' : ''}">${r.vs50dPct >= 0 ? '+' : ''}${r.vs50dPct}%</td>
        <td class="r mono ${r.volRatio >= 1.8 ? 'up' : ''}">${r.volRatio.toFixed(2)}x</td>
        <td class="r mono ${r.shortFloatPct >= 15 ? 'dn' : ''}">${r.shortFloatPct != null ? r.shortFloatPct + '%' : '—'}</td>
        <td class="r mono">${r.callIV != null ? `${Math.round(r.callIV)}/${Math.round(r.putIV || 0)}%` : '—'}</td>
        <td class="small">${tag}</td>
      </tr>`;
    }).join('');
  }

  function hunterSignalsSection() {
    const H = K && K.hunter;
    if (!H || !(H.rows || []).length) return '';
    const rows = H.rows || [], c = H.counts || {}, gh = H.github || [];
    const asiaN = rows.filter(r => r.region !== 'US').length;
    const flts = [
      ['all', `All (${rows.length})`],
      ['breakout', `Breakouts (${c.breakout || 0})`],
      ['extended', `Extended (${c.extended || 0})`],
      ['trap', `Risk flags (${rows.filter(r => r.hasTrap || r.bucket === 'trap').length})`],
      ['coiling', `Coiling (${c.coiling || 0})`],
      ['asia', `Asia proof (${asiaN})`],
    ];
    const ghCards = gh.filter(g => g.stars).map(g => `<a class="gh-card" href="${esc(g.url)}" target="_blank" rel="noopener">
      <b>${esc(g.label)}</b><small class="muted">${esc(g.what)}</small>
      <div class="gh-nums mono"><span><b>${Number(g.stars).toLocaleString()}</b> ★</span><span>${Number(g.forks).toLocaleString()} forks</span><span>${esc(dShort(g.pushed))}</span>${g.deltaStars != null ? `<span class="up">+${g.deltaStars}</span>` : ''}</div>
    </a>`).join('');
    return `<section class="dsec cc-sec" id="sg-hunter" data-hunter>
      <h2>Trade Hunter &amp; Builder Pulse</h2>
      <p class="muted small">Closing prices from yfinance · SEC filings · scan ${esc(fmtMYT(H.asOf))}. Each row shows its market date.</p>
      <p class="muted small">Breakout requires a close above the prior 20-session high and a rising 50-day average, volume of at least 1.8× and a price less than 30% above that average. The distance cap is a scanner rule. Risk flags can overlap any result.</p>
      <div class="qd-bar" role="group" aria-label="Filter Trade Hunter">
        ${flts.map(([k, l]) => `<button type="button" data-hf="${k}" aria-pressed="${hunterFilter === k}">${esc(l)}</button>`).join('')}
      </div>
      <div class="scroll ht-tbl-wrap"><table class="ht-tbl">
        <thead><tr><th>Ticker</th><th>State</th><th class="r">Close</th><th class="r">20d</th><th class="r">vs 50d</th><th class="r">Vol</th><th class="r">Short Flt</th><th class="r">C/P IV</th><th>SEC / NAV / Stop</th></tr></thead>
        <tbody data-ht-body>${hunterTableRows(rows, hunterFilter)}</tbody>
      </table></div>
      ${ghCards ? `<div class="gh-wrap"><h4 class="sub">GitHub Physical AI Builder Thermometer <small class="muted">free REST API · SWE → robotics velocity</small></h4><div class="gh-grid">${ghCards}</div></div>` : ''}
    </section>`;
  }

  function wireHunter(root) {
    const H = K && K.hunter;
    if (!H || !(H.rows || []).length) return;
    root.querySelectorAll('[data-hunter]').forEach(sec => {
      sec.addEventListener('click', e => {
        const b = e.target.closest('[data-hf]');
        if (!b) return;
        hunterFilter = b.dataset.hf;
        sec.querySelectorAll('[data-hf]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.hf === hunterFilter)));
        const tb = sec.querySelector('[data-ht-body]');
        if (tb) tb.innerHTML = hunterTableRows(H.rows, hunterFilter);
      });
    });
  }

  // ---------- 1-line Radar & Hype Pulse Strip on This week (keeps full radars cleanly in Signals) ----------
  function radarStrip() {
    const qd = (K && K.quadrant) || [], hr = SC && SC.hype;
    if (!qd.length && !hr) return '';
    const nHunt = qd.filter(p => p.quad === 'hunt').length;
    const nShort = qd.filter(p => p.quad === 'crowd-fade').length;
    const divs = qd.filter(p => p.divergence);
    const topDrv = ((hr && hr.drivers) || []).slice(0, 2).map(d => `${d.name} (${d.mentions72h || 0}/72h)`).join(' · ');
    return `<div class="pulse-strip"><div class="dwrap ps-in">
      <div class="ps-bits">
        <span class="ps-k">Live radar</span>
        <span class="ps-b up"><b>${nHunt}</b> Long hunt</span>
        <span class="ps-b dn"><b>${nShort}</b> Short radar</span>
        ${divs.length ? `<span class="ps-b warn"><b>${divs.length}</b> tape divergence${divs.length > 1 ? 's' : ''} (${divs.map(p => esc(shortT(p.ticker))).join(', ')})</span>` : ''}
        ${topDrv ? `<span class="ps-b">Hype: ${esc(topDrv)}</span>` : ''}
      </div>
      <a class="ps-go" href="#signals">Open Quadrant &amp; Hype Radar →</a>
    </div></div>`;
  }


  // Private reading paths. The issue archive below remains available in full.
  const readingMap = `<nav class="as-path" aria-label="Reading paths">
 <svg class="as-lines" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.25">
  <defs><marker id="asd-tip" markerWidth="9" markerHeight="10" refX="7" refY="5" markerUnits="userSpaceOnUse" orient="auto"><path d="M1 1L7 5 1 9" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round"/></marker></defs>
  <g marker-end="url(#asd-tip)"><path/><path/><path/><path/></g>
 </svg>
 <button type="button" class="as-node" data-view="home">
  <svg class="as-sketch" viewBox="0 0 116 74" aria-hidden="true" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">
   <g transform="matrix(1 .17 -.43 .8 30 3)"><path d="M0 0H76V62H0Z" transform="translate(3 5)" fill="var(--peach)"/><path d="M0 0H76V62H0Z" fill="var(--sheet)"/><path d="M0 0H76V12H0Z" fill="var(--lilac)"/><path d="M5 6h3m3 0h3m3 0h3m39 0h11" stroke-width="2.6"/>
    <path d="M6 20h35m-35 6h22" stroke-width="3"/><path d="M6 34h34M6 39h28M6 49h64M6 55h49" stroke="var(--dim)"/>
    <path d="M48 19h21v20H48Z" fill="var(--lilac)"/><path d="m51 32 6-5 4 3 5-7" fill="none" stroke-width="2"/>
   </g>
   <path d="M77 38l24 13-11 2 6 12-6 3-6-12-8 8Z" fill="var(--gold)" stroke-width="1.7"/>
  </svg>
  <span><strong>First page</strong><small>What changed?</small></span><i></i><i></i><i></i><i></i>
 </button>
 <button type="button" class="as-node" data-view="day">
  <svg class="as-sketch" viewBox="0 0 98 66" aria-hidden="true" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">
   <g transform="rotate(-9 47 35)"><rect x="15" y="8" width="59" height="40" rx="5" fill="var(--sky)"/><path d="M22 14h45" stroke="var(--dim)"/></g>
   <g transform="rotate(6 50 32)"><path d="M24 12H79Q84 12 84 17V48Q84 53 79 53H44L32 62V53H24Q19 53 19 48V17Q19 12 24 12Z" fill="var(--sheet)"/>
    <circle cx="34" cy="27" r="8" fill="var(--peach)"/><path d="M48 24h23m-23 6h17m-39 11h49m-49 5h32" /><path d="M32 29q-4-7 2-7t2 7l4 3q-6 5-12 0Z" fill="var(--ink)" stroke="none"/>
   </g><path d="m74 3 2 7 8 1-7 4-1 7-4-7-7-1 7-3Z" fill="var(--gold)"/>
  </svg>
  <span><strong>Daily analysts</strong><small>What needs proof?</small></span><i></i><i></i><i></i><i></i>
 </button>
 <button type="button" class="as-node" data-view="robot">
  <svg class="as-sketch" viewBox="0 0 98 66" aria-hidden="true">
   <g id="asd-arm" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round">
    <path d="M9 59h81" stroke="var(--dim)"/><path d="M15 58v-5l6-3h25l6 3v5Z" fill="var(--lilac)"/><path d="M15 54h37M21 49v-8h24v8Z" fill="var(--sheet)"/>
    <path d="M32 42Q4 20 25 12T75 19" fill="none"/><path d="M29 46 16 19Q12 6 27 8l17 28-4 7Z" fill="var(--lilac)"/>
    <path d="m23 18 10 16m-14-9 9 17" fill="none"/><path d="M24 8 64 11 70 23 24 24Z" fill="var(--sheet)"/>
    <path d="M35 13h22v7H35Z" fill="var(--lilac)"/><path d="M39 15v3m4-3v3m4-3v3" stroke-width="1"/>
    <path d="M63 14h10l6 9-6 5-10-6Z" fill="var(--lilac)"/><path d="M70 26h10v6H70Z" fill="var(--gold)"/>
    <path d="M73 32l-6 5 3 6m7-11 6 5-3 6" fill="none" stroke-width="2.6"/>
    <circle cx="34" cy="40" r="10" fill="var(--sheet)"/><circle cx="34" cy="40" r="5" fill="var(--die)"/>
    <circle cx="24" cy="16" r="9" fill="var(--die)"/><circle cx="24" cy="16" r="4" fill="var(--sheet)"/>
    <circle cx="65" cy="17" r="6" fill="var(--die)"/><circle cx="65" cy="17" r="2" fill="var(--sheet)"/>
    <path d="M68 48h14v11H68Z" fill="var(--peach)"/><path d="M73 48h4v5h-4Z" fill="var(--sheet)"/>
   </g>
  </svg>
  <span><strong>Robotics</strong><small>Check demand</small></span><i></i><i></i><i></i><i></i>
 </button>
 <button type="button" class="as-node" data-view="week">
  <svg class="as-sketch" viewBox="0 0 98 66" aria-hidden="true" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
   <g transform="matrix(1 .14 -.36 .9 23 2)"><rect x="3" y="9" width="60" height="48" rx="4" fill="var(--peach)"/><rect y="5" width="60" height="48" rx="4" fill="var(--sheet)"/><path d="M4 5h52q4 0 4 4v10H0V9q0-4 4-4Z" fill="var(--gold)"/><path d="M11 1v10M23 1v10M37 1v10M49 1v10" stroke-width="3"/><path d="M9 27h5m7 0h5m7 0h5m7 0h5M9 35h5m7 0h5m7 0h5m7 0h5M9 43h5m7 0h5" stroke-width="3" stroke="var(--dim)"/>
    <path d="M32 39h20v8H32Z" fill="var(--lilac)"/>
   </g><path d="m60 42 22-21 6 6-22 21-10 4Z" fill="var(--die)"/><path d="m60 42 6 6-10 4Zm19-18 6 6" fill="var(--sheet)"/>
  </svg>
  <span><strong>Weekly review</strong><small>Compare weeks</small></span><i></i><i></i><i></i><i></i>
 </button>
 <button type="button" class="as-node" data-view="ideas">
  <svg class="as-sketch" viewBox="0 0 98 66" aria-hidden="true" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">
   <g transform="rotate(-8 52 32)"><rect x="15" y="10" width="65" height="46" rx="4" fill="var(--lilac)"/><path d="M22 19h35m-35 7h45" fill="none"/></g>
   <g transform="rotate(7 50 32)"><rect x="21" y="11" width="62" height="45" rx="4" fill="var(--sheet)"/><path d="M28 19h18" stroke-width="3"/><path d="M28 49h48M28 36h48" stroke="var(--dim)" stroke-dasharray="2 3"/><path d="m28 42 7-6 8 4 9-11 5 5 10-14" fill="none" stroke="var(--purple)" stroke-width="2.6"/><circle cx="67" cy="20" r="3.5" fill="var(--gold)"/></g>
   <circle cx="75" cy="44" r="11" fill="var(--lilac)"/><path d="m70 44 4 4 7-9" fill="none" stroke-width="2.4"/>
  </svg>
  <span><strong>Trade ideas</strong><small>Why this ticker?</small></span><i></i><i></i><i></i><i></i>
 </button>
</nav>`;
  let pathObserver;
  function wireReading(el, active) {
    const app = el.querySelector('#desk-reader'), map = app.querySelector('.as-path');
    const nodes = [...map.querySelectorAll('[data-view]')];
    nodes.forEach(node => {
      const key = node.dataset.view;
      if (key === active) node.setAttribute('aria-current', 'step');
      node.onclick = () => { location.hash = readerRoute[key]; };
    });
    function connect(){
  const svg=map.querySelector('.as-lines'),base=svg.getBoundingClientRect()
  if(!base.width)return
  svg.setAttribute('viewBox','0 0 '+base.width+' '+base.height)
  const boxes={}
  nodes.forEach(n=>{
   const r=n.getBoundingClientRect()
   boxes[n.dataset.view]={x:r.x-base.x,y:r.y-base.y,right:r.right-base.x,bottom:r.bottom-base.y,cx:r.x-base.x+r.width/2,cy:r.y-base.y+r.height/2}
  })
  const pairs=[['home','day'],['home','week'],['day','robot'],['week','ideas']]
  const p=svg.querySelectorAll('g>path')
  const mobile=app.getBoundingClientRect().width<=640
  pairs.forEach(([a,b],i)=>{
   const u=boxes[a],v=boxes[b],branch=i<=1
   if(mobile){
    const y=u.bottom+4,z=v.y-4
    const x=u.cx
    p[i].setAttribute('d',branch?'M'+x+' '+y+' V'+(y+4)+' H'+v.cx+' V'+z:'M'+x+' '+y+' L'+v.cx+' '+z)
   }else{
    const x=u.right+9,z=v.x-9,m=(x+z)/2,d=v.cy>u.cy?1:-1
    p[i].setAttribute('d',branch?'M'+x+' '+u.cy+' H'+(m-8)+' Q'+m+' '+u.cy+' '+m+' '+(u.cy+d*8)+' V'+(v.cy-d*8)+' Q'+m+' '+v.cy+' '+(m+8)+' '+v.cy+' H'+z:'M'+x+' '+u.cy+' L'+z+' '+v.cy)
   }
  })
 }

    pathObserver?.disconnect();
    pathObserver = new ResizeObserver(connect);
    pathObserver.observe(map);
    connect();
  }

  function readingPage(page, key) {
    const arrow='<svg viewBox="0 0 18 18" aria-hidden="true" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M2 9h13m-6-6 6 6-6 6"/></svg>'
    const pointer='<svg viewBox="0 0 20 20" aria-hidden="true" fill="var(--die)" stroke="var(--mark)" stroke-width="1.3" stroke-linejoin="round"><path d="M2 1 18 10 11 11 15 17 12 19 8 12 3 17Z"/></svg>'
    const meta=(a,b)=>'<div class="as-meta"><span>'+a+'</span><span class="as-note">'+b+'</span></div>'
    const actions=(...arr)=>'<div class="as-actions">'+arr.join('')+'</div>'
    const fields=arr=>'<dl class="as-fields">'+arr.map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl>'
    const fold=(label,content,source='')=>'<details><summary>'+label+'</summary><div class="as-fold"><p class="as-copy">'+content+'</p>'+(source?'<p class="as-source">'+source+'</p>':'')+'</div></details>'
    const story=(a,b,c,d,e)=>'<div><div class="as-meta"><span>'+a+'</span></div><h3>'+b+'</h3><p class="as-copy">'+c+'</p><div class="as-sub">'+link(d,e)+'</div></div>'
    const art='<svg class="as-art" viewBox="0 0 308 159" role="img" aria-label="A robot arm lifts a package on a factory line"><g stroke="var(--line)" stroke-width="1.3" fill="none" stroke-dasharray="4 4"><path d="M10 136h288M165 7v143M38 94h230"/><path d="M23 132a116 116 0 0 1 232 0"/></g><g transform="translate(31 -3) scale(2.35)"><use href="#asd-arm"/></g><g stroke="var(--ink)" stroke-width="1.6" fill="var(--sheet)"><rect x="170" y="136" width="112" height="14" rx="7"/><circle cx="180" cy="143" r="4"/><circle cx="199" cy="143" r="4"/><circle cx="218" cy="143" r="4"/><circle cx="237" cy="143" r="4"/><circle cx="256" cy="143" r="4"/><circle cx="273" cy="143" r="4"/></g></svg>'
    const bell=rung=>'<svg aria-hidden="true" viewBox="0 0 64 64" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"><g transform="rotate('+(rung?13:0)+' 32 32)"><circle cx="32" cy="12" r="4" fill="var(--gold)"/><circle cx="32" cy="48" r="7" fill="var(--gold)"/><path d="M12 43Q18 38 18 27A14 14 0 0 1 46 27Q46 39 52 43Q55 49 48 49H16Q9 49 12 43Z" fill="'+(rung?'var(--lilac)':'var(--sheet)')+'"/><path d="M15 43h34M24 29q0-7 5-9"/></g>'+(rung?'<path d="M14 12q-6 4-7 13m11-9q-4 4-5 9m39-8q4 5 3 10m1-14q6 6 5 15"/>':'<path d="m10 9 45 46" stroke-width="6" stroke="var(--sheet)"/><path d="m10 9 45 46"/>')+'</svg>'

    const link = (to, label, bold = false) => `<a class="${bold ? 'as-cta' : 'as-link'}" href="#${esc(to)}">${esc(label)}${arrow}</a>`;
    const choice = (title, options, current) => `<div class="as-choice" role="group" aria-label="${esc(title)}">${options.map(([to, name]) =>
      `<button type="button" data-path="${esc(to)}" aria-pressed="${to === current}">${esc(name)}</button>`).join('')}</div>`;
    const row = (a, b) => `<div class="as-row">${a}${b}</div>`;
    const split = (a, b) => `<div class="as-split"><div>${a}</div><div class="as-box">${b}</div></div>`;
    const pair = (a, b) => `<div class="as-section as-pair">${a}${b}</div>`;
    const heading = (title, copy) => `<h1>${title}</h1><p class="as-lede">${copy}</p>`;
    const summary = text => esc((String(text || '').split(/(?<=[.!?])\s+(?=[A-Z])/)[0] || '').trim());
    const localDay = stamp => stamp ? new Date(Date.parse(stamp) + MYT).toISOString().slice(0, 10) : '';
    const clock = stamp => fmtMYT(stamp).split(', ')[1] || '';
    const history = K.issueHistory?.length ? K.issueHistory : [K.issue];
    const latest = K.issue, ideas = latest.ideas || [], fund = latest.fund;
    const weeks = history.filter(x => x.kind === 'weekly');
    const latestWeek = weeks.at(-1);
    const monthly = history.filter(x => x.kind === 'monthly');
    const kind = x => ({brief:'Pre-open brief', update:'Update', monthly:'Monthly review', weekly:'Weekly review'}[x.kind] || 'Issue');
    const issueLink = x => 'week/issue/' + x.date;
    const ideaLink = t => 'week/ideas/' + encodeURIComponent(t);
    const label = i => esc(i.name.split(' (')[0]);
    const weight = (x, t) => {
      const w = x.fund?.weights?.find(r => r.ticker === t);
      return w ? (w.side === 'short' ? '−' : '') + w.weight + '%' : '—';
    };
    const limit = i => i.verdict === 'short' ? i.shortAbove ?? i.buyUpTo : i.buyUpTo;
    const formatLine = (v, cur) => v == null ? '—' : esc((CCY_SYM[cur] || cur + ' ') + v.toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2}));
    const r = K.reading || {}, daily = r.daily, source = r.source;
    const dailyDay = localDay(daily?.at), dailyTime = daily?.review ? daily.review + ' MYT' : clock(daily?.at);
    const feed = K.trust?.x, latestPass = feed?.passes?.at(-1);
    const checks = r.checks || [];
    const alerts = (K.alerts || []).filter(a => ideas.some(i => i.ticker === a.ticker));
    const estimate = r.estimate;
    if (estimate) {
      const idx = alerts.findIndex(a => a.at === estimate.at && a.ticker === estimate.ticker && a.line == null);
      if (idx >= 0) alerts[idx] = {...alerts[idx], ...estimate};
    }
    const priceAlert = alerts.find(a => a.price != null && localDay(a.at) >= latest.date && localDay(a.at) >= dailyDay);
    const sessionDay = [dailyDay, latest.date, localDay(priceAlert?.at)].sort().at(-1);
    const morning = priceAlert && checks.find(x => x.at < priceAlert.at && x.rows[priceAlert.ticker] &&
      localDay(x.at) === sessionDay && clock(x.at) >= '06:00' && clock(x.at) < '13:00');
    const status = a => ({accepted:'Telegram accepted the message', failed:'Telegram send failed', 'not sent':'No Telegram send'}[a.telegram] || 'Logged · Telegram delivery unconfirmed');
    const scan = (K.hunter?.rows || []).filter(x => !x.onWatchlist);
    const breakouts = scan.filter(x => x.bucket === 'breakout');
    const weeklyDiff = x => {
      const prev = weeks[weeks.indexOf(x) - 1];
      const match = (items, t) => (items || []).find(i => i.ticker === t);
      const added = (x.opportunities || []).filter(o => !match(prev?.opportunities, o.ticker));
      const removed = (prev?.opportunities || []).filter(o => !match(x.opportunities, o.ticker));
      const changed = [], lines = [], weights = [];
      for (const i of x.ideas || []) {
        const old = match(prev?.ideas, i.ticker);
        if (!old || old.verdict !== i.verdict) changed.push(`${label(i)} · ${old ? esc(VERB[old.verdict]) + ' → ' : ''}${esc(VERB[i.verdict])}`);
        if (old && limit(old) !== limit(i)) lines.push(`${label(i)} · ${esc(ccyPx(limit(old), old.currency))} → ${esc(ccyPx(limit(i), i.currency))}`);
      }
      for (const i of prev?.ideas || []) if (!match(x.ideas, i.ticker)) changed.push(label(i) + ' left the list');
      const names = new Set([...(prev?.fund?.weights || []), ...(x.fund?.weights || [])].map(w => w.ticker));
      for (const t of names) if (prev && weight(prev,t) !== weight(x,t)) weights.push(`${esc(t)} ${weight(prev,t)} → ${weight(x,t)}`);
      if (prev?.fund && x.fund && prev.fund.cash !== x.fund.cash) weights.push(`Cash ${prev.fund.cash}% → ${x.fund.cash}%`);
      const headline = !prev ? 'The first weekly issue.' : changed.length ? changed[0] : lines.length ? lines[0] :
        added.length ? label(added[0]) + ' joins the research list.' : weights.length ? 'The model targets changed.' : 'What changed this week?';
      const calls = changed.join(' · ') || `All ${x.ideas?.length || 0} calls unchanged`;
      const allocation = !x.fund ? 'No published targets' : weights.join(' · ') || 'Model weights unchanged';
      return {prev, headline, calls, allocation, added, lines, research: [
        added.length && 'Added ' + added.map(label).join(', '), removed.length && 'Removed ' + removed.map(label).join(', ')
      ].filter(Boolean).join('. ') || 'Research list unchanged'};
    };

    function nextReview() {
      const slot = r.reviewSlot;
      if (!slot) return null;
      const now = new Date(Date.now() + MYT);
      const date = new Date(now);
      date.setUTCDate(date.getUTCDate() + (slot.weekday - date.getUTCDay() + 7) % 7);
      date.setUTCHours(slot.hour, slot.minute, 0, 0);
      if (date <= now) date.setUTCDate(date.getUTCDate() + 7);
      const iso = date.toISOString();
      const day = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][slot.weekday];
      return {date:iso.slice(0,10), label:`${day} ${fmtDate(iso.slice(0,10))} · ${iso.slice(11,16)} MYT`};
    }
    const scheduled = nextReview();

    function firstPage() {
      const dailyActive = page === 'morning' && !!morning;
      const a = priceAlert, i = ideas.find(x => x.ticker === a?.ticker);
      const choices = [];
      if (dailyDay === sessionDay) choices.push([morning && a ? 'week/morning' : 'week/analysts', dailyTime.replace(' MYT','') + (daily.review ? ' Daily check' : ' Feed check')]);
      if (a) choices.push(['week', clock(a.at).replace(' MYT','') + ' Price alert']);
      choices.push([issueLink(latest), kind(latest) + (latest.date === sessionDay ? '' : ' · ' + dShort(latest.date))]);
      const timeline = `<div class="as-clock"><span class="as-source">${fmtDate(sessionDay)} · MYT</span>${choice('Reading snapshots', choices, dailyActive ? 'week/morning' : 'week')}</div>`;
      let hero;
      if (i && (!dailyActive || morning.rows[i.ticker])) {
        const earlier = morning?.rows[i.ticker], event = dailyActive ? earlier : a;
        const line = event.line, value = event.price, cur = event.currency;
        const above = line != null && value > line;
        const receipt = line != null ? `${formatLine(Math.abs(value-line),cur)} ${above ? 'above' : value < line ? 'below' : 'at'} the alert line` :
          `${esc(a.from)} → ${esc(a.to)} zone`;
        const old = earlier && morning.at < a.at && earlier.currency === cur;
        const inside = dailyActive && line && above && earlier.price <= earlier.limit;
        const asOf = dailyActive ? morning.at : a.at;
        const published = history.filter(x => x.snapshot?.at && x.snapshot.at <= asOf).at(-1);
        const call = published?.ideas?.find(x => x.ticker === i.ticker);
        const headline = dailyActive ? (inside ? `${label(i)} was <b>in range.</b>` : `${label(i)} at the <b>morning check.</b>`) : `${label(i)} triggered a <b>price alert.</b>`;
        const lead = dailyActive ? (inside ? 'The price was within the valuation limit but still above the alert line. The morning check did not trigger this alert.' : 'The alert depends on a change from the last recorded price zone.') :
          `${old ? 'The quote moved from ' + esc(ccyPx(earlier.price,cur)) + ' in the morning to ' + esc(ccyPx(value,cur)) + '.' : 'The price moved from the ' + esc(a.from) + ' zone to ' + esc(a.to) + '.'} ${weight(latest,i.ticker) !== '—' ? 'The ' + dShort(latest.date) + ' model target is ' + weight(latest,i.ticker) + '.' : 'There is no model target.'}`;
        hero = split(heading(headline, lead) + actions(dailyActive ? link('week/analysts','Read the daily check',true) : link(ideaLink(i.ticker), 'Review ' + i.name.split(' (')[0], true), link('week/alerts',inside ? 'Why no alert?' : 'How the alert works')),
          row(`<b class="as-name">${esc(i.ticker)}${call ? ' · ' + esc(VERB[call.verdict]) + ' as of ' + dShort(published.date) : ''}</b>`, `<span class="as-source">${dailyActive ? 'Sheet · ' + clock(morning.at) : 'Logged · ' + clock(a.at)}</span>`) +
          `<div class="as-slip"><div><strong class="as-em">${esc(ccyPx(value,cur))}</strong><p>${receipt}</p></div>${bell(!dailyActive)}</div>
          <div class="as-prices as-sm"><span>${line != null ? 'Alert ' + (event.above ? 'above' : 'below') : 'Alert line'}<b>${formatLine(line,cur)}</b></span>
          <span>${event.limit == null ? 'Issue limit · ' + dShort(latest.date) : 'Valuation limit'}<b>${esc(ccyPx(event.limit ?? limit(i),cur))}</b></span></div>` +
          (event.reconstructed ? '<p class="as-sm as-sub">Line reconstructed from saved levels.</p>' : ''));
      } else {
        const prev = history.at(-2), changed = latest.date >= dailyDay && ideas.find(i => {
          const old = prev?.ideas?.find(o => o.ticker === i.ticker);
          return !old || old.verdict !== i.verdict || limit(old) !== limit(i) || weight(prev,i.ticker) !== weight(latest,i.ticker);
        });
        const lead = latest.opportunities?.find(o => !prev?.opportunities?.some(p => p.ticker === o.ticker)) || latest.opportunities?.[0];
        hero = split(heading(changed ? label(changed) + ' · ' + esc(VERB[changed.verdict]) : lead ? label(lead) + ' is under review.' : kind(latest),
          summary(changed?.plain || lead?.what || latest.headline)) + actions(link(changed ? ideaLink(changed.ticker) : lead ? 'week/research' : issueLink(latest), changed ? 'Review the call' : lead ? 'Read the research' : 'Read issue', true)),
          meta(kind(latest),fmtDate(latest.date)) + `<p class="as-copy">${summary(latest.headline)}</p>` + link(issueLink(latest),'Read the full issue'));
      }
      const diff = latestWeek && weeklyDiff(latestWeek);
      return timeline + hero + pair(
        story('Daily analysts' + (daily ? ' · ' + dShort(dailyDay) + ' · ' + dailyTime : ''), source?.robotics ? 'What can we verify about the robots?' : 'What needs checking?',
          daily ? `${source ? '@' + esc(source.author) + ' · ' : ''}${coverage(daily)}` : 'No collection pass recorded.', 'week/analysts','Read the daily check'),
        diff ? story('Weekly review · ' + dShort(latestWeek.date), diff.headline, diff.calls + '. ' + diff.allocation + '.' + (scheduled ? `<br><span class="as-sm">Next review starts ${scheduled.label}</span>` : ''), 'week/weekly','Compare weeks') : '') +
        `<div class="as-section">${row(`<span class="as-sm">${a && !dailyActive ? status(a) : 'Latest issue · ' + fmtDate(latest.date)}</span>`,link('week/ideas', 'All ' + ideas.length + ' ideas'))}
        ${actions(link('week/issue', 'Full issue & calendar'),link('week/alerts','Alert history'),link('workings','Workings · evidence & tests'))}</div>`;
    }

    function coverage(p) {
      const partial = p.partial;
      return `${p.ok} of ${p.total} complete` + (partial ? ` · ${partial.length} partial · ${p.total - p.ok - partial.length} unavailable` : ` · ${p.total - p.ok} incomplete`);
    }
    function analystPage() {
      if (!daily) return heading('Daily analysts','No collector pass is available yet.') + actions(link('signals','Check feed health'));
      const incomplete = (daily.failed || []).map(h => '@' + esc(h) + (daily.partial?.includes(h) ? ' (partial)' : '')).join(', ');
      const title = source?.robotics ? 'Did customers <b>pay for the robots?</b>' : 'What needs <b>independent proof?</b>';
      const more = latestPass && latestPass.at > daily.at;
      return meta('Signals / Daily analysts · ' + fmtDate(dailyDay) + ' · ' + dailyTime, daily.ok === daily.total ? 'Full coverage' : 'Partial coverage') +
        split(heading(title, daily.quiet ? 'The morning review found no material change.' + (priceAlert ? ' A later price alert is a separate event.' : '') :
          daily.review ? 'Check the latest issue for any change in verdict.' : 'These are collection results. A completed analyst review has not been recorded for this pass.'),
          row('<b>Analyst coverage</b>', `<span class="as-code">${daily.read != null ? daily.read + ' posts read' : daily.added + ' new items'}</span>`) +
          `<div class="as-reach" aria-hidden="true">${Array.from({length:daily.total}, (_,i) => `<i class="${i<daily.ok ? '' : i<daily.ok+(daily.partial?.length||0) ? 'partial' : 'missing'}"></i>`).join('')}</div>
          <p class="as-sm">${coverage(daily)}</p>` + (incomplete ? fold('Which feeds were incomplete?',incomplete) : '')) +
        (source ? pair(`<div><div class="as-iconline">${pointer}<b>@${esc(source.author)}</b><small class="as-source">${fmtMYT(source.sharedAt)}</small></div>
           <h3>“${esc(source.excerpt)}”</h3><p class="as-copy">${srcLink(source.url, 'Original post · ' + fmtMYT(source.at))}${source.sharedUrl !== source.url ? ' · ' + srcLink(source.sharedUrl,'Shared thread') : ''}</p></div>`,
          `<div><div class="as-iconline"><span class="as-code as-em">What to check</span></div><h3>${source.robotics ? 'Look for repeat orders.' : 'Compare the claim with filings.'}</h3>
          <p class="as-copy">${source.robotics ? 'Separate demonstrations from paid deployments. Check supplier sales and customer reorders before changing the view.' : 'Check the reporting period, units and guidance against primary sources before revising a call.'}</p>
          ${actions(source.robotics ? link('week/robotics','Check robotics demand',true) : link('signals','Review evidence',true))}</div>`) :
          '<p class="as-section">No attributable public observation in this window.</p>') +
        `<div class="as-section">${more ? `<h3>Last saved collection · ${fmtMYT(latestPass.at)}</h3><p class="as-copy">${coverage(latestPass)}. ${latestPass.added} new items.</p>
        ${latestPass.failed?.length ? fold('Later incomplete feeds', latestPass.failed.map(h=>'@'+esc(h)).join(', ')) : ''}` : ''}
        ${r.timeout ? `<p class="as-copy as-badge">The collector timed out at ${fmtMYT(r.timeout)}. No new feed count was saved.</p>` : ''}
        ${actions(link('week/alerts','Check price alerts'),link('signals','All signals & feed health'))}</div>`;
    }


    function weeklyPage() {
      const x = weeks.find(w => w.date === key) || latestWeek;
      if (!x) return heading('Weekly review', 'No weekly issue has been published yet.');
      const diff = weeklyDiff(x), next = weeks[weeks.indexOf(x) + 1];
      const later = history.filter(h => ['brief','update'].includes(h.kind) && h.date > x.date && (!next || h.date < next.date));
      const archive = monthly.filter(m => m.date > x.date && (!next || m.date < next.date));
      const span = diff.prev && dayDiff(diff.prev.date, x.date);
      const comparison = diff.prev ? 'Compared with ' + fmtDate(diff.prev.date) + (span === 7 ? '' : ' · ' + span + ' days') : 'First issue';
      const upcoming = !next && scheduled ? `<p class="as-sm">Next weekly review starts <b>${scheduled.label}</b></p>` : '';
      const lead = diff.added[0];
      const published = x.fund?.weights || [];
      const exposure = side => published.filter(w => (w.side || 'long') === side).reduce((sum,w) => sum+w.weight,0);
      const mix = x.fund ? `<p class="as-sm as-sub">${exposure('long')}% long · ${x.fund.cash}% cash · ${exposure('short')}% short</p>` : '';
      const intro = !diff.prev ? `${x.ideas.length} published ideas. ${diff.added.length} more names to research.` :
        lead && diff.headline.includes('research list') ? summary(lead.what) : summary(x.changed?.[0] || x.headline);
      const changes = [['Research',diff.research], ['Verdicts',diff.calls],['Limits',diff.lines.join(' · ') || (diff.prev ? 'No revisions' : 'Starting levels')],['Model',diff.allocation]];
      return meta('Weekly review · ' + fmtDate(x.date), comparison) +
        `<div class="as-row as-review-dates">${choice('Compare weekly issues',weeks.map(w => ['week/weekly/' + w.date, fmtDate(w.date)]), 'week/weekly/'+x.date)}${upcoming}</div>` +
        split(heading(diff.headline, intro) +
          actions(link(issueLink(x),'Read the ' + dShort(x.date) + ' issue',true),link('workings/'+x.date,'Evidence from that issue')),
          row(span && span !== 7 ? '<b>Since the last review</b>' : '<b>Week on week</b>', '<span class="as-source">As published</span>') + fields(changes) + mix) +
        `<div class="as-section"><h3>Next check</h3><p class="as-copy">${lead?.check ? label(lead) + ' · ' + esc(lead.check) : esc(x.calendar?.[0]?.event || x.ideas?.[0]?.nextCheck?.what || 'See the issue calendar.')}</p>
        ${lead ? fold('Why is ' + label(lead) + ' under review?',esc(lead.what),(lead.sources || []).map(u => srcLink(u,host(u))).join(' · ')) : ''}
        ${actions(next ? link('week/weekly/'+next.date,'Next weekly review') : link('week/ideas','Current trade ideas'),link('record','Latest track record'))}</div>` +
        (archive.length ? `<div class="as-section"><h3>Monthly deep review</h3>${archive.map(m => link(issueLink(m),fmtDate(m.date))).join('')}</div>` : '') +
        (later.length ? `<div class="as-section"><h3>Later briefs & updates</h3>${later.map(h => `<div class="as-sub">${link(issueLink(h),kind(h)+' · '+fmtDate(h.date))}<p class="as-sm">${summary(h.headline)}</p></div>`).join('')}</div>` : '');
    }

    function roboticsPage() {
      const layer = SC?.layers?.find(l => l.layer === 'robotics'), members = layer?.members || {};
      const prior = layer?.median?.slice(3,6) || [];
      const before = prior.length === 3 && prior.every(Number.isFinite) ? prior.reduce((a,b) => a+b,0) / 3 : null;
      const after = layer?.g3;
      const stock = Object.keys(members).map(t => scan.find(s => s.symbol === t + '.TW' || s.symbol === t + '.TWO')).find(Boolean);
      const companies = D.companies.filter(c => c.layer === 'robotics');
      const names = regex => companies.filter(c => regex.test(c.what)).map(c => c.ticker);
      const vehicles = names(/closed.end|investment vehicle/i);
      const parts = companies.filter(c => /\.(TW|T)$/.test(c.ticker)).map(c => c.ticker);
      const systems = companies.filter(c => ![...vehicles,...parts].includes(c.ticker)).map(c => c.ticker);
      const group = ts => ts.map(t => `<a href="#c/${encodeURIComponent(t)}">${esc(byTicker[t].name)}</a>`).join(', ') || '—';
      const sales = after != null && before != null && after > 0 && after < before;
      return meta('Guide / Demand / Physical AI & robotics', 'Factory sales and share prices') +
        `<div class="as-split"><div>${heading(sales ? 'Sales grew. <b>Growth slowed.</b>' : 'Is demand reaching suppliers?',
          layer ? `${layer.up} of ${layer.of} Taiwan suppliers grew sales year on year in ${fmtMonth(SC.months[0])}. The share price is a separate test.` : 'The supplier scan is unavailable. Use the Guide to check the businesses.')}</div>${art}</div>` +
        pair(`<div><p class="as-source">Taiwan MOPS · Monthly sales</p><h3 class="as-sub">Supplier sales</h3>
          ${layer ? `<div class="as-metric"><span class="as-number">${before != null ? pct(+before.toFixed(1)) + ' → ' : ''}${pct(after)}</span></div>
          <p class="as-copy">Three-month average of median year-on-year growth${before != null ? ', through ' + fmtMonth(SC.months[3]) + ' and ' + fmtMonth(SC.months[0]) : ''}.</p>
          ${fold('Which suppliers count?',esc(Object.values(members).join(', ')), srcLink(SC.source,'Exchange sales table'))}` : 'No reading.'}</div>`,
          `<div><p class="as-source">Share price${stock ? ' · Close on ' + fmtDate(stock.date) : ''}</p>
          ${stock ? `<h3 class="as-sub">${esc(members[stock.symbol.split('.')[0]])} shares</h3><div class="as-metric"><span class="as-number">${pct(stock.ret20dPct)}</span><span class="as-tag">${esc(HT_LBL[stock.bucket])}</span></div>
          <p class="as-copy">Over 20 sessions · ${pct(stock.vs50dPct)} versus the 50-day average. ${esc(ccyPx(stock.close,stock.currency))} at the close.</p>` : 'No matching supplier quote.'}
          ${link('signals/hunter','See the scanner rules')}</div>`) +
        `<div class="as-section"><h3>Who does what?</h3>${fields([['Systems & automation',group(systems)],['Motion components',group(parts)],['Investment vehicles',group(vehicles)]])}
        <p class="as-copy">Check for repeat orders and paid deployments. A fund breakout alone cannot establish customer demand.</p>
        ${actions(link('map/robotics','Open the Guide',true),link('week/scanner','Inspect scanner results'),link('week/analysts','Daily analysts'))}</div>`;
    }

    function tradePage() {
      const current = page === 'research' || page === 'scanner' ? page : 'ideas';
      const leads = latest.opportunities || [];
      let content = meta('Trade ideas · ' + fmtDate(latest.date),'Simulated portfolio') +
        choice('Stage of research', [['week/ideas',ideas.length+(ideas.length === 1 ? ' open idea' : ' open ideas')],['week/research','Research · '+leads.length],['week/scanner','Scanner · '+breakouts.length+(breakouts.length === 1 ? ' breakout' : ' breakouts')]], 'week/' + current);
      if (current === 'research') {
        return content + '<h1>Research leads</h1><p class="as-copy">These names are being checked. They have no published call here.</p>' +
          leads.map(o => `<div class="as-section">${split(`<h2>${label(o)} <span class="as-em">${esc(o.ticker)}</span></h2><p class="as-copy">${esc(o.what)}</p>`,
            '<h3>What would move it forward?</h3>' + fields([[o.by ? fmtDate(o.by) : 'Check',esc(o.check)],['Sources',(o.sources || []).map((u,i)=>srcLink(u,host(u)+' '+(i+1))).join(' · ') || 'See issue']]))}</div>`).join('') +
          actions(link('week/weekly','Compare weekly research'),link(issueLink(latest),'Read the full issue'));
      }
      if (current === 'scanner') {
        return content + heading('Scanner results', 'A screen flags unusual price and volume. A published call needs a separate research decision.') +
          `<p class="as-source as-sub">${K.hunter ? 'Scan · ' + fmtMYT(K.hunter.asOf) : 'No scan available'}</p>` +
          (breakouts.length ? breakouts.map(s => `<div class="as-section">${split(`<h2>${esc(s.symbol)} · Breakout</h2><p class="as-copy">${esc(s.name)} · ${fmtDate(s.date)} close</p><p class="as-copy">${riskFlags(s)}</p>`,
            fields([['Close',esc(ccyPx(s.close,s.currency)) + ' vs prior 20-day high ' + esc(ccyPx(s.hi20,s.currency))], ['Volume',esc(s.volRatio)+'× · minimum 1.8×'],['50-day average',pct(s.vs50dPct) + ' vs rising average · must be below +30%']]))}</div>`).join('') : '<p class="as-copy">No breakouts in this view.</p>') +
          actions(link('signals/hunter','Full table & risk flags',true),link('week/research','Research leads'));
      }
      const i = ideas.find(x => encodeURIComponent(x.ticker) === key) || ideas[0];
      if (!i) return content + '<h1>No open ideas.</h1>';
      const button = (x, html) => `<button type="button" data-path="${esc(ideaLink(x.ticker))}" aria-pressed="${x === i}">${html}</button>`;
      const extra = (fund?.weights || []).filter(w => !ideas.some(x => x.ticker === w.ticker)).map(w => esc(w.ticker) + ' ' + weight(latest,w.ticker));
      const nc = i.nextCheck || {}, a = alerts.find(a => a.ticker === i.ticker && a.price != null);
      const target = weight(latest,i.ticker);
      const recent = checks.filter(c => c.at > K.pricesAsOf && c.rows[i.ticker]?.currency === i.currency).at(-1);
      const q = recent ? recent.rows[i.ticker] : K.quotes?.[i.ticker];
      content += `<div class="as-ticket"><div class="as-list" role="group" aria-label="Published ideas">
        <div><span>Company</span><span>Call</span><span>Model</span></div>
        ${ideas.map(x => button(x,`<span><b>${label(x)}</b><small>${esc(x.ticker)}</small></span><span>${esc(VERB[x.verdict])}</span><span class="as-code">${weight(latest,x.ticker)}</span>`)).join('')}
        <p class="as-sm as-sub">A dash means no model target. ${fund ? [...extra, 'Cash ' + fund.cash + '%'].join(' · ') : 'No targets published.'}</p></div>
        <div class="as-box"><div class="as-guts" role="group" aria-label="Choose a ticker">${ideas.map(x => button(x,esc(x.ticker))).join('')}</div>
        ${row(`<h1 class="as-title">${label(i)}</h1>`, `<span class="as-code">${esc(VERB[i.verdict])} · ${target === '—' ? 'No model target' : target + ' model target'}</span>`)}
        <p class="as-copy">${summary(i.plain || i.whyNow)}</p><div class="as-stat">
        <div><div class="as-sm">Sheet quote</div><strong class="as-number as-em">${esc(ccyPx(q?.price,i.currency))}</strong><div class="as-source">${q ? fmtMYT(recent?.at || K.pricesAsOf) : 'Unavailable'}</div></div>
        <div><div class="as-sm">${i.verdict === 'short' ? 'Short above' : 'Valuation limit'}</div><strong class="as-number">${esc(ccyPx(limit(i),i.currency))}</strong><div class="as-source">${fmtDate(latest.date)}</div></div></div>
        ${fields([['Next check',(nc.date ? fmtDate(nc.date) + ' · ' : '') + esc(nc.what || 'No scheduled check') + ' ' + srcLink(nc.source)],['Exit test',esc(i.exitIf || 'See issue')]])}
        ${nc.threshold ? fold('What would change the view?',esc(nc.threshold)) : ''}
        ${fold('Workings · Why this call?',esc(i.whyNow || i.think) + (i.buyUpToLogic || i.shortAboveLogic ? '</p><p class="as-copy">' + esc(i.buyUpToLogic || i.shortAboveLogic) : ''), (i.sources||[]).map(u=>srcLink(u,host(u))).join(' · '))}
        ${a ? link('week/alerts','Price alert · ' + fmtMYT(a.at)) : ''}</div></div>`;
      return content + actions(link('week/issue','Full issue & model'),link('workings','Research methods'));
    }

    function alertPage() {
      return heading('Why did the alert fire?', 'The desk compares each quote with its last recorded zone. To cross a boundary the move must clear the larger of 1.5% or a quarter of the typical daily range.') +
        `<p class="as-copy">New levels start silently. A frozen name cannot generate a buy or add alert. Telegram acceptance confirms the API response only.</p>` +
        (alerts.length ? alerts.map(a => {
          const old = checks.filter(x => x.at < (a.quoteAt || a.at) && x.rows[a.ticker] && localDay(x.at) === localDay(a.at)).at(-1);
          const obs = old?.rows[a.ticker];
          const lines = [];
          if (obs && a.price != null) lines.push([clock(old.at), esc(ccyPx(obs.price,obs.currency)) + (obs.line == null ? '' : ' · lower alert line ' + formatLine(obs.line,obs.currency))]);
          if (a.line != null) lines.push([a.above ? 'Above' : 'Below',formatLine(a.line,a.currency) + (a.reconstructed ? ' · reconstructed from saved levels' : ' · buffered threshold')]);
          lines.push([clock(a.at),esc(a.text)], ['Telegram',status(a)]);
          return `<div class="as-section"><h3>${esc(a.name)} · ${fmtDate(localDay(a.at))}</h3>${fields(lines)}${link(ideaLink(a.ticker),'Review current call')}</div>`;
        }).join('') : '<p class="as-section">No recent alert for an open idea.</p>') + actions(link('signals','All signals'),link('week','First page'));
    }

    const views = {analysts:analystPage, weekly:weeklyPage, robotics:roboticsPage, ideas:tradePage,
      scanner:tradePage, research:tradePage, alerts:alertPage};
    const active = {analysts:'day',weekly:'week',robotics:'robot',ideas:'ideas',research:'ideas',scanner:'ideas'}[page] || 'home';
    const selected = page === 'ideas' && (ideas.find(x => encodeURIComponent(x.ticker) === key) || ideas[0]);
    return {active, html:`<div id="desk-reader">${readingMap}<div class="as-main">${(Object.hasOwn(views,page) ? views[page] : firstPage)()}</div></div>` +
      (selected ? `<section class="dsec2"><div class="dwrap"><div class="sec-h"><h2>Evidence for ${label(selected)}</h2></div>${ideaCard(selected)}</div></section>` : '')};
  }

  const readerRoute = {home:'week',day:'week/analysts',week:'week/weekly',robot:'week/robotics',ideas:'week/ideas'};
  function renderReading(el) {
    const [,page,key] = location.hash.split('/');
    pathObserver?.disconnect();
    if (page === 'issue') { renderIssueD(el, key); return; }
    const result = readingPage(page,key);
    el.innerHTML = result.html + trustBar();
    wireReading(el,result.active);
    wireTrust(el);
    wireLensTabs(el);
    arrive(el);
  }


  function renderIssueD(el, date) {
    const hist = K.issueHistory && K.issueHistory.length ? K.issueHistory : [K.issue];
    const idx = hist.findIndex(x => x.date === date);
    const curIdx = idx < 0 ? hist.length - 1 : idx;
    const isHist = idx >= 0;
    const x = hist[curIdx], ideas = x.ideas || [], opps = x.opportunities || [], chain = x.chain || [];
    const asOfDate = isHist ? x.date : null;
    const hh = splitHeadline(x.headline);
    const since = isHist ? [] : (K.events || []).filter(e => e.date > x.date).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
    const evs = [];
    (x.calendar || []).forEach(c => evs.push({ date: c.date, t: c.ticker, text: c.event }));
    ideas.forEach(i => { const n = i.nextCheck; if (n && n.date && !evs.some(e => e.t === i.ticker && e.date === n.date)) evs.push({ date: n.date, t: i.ticker, text: n.what }); });
    opps.forEach(o => { if (o.by && !evs.some(e => e.t === o.ticker && e.date === o.by)) evs.push({ date: o.by, t: o.ticker, text: `${o.name}: ${o.check}` }); });
    evs.sort((p, q) => p.date.localeCompare(q.date));
    const wtMap = {}; ((x.fund && x.fund.weights) || []).forEach(w => { wtMap[w.ticker] = w; });
    const pxDate = (K.pricesAsOf || '').slice(0, 10);
    const fresherPx = !isHist && pxDate && pxDate > x.date;
    const blotter = `<div class="wait-card i-glance pm-blotter">
      <div class="bl-head"><h2>Published calls</h2><span class="mono muted">${isHist ? fmtDate(x.date) : esc(fmtMYT(K.pricesAsOf))}</span></div>
      <div class="scroll"><table class="bl-tbl"><thead><tr><th>Name</th><th>Call</th><th class="r">Model</th><th class="r">${isHist ? 'Issue quote' : 'Quote'}</th><th class="r">1D</th><th class="r">vs line</th><th class="r">Next</th></tr></thead><tbody>${ideas.map(i => {
        const q = (K.quotes || {})[i.ticker] || {}, cur = i.currency || q.currency || '';
        const pxVal = asOfDate ? publishedQuote(i.ticker, asOfDate) : q.price;
        const tm = !asOfDate && K.tech ? K.tech[i.ticker] : null;
        const lvl = i.verdict === 'short' ? (i.shortAbove != null ? i.shortAbove : i.buyUpTo) : i.buyUpTo;
        const dist = pxVal != null && lvl ? ((pxVal / lvl - 1) * 100) : null;
        const w = wtMap[i.ticker];
        const nd = i.nextCheck && i.nextCheck.date ? dayDiff(isHist ? x.date : todayMYT, i.nextCheck.date) : null;
        const distCls = dist == null ? '' : (i.verdict === 'short' ? (dist >= 0 ? 'up' : 'dn') : (dist <= 0 ? 'up' : ''));
        return `<tr>
          <td><a href="#i-${esc(i.ticker)}" data-jumpi="${esc(i.ticker)}"><b>${esc(shortT(i.ticker))}</b><small>${esc(i.name.split(' (')[0])}</small></a></td>
          <td><span class="pillx ${i.verdict === 'buy' ? 'buy' : ['short', 'avoid', 'exit'].includes(i.verdict) ? 'frozen' : ''}"><i></i>${VERB[i.verdict] || esc(i.verdict)}</span></td>
          <td class="r mono">${w ? `${w.side === 'short' ? '−' : ''}${w.weight}%` : '—'}</td>
          <td class="r mono"><b>${esc(ccyPx(pxVal, cur))}</b><small>${esc(VERB_LONG[i.verdict] || '')} ${esc(ccyPx(lvl, cur))}</small></td>
          <td class="r mono">${tm && tm.chg1d != null ? pct(tm.chg1d) : '—'}</td>
          <td class="r mono ${distCls}">${dist != null ? `${dist >= 0 ? '+' : ''}${dist.toFixed(1)}%` : '—'}</td>
          <td class="r mono">${nd != null ? (nd < 0 ? 'past due' : nd === 0 ? '<b>today</b>' : `${nd}d`) : '—'}</td>
        </tr>`;
      }).join('')}</tbody></table></div>
      <p class="muted bl-foot">${isHist ? `Issue quotes · ${x.snapshot ? fmtMYT(x.snapshot.at) : 'snapshot unavailable'}.` : fresherPx ? `Live sheet prices (${fmtDate(pxDate)}) are fresher than ${fmtDate(x.date)} brief prose.` : `Last price from the Google Sheet.`} Research support, not advice.</p></div>`;
    const kind = x.kind === 'monthly' ? 'Monthly issue' : x.kind === 'update' ? 'Update' : x.kind === 'brief' ? 'Pre-open brief' : 'Issue';
    el.innerHTML = `<div id="desk-reader"><div class="as-archive"><a class="as-link" href="#week">← First page</a>
      <a class="as-link" href="#week/weekly/${(hist.slice(0,curIdx+1).filter(h=>h.kind === 'weekly').at(-1) || x).date}">Weekly review</a>
      <a class="as-link" href="#workings/${x.date}">Evidence for this issue</a>
      ${isHist ? '<a class="as-link" href="#week/issue">Latest issue with current quotes</a>' : ''}<a class="as-link" href="#week/ideas">Current ideas</a></div></div>
      ${isHist ? '' : trustBar()}<article class="dweek iweek">
      <section class="dhero canvasbg i-hero${isHist ? ' is-hist' : ''}" aria-labelledby="d-verdict"><div class="dwrap dhero-in">
        <div class="dhero-text">
          <p class="dateline">${kind} of ${fmtDate(x.date)} ${inlineTimeMachine(hist, curIdx)} <button class="i-old" type="button" data-oldmemos>Older memos</button></p>
          ${isHist ? `<p class="tm-banner">As published · <b>${fmtDate(x.date)}</b> · ${x.snapshot ? 'quotes frozen at ' + fmtMYT(x.snapshot.at) : 'issue quotes unavailable'}</p>` : ''}
          <h1 id="d-verdict" class="crisp-h1"><span class="k">${esc(hh.k)}</span>${hh.g ? ` <span class="g">${esc(hh.g)}</span>` : ''}</h1>
          ${hh.rest ? `<p class="lede">${esc(hh.rest)}</p>` : ''}
          ${since.length ? `<ul class="since-d">${since.map(e => `<li><time>${dShort(e.date)}</time><b>${esc(shortT(e.ticker))}</b> ${esc(e.verdict)}: ${esc(e.headline)}</li>`).join('')}</ul>` : ''}
          <div class="actions">${x.fund ? '<a class="btn" href="#i-fund">Model portfolio</a>' : ''}<a class="${x.fund ? 'btn-2' : 'btn'}" href="#i-list">3-Lens ideas</a><a class="btn-2" href="#signals">Radar &amp; Hype</a><a class="btn-2" href="#record">Track record</a></div>
        </div>
        ${blotter}
      </div></section>

      ${!isHist ? radarStrip() : ''}


      ${fundSec(x, K.record, isHist)}

      <section class="dsec2" id="i-changed" aria-labelledby="i-ch-h"><div class="dwrap">
        <div class="sec-h"><h2 id="i-ch-h">What changed, <span class="g">${isHist ? fmtDate(x.date) : 'key takeaways'}</span></h2><p>Only what moved — scannable bullet points.</p></div>
        <ul class="sc-ul ch-ul">${(x.changed || []).map(c => `<li>${hiNums(c)}</li>`).join('')}</ul>
      </div></section>

      <section class="dsec2" id="i-list" aria-labelledby="i-list-h"><div class="dwrap">
        <div class="sec-h"><h2 id="i-list-h">${ideas.length === 1 ? 'One idea' : `${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'][ideas.length] || ideas.length} ideas`}, <span class="g">Fundamental, Technical &amp; Catalyst Playbook</span></h2><p>${isHist ? 'Select a tab to see the original reasoning and the price history available by this date.' : 'Select a tab for the valuation, price history and opposing view.'}</p></div>
        <div class="i-ideas">${ideas.map(i => ideaCard(i, asOfDate)).join('')}</div>
      </div></section>

      <section class="dsec2" aria-labelledby="i-cal-h"><div class="dwrap">
        <div class="sec-h"><h2 id="i-cal-h">Catalyst calendar &amp; next opportunities</h2><p>Upcoming results, official tape prints, and quiet leads waiting on a blind second opinion. <a href="#map">Interactive chain heat map →</a></p></div>
        ${calD(evs, isHist ? x.date : todayMYT)}
        ${opps.length ? `<div class="i-opps" style="margin-top:20px">${opps.map(o => `<article class="artifact i-opp"><div class="a-top"><h3>${esc(o.name)}</h3><span class="tk">${esc(o.ticker)}</span></div>
          <p class="i-pills"><span class="pillx">${esc(layerName(o.layer))}</span>${o.crowd ? `<span class="pillx">${CROWD_WORD[o.crowd] || esc(o.crowd)}</span>` : ''}</p>
          <p>${esc(o.what)}</p><p class="i-next"><b>Check by ${o.by ? dShort(o.by) : '—'}:</b> ${esc(o.check || '')} ${(o.sources || []).map(u => srcLink(u)).join(' ')}</p></article>`).join('')}</div>` : ''}
      </div></section>
      <footer class="dwrap dfoot">Research support only. ${isHist ? 'Historical issue of ' + fmtDate(x.date) : 'Sheet quotes at ' + esc(fmtMYT(K.pricesAsOf))}. Model weights are simulated.</footer>
    </article>`;
    wireTrust(el);
    wireLensTabs(el);
    el.querySelectorAll('[data-tm]').forEach(b => b.addEventListener('click', () => { location.hash = 'week/issue/' + hist[+b.dataset.tm].date; }));
    arrive(el);
    el.querySelectorAll('[data-oldmemos]').forEach(b => b.addEventListener('click', () => { issueView = false; deskIdx = 0; renderWeekD(); window.scrollTo(0, 0); }));
    el.querySelectorAll('[data-jumpi]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById('i-' + a.dataset.jumpi); if (t) t.scrollIntoView({ block: 'start', behavior: REDUCED ? 'auto' : 'smooth' }); }));
    el.querySelectorAll('.actions a[href^="#i-"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); const t = document.getElementById(a.getAttribute('href').slice(1)); if (t) t.scrollIntoView({ block: 'start', behavior: REDUCED ? 'auto' : 'smooth' }); }));
  }

  function renderWeekD() {
    const el = $('#week');
    if (!K || !K.memos || !K.memos.length) { noDesk(el); return; }
    if (K.issue && issueView) { renderReading(el); return; }
    const m = K.memos[Math.min(deskIdx, K.memos.length - 1)], latest = deskIdx === 0;
    STAGE = m.accumulate.filter(isCall).map(a => {
      const s = callState(m, a, latest), q = (K.quotes || {})[a.ticker] || {};
      const lv = Object.assign({}, a.levels || {}, latest && LV[a.ticker] ? LV[a.ticker] : {});
      const st = ['frozen', 'exit1', 'exit2'].includes(s.state) ? 'frozen' : ['buy', 'add', 'trigger'].includes(s.state) ? 'buy' : 'wait';
      return { a, t: a.ticker, s: shortT(a.ticker), name: a.name.split(' (')[0], lv, price: latest ? q.price : closeOn(a.ticker, m.date), cur: lv.currency || q.currency || '', st, label: s.label, text: s.text };
    });
    VOICES = m.voices || [];
    const waiting = STAGE.filter(c => c.st === 'buy'), first = waiting[0];
    if (!STAGE.some(c => c.t === stageT)) stageT = (first || STAGE[0] || {}).t || '';
    const watch = m.accumulate.filter(isWatch);
    const nextMemo = deskIdx > 0 ? K.memos[deskIdx - 1].date : '9999-12-31';
    const VER = { confirms: 'confirms the call', mixed: 'mixed for the call', breaks: 'breaks the call' };
    const since = (K.events || []).filter(e => e.date > m.date && e.date < nextMemo && !isMine(m, e.ticker)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const hh = heroHead(m.verdict || m.headline);
    const frozenN = STAGE.filter(c => c.st === 'frozen').length, waitN = STAGE.filter(c => c.st === 'wait').length;
    const centre = first ? `<div class="sel">${deskCursor(120, -34)}<span class="tag blue sel-tag">Waiting on you</span>${HANDLES}
        <div class="wait-card"><div class="wc-top"><h2>${esc(first.name)} is ${first.label === 'Add zone' ? 'in its add zone' : 'in its buy zone'}</h2>${objectSVG(first.t)}</div>
          <p>${first.text}</p>
          <dl><div><dt>Last</dt><dd>${num(first.price)}</dd></div><div><dt>Buy line</dt><dd>${num(first.lv.buyBelow)}</dd></div><div><dt>Break line</dt><dd>${num(first.lv.breakBelow)}</dd></div></dl>
          <button class="wc-open" type="button" data-open="${esc(first.t)}">Open the call</button>${waiting.length > 1 ? `<span class="wc-more">and ${waiting.length - 1} more in the zone</span>` : ''}</div></div>`
      : `<div class="wait-card"><h2>Nothing waits on you this week</h2><p>No open call is in its buy zone: ${waitN} waiting for their lines${frozenN ? `, ${frozenN} frozen under a break line` : ''}. The desk will say when one gets there.</p></div>`;
    const st = recordStats();
    const from = latest ? todayMYT : m.date, evs = [];
    (m.market.calendar || []).forEach(x => { if (!(x.ticker && isMine(m, x.ticker))) evs.push({ date: x.date, t: x.ticker, text: x.event }); });
    STAGE.forEach(c => { const t = c.a.test; if (t && t.by && !evs.some(u => u.t === c.t && u.date === t.by)) evs.push({ date: t.by, t: c.t, text: `${c.name}'s test: ${t.metric}` }); });
    evs.sort((p, q) => p.date.localeCompare(q.date));
    el.innerHTML = `<article class="dweek">
      <section class="dhero canvasbg" aria-labelledby="d-verdict"><div class="dwrap dhero-in">
        <div class="dhero-text">
          <p class="dateline">${K.issue ? 'Memo' : 'Issue'} of ${fmtDate(m.date)}, read from ${dShort(m.window.from)} to ${dShort(m.window.to)}${latest ? '' : ', a past issue'} ${issuePick('issue-pick')}</p>
          ${K.issue ? `<p class="i-super">Old format. The issue of ${fmtDate(K.issue.date)} replaced these memos; their calls and lines no longer stand. <button class="i-old" type="button" data-newissue>Back to the issue</button></p>` : ''}
          <h1 id="d-verdict"><span class="k">${wordsIn(hh.k, 'w')}</span> <span class="g">${esc(hh.g)}</span></h1>
          ${m.verdict ? `<p class="lede">${esc(m.headline)}</p>` : hh.rest ? `<p class="lede">${esc(hh.rest)}</p>` : ''}
          ${since.length ? `<ul class="since-d">${since.map(e => `<li><time>${dShort(e.date)}</time><b>${esc(shortT(e.ticker))}</b> ${esc(VER[e.verdict] || e.verdict)}: ${esc(e.headline)}</li>`).join('')}</ul>` : ''}
          <div class="actions">${first ? `<button class="btn" type="button" data-open="${esc(first.t)}">Open ${esc(first.name)}</button>` : `<a class="btn" href="#d-calls">See the calls</a>`}<a class="btn-2" href="#d-close">Read the other side</a></div>
        </div>
        ${roomHTML(VOICES, centre)}
      </div></section>

      <section class="dsec2" id="d-calls" aria-labelledby="d-calls-h"><div class="dwrap">
        <div class="sec-h"><h2 id="d-calls-h">${STAGE.length === 1 ? 'One call' : `${['No', 'One', 'Two', 'Three', 'Four', 'Five'][STAGE.length] || STAGE.length} calls`}, <span class="g">each against its own lines</span></h2><p>The analysts' cursors sit on the day and price where each one took a side. Point at one to read what they said and how it has gone since.</p></div>
        ${STAGE.length ? `<div class="dstage"><div class="sorter" id="dsorter" role="tablist" aria-label="Calls">${sorterHTML()}</div><div class="field" id="dfield"><article class="artifact" id="dart" role="tabpanel"></article></div></div>` : '<p class="muted">Nothing meets the bar this week.</p>'}
        ${watch.length ? `<div class="also-d"><h3>Also watching</h3>${watch.map(a => `<p><a href="#c/${encodeURIComponent(a.ticker)}">${esc(a.name.split(' (')[0])}</a> ${a.levels && a.levels.buyBelow != null ? `revisit at ${num(a.levels.buyBelow)} ${esc(a.levels.currency || '')}. ` : ''}${a.test ? `Back on the list only if ${esc(a.test.metric)}: ${esc(a.test.threshold)}.` : esc(a.invalidation)}</p>`).join('')}</div>` : ''}
      </div></section>

      <section class="dsec2" aria-labelledby="d-now-h"><div class="dwrap">
        <div class="sec-h"><h2 id="d-now-h">What changed, <span class="g">this week</span></h2><p>The picture the calls rest on, from the posts and the sources behind them.</p></div>
        <ol class="dnow">${m.picture.now.map(p => `<li>${lead(p)}</li>`).join('')}</ol>
      </div></section>

      <section class="dsec2 reveal" id="d-record" aria-labelledby="d-rec-h"><div class="dwrap">
        <div class="sec-h"><h2 id="d-rec-h">The record, <span class="g">losses included</span></h2><p>${honesty(st)}</p></div>
        ${st.n ? recordD(st.rows, (K.track || []), K.bench, [[`${st.ahead} of ${st.n}`, `calls ahead of ${esc(K.bench)} since they opened`], [sgn(st.avg), `points against ${esc(K.bench)}, the average across all ${st.n}`], st.labN ? [`${st.labPassed} of ${st.labN}`, 'timing setups passed the back-test'] : [`${st.rows.filter(r => r.closed).length}`, 'calls closed']]) : '<p class="muted">No calls yet.</p>'}
        <a class="a-more" href="#record">The full record, with the chart and every line the desk has drawn</a>
      </div></section>

      <section class="dsec2" aria-labelledby="d-cal-h"><div class="dwrap">
        <div class="sec-h"><h2 id="d-cal-h">The next two weeks</h2><p>The dates this issue is watching, from results to rulings, and the tests the calls have named.</p></div>
        ${calD(evs, from)}
        ${m.picture.next.length ? `<ul class="dnext">${m.picture.next.map(p => `<li>${lead(p)}</li>`).join('')}</ul>` : ''}
      </div></section>
      ${closeD(m.pushback, '<a class="a-more" href="#workings">The full memo, folded, in Workings</a>')}
      <footer class="dwrap dfoot">Research support, not advice. Prices from the Google Sheet at ${esc(fmtMYT(K.pricesAsOf))}; every other figure links to its source in the memo. The watchlist and its lines live in Signals; money lives only in your portfolio dashboard.</footer>
    </article>`;
    stageWire(); if (stageT) stagePick(stageT);
    arrive(el);
    el.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => stagePick(b.dataset.open, true)));
    const sel = $('#issue-pick');
    if (sel) sel.addEventListener('change', () => { deskIdx = +sel.value; renderWeekD(); window.scrollTo(0, 0); });
    el.querySelectorAll('[data-newissue]').forEach(b => b.addEventListener('click', () => { issueView = true; location.hash = 'week'; renderWeekD(); window.scrollTo(0, 0); }));
  }

  // ---------- the public issue: the same canvas, without anyone's lines or money ----------
  function renderPubWeekD() {
    const el = $('#week');
    const m = P.issues[Math.min(pubIdx, P.issues.length - 1)], latest = pubIdx === 0, mk = m.market || {}, st = pubStats();
    const publicIssueAge = Math.floor((Date.parse(todayMYT) - Date.parse(P.issues[0].date)) / 86400000);
    const publicIsStale = Number.isFinite(publicIssueAge) && publicIssueAge > 8;
    VOICES = m.voices || []; STAGE = [];
    const hh = heroHead(m.headline || 'This week on the AI supply chain.');
    const centre = `<div class="wait-card pub"><h2>${st.n ? `${st.ahead} of ${st.n} calls ahead of ${esc(P.bench)}` : 'No calls yet'}</h2>
      <p>${st.n ? `Every call the desk has made, marked against ${esc(P.bench)} from the day it opened, ${sgn(st.avg)} points on average. Losses stay on the board.` : 'The record starts with the first call.'}</p>
      <a class="wc-open" href="#d-record">See the record</a></div>`;
    const from = latest && !publicIsStale ? todayMYT : m.date;
    const evs = (mk.calendar || []).map(x => ({ date: x.date, t: x.ticker, text: x.event })).sort((p, q) => p.date.localeCompare(q.date));
    el.innerHTML = `<article class="dweek">
      <section class="dhero canvasbg" aria-labelledby="d-verdict"><div class="dwrap dhero-in">
        <div class="dhero-text">
          <p class="dateline">${publicIsStale || !latest ? 'Historical issue' : 'Issue'} of ${fmtDate(m.date)}${m.window ? `, read from ${dShort(m.window.from)} to ${dShort(m.window.to)}` : ''}${latest ? '' : ', a past issue'}</p>
          <p class="muted small">Latest public research · ${esc(fmtDate(P.issues[0].date))}. File refreshed ${esc(fmtMYT(P.built))}. ${publicIsStale ? 'Read the calls and calendar as historical research.' : ''}</p>
          <h1 id="d-verdict"><span class="k">${wordsIn(hh.k, 'w')}</span> <span class="g">${esc(hh.g)}</span></h1>
          ${hh.rest ? `<p class="lede">${esc(hh.rest)}</p>` : ''}
          <p class="lede sub">Analysts on X who follow the AI hardware chain, sceptics included, read and argued with every week. Every figure links to its source. Research, not advice.</p>
          <div class="actions"><a class="btn" href="#d-board">Bulls against bears</a><a class="btn-2" href="#d-close">Read the other side</a></div>
        </div>
        ${roomHTML(VOICES, centre)}
      </div></section>
      ${(m.now || []).length ? `<section class="dsec2" aria-labelledby="d-now-h"><div class="dwrap"><div class="sec-h"><h2 id="d-now-h">What changed, <span class="g">this week</span></h2><p>The picture, from the posts and the sources behind them.</p></div><ol class="dnow">${m.now.map(p => `<li>${lead(p)}</li>`).join('')}</ol></div></section>` : ''}
      <section class="dsec2" id="d-board" aria-labelledby="d-board-h"><div class="dwrap">
        <div class="sec-h"><h2 id="d-board-h">Bulls against bears</h2><p>Each name is a tug-of-war: bears pull left, bulls pull right. Open a row for every view; tap a dot for the post.</p></div>
        <div class="dboard">${pubBoard(m)}</div></div></section>
      ${(mk.summary || []).length ? `<section class="dsec2" aria-labelledby="d-mk-h"><div class="dwrap"><div class="sec-h"><h2 id="d-mk-h">Market wrap</h2><p>The week's tape, in the analysts' terms.</p></div><div class="dnow plain">${paras(mk.summary)}</div>
        ${(mk.movers || []).length ? `<div class="movers-d">${mk.movers.map(x => `<div><b>${esc(shortT(x.ticker))}</b><span class="v ${x.chg1w >= 0 ? 'up' : 'dn'}">${x.chg1w == null ? '—' : (x.chg1w >= 0 ? '+' : '−') + Math.abs(x.chg1w).toFixed(1) + '%'}</span><p>${esc(x.why || '')}</p></div>`).join('')}</div>` : ''}</div></section>` : ''}
      <section class="dsec2 reveal" id="d-record" aria-labelledby="d-rec-h"><div class="dwrap">
        <div class="sec-h"><h2 id="d-rec-h">The record, <span class="g">losses included</span></h2><p>Every call the desk has made, marked against ${esc(P.bench)} from the day it opened. Nothing is edited after the fact.</p></div>
        ${st.n ? recordD(st.rows, (P.analysts || []), P.bench, [[`${st.ahead} of ${st.n}`, `calls ahead of ${esc(P.bench)} since they opened`], [sgn(st.avg), `points against ${esc(P.bench)}, the average`], [`${st.rows.filter(r => r.closed).length}`, 'calls closed']]) : '<p class="muted">No calls yet.</p>'}
      </div></section>
      <section class="dsec2" aria-labelledby="d-cal-h"><div class="dwrap">
        <div class="sec-h"><h2 id="d-cal-h">The next two weeks</h2><p>The dates this issue is watching.</p></div>
        ${calD(evs, from)}
        ${(m.next || []).length ? `<ul class="dnext">${m.next.map(p => `<li>${lead(p)}</li>`).join('')}</ul>` : ''}
      </div></section>
      ${closeD(m.pushback)}
      <footer class="dwrap dfoot">Research support, not advice. Prices from a dated sheet snapshot${P.pricesAsOf ? ` at ${esc(fmtMYT(P.pricesAsOf))}` : ''}; every other figure links to its source.</footer>
    </article>`;
    arrive(el);
  }

  // ---------- drawer ----------
  // Everything the desk knows about one ticker: call, zones on a price chart, live stances, event verdicts.
  function deskBlock(t) {
    if (!K || !K.memos || !K.memos.length) return '';
    const m = K.memos[0];
    const idea = K.issue?.ideas?.find(x => x.ticker === t);
    const a = !K.issue && m.accumulate.find(x => x.ticker === t);
    const lv = !idea && (LV[t] || (a && a.levels && Object.assign({ action: a.action }, a.levels)));
    const calls = K.calls.filter(c => c.ticker === t);
    const open = calls.find(c => !c.closed);
    const evs = (K.events || []).filter(e => e.ticker === t).slice(0, 6);
    const views = (K.track || []).flatMap(x => x.rows).filter(r => r.ticker === t && !r.ended).sort((p, q) => q.lastSeen.localeCompare(p.lastSeen));
    const b = !K.issue && m.board.find(x => x.ticker === t);
    if (!idea && !a && !lv && !calls.length && !evs.length && !views.length && !b) return '';
    const VER = { confirms: 'confirms', mixed: 'mixed', breaks: 'breaks' };
    const hasHist = (HIST[t] || []).length > 4;
    return `<section class="desk-block">
      <div class="db-head"><h4>On the desk</h4>${idea ? `<b>${esc(VERB[idea.verdict])} · ${fmtDate(K.issue.date)}</b>` : a ? `<span class="pill act-${esc(a.action)}">${esc(a.action === 'track' ? 'watchlist' : a.action)}</span><span class="conf">${esc(a.confidence)} confidence · memo ${fmtDate(m.date)}</span>` : '<span class="conf">not on the latest list</span>'}</div>
      ${idea ? `<p class="thesis">${esc(idea.plain)} <a href="#week/ideas/${encodeURIComponent(t)}">Review this call →</a></p>` : a ? `<p class="thesis">${esc(a.thesis)}</p>` : ''}
      ${lv ? (hasHist ? ladder(t, lv, lv.action || (a && a.action), { w: 520, h: 200, days: 190, labels: true, call: open }) : ladder(t, lv, lv.action || (a && a.action))) : ''}
      ${taBlock(t, true)}
      ${calls.map(c => `<p class="db-call">Call opened ${fmtDate(c.opened)} at ${num(c.refAdj || c.refPrice)}${c.refAdj ? '<sup title="adjusted for a share split">s</sup>' : ''} ${esc(c.currency || '')}${c.closed ? `, closed ${fmtDate(c.closed.date)} at ${num(c.closed.price)}` : `, now ${num(c.lastPrice)}`} · ${pct(c.ret)} vs ${esc(K.bench)} ${pct(c.benchRet)}</p>`).join('')}
      ${a && a.test ? `<p class="db-call"><b>${a.action === 'watch' ? 'Re-entry test' : 'What decides it'}:</b> ${esc(a.test.metric)}: ${esc(a.test.threshold)} ${link(a.test.source, a.test.sourceName)}</p>` : ''}
      ${b ? `<div class="watch"><b>Desk read.</b> ${esc(b.read)}</div>` : ''}
      ${views.length ? `<div class="block"><h4>Analysts' live stances (${views.length})</h4><ul class="devlist">${views.map(r => `<li><a class="st ${esc(r.stance)}" href="${esc(r.url)}" target="_blank" rel="noopener">${STANCE[r.stance]}</a> <span class="who">@${esc(r.handle)}</span> ${esc(r.note)} <span class="muted small">since ${fmtDate(r.since)}${r.edge != null && r.stance !== 'mixed' ? ` · edge ${pct(r.edge)}` : ''}</span></li>`).join('')}</ul></div>` : ''}
      ${evs.length ? `<div class="block"><h4>Event updates</h4><ul class="devlist">${evs.map(e => `<li><time>${fmtDate(e.date)}</time><span class="pill ver-${esc(e.verdict)}">${VER[e.verdict]}</span> ${esc(e.headline)}</li>`).join('')}</ul></div>` : ''}
    </section>`;
  }
  function openDeskOnly(t) {
    $('#drawer').innerHTML = `
      <div class="drawer-head" style="--stage: var(--muted)">
        <div><div class="t">${esc(t)} · desk only</div><h2>${esc(nameOf(t))}</h2>
          <div class="sub">Not in the guide: it sits on the desk's list but on no constraint layer.</div></div>
        <button class="close" aria-label="Close">×</button>
      </div>${deskBlock(t) || '<p class="muted">Nothing on the desk for this ticker.</p>'}`;
    $('#drawer').hidden = false; $('#backdrop').hidden = false;
    $('#drawer').scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }
  function openCompany(t) {
    const c = byTicker[t]; if (!c) { openDeskOnly(t); return; }
    const l = byLayer[c.layer] || {};
    const narrs = D.narratives.filter(n => n.companies.includes(t));
    const dl = devsFor(t);
    $('#drawer').innerHTML = `
      <div class="drawer-head" style="--stage: var(--${esc(l.stage || 'supply')})">
        <div><div class="t">${c.listed === false ? 'PRIVATE' : esc(c.ticker)} · ${esc(c.hq)}</div><h2>${esc(c.name)}</h2>
          <div class="sub"><a href="#map" data-layer="${esc(l.id)}">${esc(l.name)}</a></div></div>
        <button class="close" aria-label="Close">×</button>
      </div>
      <div class="dr-art st-${esc(l.stage || 'supply')}">${layerArt(l.id || c.layer)}<span>${esc(l.name || '')}</span></div>
      <p class="what">${esc(c.what)}</p>
      <p class="role">${esc(c.role)}</p>
      ${deskBlock(t) || pubBlock(t)}
      <div class="two">
        <div class="case"><h4>Bull</h4><p>${esc(c.bull)}</p></div>
        <div class="counter"><h4>Bear</h4><p>${esc(c.bear)}</p></div>
      </div>
      <div class="watch"><b>What would change the picture.</b> ${esc(c.watch)}</div>
      <div class="block"><h4>Sourced facts</h4>
        <ul class="facts">${c.facts.map(f => `<li><span class="asof">${esc(fmtDate(f.asOf))}</span>${esc(f.text)}<a href="${esc(f.source)}" target="_blank" rel="noopener">${esc(host(f.source))} ↗</a></li>`).join('') || '<li class="muted">No sourced facts logged yet. The dossier above is context, not evidence.</li>'}</ul></div>
      <div class="block"><h4>Narratives</h4><div class="narrlinks">${narrs.map(n => `<a href="#n/${esc(n.id)}">${esc(n.title)}</a>`).join('') || '<span class="muted">None.</span>'}</div></div>
      <div class="block"><h4>Developments (${dl.length})</h4>
        <ul class="devlist">${dl.slice(0, 12).map(d => `<li><time>${fmtDate(d.date)}</time>${esc(d.title)} <a href="${esc(d.source)}" target="_blank" rel="noopener">↗</a></li>`).join('') || '<li class="muted">None logged.</li>'}</ul>
        ${dl.length > 12 ? `<p style="margin-top:8px"><a href="#timeline" data-q="${esc(t)}">All ${dl.length} →</a></p>` : ''}</div>`;
    $('#drawer').hidden = false; $('#backdrop').hidden = false;
    $('#drawer').scrollTop = 0;
    document.body.style.overflow = 'hidden';
  }
  function closeDrawer(silent) {
    $('#drawer').hidden = true; $('#backdrop').hidden = true;
    document.body.style.overflow = '';
    if (!silent && location.hash.startsWith('#c/')) history.replaceState(null, '', returnHash || '#' + view);
  }

  // ---------- routing ----------
  // Desk views need desk.js (private). The public site has the guide plus, from desk-public.js,
  // a public This week and Record; Signals and Workings never appear there.
  const HAS_DESK = !!(K && K.memos && K.memos.length), HAS_PUB = !!P;
  const DESK_VIEWS = ['week', 'record', 'signals', 'workings'], GUIDE_VIEWS = ['map', 'narratives', 'timeline'];
  const PUB_VIEWS = ['week', 'record'];
  const canShow = v => !DESK_VIEWS.includes(v) || HAS_DESK || (HAS_PUB && PUB_VIEWS.includes(v));
  const HOME = HAS_DESK || HAS_PUB ? 'week' : 'map';
  let view = HOME;
  function showView(v) {
    if (!canShow(v)) v = 'map';
    if (v !== view) window.scrollTo(0, 0);
    view = v; document.body.dataset.view = v;
    DESK_VIEWS.concat(GUIDE_VIEWS).forEach(id => { $('#view-' + id).hidden = id !== v; });
    const guide = GUIDE_VIEWS.includes(v);
    if (HAS_DESK && K.issue) {
      const [,section,date] = location.hash.split('/');
      const context = v === 'week' && (section === 'weekly' ? date || K.issueHistory?.filter(x => x.kind === 'weekly').at(-1)?.date : section === 'issue' && date);
      $('.tabs a[data-view="workings"]').href = context && K.issueHistory?.some(x => x.date === context) ? '#workings/' + context : '#workings';
    }
    document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.view === v || (guide && a.dataset.view === 'map')));
    $('#guide-nav').hidden = !guide;
    document.querySelectorAll('#guide-nav a').forEach(a => a.classList.toggle('on', a.dataset.view === v));
    $('#meta').hidden = !guide;
    $('#nb-title').textContent = TITLE[v] || '';
    render();
  }
  function render() {
    const q = $('#q').value.trim();
    if (view !== 'week') pathObserver?.disconnect();
    if (view === 'week') HAS_DESK ? renderWeekD() : renderPubWeekD();
    else if (view === 'record') HAS_DESK ? renderRecord() : renderPubRecord();
    else if (view === 'signals') renderSignals();
    else if (view === 'workings') renderDesk();
    else if (view === 'map') renderMap(q);
    else if (view === 'narratives') renderNarratives(pendingNarr);
    else renderTimeline(q);
    railToc(); onScrollProgress(); renderTool();
    if (view === 'map' && pendingLayer) { const id = pendingLayer; pendingLayer = ''; setTimeout(() => toLayer(id), 0); }
  }
  let pendingNarr = '', returnHash = '';
  function route() {
    const h = location.hash.replace(/^#/, '');
    if (h.startsWith('c/')) { if ($('#view-' + view).hidden) showView(view); openCompany(decodeURIComponent(h.slice(2))); return; }
    closeDrawer(true);
    returnHash = location.hash;
    if (HAS_DESK && K.issue && (h.startsWith('week/') || h === 'week')) {
      issueView = true;
      showView('week');
      window.scrollTo(0, 0);
      return;
    }
    if (HAS_DESK && h.startsWith('workings/')) { showView('workings'); window.scrollTo(0, 0); return; }
    if (HAS_DESK && h === 'signals/hunter') {
      hunterFilter = 'all';
      showView('signals');
      $('#sg-hunter')?.scrollIntoView({block:'start'});
      return;
    }
    if (h.startsWith('n/')) { pendingNarr = decodeURIComponent(h.slice(2)); showView('narratives'); pendingNarr = ''; const el = $('#narr-' + CSS.escape(h.slice(2))); if (el) el.scrollIntoView({ block: 'start' }); return; }
    if (h.startsWith('timeline')) { tlNarr = h.includes('/') ? decodeURIComponent(h.split('/')[1]) : ''; showView('timeline'); return; }
    if (h === 'narratives') { showView('narratives'); return; }
    if (h === 'map') { mmSel = null; showView('map'); return; }
    if (h.startsWith('map/')) { pendingLayer = decodeURIComponent(h.slice(4)); showView('map'); return; }
    if (h === 'book') { history.replaceState(null, '', '#signals'); showView('signals'); return; }   // My book became Signals on 5 Dec 2026
    if (DESK_VIEWS.includes(h)) { showView(h); return; }
    showView(HOME);   // '', '#desk' (old links) and anything unknown
  }

  function jumpDev(k) {
    if (view !== 'timeline') { tlNarr = ''; location.hash = 'timeline'; setTimeout(() => jumpDev(k), 80); return; }   // from What's new
    let el = document.getElementById('dev-' + k);
    if (!el) { tlNarr = ''; renderTimeline($('#q').value.trim()); el = document.getElementById('dev-' + k); }
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: REDUCED ? 'auto' : 'smooth' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  }
  // ---------- events ----------
  document.addEventListener('click', e => {
    const read = e.target.closest('#desk-reader [data-path]');
    if (read) {
      const focus = read.dataset.path;
      location.hash = focus;
      requestAnimationFrame(() => {
        const target = [...document.querySelectorAll('#desk-reader [data-path]')].find(n => n.dataset.path === focus && n.offsetWidth);
        target?.focus({preventScroll:true});
      });
      return;
    }
    const nc = e.target.closest('[data-narr]');
    if (nc) { const el = document.getElementById('narr-' + nc.dataset.narr); if (el) { el.open = true; el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } return; }
    const dd = e.target.closest('[data-dev]');
    if (dd) { jumpDev(dd.dataset.dev); return; }
    const dm = e.target.closest('[data-memo]');
    if (dm) {   // a past memo: Record and Workings land on the Old memos heading in Workings
      deskIdx = +dm.dataset.memo; const toOld = view === 'record' || view === 'workings'; oldPending = toOld;
      if (view === 'record') location.hash = 'workings'; else render(); if (!toOld) window.scrollTo(0, 0); return;
    }
    const shk = e.target.closest('[data-shock]');
    if (shk) { stressId = shk.dataset.shock; const y = window.scrollY; renderDesk(); $('#d-stress').classList.add('open'); window.scrollTo(0, y); return; }
    const lb = e.target.closest('[data-lens]');
    if (lb) { lens = lb.dataset.lens; try { localStorage.setItem('aie-lens', lens); } catch (err) { /* not remembered */ } render(); return; }
    const cell = e.target.closest('.cell[data-layer], .fnode[data-layer], button[data-layer]');
    if (cell) { toLayer(cell.dataset.layer, cell.classList.contains('mm-layer')); return; }
    const fh = e.target.closest('.fold > h2, .fold > .cp-title');
    if (fh && !e.target.closest('button')) { const f = fh.parentElement; f.classList.toggle('open'); const h2 = f.querySelector('h2'); if (h2) h2.setAttribute('aria-expanded', f.classList.contains('open')); return; }
    const jump = e.target.closest('[data-jump]');
    if (jump) { const el = document.getElementById(jump.dataset.jump); if (el) { if (el.tagName === 'DETAILS') el.open = true; el.classList.add('open'); el.querySelectorAll('.fold').forEach(f => f.classList.add('open')); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } return; }
    const chipEl = e.target.closest('.chip, .ch-name, .co-row');
    if (chipEl) { location.hash = 'c/' + encodeURIComponent(chipEl.dataset.t); return; }
    const tag = e.target.closest('[data-n]');
    if (tag) { tlNarr = tag.dataset.n; if (view !== 'timeline') location.hash = 'timeline' + (tlNarr ? '/' + tlNarr : ''); else { history.replaceState(null, '', '#timeline' + (tlNarr ? '/' + tlNarr : '')); render(); } return; }
    if (e.target.closest('.close') || e.target === $('#backdrop')) { closeDrawer(); return; }
    const ql = e.target.closest('a[data-q]');
    if (ql) { $('#q').value = ql.dataset.q; }
    const ll = e.target.closest('a[data-layer]');
    if (ll) { e.preventDefault(); closeDrawer(true); toLayer(ll.dataset.layer); }
  });
  function flowCap(e) {
    const n = e.target.closest && e.target.closest('.fnode'), cap = $('#flow-cap'); if (!cap || !n) return;
    const l = D.layers.find(x => x.id === n.dataset.layer); if (!l) return;
    cap.innerHTML = `<b>${esc(l.name)}.</b> ${esc(l.constraint)}`;
  }
  document.addEventListener('mouseover', flowCap);
  document.addEventListener('focusin', flowCap);
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('fnode')) { const el = $('#layer-' + CSS.escape(e.target.dataset.layer)); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    if (e.key === 'Escape' && !$('#drawer').hidden) closeDrawer();
    else if (e.key === 'Escape' && view === 'map' && mmSel) { mmSel = null; mmPanel(); history.replaceState(null, '', '#map'); }
    if (e.key === '/' && document.activeElement !== $('#q')) { e.preventDefault(); $('#q').focus(); }
  });
  $('#q').addEventListener('input', () => { if (view !== 'map' && view !== 'timeline') showView('map'); else render(); });
  $('#q').addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    const q = $('#q').value.trim(); if (!q) return;
    const hits = D.companies.filter(c => matches(c, q));
    const exact = hits.find(c => c.ticker.toLowerCase() === q.toLowerCase());
    if (exact || hits.length === 1) location.hash = 'c/' + encodeURIComponent((exact || hits[0]).ticker);
  });
  window.addEventListener('hashchange', route);
  document.addEventListener('pointermove', onChartMove);
  document.addEventListener('pointerdown', onChartMove);
  document.addEventListener('click', onRange, true);
  // Charts redraw at their real width whenever the page, a section or the window changes size.
  new MutationObserver(ms => { if (ms.some(m => !(m.target.closest && m.target.closest('#tip')))) queueFit(); }).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', queueFit);
  document.addEventListener('toggle', queueFit, true);
  window.addEventListener('scroll', () => { $('#tip').hidden = true; }, { passive: true });
  const setHdr = () => document.documentElement.style.setProperty('--hdr', $('.top').offsetHeight + 'px');
  window.addEventListener('resize', setHdr); setHdr();

  // ---------- the shell: rail (pages, issue index, the chain), command bar, keys, progress ----------
  function issueTickers() {
    if (HAS_DESK && K.issue) return K.issue.ideas.map(i => i.ticker);
    if (HAS_DESK) { const m = K.memos[0]; return m.accumulate.filter(a => a.action !== 'track').map(a => a.ticker); }
    if (HAS_PUB) return P.issues[0].board.map(b => b.ticker);
    return [];
  }
  function railChain() {
    const inIssue = {}; issueTickers().forEach(t => { const c = byTicker[t]; if (c) inIssue[c.layer] = (inIssue[c.layer] || 0) + 1; });
    const NAME = { demand: 'Demand', compute: 'Compute', supply: 'Supply' };
    $('#rail-chain').innerHTML = `<p class="rail-h">The chain</p>${['demand', 'compute', 'supply'].map(st => `<div class="rc-stage" data-stage="${st}"><span class="rc-st"><i></i>${NAME[st]}</span>
      ${D.layers.filter(l => l.stage === st).map(l => `<button class="rc-l" data-rail-layer="${esc(l.id)}" title="${esc(l.constraint)}"><span>${esc(l.name)}</span>${inIssue[l.id] ? `<b title="${inIssue[l.id]} name${inIssue[l.id] === 1 ? '' : 's'} in this week's note">${inIssue[l.id]}</b>` : ''}</button>`).join('')}</div>`).join('')}`;
  }
  let tocIO = null;
  function railToc() {
    const box = $('#rail-toc'), root = $('#view-' + view);
    if (tocIO) { tocIO.disconnect(); tocIO = null; }
    const secs = root ? [...root.querySelectorAll('.isec, .dsec')].filter(s => s.querySelector(':scope > h2')) : [];
    if (secs.length < 3 || GUIDE_VIEWS.includes(view)) { box.hidden = true; return; }
    secs.forEach((s, i) => { if (!s.id) s.id = 'sec-' + view + '-' + i; });
    box.hidden = false;
    box.innerHTML = `<p class="rail-h">${view === 'week' ? 'This issue' : 'This page'}</p>${secs.map((s, i) => `<button class="rt" data-jump="${s.id}"><span>${String(i + 1).padStart(2, '0')}</span>${esc(s.querySelector(':scope > h2').textContent.replace(/^\s*\d+\s*/, ''))}</button>`).join('')}`;
    if (!('IntersectionObserver' in window)) return;
    tocIO = new IntersectionObserver(es => es.forEach(e => {
      if (!e.isIntersecting) return;
      box.querySelectorAll('.rt').forEach(b => b.classList.toggle('on', b.dataset.jump === e.target.id));
    }), { rootMargin: '-35% 0px -60% 0px' });
    secs.forEach(s => tocIO.observe(s));
  }
  let pendingLayer = '';
  // Open a layer in the map's panel (from the map, the rail, a company dossier or a #map/<layer> link).
  // A second click on the open layer closes it.
  function toLayer(id, toggle) {
    if (!byLayer[id]) return;
    if (view !== 'map') { location.hash = 'map/' + encodeURIComponent(id); return; }
    const same = mmSel && mmSel.kind === 'layer' && mmSel.id === id;
    mmSel = toggle && same ? null : { kind: 'layer', id };
    mmPanel();
    history.replaceState(null, '', '#map' + (mmSel ? '/' + encodeURIComponent(id) : ''));
    const el = document.querySelector(`.mm-layer[data-layer="${CSS.escape(id)}"]`);
    if (mmSel && el) { const r = el.getBoundingClientRect(); if (r.top < 150 || r.bottom > innerHeight - 20) el.scrollIntoView({ block: 'center', behavior: REDUCED ? 'auto' : 'smooth' }); }
  }
  // Storyline chips light the map and open the storyline in the panel; the panel's close returns to the overview.
  document.addEventListener('click', e => {
    const lt = e.target.closest('[data-lite]');
    if (lt) {
      mmLight(lt.dataset.lite);
      mmSel = mmLit ? { kind: 'narr', id: mmLit } : (mmSel && mmSel.kind === 'narr' ? null : mmSel);
      mmPanel(); mmWires();
      if (mmSel && mmSel.kind === 'narr') history.replaceState(null, '', '#map');
      return;
    }
    if (e.target.closest('[data-mmclose]')) { if (mmSel && mmSel.kind === 'narr') mmLight('', true); mmSel = null; mmPanel(); history.replaceState(null, '', '#map'); }
  });
  // reading progress under the top bar
  const prog = $('#progress i');
  function onScrollProgress() { const h = document.documentElement.scrollHeight - innerHeight; prog.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`; }
  window.addEventListener('scroll', onScrollProgress, { passive: true });

  // command bar
  let cmdItems = null, cmdSel = 0, cmdShown = [];
  function cmdIndex() {
    if (cmdItems) return cmdItems;
    const it = [];
    [['week', 'This week'], ['record', 'The record'], ['signals', 'Signals'], ['workings', 'Workings'], ['map', 'Guide: the map'], ['narratives', 'Guide: storylines'], ['timeline', 'Guide: timeline']]
      .filter(([v]) => canShow(v)).forEach(([v, l]) => it.push({ label: l, kind: 'Page', key: l.toLowerCase(), go: () => { location.hash = v; } }));
    if (HAS_DESK && K.issue) {
      [['analysts','Daily analyst updates'], ['weekly','Weekly review'], ['ideas','Trade ideas'], ['robotics','Robotics demand'], ['alerts','Telegram alert history']].forEach(([page,label]) =>
        it.push({label,kind:'Page',key:label.toLowerCase(),go:() => { location.hash = 'week/' + page; }}));
      (K.issueHistory || []).slice().reverse().forEach(x => it.push({label:fmtDate(x.date),sub:x.headline,kind:'Issue',
        key:('issue '+x.kind+' '+x.date+' '+fmtDate(x.date)).toLowerCase(),go:() => { location.hash = 'week/issue/' + x.date; }}));
    }
    if (HAS_PUB) P.issues.forEach((x, i) => it.push({ label: `Weekly note, ${fmtDate(x.date)}`, sub: x.headline || '', kind: 'Issue', key: ('note issue week ' + x.date + ' ' + fmtDate(x.date) + ' ' + (x.headline || '')).toLowerCase(), go: () => { pubIdx = i; if (view === 'week') { render(); railToc(); window.scrollTo(0, 0); } else location.hash = 'week'; } }));
    D.companies.forEach(c => it.push({ label: c.listed === false ? c.name : `${c.ticker} · ${c.name}`, sub: (byLayer[c.layer] || {}).name, kind: 'Company', key: (c.ticker + ' ' + c.name).toLowerCase(), tk: c.ticker.toLowerCase(), nm: c.name.toLowerCase(), go: () => { location.hash = 'c/' + encodeURIComponent(c.ticker); } }));
    D.narratives.forEach(nr => it.push({ label: nr.title, sub: nr.status, kind: 'Storyline', key: (nr.title + ' ' + nr.summary).toLowerCase(), go: () => { location.hash = 'n/' + encodeURIComponent(nr.id); } }));
    devs.forEach((d, i) => it.push({ label: d.title, sub: fmtDate(d.date), kind: 'Development', key: (d.title + ' ' + d.date + ' ' + fmtDate(d.date) + ' ' + d.companies.join(' ')).toLowerCase(), go: () => jumpDev(i) }));
    return (cmdItems = it);
  }
  function cmdRender() {
    const q = $('#cmd-q').value.trim().toLowerCase(), all = cmdIndex();
    if (!q) cmdShown = all.filter(x => x.kind === 'Page' || x.kind === 'Issue').slice(0, 6).concat(all.filter(x => x.kind === 'Development').slice(0, 5));
    else {
      const words = q.split(/\s+/);
      cmdShown = all.map(x => {
        if (!words.every(w => x.key.includes(w))) return null;
        let s = 0; if (x.tk === q) s += 100; else if (x.tk && x.tk.startsWith(q)) s += 60;
        if (x.nm && x.nm.startsWith(q)) s += 70; if (x.key.startsWith(q)) s += 30; if (x.kind === 'Page') s += 20; if (x.kind === 'Company') s += 10;
        return { x, s };
      }).filter(Boolean).sort((a, b) => b.s - a.s).slice(0, 12).map(o => o.x);
    }
    cmdSel = Math.min(cmdSel, Math.max(0, cmdShown.length - 1));
    $('#cmd-list').innerHTML = cmdShown.map((x, i) => `<li role="option" data-ci="${i}" class="${i === cmdSel ? 'on' : ''}" aria-selected="${i === cmdSel}"><span class="ci-k">${x.kind}</span><span class="ci-l">${esc(x.label)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span><span class="ci-go">↵</span></li>`).join('') || '<li class="ci-none">Nothing matches. Try a ticker (MU), a company or a month (Nov).</li>';
  }
  function cmdOpen() { $('#cmd').hidden = false; $('#cmd-q').value = ''; cmdSel = 0; cmdRender(); setTimeout(() => $('#cmd-q').focus(), 0); document.body.classList.add('cmd-on'); }
  function cmdClose() { $('#cmd').hidden = true; document.body.classList.remove('cmd-on'); }
  function cmdGo(i) { const x = cmdShown[i]; if (!x) return; cmdClose(); closeDrawer(true); x.go(); }
  $('#cmd-q').addEventListener('input', () => { cmdSel = 0; cmdRender(); });
  $('#cmd-q').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); cmdSel = Math.min(cmdShown.length - 1, cmdSel + 1); cmdRender(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cmdSel = Math.max(0, cmdSel - 1); cmdRender(); }
    else if (e.key === 'Enter') { e.preventDefault(); cmdGo(cmdSel); }
    else if (e.key === 'Escape') { e.preventDefault(); cmdClose(); }
  });
  $('#cmd').addEventListener('click', e => { const li = e.target.closest('[data-ci]'); if (li) cmdGo(+li.dataset.ci); else if (e.target === $('#cmd')) cmdClose(); });
  $('#cmd-open').addEventListener('click', cmdOpen);
  $('#q').addEventListener('focus', () => { $('#q').blur(); cmdOpen(); });
  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#cmd').hidden ? cmdOpen() : cmdClose(); return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey || !$('#cmd').hidden) return;
    const tab = { 1: 'week', 2: 'record', 3: 'signals', 4: 'workings', 5: 'map' }[e.key];
    if (tab && canShow(tab)) { location.hash = tab; }
  }, true);
  // the rail's chain, the issue index jumps, the reading mode, the week strip
  document.addEventListener('click', e => {
    const j = e.target.closest('a[data-jump]'); if (j) e.preventDefault();
    const rl = e.target.closest('[data-rail-layer]');
    if (rl) { const id = rl.dataset.railLayer; if (view !== 'map') { pendingLayer = id; location.hash = 'map'; } else toLayer(id); return; }
    const md = e.target.closest('[data-mode]');
    if (md) { mode = md.dataset.mode; try { localStorage.setItem('aie-mode', mode); } catch (err) { /* not kept */ } const is = $('.issue'); if (is) is.classList.toggle('skim', mode === 'skim'); document.querySelectorAll('[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-pressed', b.dataset.mode === mode); }); return; }
    const wk = e.target.closest('[data-issue]');
    if (wk) { pubIdx = +wk.dataset.issue; renderPubWeekD(); railToc(); window.scrollTo(0, 0); }
  }, true);

  // the floating toolbar: Brief / Full, the week stepper, Jump, back to top
  function renderTool() {
    const t = $('#tool'), wk = view === 'week' && (HAS_PUB || HAS_DESK);
    const step = view === 'week' && HAS_PUB && P.issues.length > 1
      ? `<span class="tb-sep"></span><button class="tb-b" data-step="1" ${pubIdx >= P.issues.length - 1 ? 'disabled' : ''} aria-label="Older issue">‹</button><span class="tb-date">${fmtDate(P.issues[pubIdx].date).replace(/ \d{4}$/, '')}${pubIdx === 0 ? '<small>latest</small>' : ''}</span><button class="tb-b" data-step="-1" ${pubIdx === 0 ? 'disabled' : ''} aria-label="Newer issue">›</button>` : '';
    t.innerHTML = `${wk ? `<div class="tb-seg" role="group" aria-label="Reading mode"><button data-mode="skim" class="${mode === 'skim' ? 'on' : ''}" aria-pressed="${mode === 'skim'}">Brief</button><button data-mode="read" class="${mode === 'read' ? 'on' : ''}" aria-pressed="${mode === 'read'}">Full</button></div>` : ''}${step}
      ${wk ? '<span class="tb-sep"></span>' : ''}<button class="tb-b tb-jump" data-cmd>Jump <kbd>⌘K</kbd></button><button class="tb-b" data-top aria-label="Back to top">↑</button>`;
    t.hidden = false;
  }
  try { if (localStorage.getItem('aie-layers') === 'closed') $('#rail').classList.add('closed'); } catch (e) { /* open */ }
  $('#ly-toggle').addEventListener('click', () => { const c = $('#rail').classList.toggle('closed'); $('#ly-toggle').setAttribute('aria-expanded', !c); try { localStorage.setItem('aie-layers', c ? 'closed' : 'open'); } catch (e) { /* not kept */ } });
  document.addEventListener('click', e => {
    const s = e.target.closest('[data-step]');
    if (s && !s.disabled) { pubIdx = Math.max(0, Math.min(P.issues.length - 1, pubIdx + (+s.dataset.step))); render(); window.scrollTo(0, 0); return; }
    if (e.target.closest('[data-cmd]')) { cmdOpen(); return; }
    if (e.target.closest('[data-top]')) { window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' }); }
  });

  // ---------- boot ----------
  $('#meta').textContent = `${D.companies.length} companies · ${D.layers.length} layers · ${D.narratives.length} narratives · ${D.developments.length} dated developments · updated ${fmtDate(D.meta.updated)}${K && K.pricesAsOf ? ` · desk prices ${fmtMYT(K.pricesAsOf)}` : ''}`;
  $('#foot').textContent = D.meta.disclaimer;
  // With desk.js present this is the private desk; without it, the public guide.
  document.title = HAS_DESK ? 'AI Supply Desk' : D.meta.title;
  $('.brand b').textContent = HAS_DESK ? 'AI Supply Desk' : D.meta.title;
  $('.brand').setAttribute('href', '#' + HOME);
  document.querySelectorAll('.desk-tab').forEach(a => { a.hidden = !canShow(a.dataset.view); });
  // Day by default since design D (1 Dec 2026); night for dark rooms, remembered per browser.
  const themeBtn = $('#theme');
  const SUN = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';
  const MOON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/></svg>';
  function setThemeLabel() {
    const dark = document.documentElement.dataset.theme === 'dark';
    themeBtn.innerHTML = (dark ? SUN : MOON) + `<span>${dark ? 'Day' : 'Night'}</span>`;
    themeBtn.setAttribute('aria-label', dark ? 'Switch to day' : 'Switch to night'); themeBtn.setAttribute('aria-pressed', dark);
    const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = dark ? '#1b1a18' : '#f4efe6';
  }
  themeBtn.addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('aie-look', dark ? 'dark' : 'light'); } catch (e) { /* not remembered */ }
    setThemeLabel();
  });
  // phones: the large title gives way to a compact one in the top bar once it scrolls away
  const TITLE = { week: 'This week', record: 'Record', signals: 'Signals', workings: 'Workings', map: 'The chain', narratives: 'Storylines', timeline: 'Timeline' };
  const onScrolled = () => document.body.classList.toggle('scrolled', scrollY > 64);
  window.addEventListener('scroll', onScrolled, { passive: true });
  // phones: the company sheet slides down to close
  (() => {
    const dr = $('#drawer'); let y0 = null, dy = 0;
    dr.addEventListener('touchstart', e => { y0 = dr.scrollTop <= 0 && matchMedia('(max-width: 1023px)').matches ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    dr.addEventListener('touchmove', e => { if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy > 0) dr.style.transform = `translateY(${dy}px)`; }, { passive: true });
    dr.addEventListener('touchend', () => { if (y0 == null) return; dr.style.transform = ''; if (dy > 110) closeDrawer(); y0 = null; });
  })();
  setThemeLabel();
  railChain();
  route();
})();
