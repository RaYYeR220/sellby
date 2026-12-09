/* /t/<mint> (or /t/?m=<mint>): the share card someone sent, rebuilt from the live verdict, with a deep
   link into the app. */
(function () {
  'use strict';
  const H = window.SellbyH, A = window.SellbyAPI, esc = H.esc;
  const $ = (id) => document.getElementById(id);
  document.querySelectorAll('[data-wm]').forEach((el) => { el.innerHTML = H.MARK + 'Sellby'; });

  /* scale the 1080×1350 card to the space it has */
  const frame = $('frame'), card = $('card');
  function fit() {
    const narrow = innerWidth <= 860;
    const w = narrow ? Math.min(innerWidth - 40, 520) : Math.min(560, (innerHeight - 150) * 0.8, innerWidth - 600);
    const s = Math.max(0.2, w / 1080);
    card.style.transform = 'scale(' + s + ')';
    frame.style.width = Math.round(1080 * s) + 'px';
    frame.style.height = Math.round(1350 * s) + 'px';
  }
  fit(); addEventListener('resize', fit);

  const fromPath = location.pathname.replace(/^\/t\/?/, '').split('/')[0];
  const mint = decodeURIComponent(fromPath || new URLSearchParams(location.search).get('m') || '').trim();
  const holder = $('holder');
  const quiet = (text) => { holder.innerHTML = '<p class="quiet">' + esc(text) + '</p>'; };

  if (!A.MINT.test(mint)) {
    $('title').textContent = 'No token here';
    $('lede').textContent = 'This link doesn’t name a Solana token. Share a token to Sellby from your phone to get a link that does.';
    $('open').href = 'sellby://';
    quiet('This link doesn’t name a Solana token.');
    return;
  }

  $('open').href = 'sellby://verdict/' + encodeURIComponent(mint);
  $('mint').innerHTML = '<a href="https://solscan.io/token/' + encodeURIComponent(mint) + '" target="_blank" rel="noopener">' + esc(mint) + '</a>';
  holder.innerHTML = '<div class="scaled"><article class="card hero" style="display:grid;justify-items:center;gap:14px;padding:32px 18px"><canvas class="grid" style="display:block;width:196px;height:196px" aria-hidden="true"></canvas><p class="readout">Reading CoinGecko…</p></article></div>';
  H.drawLoading(holder.querySelector('canvas'));

  A.verdict(mint).then((r) => {
    if (r.ok && r.body && r.body.status === 'ok' && r.body.verdict) {
      const v = r.body.verdict;
      /* no dots to show yet: the server's first two reasons fill the card instead */
      const extra = H.cohort(v).n ? [] : H.reasons(v).slice(0, 2);
      holder.innerHTML = '<div class="scaled">' + H.heroHTML(v, { what: false }) + extra.map((r) => '<article class="card ins"><span class="rn num">' + esc(r.num) + '</span><p class="rt">' + esc(r.text) + '</p><p class="src">' + esc(r.src) + '</p></article>').join('') + '</div>';
      const stackEl = holder.querySelector('.scaled');
      const fitStack = () => { let last; while (stackEl.offsetHeight * 2.452 > 1030 && (last = stackEl.querySelector('.ins:last-of-type'))) last.remove(); };
      fitStack();
      if (document.fonts) document.fonts.ready.then(fitStack);
      const flow = new H.Flow(holder, v, { inEl: null });
      flow.update(20000, { frozen: true });
      $('date').textContent = new Date(v.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
      $('title').textContent = H.sym(v.symbol);
      $('lede').textContent = (H.LABEL[v.label] || v.label) + '. ' + v.headline;
      document.title = H.sym(v.symbol) + ' · ' + (H.LABEL[v.label] || 'Sellby verdict') + ' · Sellby';
      const d = new Date(v.createdAt);
      $('fine').textContent = 'Checked ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) + ', ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') +
        ' UTC. Open in Sellby for every reason, the exit estimate and an exit alarm; it needs the app on your Android phone.';
      return;
    }
    if (r.ok && r.body && r.body.status === 'not_indexed') {
      $('title').textContent = 'Not on CoinGecko yet';
      $('lede').textContent = r.body.hint || 'CoinGecko hasn’t seen trades for this token yet.';
      quiet(r.body.hint || 'CoinGecko hasn’t seen trades for this token yet.');
      return;
    }
    const hint = r.body && r.body.hint;
    $('title').textContent = 'Not right now';
    $('lede').textContent = hint || 'Sellby’s server didn’t answer just now. Try again in a minute, or open the token in the app.';
    quiet(hint || 'Sellby’s server didn’t answer just now.');
  });
})();
