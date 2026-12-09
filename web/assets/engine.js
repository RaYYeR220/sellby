/* Sellby web · the verdict screen and its "tokens like this" object, drawn from live API verdicts.
   Each dot is one of the nearest past tokens at the same age; its size is that token's liquidity at that
   age (log scale within the cohort). A dead dot shrinks to a speck at its real death time on the
   log-compressed 2.8 s clock; survivors stay and breathe. Every visual is a pure function of card-local
   time, so ?t=<ms> freezes any frame. */
(function (global) {
  'use strict';

  /* ---------- time mapping (same as the app's survival.ts) ---------- */
  const HORIZON = 86400, KNEE = 300, PLAY = 2800;
  const LN = Math.log(1 + HORIZON / KNEE);
  const tau = (t) => (t == null ? Infinity : Math.min(1, Math.log(1 + t / KNEE) / LN));
  const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const lerp = (a, b, t) => a + (b - a) * t;
  const prog = (e, at, dur) => clamp01((e - at) / dur);

  function bezier(p1x, p1y, p2x, p2y) {
    const cx = 3 * p1x, bx = 3 * (p2x - p1x) - cx, ax = 1 - cx - bx;
    const cy = 3 * p1y, by = 3 * (p2y - p1y) - cy, ay = 1 - cy - by;
    const sx = (t) => ((ax * t + bx) * t + cx) * t, sy = (t) => ((ay * t + by) * t + cy) * t;
    const dx = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0; if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) { const e = sx(t) - x, d = dx(t); if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break; t -= e / d; }
      return sy(clamp01(t));
    };
  }
  const expo = bezier(0.16, 1, 0.3, 1);
  const inOut = bezier(0.65, 0, 0.35, 1);

  /* Staged timeline, card-local ms. The object runs on the 2.8 s clock; the label resolves at 3.1 s. */
  const T = { IN: 300, G0: 300, LBL: 3100, SB: 3180, HL: 3420, R0: 3700, RSTEP: 120, PRESS: 6000, SIGNED: 6160, LEDGER: 6350, OUT: 8500, PERIOD: 9000 };
  /* A verdict without dots has nothing to wait for: its label lands this much sooner. */
  const NO_DOTS_LEAD = 2400;

  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  const LANDMARKS = [[300, '+5 min'], [3600, '+1 hour'], [10800, '+3 hours'], [43200, '+12 hours'], [86400, '+24 hours']];

  /* ink survivors; lime (fill only) is the one-beat settle halo behind them */
  const ALIVE = '26,25,22', HALO = '212,242,90';
  const SPECK = '26,25,22', SPECK_A = 0.42, NEUTRAL = '26,25,22', NEUTRAL_A = 0.085;

  /* ---------- cohort: one verdict's neighbours, seated nearest-first in reading order ---------- */
  const cache = new WeakMap();
  function cohort(v) {
    if (cache.has(v)) return cache.get(v);
    const nb = (v.neighbors || []).slice(0, 100), n = nb.length, r = rng(hash(v.mint || ''));
    const reserves = nb.map((x) => x.reserveUsd || 0).filter((x) => x > 0);
    const lmin = reserves.length ? Math.log(Math.min(...reserves)) : 0;
    const lmax = reserves.length ? Math.log(Math.max(...reserves)) : 1;
    const items = nb.map((x, i) => {
      const val = x.reserveUsd && x.reserveUsd > 0 ? x.reserveUsd : null;
      const size = val === null || lmax <= lmin ? 0.5 : Math.pow((Math.log(val) - lmin) / (lmax - lmin), 0.8);
      const t = x.diedAfterSec == null || x.diedAfterSec > HORIZON ? null : x.diedAfterSec;
      return { i, t, mint: x.mint, ms: t == null ? Infinity : tau(t) * PLAY, seat: i, phase: r(), size };
    });
    const bySeat = new Array(100); items.forEach((it) => { bySeat[it.seat] = it; });
    const gone = (sec) => items.filter((it) => it.t != null && it.t <= sec).length;
    const c = {
      v, items, bySeat, n,
      dead24: gone(HORIZON), alive24: n - gone(HORIZON),
      landmarks: LANDMARKS.map(([s, l]) => ({ s, l, ms: tau(s) * PLAY, gone: gone(s) })),
    };
    cache.set(v, c);
    return c;
  }

  /* ---------- formatting (the app's rules) ---------- */
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function usd(v) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e4) return s + '$' + (a / 1e3).toFixed(1) + 'k';
    if (a >= 100) return s + '$' + Math.round(a).toLocaleString('en-US');
    return s + '$' + a.toFixed(2);
  }
  /* $0.0₄2672: zeros after the decimal point collapse into a subscript count, 4 significant digits */
  function priceHTML(p) {
    if (p == null || !isFinite(p)) return '—';
    if (p >= 1000) return '$' + p.toLocaleString('en-US', { maximumFractionDigits: 0 });
    if (p >= 1) return '$' + p.toFixed(2);
    if (p >= 0.001) return '$' + p.toFixed(4);
    const zeros = -Math.floor(Math.log10(p)) - 1;
    return '$0.0<sub>' + zeros + '</sub>' + Math.round(p * Math.pow(10, zeros + 4));
  }
  function priceText(p) { return priceHTML(p).replace(/<sub>(\d+)<\/sub>/, (_, d) => d.split('').map((x) => '₀₁₂₃₄₅₆₇₈₉'[+x]).join('')); }
  function age(sec) {
    if (sec < 3600) return Math.max(1, Math.round(sec / 60)) + ' min old';
    if (sec < 86400) return Math.round(sec / 3600) + ' h old';
    return Math.round(sec / 86400) + ' d old';
  }
  const DEX = { pumpswap: 'PumpSwap', 'meteora-damm-v2': 'Meteora', meteora: 'Meteora', raydium: 'Raydium', 'raydium-clmm': 'Raydium', 'raydium-cpmm': 'Raydium', orca: 'Orca', fluxbeam: 'FluxBeam' };
  const dexName = (id) => (!id ? '' : DEX[id] || id.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
  const sym = (s) => '$' + (s || '?').replace(/^\$/, '');
  const LABEL = { likely_dead: 'Likely dead', coin_flip: 'Coin flip', holding_up: 'Holding up', established: 'Established', unrated: 'Not rated yet' };
  const GONE_DEF = 'Gone means: 24 hours after this age, the price was a tenth of what it was or less, or under $1,000 was left in its pool. Each dot is one past token; its size is how much money its pool held at this age.';

  /* ---------- adapter: API verdict → what the screen draws ---------- */
  function reasonNumber(r) {
    const v = +r.value;
    switch (r.id) {
      case 'liquidity': case 'lp_removed': return usd(v);
      case 'top10': case 'dev': return v.toFixed(v < 10 ? 1 : v >= 99.95 ? 0 : 1) + '%';
      case 'momentum': return (v > 0 ? '+' : '−') + Math.abs(Math.round(v)) + '%';
      case 'sells': case 'fdv_vs_liq': return (v >= 10 ? Math.round(v) : v.toFixed(1)) + '×';
      case 'checklist': return '✓ ✓';
      default: return String(Math.round(v));
    }
  }
  /* split a printed number so it can count up from zero in the same format */
  function numParts(s) {
    const m = String(s).match(/^([^\d]*)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!m) return null;
    const raw = m[2], dot = raw.indexOf('.');
    return { pre: m[1], val: parseFloat(raw.replace(/,/g, '')), dec: dot < 0 ? 0 : raw.length - dot - 1, comma: raw.includes(','), suf: m[3] };
  }
  function partsAt(p, x) {
    const n = p.comma ? Math.round(x).toLocaleString('en-US') : x.toFixed(p.dec);
    return p.pre + n + p.suf;
  }
  function sourceLabel(v, r) {
    const ep = ((v.receipts || []).find((x) => x.id === r.receiptId) || {}).endpoint || '';
    if (ep.includes('/info')) return 'CoinGecko API · token info';
    if (ep.includes('liquidity_events')) return 'CoinGecko API · liquidity events';
    return 'CoinGecko API · onchain pool';
  }
  function reasons(v) {
    return (v.reasons || []).map((r) => { const num = reasonNumber(r); return { num, parts: numParts(num), text: r.sentence, src: sourceLabel(v, r), tone: r.tone, id: r.id }; });
  }

  const CHECK_NAMES = { mint_authority: 'Mint authority off', freeze_authority: 'Freeze authority off', top10_under_30: 'Top 10 holders under 30%', creator_under_10: 'Creator under 10%' };
  const FLAG_NAMES = { mint_authority: 'mint authority live', freeze_authority: 'freeze authority live', top10_under_30: 'top 10 holders over 30%', creator_under_10: 'creator over 10%' };
  function checklist(v) {
    const c = v.checklist;
    if (!c || c.authorityFlagged === null) return null;
    const items = c.items || [];
    const flags = items.filter((i) => i.pass === false), passes = items.filter((i) => i.pass === true), unknown = items.filter((i) => i.pass === null);
    return {
      title: flags.length ? 'A rug checklist flags this too' : 'A rug checklist would pass this',
      sub: (flags.length ? 'It flags: ' + flags.map((f) => FLAG_NAMES[f.name] || esc(f.name)).join(', ') + '.' : passes.length + ' of 4 checks pass.') + (unknown.length ? ' ' + unknown.length + ' of 4 not reported.' : ''),
      count: flags.length ? flags.length + (flags.length === 1 ? ' flag' : ' flags') : passes.length + ' of ' + passes.length,
      items: items.map((i) => ({ name: CHECK_NAMES[i.name] || esc(i.name), val: i.pass === null ? 'not reported' : i.pass ? 'pass' : 'flag', flag: i.pass === false })),
    };
  }
  /* the server's exit sentence, verbatim, with its dollar figure set bold */
  function exitHTML(v) {
    if (!v.exit) return '';
    const s = esc(v.exit.sentence).replace(/(\$[\d.,]+[kM]?)/, '<b class="num">$1</b>');
    return '<section class="card exit"><p>' + s + '</p><p class="src">From ' + usd(v.reserveUsd) + ' in the pool · constant-product estimate · CoinGecko API</p></section>';
  }

  /* the sell-by sentence is the server's headline; the highlight lands on the time it names */
  function sellByParts(v) {
    const h = v.headline || '';
    let m = h.match(/^(.*within )(.+?)(\.)$/);
    if (v.label === 'holding_up') m = h.match(/^(.*were )(still trading a day later)(\.)$/) || m;
    return m ? { a: m[1], mark: m[2], b: m[3] } : { a: h, mark: '', b: '' };
  }
  function ariaLabel(c) { return 'Of ' + c.n + ' similar tokens at this age, ' + c.dead24 + ' were gone within 24 hours.'; }

  /* ---------- the halftone object ---------- */
  const TAU = 6.2832;
  const radius = (P, it) => P * (0.1 + 0.36 * it.size);
  function disc(ctx, x, y, r, rgb, a) { if (a <= 0.002 || r <= 0) return; ctx.fillStyle = 'rgba(' + rgb + ',' + a + ')'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); }

  class Grid {
    constructor(canvas, co) {
      this.c = canvas; this.ctx = canvas.getContext('2d'); this.co = co;
      this.fit();
      if (global.ResizeObserver) new ResizeObserver(() => { this.fit(); if (this.lastE != null) this.draw(this.lastE, this.lastOpts); }).observe(canvas);
    }
    fit() {
      const w = this.c.clientWidth || 196, r = this.c.getBoundingClientRect();
      const k = r.width && w ? r.width / w : 1;
      this.S = w; this.dpr = Math.min(3, global.devicePixelRatio || 1) * Math.max(1, k);
      const px = Math.round(w * this.dpr);
      if (this.c.width !== px) { this.c.width = px; this.c.height = px; }
    }
    /* e = card-local ms. opts.loading: the neutral frame only. opts.frozen: end state, no breath. */
    draw(e, opts) {
      opts = opts || {}; this.lastE = e; this.lastOpts = opts;
      const ctx = this.ctx, S = this.S, P = S / 10;
      const R0 = P * 0.3, speck = Math.max(0.8, P * 0.06);
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, S, S);
      const clock = e - T.G0, post = clock - PLAY;
      if (!opts.frozen && !opts.loading && post >= 0 && post < 600) {
        const g = Math.sin(Math.PI * post / 600);
        for (const it of this.co.items) if (it.ms === Infinity) {
          const x = P * ((it.seat % 10) + 0.5), y = P * (Math.floor(it.seat / 10) + 0.5);
          disc(ctx, x, y, radius(P, it) + P * 0.11, HALO, 0.7 * g);
        }
      }
      for (let seat = 0; seat < 100; seat++) {
        const col = seat % 10, row = Math.floor(seat / 10), x = P * (col + 0.5), y = P * (row + 0.5);
        const it = this.co.bySeat[seat];
        const f = opts.loading || !it ? 0 : opts.frozen ? 1 : expo(prog(e, 90 + (col + row) * 12, 170));
        if (f < 1 && (it || opts.loading)) disc(ctx, x, y, R0, NEUTRAL, NEUTRAL_A * (1 - f));
        if (f <= 0) continue;
        const R = radius(P, it);
        if (it.ms === Infinity || clock < it.ms) {
          let a = f;
          if (it.ms === Infinity && post > 500 && !opts.frozen) {
            const amp = clamp01((post - 500) / 1500);
            a *= 1 - 0.18 * amp * (0.5 - 0.5 * Math.cos(TAU * ((post - 500) / 4800 + it.phase)));
          }
          disc(ctx, x, y, R, ALIVE, a);
          continue;
        }
        const p = opts.frozen ? 1 : expo(prog(clock, it.ms, 260));
        const r = lerp(R, speck, p);
        if (p < 1) disc(ctx, x, y, r, ALIVE, f * (1 - p));
        disc(ctx, x, y, r, SPECK, SPECK_A * p * f);
      }
    }
  }

  /* the neutral 10×10 frame while a verdict loads */
  function drawLoading(canvas) { const g = new Grid(canvas, { items: [], bySeat: [], n: 0, landmarks: [] }); g.draw(0, { loading: true }); return g; }

  /* ---------- markup builders ---------- */
  const ICON = {
    back: '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    share: '<svg width="20" height="20" viewBox="0 0 20 20"><path d="M10 12.5V3M6.5 6.2 10 2.8l3.5 3.4M5 9.5H4.2v7.3h11.6V9.5H15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    check: '<svg width="16" height="16" viewBox="0 0 16 16"><path d="m3.2 8.4 3 3 6.6-6.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    caret: '<svg width="10" height="10" viewBox="0 0 10 10"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    plus: '<svg width="10" height="10" viewBox="0 0 10 10"><path d="M5 1v8M1 5h8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  };
  /* brand mark: a tiny halftone Hundred (3×3; survivors at their sizes, the dead as specks) */
  const MARK = '<svg class="glyph" width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><g fill="currentColor">' +
    '<circle cx="3.5" cy="3.5" r="2.6"/><circle cx="18.5" cy="3.5" r="3.3"/><circle cx="11" cy="11" r="3.4"/><circle cx="3.5" cy="18.5" r="2.2"/></g>' +
    '<g fill="currentColor" fill-opacity=".5"><circle cx="11" cy="3.5" r="1.4"/><circle cx="3.5" cy="11" r="1.4"/><circle cx="18.5" cy="11" r="1.4"/><circle cx="11" cy="18.5" r="1.4"/><circle cx="18.5" cy="18.5" r="1.4"/></g></svg>';

  function avatar(v) {
    const L = esc(sym(v.symbol).charAt(1) || '?');
    const src = v.imageUrl && /^https:\/\//.test(v.imageUrl) ? v.imageUrl : '';
    return '<span class="av"><i>' + L + '</i>' + (src ? '<img src="' + esc(src) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span>';
  }
  function tokenRow(v) {
    return '<header class="trow">' + avatar(v) +
      '<span class="tid"><b class="tk">' + esc(sym(v.symbol)) + '</b><span class="tm">' + age(v.ageSec) + (v.dex ? ' · ' + esc(dexName(v.dex)) : '') + '</span></span>' +
      '<span class="tp num">' + priceHTML(v.priceUsd) + '</span></header>';
  }
  const labelHTML = (v, solo) => '<h2 class="label' + (solo ? ' solo' : '') + '"><span class="lc" data-r="labCheck">Checking…</span><span class="lf" data-r="labFinal">' + (LABEL[v.label] || esc(v.label)) + '</span></h2>';
  const countHTML = (c) => '<p class="count"><b class="num" data-r="count">' + c.n + '</b><span>of ' + c.n + ' still here</span></p>';
  function sellbyHTML(v) { const s = sellByParts(v); return '<p class="sellby" data-r="sellby">' + esc(s.a) + (s.mark ? '<mark data-r="mark">' + esc(s.mark) + '</mark>' : '') + esc(s.b) + '</p>'; }
  const matchPass = (v) => v.label !== 'holding_up';

  /* the hero card: token row · object + label/count · readout · sell-by. No neighbours: the label alone. */
  function heroHTML(v, o) {
    o = o || {};
    const c = cohort(v);
    const body = c.n
      ? '<div class="hbody"><canvas class="grid" data-r="grid" role="img"></canvas><div class="hside">' + labelHTML(v) + countHTML(c) + '</div></div>' +
        '<div class="rline"><span class="readout num" data-r="readout">Now · 0 gone</span>' + (o.what === false ? '' : '<button class="linkish" data-r="what" aria-expanded="false">what’s gone?</button>') + '</div>' +
        (o.what === false ? '' : '<p class="gonedef" data-r="gonedef">' + GONE_DEF + '</p>')
      : labelHTML(v, true);
    return '<article class="card hero" data-r="hero">' + tokenRow(v) + body + sellbyHTML(v) + '</article>';
  }
  function actsHTML(v) {
    const go = (lab, icon) => '<span class="gl" data-r="goLabel">' + lab + icon + '</span><span class="gs" data-r="goSigned">' + ICON.check + 'Signed</span>';
    const pass = matchPass(v);
    return '<div class="acts">' +
      '<button class="btn ' + (pass ? 'lime" data-r="go"' : 'plain"') + ' tabindex="-1">' + (pass ? go('Pass', '') : 'Pass') + '</button>' +
      '<button class="btn ' + (!pass ? 'lime" data-r="go"' : 'plain"') + ' tabindex="-1">' + (!pass ? go('Buy $20', ICON.caret) : 'Buy $20 ' + ICON.caret) + '</button></div>';
  }
  function reasonCards(v) {
    return reasons(v).map((r, i) => '<article class="card ins" data-r="reason" data-i="' + i + '"><span class="rn num" data-r="rnum">' + esc(r.num) + '</span><p class="rt">' + esc(r.text) + '</p><p class="src">' + r.src + '</p></article>').join('');
  }
  function checksHTML(v) {
    const ck = checklist(v);
    if (!ck) return '';
    return '<details class="card checks"><summary><span class="ckt"><b>' + ck.title + '</b><span>' + ck.sub + '</span></span><span class="ckc num">' + ck.count + '</span><span class="tg">' + ICON.plus + '</span></summary>' +
      '<ul>' + ck.items.map((i) => '<li class="' + (i.flag ? 'flag' : '') + '"><span>' + i.name + '</span><span>' + i.val + '</span></li>').join('') + '</ul>' +
      '<p class="src">These are the checks most rug scanners run. CoinGecko’s top-10 share counts the pool’s own account.</p></details>';
  }
  function statusHTML(clock) {
    return '<div class="status" aria-hidden="true"><span class="num" data-r="clock">' + esc(clock || '') + '</span><span class="sys">' +
      '<svg width="16" height="12" viewBox="0 0 16 12"><path d="M1 11h2V8H1zM5 11h2V6H5zM9 11h2V3H9zM13 11h2V1h-2z" fill="currentColor"/></svg>' +
      '<svg width="15" height="12" viewBox="0 0 15 12"><path d="M7.5 11.2 1 4.6a9.2 9.2 0 0 1 13 0z" fill="currentColor"/></svg>' +
      '<svg width="24" height="12" viewBox="0 0 24 12"><rect x=".6" y=".6" width="20" height="10.8" rx="3" fill="none" stroke="currentColor" stroke-opacity=".45" stroke-width="1.2"/><rect x="2.4" y="2.4" width="13" height="7.2" rx="1.6" fill="currentColor"/><rect x="21.8" y="4" width="1.6" height="4" rx=".8" fill="currentColor" fill-opacity=".45"/></svg></span></div>';
  }
  const TOPBAR = '<header class="topbar"><span class="ib" aria-hidden="true">' + ICON.back + '</span><span class="tt">Verdict</span><span class="ib" aria-hidden="true">' + ICON.share + '</span></header>';

  /* the app verdict screen (412 dp): hero, one card per reason, the checklist foil, exit capacity */
  function screenHTML(v) {
    const pass = matchPass(v);
    const reasonsBlock = (v.reasons || []).length ? '<section class="insights"><h3 class="sect">Why</h3>' + reasonCards(v) + '</section>' : '';
    return TOPBAR +
      '<div class="stack">' + heroHTML(v) + reasonsBlock + checksHTML(v) + exitHTML(v) +
        '<div class="foot"><span>Data by CoinGecko API' + (v.modelHash ? ' · model ' + esc(v.modelHash.slice(0, 8)) : '') + '</span><span>Scorecard →</span></div>' +
      '</div>' +
      '<div class="actions">' + actsHTML(v) + '<div class="gesture"><i></i></div></div>' +
      '<div class="snack" data-r="snack">' + (pass ? 'Signed · ' + esc(sym(v.symbol)) + ' passed' : 'Signed · $20 of ' + esc(sym(v.symbol)) + ', exit alarm on') + '</div>';
  }
  function loadingScreenHTML(text) {
    return TOPBAR + '<div class="stack"><article class="card hero" style="display:grid;justify-items:center;gap:14px;padding:32px 18px">' +
      '<canvas class="grid" data-r="grid" style="display:block;width:196px;height:196px" aria-hidden="true"></canvas><p class="readout" data-r="loadtext">' + esc(text) + '</p></article></div>';
  }

  /* ---------- the staged flow, one card ----------
     update(e) is a pure function of card-local time e (ms): card in → object → label → sell-by band →
     reasons tick in with sources → the verdict-matching action presses → Signed → ledger. */
  class Flow {
    constructor(root, v, o) {
      o = o || {};
      this.root = root; this.v = v; this.o = o; this.co = cohort(v);
      this.lead = this.co.n ? 0 : NO_DOTS_LEAD;
      const q = (k) => root.querySelector('[data-r="' + k + '"]');
      const qa = (k) => [...root.querySelectorAll('[data-r="' + k + '"]')];
      this.r = { sellby: q('sellby'), labCheck: q('labCheck'), labFinal: q('labFinal'), count: q('count'), readout: q('readout'), mark: q('mark'), go: q('go'), goLabel: q('goLabel'), goSigned: q('goSigned'), snack: q('snack'), hero: q('hero') };
      const rs = reasons(v);
      this.reasons = qa('reason').map((el) => ({ el, num: el.querySelector('[data-r="rnum"]'), r: rs[+el.dataset.i] }));
      const canvas = q('grid');
      if (canvas && this.co.n) { canvas.setAttribute('aria-label', ariaLabel(this.co)); this.grid = new Grid(canvas, this.co); }
      this.inEl = o.inEl === undefined ? this.r.hero || root : o.inEl;
      this.ledger = o.ledger || null;
      this.pressAt = o.autoPress ? T.PRESS : Infinity;
      this.cache = {};
    }
    set(k, el, prop, val) { if (!el) return; if (this.cache[k] === val) return; this.cache[k] = val; if (prop === 'text') el.textContent = val; else el.style.setProperty(prop, val); }
    landmarkAt(clock) { let L = null; for (const l of this.co.landmarks) if (clock >= l.ms) L = l; return L; }
    readoutAt(clock) {
      const c = this.co, L = this.landmarkAt(clock);
      if (!L) return 'Now · 0 gone';
      return L.l + ' · ' + L.gone + ' gone' + (L === c.landmarks[c.landmarks.length - 1] ? ' · ' + (c.n - L.gone) + ' left' : '');
    }
    countAt(clock) {
      const c = this.co; let prev = c.n;
      for (const l of c.landmarks) { if (clock < l.ms) break; const p = expo(prog(clock, l.ms, 220)); const nx = c.n - l.gone; if (p < 1) return Math.round(lerp(prev, nx, p)); prev = nx; }
      return prev;
    }
    update(e, opts) {
      opts = opts || {};
      const r = this.r, clock = e - T.G0, s = e + this.lead;
      if (this.inEl) {
        const p = expo(prog(e, 0, T.IN));
        this.set('inT', this.inEl, 'transform', p >= 1 ? 'none' : 'translateY(' + ((1 - p) * 12).toFixed(2) + 'px)');
        this.set('inO', this.inEl, 'opacity', p >= 1 ? '1' : p.toFixed(3));
      }
      if (this.grid) {
        this.grid.draw(e, { loading: opts.loading, frozen: opts.frozen });
        this.set('ro', r.readout, 'text', opts.loading ? 'Checking ' + this.co.n + ' tokens like this…' : opts.frozen ? this.readoutAt(Infinity) : this.readoutAt(clock));
        this.set('ct', r.count, 'text', String(opts.loading ? this.co.n : opts.frozen ? this.co.alive24 : this.countAt(clock)));
      }
      const pl = opts.loading ? 0 : opts.frozen ? 1 : expo(prog(s, T.LBL, 320));
      this.set('lcO', r.labCheck, 'opacity', (1 - pl).toFixed(3));
      this.set('lfO', r.labFinal, 'opacity', pl.toFixed(3));
      this.set('lfL', r.labFinal, 'letter-spacing', lerp(-0.025, -0.04, pl).toFixed(4) + 'em');
      this.set('lfT', r.labFinal, 'transform', pl >= 1 ? 'none' : 'translateY(' + ((1 - pl) * 4).toFixed(2) + 'px)');
      const ps = opts.loading ? 0 : opts.frozen ? 1 : expo(prog(s, T.SB, 320));
      this.set('sbO', r.sellby, 'opacity', ps.toFixed(3));
      this.set('sbT', r.sellby, 'transform', ps >= 1 ? 'none' : 'translateY(' + ((1 - ps) * 6).toFixed(2) + 'px)');
      const ph = opts.loading ? 0 : opts.frozen ? 1 : expo(prog(s, T.HL, 400));
      this.set('mk', r.mark, '--p', ph.toFixed(4));
      this.reasons.forEach((x, i) => {
        const pr = opts.loading ? 0 : opts.frozen ? 1 : expo(prog(s, T.R0 + i * T.RSTEP, 300));
        this.set('rO' + i, x.el, 'opacity', pr.toFixed(3));
        this.set('rT' + i, x.el, 'transform', pr >= 1 ? 'none' : 'translateY(' + ((1 - pr) * 8).toFixed(2) + 'px)');
        if (x.r && x.r.parts) this.set('rN' + i, x.num, 'text', pr >= 1 ? x.r.num : partsAt(x.r.parts, x.r.parts.val * pr));
      });
      const d = s - this.pressAt;
      const k = d < 0 ? 1 : d < 120 ? lerp(1, 0.97, expo(d / 120)) : d < 280 ? lerp(0.97, 1, expo((d - 120) / 160)) : 1;
      this.set('gS', r.go, 'transform', k === 1 ? 'none' : 'scale(' + k.toFixed(4) + ')');
      const signed = d >= T.SIGNED - T.PRESS;
      this.set('gL', r.goLabel, 'display', signed ? 'none' : 'inline-flex');
      this.set('gG', r.goSigned, 'display', signed ? 'inline-flex' : 'none');
      const pg = expo(prog(s, this.pressAt + (T.LEDGER - T.PRESS), 420));
      const out = this.o.outAt != null ? inOut(prog(e, this.o.outAt, 380)) : 0;
      const vis = pg * (1 - out);
      for (const [key, el] of [['sn', r.snack], ['lg', this.ledger && this.ledger.el]]) {
        if (!el) continue;
        this.set(key + 'O', el, 'opacity', vis.toFixed(3));
        this.set(key + 'T', el, 'transform', 'translateY(' + ((1 - pg) * 14).toFixed(2) + 'px)');
        this.set(key + 'V', el, 'visibility', vis > 0.001 ? 'visible' : 'hidden');
      }
      if (this.ledger && this.ledger.num) this.set('lN', this.ledger.num, 'text', (matchPass(this.v) ? '+$' : '$') + (20 * pg).toFixed(2));
    }
  }

  /* ---------- clock: real time, or frozen by ?t=<ms> for review ---------- */
  function clock() {
    const qs = new URLSearchParams(location.search);
    const scrub = qs.has('t') && qs.get('t') !== '' && !isNaN(+qs.get('t')) ? +qs.get('t') : null;
    const reduced = global.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let t0 = performance.now();
    return { scrub, reduced, hold: qs.has('hold'), reset() { t0 = performance.now(); }, now: () => (scrub != null ? scrub : reduced ? 1e7 : performance.now() - t0) };
  }

  global.SellbyH = {
    HORIZON, PLAY, T, tau, cohort, esc, usd, priceHTML, priceText, age, dexName, sym, LABEL, GONE_DEF, reasons, reasonNumber, checklist, sellByParts, ariaLabel,
    Grid, Flow, drawLoading, ICON, MARK, avatar, tokenRow, heroHTML, screenHTML, loadingScreenHTML, statusHTML, sellbyHTML, matchPass,
    expo, inOut, prog, lerp, clamp01, clock, hash, rng,
  };
})(window);
