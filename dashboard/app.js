// LaunchScope dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and renders the
// ranked board, live alerts, category and chain breakdowns, a filterable / sortable table, a model
// sandbox that reprices every row in the page, and a per-protocol detail drawer with the model's own
// inputs and the protocol's farm plan. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', tab: 'all', sort: 'implied', dir: -1, selected: null, watchedOnly: false, base: DATA.model.base_multiple, gw: DATA.model.growth_weight };
  var watched = {};

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  // The model in one function: the page reprices a row from the snapshot figures with the same
  // arithmetic lib/model.ts writes to board.json, so page and board visibly agree. The sandbox
  // sliders vary base_multiple and growth_weight; at the stated constants the page reproduces
  // board.json exactly, which the detail view checks and says so.
  function impliedOf(row, base, gw) {
    var m = DATA.model;
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * gw;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var breadth = 1 + m.breadth_step * Math.min(Math.max((row.chains ? row.chains.length : 1) - 1, 0), m.breadth_max_extra_chains);
    return Math.max(1, Math.round(row.tvl_usd * base * growthMult * maturity * breadth));
  }
  function repriced(row) { return impliedOf(row, state.base, state.gw); }
  function sandboxOn() { return state.base !== DATA.model.base_multiple || state.gw !== DATA.model.growth_weight; }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan is the same derivation lib/model.ts writes to board.json: category, chains, TVL,
  // age and 7-day direction decide the action, the capital, the hold and every cost and time.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 250;
    if (p.tvl_usd >= 1e9) return 150;
    if (p.tvl_usd >= 1e8) return 100;
    if (p.tvl_usd >= 2.5e7) return 75;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ', then borrow a small amount against it and repay once so both sides of the market record your wallet.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Swap $' + Math.round(capital / 2) + ' into ' + name + "'s main pool pair on " + chain + ' and provide the full $' + capital + ' as liquidity, keeping the LP receipt in the farming wallet.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ', then make one swap or deposit on the far side so the trip is real usage, not a pass-through.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return 'Stake $' + capital + " of the chain's staking asset through " + name + ' on ' + chain + ' and keep the liquid receipt token in the farming wallet.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedged trade a week, closing each within the day so fees stay small.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' on ' + name + ' and place one small position in two different markets so the wallet shows genuine participation.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('risk') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares untouched for the hold period.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold the minted asset in the farming wallet.';
    if (c.indexOf('rwa') >= 0) return 'Mint $' + capital + " of the protocol's yield asset on " + chain + ' through ' + name + ' and hold it for the full hold period.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' for the hold period and keep the policy NFT in the farming wallet.';
    if (c.indexOf('chain') >= 0) return 'Bridge $' + capital + ' to ' + name + "'s chain, deploy or use one contract there, and make one transaction a week so the wallet is an early active address.";
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' through its own app and keep the position open for the hold period.';
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var gas = capital >= 150 ? 8 : 4;
    var shrinking = (p.change_7d === null || p.change_7d === undefined ? 0 : p.change_7d) <= -20;
    return [
      { text: 'Set up one fresh wallet for ' + p.name + ' alone, fund it from your main wallet, and keep its seed phrase offline; never farm from a wallet that holds your savings.', cost: 'under $3 of gas for the funding transaction', time: '5 minutes' },
      { text: "Start with a $10 test transaction in " + p.name + "'s own app on " + chain + ' and confirm it settles before committing the full position; a failed test costs almost nothing.', cost: '$10 of test capital and about $1 of gas', time: '10 minutes' },
      { text: actionFor(p, capital, chain), cost: '$' + capital + ' of capital and about $' + gas + ' of gas', time: '15 minutes to set up' },
      { text: 'Repeat one qualifying action every week (a deposit, a swap, a borrow or a vote in ' + p.name + ') so the wallet reads as an active user across at least four separate weeks.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days' + (p.age_days !== null && p.age_days !== undefined && p.age_days < 180 ? ' (a longer window, because the protocol itself is young)' : '') + ' so your activity spans more than one eligibility snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      shrinking
        ? { text: 'Risk check before adding anything: ' + p.name + "'s TVL fell " + Math.abs(p.change_7d || 0).toFixed(1) + '% in seven days, so keep the position at test size until the trend turns, and withdraw at once if withdrawals pause or the app changes its contract.', cost: 'about $1 of gas for the test withdrawal', time: '5 minutes a week' }
        : { text: 'Risk check each week: confirm withdrawals still work with a $5 test withdrawal, and stop adding if ' + p.name + ' changes its contract, pauses deposits or its TVL drops sharply.', cost: 'about $1 of gas for the test withdrawal', time: '5 minutes a week' },
      { text: 'Log the wallet, every date, amount and transaction hash in a farm log, and claim any future reward only from a link on ' + p.name + "'s own site or verified account; never pay a fee to claim.", cost: 'nothing but the log; a claim fee is always a scam', time: '5 minutes to log, 10 minutes to claim' }
    ].map(stepText);
  }

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.tab !== 'all') params.set('tab', state.tab);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.tab === 'watchlist' && !r.on_watchlist) return false;
      if (state.tab === 'early' && r.on_watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.watchedOnly && !watched[r.slug]) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'score') { av = a.score; bv = b.score; }
      else { av = repriced(a); bv = repriced(b); }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('div', null,
        el('div', { class: 'brand-name', text: 'LaunchScope' }),
        el('div', { class: 'brand-sub', text: 'TOKEN LAUNCH RADAR' }))),
      el('div', { class: 'top-meta' },
        el('span', null, el('span', { class: 'live-dot', text: '● ' }), 'Snapshot ' + DATA.as_of),
        el('span', { text: 'DefiLlama protocol index · ' + DATA.scanned_size + ' scanned' }),
        el('span', { text: 'Model ' + DATA.model_version + ' · offline, no network' })
      )
    );
  }

  function lede() {
    var top = DATA.rows[0];
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: 'Which pre-token protocol is worth farming next?' }),
        el('p', null,
          'LaunchScope scans all ', el('b', { text: String(DATA.scanned_size) }), ' protocols in the snapshot, sets aside the ones whose token already trades, and ranks ',
          el('b', { text: String(DATA.board_size) }), ' with no token yet by implied launch value — all ',
          el('b', { text: String(DATA.watchlist_size) }), ' watchlist protocols plus ', el('b', { text: String(DATA.early_size) }),
          ' early finds below the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor. Every row carries its farm plan: what to do, what it costs, how long it takes. Top of the board today: ',
          el('b', { text: top ? top.name + ' at ' + fmtUsd(top.implied_value_usd) : '—' }), '. Implied value is a model, not a promise.')
      ),
      el('div', { class: 'kpis' },
        el('div', { class: 'kpi' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('small', { text: 'the floor, never the ceiling' })),
        el('div', { class: 'kpi' }, el('span', { text: 'Pre-token ranked' }), el('b', { text: String(DATA.board_size) }), el('small', { text: DATA.early_size + ' early, below the floor' })),
        el('div', { class: 'kpi' }, el('span', { text: 'TVL under watch' }), el('b', { text: fmtUsd(DATA.total_tvl_usd) }), el('small', { text: 'across the ranked board' })),
        el('div', { class: 'kpi' }, el('span', { text: 'Median implied' }), el('b', { text: fmtUsd(DATA.median_implied_usd) }), el('small', { text: 'half the board values above this' }))
      )
    );
  }

  function alerts() {
    var byGrowth = DATA.rows.filter(function (r) { return r.change_7d !== null; }).slice().sort(function (a, b) { return b.change_7d - a.change_7d; });
    var riser = byGrowth[0];
    var faller = byGrowth[byGrowth.length - 1];
    var young = DATA.rows.filter(function (r) { return r.age_days !== null && r.age_days < 180; }).slice().sort(function (a, b) { return b.score - a.score; })[0];
    function box(cls, label, row, val) {
      if (!row) return null;
      return el('div', { class: 'alert ' + cls, onclick: function () { openDetail(row.slug); } },
        el('b', { text: label }), el('span', { text: row.name }), el('span', { class: 'num ' + (cls === 'risk' ? 'neg' : 'pos'), text: val }));
    }
    return el('section', { class: 'alerts', 'aria-label': 'Radar alerts' },
      box('', '▲ Heating up', riser, riser ? fmtPct(riser.change_7d) + ' 7d' : ''),
      box('warn', '◆ Early signal', young, young ? 'score ' + young.score + ' · ' + fmtAge(young.age_days) + ' old' : ''),
      box('risk', '▼ Cooling fast', faller, faller ? fmtPct(faller.change_7d) + ' 7d' : '')
    );
  }

  function insights() {
    var catCount = {}, catTvl = {}, chainCount = {};
    DATA.rows.forEach(function (r) {
      var c = r.category || 'Other';
      catCount[c] = (catCount[c] || 0) + 1;
      catTvl[c] = (catTvl[c] || 0) + r.tvl_usd;
      (r.chains || []).forEach(function (ch) { chainCount[ch] = (chainCount[ch] || 0) + 1; });
    });
    var cats = Object.keys(catCount).sort(function (a, b) { return catTvl[b] - catTvl[a]; }).slice(0, 6);
    var maxTvl = cats.length ? catTvl[cats[0]] : 1;
    var chains = Object.keys(chainCount).sort(function (a, b) { return chainCount[b] - chainCount[a]; }).slice(0, 10);
    return el('section', { class: 'insights' },
      el('div', { class: 'panel pad' },
        el('h2', { text: 'Where the pre-token TVL sits' }),
        el('p', { class: 'sub', text: 'Ranked board by category, bars scaled to the largest. A category with TVL and no tokens is a launch queue.' }),
        el('div', { class: 'bars' }, cats.map(function (c) {
          return el('div', { class: 'barrow' },
            el('span', { text: c + ' (' + catCount[c] + ')' }),
            el('span', { class: 'track' }, el('i', { style: 'width:' + Math.max(3, Math.round((catTvl[c] / maxTvl) * 100)) + '%' })),
            el('span', { class: 'num', text: fmtUsd(catTvl[c]) }));
        }))
      ),
      el('div', { class: 'panel pad' },
        el('h2', { text: 'Chain surface' }),
        el('p', { class: 'sub', text: 'How many ranked protocols touch each chain. Multi-chain rows earn the breadth multiplier in the model.' }),
        el('div', { class: 'chips' }, chains.map(function (ch) {
          return el('button', { class: 'chip', type: 'button', onclick: function () { state.chain = state.chain === ch ? 'all' : ch; writeHash(); render(); } },
            ch + ' ', el('b', { text: String(chainCount[ch]) }));
        })),
        el('p', { class: 'sub', text: 'Select a chain chip to filter the board to it; select it again to clear.' })
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chainList = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, slug, category, chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); renderTableOnly(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSel = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chainList.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    function tabBtn(id, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === id ? 'true' : 'false', text: label, onclick: function () { state.tab = id; writeHash(); render(); } });
    }
    var starOnly = el('input', { type: 'checkbox', id: 'wonly', checked: state.watchedOnly ? 'checked' : null });
    starOnly.addEventListener('change', function () { state.watchedOnly = starOnly.checked; render(); });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSel),
      el('div', { class: 'field' }, el('span', { class: 'lab', text: 'Board' }),
        el('div', { class: 'tabs' }, tabBtn('all', 'All pre-token'), tabBtn('watchlist', 'Watchlist'), tabBtn('early', 'Early'), tabBtn('live', 'Live token'))),
      el('label', { class: 'check' }, starOnly, '★ Watchlist only'),
      el('span', { class: 'count', id: 'rowcount', text: '' })
    );
  }

  function sandbox() {
    var m = DATA.model;
    var base = el('input', { type: 'range', min: '0.05', max: '0.60', step: '0.01', value: String(state.base), 'aria-label': 'Base multiple' });
    var baseOut = el('output', { text: state.base.toFixed(2) + '×' });
    base.addEventListener('input', function () { state.base = parseFloat(base.value); baseOut.textContent = state.base.toFixed(2) + '×'; renderTableOnly(); });
    var gw = el('input', { type: 'range', min: '0', max: '1.20', step: '0.05', value: String(state.gw), 'aria-label': 'Growth weight' });
    var gwOut = el('output', { text: state.gw.toFixed(2) });
    gw.addEventListener('input', function () { state.gw = parseFloat(gw.value); gwOut.textContent = state.gw.toFixed(2); renderTableOnly(); });
    var reset = el('button', { class: 'button', type: 'button', text: 'Reset to model', onclick: function () { state.base = m.base_multiple; state.gw = m.growth_weight; render(); } });
    return el('section', { class: 'panel sandbox', 'aria-label': 'Model sandbox' },
      el('h3', { text: 'Model sandbox' }),
      el('label', { class: 'slider' }, 'Base multiple ', base, baseOut),
      el('label', { class: 'slider' }, 'Growth weight ', gw, gwOut),
      reset,
      el('span', { class: 'note', text: 'Drag to reprice and re-rank the whole board in the page. board.json always carries the stated constants (' + m.base_multiple + '×, ' + m.growth_weight + '); the sandbox never rewrites it.' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = key === 'name' || key === 'age' ? 1 : -1; } renderTableOnly(); } },
        label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' ▾' : ' ▴' }) : null));
  }

  function boardTable() {
    var list = sortedRows(rows());
    var count = document.getElementById('rowcount');
    if (count) count.textContent = list.length + ' rows shown' + (sandboxOn() ? ' · sandbox pricing' : '');
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search, pick another category or chain, or turn off Watchlist only.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchedOnly = false; writeHash(); render(); } })));
    }
    var max = 0;
    list.forEach(function (r) { max = Math.max(max, repriced(r)); });
    max = max || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var val = repriced(r);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var gWidth = r.change_7d === null ? 0 : Math.min(100, Math.abs(r.change_7d) * 2);
      var star = el('button', { class: 'star', type: 'button', 'aria-pressed': watched[r.slug] ? 'true' : 'false', 'aria-label': 'Watch ' + r.name, text: watched[r.slug] ? '★' : '☆' });
      star.addEventListener('click', function (e) { e.stopPropagation(); watched[r.slug] = !watched[r.slug]; renderTableOnly(); });
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, star),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + (r.chains && r.chains.length ? r.chains.slice(0, 3).join(', ') : 'chain n/a') }))),
        el('td', null, el('span', { class: 'tag ' + (r.on_watchlist ? 'watch' : 'early'), text: r.on_watchlist ? 'watchlist' : 'early' })),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass }, el('span', { class: 'gbar' + (r.change_7d !== null && r.change_7d < 0 ? ' down' : ''), 'aria-hidden': 'true' }, el('i', { style: 'width:' + gWidth + '%' })), fmtPct(r.change_7d)),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('span', { class: 'badge' + (r.score >= 67 ? '' : r.score >= 34 ? ' mid' : ' low'), text: String(r.score) }), el('div', { class: 'conf', text: r.confidence + ' conf.' })),
        el('td', { class: 'risk-' + r.risk, text: r.risk }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((val / max) * 100)) + '%' })),
          el('span', { class: 'num', text: fmtUsd(val) })))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols ranked by implied value. Score is the opportunity badge (log-value percentile plus momentum); risk and confidence come from the row\u2019s own figures. Select a row for its model breakdown and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', '#'), el('th', { scope: 'col', text: '★' }), sortHeader('name', 'Protocol'), el('th', { scope: 'col', text: 'Radar' }),
            sortHeader('tvl', 'TVL'), sortHeader('growth', '7d trend'), sortHeader('age', 'Age'), sortHeader('score', 'Score'), el('th', { scope: 'col', text: 'Risk' }), sortHeader('implied', 'Implied value'))),
          tbody)));
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'tag', text: 'already trades' }))));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Set aside, not ranked: these protocols already have a token, so their market cap is a market fact, not a model output. They are the comparison set a launch is priced against.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody)));
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How the radar prices a launch that has not happened' }),
      el('div', { class: 'formula', text: 'implied = round( tvl × ' + m.base_multiple + ' × (1 + clamp(change_7d, ' + m.growth_floor + ', ' + m.growth_cap + ') / 100 × ' + m.growth_weight + ') × (' + m.maturity_floor + ' + min(age_days, ' + m.maturity_days + ') / ' + m.maturity_days + ' × ' + m.maturity_range + ') × (1 + ' + m.breadth_step + ' × min(chains − 1, ' + m.breadth_max_extra_chains + ')) )' }),
      el('div', { class: 'model-grid' },
        el('div', null, el('h3', { text: 'One function, no names' }), el('p', { text: 'Every row is scored by this single function of the snapshot\u2019s own figures: TVL, seven-day growth, age with no token, and chain breadth. No protocol name is special-cased and no row is hand-picked, so the same code ranks a protocol that does not exist yet the day a new snapshot carries it.' })),
        el('div', null, el('h3', { text: 'Score, confidence, risk' }), el('p', { text: 'The score badge is the row\u2019s log-value percentile across the board, nudged by momentum. Confidence is high only when both age and 7-day change are actually reported; a big number on missing data says so. Risk turns fragile when TVL falls 20%+ in a week, or a young, small protocol has no track record.' })),
        el('div', null, el('h3', { text: 'What this is not' }), el('p', { text: 'Implied value is not a prediction that a token will launch, or when, or what it will trade at. It prices the protocol as it stands today. Farming carries smart-contract and market risk: test small, verify every link on the protocol\u2019s own site, and never pay to claim a reward.' }))
      )
    );
  }

  function footer() {
    return el('footer', { class: 'foot' },
      el('span', { text: 'Source: ' + DATA.source }),
      el('span', { text: 'Watchlist floor $' + Math.round(DATA.floor_usd / 1e6) + 'M · ' + DATA.live_size + ' live-token protocols set aside' }),
      el('span', { text: 'LaunchScope ' + DATA.model_version + ' · static page, renders fully offline' }));
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var check = impliedOf(row, DATA.model.base_multiple, DATA.model.growth_weight);
    var peers = DATA.rows.filter(function (r) { return (r.category || 'Other') === (row.category || 'Other'); });
    var peerVals = peers.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
    var peerMedian = peerVals.length ? peerVals[Math.floor(peerVals.length / 2)] : 0;
    var betterThan = peers.filter(function (r) { return r.implied_value_usd < row.implied_value_usd; }).length;
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-sub', text: 'RANK ' + row.rank + ' OF ' + DATA.board_size + ' · ' + (row.on_watchlist ? 'WATCHLIST' : 'EARLY RADAR') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') + ' · listed ' + (row.listed_at || 'date unknown') })),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close ✕', onclick: function () { dialog.close(); } })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value breakdown' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL (snapshot)' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Base multiple' }), el('b', { text: '× ' + DATA.model.base_multiple })),
        el('div', null, el('span', { text: '7-day growth ' + fmtPct(row.change_7d) }), el('b', { text: '× ' + row.growth_multiplier })),
        el('div', null, el('span', { text: 'Maturity, ' + fmtAge(row.age_days) + ' with no token' }), el('b', { text: '× ' + row.maturity_multiplier })),
        el('div', null, el('span', { text: 'Breadth, ' + (row.chains ? row.chains.length : 1) + ' chain(s)' }), el('b', { text: '× ' + row.breadth_multiplier })),
        el('div', { class: 'total' }, el('span', { text: 'Implied launch value' }), el('b', { text: fmtUsd(row.implied_value_usd) }))),
      el('p', { class: 'sub', text: 'The page recomputes this row as ' + fmtUsd(check) + (check === row.implied_value_usd ? ' — the same number board.json carries, so the code you are reading is the code that ranked it.' : ' — which differs from the board: the data would be stale.') + ' An estimate, not a price.' })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Radar signals' }),
      el('div', { class: 'signals' },
        el('p', null, el('b', { text: 'Score ' + row.score + '/100' }), ' — ahead of ' + betterThan + ' of ' + peers.length + ' ' + (row.category || 'Other') + ' peers; category median implied ' + fmtUsd(peerMedian) + '.'),
        el('p', null, el('b', { text: 'Confidence: ' + row.confidence }), row.confidence === 'high' ? ' — age and 7-day change are both reported for this row.' : ' — at least one input is unreported, so the model used its stated fallback; treat the value as softer.'),
        el('p', null, el('b', { text: 'Risk: ' + row.risk }), row.risk === 'fragile' ? ' — TVL is falling fast or the protocol is very young and small. Test size only.' : row.risk === 'watch' ? ' — one caution flag (shrinking week, unknown age, or under four months old).' : ' — no caution flag in its own figures: positive or flat week and a real track record.'),
        el('p', null, el('b', { text: 'Why it is on the radar: ' }), row.on_watchlist ? 'on the house watchlist (≥ $' + Math.round(DATA.floor_usd / 1e6) + 'M TVL, no token) and ranked here on its own figures.' : 'an early find below the watchlist floor, ranked by the same function — the radar\u2019s whole point is catching these before they are obvious.'))));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan — do this, in order' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      })),
      el('button', { class: 'button primary watchbtn', type: 'button', text: watched[row.slug] ? '★ On your watchlist' : '☆ Add to watchlist', onclick: function () { watched[row.slug] = !watched[row.slug]; openDetail(row.slug); renderTableOnly(); } })));
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }

  var tableHost = null;
  function renderTableOnly() {
    if (!tableHost) return;
    var fresh = state.tab === 'live' ? liveTable() : boardTable();
    tableHost.replaceChildren(fresh);
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(alerts());
    shell.appendChild(insights());
    shell.appendChild(controls());
    shell.appendChild(sandbox());
    tableHost = el('div', { id: 'tablehost' });
    tableHost.appendChild(state.tab === 'live' ? liveTable() : boardTable());
    shell.appendChild(tableHost);
    if (state.tab !== 'live') {
      var count = document.getElementById('rowcount');
      // count is inside shell, not yet attached; boardTable already set it when attached before, so set after attach below.
    }
    shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    var c2 = document.getElementById('rowcount');
    if (c2 && state.tab !== 'live') c2.textContent = rows().length + ' rows shown' + (sandboxOn() ? ' · sandbox pricing' : '');
    if (c2 && state.tab === 'live') c2.textContent = DATA.live.length + ' live-token protocols';
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
