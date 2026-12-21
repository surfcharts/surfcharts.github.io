(function () {
  "use strict";

  var KK_BATCH = "https://api.kraken.com/0/public/Ticker?pair=XXBTZUSD,XETHZUSD,XLTCZUSD,XDGUSD,XXMRZUSD,XZECZUSD,XETHXXBT,XLTCXXBT,XDGXBT,XXMRXXBT";
  var CB = "https://api.exchange.coinbase.com/products/";
  var TV_SCAN = "https://scanner.tradingview.com/global/scan";
  var DAY = 864e5;

  var GROUPS = [
    {
      title: "Coins",
      items: [
        { id: "btc",  name: "BTC",  fmt: "usd", kk: ["XXBTZUSD", "XBTUSD"], cb: "BTC-USD" },
        { id: "eth",  name: "ETH",  fmt: "usd", kk: ["XETHZUSD", "ETHUSD"], cb: "ETH-USD" },
        { id: "ltc",  name: "LTC",  fmt: "usd", kk: ["XLTCZUSD", "LTCUSD"], cb: "LTC-USD" },
        { id: "doge", name: "DOGE", fmt: "usd", kk: ["XDGUSD", "XXDGZUSD"], cb: "DOGE-USD" },
        { id: "xmr",  name: "XMR",  fmt: "usd", kk: ["XXMRZUSD", "XMRUSD"] },
        { id: "zec",  name: "ZEC",  fmt: "usd", kk: ["XZECZUSD", "ZECUSD"], cb: "ZEC-USD" }
      ]
    },
    {
      title: "Caps",
      items: [
        { id: "totales",  name: "TOTALES",  fmt: "cap", tv: "CRYPTOCAP:TOTALES" },
        { id: "total2es", name: "TOTAL2ES", fmt: "cap", tv: "CRYPTOCAP:TOTAL2ES" },
        { id: "total3es", name: "TOTAL3ES", fmt: "cap", tv: "CRYPTOCAP:TOTAL3ES" },
        { id: "others",   name: "OTHERS",   fmt: "cap", tv: "CRYPTOCAP:OTHERS" }
      ]
    },
    {
      title: "Ratios",
      items: [
        { id: "ltcbtc",  name: "LTC/BTC",  fmt: "sats", kk: ["XLTCXXBT", "LTCXBT"], cb: "LTC-BTC" },
        { id: "dogebtc", name: "DOGE/BTC", fmt: "sats", kk: ["XXDGXXBT", "XDGXBT"], cb: "DOGE-BTC" },
        { id: "xmrbtc",  name: "XMR/BTC",  fmt: "sats", kk: ["XXMRXXBT", "XMRXBT"], kkSynth: ["XXMRZUSD", "XXBTZUSD"] },
        { id: "zecbtc",  name: "ZEC/BTC",  fmt: "sats", kkSynth: ["XZECZUSD", "XXBTZUSD"], cbSynth: ["ZEC-USD", "BTC-USD"] },
        { id: "ethbtc",  name: "ETH/BTC",  fmt: "sats", kk: ["XETHXXBT", "ETHXBT"], cb: "ETH-BTC" }
      ]
    },
    {
      title: "Dominance",
      items: [
        { id: "btcd",    name: "BTC.D",    fmt: "pct", tv: "CRYPTOCAP:BTC.D" },
        { id: "btcdes",  name: "BTC.D.ES", fmt: "pct", tvRatio: ["CRYPTOCAP:BTC", "CRYPTOCAP:TOTALES", 100] },
        { id: "ltcd",    name: "LTC.D",    fmt: "pct", tv: "CRYPTOCAP:LTC.D" },
        { id: "doged",   name: "DOGE.D",   fmt: "pct", tv: "CRYPTOCAP:DOGE.D" },
        { id: "othersd", name: "OTHERS.D", fmt: "pct", tv: "CRYPTOCAP:OTHERS.D" }
      ]
    }
  ];

  var ALL = [];
  GROUPS.forEach(function (g) { g.items.forEach(function (it) { ALL.push(it); }); });

  var RAW = {};   // id -> W array
  var LIVE = {};  // id -> { price, at, src }
  var ROWS = {};  // id -> { pxEl, pctEl }
  var STATE = {}; // id -> { price, sma200, pct, below, live }

  function dec(v, d) {
    return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fv(v) {
    var a = Math.abs(v);
    if (a >= 1e12) return "$" + dec(v / 1e12, 2) + "T";
    if (a >= 1e9) return "$" + dec(v / 1e9, 2) + "B";
    if (a >= 1e6) return "$" + dec(v / 1e6, 2) + "M";
    if (a >= 1000) return "$" + Math.round(v).toLocaleString("en-US");
    if (a >= 1) return "$" + dec(v, 2);
    if (a >= 0.1) return "$" + v.toFixed(3);
    if (a >= 0.01) return "$" + v.toFixed(4);
    if (a >= 0.001) return "$" + v.toFixed(5);
    if (a >= 0.0001) return "$" + v.toFixed(6);
    if (a === 0) return "$0";
    return "$" + v.toFixed(8);
  }
  function satsVal(v) {
    var s = v * 1e8, a = Math.abs(s);
    if (a >= 1e6) return dec(s / 1e6, 2) + "M sats";
    if (a >= 1000) return Math.round(s).toLocaleString("en-US") + " sats";
    if (a >= 10) return dec(s, 1) + " sats";
    return dec(s, 2) + " sats";
  }
  function pctVal(v) {
    var a = Math.abs(v);
    return (a >= 0.1 ? dec(v, 2) : a >= 0.01 ? dec(v, 3) : String(+v.toPrecision(2))) + "%";
  }
  function fmtVal(v, fmt) {
    if (v == null || !isFinite(v)) return "\u2014";
    return fmt === "sats" ? satsVal(v) : fmt === "pct" ? pctVal(v) : fv(v);
  }
  function weekStartOnOrBefore(iso) {
    var d = new Date(iso + "T00:00:00Z"), wd = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - wd * DAY).toISOString().slice(0, 10);
  }
  function computeMetrics(id) {
    var W = RAW[id];
    var lv = LIVE[id];
    var price = lv && lv.price > 0 ? lv.price : (W && W.length ? +W[W.length - 1][4] : null);
    var sma200 = null;
    if (W && W.length) {
      var cl = W.map(function (b) { return +b[4]; });
      if (lv && lv.price > 0) {
        var today = new Date(lv.at || Date.now()).toISOString().slice(0, 10);
        var cur = weekStartOnOrBefore(today);
        var lastStart = String(W[W.length - 1][0]);
        if (lastStart < cur) cl.push(lv.price);
        else cl[cl.length - 1] = lv.price;
      }
      if (cl.length >= 200) {
        var sum = 0;
        for (var i = cl.length - 200; i < cl.length; i++) sum += cl[i];
        sma200 = sum / 200;
      }
    }
    var chg = lv && typeof lv.chg === "number" && isFinite(lv.chg) ? lv.chg : null;
    return { price: price, sma200: sma200, chg: chg, live: !!(lv && lv.price > 0) };
  }
  function fmtChg(c) {
    if (c > 0.005) return "+" + c.toFixed(2) + "%";
    if (c < -0.005) return "\u2212" + Math.abs(c).toFixed(2) + "%";
    return "0.00%";
  }
  function renderRow(item) {
    var els = ROWS[item.id];
    if (!els) return;
    var m = computeMetrics(item.id);
    STATE[item.id] = m;
    els.pxEl.textContent = fmtVal(m.price, item.fmt);
    if (m.chg != null) {
      els.pctEl.textContent = fmtChg(m.chg);
      els.pctEl.className = "wl-pct" + (m.chg > 0.005 ? " up" : m.chg < -0.005 ? " down" : "");
    } else {
      els.pctEl.textContent = "\u2014";
      els.pctEl.className = "wl-pct empty";
    }
  }

  function buildDom() {
    var root = document.getElementById("wl-root");
    var frag = document.createDocumentFragment();
    GROUPS.forEach(function (g) {
      var sec = document.createElement("section");
      sec.className = "wl-sec";
      sec.setAttribute("data-group", g.title);

      var hdr = document.createElement("div");
      hdr.className = "wl-sec-hdr";
      var h2 = document.createElement("h2");
      h2.className = "wl-sec-title";
      h2.textContent = g.title;
      var col = document.createElement("span");
      col.className = "wl-sec-col";
      col.textContent = "24h";
      hdr.appendChild(h2);
      hdr.appendChild(col);
      sec.appendChild(hdr);

      var ul = document.createElement("ul");
      ul.className = "wl-list";

      g.items.forEach(function (item) {
        var li = document.createElement("li");
        li.className = "wl-item";

        var a = document.createElement("a");
        a.className = "wl-row";
        a.href = "/?symbol=" + item.id;
        a.setAttribute("data-id", item.id);

        var sym = document.createElement("span");
        sym.className = "wl-sym";
        sym.textContent = item.name;

        var right = document.createElement("span");
        right.className = "wl-right";

        var px = document.createElement("span");
        px.className = "wl-px";
        px.textContent = "\u2014";

        var pct = document.createElement("span");
        pct.className = "wl-pct empty";
        pct.textContent = "\u2014";

        right.appendChild(px);
        right.appendChild(pct);
        a.appendChild(sym);
        a.appendChild(right);
        li.appendChild(a);
        ul.appendChild(li);

        ROWS[item.id] = { pxEl: px, pctEl: pct };
      });

      sec.appendChild(ul);
      frag.appendChild(sec);
    });
    root.appendChild(frag);
  }

  function fetchTimeout(url, opts, ms) {
    var ac = new AbortController();
    var to = setTimeout(function () { ac.abort(); }, ms || 6000);
    var o = Object.assign({ signal: ac.signal, cache: "no-store" }, opts || {});
    return fetch(url, o).finally(function () { clearTimeout(to); });
  }

  function loadCached() {
    return Promise.all(ALL.map(function (item) {
      return fetch("/data/" + item.id + "-weekly.json", { cache: "no-cache" })
        .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
        .then(function (j) {
          if (j && Array.isArray(j.W)) {
            RAW[item.id] = j.W;
            renderRow(item);
          }
        })
        .catch(function () {});
    }));
  }

  function cbStats(pair) {
    return fetchTimeout(CB + pair + "/stats", null, 5000)
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) {
        var l = j && +j.last, o = j && +j.open;
        if (!(l > 0) || !isFinite(l)) throw new Error("bad cb");
        return { last: l, open: o > 0 && isFinite(o) ? o : null };
      });
  }
  function chgOf(l, o) { var c = (l > 0 && o > 0) ? ((l / o) - 1) * 100 : null; return c != null && isFinite(c) ? c : null; }

  function hydrateKrakenAndCb() {
    var coinItems = ALL.filter(function (it) { return it.kk || it.kkSynth || it.cb || it.cbSynth; });
    return fetchTimeout(KK_BATCH, null, 6000)
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) { return (j && j.result) || {}; })
      .catch(function () { return {}; })
      .then(function (res) {
        var at = Date.now();
        var missing = [];
        function kkVal(keys) {
          for (var i = 0; i < keys.length; i++) {
            var e = res[keys[i]];
            var v = e && e.c && +e.c[0], o = e && +e.o;
            if (v > 0 && isFinite(v)) return { last: v, open: o > 0 && isFinite(o) ? o : null };
          }
          return null;
        }
        coinItems.forEach(function (item) {
          var k = item.kk ? kkVal(item.kk) : null, p = k ? k.last : null, ch = k ? chgOf(k.last, k.open) : null;
          if (!(p > 0) && item.kkSynth) {
            var a = kkVal([item.kkSynth[0]]), b = kkVal([item.kkSynth[1]]);
            if (a && b) { p = a.last / b.last; ch = (a.open && b.open) ? chgOf(p, a.open / b.open) : null; }
          }
          if (p > 0 && isFinite(p)) {
            LIVE[item.id] = { price: p, chg: ch, at: at, src: "kraken" };
            renderRow(item);
          } else {
            missing.push(item);
          }
        });
        if (!missing.length) return;
        return Promise.all(missing.map(function (item) {
          var pr = null;
          if (item.cb) pr = cbStats(item.cb);
          else if (item.cbSynth) {
            pr = Promise.all([cbStats(item.cbSynth[0]), cbStats(item.cbSynth[1])]).then(function (r) {
              return { last: r[0].last / r[1].last, open: (r[0].open && r[1].open) ? r[0].open / r[1].open : null };
            });
          }
          if (!pr) return null;
          return pr.then(function (st) {
            var p = st.last;
            if (p > 0 && isFinite(p)) {
              LIVE[item.id] = { price: p, chg: chgOf(st.last, st.open), at: Date.now(), src: "coinbase" };
              renderRow(item);
            }
          }).catch(function () {});
        }));
      });
  }

  function hydrateTv() {
    var tset = {}, tickers = [];
    ALL.forEach(function (c) {
      if (c.tv && !tset[c.tv]) { tset[c.tv] = 1; tickers.push(c.tv); }
      if (c.tvRatio) [c.tvRatio[0], c.tvRatio[1]].forEach(function (tk) { if (!tset[tk]) { tset[tk] = 1; tickers.push(tk); } });
    });
    return fetchTimeout(TV_SCAN, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify({ symbols: { tickers: tickers }, columns: ["close", "change"] })
    }, 7000)
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) {
        var map = {}, at = Date.now();
        (j && Array.isArray(j.data) ? j.data : []).forEach(function (row) {
          var v = row && Array.isArray(row.d) ? row.d[0] : null, c = row && Array.isArray(row.d) ? row.d[1] : null;
          if (row && typeof row.s === "string" && typeof v === "number" && isFinite(v) && v > 0) map[row.s] = { close: v, chg: typeof c === "number" && isFinite(c) ? c : null };
        });
        ALL.forEach(function (item) {
          var p = null, ch = null;
          if (item.tv && map[item.tv]) { p = map[item.tv].close; ch = map[item.tv].chg; }
          else if (item.tvRatio) {
            var a = map[item.tvRatio[0]], b = map[item.tvRatio[1]];
            if (a && b) {
              var v = (a.close / b.close) * (item.tvRatio[2] || 1);
              if (v > 0 && isFinite(v) && (item.fmt !== "pct" || v <= 100)) {
                p = v;
                if (a.chg != null && b.chg != null) {
                  var ap = a.close / (1 + a.chg / 100), bp = b.close / (1 + b.chg / 100);
                  ch = chgOf(a.close / b.close, ap / bp);
                }
              }
            }
          }
          if (p > 0) {
            LIVE[item.id] = { price: p, chg: ch, at: at, src: "tv" };
            renderRow(item);
          }
        });
      })
      .catch(function () {});
  }

  var refreshing = false;
  var refBtn = document.getElementById("b-refresh");

  function refreshLive() {
    if (refreshing) return Promise.resolve();
    refreshing = true;
    if (refBtn) refBtn.classList.add("spinning");
    return Promise.all([hydrateKrakenAndCb(), hydrateTv()]).finally(function () {
      refreshing = false;
      if (refBtn) refBtn.classList.remove("spinning");
    });
  }

  if (refBtn) refBtn.addEventListener("click", function () { refreshLive(); });

  buildDom();
  var initDone = Promise.all([loadCached(), refreshLive()]);

  window.SurfWatch = {
    ready: function () { return Object.keys(RAW).length === ALL.length && !refreshing; },
    liveCount: function () { return Object.keys(LIVE).length; },
    state: function () { return JSON.parse(JSON.stringify(STATE)); },
    refresh: refreshLive,
    whenDone: function () { return initDone; }
  };
})();
