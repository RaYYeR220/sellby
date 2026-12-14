/* Sellby web · reads the live Sellby API. Nothing here invents a number: a failed call resolves to
   { ok: false } and the page shows a quiet sentence instead. */
(function (global) {
  'use strict';
  const API = 'https://34-179-213-203.sslip.io';

  async function get(path, timeoutMs) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs || 10000);
    try {
      const r = await fetch(API + path, { signal: ctl.signal, headers: { accept: 'application/json' } });
      const body = await r.json().catch(() => null);
      return { ok: r.ok, status: r.status, body };
    } catch (e) {
      return { ok: false, status: 0, body: null };
    } finally {
      clearTimeout(timer);
    }
  }

  const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

  global.SellbyAPI = {
    API,
    MINT,
    recent: () => get('/v1/recent'),
    scorecard: () => get('/v1/scorecard'),
    commitments: () => get('/v1/commitments'),
    verdict: (mint) => get('/v1/verdict/' + encodeURIComponent(mint), 20000),
    /* the dated real verdict shown on the landing while the model is still training */
    standby: async () => {
      try { const r = await fetch('/assets/standby.json'); return r.ok ? await r.json() : null; } catch (e) { return null; }
    },
  };
})(window);
