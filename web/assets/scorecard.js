/* Scorecard: the pre-registration, the Solana commitments and, once outcomes land, the results per age
   bucket. Every number on this page comes from /v1/scorecard or /v1/commitments. */
(function () {
  'use strict';
  const H = window.SellbyH, A = window.SellbyAPI, esc = H.esc;
  const $ = (id) => document.getElementById(id);
  document.querySelectorAll('[data-wm]').forEach((el) => { el.innerHTML = H.MARK + 'Sellby'; });

  const BUCKETS = [['30m', '30 minutes'], ['2h', '2 hours'], ['6h', '6 hours'], ['24h', '24 hours']];
  const pct = (x) => (x == null || !isFinite(x) ? '—' : Math.round(x * 100) + '%');
  const dec = (x, d) => (x == null || !isFinite(x) ? '—' : (+x).toFixed(d));
  const int = (x) => Math.round(+x).toLocaleString('en-US');
  const when = (iso) => {
    const d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) + ', ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  };
  const solscanAcct = (a) => 'https://solscan.io/account/' + encodeURIComponent(a);

  /* sellby:v1:model:<sha>:thr:0.80/0.50:window:<from>/<to> · sellby:v1:hour:<key>:n:<count>:root:<root> */
  function parseMemo(m) {
    const model = /^sellby:v1:model:([0-9a-f]{16,}):thr:([\d.]+)\/([\d.]+):window:([^/]+)\/(.+)$/.exec(m || '');
    if (model) return { kind: 'model', hash: model[1], ld: model[2], cf: model[3], from: model[4], to: model[5] };
    const hour = /^sellby:v1:hour:([\dT-]+):n:(\d+):root:([0-9a-f]+)$/.exec(m || '');
    if (hour) return { kind: 'hour', key: hour[1], n: +hour[2], root: hour[3] };
    return null;
  }

  function renderCommitments(r) {
    const box = $('commits');
    if (!r.ok || !r.body) { box.innerHTML = '<p class="empty">Sellby’s server didn’t answer just now, so the commitments can’t be listed. They stay on Solana either way.</p>'; $('wallet').textContent = 'Unavailable right now'; return null; }
    const w = r.body.serverWallet;
    $('wallet').innerHTML = w ? '<a class="mono" href="' + solscanAcct(w) + '" target="_blank" rel="noopener">' + esc(w) + '</a> · every memo below is signed by this key' : 'Not reported';
    const items = (r.body.items || []).slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    if (!items.length) {
      box.innerHTML = '<p class="empty">Nothing on chain yet. The model’s fingerprint is posted before the window opens on Dec 11, 00:00 UTC, then one memo for every hour of the window.</p>';
      return null;
    }
    let modelMemo = null;
    box.innerHTML = '<ul>' + items.map((c) => {
      const m = parseMemo(c.payload);
      if (m && m.kind === 'model') modelMemo = m;
      const what = !m ? esc(c.kind) : m.kind === 'model' ? 'Model' : 'Hour ' + esc(m.key.slice(11, 13)) + ':00';
      const line = !m ? '' : m.kind === 'model'
        ? 'Fingerprint ' + esc(m.hash.slice(0, 12)) + '… · Likely dead at ' + esc(m.ld) + ', Holding up below ' + esc(m.cf)
        : int(m.n) + (m.n === 1 ? ' call' : ' calls') + ' · Merkle root ' + esc(m.root.slice(0, 12)) + '…';
      const link = c.explorer && /^https:\/\/solscan\.io\//.test(c.explorer) ? '<a href="' + esc(c.explorer) + '" target="_blank" rel="noopener">Solscan →</a>' : '<span class="p">not sent yet</span>';
      return '<li><span class="k num">' + esc(when(c.at)) + '</span><span><b>' + what + '</b>' + (line ? ' · ' + line : '') + '<br><span class="p mono">' + esc(c.payload) + '</span></span>' + link + '</li>';
    }).join('') + '</ul>';
    return modelMemo;
  }

  /* ---------- results ---------- */
  /* realised survival per Sellby label, from the bucket's own counts */
  function groups(b) {
    const ld = b.ours.likelyDead, n = b.n, dead = Math.round(n * b.baseRateDead);
    const m1 = ld.tp + ld.fp, d1 = ld.tp;
    const m3 = b.ours.holdingUpN, a3 = b.ours.holdingUpAlive == null ? null : Math.round(b.ours.holdingUpAlive * m3);
    if (a3 == null) return null;
    const d3 = m3 - a3, m2 = n - m1 - m3, d2 = dead - d1 - d3;
    if (m2 < 0 || d2 < 0 || d2 > m2) return null;
    return [
      { label: 'Likely dead', m: m1, alive: m1 - d1 },
      { label: 'Coin flip', m: m2, alive: m2 - d2 },
      { label: 'Holding up', m: m3, alive: a3 },
    ];
  }

  /* a Hundred of realised outcomes: each dot is 1% of the tokens behind that call */
  function drawShare(canvas, alive, m, seed) {
    const px = canvas.clientWidth || 240, dpr = Math.min(3, devicePixelRatio || 1);
    canvas.width = canvas.height = Math.round(px * dpr);
    const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const P = px / 10, k = Math.round((100 * alive) / m), r = H.rng(H.hash(seed));
    const seats = Array.from({ length: 100 }, (_, i) => i);
    for (let i = 99; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [seats[i], seats[j]] = [seats[j], seats[i]]; }
    const live = new Set(seats.slice(0, k));
    for (let s = 0; s < 100; s++) {
      const x = P * ((s % 10) + 0.5), y = P * (Math.floor(s / 10) + 0.5);
      ctx.beginPath();
      if (live.has(s)) { ctx.fillStyle = 'rgb(26,25,22)'; ctx.arc(x, y, P * 0.34, 0, 6.2832); }
      else { ctx.fillStyle = 'rgba(26,25,22,.42)'; ctx.arc(x, y, Math.max(0.8, P * 0.06), 0, 6.2832); }
      ctx.fill();
    }
    canvas.setAttribute('aria-label', alive + ' of ' + m + ' still trading 24 hours later');
  }

  function table(b) {
    const row = (name, c, auc, n, ours) => '<tr' + (ours ? ' class="ours"' : '') + '><td>' + name + '</td><td>' + pct(c.flaggedShare) + '</td><td>' + pct(c.recall) + '</td><td>' + pct(c.precision) + '</td><td>' + auc + '</td><td>' + int(n) + '</td></tr>';
    return '<div class="card tbl"><table><thead><tr><th>Flags a token as dying when…</th><th>Flagged</th><th>Recall</th><th>Precision</th><th>AUC</th><th>Tokens</th></tr></thead><tbody>' +
      row('Sellby says Likely dead', b.ours.likelyDead, dec(b.ours.auc, 2), b.n, true) +
      row('Authority checklist', b.authorityChecklist, '—', b.authorityChecklist.n) +
      row('Full checklist', b.fullChecklist, '—', b.fullChecklist.n) +
      row('GT Score below 75', b.gtScore, dec(b.gtScore.auc, 2), b.gtScore.n) +
      row('Always flag', b.alwaysTrap, '—', b.n) +
      '</tbody></table></div>';
  }

  function renderResults(s) {
    const per = s.perBucket || {}, pend = s.pendingOutcome || {};
    const have = BUCKETS.filter(([k]) => per[k] && per[k].n > 0);
    const totalPending = Object.values(pend).reduce((a, x) => a + (+x || 0), 0);
    if (!have.length) {
      $('summary').textContent = 'Results appear here as outcomes land.' + (totalPending ? ' ' + int(totalPending) + ' calls are waiting for their 24-hour outcome.' : '');
      return;
    }
    const [k0, l0] = have[0], b0 = per[k0];
    const ld = b0.ours.likelyDead, full = b0.fullChecklist;
    // Every outcome of the window is known 24 hours after its last call.
    const final = s.window && Date.now() > Date.parse(s.window.to) + 24.5 * 3600e3;
    $('summary').innerHTML = (final ? 'Final. ' : '') + 'At ' + l0 + ' old, Sellby’s Likely dead caught <b class="num">' + pct(ld.recall) + '</b> of the tokens that died, and <b class="num">' + pct(ld.precision) +
      '</b> of those calls were right. The full rug checklist caught <b class="num">' + pct(full.recall) + '</b> at <b class="num">' + pct(full.precision) + '</b>.' +
      (final ? ' <a class="more" href="https://github.com/RaYYeR220/sellby/blob/main/eval/RESULTS.md">The full results →</a>' : '');

    const res = $('results');
    let html = '';
    const g = groups(b0);
    if (g && g.every((x) => x.m >= 10)) {
      html += '<h2>What happened next</h2><p class="lede">Tokens ' + l0 + ' old, by what Sellby said at the time. Each dot is 1% of the tokens behind that call; the solid ones were still trading 24 hours later.</p><div class="hundreds">' +
        g.map((x, i) => '<article class="card hun"><p class="said">When Sellby said</p><h3>' + x.label + '</h3><canvas data-i="' + i + '" role="img"></canvas><p class="big num">' + pct(x.alive / x.m) + '</p><p class="cap">still trading a day later: <span class="num">' + int(x.alive) + '</span> of <span class="num">' + int(x.m) + '</span></p></article>').join('') + '</div>';
    }
    html += have.map(([k, l]) => {
      const b = per[k];
      return '<div class="bucket"><h3>Tokens ' + l + ' old</h3><p class="meta num">' + int(b.n) + ' scored · ' + pct(b.baseRateDead) + ' died within 24 hours · Brier ' + dec(b.ours.brier, 3) +
        (pend[k] && !final ? ' · ' + int(pend[k]) + ' still waiting for an outcome' : '') +
        (b.ours.holdingUpAlive != null ? ' · ' + pct(b.ours.holdingUpAlive) + ' of ' + int(b.ours.holdingUpN) + ' Holding up calls survived' : '') + '</p>' + table(b) + '</div>';
    }).join('');
    html += '<p class="meta" style="margin-top:18px;font:500 13px/20px var(--ui);color:var(--muted)">Recall: share of the tokens that died that the method flagged. Precision: share of its flags that died. Updated ' + esc(when(s.generatedAt)) + ' UTC.</p>';
    res.innerHTML = html;
    res.hidden = false;
    res.querySelectorAll('canvas[data-i]').forEach((c) => { const x = g[+c.dataset.i]; drawShare(c, x.alive, x.m, x.label + s.modelHash); });

    if (s.window) $('window').innerHTML = '<span class="num">' + esc(when(s.window.from)) + '</span> → <span class="num">' + esc(when(s.window.to)) + '</span> UTC';
    if (s.universe) $('universe').textContent = 'Every new Solana token with at least $' + int(s.universe.minReserveUsd) + ' of liquidity at its snapshot.';
  }

  Promise.all([A.scorecard(), A.commitments()]).then(([sc, cm]) => {
    const memo = renderCommitments(cm);
    const hash = sc.ok && sc.body && sc.body.modelHash ? sc.body.modelHash : memo ? memo.hash : null;
    $('modelHash').innerHTML = hash ? '<span class="mono">' + esc(hash) + '</span><br><span style="color:var(--muted)">SHA-256 of the model file; recompute it from the repository with <span class="mono">pnpm verify</span>.</span>'
      : 'Posted on chain before the window opens on Dec 11, 00:00 UTC.';
    if (memo) $('thresholds').textContent = 'Likely dead at a probability of ' + memo.ld + ' or more; Holding up below ' + memo.cf + '; Coin flip in between.';
    if (sc.ok && sc.body) renderResults(sc.body);
    else if (sc.status === 404) $('summary').innerHTML = 'Results appear here as outcomes land. The test window opens on <span class="num">Dec 11, 00:00</span> UTC, and each call’s outcome is known 24 hours after it was made.';
    else $('summary').textContent = 'Sellby’s server didn’t answer just now. The pre-registration below doesn’t depend on it.';
  });
})();
