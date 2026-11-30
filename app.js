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
    return `${+m[3]} ${MONTHS[+m[2] - 1]} ${m[1]}`;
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
  // plain: the guide · desk: what the desk holds or watches · mood: analysts' live stances · news: logged developments
  const LENSES = {
    plain: { label: 'Plain', note: 'The chain as the guide describes it.' },
    desk: { label: 'My book', note: 'Names on the latest memo: green ring = accumulate call, blue = holding, dashed = watch. Shows where the book is concentrated.' },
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
      DESK.memos[0].accumulate.forEach(a => { act[a.ticker] = a.action; });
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
  const ACT_SHORT = { accumulate: 'call', holding: 'holding', watch: 'watch', trim: 'trim', avoid: 'avoid' };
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
      const n = { accumulate: 0, holding: 0, watch: 0 }; ts.forEach(t => { if (n[L.act[t]] != null) n[L.act[t]]++; });
      const parts = [n.accumulate && `${n.accumulate} call${n.accumulate > 1 ? 's' : ''}`, n.holding && `${n.holding} holding${n.holding > 1 ? 's' : ''}`, n.watch && `${n.watch} watch`].filter(Boolean);
      return { v: n.accumulate + n.holding, text: parts.join(' · ') || 'nothing on the book' };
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
    power: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>'
  };
  const icon = (id, size) => `<svg class="ico" width="${size || 20}" height="${size || 20}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[id] || ''}</svg>`;
  const FLOW_NODES = {
    demand: [100, 110, 'Labs & hyperscalers'], neoclouds: [100, 250, 'Neoclouds'],
    accelerators: [380, 70, 'Accelerators'], systems: [380, 180, 'Systems'], networking: [380, 290, 'Networking'],
    foundry: [640, 70, 'Foundry & packaging'], memory: [640, 180, 'Memory'], optics: [640, 290, 'Optics & lasers'],
    equipment: [830, 70, 'Fab equipment'], materials: [830, 180, 'Substrates'], power: [830, 290, 'Power & cooling']
  };
  const FLOW_EDGES = [['demand', 'accelerators'], ['demand', 'networking'], ['neoclouds', 'accelerators'], ['neoclouds', 'systems'],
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
  function whatsNew() {
    const latest = devs.filter(d => d.date <= today).slice(0, 4);
    if (!latest.length) return '';
    const note = window.DESK && DESK.memos && DESK.memos.length ? { date: DESK.memos[0].date, line: (DESK.memos[0].picture.now || [])[0] }
      : window.DESK_PUBLIC && DESK_PUBLIC.issues && DESK_PUBLIC.issues.length ? { date: DESK_PUBLIC.issues[0].date, line: DESK_PUBLIC.issues[0].now[0] } : null;
    return `<section class="whatsnew"><div class="wn-head"><h2>What's new</h2><a href="#timeline">Full timeline →</a></div>
      ${note && note.line ? `<p class="wn-note"><span class="wn-tag">Weekly note · ${fmtDate(note.date)}</span> ${lead(note.line)} <a href="#week">Read the note →</a></p>` : ''}
      <ul class="wn-list">${latest.map(d => `<li><time>${fmtDate(d.date).replace(/ \d{4}$/, '')}</time><div><button class="wn-t" data-dev="${devs.indexOf(d)}">${esc(d.title)}</button>
        <span class="wn-co">${d.companies.map(t => byTicker[t]).filter(Boolean).slice(0, 3).map(c => esc(c.listed === false ? c.name : c.ticker)).join(' · ')}</span></div></li>`).join('')}</ul></section>`;
  }
  function renderMap(q) {
    const stats = {}; let max = 1;
    D.layers.forEach(l => { stats[l.id] = layerStat(l); max = Math.max(max, stats[l.id].v); });
    const heat = s => lens === 'plain' ? 0 : s.v / max;
    const bar = `<div class="lens-bar" role="group" aria-label="Map lens">${Object.keys(LENSES).map(k => `<button data-lens="${k}" class="${lens === k ? 'on' : ''}">${LENSES[k].label}</button>`).join('')}<span class="lens-note">${esc(LENSES[lens].note)}</span></div>`;
    const strip = q ? '' : `<div class="strip">${['demand', 'compute', 'supply'].map(st => `<div class="strip-stage" data-stage="${st}"><div class="strip-label">${st}</div><div class="strip-cells">${D.layers.filter(l => l.stage === st).map(l => {
      const s = stats[l.id], tone = lens === 'mood' && s.v ? (s.net > 0 ? 'bull' : s.net < 0 ? 'bear' : 'split') : '';
      return `<button class="cell${tone ? ' t-' + tone : ''}" data-layer="${esc(l.id)}" style="--h:${heat(s).toFixed(2)}" title="${esc(l.constraint)}"><b>${esc(l.name)}</b><span>${esc(s.text)}</span></button>`;
    }).join('')}</div></div>`).join('<div class="strip-arrow" aria-hidden="true">→</div>')}</div>`;
    const flow = q ? '' : flowMap(stats, heat);
    const out = [];
    let lastStage = null;
    D.layers.forEach(l => {
      const cos = D.companies.filter(c => c.layer === l.id && matches(c, q));
      if (q && !cos.length) return;
      if (lastStage && lastStage !== l.stage && !q) out.push('<div class="flow">▼ feeds into ▼</div>');
      lastStage = l.stage;
      out.push(`<section class="layer" data-stage="${esc(l.stage)}" id="layer-${esc(l.id)}">
        <div class="layer-head">${icon(l.id, 22)}<h2>${esc(l.name)}</h2><span class="stage-tag">${esc(l.stage)}</span>${lens !== 'plain' ? `<span class="layer-stat">${esc(stats[l.id].text)}</span>` : ''}</div>
        <p class="layer-summary">${esc(l.summary)}</p>
        <p class="layer-constraint"><b>Constraint.</b> ${esc(l.constraint)}</p>
        <div class="chips">${cos.map(c => chip(c, false, lensDeco(c.ticker))).join('')}</div>
        <p class="layer-watch"><b>Watch:</b> ${esc(l.watch)}</p>
      </section>`);
    });
    $('#map').innerHTML = (q ? '' : whatsNew()) + bar + flow + strip + (out.join('') || '<p class="empty">No company matches.</p>');
    motion($('#map'));
  }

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
  const SHORTN = { 'memory-squeeze': 'Memory squeeze', 'laser-shortage': 'Laser shortage', 'copper-to-optics': 'Copper to optics', 'custom-silicon': 'Custom silicon', financing: 'Financing', 'power-constraint': 'Power', packaging: 'Packaging', 'gpu-residual': 'GPU residuals', china: 'China' };
  function overlap() {
    const cols = D.narratives, rows = D.companies.map(c => ({ c, ns: cols.filter(n => n.companies.includes(c.ticker)) })).filter(r => r.ns.length >= 2).sort((a, b) => b.ns.length - a.ns.length || a.c.name.localeCompare(b.c.name));
    if (!rows.length) return '';
    return `<section class="overlap"><h2>Who sits in several storylines</h2>
      <p class="muted small">A company in many columns is exposed to many of these bets at once, so one development can move several stories. Click a name for its dossier.</p>
      <div class="scroll"><table class="ovt"><thead><tr><th></th>${cols.map(n => `<th class="ovh"><span>${esc(SHORTN[n.id] || n.title)}</span></th>`).join('')}<th class="ovn">#</th></tr></thead>
      <tbody>${rows.map(r => `<tr><td>${chip(r.c, true)}</td>${cols.map(n => `<td class="ovc">${r.ns.includes(n) ? `<i class="dot s-${esc(n.status)}" title="${esc(n.title)} · ${esc(n.status)}"></i>` : ''}</td>`).join('')}<td class="ovn">${r.ns.length}</td></tr>`).join('')}</tbody></table></div></section>`;
  }
  function renderNarratives(openId) {
    $('#narratives').innerHTML = `<p class="muted small ngrid-note">Bars count developments <b>this guide has logged</b> per week over 12 weeks. They show how much the guide has recorded on each storyline, not how much news exists; the latest entry is ${esc(fmtDate(devs[0].date))}.</p><div class="ngrid">${D.narratives.map(n => {
      const p = pulse(n.id), lastDev = devs.find(d => d.narratives.includes(n.id));
      return `<button class="ncard s-${esc(n.status)}" data-narr="${esc(n.id)}"><span class="pill ${esc(n.status)}">${esc(n.status)}</span><b>${esc(SHORTN[n.id] || n.title)}</b>${p.svg}<small>${p.total} logged in 12 weeks · ${p.dir === 'up' ? '▲ more logged lately' : p.dir === 'down' ? '▼ fewer logged lately' : '● steady'}</small><small class="muted">${n.companies.length} companies${lastDev ? ' · last ' + fmtDate(lastDev.date) : ''}</small></button>`;
    }).join('')}</div>` + D.narratives.map(n => {
      const recent = devs.filter(d => d.narratives.includes(n.id)).slice(0, 6), p = pulse(n.id);
      return `<details class="narr" id="narr-${esc(n.id)}"${openId === n.id ? ' open' : ''}>
        <summary><h2>${esc(n.title)}</h2><span class="pill ${esc(n.status)}">${esc(n.status)}</span><p>${esc(n.summary)}</p><div class="npulse">${p.svg}<span class="muted small">${p.total} logged in the last 12 weeks (${p.last4} in the last 4, ${p.prev4} in the 4 before)</span></div></summary>
        <div class="narr-body">
          <div class="two">
            <div class="case"><h4>The case</h4><p>${esc(n.case)}</p></div>
            <div class="counter"><h4>The counter</h4><p>${esc(n.counter)}</p></div>
          </div>
          <div class="block"><h4>Signposts</h4><ul>${n.signposts.map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>
          <div class="block"><h4>Companies</h4>${chipsFor(n.companies)}</div>
          <div class="block"><h4>Recent developments</h4><ul class="devlist">${recent.map(d => `<li><time>${fmtDate(d.date)}</time>${esc(d.title)} <a href="${esc(d.source)}" target="_blank" rel="noopener">↗</a></li>`).join('') || '<li class="muted">None logged yet.</li>'}</ul>
          <p style="margin-top:8px"><a href="#timeline/${esc(n.id)}">All developments in this narrative →</a></p></div>
        </div>
      </details>`;
    }).join('') + overlap();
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
  function renderTimeline(q) {
    $('#tl-lanes').innerHTML = q ? '' : lanes();
    $('#tl-filters').innerHTML = [`<button data-n="" class="${tlNarr ? '' : 'on'}">All</button>`]
      .concat(D.narratives.map(n => `<button data-n="${esc(n.id)}" class="${tlNarr === n.id ? 'on' : ''}">${esc(n.title)}</button>`)).join('');
    const list = devs.filter(d => (!tlNarr || d.narratives.includes(tlNarr)) &&
      (!q || d.companies.some(t => byTicker[t] && matches(byTicker[t], q)) || d.title.toLowerCase().includes(q.toLowerCase())));
    const out = []; let month = null;
    list.forEach(d => {
      const m = d.date.slice(0, 7);
      if (m !== month) { month = m; out.push(`<div class="month">${d.date > today ? 'Upcoming · ' : ''}${fmtMonth(d.date)}</div>`); }
      out.push(`<article class="dev${d.date > today ? ' future' : ''}" id="dev-${devs.indexOf(d)}">
        <time datetime="${esc(d.date)}">${fmtDate(d.date)}</time>
        <div><h3>${esc(d.title)}</h3><p>${esc(d.summary)}</p>
          <div class="dev-meta">${d.companies.map(t => byTicker[t]).filter(Boolean).map(c => chip(c, true)).join('')}
            ${d.narratives.map(id => byNarr[id] ? `<button class="tag" data-n="${esc(id)}">${esc(byNarr[id].title)}</button>` : '').join('')}
            <a class="src" href="${esc(d.source)}" target="_blank" rel="noopener">${esc(srcLabel(d))} ↗</a></div>
        </div></article>`);
    });
    $('#timeline').innerHTML = out.join('') || '<p class="empty">Nothing matches.</p>';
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
    return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${p(d.getUTCHours())}:${p(d.getUTCMinutes())} MYT`;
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
  function closes(t, days) {
    const h = (HIST[t] || []).slice(-(days || 9999));
    const q = K && (K.quotes || {})[t], qd = K && K.pricesAsOf && K.pricesAsOf.slice(0, 10);
    if (h.length && q && q.price != null && qd > h[h.length - 1][0]) h.push([qd, q.price]);
    return h;
  }
  const STRETCH = 8; // % in five sessions, the same rule as desk/support.py
  function stretchOf(t) {
    const h = HIST[t] || [], s = HIST[K.bench] || [];
    if (h.length < 7) return null;
    const m5 = (h[h.length - 1][1] / h[h.length - 6][1] - 1) * 100;
    const b5 = s.length > 6 ? (s[s.length - 1][1] / s[s.length - 6][1] - 1) * 100 : null;
    return { m5, b5, stretched: m5 > STRETCH };
  }

  // Hover layer: every chart registers its series; one tooltip serves them all.
  const CHARTS = {}; let chartSeq = 0;
  function regChart(spec) { const id = 'ch' + (++chartSeq); CHARTS[id] = spec; return id; }
  function onChartMove(e) {
    const svg = e.target.closest && e.target.closest('svg[data-ch]');
    const tip = $('#tip');
    if (!svg) { if (!tip.hidden) { tip.hidden = true; document.querySelectorAll('.hair').forEach(h => h.setAttribute('opacity', 0)); } return; }
    const c = CHARTS[svg.dataset.ch]; if (!c) return;
    const r = svg.getBoundingClientRect(), vx = (e.clientX - r.left) / r.width * c.W;
    const tm = c.t0 + (Math.max(c.x0, Math.min(c.x1, vx)) - c.x0) / (c.x1 - c.x0) * (c.t1 - c.t0);
    const rows = c.series.map(s => {
      let best = null; s.pts.forEach(p => { if (!best || Math.abs(p[0] - tm) < Math.abs(best[0] - tm)) best = p; });
      return best && Math.abs(best[0] - tm) < 6 * 864e5 ? { s, p: best } : null;
    }).filter(Boolean);
    if (!rows.length) { tip.hidden = true; return; }
    const at = rows[0].p[0], hx = c.x0 + (at - c.t0) / (c.t1 - c.t0) * (c.x1 - c.x0);
    const hair = svg.querySelector('.hair'); if (hair) { hair.setAttribute('x1', hx); hair.setAttribute('x2', hx); hair.setAttribute('opacity', 1); }
    tip.innerHTML = `<div class="tip-d">${fmtDate(new Date(at).toISOString().slice(0, 10))}</div>` +
      rows.map(({ s, p }) => `<div>${s.color ? `<span class="sw" style="background:${s.color}"></span>` : ''}${esc(s.label)} <b>${c.fmt(p[1])}</b></div>`).join('');
    tip.hidden = false;
    const tw = tip.offsetWidth, left = e.clientX + 14 + tw > window.innerWidth ? e.clientX - tw - 14 : e.clientX + 14;
    tip.style.left = left + 'px'; tip.style.top = (e.clientY + 14) + 'px';
  }

  // Price against the desk's zones: bands for add / buy / hold / stop adding / trim, the close as a line.
  // o = { w, h, days, labels, call, tight, focus } · tight: scale to the closes and the buy line only (sparklines)
  // focus (the issue's call sheets): closes, the buy zone and the break line; no averages, no far-off stop or trim
  function zoneChart(t, lv, o) {
    const bars = closes(t, o.days || 130);
    if (bars.length < 5 || !lv) return '';
    const watch = lv.action === 'watch' || lv.stopAbove == null;
    const W = o.w, H = o.h, L = 2, R = o.labels ? 96 : 3, T = 6, B = o.labels ? 18 : 3;
    const ts = bars.map(b => Date.parse(b[0])), vs = bars.map(b => b[1]);
    const buy = lv.buyBelow, add = lv.addBelow != null ? lv.addBelow : buy, top = lv.stopAbove || buy, trim = lv.trimAbove;
    const brk = o.focus ? lv.breakBelow : null;
    let lo = o.tight ? Math.min(...vs, buy) : Math.min(...vs, add), hi = o.tight ? Math.max(...vs) : o.focus ? Math.max(...vs, buy) : Math.max(...vs, top);
    if (brk != null) lo = Math.min(lo, brk);
    const callRef = o.call && !o.focus ? (o.call.refAdj || o.call.refPrice) : null;
    if (callRef) { lo = Math.min(lo, callRef); hi = Math.max(hi, callRef); }
    const trimIn = !o.tight && !o.focus && trim != null && trim <= hi * 1.2;
    if (trimIn) hi = Math.max(hi, trim);   // never let the line leave the frame
    const TA = o.labels && !o.focus && K && K.ta && K.ta.names ? K.ta.names[t] : null;
    const d0 = bars[0][0];
    const maRows = TA ? TA.support.concat(TA.resistance).filter(r => r.series && /^SMA (50|200)d$/.test(r.label)) : [];
    const tested = TA ? TA.support.filter(r => r.n > 0).slice(0, 2) : [];
    if (TA) {
      maRows.forEach(r => r.series.forEach(([d, v]) => { if (d >= d0) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }));
      tested.forEach(r => { lo = Math.min(lo, r.value); hi = Math.max(hi, r.value); });
    }
    const pad = (hi - lo) * 0.07; lo -= pad; hi += pad;
    const t0 = ts[0], t1 = ts[ts.length - 1];
    const x = tm => L + (tm - t0) / (t1 - t0 || 1) * (W - L - R);
    const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const cy = v => Math.max(T, Math.min(H - B, y(v)));
    const band = (a, b, cls) => { const y1 = cy(b), y2 = cy(a); return y2 - y1 > 0.4 ? `<rect class="${cls}" x="${L}" y="${y1.toFixed(1)}" width="${(W - L - R).toFixed(1)}" height="${(y2 - y1).toFixed(1)}"/>` : ''; };
    const bands = watch ? band(lo, buy, 'z-buy')
      : band(lo, add, 'z-add') + band(add, buy, 'z-buy') + band(buy, top, 'z-hold') + band(top, trim != null ? trim : hi, 'z-above') + (trim != null ? band(trim, hi, 'z-trim') : '');
    const line = vs.map((v, i) => `${i ? 'L' : 'M'}${x(ts[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('');
    const last = vs[vs.length - 1];
    let labels = '', ticks = '', callMark = '';
    if (o.labels) {
      const lvls = (watch ? [['revisit', buy]] : [['add', add], ['buy', buy]].concat(o.focus ? [] : [['stop', top]], trimIn ? [['trim', trim]] : [], brk != null ? [['break', brk]] : []))
        .filter((v, i, arr) => arr.findIndex(z => z[1] === v[1]) === i)
        .map(([k, v]) => ({ k, v, y: y(v) })).sort((a, b) => a.y - b.y);
      for (let i = 1; i < lvls.length; i++) if (lvls[i].y - lvls[i - 1].y < 12) lvls[i].y = lvls[i - 1].y + 12;
      labels = lvls.map(l => `<line class="lvl${l.k === 'break' ? ' brk' : ''}" x1="${L}" x2="${W - R}" y1="${y(l.v).toFixed(1)}" y2="${y(l.v).toFixed(1)}"/><text class="lt${l.k === 'break' ? ' brk' : ''}" x="${W - R + 6}" y="${(l.y + 3.5).toFixed(1)}">${esc(l.k)} ${num(l.v)}</text>`).join('') +
        (trim != null && !trimIn && !o.focus ? `<text class="lt" x="${W - R + 6}" y="${T + 8}">trim ${num(trim)} ↑</text>` : '');
      let mo = '';
      bars.forEach((b, i) => { const m = b[0].slice(0, 7); if (m !== mo) { mo = m; if (i > 2) ticks += `<line class="mt" x1="${x(ts[i]).toFixed(1)}" x2="${x(ts[i]).toFixed(1)}" y1="${T}" y2="${H - B}"/><text class="xt" x="${x(ts[i]).toFixed(1)}" y="${H - 4}">${MONTHS[+m.slice(5) - 1]}</text>`; } });
      if (callRef && Date.parse(o.call.opened) >= t0) {
        const ox = x(Date.parse(o.call.opened));
        callMark = `<line class="cm" x1="${ox.toFixed(1)}" x2="${ox.toFixed(1)}" y1="${T}" y2="${H - B}"/><circle class="cmd" cx="${ox.toFixed(1)}" cy="${y(callRef).toFixed(1)}" r="4"/><text class="lt cmt" x="${(ox + 6).toFixed(1)}" y="${H - B - 5}">call opened ${num(callRef)}</text>`;
      }
    }
    function taOverlay() {
      if (!TA) return '';
      const mas = maRows.map(r => { const pts = r.series.filter(([d]) => d >= d0); return pts.length > 1 ? `<path class="ma ma${r.label.match(/\d+/)[0]}" d="${pts.map(([d, v], i) => `${i ? 'L' : 'M'}${x(Date.parse(d)).toFixed(1)} ${y(v).toFixed(1)}`).join('')}"/><text class="mal" x="${(x(Date.parse(pts[pts.length - 1][0])) - 4).toFixed(1)}" y="${(y(pts[pts.length - 1][1]) - 5).toFixed(1)}" text-anchor="end">${esc(r.label.replace('SMA ', ''))} MA</text>` : ''; }).join('');
      const tl = tested.map(r => `<line class="tl" x1="${L}" x2="${W - R}" y1="${y(r.value).toFixed(1)}" y2="${y(r.value).toFixed(1)}"/><text class="tlt" x="${L + 6}" y="${(y(r.value) - 5).toFixed(1)}">${esc(r.label)} ${num(r.value)} · held ${r.held}/${r.n}</text>`).join('');
      return mas + tl;
    }
    const id = regChart({ W, x0: L, x1: W - R, t0, t1, fmt: v => num(v) + ' ' + (lv.currency || ''), series: [{ label: shortT(t), pts: ts.map((tm, i) => [tm, vs[i]]) }] });
    return `<svg class="zc${o.labels ? ' big' : ''}" data-ch="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(nameOf(t))}: ${bars.length} daily closes against the desk's zones; last ${num(last)}">
      ${bands}${ticks}${labels}${callMark}${taOverlay()}<path class="pl" d="${line}"/><circle class="pd" cx="${x(t1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="${o.labels ? 4 : 3}"/>
      <line class="hair" x1="0" x2="0" y1="${T}" y2="${H - B}" opacity="0"/></svg>`;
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
    const W = 420, H = 220, L = 30, R = 84, T = 10, B = 18;
    const all = series.flatMap(s => s.pts);
    const t0 = Math.min(...all.map(p => p[0])), t1 = Math.max(...all.map(p => p[0]));
    let lo = Math.min(0, ...all.map(p => p[1])), hi = Math.max(0, ...all.map(p => p[1]));
    const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
    const x = tm => L + (tm - t0) / (t1 - t0) * (W - L - R), y = v => T + (hi - v) / (hi - lo) * (H - T - B);
    const step = (hi - lo) > 40 ? 10 : 5; let grid = '';
    for (let g = Math.ceil(lo / step) * step; g <= hi; g += step) grid += `<line class="${g === 0 ? 'zero' : 'gl'}" x1="${L}" x2="${W - R}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}"/><text class="yt" x="${L - 5}" y="${(y(g) + 3.5).toFixed(1)}">${g > 0 ? '+' : ''}${g}</text>`;
    let mo = '', ticks = '';
    for (let tm = t0; tm <= t1; tm += 864e5) { const d = new Date(tm).toISOString().slice(0, 10), m = d.slice(0, 7); if (m !== mo && d.slice(8) === '01') { mo = m; ticks += `<text class="xt" x="${x(tm).toFixed(1)}" y="${H - 5}">${MONTHS[+m.slice(5) - 1]}</text>`; } }
    const ends = series.map(s => { const p = s.pts[s.pts.length - 1]; return { s, v: p[1], x: x(p[0]), y: y(p[1]) }; }).sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
    const lines = series.map(s => `<path class="cl${s.c.closed ? ' closed' : ''}" style="stroke:${s.color}" d="${s.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('')}"/>`).join('');
    const labels = ends.map(e => `<circle cx="${e.x.toFixed(1)}" cy="${y(e.v).toFixed(1)}" r="3.5" style="fill:${e.s.color}" class="ring"/><text class="el" x="${(W - R + 8).toFixed(1)}" y="${(e.y + 4).toFixed(1)}">${esc(shortT(e.s.c.ticker))} ${e.v >= 0 ? '+' : ''}${e.v.toFixed(1)}</text>`).join('');
    const id = regChart({ W, x0: L, x1: W - R, t0, t1, fmt: v => `${v >= 0 ? '+' : ''}${v.toFixed(1)} pts`, series: series.map(s => ({ label: s.label, color: s.color, pts: s.pts })) });
    return `<svg class="rc" data-ch="${id}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Each call's return minus ${esc(K.bench)}'s since it opened, in percentage points">${grid}${ticks}${lines}${labels}<line class="hair" x1="0" x2="0" y1="${T}" y2="${H - B}" opacity="0"/><text class="zl" x="${L + 4}" y="${(y(0) - 4).toFixed(1)}">= ${esc(K.bench)}</text></svg>
      <div class="legend">${series.map(s => `<span><i style="background:${s.color}"></i>${esc(nameOf(s.c.ticker))}${s.c.closed ? ' · closed' : ''}</span>`).join('')}</div>`;
  }

  // The top of the Desk: every name against its zones, the calls against SMH, what is next, where the book sits.
  const ZSHORT = { add: 'Add zone', buy: 'Buy zone', hold: 'Hold', above: 'No adding', trim: 'Trim zone' };
  const GROUPS = [['accumulate', 'Calls'], ['holding', 'Holdings'], ['watch', 'Watch']];
  function cockpit(m) {
    const rows = m.accumulate.map(a => {
      const lv = LV[a.ticker] || (a.levels && Object.assign({ action: a.action, currency: '' }, a.levels));
      const q = (K.quotes || {})[a.ticker], price = q && q.price;
      if (!lv || price == null) return { a, html: '', d: 1e9 };
      const watch = a.action === 'watch', z = zoneOf(price, lv), d = (price / lv.buyBelow - 1) * 100, st = stretchOf(a.ticker);
      const zl = watch ? (price <= lv.buyBelow ? 'At revisit' : 'Above revisit') : ZSHORT[z];
      const zc = watch ? (price <= lv.buyBelow ? 'buy' : 'hold') : z;
      return { a, d, html: `<a class="cp-row act-${esc(a.action)}" href="#c/${encodeURIComponent(a.ticker)}">
        <div class="cp-id"><b>${esc(shortT(a.ticker))}</b><span>${esc(a.name)}</span></div>
        <div class="cp-chart">${zoneChart(a.ticker, lv, { w: 200, h: 44, days: 66, tight: true })}</div>
        <div class="cp-now"><b>${num(price)}</b><span class="zn ${zc}">${zl}</span></div>
        <div class="cp-dist"><span class="${d <= 0 ? 'up' : ''}">${d <= 0 ? 'in zone' : '+' + d.toFixed(1) + '%'}</span><small>${watch ? 'revisit' : 'buy line'} ${num(lv.buyBelow)}</small></div>
        <div class="cp-5d">${st ? `<span class="${st.m5 >= 0 ? 'up' : 'dn'}">${st.m5 >= 0 ? '+' : ''}${st.m5.toFixed(1)}%</span><small>5 sessions${st.stretched ? ' · <em class="flag">stretched</em>' : ''}</small>` : '<small>no history</small>'}</div>
      </a>` };
    });
    const zones = GROUPS.map(([act, label]) => {
      const g = rows.filter(r => r.a.action === act && r.html).sort((p, q) => p.d - q.d);
      return g.length ? `<div class="cp-group g-${act}">${label}</div>${g.map(r => r.html).join('')}` : '';
    }).join('');
    const bench = stretchOf(K.bench);

    const up = [];
    (m.market.calendar || []).forEach(x => { if (x.date >= todayMYT) up.push({ date: x.date, text: x.event, t: x.ticker, src: x.source }); });
    m.accumulate.forEach(a => { if (a.test && a.test.by && a.test.by >= todayMYT) up.push({ date: a.test.by, text: `Test due: ${a.test.metric}`, t: a.ticker, src: a.test.source }); });
    up.sort((p, q) => p.date.localeCompare(q.date));
    const listed = new Set(m.accumulate.map(a => a.ticker));
    const held = new Set(m.accumulate.filter(a => a.action === 'holding').map(a => a.ticker));
    const next = up.length ? `<ol class="next">${up.slice(0, 7).map(x => { const n = dayDiff(todayMYT, x.date); return `<li class="${x.t && listed.has(x.t) ? 'mine' : ''}${x.t && held.has(x.t) ? ' h' : ''}"><span class="cd"><b>${n === 0 ? 'today' : n === 1 ? '1 day' : n + ' days'}</b>${fmtDate(x.date)}</span><span>${x.t ? `<b class="tkr">${esc(shortT(x.t))}</b> ` : ''}${esc(x.text)} ${link(x.src)}</span></li>`; }).join('')}</ol>`
      : '<p class="muted small">Nothing dated after today in this memo. The next memo sets the calendar.</p>';

    const book = {};
    m.accumulate.filter(a => a.action === 'accumulate' || a.action === 'holding').forEach(a => {
      const l = byTicker[a.ticker] ? byTicker[a.ticker].layer : '_';
      (book[l] = book[l] || []).push(a);
    });
    const total = Object.values(book).reduce((s, v) => s + v.length, 0);
    const bookRows = D.layers.filter(l => book[l.id]).concat(book._ ? [{ id: '_', name: 'Outside the map', stage: 'none' }] : [])
      .sort((p, q) => book[q.id].length - book[p.id].length)
      .map(l => `<div class="bk" data-stage="${esc(l.stage)}"><span class="bk-l">${esc(l.name)}</span><span class="bk-u">${book[l.id].map(a => `<i class="u-${esc(a.action)}" title="${esc(a.name)} (${esc(a.action)})">${esc(shortT(a.ticker))}</i>`).join('')}</span><span class="bk-n">${Math.round(book[l.id].length / total * 100)}%</span></div>`).join('');

    return `<section class="cockpit" id="d-cockpit">
      <div class="cp-main dsec"><div class="cp-title"><h2>Where every name sits</h2><span class="muted small">Last ${66} sessions against the memo's zones · closest to its buy line first · prices ${esc(fmtMYT(K.pricesAsOf))}</span><button class="hold-toggle" data-hold aria-pressed="${hideHold}">${hideHold ? 'Show holdings' : 'Hide holdings'}</button></div>
        <div class="cp-key"><span><i class="k z-add"></i>add</span><span><i class="k z-buy"></i>buy</span><span><i class="k z-hold"></i>hold</span><span><i class="k z-above"></i>stop adding</span><span><i class="k z-trim"></i>trim</span>${bench ? `<span class="muted">${esc(K.bench)} 5 sessions ${bench.m5 >= 0 ? '+' : ''}${bench.m5.toFixed(1)}%</span>` : ''}</div>
        ${zones}</div>
      <div class="cp-side">
        <div class="dsec"><h2>Calls vs ${esc(K.bench)}</h2><p class="muted small">Each call's return minus ${esc(K.bench)}'s since it opened, in points. Above the line = beating the index. Daily closes.</p>${callsChart() || '<p class="muted small">No price history yet.</p>'}</div>
        <div class="dsec"><h2>Next up</h2>${next}</div>
        <div class="dsec"><h2>Where the book sits</h2><p class="muted small">Calls and holdings by layer of the chain, by count of names (not money). <span class="u-key u-accumulate">call</span> <span class="u-key u-holding">holding</span></p>${bookRows}</div>
      </div></section>`;
  }

  // ---------- command centre (desk.js `brain`, written by desk/build.py from desk/plan.py, money.py, setups.py) ----------
  // Money, tide, one card per name with its state and room to add, the trade lab and the voices. Amounts are private:
  // every RM figure sits in .amt and holdings carry .h, so "Hide holdings" removes both.
  const B = (K && K.brain) || {};
  const rm = v => v == null ? '—' : `<span class="amt">RM ${Math.round(v).toLocaleString('en-US')}</span>`;
  const TIDE = { in: 'Tide in', turning: 'Tide turning', out: 'Tide out', unknown: 'Tide unknown' };
  function ccCard(r) {
    const lv = LV[r.ticker], L = r.levels || {}, held = !!r.pos, cur = r.currency || '';
    let where = '';
    if (r.state === 'frozen') where = `Closed at ${num(r.frozen.close)} on ${fmtDate(r.frozen.since)}, below the break line ${num(r.frozen.line)}. No buying until it closes back above.`;
    else if (r.state === 'trigger') where = `Closed above the trigger ${num(L.buyAbove)}: the plan's buy-on-strength step.`;
    else if (r.state === 'exit1' || r.state === 'exit2') where = `Closed below your exit step ${r.state.slice(-1)} line ${num(L[r.state])}.`;
    else if (r.distBuy != null) where = r.distBuy <= 0 ? `In the zone: buy line ${num(L.buyBelow)}${L.addBelow != null ? `, add line ${num(L.addBelow)}` : ''}` : `${r.distBuy.toFixed(1)}% above its ${r.action === 'watch' ? 'revisit level' : 'buy line'} ${num(L.buyBelow)}`;
    const room = r.room ? (r.room.now > 0
      ? `<div class="nc-room go">Room now ${rm(r.room.now)} <span class="amt">· ${r.room.units} share${r.room.units === 1 ? '' : 's'}</span><small>step ${r.room.allowed} of ${r.room.steps} · ${esc(r.room.pot)} pot${r.room.ifBreaks ? ` · if it breaks: ${rm(r.room.ifBreaks)}` : ''}</small></div>`
      : `<div class="nc-room"><small>${r.state === 'frozen' ? 'Frozen: no room until it thaws' : `One step is ${rm(r.room.step)} from the ${esc(r.room.pot)} pot, when it reaches the buy line`}</small></div>`) : '';
    const pos = held ? `<div class="nc-pos amt">You hold ${num(r.pos.units)} at ${num(r.pos.avgCost)} · ${pct(r.pos.pl)} · worth ${rm(r.pos.value)}${r.pos.ofNetWorth != null ? ` (${r.pos.ofNetWorth}% of net worth)` : ''}${r.pos.toCost > 0 ? ` · needs +${r.pos.toCost}% to get back to cost` : ''}${r.pos.atUpside ? ` · at the upside case ${rm(r.pos.atUpside)} (+${r.pos.addsToNetWorth}% of net worth)` : ''}</div>` : '';
    return `<a class="nc st-${esc(r.state)}${held || r.action === 'holding' ? ' h' : ''}" href="#c/${encodeURIComponent(r.ticker)}">
      <div class="nc-top"><b>${esc(shortT(r.ticker))}</b><span>${esc(r.name.split(' (')[0])}</span><em class="stt">${esc(r.stateText)}</em></div>
      <div class="nc-px"><b>${r.price == null ? 'no price' : num(r.price) + ' ' + esc(cur)}</b>${r.swing ? `<small>typical day ±${r.swing}%</small>` : ''}${r.priceFrom && r.priceFrom !== 'sheet' ? `<small>${esc(r.priceFrom)}</small>` : ''}</div>
      ${lv && lv.buyBelow != null ? `<div class="nc-chart">${zoneChart(r.ticker, lv, { w: 280, h: 46, days: 66, tight: true })}</div>` : ''}
      <div class="nc-where">${where}${L.breakBelow != null && r.state !== 'frozen' ? ` · break line ${num(L.breakBelow)}` : ''}</div>
      ${room}${pos}
      ${r.note ? `<div class="nc-note">${esc(r.note)}</div>` : ''}
      ${r.next ? `<div class="nc-next"><b>${dayDiff(todayMYT, r.next.date) <= 0 ? 'today' : dayDiff(todayMYT, r.next.date) + 'd'}</b> ${esc(r.next.text)}</div>` : ''}
    </a>`;
  }
  function commandCentre() {
    if (!B.plan) return '';
    const cap = B.capital, td = B.tide || {}, S = B.setups || {}, P = B.plan;
    const pot = (k, label) => { const p = cap.pots[k], w = p.budget ? Math.round(p.free / p.budget * 100) : 0; return `<div class="pot"><span>${label}</span><b>${rm(p.free)}</b><i class="meter"><i style="width:${w}%"></i></i><small class="amt">free of ${Math.round(p.budget).toLocaleString('en-US')} · ${p.share}%</small></div>`; };
    const nexts = P.filter(r => r.next).map(r => Object.assign({ t: r.ticker }, r.next)).sort((a, b) => a.date.localeCompare(b.date));
    const bar = `<div class="cc-bar">
      <div class="tide t-${esc(td.state)}"><b>${TIDE[td.state] || 'Tide'}</b><small>${esc(td.rule || '')}</small></div>
      ${cap ? `<div class="pot wide"><span>Deployable</span><b>${rm(cap.deployable)}</b><small class="amt">liquid ${Math.round(cap.liquid).toLocaleString('en-US')} − ${cap.reserveMonths}-month reserve ${Math.round(cap.reserve).toLocaleString('en-US')} · runway ${cap.runwayMonths} months${cap.stale ? ' · <em class="flag">old figures</em>' : ''}</small></div>
      ${pot('fund', 'Fund pot')}${pot('shots', 'Shots pot')}${pot('trades', 'Quick-trade pot')}` : '<div class="pot wide"><span>Money</span><small>No portfolio summary yet (desk/money.py).</small></div>'}
      ${nexts.length ? `<div class="pot"><span>Next event</span><b>${dayDiff(todayMYT, nexts[0].date) <= 0 ? 'today' : dayDiff(todayMYT, nexts[0].date) + (dayDiff(todayMYT, nexts[0].date) === 1 ? ' day' : ' days')}</b><small>${esc(shortT(nexts[0].t))} · ${esc(nexts[0].text.slice(0, 60))}</small></div>` : ''}
      <button class="hold-toggle" data-hold aria-pressed="${hideHold}">${hideHold ? 'Show holdings' : 'Hide holdings'}</button>
    </div><p class="muted small cc-tide">${esc(td.text || '')}</p>`;

    const act = P.filter(r => ['exit2', 'exit1', 'frozen', 'trigger', 'add', 'buy'].includes(r.state));
    const soon = P.filter(r => r.next && dayDiff(todayMYT, r.next.date) <= 2);
    const today = `<section class="dsec cc-sec" id="cc-today"><h2>Today</h2>
      ${act.length || soon.length ? `<ul class="today">${act.map(r => `<li class="st-${esc(r.state)}${r.pos || r.action === 'holding' ? ' h' : ''}"><em class="stt">${esc(r.stateText)}</em> <b>${esc(r.name.split(' (')[0])}</b> at ${num(r.price)}${r.room && r.room.now ? ` · room ${rm(r.room.now)}` : ''}</li>`).join('')}
        ${soon.map(r => `<li class="ev${r.pos || r.action === 'holding' ? ' h' : ''}"><em class="stt">${dayDiff(todayMYT, r.next.date) <= 0 ? 'Today' : 'In ' + dayDiff(todayMYT, r.next.date) + 'd'}</em> <b>${esc(r.name.split(' (')[0])}</b> ${esc(r.next.text)}</li>`).join('')}</ul>` : '<p class="muted">Nothing needs you today. Every name is waiting above its line.</p>'}
      ${(B.bookFlags || []).map(f => `<p class="small amt cc-flag">${esc(f)}</p>`).join('')}</section>`;

    const lane = (id, title, blurb, rows, extra) => `<section class="dsec cc-sec" id="${id}"><h2>${title}</h2><p class="muted small">${blurb}</p>
      ${rows.length ? `<div class="cards">${rows.map(ccCard).join('')}</div>` : '<p class="muted small">No names in this lane yet. The next memo assigns them.</p>'}${extra || ''}</section>`;
    const fundLab = (S.fund || []).map(f => `<div class="scroll"><table class="tat"><thead><tr><th>${esc(f.ticker)}: one unit of cash a month since ${esc(fmtDate(f.from))}</th><th>Return on money set aside</th><th>Share invested</th><th>Worst drop</th></tr></thead><tbody>
      ${[['monthly', 'Buy every month, whatever happens'], ['above200', 'Buy only while above the 200-day'], ['washout', 'Buy only after a washout reversal']].map(([k, l]) => `<tr><td>${l}</td><td class="num">${pct(f.modes[k].ret)}</td><td class="num">${f.modes[k].invested}%</td><td class="num">${f.modes[k].worst}%</td></tr>`).join('')}</tbody></table></div>`).join('');
    const others = (B.others || []);
    const oth = others.length ? `<details class="zone-text h"><summary>Other holdings the desk does not cover (${others.length})</summary><div class="scroll"><table class="tat"><tbody>${others.map(o => `<tr><td><b>${esc(o.name)}</b></td><td class="num">${num(o.units)} at ${num(o.avgCost)} ${esc(o.currency)}</td><td class="num">now ${num(o.price)} <small>(${esc(o.priced)})</small></td><td class="num">${pct(o.pl)}</td><td class="num">${rm(o.value)}</td></tr>`).join('')}</tbody></table></div></details>` : '';

    const lab = (S.lab || {}).rows || [], tk = S.lab ? S.lab.tide : 'out';
    const good = lab.filter(r => r.tradable);
    const orders = (S.orders || []).slice(0, 8), rec = S.record || {};
    const trades = `<section class="dsec cc-sec" id="cc-trades"><h2>Quick trades</h2>
      <div class="watch"><b>${good.length ? `${good.length} setup${good.length > 1 ? 's are' : ' is'} tradable today: ${good.map(r => esc(r.label)).join(', ')}.` : 'No setup is tradable today.'}</b> ${good.length ? '' : `With entries you can really get (an order resting at the line, or the next morning's open) none of the six setups beat simply buying on any day, over ${lab.length ? lab[lab.length - 1].all.n : 0} baseline trades on ${(S.lab || { pool: [] }).pool.length} names. The quick-trade pot stays unspent until one earns it.`} Every fill is logged to the paper record below so a setup can prove itself first.</div>
      <div class="scroll"><table class="tat lab"><thead><tr><th>Setup</th><th>Entry</th><th>Trades</th><th>Wins</th><th>Average result</th><th>vs any day</th><th>Tide ${esc(tk)}</th><th>Verdict</th></tr></thead><tbody>
      ${lab.map(r => `<tr class="${r.tradable ? 'ok' : r.setup === 'anyday' ? 'base' : 'no'}"><td title="${esc(r.what)}"><b>${esc(r.label)}</b></td><td>${esc(r.how)}</td><td class="num">${r.all.n}</td><td class="num">${r.all.winRate}%</td><td class="num">${r.all.avgR >= 0 ? '+' : ''}${r.all.avgR.toFixed(2)}R</td><td class="num">${r.all.edge == null ? '—' : (r.all.edge >= 0 ? '+' : '') + r.all.edge.toFixed(2) + 'R'}</td><td class="num">${r[tk] && r[tk].n ? (r[tk].avgR >= 0 ? '+' : '') + r[tk].avgR.toFixed(2) + 'R <small>of ' + r[tk].n + '</small>' : '—'}</td><td>${r.setup === 'anyday' ? 'the bar to beat' : r.tradable ? (r.thin ? 'tradable, thin edge' : 'tradable') : 'no edge'}</td></tr>`).join('')}</tbody></table></div>
      <p class="muted small">One trade: stop one typical daily range below the entry, target two above (2 for 1), out after 15 sessions. R is the amount risked, so +0.10R means ten sen earned per ringgit risked, on average. A 2-for-1 trade needs to win more than 33% of the time just to break even. Four years of daily bars, no look-ahead, no costs.</p>
      ${orders.length ? `<h4 class="sub">Order sheet: where a limit order would rest</h4><div class="scroll"><table class="tat"><thead><tr><th>Name</th><th>Limit at</th><th>From price</th><th>Stop</th><th>Target</th><th>Size for ${rm(cap ? cap.riskPerTrade : null)} at risk</th><th>Status</th></tr></thead><tbody>
      ${orders.map(o => `<tr class="${o.tradable && !o.blocked ? 'ok' : 'no'}${(P.find(r => r.ticker === o.ticker) || {}).pos ? ' h' : ''}"><td><b>${esc(shortT(o.ticker))}</b> <small>${esc(o.kind)}</small></td><td class="num">${num(o.entry)}</td><td class="num">${o.away == null ? '—' : o.away + '%'}</td><td class="num">${num(o.stop)}</td><td class="num">${num(o.target)}</td><td class="num amt">${o.shares == null ? '—' : o.shares + ' sh · RM ' + o.sizeMYR.toLocaleString('en-US')}</td><td>${o.blocked ? 'blocked: ' + esc(o.blocked) : o.tradable ? 'tradable' : 'watch only: no edge'}</td></tr>`).join('')}</tbody></table></div>` : ''}
      <p class="small"><b>Paper record</b> since ${rec.since ? esc(fmtDate(rec.since)) : 'today'}: ${rec.closed || 0} closed trade${rec.closed === 1 ? '' : 's'} on tradable setups (${rec.wins || 0} won, ${(rec.totalR || 0) >= 0 ? '+' : ''}${(rec.totalR || 0).toFixed(2)}R), ${rec.open || 0} open.</p></section>`;

    const V = B.voices || [], ch = B.chatter || [], RH = B.rosterHealth || { seats: [], cited: [] };
    const role = h => { const a = K.analysts.find(x => x.handle === h); return a && a.role ? a.role : ''; };
    const mx = Math.max(1, ...ch.map(c => c.share));
    const voices = `<section class="dsec cc-sec" id="cc-voices"><h2>Voices</h2>
      ${V.length ? `<div class="cards v">${V.map(v => `<div class="vc"><div class="nc-top"><b>@${esc(v.handle)}</b><span>${esc(role(v.handle))}</span><em class="stt d-${esc(v.doing.replace(' ', '-'))}">${esc(v.doing)}</em></div><p>${esc(v.note)} ${link(v.url, 'post')}</p>${v.change ? `<p class="small"><b>Changed ${v.change.date ? fmtDate(v.change.date) : ''}:</b> ${esc(v.change.text)}</p>` : ''}${v.conflict ? `<p class="small flag">Conflict of interest: ${esc(v.conflict)}</p>` : ''}</div>`).join('')}</div>` : '<p class="muted small">What each seat is doing (long, hedged, adding, raising cash), with changes and conflicts of interest, is written by the weekly memo. The first one under the new rules is due 14 Nov 2026.</p>'}
      <h4 class="sub">Hedge chatter</h4><p class="muted small">Share of the roster's own posts each week that talk about hedges, shorts or raising cash. A rising bar means the voices are getting defensive.</p>
      <div class="chat">${ch.map(c => `<div title="${c.hedge} of ${c.posts} posts"><i style="height:${Math.round(c.share / mx * 100)}%"></i><b>${c.share}%</b><small>${esc(fmtDate(c.week).replace(/ \d{4}$/, ''))}</small></div>`).join('')}</div>
      <h4 class="sub">Roster health, last 31 days</h4>
      <div class="scroll"><table class="tat"><thead><tr><th>Seat</th><th>Role</th><th>Posts</th><th>Replies</th><th>Median length</th><th>On your names</th><th>Hedge talk</th><th>Hit rate</th><th>Edge vs ${esc(K.bench)}</th></tr></thead><tbody>
      ${RH.seats.map(x => `<tr><td>@${esc(x.handle)}</td><td>${esc(role(x.handle))}</td><td class="num">${x.posts}</td><td class="num">${x.replies}</td><td class="num">${x.medianLen}</td><td class="num">${x.onYourNames}</td><td class="num">${x.hedgeTalk}</td><td class="num">${x.hitRate == null ? '—' : x.hitRate + '%'}</td><td class="num">${pct(x.avgEdge)}</td></tr>`).join('')}</tbody></table></div>
      ${RH.cited.length ? `<p class="small muted">Outside accounts your roster cites most: ${RH.cited.map(c => `@${esc(c.handle)} (${c.bySeats} seats, ${c.times}×)`).join(' · ')}.</p>` : ''}</section>`;

    const hunt = (B.hunt || []).length ? `<h4 class="sub">Hunt list: names you do not own yet</h4><div class="cards v">${B.hunt.map(h => `<div class="vc"><div class="nc-top"><b>${esc(h.ticker)}</b><span>${esc(h.name)}</span></div><p>${esc(h.why)}</p><p class="small"><b>Becomes a shot when:</b> ${esc(h.trigger)}</p><p class="small muted">${Object.entries(h.checks).map(([k, v]) => `<b>${esc(k)}</b>: ${esc(v)}`).join(' · ')}</p></div>`).join('')}</div>` : '';
    // My book shows bar, today, lanes and trades; Workings shows the voices.
    return {
      bar, today, trades, voices,
      lanes: lane('cc-fund', 'Fund', 'The long-term ETF sleeve, bought in steps from the fund pot. The lab below it compares three ways of stepping in on the same history.', P.filter(r => r.sleeve === 'fund'), fundLab) +
        lane('cc-shots', 'Shots', 'Names that could multiply. Each add is one of three steps: at the buy line, at the add line, and the last only after a milestone passes.', P.filter(r => r.sleeve === 'shot'), hunt + oth) +
        lane('cc-core', 'Core list', 'The desk’s scored calls and large caps, sized from the fund pot.', P.filter(r => r.sleeve === 'core' || !r.sleeve))
    };
  }

  // "Hide holdings": one switch for screen sharing; remembered per browser.
  let hideHold = false;
  try { hideHold = localStorage.getItem('aie-hide-holdings') === '1'; } catch (e) { /* storage blocked */ }
  function applyHold() { document.body.classList.toggle('hide-holdings', hideHold); }

  // A horizontal ladder: add zone, accumulate zone, hold band, stop-adding, trim, with today's price marked.
  // With `chartOpt` the bar becomes a real price chart (zoneChart) above the same legend.
  function ladder(t, lv, action, chartOpt) {
    const watch = action && action !== 'accumulate' && action !== 'holding';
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
  function renderDesk() {
    if (!K || !K.memos || !K.memos.length) {
      $('#memo').innerHTML = '<p class="empty">No desk memo yet. The collector is gathering posts; the first memo appears after the weekly run.</p>';
      return;
    }
    const m = K.memos[Math.min(deskIdx, K.memos.length - 1)];
    const open = {}; K.calls.filter(c => !c.closed).forEach(c => { open[c.ticker] = c; });
    const handles = K.analysts.map(a => a.handle);
    const pick = K.memos.length > 1 ? `<select id="memo-pick" aria-label="Memo date">${K.memos.map((x, i) => `<option value="${i}"${i === deskIdx ? ' selected' : ''}>${fmtDate(x.date)}</option>`).join('')}</select>` : '';

    const acc = m.accumulate.map(a => {
      const c = open[a.ticker];
      return `<article class="idea ${esc(a.action)}">
        <div class="idea-head">${tick(a.ticker)}<h3>${esc(a.name)}</h3><span class="pill act-${esc(a.action)}">${esc(a.action)}</span><span class="conf">${esc(a.confidence)} confidence</span></div>
        <p class="thesis">${esc(a.thesis)}</p>
        <dl class="kv">
          <dt>Why it's cheap</dt><dd>${esc(a.whyCheap)}</dd>
          <dt>Valuation</dt><dd>${esc(a.valuation.text)} ${link(a.valuation.source)}</dd>
          <dt>Catalyst</dt><dd>${esc(a.catalyst)}</dd>
          <dt>Accumulate zone</dt><dd>${a.levels ? ladder(a.ticker, a.levels, a.action, { w: 600, h: 190, days: 130, labels: true, call: c }) : ''}${taBlock(a.ticker)}<details class="zone-text"><summary>The memo's reasoning behind the lines</summary>${esc(a.zone)}</details></dd>
          <dt>Kills the idea</dt><dd>${esc(a.invalidation)}</dd>
          ${a.premortem ? `<dt>How it loses money</dt><dd class="premortem">${esc(a.premortem)}</dd>` : ''}
          ${a.test ? `<dt>${a.action === 'watch' ? 'Re-entry test' : 'What decides it'}</dt><dd>${esc(a.test.metric)}: ${esc(a.test.threshold)}${a.test.by ? ' · by ' + fmtDate(a.test.by) : ''} ${link(a.test.source, a.test.sourceName)}</dd>` : ''}
          ${c ? `<dt>Scorecard</dt><dd>Opened ${fmtDate(c.opened)} at ${num(c.refPrice)} ${esc(c.currency || '')} · now ${num(c.lastPrice)} · ${pct(c.ret)} vs ${esc(K.bench)} ${pct(c.benchRet)}</dd>` : ''}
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

    const TR = (K.track || []).filter(a => a.calls);
    const track = TR.length ? `<div class="scroll"><table class="track"><thead><tr><th>Analyst</th><th>Stances</th><th>Scored</th><th>Avg edge vs ${esc(K.bench)}</th><th>Hit rate</th><th>Best / worst call so far</th></tr></thead><tbody>${
      TR.map(a => {
        const sc = a.rows.filter(r => r.edge != null).sort((x, y) => y.edge - x.edge);
        const bw = sc.length ? `${esc(sc[0].ticker)} ${pct(sc[0].edge)}${sc.length > 1 ? ` · ${esc(sc[sc.length - 1].ticker)} ${pct(sc[sc.length - 1].edge)}` : ''}` : '<span class="muted">—</span>';
        return `<tr><td>@${esc(a.handle)}</td><td class="num">${a.calls}</td><td class="num">${a.scored}</td><td class="num">${pct(a.avgEdge)}</td><td class="num">${a.hitRate == null ? '—' : a.hitRate + '%'}</td><td>${bw}</td></tr>`;
      }).join('')}</tbody></table></div>` : '<p class="muted">No stances recorded yet.</p>';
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
        <p class="muted small">Pick a shock. Names are ordered by how directly it hits them (the desk's judgement, 0 to 3, not measured) and then by how close they already sit to their buy line. No return is forecast: it shows where the book is exposed and which named test would tell you first.</p>
        <div class="shocks" role="tablist">${SH.map(x => `<button role="tab" data-shock="${esc(x.id)}" aria-selected="${x.id === stressId}">${esc(x.label)}</button>`).join('')}</div>
        <p class="shock-text">${esc(sh.text)}</p>
        <p class="shock-sum"><b>${calls} of ${openCalls}</b> open call${calls === 1 ? ' is' : 's are'} directly exposed (2 or 3), and <b>${safe.length}</b> row${safe.length === 1 ? '' : 's'} on the list ${safe.length === 1 ? 'is' : 'are'} untouched.</p>
        <div class="scroll"><table class="stress"><tbody>${rows.map(r => `<tr class="st-row act-${esc(r.a.action)}"><td>${tick(r.a.ticker)}</td><td>${esc(r.a.name)}</td><td class="exp x${r.x}" title="exposure ${r.x} of 3">${'●'.repeat(r.x)}${'○'.repeat(3 - r.x)}</td><td class="num">${r.d == null ? '<span class="muted">no price</span>' : r.d <= 0 ? 'in zone' : '+' + r.d.toFixed(1) + '% to buy line'}</td><td class="muted small">${r.a.test ? esc(r.a.test.metric) : esc(r.a.invalidation)}</td></tr>`).join('')}</tbody></table></div>
      </section>`;
    })() : '';

    const next = K.memos[Math.max(deskIdx - 1, 0)];
    const evs = (K.events || []).filter(e => e.date >= m.date && (deskIdx === 0 || e.date < next.date)).sort((x, y) => y.date.localeCompare(x.date));
    const VER = { confirms: 'Confirms the call', mixed: 'Mixed', breaks: 'Breaks the call' };
    const heldNow = new Set(m.accumulate.filter(a => a.action === 'holding').map(a => a.ticker));
    const events = evs.map(e => `<article class="event ${esc(e.verdict)}${heldNow.has(e.ticker) ? ' ev-holding' : ''}">
        <div class="idea-head">${tick(e.ticker)}<h3>${esc(e.event)}</h3><span class="pill ver-${esc(e.verdict)}">${VER[e.verdict]}</span><time>${fmtDate(e.date)}</time></div>
        <p class="thesis">${esc(e.headline)}</p>${paras(e.summary)}
        ${(e.numbers || []).length ? `<ul class="nums">${e.numbers.map(n => `<li>${esc(n.text)} ${link(n.source)}</li>`).join('')}</ul>` : ''}
        ${e.callImpact ? `<p><b>Call:</b> ${esc(e.callImpact)}</p>` : ''}
        ${e.levels ? ladder(e.ticker, e.levels, 'accumulate', { w: 600, h: 170, days: 90, labels: true }) : ''}
        <div class="idea-foot">${(e.sources || []).map(u => link(u)).join(' ')}</div></article>`).join('');

    const alerts = deskIdx === 0 ? (K.alerts || []).slice(0, 6) : [];
    // A change line mentions a holding if it names one (ticker or name) or says "holding".
    const heldNames = m.accumulate.filter(a => a.action === 'holding').flatMap(a => [a.ticker, a.name.split(' (')[0]]);
    const heldText = t => /holding/i.test(t) || heldNames.some(n => t.includes(n));
    const kinds = {}; (K.changes || []).forEach(c => { kinds[c.kind] = (kinds[c.kind] || 0) + 1; });
    const KIND = { open: 'opened', close: 'closed', new: 'new', drop: 'dropped', move: 'level moves', flip: 'flips', event: 'event updates' };
    const changes = deskIdx === 0 && (K.changes || []).length ? `<details class="dsec changed" id="d-changed"><summary><h2>What changed</h2><span class="chg-sum">${Object.keys(kinds).map(k => `<b class="k-${esc(k)}">${kinds[k]} ${KIND[k] || k}</b>`).join('')}${alerts.length ? `<b class="k-alert">${alerts.length} price alerts</b>` : ''}</span></summary>
        <ul class="chg">${K.changes.map(c => `<li class="k-${esc(c.kind)}${heldText(c.text) ? ' h' : ''}">${esc(c.text)}</li>`).join('')}</ul>
        ${alerts.length ? `<h4 class="sub">Price alerts</h4><ul class="chg">${alerts.map(a => `<li class="k-alert${heldNow.has(a.ticker) ? ' h' : ''}"><time>${esc(fmtMYT(a.at))}</time> ${esc(a.text)}</li>`).join('')}</ul>` : ''}
      </details>` : '';

    const mk = m.market;
    const movers = (mk.movers || []).length ? `<table class="movers"><tbody>${mk.movers.map(x => `<tr><td>${tick(x.ticker)}</td><td class="num">${pct(x.chg1w)}</td><td>${esc(x.why || '')} ${link(x.source)}</td></tr>`).join('')}</tbody></table>` : '';
    const posn = (mk.positioning || []).length ? `<ul class="devlist">${mk.positioning.map(x => `<li>${esc(x.text)} ${link(x.source)}</li>`).join('')}</ul>` : '';
    const cal = (mk.calendar || []).length ? `<ul class="devlist">${mk.calendar.map(x => `<li><time>${fmtDate(x.date)}</time>${esc(x.event)} ${link(x.source)}</li>`).join('')}</ul>` : '';

    const cc = deskIdx === 0 ? commandCentre() : null;
    $('#memo').innerHTML = `
      <header class="pg-head"><div class="memo-meta">Workings · the full memo of ${fmtDate(m.date)} · posts ${fmtDate(m.window.from)} to ${fmtDate(m.window.to)} ${pick}</div>
      <h1 class="headline">${esc(m.headline)}</h1>
      <p class="dek">Everything behind This week: the memo in full, the analysts, the labs and the pushback. Each section starts folded; tap a heading or a button to open it.</p></header>
      <nav class="dnav" aria-label="Memo sections">${[changes && ['d-changed', 'Changes'], events && ['d-since', 'Since'], ['d-picture', 'Picture'], ['d-list', 'Every name'], ['d-board', 'Analyst board'], cc && ['cc-voices', 'Voices'], ['d-track', 'Analyst record'], stress && ['d-stress', 'Stress test'], deskIdx === 0 && K.ta && ['d-lab', 'Level lab'], ['d-wrap', 'Market'], ['d-pushback', 'Pushback'], m.flags.length && ['d-flags', 'Flags']].filter(Boolean).map(([id, l]) => `<button data-jump="${id}">${l}</button>`).join('')}</nav>
      ${changes}
      ${events ? `<section class="dsec" id="d-since"><h2>Since this memo</h2><p class="muted small">Event updates between weekly memos. They can move the alert levels; only the weekly memo opens or closes calls.</p>${events}</section>` : ''}
      <section class="dsec" id="d-picture"><h2>1 · The supply-chain picture</h2>
        <div class="two"><div><h4>Now</h4>${paras(m.picture.now)}</div><div><h4>Next</h4>${paras(m.picture.next)}</div></div></section>
      <section class="dsec" id="d-list"><h2>2 · Accumulate list</h2>
        <p class="muted small">Research support, not advice. Prices from your Google Sheet${K.pricesAsOf ? ' as of ' + esc(K.pricesAsOf.slice(0, 10)) : ''}.</p>${acc}</section>
      <section class="dsec" id="d-board"><h2>3 · Analyst board</h2><p class="muted small">Each cell links to the post. <b>Lean</b> counts the heads, then re-weights each by that analyst's record against ${esc(K.bench)}: weight 1 until 8 scored calls, then 1 + average edge ÷ 20, held between 0.25 and 1.5. A lean that flips the headcount means the track record disagrees with the crowd. It is a rule of thumb, not a forecast.</p>${board}</section>
      ${cc ? cc.voices : ''}
      <section class="dsec" id="d-track"><h2>Analyst track record</h2><p class="muted small">Every stance on the board, from the day it was first recorded, against ${esc(K.bench)}. A bull call earns the stock's move minus ${esc(K.bench)}'s; a bear call the reverse; mixed calls are not scored. Local-currency returns, adjusted for share splits.${young ? ' Everything was recorded this week, so it all reads 0% for now; it fills in as prices move.' : ''}</p>${track}</section>
      ${stress}
      ${deskIdx === 0 ? levelLab() : ''}
      <section class="dsec" id="d-wrap"><h2>4 · Market wrap</h2>${paras(mk.summary)}${movers}${posn ? '<h4 class="sub">Positioning: squeeze or re-rating?</h4>' + posn : ''}${cal ? '<h4 class="sub">Coming up</h4>' + cal : ''}</section>
      <section class="dsec pushback" id="d-pushback"><h2>The desk's pushback</h2><p class="muted small">Every analyst on the roster leans bullish. This is the other side.</p>${paras(m.pushback)}</section>
      ${m.flags.length ? `<section class="dsec" id="d-flags"><h2>Flags</h2><ul>${m.flags.map(f => `<li>${esc(f)}</li>`).join('')}</ul></section>` : ''}
      <p class="muted small">Collector last ran ${K.collectorLastRun ? esc(fmtMYT(K.collectorLastRun)) : 'never'} · following ${K.analysts.map(a => '@' + esc(a.handle)).join(', ')}</p>`;
    // Every section starts folded: tap a heading (or a button in the bar) to open one.
    document.querySelectorAll('#memo > section.dsec, #memo > details.dsec').forEach(el => {
      if (el.tagName === 'DETAILS') return;
      const h = el.querySelector('h2'); if (!h) return;
      el.classList.add('fold'); h.setAttribute('role', 'button'); h.setAttribute('tabindex', '0'); h.setAttribute('aria-expanded', 'false');
    });
    motion($('#memo'));
    const sel = $('#memo-pick');
    if (sel) sel.addEventListener('change', () => { deskIdx = +sel.value; renderDesk(); window.scrollTo(0, 0); });
  }

  // ---------- This week · Record · My book ----------
  // This week is the issue: one verdict, what changed, the calls, the record, where the squeeze is, what is next.
  // It shows only the desk's own calls and watch names: holdings, the fund plan and every amount live in My book.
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

  function renderWeek() {
    const el = $('#week');
    if (!K || !K.memos || !K.memos.length) { noDesk(el); return; }
    const m = K.memos[Math.min(deskIdx, K.memos.length - 1)], latest = deskIdx === 0;
    const calls = m.accumulate.filter(isCall), watch = m.accumulate.filter(isWatch);
    const states = calls.map(a => callState(m, a, latest).state);
    const v = verdict(m, latest, states);
    const td = latest ? B.tide : null;
    const nextMemo = deskIdx > 0 ? K.memos[deskIdx - 1].date : '9999-12-31';
    const since = (K.events || []).filter(e => e.date > m.date && e.date < nextMemo && !isMine(m, e.ticker)).sort((a, b) => b.date.localeCompare(a.date));
    const VER = { confirms: 'Confirms', mixed: 'Mixed', breaks: 'Breaks the call' };
    const st = recordStats();
    const from = latest ? todayMYT : m.date;
    const up = [];
    (m.market.calendar || []).forEach(x => { if (x.date >= from && !(x.ticker && isMine(m, x.ticker))) up.push({ date: x.date, text: x.event, t: x.ticker, src: x.source }); });
    calls.concat(watch).forEach(a => { if (a.test && a.test.by && a.test.by >= from && !up.some(u => u.t === a.ticker && u.date === a.test.by)) up.push({ date: a.test.by, text: `${a.name.split(' (')[0]}'s test: ${a.test.metric}`, t: a.ticker, src: a.test.source }); });
    up.sort((p, q) => p.date.localeCompare(q.date));
    const layers = {};
    calls.concat(watch).forEach(a => { const c = byTicker[a.ticker], l = c ? c.layer : '_'; (layers[l] = layers[l] || []).push(a); });
    const squeeze = D.layers.filter(l => layers[l.id]).map(l => {
      const [what, why] = l.constraint.split(/(?<=\.)\s/);
      return `<a class="sq" href="#map" data-layer="${esc(l.id)}"><b>${esc(l.name)}</b><em>${esc(what)}</em>${why ? `<span>${esc(why)}</span>` : ''}<small>${layers[l.id].map(a => esc(a.name.split(' (')[0])).join(' · ')}</small></a>`;
    }).join('');

    const chainP = chainHero(calls.concat(watch).map(a => a.ticker), 'listed names');
    el.innerHTML = `<article class="issue">
      <header class="lt-head"><p class="lt-eyebrow">Week ${isoWeek(m.date)} · ${fmtDate(m.date)}${latest ? '' : ' · past issue'}</p><h1 class="lt">This week</h1></header>
      ${storiesRow(m)}
      <header class="pg-head hero"><div class="memo-meta">Weekly note · ${fmtDate(m.date)} · posts ${fmtDate(m.window.from)} to ${fmtDate(m.window.to)} ${issuePick('issue-pick')}</div>
        <p class="kicker"><span class="n">1</span>The verdict</p>
        <h1 class="verdict">${v || esc(m.headline)}</h1>
        ${v ? `<p class="dek">${esc(m.headline)}</p>` : ''}
        ${td ? `<p class="tide-line"><span class="pill-dot t-${esc(td.state)}"><i></i>${esc(td.rule || '')}</span> <span class="muted small">${esc(td.text || '')}</span></p>` : ''}
        ${since.length ? `<div class="since"><b>Since this issue</b><ul>${since.map(e => `<li><time>${fmtDate(e.date)}</time> <span class="tkr">${esc(shortT(e.ticker))}</span> <span class="vpill ver-${esc(e.verdict)}">${VER[e.verdict] || esc(e.verdict)}</span> ${esc(e.headline)}</li>`).join('')}</ul></div>` : ''}
      </header>
      ${chainP ? `<div class="chain-card"><span class="t-lab">Where the calls sit on the chain</span>${chainP}</div>` : ''}

      <section class="isec flat"><h2><span class="n">2</span>What changed</h2>
        <div class="xcards">${m.picture.now.map((p, i) => `<div class="xcard"><span class="xc-n">${String(i + 1).padStart(2, '0')}<small> / ${m.picture.now.length}</small></span><p>${lead(p)}</p></div>`).join('')}</div></section>

      <section class="isec" id="w-calls"><h2><span class="n">3</span>The calls</h2>
        <p class="sec-note">${calls.length} name${calls.length === 1 ? '' : 's'}, at most five. ${latest ? `States are live at ${esc(fmtMYT(K.pricesAsOf))}; the case is the issue's.` : 'As written that week.'} Each one says what would prove it wrong.</p>
        ${calls.map(a => callSheet(m, a, latest)).join('') || '<p class="muted">Nothing meets the bar this week.</p>'}
        ${watch.length ? `<div class="also"><b>Also watching</b>${watch.map(a => `<p><a href="#c/${encodeURIComponent(a.ticker)}">${esc(a.name.split(' (')[0])}</a>: ${a.levels && a.levels.buyBelow != null ? `revisit at ${num(a.levels.buyBelow)} ${esc(a.levels.currency || '')}. ` : ''}${a.test ? `Back on the list only if ${esc(a.test.metric)}: ${esc(a.test.threshold)}.` : esc(a.invalidation)}</p>`).join('')}</div>` : ''}
      </section>

      <section class="isec rec-sec"><h2><span class="n">4</span>The record, losses included</h2>
        <p class="sec-note">Every call since ${st.rows.length ? fmtDate(st.rows.map(r => r.opened).sort()[0]) : 'the start'}, marked against ${esc(K.bench)} at ${esc(fmtMYT(K.pricesAsOf))}.</p>
        ${st.n ? bigNumbers(st) + recordTable(st.rows, true) : '<p class="muted">No calls yet.</p>'}
        <p class="note">${honesty(st)}</p>
        <a class="sh-more" href="#record">The full record, with the chart and every line the desk has drawn →</a></section>

      <section class="isec"><h2><span class="n">5</span>Where the squeeze is</h2>
        <p class="sec-note">The parts of the chain these calls rest on, and what is short in each. Tap one to open it on the map.</p>
        <div class="squeeze">${squeeze}</div></section>

      <section class="isec"><h2><span class="n">6</span>Coming up</h2>
        <ul class="wlist next-p">${m.picture.next.map(p => `<li>${lead(p)}</li>`).join('')}</ul>
        ${up.length ? `<table class="cal"><tbody>${up.slice(0, 8).map(x => `<tr><td class="num">${fmtDate(x.date).replace(/ \d{4}$/, '')}</td><td>${x.t ? `<span class="tkr">${esc(shortT(x.t))}</span> ` : ''}${esc(x.text)}</td><td class="r">${link(x.src, 'source')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted small">Nothing dated after today in this issue.</p>'}
      </section>
      <footer class="issue-foot">Research support, not advice. Every figure links to its source; prices from the Google Sheet. Your holdings, pots and money are in My book and never appear on this page.</footer>
    </article>`;
    motion(el);
    const sel = $('#issue-pick');
    if (sel) sel.addEventListener('change', () => { deskIdx = +sel.value; renderWeek(); window.scrollTo(0, 0); });
  }

  function renderRecord() {
    const el = $('#record');
    if (!K || !K.memos || !K.memos.length) { noDesk(el); return; }
    const st = recordStats(), m = K.memos[0];
    const listed = Object.assign({}, m, { accumulate: m.accumulate.filter(a => isCall(a) || isWatch(a)) });
    el.innerHTML = `<header class="pg-head"><p class="kicker">The record · marked at ${esc(fmtMYT(K.pricesAsOf))}</p>
        <h1>Every call, <strong>losses included.</strong></h1>
        <p class="dek">${st.n} call${st.n === 1 ? '' : 's'} since ${st.rows.length ? fmtDate(st.rows.map(r => r.opened).sort()[0]) : 'the start'}, each marked against ${esc(K.bench)} from the day it opened. A record you can check is the reason to read the rest.</p></header>
      ${st.n ? bigNumbers(st) : ''}
      <section class="isec"><h2>Each call against ${esc(K.bench)}</h2><p class="sec-note">Each call's return minus ${esc(K.bench)}'s since it opened, in points. Above the line is beating the index. Daily closes; hover for the date.</p>${callsChart() || '<p class="muted small">No price history yet.</p>'}</section>
      <section class="isec"><h2>The scorecard</h2>${st.n ? recordTable(st.rows, false) : '<p class="muted">No calls yet.</p>'}<p class="note">${honesty(st)}</p></section>
      ${zoneHistory(listed)}
      <p class="muted small">Analysts' own records sit in Workings, under Analyst record.</p>`;
    motion(el);
  }

  function renderBook() {
    const el = $('#book');
    if (!K || !K.memos || !K.memos.length) { noDesk(el); return; }
    const cc = commandCentre(), m = K.memos[0];
    el.innerHTML = `<header class="pg-head"><p class="kicker">Private to you · prices ${esc(fmtMYT(K.pricesAsOf))}</p>
        <h1>My book</h1>
        <p class="dek">Your money, your three pots and every name you hold or plan, against its lines. Nothing here appears in This week or Record. "Hide holdings" clears it for screen sharing.</p></header>
      <nav class="dnav" aria-label="My book sections">${[cc && ['cc-today', 'Today'], cc && ['cc-fund', 'Fund'], cc && ['cc-shots', 'Shots'], cc && ['cc-core', 'Core list'], cc && ['cc-trades', 'Quick trades'], ['d-cockpit', 'Every chart']].filter(Boolean).map(([id, l]) => `<button data-jump="${id}">${l}</button>`).join('')}</nav>
      ${cc ? `<div class="cc" id="d-command">${cc.bar}${cc.today}${cc.lanes}${cc.trades}</div>` : '<p class="muted">No portfolio summary yet (desk/money.py).</p>'}
      ${cockpit(m)}`;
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
  // no holdings, amounts, zones or entry prices ever reach this file.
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
  function renderPubWeek() {
    const el = $('#week');
    const m = P.issues[Math.min(pubIdx, P.issues.length - 1)], latest = pubIdx === 0;
    const mk = m.market || {}, st = pubStats();
    const from = latest ? todayMYT : m.date;
    const cal = (mk.calendar || []).filter(x => x.date >= from).sort((a, b) => a.date.localeCompare(b.date));
    const voices = (m.voices || []).filter(v => v.note);
    const chain = chainHero(m.board.map(b => b.ticker).concat((mk.movers || []).map(x => x.ticker)));
    const all = m.board.flatMap(b => b.views), nb = all.filter(v => v.stance === 'bull').length, ns = all.filter(v => v.stance === 'bear').length, nm = all.length - nb - ns;
    const hot = m.board.map(b => ({ t: b.ticker, bu: b.views.filter(v => v.stance === 'bull').length, be: b.views.filter(v => v.stance === 'bear').length })).filter(x => x.bu && x.be).sort((a, b) => (b.bu + b.be) - (a.bu + a.be))[0];
    const nxt = cal[0], dn = nxt ? daysTo(nxt.date) : null;
    const other = (m.pushback || [])[0], otherLine = other ? (other.match(/^.+?[.!?](?=\s|$)/) || [other])[0] : '';
    const handles = new Set(all.map(v => v.handle).concat(voices.map(v => v.handle)));
    let n = 0; const N = () => `<span class="n">${String(++n).padStart(2, '0')}</span>`;
    el.innerHTML = `<article class="issue ${mode === 'skim' ? 'skim' : ''}">
      <header class="lt-head"><p class="lt-eyebrow">Week ${isoWeek(m.date)} · ${fmtDate(m.date)}${latest ? '' : ' · past issue'}</p><h1 class="lt">This week</h1></header>
      ${storiesRow(m)}
      <section class="hero" aria-label="This week's read">
        <div class="hero-top"><span class="status" id="read-status"><i></i><em>reading the week</em></span><span class="hero-wk">W${isoWeek(m.date)}</span></div>
        <h2 class="verdict">${m.headline ? lead(m.headline) : 'This week on the AI supply chain.'}</h2>
        <p class="hero-meta">${m.window ? `Posts ${fmtDate(m.window.from).replace(/ \d{4}$/, '')} to ${fmtDate(m.window.to)} · ` : ''}${handles.size} analysts · ${m.board.length} names</p>
        <p class="hero-dek">Analysts on X who follow the AI hardware chain, sceptics included, read and argued with. Every figure links to its source. Research, not advice.</p>
      </section>
      <div class="bento">
        <a class="tile t-rec" href="#record"><span class="t-lab">Record</span>${st.n ? ringTile(st.ahead, st.n) : '<b class="t-big">—</b>'}<span class="t-cap">calls ahead of ${esc(P.bench)}</span>${st.n ? `<span class="t-sub ${st.avg >= 0 ? 'up' : 'dn'}">${sgn(st.avg)} pts on average</span>` : ''}</a>
        <a class="tile t-cal" href="#" data-jump="sec-cal"><span class="t-lab">Next date</span>${nxt ? `${calPage(nxt.date)}<span class="t-cap">${dn <= 0 ? 'Today' : dn === 1 ? 'Tomorrow' : 'In ' + dn + ' days'}${nxt.ticker ? ' · <b>' + esc(shortT(nxt.ticker)) + '</b>' : ''}</span><span class="t-sub clamp">${esc(nxt.event)}</span>` : '<b class="t-big">—</b><span class="t-cap">Nothing dated ahead</span>'}</a>
        <a class="tile t-bal" href="#" data-jump="sec-board"><span class="t-lab">Bulls and bears</span>
          <span class="bal-big"><span><b class="up">${nb}</b>bull</span><span><b>${nm}</b>mixed</span><span><b class="dn">${ns}</b>bear</span></span>
          <span class="bal"><i class="up" style="flex:${nb}"></i><i class="mx" style="flex:${nm}"></i><i class="dn" style="flex:${ns}"></i></span>
          ${hot ? `<span class="t-sub">Most fought over: <b>${esc(shortT(hot.t))}</b>, ${hot.bu} to ${hot.be}</span>` : ''}</a>
        ${otherLine ? `<a class="tile t-quote" href="#" data-jump="sec-other"><span class="t-lab">The other side</span><q>${esc(otherLine)}</q></a>` : ''}
      </div>
      ${chain ? `<div class="chain-card"><span class="t-lab">Where this week's names sit on the chain</span>${chain}</div>` : ''}
      ${m.now.length ? `<section class="isec flat" id="sec-changed"><h2>${N()}What changed</h2><div class="xcards">${m.now.map((p, i) => `<div class="xcard"><span class="xc-n">${String(i + 1).padStart(2, '0')}<small> / ${m.now.length}</small></span><p>${lead(p)}</p></div>`).join('')}</div></section>` : ''}
      <section class="isec" id="sec-board"><h2>${N()}Bulls against bears</h2>
        <p class="sec-note">Each name is a tug-of-war: bears pull left, bulls pull right, the knot shows who is ahead. Open a row for every view; tap a dot for the post.</p>${pubBoard(m)}</section>
      ${voices.length ? `<section class="isec voices" id="sec-voices"><h2>${N()}What the analysts are doing</h2>
        <p class="sec-note">Positioning and changes of mind matter more than any single post.</p>
        <div class="vgrid">${voices.map(v => `<div class="vcard" data-story="${STORY.findIndex(x => x.h === v.handle)}" style="--c:${hueOf(v.handle)}"><div class="v-top"><span class="av sm"><i>${esc(initials(v.handle))}</i></span>${who(v.handle)}${v.doing ? `<span class="pill">${esc(v.doing)}</span>` : ''}</div><p>${esc(v.note)}</p>${v.change ? `<p class="v-chg">Changed ${fmtDate(v.change.date)}: ${esc(v.change.text)}.</p>` : ''}${v.url ? link(v.url, 'post') : ''}</div>`).join('')}</div></section>` : ''}
      ${(mk.summary || []).length || (mk.movers || []).length ? `<section class="isec" id="sec-market"><h2>${N()}Market wrap</h2>${paras(mk.summary)}
        ${(mk.movers || []).length ? `<div class="movers-g">${mk.movers.map(x => `<div class="mv"><span class="mv-t">${pubTick(x.ticker)}</span><b class="${x.chg1w >= 0 ? 'up' : 'dn'}">${x.chg1w == null ? '—' : (x.chg1w >= 0 ? '+' : '−') + Math.abs(x.chg1w).toFixed(1) + '%'}</b><p>${esc(x.why || '')} ${link(x.source)}</p></div>`).join('')}</div>` : ''}
        ${(mk.positioning || []).length ? `<h4 class="sub">Positioning</h4><ul class="devlist">${mk.positioning.map(x => `<li>${esc(x.text)} ${link(x.source)}</li>`).join('')}</ul>` : ''}</section>` : ''}
      ${(m.pushback || []).length ? `<section class="isec pushback" id="sec-other"><h2>${N()}The other side</h2><p class="sec-note">The roster leans bullish. This is the case against it, written to be believed.</p>${paras(m.pushback)}</section>` : ''}
      <section class="isec" id="sec-cal"><h2>${N()}Coming up</h2>
        ${m.next.length ? `<ul class="wlist next-p">${m.next.map(p => `<li>${lead(p)}</li>`).join('')}</ul>` : ''}
        ${cal.length ? `<ol class="cal-line">${cal.slice(0, 8).map(x => { const d = daysTo(x.date); return `<li><span class="cl-d">${fmtDate(x.date).replace(/ \d{4}$/, '')}<small>${latest ? (d <= 0 ? 'today' : 'in ' + d + 'd') : ''}</small></span><span class="cl-e">${x.ticker ? `<b class="tkr">${esc(shortT(x.ticker))}</b> ` : ''}${esc(x.event)} ${link(x.source, 'source')}</span></li>`; }).join('')}</ol>` : '<p class="muted small">Nothing dated after this issue.</p>'}</section>
      <section class="isec rec-sec" id="sec-record"><h2>${N()}The record, losses included</h2>
        <p class="sec-note">Every call the desk has made, marked against ${esc(P.bench)}${P.pricesAsOf ? ` at ${esc(fmtMYT(P.pricesAsOf))}` : ''}.</p>
        ${st.n ? pubBig(st) + pubTable(st.rows) : '<p class="muted">No calls yet.</p>'}
        <a class="sh-more" href="#record">The full record, with each analyst's →</a></section>
      <footer class="issue-foot">Research support, not advice. Prices from a dated sheet snapshot; every other figure links to its source.</footer>
    </article>`;
    motion(el);
    // the one delight: the desk "reads" the week, then says what it read
    const sEl = $('#read-status');
    if (sEl) setTimeout(() => { sEl.classList.add('done'); sEl.querySelector('em').textContent = `read · ${handles.size} analysts · ${m.board.length} names`; }, REDUCED ? 0 : 1500);
  }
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

  // ---------- drawer ----------
  // Everything the desk knows about one ticker: call, zones on a price chart, live stances, event verdicts.
  function deskBlock(t) {
    if (!K || !K.memos || !K.memos.length) return '';
    const m = K.memos[0];
    const a = m.accumulate.find(x => x.ticker === t);
    const lv = LV[t] || (a && a.levels && Object.assign({ action: a.action }, a.levels));
    const calls = K.calls.filter(c => c.ticker === t);
    const open = calls.find(c => !c.closed);
    const evs = (K.events || []).filter(e => e.ticker === t).slice(0, 6);
    const views = (K.track || []).flatMap(x => x.rows).filter(r => r.ticker === t && !r.ended).sort((p, q) => q.lastSeen.localeCompare(p.lastSeen));
    const b = m.board.find(x => x.ticker === t);
    if (!a && !lv && !calls.length && !evs.length && !views.length && !b) return '';
    const VER = { confirms: 'confirms', mixed: 'mixed', breaks: 'breaks' };
    const hasHist = (HIST[t] || []).length > 4;
    return `<section class="desk-block">
      <div class="db-head"><h4>On the desk</h4>${a ? `<span class="pill act-${esc(a.action)}">${esc(a.action)}</span><span class="conf">${esc(a.confidence)} confidence · memo ${fmtDate(m.date)}</span>` : '<span class="conf">not on the latest list</span>'}</div>
      ${a ? `<p class="thesis">${esc(a.thesis)}</p>` : ''}
      ${lv ? (hasHist ? ladder(t, lv, lv.action || (a && a.action), { w: 520, h: 200, days: 190, labels: true, call: open }) : ladder(t, lv, lv.action || (a && a.action))) : ''}
      ${taBlock(t, true)}
      ${calls.map(c => `<p class="db-call">Call opened ${fmtDate(c.opened)} at ${num(c.refPrice)} ${esc(c.currency || '')}${c.closed ? `, closed ${fmtDate(c.closed.date)} at ${num(c.closed.price)}` : `, now ${num(c.lastPrice)}`} · ${pct(c.ret)} vs ${esc(K.bench)} ${pct(c.benchRet)}</p>`).join('')}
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
    if (!silent && location.hash.startsWith('#c/')) history.replaceState(null, '', '#' + view);
  }

  // ---------- routing ----------
  // Desk views need desk.js (private). The public site has the guide plus, from desk-public.js,
  // a public This week and Record; My book and Workings never appear there.
  const HAS_DESK = !!(K && K.memos && K.memos.length), HAS_PUB = !!P;
  const DESK_VIEWS = ['week', 'record', 'book', 'workings'], GUIDE_VIEWS = ['map', 'narratives', 'timeline'];
  const PUB_VIEWS = ['week', 'record'];
  const canShow = v => !DESK_VIEWS.includes(v) || HAS_DESK || (HAS_PUB && PUB_VIEWS.includes(v));
  const HOME = HAS_DESK || HAS_PUB ? 'week' : 'map';
  let view = HOME;
  function showView(v) {
    if (!canShow(v)) v = 'map';
    if (v !== view) window.scrollTo(0, 0);
    view = v;
    DESK_VIEWS.concat(GUIDE_VIEWS).forEach(id => { $('#view-' + id).hidden = id !== v; });
    const guide = GUIDE_VIEWS.includes(v);
    document.querySelectorAll('.tabs a').forEach(a => a.classList.toggle('on', a.dataset.view === v || (guide && a.dataset.view === 'map')));
    $('#guide-nav').hidden = !guide;
    document.querySelectorAll('#guide-nav a').forEach(a => a.classList.toggle('on', a.dataset.view === v));
    $('#meta').hidden = !guide;
    $('#nb-title').textContent = TITLE[v] || '';
    render();
  }
  function render() {
    const q = $('#q').value.trim();
    if (view === 'week') HAS_DESK ? renderWeek() : renderPubWeek();
    else if (view === 'record') HAS_DESK ? renderRecord() : renderPubRecord();
    else if (view === 'book') renderBook();
    else if (view === 'workings') renderDesk();
    else if (view === 'map') renderMap(q);
    else if (view === 'narratives') renderNarratives(pendingNarr);
    else renderTimeline(q);
    railToc(); onScrollProgress(); renderTool();
    if (view === 'map' && pendingLayer) { const id = pendingLayer; pendingLayer = ''; setTimeout(() => toLayer(id), 0); }
  }
  let pendingNarr = '';
  function route() {
    const h = location.hash.replace(/^#/, '');
    if (h.startsWith('c/')) { if ($('#view-' + view).hidden) showView(view); openCompany(decodeURIComponent(h.slice(2))); return; }
    closeDrawer(true);
    if (h.startsWith('n/')) { pendingNarr = decodeURIComponent(h.slice(2)); showView('narratives'); pendingNarr = ''; const el = $('#narr-' + CSS.escape(h.slice(2))); if (el) el.scrollIntoView({ block: 'start' }); return; }
    if (h.startsWith('timeline')) { tlNarr = h.includes('/') ? decodeURIComponent(h.split('/')[1]) : ''; showView('timeline'); return; }
    if (h === 'narratives') { showView('narratives'); return; }
    if (h === 'map') { showView('map'); return; }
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
    const nc = e.target.closest('[data-narr]');
    if (nc) { const el = document.getElementById('narr-' + nc.dataset.narr); if (el) { el.open = true; el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } return; }
    const dd = e.target.closest('[data-dev]');
    if (dd) { jumpDev(dd.dataset.dev); return; }
    const dm = e.target.closest('[data-memo]');
    if (dm) { deskIdx = +dm.dataset.memo; if (view === 'record') location.hash = 'workings'; else render(); window.scrollTo(0, 0); return; }
    const shk = e.target.closest('[data-shock]');
    if (shk) { stressId = shk.dataset.shock; const y = window.scrollY; renderDesk(); $('#d-stress').classList.add('open'); window.scrollTo(0, y); return; }
    if (e.target.closest('[data-hold]')) { hideHold = !hideHold; try { localStorage.setItem('aie-hide-holdings', hideHold ? '1' : '0'); } catch (err) { /* not remembered */ } applyHold(); render(); return; }
    const lb = e.target.closest('[data-lens]');
    if (lb) { lens = lb.dataset.lens; try { localStorage.setItem('aie-lens', lens); } catch (err) { /* not remembered */ } render(); return; }
    const cell = e.target.closest('.cell[data-layer], .fnode[data-layer]');
    if (cell) { const el = $('#layer-' + CSS.escape(cell.dataset.layer)); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    const fh = e.target.closest('.fold > h2, .fold > .cp-title');
    if (fh && !e.target.closest('button')) { const f = fh.parentElement; f.classList.toggle('open'); const h2 = f.querySelector('h2'); if (h2) h2.setAttribute('aria-expanded', f.classList.contains('open')); return; }
    const jump = e.target.closest('[data-jump]');
    if (jump) { const el = document.getElementById(jump.dataset.jump); if (el) { if (el.tagName === 'DETAILS') el.open = true; el.classList.add('open'); el.querySelectorAll('.fold').forEach(f => f.classList.add('open')); el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } return; }
    const chipEl = e.target.closest('.chip, .ch-name');
    if (chipEl) { location.hash = 'c/' + encodeURIComponent(chipEl.dataset.t); return; }
    const tag = e.target.closest('[data-n]');
    if (tag) { tlNarr = tag.dataset.n; if (view !== 'timeline') location.hash = 'timeline' + (tlNarr ? '/' + tlNarr : ''); else { history.replaceState(null, '', '#timeline' + (tlNarr ? '/' + tlNarr : '')); render(); } return; }
    if (e.target.closest('.close') || e.target === $('#backdrop')) { closeDrawer(); return; }
    const ql = e.target.closest('a[data-q]');
    if (ql) { $('#q').value = ql.dataset.q; }
    const ll = e.target.closest('a[data-layer]');
    if (ll) { closeDrawer(true); setTimeout(() => { const el = $('#layer-' + CSS.escape(ll.dataset.layer)); if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 0); }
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
  document.addEventListener('mousemove', onChartMove);
  window.addEventListener('scroll', () => { $('#tip').hidden = true; }, { passive: true });
  const setHdr = () => document.documentElement.style.setProperty('--hdr', $('.top').offsetHeight + 'px');
  window.addEventListener('resize', setHdr); setHdr();

  // ---------- the shell: rail (pages, issue index, the chain), command bar, keys, progress ----------
  function issueTickers() {
    if (HAS_DESK) { const m = K.memos[0]; return m.accumulate.filter(a => a.action !== 'holding').map(a => a.ticker); }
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
  function toLayer(id) { const el = $('#layer-' + CSS.escape(id)); if (!el) return; el.scrollIntoView({ block: 'start', behavior: REDUCED ? 'auto' : 'smooth' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  // reading progress under the top bar
  const prog = $('#progress i');
  function onScrollProgress() { const h = document.documentElement.scrollHeight - innerHeight; prog.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`; }
  window.addEventListener('scroll', onScrollProgress, { passive: true });

  // command bar
  let cmdItems = null, cmdSel = 0, cmdShown = [];
  function cmdIndex() {
    if (cmdItems) return cmdItems;
    const it = [];
    [['week', 'This week'], ['record', 'The record'], ['book', 'My book'], ['workings', 'Workings'], ['map', 'Guide: the map'], ['narratives', 'Guide: storylines'], ['timeline', 'Guide: timeline']]
      .filter(([v]) => canShow(v)).forEach(([v, l]) => it.push({ label: l, kind: 'Page', key: l.toLowerCase(), go: () => { location.hash = v; } }));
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
    const tab = { 1: 'week', 2: 'record', 3: 'book', 4: 'workings', 5: 'map' }[e.key];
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
    if (wk) { pubIdx = +wk.dataset.issue; renderPubWeek(); railToc(); window.scrollTo(0, 0); }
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
  // Night by default; a day look for bright rooms, remembered per browser.
  const themeBtn = $('#theme');
  const SUN = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>';
  const MOON = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/></svg>';
  function setThemeLabel() {
    const dark = document.documentElement.dataset.theme !== 'light';
    themeBtn.innerHTML = (dark ? SUN : MOON) + `<span>${dark ? 'Day' : 'Night'}</span>`;
    themeBtn.setAttribute('aria-label', dark ? 'Switch to day' : 'Switch to night'); themeBtn.setAttribute('aria-pressed', dark);
    const tc = document.querySelector('meta[name="theme-color"]'); if (tc) tc.content = dark ? '#070708' : '#f1f1f3';
  }
  themeBtn.addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme === 'light';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try { localStorage.setItem('aie-look', dark ? 'dark' : 'light'); } catch (e) { /* not remembered */ }
    setThemeLabel();
  });
  // phones: the large title gives way to a compact one in the top bar once it scrolls away
  const TITLE = { week: 'This week', record: 'Record', book: 'My book', workings: 'Workings', map: 'The chain', narratives: 'Storylines', timeline: 'Timeline' };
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
  applyHold();
  route();
})();
