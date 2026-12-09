/* Landing: the phone plays the latest real verdicts from the Sellby API.
   2–4 recent verdicts with at least 50 neighbours → they take turns, each on the 2.8 s clock.
   Fewer → the latest one holds. None yet (the model is still training) → one dated real check, which
   reads "Not rated yet". The API can't be reached → a quiet sentence, no numbers. */
(function () {
  'use strict';
  const H = window.SellbyH, A = window.SellbyAPI, T = H.T, esc = H.esc;
  const $ = (id) => document.getElementById(id);
  const clk = H.clock();

  document.querySelectorAll('[data-wm]').forEach((el) => { el.innerHTML = H.MARK + 'Sellby'; });
  document.querySelectorAll('[data-mark]').forEach((el) => { el.innerHTML = H.MARK.replace('width="22" height="22"', 'width="26" height="26"'); });

  /* ---------- fit the 1440×900 stage ---------- */
  const stage = $('stage'), wrap = $('wrap');
  function fit() {
    if (innerWidth <= 860) { stage.style.transform = ''; wrap.style.height = ''; return; }
    const s = Math.max(0.6, Math.min(innerWidth / 1440, innerHeight / 900));
    stage.style.transform = 'scale(' + s + ')';
    wrap.style.height = Math.ceil(900 * s) + 'px';
  }
  fit(); addEventListener('resize', fit);

  /* ---------- the phone, before data ---------- */
  const scr = $('scr'), n1 = $('n1'), n2 = $('n2');
  scr.innerHTML = H.statusHTML('') + '<div class="page">' + H.loadingScreenHTML('Reading the latest checks…') + '</div>';
  H.drawLoading(scr.querySelector('canvas'));

  const hhmm = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0'); };
  const day = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const ago = (iso) => { const m = (Date.now() - Date.parse(iso)) / 60000; return m < 2 ? 'now' : m < 60 ? Math.round(m) + ' min ago' : hhmm(iso) + ' UTC'; };

  async function pick() {
    const r = await A.recent();
    if (!r.ok || !r.body || !Array.isArray(r.body.items)) return { mode: 'down' };
    const items = r.body.items.filter((v) => v && v.mint && v.label);
    const rich = items.filter((v) => (v.neighbors || []).length >= 50);
    if (rich.length) return { mode: 'live', deck: rich.slice(0, 4), latest: items[0] };
    if (items.length) return { mode: 'live', deck: [items[0]], latest: items[0] };
    const s = await A.standby();
    return s && s.mint ? { mode: 'standby', deck: [s], latest: s } : { mode: 'down' };
  }

  function quiet(text) {
    scr.innerHTML = H.statusHTML('') + '<div class="page">' + '<header class="topbar"><span></span><span class="tt">Verdict</span><span></span></header><p class="quiet">' + esc(text) + '</p></div>';
  }

  /* n1: an exit check, worded with the latest verdict's own top reason */
  function exitCheck(v) {
    const rs = v.reasons || [];
    const top = rs.find((r) => r.tone === 'bad') || rs[0];
    if (!top) return;
    n1.innerHTML = '<div class="nh">' + H.MARK + '<span>Sellby · Data by CoinGecko API · ' + esc(ago(v.createdAt)) + '</span></div>' +
      '<div class="nb"><div><b>Exit check: ' + esc(H.sym(v.symbol)) + '</b><p>' + esc(top.sentence) + '</p></div>' + H.avatar(v) + '</div>' +
      '<div class="na"><span>Exit now</span><span>Mute</span></div>';
    n1.hidden = false;
  }
  /* n2: the ledger / holdings notification that follows the pressed action */
  function ledgerHTML(v) {
    const pass = H.matchPass(v), s = esc(H.sym(v.symbol));
    return '<div class="nh">' + H.MARK + '<span>Sellby · now · ' + (pass ? 'Ledger' : 'Holdings') + '</span></div>' +
      '<div class="nb"><div><b>' + (pass ? 'Passed ' + s : 'Bought <span data-r="lnum" class="num">$20.00</span> of ' + s) + '</b>' +
      '<p>' + (pass ? 'Signed at <span class="num">' + H.priceHTML(v.priceUsd) + '</span>. Your ledger will show how it went, either way.' : 'Exit alarm on. You’ll hear from Sellby the moment its pool starts draining.') + '</p></div>' + H.avatar(v) + '</div>';
  }

  function play(deck) {
    const seq = deck, single = seq.length < 2;
    scr.innerHTML = H.statusHTML(hhmm(seq[0].createdAt)) + '<div class="page" id="pA"></div><div class="page" id="pB"></div>';
    const clockEl = scr.querySelector('[data-r="clock"]');
    const pages = [$('pA'), $('pB')];
    pages.forEach((p) => { p.k = -1; });
    n2.k = -1; n2.hidden = false;
    const css = (el, k, v) => { el.cache = el.cache || {}; if (el.cache[k] !== v) { el.cache[k] = v; el.style.setProperty(k, v); } };
    const hold = single || clk.hold || clk.reduced;

    function assign(page, k, front) {
      if (page.k !== k) {
        page.k = k;
        const v = seq[k % seq.length];
        page.innerHTML = H.screenHTML(v);
        page.flow = new H.Flow(page, v, { autoPress: true, inEl: k === 0 ? undefined : null, outAt: hold ? null : T.OUT });
      }
      if (front && n2.k !== k) {
        n2.k = k; n2.innerHTML = ledgerHTML(page.flow.v); n2.cache = {};
        page.flow.ledger = { el: n2, num: n2.querySelector('[data-r="lnum"]') }; page.flow.cache = {};
        if (clockEl) clockEl.textContent = hhmm(page.flow.v.createdAt);
      }
      if (!front) page.flow.ledger = null;
    }

    clk.reset();
    function frame() {
      const now = clk.now();
      const k = hold ? 0 : Math.floor(now / T.PERIOD), e = hold ? now : now - k * T.PERIOD;
      const front = pages[k % 2], back = pages[(k + 1) % 2];
      assign(front, k, true);
      if (!hold) assign(back, k + 1, false);
      const out = hold ? 0 : H.inOut(H.prog(e, T.OUT, 500));
      css(front, 'z-index', '2'); css(back, 'z-index', '3');
      css(front, 'transform', out ? 'translateX(' + (-30 * out).toFixed(2) + '%)' : 'none');
      css(front, 'opacity', (1 - 0.6 * out).toFixed(3));
      css(back, 'transform', 'translateX(' + (100 * (1 - out)).toFixed(2) + '%)');
      css(back, 'visibility', !hold && out > 0 ? 'visible' : 'hidden');
      front.flow.update(e);
      if (!hold && (out > 0 || back.flow.cache.lcO == null)) back.flow.update(0, { loading: true });
      const a = H.expo(H.prog(now, 1100, 600));
      const drift = clk.scrub != null || clk.reduced ? 0 : Math.sin(now / 9000 * 6.2832) * 3;
      css(n1, 'opacity', a.toFixed(3));
      css(n1, 'transform', 'translateY(' + ((1 - a) * 16 + drift).toFixed(2) + 'px)');
      if (clk.scrub == null && !clk.reduced) requestAnimationFrame(frame);
    }
    frame();
  }

  pick().then((got) => {
    if (got.mode === 'down') { quiet('Sellby’s server didn’t answer just now. The latest verdicts will show here when it does.'); return; }
    const v = got.latest;
    if (got.mode === 'standby') {
      $('noteText').innerHTML = '<b>The model goes live on Dec 10; the scorecard starts Dec 11.</b> On the phone: a real check of ' + esc(H.sym(v.symbol)) +
        ' from ' + esc(day(v.createdAt)) + ', <span class="num">' + esc(hhmm(v.createdAt)) + '</span> UTC, made before the model went live.';
      $('note').hidden = false;
    }
    exitCheck(v);
    play(got.deck);
  });
})();
