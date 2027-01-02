/* SurfCharts Draw (hidden page). Same data, SMA handling, candles, line and
   zone colouring as chart.js, with one chosen SMA and a whole-number multiple:
   cyan at or below the SMA, orange at or above N x SMA, white in between, cut
   exactly at the lines. Horizontal and trend lines are anchored in time (ms)
   and price, saved per coin in localStorage, shared by Weekly and Monthly.
   Share PNG re-renders the same view at 2400x1800. */
(function () {
  "use strict";
  // ---------------------------------------------------------------- config
  // Add a coin or cap with one entry. Data: ../data/{id}-weekly.json and -monthly.json.
  // live: [primary, fallback] ticker URLs (Kraken, then Coinbase Exchange); omit for caps.
  var KK = "https://api.kraken.com/0/public/Ticker?pair=";
  var CB = "https://api.exchange.coinbase.com/products/";
  // group: dropdown <optgroup>, in this order. fmt: "usd" ($), "cap" ($ with M/B/T), "sats" (BTC ratio
  // shown in satoshis), "pct" (dominance %). USD coins and BTC ratios fetch a live ticker.
  var COINS = [
    { id: "btc",      name: "BTC",      group: "Coins",     fmt: "usd",  unit: "Price",      live: [KK + "XBTUSD", CB + "BTC-USD/ticker"] },
    { id: "eth",      name: "ETH",      group: "Coins",     fmt: "usd",  unit: "Price",      live: [KK + "ETHUSD", CB + "ETH-USD/ticker"] },
    { id: "ltc",      name: "LTC",      group: "Coins",     fmt: "usd",  unit: "Price",      live: [KK + "LTCUSD", CB + "LTC-USD/ticker"] },
    { id: "doge",     name: "DOGE",     group: "Coins",     fmt: "usd",  unit: "Price",      live: [KK + "XDGUSD", CB + "DOGE-USD/ticker"] },
    { id: "xmr",      name: "XMR",      group: "Coins",     fmt: "usd",  unit: "Price",      live: [KK + "XXMRZUSD"] },
    { id: "zec",      name: "ZEC",      group: "Coins",     fmt: "usd",  unit: "Price",      live: [KK + "XZECZUSD", CB + "ZEC-USD/ticker"] },
    { id: "totales",  name: "TOTALES",  group: "Caps",      fmt: "cap",  unit: "Market cap", tv: "CRYPTOCAP:TOTALES" },
    { id: "total2es", name: "TOTAL2ES", group: "Caps",      fmt: "cap",  unit: "Market cap", tv: "CRYPTOCAP:TOTAL2ES" },
    { id: "total3es", name: "TOTAL3ES", group: "Caps",      fmt: "cap",  unit: "Market cap", tv: "CRYPTOCAP:TOTAL3ES" },
    { id: "others",   name: "OTHERS",   group: "Caps",      fmt: "cap",  unit: "Market cap", tv: "CRYPTOCAP:OTHERS" },
    { id: "ethbtc",   name: "ETH/BTC",  group: "Ratios",    fmt: "sats", unit: "Ratio",      live: [KK + "XETHXXBT", CB + "ETH-BTC/ticker"] },
    { id: "ltcbtc",   name: "LTC/BTC",  group: "Ratios",    fmt: "sats", unit: "Ratio",      live: [KK + "LTCXBT", CB + "LTC-BTC/ticker"] },
    { id: "dogebtc",  name: "DOGE/BTC", group: "Ratios",    fmt: "sats", unit: "Ratio",      live: [KK + "XDGXBT", CB + "DOGE-BTC/ticker"] },
    { id: "xmrbtc",   name: "XMR/BTC",  group: "Ratios",    fmt: "sats", unit: "Ratio",      live: [KK + "XXMRXXBT"], liveSynth: [["XXMRZUSD", "XXBTZUSD"]] },
    { id: "zecbtc",   name: "ZEC/BTC",  group: "Ratios",    fmt: "sats", unit: "Ratio",      liveSynth: [["XZECZUSD", "XXBTZUSD"], [CB + "ZEC-USD/ticker", CB + "BTC-USD/ticker"]] },
    { id: "btcd",     name: "BTC.D",    group: "Dominance", fmt: "pct",  unit: "Dominance", tv: "CRYPTOCAP:BTC.D" },
    { id: "btcdes",   name: "BTC.D.ES", group: "Dominance", fmt: "pct",  unit: "Dominance", tvRatio: ["CRYPTOCAP:BTC", "CRYPTOCAP:TOTALES", 100] },
    { id: "ltcd",     name: "LTC.D",    group: "Dominance", fmt: "pct",  unit: "Dominance", tv: "CRYPTOCAP:LTC.D" },
    { id: "doged",    name: "DOGE.D",   group: "Dominance", fmt: "pct",  unit: "Dominance", tv: "CRYPTOCAP:DOGE.D" },
    { id: "othersd",  name: "OTHERS.D", group: "Dominance", fmt: "pct",  unit: "Dominance", tv: "CRYPTOCAP:OTHERS.D" },
  ];
  var SMAS = { 52: "1Y", 104: "2Y", 156: "3Y", 200: "200W" };
  var MULT_MIN = 1, MULT_MAX = 4;

  var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,Inter,sans-serif';
  var BG = "#12161c", GRID = "#272d36", AX = "#b0b6bf", INK = "#f2f1ec", WMC = "#8a919c", MLC = "#a7adb6", GREY = "#c9ced6", LINE = "#6b7583";
  var SMA_C = "#a7adb6", LEG_C = MLC, // SMA and legend: one neutral grey #a7adb6
    CYAN = "#0CD7F1", WHITE = "#E6E8EB", ORANGE = "#FF9800";
  // All SMAs use the neutral grey; a previously saved SMA color choice is ignored.
  function maColor(a) { return a == null ? SMA_C : rgba(SMA_C, a); }
  var DRAW_C = "#C3CAD3"; // light grey, drawn heavier than the SMA line
  var DCOLS = { white: "#C3CAD3", cyan: "#0CD7F1", orange: "#FF9800" };
  var DCOL_ARROW = "#C3CAD3";
  function colKey(d) { return d && DCOLS[d.color] ? d.color : "white"; }
  function dCol(d) { return DCOLS[colKey(d)]; }
  function rgba(hex, a) { var n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; }
  function activeColKey() {
    var sd = S.sel ? selected() : null;
    if (sd && sd.type === "c" && sd.zoneColor && S.zones) {
      var z = calloutZoneColor(sd, DRAW_D);
      return z === CYAN ? "cyan" : (z === ORANGE ? "orange" : "white");
    }
    return sd ? colKey(sd) : (S.dcol || "white");
  }
  var DAY = 864e5, WEEK = 7 * DAY, PADW = 43, PADM = 10, LEFT_BARS = 3;
  var SHARE_W = 1200, SHARE_H = 900, SHARE_D = 2;
  var PFP = new Image();
  PFP.onload = function () { render(); };
  PFP.src = "cryptosurf-pfp.png"; // the main site's Share PNG logo
  // Lockup copied from chart.js drawShareExtras: 22 CSS px, 7 px gap, drawn unclipped.
  var PFP_D_MAIN = 22, PFP_GAP_MAIN = 7;
  var PFP_SCALE = 1; // device px per CSS px of the canvas being drawn (screen dpr, or Share export scale)
  var PFP_CACHE = {};
  // Crisp pfp: circle stays as in the source; downscale 256 -> 128 -> 64 -> target by halving, cached per target size.
  function pfpBitmap(tp) {
    if (PFP_CACHE[tp]) return PFP_CACHE[tp];
    var src = PFP, sw = PFP.naturalWidth;
    while (sw / 2 >= tp) {
      var half = Math.round(sw / 2), c = document.createElement("canvas");
      c.width = half; c.height = half;
      var cx = c.getContext("2d"); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high";
      cx.drawImage(src, 0, 0, half, half);
      src = c; sw = half;
    }
    var o = document.createElement("canvas"); o.width = tp; o.height = tp;
    var ox = o.getContext("2d"); ox.imageSmoothingEnabled = true; ox.imageSmoothingQuality = "high";
    ox.drawImage(src, 0, 0, tp, tp);
    PFP_CACHE[tp] = o;
    return o;
  }

  function coinDef(id) { for (var i = 0; i < COINS.length; i++) if (COINS[i].id === id) return COINS[i]; return null; }
  var S = { coin: "btc", mode: "price", tf: "weekly", style: "candle", n: null, mult: 1, lastN: 200, tool: null, sel: null, pending: null, drawings: [], view: null, yv: null, yOff: 0, rsi: false, scale: "log", zones: true }; // rsi: optional Wilder RSI 14 pane below price // yv: manual log10 Y range set only by a price-axis drag; yOff: log10 shift from a vertical plot pan (Y still auto-fits on zoom) // yv: manual log10 Y range [l0, l1] (auto-fit off), or null // tool null = idle (no drawing tool)
  var RAW = {}, LIVE = {};
  var cv = document.getElementById("cv"), ctx = cv.getContext("2d");
  var GEO = null, LAST = null, LASTSHARE = null, HOVER = null; // HOVER: crosshair x (CSS px) or null; HOVERY: cursor y (CSS px) or null for the horizontal line

  function key(c) { return "surfcharts.draw.v1." + c; }
  function migrateDrawing(d) {
    if (!d || typeof d !== "object") return d;
    if (d.type === "a" && (d.t == null || d.p == null)) {
      var tipT = d.b && d.b.t != null ? d.b.t : d.t2;
      var tipP = d.b && d.b.p != null ? d.b.p : d.p2;
      if (tipT != null && tipP != null) {
        return { id: d.id || uid(), type: "a", pane: d.pane === "rsi" ? "rsi" : "price", t: tipT, p: tipP, ang: isFinite(d.ang) ? d.ang : Math.PI / 4 };
      }
    }
    return d;
  }
  function load(c) {
    try {
      var a = JSON.parse(localStorage.getItem(key(c)) || "[]");
      return Array.isArray(a) ? a.map(migrateDrawing) : [];
    } catch (e) { return []; }
  }
  function save() { try { localStorage.setItem(key(S.coin), JSON.stringify(S.drawings)); } catch (e) {} }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // ---------------------------------------------------------------- undo / redo (Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z)
  // Session-only history, one undo stack and one redo stack per symbol. Each entry is the drawing state
  // (drawings, selection, unfinished first point and its tool) from just before a drawing action.
  var HIST = {};
  function hist(c) { return HIST[c] || (HIST[c] = { undo: [], redo: [] }); }
  function snapState() { return { drawings: JSON.parse(JSON.stringify(S.drawings)), sel: S.sel, pending: S.pending ? JSON.parse(JSON.stringify(S.pending)) : null, tool: S.tool }; }
  function pushUndo(before) {
    var h = hist(S.coin);
    h.undo.push(before || snapState());
    if (h.undo.length > 200) h.undo.shift();
    h.redo.length = 0;
  }
  function restoreState(st) {
    S.drawings = JSON.parse(JSON.stringify(st.drawings));
    S.pending = st.pending ? JSON.parse(JSON.stringify(st.pending)) : null;
    S.tool = st.tool; // e.g. undoing an unfinished first point keeps the Trend/zone tool active for a new first click
    S.sel = st.sel && S.drawings.some(function (d) { return d.id === st.sel; }) ? st.sel : null;
    PREVIEW = null; MAG = null; closeCoPop();
    save(); render(); // view, zoom and Y scale are untouched
  }
  function undo() { var h = hist(S.coin); if (!h.undo.length) return; h.redo.push(snapState()); restoreState(h.undo.pop()); }
  function redo() { var h = hist(S.coin); if (!h.redo.length) return; h.undo.push(snapState()); restoreState(h.redo.pop()); }

  // ---------------------------------------------------------------- helpers copied from chart.js
  function ms(s) { return Date.parse(s + "T00:00:00Z"); }
  function addDaysIso(iso, d) { return new Date(ms(iso) + d * DAY).toISOString().slice(0, 10); }
  function addMonthsIso(iso, n) {
    var d = new Date(iso + "T00:00:00Z");
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)).toISOString().slice(0, 10);
  }
  function lastDayOfMonth(iso) { return addDaysIso(addMonthsIso(iso.slice(0, 8) + "01", 1), -1); }
  function quarterStart(iso) {
    var m = /^(\d{4})-(\d{2})/.exec(iso || "");
    if (!m) return iso;
    var qm = Math.floor((+m[2] - 1) / 3) * 3 + 1;
    return m[1] + "-" + (qm < 10 ? "0" : "") + qm + "-01";
  }
  function quarterEnd(iso) { return addDaysIso(addMonthsIso(quarterStart(iso), 3), -1); }
  function weekCloseIso(startIso) { return addDaysIso(startIso, 6); }
  function weekStartOnOrBefore(iso) {
    var d = new Date(iso + "T00:00:00Z"), wd = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - wd * DAY).toISOString().slice(0, 10);
  }
  function smaArr(cl, n) {
    var sm = new Array(cl.length).fill(null), su = 0;
    for (var i = 0; i < cl.length; i++) {
      su += cl[i];
      if (i >= n) su -= cl[i - n];
      if (i >= n - 1) sm[i] = su / n;
    }
    return sm;
  }
  // Wilder RSI (TradingView ta.rsi): RMA of gains / losses seeded with their simple mean.
  var RSI_N = 14;
  function rsiArr(cl, n) {
    var out = new Array(cl.length).fill(null), ag = 0, al = 0;
    for (var i = 1; i < cl.length; i++) {
      var ch = cl[i] - cl[i - 1], g = ch > 0 ? ch : 0, l = ch < 0 ? -ch : 0;
      if (i <= n) { ag += g; al += l; if (i === n) { ag /= n; al /= n; } }
      else { ag = (ag * (n - 1) + g) / n; al = (al * (n - 1) + l) / n; }
      if (i >= n) out[i] = al === 0 ? (ag === 0 ? 50 : 100) : 100 - 100 / (1 + ag / al);
    }
    return out;
  }
  function dec(v, d) { return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); }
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
  function pctText(mult) {
    var p = Math.round((parseFloat(mult.toFixed(2)) - 1) * 100);
    if (p > 0) return "+" + p + "%";
    if (p < 0) return "\u2212" + Math.abs(p) + "%";
    return "0%";
  }
  function fmtDay(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""), mo = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    return m ? String(+m[3]) + " " + mo[+m[2] - 1] + " " + m[1] : (iso || "");
  }
  function fmtBarDate(iso, interval) {
    if (interval === "weekly" || interval === false) return fmtDay(iso);
    var m = /^(\d{4})-(\d{2})/.exec(iso || ""), mo = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    if (!m) return iso;
    if (interval === "3m") return "Q" + (Math.floor((+m[2] - 1) / 3) + 1) + " " + m[1];
    return mo[+m[2] - 1] + " " + m[1];
  }
  function rTick(v) { return String(+v.toPrecision(3)) + "x"; }
  function slimTick(x, suffix) { return "$" + (Math.abs(x) >= 10 ? String(Math.round(x)) : String(+x.toPrecision(2))) + suffix; }
  function usdTick(v) {
    var a = Math.abs(v);
    if (a >= 1e12) return slimTick(v / 1e12, "T");
    if (a >= 1e9) return slimTick(v / 1e9, "B");
    if (a >= 1e6) return slimTick(v / 1e6, "M");
    if (a >= 1000) return "$" + (v / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 }) + "k";
    if (a >= 1) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
    return "$" + String(+v.toPrecision(2));
  }
  // Unit-aware value + axis formats for the selected symbol.
  function curFmt() { var c = coinDef(S.coin); return (c && c.fmt) || "usd"; }
  // BTC ratios in TradingView-style BTC decimals (no sats, no $).
  function satsVal(v) {
    var a = Math.abs(v);
    return v.toFixed(a >= 0.01 ? 5 : a >= 0.0001 ? 6 : 8);
  }
  function btcTick(v) {
    var a = Math.abs(v);
    if (a === 0) return "0";
    var d = Math.min(10, Math.max(0, 2 - Math.floor(Math.log10(a))));
    return v.toFixed(d).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  }
  function pctVal(v) {
    var a = Math.abs(v);
    return (a >= 0.1 ? dec(v, 2) : a >= 0.01 ? dec(v, 3) : String(+v.toPrecision(2))) + "%";
  }
  function fmtV(v) {
    if (v == null || !isFinite(v)) return "\u2014";
    var f = curFmt();
    return f === "sats" ? satsVal(v) : f === "pct" ? pctVal(v) : fv(v);
  }
  function tickV(v) {
    var f = curFmt();
    if (f === "pct") return String(+v.toPrecision(3)) + "%";
    if (f === "sats") return btcTick(v);
    return usdTick(v);
  }
  // Zone colour for the chosen SMA and multiple (chart.js zoneOfR with 2 -> N).
  function colorOf(r) {
    if (!(r > 0) || !isFinite(r)) return WHITE;
    if (r <= 1) return S.zones ? CYAN : WHITE;
    return S.mult <= 1 ? WHITE : (r < S.mult ? WHITE : (S.zones ? ORANGE : WHITE));
  }

  // ---------------------------------------------------------------- data (chart.js applyCard / applyMonthly)
  function applyLive(W, live, interval) {
    if (!(live && live.price > 0) || !W.length) return;
    var p = live.price, today = new Date(live.at || Date.now()).toISOString().slice(0, 10);
    var mode = interval === true ? "monthly" : (interval === false ? "weekly" : interval);
    var cur = mode === "3m" ? quarterStart(today) : (mode === "monthly" ? today.slice(0, 8) + "01" : weekStartOnOrBefore(today));
    var lastRaw = String(W[W.length - 1][0]);
    var lastStart = mode === "3m" ? quarterStart(lastRaw) : (mode === "monthly" ? lastRaw.slice(0, 8) + "01" : lastRaw);
    if (lastStart < cur) W.push([cur, p, p, p, p]);
    else { var l = W[W.length - 1]; l[4] = p; l[2] = Math.max(+l[2], p); l[3] = Math.min(+l[3], p); }
  }
  function weeklyData() {
    var j = RAW[S.coin + "-weekly"];
    if (!j) return null;
    var W = j.W.map(function (b) { return b.slice(); });
    var cached = W.length ? +W[W.length - 1][4] : null;
    applyLive(W, LIVE[S.coin], false);
    var cl = W.map(function (b) { return +b[4]; });
    var sm = S.n ? smaArr(cl, S.n) : new Array(cl.length).fill(null);
    var f = sm.findIndex(function (s) { return s != null; });
    var lp = LIVE[S.coin] ? LIVE[S.coin].price : cached;
    return { W: W, cl: cl, op: W.map(function (b) { return +b[1]; }), hi: W.map(function (b) { return +b[2]; }), lo: W.map(function (b) { return +b[3]; }),
      sm: sm, f: f, rsi: rsiArr(cl, RSI_N), interval: "weekly", lastPx: lp, lastSma: sm[sm.length - 1] };
  }
  // Monthly bars; the SMA stays a weekly-close average: each month uses the SMA as of the
  // last weekly close on or before that month's last day (the open month: the latest one).
  function monthlyData(wd) {
    var j = RAW[S.coin + "-monthly"];
    if (!j || !wd) return null;
    var W = (j.M || j.W).map(function (b) { return b.slice(); });
    var cached = W.length ? +W[W.length - 1][4] : null;
    applyLive(W, LIVE[S.coin], true);
    var wc = [];
    for (var i = 0; i < wd.W.length; i++) if (wd.sm[i] != null) wc.push({ closeIso: weekCloseIso(wd.W[i][0]), sma: wd.sm[i], t: ms(wd.W[i][0]) });
    var sm = new Array(W.length).fill(null), wi = 0;
    for (i = 0; i < W.length; i++) {
      var end = lastDayOfMonth(W[i][0]), best = null;
      while (wi < wc.length && wc[wi].closeIso <= end) { best = wc[wi]; wi++; }
      if (best) { sm[i] = best.sma; wi = Math.max(0, wi - 1); }
    }
    var f = sm.findIndex(function (v) { return v != null; });
    var lp = LIVE[S.coin] ? LIVE[S.coin].price : (wd.lastPx || cached);
    var mcl = W.map(function (b) { return +b[4]; });
    return { W: W, cl: mcl, op: W.map(function (b) { return +b[1]; }), hi: W.map(function (b) { return +b[2]; }), lo: W.map(function (b) { return +b[3]; }),
      sm: sm, f: f, rsi: rsiArr(mcl, RSI_N), interval: "monthly", lastPx: lp, lastSma: sm[sm.length - 1],
      smaWeekly: wc.map(function (w) { return { t: w.t, s: w.sma }; }) };
  }
  // History shorter than the SMA: no SMA anywhere, price only (plain white, no zones). f stays a valid
  // index (the first candle) so the default view frames the whole history.
  function noSma(D) { if (D && D.f < 0) { D.f = 0; D.noSma = true; } return D; }
  // Round 18: no SMA selected (naked chart) - every bar has no SMA, plain white, full history by default.
  function naked(D) { if (D && !S.n) { D.sm = D.sm.map(function () { return null; }); D.lastSma = null; if (D.smaWeekly) D.smaWeekly = []; D.f = -1; } return D; }
  function quarterlyData(wd) {
    var j = RAW[S.coin + "-monthly"];
    if (!j || !wd) return null;
    var M = (j.M || j.W);
    var W = [];
    for (var i = 0; i < M.length; i++) {
      var b = M[i], qs = quarterStart(b[0]), o = +b[1], h = +b[2], l = +b[3], c = +b[4];
      var last = W.length ? W[W.length - 1] : null;
      if (!last || last[0] !== qs) W.push([qs, o, h, l, c]);
      else { last[2] = Math.max(last[2], h); last[3] = Math.min(last[3], l); last[4] = c; }
    }
    var cached = W.length ? +W[W.length - 1][4] : null;
    applyLive(W, LIVE[S.coin], "3m");
    var wc = [];
    for (i = 0; i < wd.W.length; i++) if (wd.sm[i] != null) wc.push({ closeIso: weekCloseIso(wd.W[i][0]), sma: wd.sm[i], t: ms(wd.W[i][0]) });
    var sm = new Array(W.length).fill(null), wi = 0;
    for (i = 0; i < W.length; i++) {
      var end = quarterEnd(W[i][0]), best = null;
      while (wi < wc.length && wc[wi].closeIso <= end) { best = wc[wi]; wi++; }
      if (best) { sm[i] = best.sma; wi = Math.max(0, wi - 1); }
    }
    var f = sm.findIndex(function (v) { return v != null; });
    var lp = LIVE[S.coin] ? LIVE[S.coin].price : (wd.lastPx || cached);
    var qcl = W.map(function (b) { return +b[4]; });
    return { W: W, cl: qcl, op: W.map(function (b) { return +b[1]; }), hi: W.map(function (b) { return +b[2]; }), lo: W.map(function (b) { return +b[3]; }),
      sm: sm, f: f, rsi: rsiArr(qcl, RSI_N), interval: "3m", lastPx: lp, lastSma: sm[sm.length - 1],
      smaWeekly: wc.map(function (w) { return { t: w.t, s: w.sma }; }) };
  }
  function data() {
    var wd = weeklyData();
    if (!wd || !wd.W.length) return null;
    if (S.tf === "weekly") return noSma(naked(wd));
    if (S.tf === "3m") { var qd = quarterlyData(wd); return qd && qd.W.length ? noSma(naked(qd)) : null; }
    var md = monthlyData(wd);
    return md && md.W.length ? noSma(naked(md)) : null;
  }
  function barEnd(D, i) {
    if (D.interval === "3m") return ms(addMonthsIso(D.W[i][0], 3));
    if (D.interval === "monthly") return ms(addMonthsIso(D.W[i][0], 1));
    return ms(D.W[i][0]) + WEEK;
  }
  function barDur(D) { return D.interval === "3m" ? 91.31 * DAY : (D.interval === "monthly" ? 30.44 * DAY : WEEK); }
  function fullDomain(D) {
    var W = D.W, f = D.f, n = W.length - 1, isM = D.interval === "monthly", isQ = D.interval === "3m";
    var first = ms(W[f][0]), lastEnd = barEnd(D, n), PADQ = 4;
    var oldT0 = isQ ? ms(addMonthsIso(W[f][0], -3 * PADQ)) : (isM ? ms(addMonthsIso(W[f][0], -PADM)) : first - PADW * WEEK);
    var oldT1 = isQ ? ms(addMonthsIso(W[n][0], 3 * (1 + PADQ))) : (isM ? ms(addMonthsIso(W[n][0], 1 + PADM)) : ms(W[n][0]) + (1 + PADW) * WEEK);
    var rf = (oldT1 - lastEnd) / (oldT1 - oldT0);
    var t0 = isQ ? ms(addMonthsIso(W[f][0], -3 * 2)) : (isM ? ms(addMonthsIso(W[f][0], -LEFT_BARS)) : first - LEFT_BARS * WEEK);
    return { t0: t0, t1: t0 + (lastEnd - t0) / (1 - rf), lastEnd: lastEnd, rf: rf };
  }
  // Free navigation: X may zoom out to the whole history and pan so that up to FUTURE_FRAC of the visible
  // span is empty space past the latest candle and the first candle reaches at most mid-plot (round 16).
  var FUTURE_FRAC = 0.85, LEFT_SLACK = 0.5;
  // Widest zoom-out: 1.5x the default span, or enough to show the whole history back to the first candle (round 15).
  function maxSpan(D) {
    var dom = fullDomain(D);
    var whole = (dom.lastEnd - ms(D.W[0][0]) + LEFT_BARS * barDur(D)) / (1 - dom.rf);
    return Math.max(dom.t1 - dom.t0, whole); // full zoom-out frames the whole history (default right margin)
  }
  function clampView(v, D) {
    if (!v) return null;
    var dom = fullDomain(D), bar = barDur(D);
    var minSpan = D.interval === "3m" ? 6 * bar : (D.interval === "monthly" ? 10 * bar : 12 * WEEK);
    var span = Math.max(minSpan, v.t1 - v.t0);
    var first = ms(D.W[0][0]), want = span;
    span = Math.min(span, maxSpan(D));
    // Span capped at full zoom-out: keep the view's centre (not its left edge), so more wheel-out does not drift left.
    var vt0 = want > span ? (v.t0 + v.t1) / 2 - span / 2 : v.t0;
    // TradingView-like: the first candle can reach at most the middle of the plot; as the view widens to the
    // full history, the left slack shrinks to the default few bars and the right space to the default margin.
    var full = dom.t1 - dom.t0, mx = maxSpan(D), k = mx > full ? Math.max(0, Math.min(1, (span - full) / (mx - full))) : (span >= mx ? 1 : 0);
    var slack = Math.max(LEFT_BARS * bar, LEFT_SLACK * (1 - k) * span);
    var lo = first - slack, hi = dom.lastEnd + (FUTURE_FRAC * (1 - k) + dom.rf * k) * span;
    if (hi - lo < span) lo = hi - span;
    var t0 = Math.max(lo, Math.min(vt0, hi - span));
    return { t0: t0, t1: t0 + span };
  }
  function isLin() { return S.scale === "lin"; }
  function clampYV(yv) {
    if (isLin()) {
      var sp0 = yv[1] - yv[0];
      if (!(sp0 > 0) || !isFinite(sp0)) return null;
      return [yv[0], yv[0] + sp0];
    }
    var span = Math.max(0.08, Math.min(6, yv[1] - yv[0]));
    var c = (yv[0] + yv[1]) / 2;
    c = Math.max(-12, Math.min(16, c));
    return [c - span / 2, c + span / 2];
  }

  // ---------------------------------------------------------------- live price
  function parseLive(j) {
    if (j && j.price != null) return +j.price;
    if (j && j.result) { var k = Object.keys(j.result)[0]; if (k && j.result[k].c) return +j.result[k].c[0]; }
    return NaN;
  }
  function ticker(url) {
    var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 5000);
    return fetch(url, { signal: ac.signal, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) { var p = parseLive(j); if (!(p > 0) || !isFinite(p)) throw new Error("bad price"); return { price: p, at: Date.now() }; })
      .finally(function () { clearTimeout(to); });
  }
  // Caps: one batched TradingView scanner call per page load (text/plain = CORS simple request, no preflight).
  var TV_SCAN = "https://scanner.tradingview.com/global/scan", TV_P = null;
  function tvCaps() {
    if (TV_P) return TV_P;
    var tset = {}, tickers = [];
    COINS.forEach(function (c) {
      if (c.tv && !tset[c.tv]) { tset[c.tv] = 1; tickers.push(c.tv); }
      if (c.tvRatio) [c.tvRatio[0], c.tvRatio[1]].forEach(function (tk) { if (!tset[tk]) { tset[tk] = 1; tickers.push(tk); } });
    });
    var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 7000);
    TV_P = fetch(TV_SCAN, { method: "POST", headers: { "Content-Type": "text/plain;charset=UTF-8" }, body: JSON.stringify({ symbols: { tickers: tickers }, columns: ["close"] }), signal: ac.signal, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) {
        var out = {}, at = Date.now();
        (j && Array.isArray(j.data) ? j.data : []).forEach(function (row) {
          var v = row && Array.isArray(row.d) ? row.d[0] : null;
          if (row && typeof row.s === "string" && typeof v === "number" && isFinite(v) && v > 0) out[row.s] = { price: v, at: at };
        });
        return out;
      })
      .catch(function () { return {}; })
      .finally(function () { clearTimeout(to); });
    return TV_P;
  }
  function synthTicker(pair) {
    if (pair[0].indexOf("http") === 0) {
      return Promise.all([ticker(pair[0]), ticker(pair[1])]).then(function (r) {
        var v = r[0].price / r[1].price;
        if (!(v > 0) || !isFinite(v)) throw new Error("bad synth");
        return { price: v, at: Date.now() };
      });
    }
    var ac = new AbortController(), to = setTimeout(function () { ac.abort(); }, 5000);
    return fetch(KK + pair[0] + "," + pair[1], { signal: ac.signal, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); })
      .then(function (j) {
        var res = j && j.result, a = res && res[pair[0]] && res[pair[0]].c && +res[pair[0]].c[0];
        var b = res && res[pair[1]] && res[pair[1]].c && +res[pair[1]].c[0];
        var v = a / b;
        if (!(v > 0) || !isFinite(v)) throw new Error("bad kraken synth");
        return { price: v, at: Date.now() };
      })
      .finally(function () { clearTimeout(to); });
  }
  function fetchLive(c) {
    var cd = coinDef(c);
    if (cd.tv) return tvCaps().then(function (m) { return m[cd.tv] || null; }).catch(function () { return null; });
    if (cd.tvRatio) return tvCaps().then(function (m) {
      var a = m[cd.tvRatio[0]], b = m[cd.tvRatio[1]];
      if (!(a && b && a.price > 0 && b.price > 0)) return null;
      var v = (a.price / b.price) * (cd.tvRatio[2] || 1);
      if (!(v > 0) || !isFinite(v) || (cd.fmt === "pct" && v > 100)) return null;
      return { price: v, at: a.at || Date.now() };
    }).catch(function () { return null; });
    var tries = [];
    if (cd.live) cd.live.forEach(function (u) { tries.push(function () { return ticker(u); }); });
    if (cd.liveSynth) cd.liveSynth.forEach(function (pr) { tries.push(function () { return synthTicker(pr); }); });
    if (!tries.length) return Promise.resolve(null);
    return tries.reduce(function (p, fn) { return p.catch(fn); }, Promise.reject()).catch(function () { return null; });
  }

  // ---------------------------------------------------------------- layout
  function layout(w, share, h) {
    var mob = !share && w < 640;
    var G = { W: w, share: share, mob: mob, rsi: !!S.rsi, naked: !S.n };
    if (share) {
      G.Pd = 56; G.L = (S.mode !== "relative" && curFmt() === "sats") ? 124 : 104; G.R = w - 52; G.T = 132;
      var sPlotH = 520;
      G.B = G.T + sPlotH;
      var sRGap = 16, sRH = 220;
      G.RT = G.B + sRGap; G.RB = G.RT + sRH;
      G.BB = G.rsi ? G.RB : G.B;
      G.fs = 17.5; G.yr = 22;
      G.zly = G.BB + G.yr + 44;
      G.ny = G.zly + 22;
      if (G.naked) { var sCut = (G.ny - G.zly) + 44 - 30; G.ny = G.BB + G.yr + 30; G.nakedCut = sCut; }
      G.ml = 16; G.mv = 30; G.mly = 26; G.mvy = 62;
      G.H = SHARE_H + (G.rsi ? sRGap + sRH : 0) - (G.naked ? G.nakedCut : 0);
      G.lw = 2.25; G.smaw = 1.5;
      return G;
    }
    // Fullscreen fixed-viewport layout (round 20): fits exact container w x h with zero page scroll.
    // Toggling RSI splits the available plot height (~69% price / ~31% RSI), pushing price up.
    G.Pd = mob ? 10 : 24;
    G.L = mob ? 46 : 78;
    if (S.mode !== "relative" && curFmt() === "sats") G.L = mob ? 62 : 92; // long BTC-decimal ticks (0.0000005)
    G.R = w - (mob ? 8 : 20);
    G.T = mob ? 40 : 60;
    G.fs = mob ? 10.5 : 13.5;
    G.yr = mob ? 14 : 19;
    G.ml = mob ? 9.5 : 12.5; G.mv = mob ? 16 : 22;
    G.mly = mob ? 15 : 19; G.mvy = mob ? 33 : 44;
    var fourMob = mob && !G.naked; // mobile: 3 or 4 metric cells always wrap into 2 rows
    var rowH = G.mvy + (mob ? 9 : 14);
    var metricsH = (mob ? 43 : 56) + (fourMob ? rowH : 0);
    var yrToLeg = mob ? 24 : 34, legToNy = mob ? 12 : 18;
    // Mobile with a multiple (>= 2x) in Regular mode: legend wraps into 2 centred rows.
    G.legRow = (mob && !G.naked && S.mult > 1 && S.mode !== "relative" && S.zones) ? 16 : 0;
    var bbToNy = G.naked ? G.yr + (mob ? 15 : 22) : G.yr + yrToLeg + legToNy + G.legRow;
    var targetH = h && h > 100 ? h : (mob ? 520 : 680);
    var avail = Math.max(mob ? 140 : 200, targetH - G.T - bbToNy - metricsH);
    if (G.rsi) {
      var rGap = mob ? 8 : 12;
      var rH = Math.max(mob ? 76 : 108, Math.round((avail - rGap) * (mob ? 0.32 : 0.30)));
      var plotH = Math.max(mob ? 80 : 120, avail - rGap - rH);
      G.B = G.T + plotH; G.RT = G.B + rGap; G.RB = G.RT + rH; G.BB = G.RB;
    } else {
      G.B = G.T + avail; G.RT = G.B; G.RB = G.B; G.BB = G.B;
    }
    G.zly = G.BB + G.yr + yrToLeg;
    G.ny = G.BB + bbToNy;
    G.H = targetH;
    G.lw = mob ? 1.75 : 2.25; G.smaw = 1.5;
    return G;
  }
  function scales(G, D) {
    var dom = fullDomain(D), v = S.view ? clampView(S.view, D) : null;
    var zoomed = !!v && (v.t1 - v.t0) < (dom.t1 - dom.t0) * 0.999;
    var t0 = v ? v.t0 : dom.t0, t1 = v ? v.t1 : dom.t1;
    var lo = Infinity, hi = -Infinity;
    for (var i = 0; i < D.W.length; i++) {
      if (!(barEnd(D, i) > t0 && ms(D.W[i][0]) < t1)) continue;
      var s = D.sm[i];
      if (S.mode === "relative") { if (s == null) continue; lo = Math.min(lo, D.lo[i] / s); hi = Math.max(hi, D.hi[i] / s); }
      else if (s == null) { lo = Math.min(lo, D.lo[i]); hi = Math.max(hi, D.hi[i]); }
      else { lo = Math.min(lo, D.lo[i], s); hi = Math.max(hi, D.hi[i], s * S.mult); }
    }
    var k = D.W.length - 1;
    if (!(hi > 0) || !(lo > 0)) {
      var sk = D.sm[k];
      if (S.mode === "relative") { if (sk) { lo = D.lo[k] / sk; hi = D.hi[k] / sk; } else { lo = 0.5; hi = 2; } }
      else if (sk) { lo = Math.min(D.lo[k], sk); hi = Math.max(D.hi[k], S.mult * sk); }
      else { lo = D.lo[k]; hi = D.hi[k]; }
    }
    var bot = lo / 1.15, top = hi * 1.15;
    // Multiple view always shows the N x line with room above it (chart.js: 2x -> 2.4).
    if (S.mode === "relative") top = Math.max(top, S.mult * 1.2);
    G.lin = isLin();
    var l0 = 0, l1 = 1;
    if (G.lin) {
      // Linear price scale: same auto-fit bounds; manual ranges stored in linear units, yOff as a fraction of the span.
      G.autoY = [bot, top];
      if (!S.yv && S.yOff) { bot += S.yOff; top += S.yOff; }
      if (S.yv) { var yvl = clampYV(S.yv); if (yvl) { bot = yvl[0]; top = yvl[1]; } }
      if (!(top > bot) || !isFinite(top) || !isFinite(bot)) { bot = 0; top = 1; }
    } else {
      l0 = Math.log10(bot); l1 = Math.log10(top);
      G.autoY = [l0, l1];
      if (!S.yv && S.yOff) { l0 += S.yOff; l1 += S.yOff; bot = Math.pow(10, l0); top = Math.pow(10, l1); }
      if (S.yv) { var yv = clampYV(S.yv); if (yv) { l0 = yv[0]; l1 = yv[1]; bot = Math.pow(10, l0); top = Math.pow(10, l1); } }
    }
    G.bot = bot; G.top = top;
    G.t0 = t0; G.t1 = t1; G.zoomed = zoomed;
    G.X = function (t) { return G.L + (t - t0) / (t1 - t0) * (G.R - G.L); };
    G.Y = G.lin ? function (p) { return G.T + (top - p) / (top - bot) * (G.B - G.T); }
      : function (p) { return G.T + (l1 - Math.log10(p)) / (l1 - l0) * (G.B - G.T); };
    G.iX = function (x) { return t0 + (x - G.L) / (G.R - G.L) * (t1 - t0); };
    G.iY = G.lin ? function (y) { return top - (y - G.T) / (G.B - G.T) * (top - bot); }
      : function (y) { return Math.pow(10, l1 - (y - G.T) / (G.B - G.T) * (l1 - l0)); };
    // RSI pane (round 20): auto-fit Y to the visible RSI series while always keeping at least 30..70
    // cleanly inside, eliminating dead space above 70 and below 30.
    var rLo = Infinity, rHi = -Infinity;
    for (var ri = 0; ri < D.W.length; ri++) {
      if (!(barEnd(D, ri) > t0 && ms(D.W[ri][0]) < t1)) continue;
      var rv = D.rsi[ri];
      if (rv != null && isFinite(rv)) { if (rv < rLo) rLo = rv; if (rv > rHi) rHi = rv; }
    }
    if (!(rHi >= rLo)) {
      for (var ri2 = 0; ri2 < D.rsi.length; ri2++) {
        var rv2 = D.rsi[ri2];
        if (rv2 != null && isFinite(rv2)) { if (rv2 < rLo) rLo = rv2; if (rv2 > rHi) rHi = rv2; }
      }
    }
    if (!(rHi >= rLo)) { rLo = 30; rHi = 70; }
    var rsiMin = Math.max(0, Math.min(26, rLo - 3));
    var rsiMax = Math.min(100, Math.max(74, rHi + 3));
    if (rsiMax - rsiMin < 20) { var rm = (rsiMin + rsiMax) / 2; rsiMin = Math.max(0, rm - 10); rsiMax = Math.min(100, rsiMin + 20); }
    var rp = G.share ? 6 : (G.mob ? 3 : 4), rtop = G.share ? 19 : (G.mob ? 13 : 16);
    var rSpan = rsiMax - rsiMin;
    G.rsiMin = rsiMin; G.rsiMax = rsiMax;
    G.RY = function (v) { return G.RT + rtop + (rsiMax - v) / rSpan * (G.RB - G.RT - rtop - rp); };
    G.iRY = function (y) { return rsiMax - (y - G.RT - rtop) / (G.RB - G.RT - rtop - rp) * rSpan; };
    return G;
  }

  // ---------------------------------------------------------------- chart pieces (from chart.js, cuts at 1 and N)
  function buildPts(G, D) {
    var pts = [];
    var rel = S.mode === "relative";
    for (var i = 0; i < D.W.length; i++) {
      var be = barEnd(D, i), t = ms(D.W[i][0]);
      if (be < G.t0 - 40 * DAY || t > G.t1 + 40 * DAY) continue;
      var s = D.sm[i], x0 = G.X(t), x1 = G.X(be);
      if (rel && s == null) continue; // Multiple: only where the SMA exists
      // u = value in plot units (price, or price / SMA in Multiple); no SMA yet: s = null, plain white.
      var u = rel ? function (v) { return v / s; } : function (v) { return v; };
      pts.push({ x0: x0, x1: x1, cx: (x0 + x1) / 2, s: s, r: s != null ? D.cl[i] / s : null, rLo: s != null ? D.lo[i] / s : null, rHi: s != null ? D.hi[i] / s : null, isPrice: !rel,
        o: u(D.op[i]), h: u(D.hi[i]), l: u(D.lo[i]), c: u(D.cl[i]), rsi: D.rsi[i],
        yp: G.Y(u(D.cl[i])), t: D.W[i][0], p: D.cl[i] });
    }
    return pts;
  }
  // OHLC candles (round 15): wick low..high, body open..close, snapped to device pixels. Zone colours cut
  // exactly at the SMA and N x SMA lines. Up (c >= o) = hollow (zone-colour outline, background inside so the
  // wick never shows through), down = filled; bodies under ~3 device px are drawn solid.
  function drawCandles(x, G, pts, dpr, out) {
    var px = 1 / dpr;
    var slot0 = pts.length ? Math.max(px, pts[0].x1 - pts[0].x0) : px, w;
    if (slot0 >= 1.6) w = slot0 * 0.72; else if (slot0 >= 0.9) w = Math.max(px, slot0 - px); else w = Math.max(px, slot0 * 0.92);
    w = Math.min(w, G.mob ? 14 : 22);
    var ww = Math.max(1, Math.round(dpr)), ow = Math.max(1, Math.round(dpr));   // wick + outline: 1 CSS px
    var bw = Math.max(1, Math.round(w * dpr));
    if (bw >= 3 && (bw - ww) % 2) bw -= 1;      // odd/even match so the wick sits dead centre
    var solid = bw < Math.max(3, 2 * ow + 1);
    var Yd = function (v) { return Math.round(G.Y(v) * dpr); };
    pts.forEach(function (q) {
      var xd = Math.round(q.cx * dpr - bw / 2), xw = solid && bw < ww ? Math.round(q.cx * dpr - ww / 2) : xd + Math.floor((bw - ww) / 2);
      var yH = Yd(q.h), yL = Yd(q.l); if (yL - yH < 1) yL = yH + 1;
      var yT = Yd(Math.max(q.o, q.c)), yB = Yd(Math.min(q.o, q.c)); if (yB - yT < 1) yB = yT + 1;
      var up = q.c >= q.o;
      function paint(col) {
        x.fillStyle = col;
        x.fillRect(xw / dpr, yH / dpr, Math.min(ww, bw > ww ? ww : bw) / dpr, (yL - yH) / dpr);
        x.fillRect(xd / dpr, yT / dpr, bw / dpr, (yB - yT) / dpr);
        if (up && !solid && yB - yT > 2 * ow) { x.fillStyle = BG; x.fillRect((xd + ow) / dpr, (yT + ow) / dpr, (bw - 2 * ow) / dpr, (yB - yT - 2 * ow) / dpr); }
      }
      if (q.s == null) { if (out) out.push({ c: WHITE, a: q.l, b: q.h }); paint(WHITE); return; }
      var cuts = [q.rLo];
      if (q.rLo < 1 && q.rHi > 1) cuts.push(1);
      if (S.mult > 1 && q.rLo < S.mult && q.rHi > S.mult) cuts.push(S.mult);
      cuts.push(q.rHi);
      var toU = function (r) { return q.isPrice ? r * q.s : r; };
      if (cuts.length === 2) { var c0 = colorOf((q.rLo + q.rHi) / 2); if (out) out.push({ c: c0, a: q.rLo, b: q.rHi }); paint(c0); return; }
      for (var k = 0; k < cuts.length - 1; k++) {
        var a = cuts[k], b = cuts[k + 1];
        if (!(b > a)) continue;
        var col = colorOf((a + b) / 2);
        if (out) out.push({ c: col, a: a, b: b });
        var y0 = k === cuts.length - 2 ? Math.min(yH, Yd(toU(b))) : Yd(toU(b)), y1 = k === 0 ? Math.max(yL, Yd(toU(a))) : Yd(toU(a));
        if (!(y1 > y0)) continue;
        x.save(); x.beginPath(); x.rect((xd - 2) / dpr, y0 / dpr, (bw + 4) / dpr, (y1 - y0) / dpr); x.clip();
        paint(col);
        x.restore();
      }
    });
  }
  function drawLine(x, G, pts, out) {
    var runs = [], cur = null;
    for (var i = 0; i < pts.length - 1; i++) {
      var A = pts[i], B = pts[i + 1];
      if (A.s == null || B.s == null) { // no SMA yet: plain white
        if (out) out.push({ c: WHITE, a: Math.min(A.p, B.p), b: Math.max(A.p, B.p) });
        if (cur && cur.c === WHITE) cur.p.push(B.cx, B.yp); else { cur = { c: WHITE, p: [A.cx, A.yp, B.cx, B.yp] }; runs.push(cur); }
        continue;
      }
      var la = Math.log(A.r), lb = Math.log(B.r), fr = [0];
      (S.mult > 1 ? [1, S.mult] : [1]).forEach(function (k) { if ((A.r - k) * (B.r - k) < 0) fr.push((Math.log(k) - la) / (lb - la)); });
      fr.push(1); fr.sort(function (p, q) { return p - q; });
      for (var j = 0; j < fr.length - 1; j++) {
        var u0 = fr[j], u1 = fr[j + 1];
        if (!(u1 > u0)) continue;
        var col = colorOf(Math.exp(la + (u0 + u1) / 2 * (lb - la)));
        if (out) out.push({ c: col, a: Math.min(Math.exp(la + u0 * (lb - la)), Math.exp(la + u1 * (lb - la))), b: Math.max(Math.exp(la + u0 * (lb - la)), Math.exp(la + u1 * (lb - la))) });
        var xa = A.cx + (B.cx - A.cx) * u0, ya = A.yp + (B.yp - A.yp) * u0, xb = A.cx + (B.cx - A.cx) * u1, yb = A.yp + (B.yp - A.yp) * u1;
        if (cur && cur.c === col) cur.p.push(xb, yb); else { cur = { c: col, p: [xa, ya, xb, yb] }; runs.push(cur); }
      }
    }
    x.lineWidth = G.lw; x.lineJoin = "round"; x.lineCap = "butt";
    runs.forEach(function (rn) {
      x.beginPath(); x.moveTo(rn.p[0], rn.p[1]);
      for (var k = 2; k < rn.p.length; k += 2) x.lineTo(rn.p[k], rn.p[k + 1]);
      x.strokeStyle = rn.c; x.stroke();
    });
  }
  function dashed(x, path, color, width, dash) {
    x.save(); x.strokeStyle = color; x.lineWidth = width; x.setLineDash(dash); x.lineCap = "butt"; x.lineJoin = "round";
    x.beginPath(); path(); x.stroke(); x.restore();
  }
  function timeTicks(x, G, Tx) {
    var minGap = G.mob ? 8 : 10, plotW = G.R - G.L, spanY = (G.t1 - G.t0) / (365.25 * DAY), labels = [];
    var need = x.measureText("2026").width + minGap * 2;
    if (spanY > 3.2) {
      var step = [1, 2, 4, 5, 10].filter(function (s) { return plotW / spanY * s >= need; })[0] || 10;
      for (var yy = new Date(G.t0).getUTCFullYear(); yy <= new Date(G.t1).getUTCFullYear() + 1; yy++) if (!(yy % step)) labels.push({ t: Date.UTC(yy, 0, 1), s: String(yy) });
    } else {
      var stepM = [1, 2, 3, 6, 12].filter(function (s) { return plotW / (spanY * 12) * s >= need; })[0] || 12;
      var MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"], d0 = new Date(G.t0), y = d0.getUTCFullYear(), m = d0.getUTCMonth();
      for (var n = 0; n < 400; n++) {
        var t = Date.UTC(y, m, 1);
        if (t > G.t1) break;
        if (m % stepM === 0) labels.push({ t: t, s: m === 0 ? String(y) : MON[m] });
        m++; if (m > 11) { m = 0; y++; }
      }
    }
    var lastRight = G.L - minGap;
    labels.forEach(function (lb) {
      var tw = x.measureText(lb.s).width, xx = G.X(lb.t), l = xx - tw / 2, r = xx + tw / 2;
      if (l < G.L || r > G.R || l < lastRight + minGap) return;
      Tx(lb.s, xx, G.BB + G.yr, AX, "center"); lastRight = r;
    });
  }
  function linTicks(G) {
    // Clean linear ticks: aim for a log-like label count (about 6-9), nice 1/2/2.5/5 steps.
    var range = G.top - G.bot, H = G.B - G.T;
    if (!(range > 0) || !isFinite(range)) return [];
    var want = Math.max(3, Math.min(G.mob ? 7 : 8, Math.floor(H / (G.mob ? 44 : 64))));
    var raw = range / want, e = Math.pow(10, Math.floor(Math.log10(raw))), step = e * 10;
    [1, 2, 2.5, 5, 10].some(function (m) { if (m * e >= raw) { step = m * e; return true; } return false; });
    var gen = function (st) { var o = [], k0 = Math.ceil(G.bot / st - 1e-9); for (var k = k0; k * st <= G.top + st * 1e-9 && o.length < 40; k++) o.push(+(k * st).toPrecision(12)); return o; };
    var out = gen(step);
    // Short plots (small phones, RSI open): if the nice step leaves fewer than 3 labels, use the next finer nice step.
    if (out.length < 3) {
      var m = +(step / e).toPrecision(3), finer = m === 10 ? 5 : m === 5 ? 2.5 : m === 2.5 ? 2 : m === 2 ? 1 : 0.5;
      var alt = gen(+(finer * e).toPrecision(12));
      if (alt.length > out.length && (alt.length < 2 || Math.abs(G.Y(alt[1]) - G.Y(alt[0])) >= (G.mob ? 26 : 32))) out = alt;
    }
    return out;
  }
  // Linear labels: skip any whose text would be clipped by the plot top/bottom or run into the year row.
  function linLabelFits(G, y) {
    var half = G.fs * 0.55, top = y - half, bot = y + half;
    if (top < G.T - 2) return false;
    var limit = G.rsi ? G.B + 2 : Math.min(G.B + 2, G.BB + G.yr - G.fs - 3);
    return bot <= limit;
  }
  function priceTicks(G) {
    if (G.lin) return linTicks(G);
    var minPx = G.mob ? 22 : 30, sets = [[1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8], [1, 2, 3, 5, 7], [1, 2, 5], [1]];
    for (var si = 0; si < sets.length; si++) {
      var c = [];
      for (var e = -8; e <= 13; e++) sets[si].forEach(function (m) { var v = +(m * Math.pow(10, e)).toPrecision(3); if (v >= G.bot && v <= G.top) c.push(v); });
      c.sort(function (a, b) { return a - b; });
      var okk = c.length >= 2 || si === sets.length - 1;
      for (var k = 1; k < c.length; k++) if (Math.abs(G.Y(c[k]) - G.Y(c[k - 1])) < minPx) { okk = false; break; }
      if (okk && c.length <= 12) return c;
    }
    var last = null;
    return c.filter(function (v) { var y = G.Y(v); if (last != null && Math.abs(last - y) < minPx) return false; last = y; return true; });
  }

  // ---------------------------------------------------------------- panes + drawings
  function paneOf(d) { return d && d.pane === "rsi" ? "rsi" : "price"; }
  function modeOf(d) { return d && d.mode === "relative" ? "relative" : "price"; }
  function visDrawing(d) { return !!d && (d.type !== "c" || !d.tf || d.tf === S.tf) && (paneOf(d) === "rsi" || modeOf(d) === S.mode); }
  function shown(d, G) { return visDrawing(d) && (paneOf(d) === "price" || !!(G || GEO || {}).rsi); }
  // Screen Y of a drawing value in its pane, and back.
  function yIn(G, pane, v) { return pane === "rsi" ? G.RY(v) : G.Y(v); }
  function vIn(G, pane, y) { return pane === "rsi" ? G.iRY(y) : G.iY(y); }
  function drawArrowHead(x, x1, y1, x2, y2, len, hw) {
    var ang = Math.atan2(y2 - y1, x2 - x1);
    if (!isFinite(ang)) return;
    x.save();
    x.fillStyle = DCOL_ARROW;
    x.beginPath();
    x.moveTo(x2, y2);
    x.lineTo(x2 - len * Math.cos(ang) + hw * Math.sin(ang), y2 - len * Math.sin(ang) - hw * Math.cos(ang));
    x.lineTo(x2 - len * Math.cos(ang) - hw * Math.sin(ang), y2 - len * Math.sin(ang) + hw * Math.cos(ang));
    x.closePath();
    x.fill();
    x.restore();
  }
  function arrowLen(G) { return G.share ? 30 : (G.mob ? 18 : 22); }
  function arrowPts(G, d) {
    var pn = paneOf(d), x2 = G.X(d.t), y2 = yIn(G, pn, d.p), len = arrowLen(G), ang = isFinite(d.ang) ? d.ang : Math.PI / 4;
    return { x1: x2 - Math.cos(ang) * len, y1: y2 - Math.sin(ang) * len, x2: x2, y2: y2, len: len, ang: ang };
  }
  // Selection dots: very faint fill (~12%) so the candle/wick underneath stays visible, with the usual outline.
  function dotFill(x, col) { x.fillStyle = rgba(col, 0.12); }

  // ---------------------------------------------------------------- callout tool
  function fmtCalloutDate(iso, interval) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""), mo = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    if (!m) return iso || "";
    if (interval === "weekly") return mo[+m[2] - 1] + " " + (+m[3]) + ", " + m[1];
    if (interval === "3m") return "Q" + (Math.floor((+m[2] - 1) / 3) + 1) + " " + m[1];
    return mo[+m[2] - 1] + " " + m[1];
  }
  function isBarClosed(D, i) { return barEnd(D, i) <= Date.now(); }
  function barCenterT(D, i) { return (ms(D.W[i][0]) + barEnd(D, i)) / 2; }
  function barIndexByIso(D, iso) {
    if (!D || !D.W) return -1;
    for (var i = 0; i < D.W.length; i++) if (D.W[i][0] === iso) return i;
    return -1;
  }
  function nearestBarIndex(G, D, px, pane) {
    var best = -1, bd = Infinity;
    for (var i = 0; i < D.W.length; i++) {
      if (pane === "rsi" && D.rsi[i] == null) continue;
      if (pane === "price" && S.mode === "relative" && D.sm[i] == null) continue;
      var cx = G.X(barCenterT(D, i));
      if (cx < G.L - 10 || cx > G.R + 10) continue;
      var dist = Math.abs(cx - px);
      if (dist < bd) { bd = dist; best = i; }
    }
    return best;
  }
  function calloutAnchorVal(D, i, pane, src, isRel) {
    if (pane === "rsi") return D.rsi[i];
    var raw = src === "low" ? D.lo[i] : (src === "high" ? D.hi[i] : D.cl[i]);
    if (isRel) return D.sm[i] != null ? raw / D.sm[i] : null;
    return raw;
  }
  function fmtCalloutVal(v, pane, isRel) {
    if (v == null || !isFinite(v)) return "\u2014";
    if (pane === "rsi") return v.toFixed(1);
    if (isRel) return v.toFixed(2) + "x";
    return fmtV(v);
  }
  // Automatically shown phrases must beat at least one year of earlier closed bars.
  var CALLOUT_MIN_LOOKBACK = { weekly: 52, monthly: 12, "3m": 4 };
  function calloutStats(D, i, pane, src) {
    var out = [], open = !isBarClosed(D, i), suf = open ? " so far" : "";
    var minLook = CALLOUT_MIN_LOOKBACK[D.interval] || 52;
    function phrase(prefix, hit) {
      return prefix + (hit >= 0 ? " since " + fmtCalloutDate(D.W[hit][0], D.interval) : " ever") + suf;
    }
    function extremes(values, noun, lowKey, highKey) {
      var v = values[i];
      if (v == null || !isFinite(v)) return;
      var lowN = 0, highN = 0, lowHit = -1, highHit = -1, lowDone = false, highDone = false;
      for (var j = i - 1; j >= 0 && (!lowDone || !highDone); j--) {
        if (!isBarClosed(D, j) || values[j] == null || !isFinite(values[j])) continue;
        if (!lowDone) {
          if (values[j] < v) { lowHit = j; lowDone = true; } else lowN++;
        }
        if (!highDone) {
          if (values[j] > v) { highHit = j; highDone = true; } else highN++;
        }
      }
      if (lowN >= minLook && noun !== "high") out.push({ key: lowKey, since: lowHit, dir: 1, label: phrase("Lowest " + noun, lowHit) });
      if (highN >= minLook && noun !== "low") out.push({ key: highKey, since: highHit, dir: -1, label: phrase("Highest " + noun, highHit) });
    }
    if (pane === "rsi") {
      extremes(D.rsi, "RSI close", "rsi_low", "rsi_high");
      out.push({ key: "val", dir: 0, label: "", title: "Value only" });
      return out;
    }
    var prev = -1;
    for (var k = i - 1; k >= 0; k--) { if (isBarClosed(D, k)) { prev = k; break; } }
    if (S.n && src === "close" && D.sm[i] != null && prev >= 0 && D.sm[prev] != null) {
      var below = D.cl[i] < D.sm[i] && D.cl[prev] >= D.sm[prev];
      var above = D.cl[i] > D.sm[i] && D.cl[prev] <= D.sm[prev];
      if (below || above) {
        var hit = -1, streak = 0;
        for (k = prev; k >= 0; k--) {
          if (!isBarClosed(D, k) || D.sm[k] == null) continue;
          if (below ? D.cl[k] < D.sm[k] : D.cl[k] > D.sm[k]) { hit = k; break; }
          streak++;
        }
        if (streak >= minLook) {
          var name = SMAS[S.n] + " SMA";
          out.push({ key: below ? "sma_below" : "sma_above", since: hit, dir: below ? 1 : -1,
            label: phrase("First close " + (below ? "below " : "above ") + name, hit) });
        }
      }
    }
    var arr = src === "low" ? D.lo : (src === "high" ? D.hi : D.cl);
    extremes(arr, src === "low" ? "low" : (src === "high" ? "high" : "close"), "low_since", "high_since");
    // "Ever" (-1) ranks highest, then the oldest "since" bar; ties keep their original order.
    out.forEach(function (st, n) { st.order = n; });
    out.sort(function (a, b) { return a.since - b.since || a.order - b.order; });
    out.push({ key: "val", dir: src === "low" ? 1 : (src === "high" ? -1 : 0), label: "", title: "Value only" });
    return out;
  }
  function calloutColor(d) {
    var k = colKey(d);
    if (k === "cyan") return { txt: CYAN, ring: CYAN, line: rgba(CYAN, 0.7) };
    if (k === "orange") return { txt: ORANGE, ring: ORANGE, line: rgba(ORANGE, 0.7) };
    return { txt: INK, ring: "#E6E8EB", line: "rgba(230,232,235,0.58)" };
  }
  var DRAW_D = null, coNextManualColor = false;
  function calloutZoneColor(d, D) {
    // The RSI pane has no zone colouring.
    if (paneOf(d) === "rsi" || !D) return INK;
    var i = barIndexByIso(D, d.iso);
    if (i < 0 || D.sm[i] == null) return INK;
    var c = colorOf(D.cl[i] / D.sm[i]);
    return c === CYAN || c === ORANGE ? c : INK;
  }
  function calloutLayout(x, G, d) {
    var pn = paneOf(d), ax = G.X(d.t), ay = yIn(G, pn, d.p);
    var pTop = pn === "rsi" ? G.RT : G.T, pBot = pn === "rsi" ? G.RB : G.B;
    var sc = G.share ? 1.4 : 1;
    var vSize = G.share ? 24 : (G.mob ? 13 : 16);
    var subSize = G.share ? 14 : (G.mob ? 10 : 11.5);
    var vTxt = d.v != null ? String(d.v) : "", subTxt = d.sub ? String(d.sub) : "";
    x.save();
    x.font = "700 " + vSize + "px " + FONT;
    var vW = vTxt ? x.measureText(vTxt).width : 0;
    x.font = "400 " + subSize + "px " + FONT;
    var subW = subTxt ? x.measureText(subTxt).width : 0;
    x.restore();
    var padX = G.share ? 10 : 6, padY = G.share ? 8 : 5;
    var lineGap = subTxt ? Math.round(subSize * 0.35) : 0;
    var boxW = Math.max(vW, subW, 24) + 8;
    var boxH = vSize + (subTxt ? lineGap + subSize : 0) + 4;
    var lx = ax + (d.dx || 0) * sc, ly = ay + (d.dy || 46) * sc;
    lx = Math.max(G.L + padX + boxW / 2, Math.min(G.R - padX - boxW / 2, lx));
    ly = Math.max(pTop + padY + boxH / 2, Math.min(pBot - padY - boxH / 2, ly));
    return {
      ax: ax, ay: ay, lx: lx, ly: ly,
      bx0: lx - boxW / 2, bx1: lx + boxW / 2, by0: ly - boxH / 2, by1: ly + boxH / 2,
      vSize: vSize, subSize: subSize, lineGap: lineGap, boxW: boxW, boxH: boxH,
      r: G.share ? 5 : (G.mob ? 3.5 : 4), pTop: pTop, pBot: pBot, vTxt: vTxt, subTxt: subTxt
    };
  }
  function autoPlaceCallout(G, D, d, dir) {
    if (!G || !D) return;
    var pn = paneOf(d), ax = G.X(d.t), ay = yIn(G, pn, d.p);
    var pTop = pn === "rsi" ? G.RT : G.T, pBot = pn === "rsi" ? G.RB : G.B;
    var pref = dir || (d.src === "low" ? 1 : (d.src === "high" ? -1 : ((pBot - ay) >= (ay - pTop) ? 1 : -1)));
    var baseDy = G.mob ? 36 : 48, tallDy = G.mob ? 54 : 72, nearDy = G.mob ? 26 : 34;
    var cands = [
      [0, pref * baseDy, 0], [0, pref * tallDy, 1], [0, pref * nearDy, 2],
      [-36, pref * baseDy, 3], [36, pref * baseDy, 3],
      [-64, pref * tallDy, 5], [64, pref * tallDy, 5],
      [0, -pref * baseDy, 8], [0, -pref * tallDy, 9],
      [-42, -pref * baseDy, 11], [42, -pref * baseDy, 11]
    ];
    var pts = LAST && LAST.pts ? LAST.pts : [];
    var others = [];
    S.drawings.forEach(function (o) {
      if (o.id === d.id || o.type !== "c" || paneOf(o) !== pn || !shown(o, G)) return;
      others.push(calloutLayout(ctx, G, o));
    });
    var best = cands[0], bestScore = Infinity;
    var oldDx = d.dx, oldDy = d.dy;
    for (var ci = 0; ci < cands.length; ci++) {
      d.dx = cands[ci][0]; d.dy = cands[ci][1];
      var L = calloutLayout(ctx, G, d), score = cands[ci][2];
      if (ax >= L.bx0 - 6 && ax <= L.bx1 + 6 && ay >= L.by0 - 6 && ay <= L.by1 + 6) score += 200;
      var edgeY = L.ly >= ay ? L.by0 : L.by1;
      if (Math.hypot(L.lx - ax, edgeY - ay) < 10) score += 60;
      for (var pi = 0; pi < pts.length; pi++) {
        var q = pts[pi];
        if (q.cx < L.bx0 - 4 || q.cx > L.bx1 + 4) continue;
        if (pn === "rsi") {
          if (q.rsi == null) continue;
          var ry = G.RY(q.rsi);
          if (ry >= L.by0 - 4 && ry <= L.by1 + 4) score += 25;
        } else {
          var yH = G.Y(q.h), yL = G.Y(q.l);
          var cTop = Math.min(yH, yL), cBot = Math.max(yH, yL);
          if (cBot >= L.by0 - 3 && cTop <= L.by1 + 3) score += 18;
        }
      }
      for (var oi = 0; oi < others.length; oi++) {
        var ob = others[oi];
        if (L.bx0 < ob.bx1 + 6 && L.bx1 > ob.bx0 - 6 && L.by0 < ob.by1 + 6 && L.by1 > ob.by0 - 6) score += 150;
      }
      if (score < bestScore) { bestScore = score; best = cands[ci]; }
    }
    d.dx = best[0]; d.dy = best[1];
    if (!isFinite(d.dx)) { d.dx = oldDx || 0; d.dy = oldDy || 46; }
  }
  function drawDrawings(x, G, pane, opts, isRel) {
    var lw = G.mob ? 1.75 : 2;
    var aLen = G.share ? 14 : (G.mob ? 9.5 : 11), aHw = G.share ? 6 : (G.mob ? 4.2 : 4.8);
    x.lineCap = "round"; x.setLineDash([]);
    S.drawings.forEach(function (d) {
      if (paneOf(d) !== pane || !visDrawing(d)) return;
      var sel = opts.ui && d.id === S.sel;
      var hov = opts.ui && HOV === d.id && !sel && !S.tool;
      var dc = dCol(d);
      if (d.type === "z") {
        var y1 = yIn(G, pane, d.p1), y2 = yIn(G, pane, d.p2);
        var yTop = Math.min(y1, y2), yBot = Math.max(y1, y2);
        x.fillStyle = rgba(dc, 0.14);
        x.fillRect(G.L, yTop, G.R - G.L, Math.max(1, yBot - yTop));
        x.lineWidth = 1.5; x.strokeStyle = sel ? dc : rgba(dc, 0.65);
        x.beginPath();
        x.moveTo(G.L, yTop); x.lineTo(G.R, yTop);
        x.moveTo(G.L, yBot); x.lineTo(G.R, yBot);
        x.stroke();
        if (hov) {
          [{ x: (G.L + G.R) / 2, y: y1 }, { x: (G.L + G.R) / 2, y: y2 }].forEach(function (h) {
            x.beginPath(); x.arc(h.x, h.y, 4, 0, Math.PI * 2);
            dotFill(x, dc); x.fill(); x.lineWidth = 1.5; x.strokeStyle = dc; x.stroke();
          });
        }
        return;
      }
      if (d.type === "c") {
        var L = calloutLayout(x, G, d), cc = calloutColor(d);
        var below = L.ly >= L.ay;
        var gap = G.share ? 5 : 3;
        var endX = L.lx, endY = below ? (L.by0 - gap) : (L.by1 + gap);
        var vx = endX - L.ax, vy = endY - L.ay, dist = Math.hypot(vx, vy);
        x.save();
        if (dist > L.r + 3) {
          var sx = L.ax + vx / dist * (L.r + 1.2), sy = L.ay + vy / dist * (L.r + 1.2);
          x.strokeStyle = cc.line; x.lineWidth = G.share ? 1.25 : 1; x.lineCap = "round";
          x.beginPath(); x.moveTo(sx, sy); x.lineTo(endX, endY); x.stroke();
        }
        x.beginPath(); x.arc(L.ax, L.ay, L.r, 0, Math.PI * 2);
        x.lineWidth = G.share ? 2 : (G.mob ? 1.5 : 1.75); x.strokeStyle = cc.ring; x.stroke();
        if (sel || hov) {
          x.strokeStyle = rgba(cc.ring, sel ? 0.55 : 0.3); x.lineWidth = 1;
          x.setLineDash(sel ? [] : [3, 3]);
          x.beginPath();
          if (x.roundRect) x.roundRect(L.bx0 - 2, L.by0 - 1, L.boxW + 4, L.boxH + 2, 5);
          else x.rect(L.bx0 - 2, L.by0 - 1, L.boxW + 4, L.boxH + 2);
          x.stroke(); x.setLineDash([]);
        }
        x.textAlign = "center"; x.textBaseline = "top";
        var ty = L.by0 + 2;
        if (L.vTxt) {
          x.font = "700 " + L.vSize + "px " + FONT; x.fillStyle = d.zoneColor && S.zones ? calloutZoneColor(d, DRAW_D) : cc.txt;
          x.fillText(L.vTxt, L.lx, ty);
        }
        if (L.subTxt) {
          x.font = "400 " + L.subSize + "px " + FONT; x.fillStyle = MLC;
          x.fillText(L.subTxt, L.lx, ty + L.vSize + L.lineGap);
        }
        x.restore();
        return;
      }
      // Hovered line keeps its normal stroke (#C3CAD3, normal width); only handles + pointer cursor cue it.
      x.lineWidth = lw; x.strokeStyle = dc;
      x.beginPath();
      if (d.type === "h") {
        var y = yIn(G, pane, d.p); x.moveTo(G.L, y); x.lineTo(G.R, y); x.stroke();
      } else if (d.type === "a") {
        var ap = arrowPts(G, d), trim = aLen * 0.72;
        var sx2 = ap.x2 - Math.cos(ap.ang) * trim, sy2 = ap.y2 - Math.sin(ap.ang) * trim;
        x.moveTo(ap.x1, ap.y1); x.lineTo(sx2, sy2); x.stroke();
        DCOL_ARROW = dc; drawArrowHead(x, ap.x1, ap.y1, ap.x2, ap.y2, aLen, aHw); DCOL_ARROW = DRAW_C;
      } else {
        x.moveTo(G.X(d.a.t), yIn(G, pane, d.a.p)); x.lineTo(G.X(d.b.t), yIn(G, pane, d.b.p)); x.stroke();
      }
      if (hov) {
        var hp;
        if (d.type === "h") hp = [{ x: (G.L + G.R) / 2, y: yIn(G, pane, d.p) }];
        else if (d.type === "a") { var ahp = arrowPts(G, d); hp = [{ x: ahp.x1, y: ahp.y1 }, { x: ahp.x2, y: ahp.y2 }]; }
        else hp = [{ x: G.X(d.a.t), y: yIn(G, pane, d.a.p) }, { x: G.X(d.b.t), y: yIn(G, pane, d.b.p) }];
        hp.forEach(function (h) {
          x.beginPath(); x.arc(h.x, h.y, 4, 0, Math.PI * 2);
          dotFill(x, dc); x.fill(); x.lineWidth = 1.5; x.strokeStyle = dc; x.stroke();
        });
      }
    });
    x.lineWidth = lw;
    if (opts.ui) {
      handles(G).forEach(function (h) {
        if (h.pane !== pane) return;
        x.beginPath(); x.arc(h.x, h.y, G.mob ? 7 : 6, 0, Math.PI * 2);
        dotFill(x, INK); x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
      });
      if (S.pending && paneOf(S.pending) === pane) {
        var px0 = S.tool === "z" ? (G.L + G.R) / 2 : G.X(S.pending.t);
        x.beginPath(); x.arc(px0, yIn(G, pane, S.pending.p), G.mob ? 7 : 6, 0, Math.PI * 2); dotFill(x, INK); x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
      }
    }
  }
  // RSI 14 pane: divider, auto-fitted axis (70 / 30 dashed guides), white RSI line, tight muted label, its drawings.
  function drawRsiPane(x, G, D, pts, opts, isRel, F, Tx) {
    x.fillStyle = "#2c333d"; x.fillRect(G.L, Math.round((G.B + G.RT) / 2), G.R - G.L, 1);
    F(400, G.fs);
    var bandPx = Math.abs(G.RY(30) - G.RY(70));
    [70, 50, 30].forEach(function (v) {
      var y = Math.round(G.RY(v));
      if (v === 50) { x.fillStyle = GRID; x.fillRect(G.L, y, G.R - G.L, 1); }
      else dashed(x, function () { x.moveTo(G.L, y + 0.5); x.lineTo(G.R, y + 0.5); }, "rgba(138,145,156,0.75)", 1, G.mob ? [3, 3] : [4, 4]);
      if (v !== 50 || (!G.mob && bandPx >= 36) || bandPx >= 48) Tx(String(v), G.L - 6, y + G.fs * 0.35, AX, "right");
    });
    x.save();
    x.beginPath(); x.rect(G.L, G.RT, G.R - G.L, G.RB - G.RT); x.clip();
    x.lineJoin = "round"; x.lineCap = "round"; x.strokeStyle = WHITE; x.lineWidth = G.mob ? 1.25 : (G.share ? 1.75 : 1.5);
    x.beginPath();
    var on = false;
    pts.forEach(function (q) {
      if (q.rsi == null) { on = false; return; }
      var y = G.RY(q.rsi);
      if (on) x.lineTo(q.cx, y); else { x.moveTo(q.cx, y); on = true; }
    });
    x.stroke();
    drawDrawings(x, G, "rsi", opts, isRel);
    x.restore();
    F(500, G.share ? 13 : (G.mob ? 9.5 : 11));
    x.textBaseline = "alphabetic";
    Tx("RSI 14", G.L + (G.mob ? 5 : 7), G.RT + (G.share ? 14 : (G.mob ? 10 : 12)), "rgba(195,202,211,0.75)");
  }

  var HDR = {}, GEO_HDR_G = null; // QA: on-screen header geometry
  var OUTG = []; // QA: layouts of the last renders (screen + share)

  // ---------------------------------------------------------------- render
  function lockup(x, G, F, Tx, rightX, baseY, col, k) {
    // k: mobile scale (handle font / pfp / gap); desktop and Share keep 13 / 22 / 7.
    var hf = k ? k.hf : 13, pd = k ? k.pd : PFP_D_MAIN, pg = k ? k.pg : PFP_GAP_MAIN;
    F(500, hf);
    Tx("@_CryptoSurf", rightX, baseY, col, "right");
    var hw = x.measureText("@_CryptoSurf").width;
    if (G === GEO_HDR_G) HDR.lockL = rightX - hw - pg - pd;
    if (PFP.complete && PFP.naturalWidth) {
      var cy = baseY - hf * 0.36; // handle cap-height midpoint, as chart.js
      var px0 = rightX - hw - pg - pd, py0 = cy - pd / 2;
      var sc = PFP_SCALE || 1, tp = Math.max(1, Math.round(pd * sc));
      var bmp = pfpBitmap(tp);
      x.save(); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
      x.drawImage(bmp, Math.round(px0 * sc) / sc, Math.round(py0 * sc) / sc, tp / sc, tp / sc);
      x.restore();
    }
  }
  function draw(x, G, D, opts) {
    DRAW_D = D;
    var F = function (wt, z) { x.font = wt + " " + z + "px " + FONT; };
    var Tx = function (s, X, Y, col, al) { x.fillStyle = col; x.textAlign = al || "left"; x.fillText(s, X, Y); };
    var cd = coinDef(S.coin), smaL = SMAS[S.n], multL = S.mult + "x";
    x.fillStyle = BG; x.fillRect(0, 0, G.W, G.H);
    x.textBaseline = "alphabetic";
    // Header: title + timeframe left, pfp + handle right.
    var tt = G.share ? 36 : (G.mob ? 16 : 22), ty = G.share ? 80 : (G.mob ? 26 : 38);
    var title = S.mode === "relative" ? cd.name + " vs " + smaL + " SMA" : cd.name;
    var tfTxt = S.tf === "3m" ? "3M" : (S.tf === "monthly" ? "Monthly" : "Weekly");
    var tfs = G.share ? 18 : (G.mob ? 11 : 14), tg = G.share ? 14 : 8, lk = null;
    if (G.mob) {
      // Mobile: smaller lockup; shrink title / tf / lockup together until >= 16px clear of the lockup.
      for (var ks = 1; ks >= 0.7; ks -= 0.05) {
        tt = 15 * ks; tfs = 10.5 * ks; tg = 6 * ks; lk = { hf: 11 * ks, pd: 18 * ks, pg: 5 * ks };
        F(600, tt); var tw0 = x.measureText(title).width; F(500, tfs); var fw0 = x.measureText(tfTxt).width;
        F(500, lk.hf); var lw0 = x.measureText("@_CryptoSurf").width + lk.pg + lk.pd;
        if (G.R - lw0 - (G.Pd + tw0 + tg + fw0) >= 16) break;
      }
    }
    F(600, tt); Tx(title, G.Pd, ty, INK);
    var tw = x.measureText(title).width;
    F(500, tfs);
    Tx(tfTxt, G.Pd + tw + tg, ty, WMC);
    if (!G.share) { GEO_HDR_G = G; HDR = { leftEnd: G.Pd + tw + tg + x.measureText(tfTxt).width }; }
    lockup(x, G, F, Tx, G.share ? G.W - 56 : G.R, G.share ? ty - Math.round((36 - 20) * 0.75) + 26 : ty, G.share ? WMC : WMC, lk);
    if (!G.share) HDR.gap = HDR.lockL - HDR.leftEnd;

    // Price grid (Regular) or multiple grid with the 1x line and dashed N x line (Multiple, as chart.js).
    F(400, G.fs);
    var isRel = S.mode === "relative";
    if (!isRel) {
      G.tickLabels = [];
      priceTicks(G).forEach(function (v) {
        var y = Math.round(G.Y(v));
        if (G.lin && !linLabelFits(G, y)) return;
        G.tickLabels.push(tickV(v));
        x.fillStyle = GRID; x.fillRect(G.L, y, G.R - G.L, 1);
        Tx(tickV(v), G.L - 6, y + G.fs * 0.35, AX, "right");
      });
    } else {
      var rt = [0.0625, 0.125, 0.25, 0.5, 1, 2, 4, 8, 16, 32, 64, 128].filter(function (v) { return v >= G.bot && v <= G.top; });
      if (G.mob) rt = rt.filter(function (v) { return { 0.5: 1, 1: 1, 2: 1, 4: 1, 16: 1 }[v]; });
      if (G.zoomed && rt.length < 3) {
        var fine = [0.375, 0.75, 1.5, 3, 6, 12, 24, 48, 96, 0.6, 0.7, 0.8, 0.9, 1.25, 1.75, 2.5, 3.5, 5, 7].filter(function (v) { return v >= G.bot && v <= G.top; });
        rt = rt.concat(fine).sort(function (a, b) { return a - b; });
        var lastY = null, mp = G.mob ? 22 : 34;
        rt = rt.filter(function (v) { var y = G.Y(v); if (v !== 1 && lastY != null && Math.abs(lastY - y) < mp) return false; lastY = y; return true; });
      }
      rt.forEach(function (v) {
        var y = Math.round(G.Y(v)), is1 = v === 1, isN = S.mult > 1 && v === S.mult;
        if (is1) { x.fillStyle = LINE; x.fillRect(G.L, y, G.R - G.L, 1); }
        else if (!isN) { x.fillStyle = GRID; x.fillRect(G.L, y, G.R - G.L, 1); }
        Tx(rTick(v), G.L - 6, y + G.fs * 0.35, is1 || isN ? GREY : AX, "right");
      });
      var yN = G.Y(S.mult);
      if (S.mult > 1 && yN >= G.T - 1 && yN <= G.B + 1) {
        dashed(x, function () { x.moveTo(G.L, yN); x.lineTo(G.R, yN); }, "rgba(107,117,131,0.72)", G.mob ? 1 : 1.25, G.mob ? [3, 3] : [5, 4]);
        if (rt.indexOf(S.mult) < 0) Tx(S.mult + "x", G.L - 6, yN + G.fs * 0.35, GREY, "right");
      }
    }
    timeTicks(x, G, Tx);

    var pts = buildPts(G, D), out = [];
    x.save();
    x.beginPath(); x.rect(G.L, G.T, G.R - G.L, G.B - G.T); x.clip();
    // SMA (solid) and N x SMA (dashed); monthly draws the weekly SMA, as chart.js does.
    var lp = D.smaWeekly ? D.smaWeekly.map(function (q) { return { x: G.X(q.t + 3.5 * DAY), s: q.s }; })
      : pts.filter(function (q) { return q.s != null; }).map(function (q) { return { x: q.cx, s: q.s }; });
    if (!isRel && S.n) {
      x.lineJoin = "round"; x.lineCap = "round"; x.strokeStyle = maColor(); x.lineWidth = G.smaw;
      x.beginPath(); lp.forEach(function (q, k) { k ? x.lineTo(q.x, G.Y(q.s)) : x.moveTo(q.x, G.Y(q.s)); }); x.stroke();
      if (S.mult > 1) dashed(x, function () { lp.forEach(function (q, k) { var y = G.Y(q.s * S.mult); k ? x.lineTo(q.x, y) : x.moveTo(q.x, y); }); },
        maColor(0.85), G.mob ? 1.5 : 1.62, G.mob ? [3, 3] : [5, 4]);
    }
    if (S.style === "line") drawLine(x, G, pts, out);
    else drawCandles(x, G, pts, opts.dpr || 1, out);
    drawDrawings(x, G, "price", opts, isRel);
    x.restore();
    if (G.rsi) drawRsiPane(x, G, D, pts, opts, isRel, F, Tx);

    // Legend, one row: grey SMA items left, starting at the plot's left edge L (as chart.js, under the
    // first year label); coloured zone items on the same line, right-shifted (centred in the plot,
    // clamped right of the SMA items and inside the right edge). Multiple: zone items only, same place.
    var t1 = smaL + " SMA", t2 = multL + " " + smaL + " SMA", legend = [];
    if (S.n) {
    var t1 = smaL + " SMA", t2 = multL + " " + smaL + " SMA";
    var zs = G.share ? 15 : (G.mob ? 11.5 : 14), ls = G.share ? 15 : (G.mob ? 10.5 : 13.5);
    var gap = G.share ? 36 : (G.mob ? 14 : 28), segW = G.mob ? 14 : 22, segGap = G.mob ? 5 : 8;
    var one = S.mult <= 1;
    var zItems = !S.zones ? [] : (one ? [{ s: "\u2264 " + smaL + " SMA", c: CYAN }] : [{ s: "\u2264 " + smaL + " SMA", c: CYAN }, { s: "\u2265 " + multL + " " + smaL + " SMA", c: ORANGE }]);
    var smaW = 0, zx, zw, minGap = G.mob ? 12 : 24;
    function measure() {
      F(700, zs); var w0 = zItems.length ? x.measureText(zItems[0].s).width : 0, w1 = zItems.length > 1 ? x.measureText(zItems[1].s).width : 0;
      F(500, ls); smaW = one ? segW + segGap + x.measureText(t1).width : 2 * segW + 2 * segGap + x.measureText(t1).width + x.measureText(t2).width + (G.mob ? 12 : 22);
      zw = zItems.length > 1 ? w0 + gap + w1 : w0;
      // Same placement in Regular and Multiple (the SMA items' width is reserved either way).
      var lo = G.L + smaW + minGap, hi = G.W - G.Pd - zw;
      zx = (G.L + G.R) / 2 - zw / 2; // zone group centred on the plot
      zx = Math.min(zx, hi); zx = Math.max(zx, lo);
    }
    var twoRow = !!G.legRow && !one && !isRel;
    measure();
    if (twoRow) zx = (G.W - zw) / 2;
    else while ((gap > 8 || ls > 8) && (zx + zw > G.W - G.Pd + 0.5 || (G.L + smaW + minGap > zx))) {
      if (gap > 8) gap -= 1; else { zs -= 0.5; ls -= 0.5; }
      measure();
    }
    F(700, zs);
    var zz = zx;
    var zy = twoRow ? G.zly + G.legRow : G.zly;
    zItems.forEach(function (it) { Tx(it.s, zz, zy, it.c); var w = x.measureText(it.s).width; legend.push({ s: it.s, x: zz, y: zy, w: w }); zz += w + gap; });
    F(500, ls);
    var midY = G.zly - ls * 0.33, lx = twoRow ? (G.W - smaW) / 2 : G.L;
    if (!isRel) {
      x.save(); x.strokeStyle = LEG_C; x.lineWidth = G.smaw; x.lineCap = "round";
      x.beginPath(); x.moveTo(lx, midY); x.lineTo(lx + segW, midY); x.stroke(); x.restore();
      Tx(t1, lx + segW + segGap, G.zly, LEG_C);
      legend.push({ s: t1, x: lx, y: G.zly, w: segW + segGap + x.measureText(t1).width });
      lx += segW + segGap + x.measureText(t1).width + (G.mob ? 12 : 22);
      var lx2 = lx;
      if (!one) {
      dashed(x, function () { x.moveTo(lx2, midY); x.lineTo(lx2 + segW, midY); }, maColor(0.95), G.mob ? 1.5 : 1.62, G.mob ? [3, 3] : [5, 4]);
      Tx(t2, lx + segW + segGap, G.zly, LEG_C);
      legend.push({ s: t2, x: lx, y: G.zly, w: segW + segGap + x.measureText(t2).width });
      }
    }
    }
    // Metrics row: the same 3 cells as SurfCharts.
    var price = D.lastPx, smaV = D.lastSma, hasM = smaV > 0 && price > 0, mult = hasM ? price / smaV : NaN, zc = hasM ? colorOf(mult) : INK;
    x.fillStyle = "#2c333d"; x.fillRect(G.Pd, G.ny, G.W - 2 * G.Pd, 1);
    var lab = { "usd": ["PRICE", "PRICE / "], "cap": ["MARKET CAP", "CAP / "], "sats": ["RATIO", "RATIO / "], "pct": ["DOMINANCE", "DOM. / "] }[curFmt()];
    var nums = S.n ? [[lab[0], fmtV(price), INK], [smaL + " SMA", fmtV(smaV), INK], [lab[1] + smaL, hasM ? mult.toFixed(2) + "x" : "\u2014", zc]] : [[lab[0], fmtV(price), INK]];
    // Round 17: RSI on adds a 4th cell with the latest RSI 14 of the active timeframe (1 decimal, as the info box).
    if (S.rsi) { var rv = D.rsi[D.rsi.length - 1]; nums.push(["RSI 14", rv != null ? rv.toFixed(1) : "\u2014", WHITE]); }
    var two = G.mob && nums.length >= 3;           // mobile, 3-4 cells: 2-column grid, 2 rows
    var cw = (G.W - 2 * G.Pd) / (two ? 2 : nums.length);
    var rowH = G.mvy + (G.mob ? 9 : 14);
    nums.forEach(function (q, j) {
      var cx0 = G.Pd + (two ? j % 2 : j) * cw, cy0 = G.ny + (two && j >= 2 ? rowH : 0);
      F(400, G.ml); Tx(q[0], cx0, cy0 + G.mly, MLC);
      F(800, G.mv); Tx(q[1], cx0, cy0 + G.mvy, q[2]);
    });
    F(800, G.mv);
    var mW = nums[2] ? x.measureText(nums[2][1]).width : 0;
    F(700, Math.round(G.mv * 0.62));
    var hasVisCallout = S.drawings.some(function (d) { return d.type === "c" && shown(d, G); });
    if (hasM && S.n && !(G.share && hasVisCallout)) Tx("(" + pctText(mult) + ")", G.Pd + (two ? 0 : 2 * cw) + mW + (G.mob ? 5 : 10), G.ny + G.mvy + (two ? rowH : 0), zc);
    OUTG.push([G, null]); if (OUTG.length > 4) OUTG.shift();
    return { ticks: G.tickLabels || [], nums: nums.map(function (q) { return q[1]; }), pieces: out, pts: pts, price: price, sma: smaV, mult: mult, legend: legend, fs: zs, W: G.W, mode: S.mode, style: S.style, tf: S.tf, t0: G.t0, t1: G.t1, n: S.n, m: S.mult, nd: S.drawings.length };
  }

  // ---------------------------------------------------------------- on-screen
  var SZ = null;
  function render() {
    var D = data();
    if (!D) return;
    var w = cv.parentNode.clientWidth, h = cv.parentNode.clientHeight, dpr = window.devicePixelRatio || 1;
    if (!(w > 0 && h > 0)) return;
    var G = layout(w, false, h);
    if (UI_RESTORED) persistState();
    if (!SZ || SZ.w !== w || SZ.h !== G.H || SZ.dpr !== dpr) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(G.H * dpr);
      SZ = { w: w, h: G.H, dpr: dpr };
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    GEO = scales(G, D);
    // BTC ratios: widen the left margin to the widest tick label (e.g. 0.00000001 when zoomed out).
    if (S.mode !== "relative" && curFmt() === "sats") {
      ctx.font = "400 " + G.fs + "px " + FONT;
      var tmw = 0; priceTicks(GEO).forEach(function (v) { tmw = Math.max(tmw, ctx.measureText(tickV(v)).width); });
      var needL = Math.ceil(tmw) + 6 + 6;
      if (needL > G.L) { G = layout(w, false, h); G.L = needL; GEO = scales(G, D); }
    }
    PFP_SCALE = dpr;
    LAST = draw(ctx, GEO, D, { ui: true, dpr: dpr });
    LAST.hover = drawHover(ctx, GEO, D);
    drawCrossH(ctx, GEO);
    drawPreview(ctx, GEO); // drawing preview sits on top of the crosshair
    if (MAG) drawMagnifier(ctx, GEO, dpr); else hideMagOverlay();
    syncUi();
  }
  // Mobile trend-line magnifier: a small lens above the finger showing the area around the point, zoomed,
  // with a crosshair on the exact point. Always above the finger: near the top it rises into the chart header
  // and, if needed, above the canvas onto an overlay (over the top bar), with a smaller gap so it stays fully
  // on screen. Screen only, never in Share PNG.
  var MAG = null, MAGOV = null;
  function magOverlay() {
    if (MAGOV) return MAGOV;
    MAGOV = document.createElement("canvas"); MAGOV.id = "mag-ov"; MAGOV.setAttribute("aria-hidden", "true");
    document.body.appendChild(MAGOV);
    return MAGOV;
  }
  function hideMagOverlay() { if (MAGOV) MAGOV.style.display = "none"; }
  function magPos(G) {
    var R = 46, gap = 64, minGap = 12;
    var cr = cv.getBoundingClientRect();
    var fy = cr.top + MAG.y; // finger, viewport px
    var cx = Math.max(G.L + R + 2, Math.min(G.R - R - 2, MAG.x));
    var cy = MAG.y - gap - R;
    var topV = cr.top + cy - R;
    if (topV < 2) {
      // Not enough room above at the normal gap: shrink the gap (never below minGap) so the lens stays on screen.
      var lift = Math.min(gap - minGap, 2 - topV);
      cy += lift;
    }
    return { R: R, cx: cx, cy: cy, cr: cr };
  }
  function paintLens(x, cx, cy, R, sx, sy, zoom, dpr) {
    x.save();
    x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.clip();
    x.fillStyle = BG; x.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    var sw = 2 * R / zoom;
    x.imageSmoothingEnabled = true;
    try { x.drawImage(cv, (sx - sw / 2) * dpr, (sy - sw / 2) * dpr, sw * dpr, sw * dpr, cx - R, cy - R, 2 * R, 2 * R); } catch (e) {}
    x.strokeStyle = "rgba(230,232,235,0.85)"; x.lineWidth = 1;
    x.beginPath(); x.moveTo(cx - 9, cy); x.lineTo(cx - 3, cy); x.moveTo(cx + 3, cy); x.lineTo(cx + 9, cy);
    x.moveTo(cx, cy - 9); x.lineTo(cx, cy - 3); x.moveTo(cx, cy + 3); x.lineTo(cx, cy + 9); x.stroke();
    x.restore();
    x.save(); x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.strokeStyle = "#8a919c"; x.lineWidth = 1.5; x.stroke(); x.restore();
  }
  function drawMagnifier(x, G, dpr) {
    var zoom = 2, m = magPos(G), R = m.R;
    if (m.cy - R >= 0) {
      hideMagOverlay();
      paintLens(x, m.cx, m.cy, R, MAG.x, MAG.y, zoom, dpr);
      return;
    }
    // Lens crosses the top edge of the canvas: draw it on a fixed overlay that can extend above the canvas.
    var ov = magOverlay(), pad = 3, size = 2 * R + 2 * pad;
    if (ov.width !== Math.round(size * dpr) || ov.height !== Math.round(size * dpr)) { ov.width = Math.round(size * dpr); ov.height = Math.round(size * dpr); }
    ov.style.width = size + "px"; ov.style.height = size + "px";
    ov.style.left = (m.cr.left + m.cx - R - pad) + "px";
    ov.style.top = (m.cr.top + m.cy - R - pad) + "px";
    ov.style.display = "block";
    var ox = ov.getContext("2d");
    ox.setTransform(dpr, 0, 0, dpr, 0, 0);
    ox.clearRect(0, 0, size, size);
    paintLens(ox, R + pad, R + pad, R, MAG.x, MAG.y, zoom, dpr);
  }
  // Live dashed preview while a tool is active (never in Multiple, never in the Share PNG).
  function drawPreviewIn(x, G, isRel) {
    if (!PREVIEW || !inPlot(PREVIEW)) return;
    var dash = G.mob ? [3, 3] : [5, 4], lw = G.mob ? 1.75 : 2, pc = DCOLS[S.dcol || "white"] || DRAW_C;
    x.save();
    x.lineCap = "round";
    if (S.tool === "h") dashed(x, function () { x.moveTo(G.L, PREVIEW.y); x.lineTo(G.R, PREVIEW.y); }, pc, lw, dash);
    else if (S.tool === "a") {
      var al = arrowLen(G), aa = Math.PI / 4, ahl = G.mob ? 9.5 : 11, ahw = G.mob ? 4.2 : 4.8;
      var ax2 = PREVIEW.x, ay2 = PREVIEW.y, ax1 = ax2 - Math.cos(aa) * al, ay1 = ay2 - Math.sin(aa) * al;
      var asx2 = ax2 - Math.cos(aa) * ahl * 0.72, asy2 = ay2 - Math.sin(aa) * ahl * 0.72;
      x.globalAlpha = 0.75;
      dashed(x, function () { x.moveTo(ax1, ay1); x.lineTo(asx2, asy2); }, pc, lw, dash);
      DCOL_ARROW = pc; drawArrowHead(x, ax1, ay1, ax2, ay2, ahl, ahw); DCOL_ARROW = DRAW_C;
    } else if (S.tool === "t" && S.pending) {
      var sx = G.X(S.pending.t), sy = yIn(G, paneOf(S.pending), S.pending.p);
      dashed(x, function () { x.moveTo(sx, sy); x.lineTo(PREVIEW.x, PREVIEW.y); }, pc, lw, dash);
    } else if (S.tool === "c") {
      var cpn = paneAt(PREVIEW), cD = data();
      if (cpn && cD) {
        var ci = nearestBarIndex(G, cD, PREVIEW.x, cpn);
        if (ci >= 0) {
          var cv0 = calloutAnchorVal(cD, ci, cpn, "close", isRel);
          if (cv0 != null) {
            var cax = G.X(barCenterT(cD, ci)), cay = yIn(G, cpn, cv0);
            x.beginPath(); x.arc(cax, cay, G.mob ? 4.5 : 5, 0, Math.PI * 2);
            x.fillStyle = BG; x.fill(); x.lineWidth = 2; x.strokeStyle = pc; x.stroke();
          }
        }
      }
    } else if (S.tool === "z") {
      if (!S.pending) dashed(x, function () { x.moveTo(G.L, PREVIEW.y); x.lineTo(G.R, PREVIEW.y); }, rgba(pc, 0.7), 1.5, dash);
      else {
        var zy1 = yIn(G, paneOf(S.pending), S.pending.p), zy2 = PREVIEW.y;
        var yTop = Math.min(zy1, zy2), yBot = Math.max(zy1, zy2);
        x.fillStyle = rgba(pc, 0.14);
        x.fillRect(G.L, yTop, G.R - G.L, Math.max(1, yBot - yTop));
        dashed(x, function () { x.moveTo(G.L, yTop); x.lineTo(G.R, yTop); x.moveTo(G.L, yBot); x.lineTo(G.R, yBot); }, rgba(pc, 0.75), 1.5, dash);
      }
    }
    x.restore();
  }
  function drawPreview(x, G) { drawPreviewIn(x, G, S.mode === "relative"); }
  // Horizontal dashed crosshair line at the cursor's Y, same style as the vertical line.
  // Idle: drawn when the dot + readout are shown. With a tool active or a line selected: lines only, at the raw cursor.
  // Surf [t2618u]: both lines when not drawing, only the horizontal line while the Horizontal tool
  // is active, no crosshair while the Trend tool is active.
  function drawCrossH(x, G) {
    if (HOVER == null || HOVERY == null || S.tool) return; // with Horizontal active, the single preview line is the horizontal cursor
    if (hoverAllowed() && (!LAST || !LAST.hover)) return;
    if (S.sel) return; // a selected line: unchanged, no crosshair
    var dpr = window.devicePixelRatio || 1;
    var cy = Math.round(HOVERY * dpr) / dpr + 0.5 / dpr;
    if (!(HOVERY >= G.T && HOVERY <= G.B) && !(G.rsi && HOVERY >= G.RT && HOVERY <= G.RB)) return; // the pane under the cursor
    x.save();
    x.strokeStyle = "rgba(201,206,214,0.55)"; x.lineWidth = 1; x.setLineDash(G.mob ? [3, 3] : [4, 4]);
    x.beginPath(); x.moveTo(G.L, cy); x.lineTo(G.R, cy); x.stroke();
    x.restore();
  }
  // Crosshair + dot + readout, copied from chart.js drawOverlay. Idle only: never while a
  // drawing tool is active, a trend line is half placed, or a drawing is selected.
  function hoverAllowed() { return !S.tool && !S.sel && !S.pending; }
  function drawHover(x, G, D) {
    if (HOVER == null || !hoverAllowed() || !LAST || !LAST.pts.length) return null;
    var q = null, bd = Infinity;
    LAST.pts.forEach(function (p) { if (p.cx < G.L - 0.5 || p.cx > G.R + 0.5) return; var d = Math.abs(p.cx - HOVER); if (d < bd) { bd = d; q = p; } });
    if (!q) return null;
    var dpr = window.devicePixelRatio || 1, mob = G.mob;
    var cx = Math.round(q.cx * dpr) / dpr + 0.5 / dpr;
    x.save();
    x.strokeStyle = "rgba(201,206,214,0.55)"; x.lineWidth = 1; x.setLineDash(mob ? [3, 3] : [4, 4]);
    x.beginPath(); x.moveTo(cx, G.T); x.lineTo(cx, G.BB); x.stroke(); // spans price + RSI
    x.restore();
    // Over a drawn line: keep the dashed crosshair lines, hide the price dot and the info box.
    if (HOV) return { linesOnly: true, x: q.cx };
    if (q.yp >= G.T && q.yp <= G.B) {
      x.beginPath(); x.arc(q.cx, q.yp, mob ? 3 : 4, 0, Math.PI * 2);
      x.fillStyle = BG; x.fill(); x.lineWidth = mob ? 1.5 : 2; x.strokeStyle = INK; x.stroke();
    }
    var cd = coinDef(S.coin), fsz = mob ? 11 : 14, lh = mob ? 15 : 20, pad = mob ? 7 : 10;
    var rows = [[cd.unit || "Price", fmtV(q.p), INK]];
    if (S.n) rows.push([SMAS[S.n] + " SMA", q.s != null ? fmtV(q.s) : "\u2014", INK], ["Multiple", q.r != null ? q.r.toFixed(2) + "x" : "\u2014", q.r != null ? colorOf(q.r) : INK]);
    if (G.rsi) rows.push(["RSI", q.rsi != null ? q.rsi.toFixed(1) : "\u2014", INK]);
    var title = fmtBarDate(q.t, D.interval);
    x.font = "600 " + fsz + "px " + FONT;
    var lw = x.measureText(title).width, vw = 0, kw = 0;
    rows.forEach(function (rw) {
      x.font = "400 " + fsz + "px " + FONT; kw = Math.max(kw, x.measureText(rw[0]).width);
      x.font = "700 " + fsz + "px " + FONT; vw = Math.max(vw, x.measureText(rw[1]).width);
    });
    var gap = mob ? 10 : 16, bw = Math.ceil(Math.max(lw, kw + gap + vw) + pad * 2);
    var bh = Math.ceil(pad * 2 + lh * (rows.length + 1) - (lh - fsz) + 2), off = mob ? 10 : 14;
    var bx = q.cx + off;
    if (bx + bw > G.R) bx = q.cx - off - bw;
    if (bx < G.L) bx = Math.min(G.R - bw, G.L + 2);
    var by = G.T + (mob ? 4 : 8);
    x.fillStyle = "rgba(18,22,28,0.94)"; x.strokeStyle = "#2c333d"; x.lineWidth = 1;
    x.beginPath();
    if (x.roundRect) x.roundRect(bx + 0.5, by + 0.5, bw, bh, 6); else x.rect(bx + 0.5, by + 0.5, bw, bh);
    x.fill(); x.stroke();
    x.textBaseline = "alphabetic";
    var ty = by + pad + fsz;
    x.textAlign = "left"; x.font = "600 " + fsz + "px " + FONT; x.fillStyle = INK; x.fillText(title, bx + pad, ty);
    rows.forEach(function (rw) {
      ty += lh;
      x.textAlign = "left"; x.font = "400 " + fsz + "px " + FONT; x.fillStyle = "#a7adb6"; x.fillText(rw[0], bx + pad, ty);
      x.textAlign = "right"; x.font = "700 " + fsz + "px " + FONT; x.fillStyle = rw[2]; x.fillText(rw[1], bx + bw - pad, ty);
    });
    return { rows: rows.map(function (rw) { return rw[0] + ": " + rw[1]; }), t: q.t, p: q.p, s: q.s, r: q.r, rsi: q.rsi, x: q.cx, y: q.yp, box: { x: bx, y: by, w: bw, h: bh } };
  }
  var HOV_K = null;
  function setHov(p, mouse) {
    var id = null, hk = null;
    if (p && mouse && !S.tool && !pan && !drag && !yscale && !pinch && inPlot(p)) {
      var h = hitTest(p.x, p.y); if (h) { id = h.id; hk = h.k; }
    }
    if (id === HOV && hk === HOV_K) return;
    HOV = id; HOV_K = hk; render();
  }
  var praf = 0;
  function setPreview(p) {
    var pn = p && inPlot(p) ? ((S.tool === "t" || S.tool === "z") && S.pending ? paneOf(S.pending) : paneAt(p)) : null;
    var v = S.tool && pn ? { x: clampX(p.x), y: clampY(p.y, pn), pane: pn } : null;
    if (!v && !PREVIEW) return;
    if (v && PREVIEW && v.x === PREVIEW.x && v.y === PREVIEW.y) return;
    PREVIEW = v;
    if (praf) return;
    praf = requestAnimationFrame(function () { praf = 0; render(); });
  }
  var HOVERY = null, hraf = 0;
  function setHover(v, y) {
    if (v == null) y = null;
    if (y === undefined) y = HOVERY;
    if (v === HOVER && y === HOVERY) return;
    HOVER = v; HOVERY = y;
    if (hraf) return;
    hraf = requestAnimationFrame(function () { hraf = 0; render(); });
  }
  // Drawing tools: small thin cross (1 CSS px light stroke, faint dark outline), hotspot at its center; native crosshair if unsupported.
  var THIN_CROSS = 'image-set(url("cursor-thin.png?v=1") 1x, url("cursor-thin-2x.png?v=1") 2x) 12 12, crosshair';
  function syncUi() {
    var rel = S.mode === "relative";
    document.getElementById("b-del").hidden = !S.sel || !visDrawing(selected());
    var cg = document.getElementById("g-color");
    if (cg) {
      var selVis = !!S.sel && visDrawing(selected());
      cg.hidden = !(S.tool || selVis);
      var ak = activeColKey();
      cg.querySelectorAll("[data-color]").forEach(function (b) { b.setAttribute("aria-checked", b.getAttribute("data-color") === ak ? "true" : "false"); });
    }
    var secTool = document.getElementById("sec-tool"); if (secTool) secTool.hidden = false;
    document.getElementById("mult-val").textContent = S.mult + "x";
    document.getElementById("mult-dn").disabled = !S.n || S.mult <= MULT_MIN;
    document.getElementById("mult-up").disabled = !S.n || S.mult >= MULT_MAX;
    document.querySelector(".stepper").classList.toggle("off", !S.n);
    document.getElementById("coin").value = S.coin;
    var smaBtn = document.getElementById("b-sma"), smaLbl = document.getElementById("sma-lbl");
    if (smaLbl) smaLbl.textContent = S.n ? SMAS[S.n] : "SMA";
    if (smaBtn) smaBtn.classList.toggle("active", !!S.n);
    var offBtn = document.querySelector('#sma-pop [data-sma=""]');
    if (offBtn) offBtn.disabled = rel;
    var scb = document.getElementById("b-scale");
    if (scb) { var sl = isLin() ? "Linear" : "Log"; if (scb.textContent !== sl) scb.textContent = sl; scb.setAttribute("data-lin", isLin() ? "1" : "0"); scb.setAttribute("aria-label", "Price scale: " + sl); }
    var zb = document.querySelector("#sma-pop [data-zones]"); if (zb) zb.setAttribute("aria-checked", String(S.zones !== false));
    [["g-mode", "mode", S.mode], ["g-tf", "tf", S.tf], ["g-style", "style", S.style], ["sma-pop", "sma", S.n ? String(S.n) : ""]].forEach(function (g) {
      document.querySelectorAll("#" + g[0] + " [data-" + g[1] + "]").forEach(function (b) {
        b.setAttribute("aria-checked", b.getAttribute("data-" + g[1]) === g[2] ? "true" : "false");
      });
    });
    document.getElementById("b-rsi").setAttribute("aria-pressed", S.rsi ? "true" : "false");
    document.querySelectorAll("#g-tool [data-tool]").forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-tool") === S.tool ? "true" : "false");
    });
    var hovCur = HOV_K === "p1" || HOV_K === "p2" ? "ns-resize" : "pointer";
    // Trend Lines: thin cross while hovering the line or an endpoint and while pressing/dragging it (whole line or endpoint).
    var trendDrag = !!(drag && drag.orig && drag.orig.type === "t");
    var hovD = HOV && !S.tool ? drawingById(HOV) : null;
    var trendHov = !!(hovD && hovD.type === "t");
    cv.style.cursor = yscale ? "ns-resize" : (trendDrag ? THIN_CROSS : (drag && drag.moved ? (drag.k === "p1" || drag.k === "p2" ? "ns-resize" : "grabbing") : (HOV_AXIS && !S.tool ? "ns-resize" : (trendHov ? THIN_CROSS : (HOV && !S.tool ? hovCur : (S.tool ? THIN_CROSS : "default"))))));
  }
  function drawingById(id) { for (var i = 0; i < S.drawings.length; i++) if (S.drawings[i].id === id) return S.drawings[i]; return null; }
  function selected() { for (var i = 0; i < S.drawings.length; i++) if (S.drawings[i].id === S.sel) return S.drawings[i]; return null; }
  function handles(G) {
    var d = selected();
    if (!d || !G) return [];
    var pn = paneOf(d);
    if (!shown(d, G)) return [];
    if (d.type === "h") return [{ k: "body", pane: pn, x: (G.L + G.R) / 2, y: yIn(G, pn, d.p) }];
    if (d.type === "z") return [{ k: "p1", pane: pn, x: (G.L + G.R) / 2, y: yIn(G, pn, d.p1) }, { k: "p2", pane: pn, x: (G.L + G.R) / 2, y: yIn(G, pn, d.p2) }];
    if (d.type === "c") return [];
    if (d.type === "a") { var ap = arrowPts(G, d); return [{ k: "tail", pane: pn, x: ap.x1, y: ap.y1 }, { k: "tip", pane: pn, x: ap.x2, y: ap.y2 }]; }
    return [{ k: "a", pane: pn, x: G.X(d.a.t), y: yIn(G, pn, d.a.p) }, { k: "b", pane: pn, x: G.X(d.b.t), y: yIn(G, pn, d.b.p) }];
  }
  function distSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    var u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
  }
  var HIT = 24, EDGE_HIT = 10, TOUCH_PTR = false;
  function hitR() { return TOUCH_PTR ? 36 : HIT; } // larger invisible touch target around trend endpoints
  function hitTest(px, py) {
    // Endpoints of trend/arrow lines and edges of horizontal zones take priority over body hits,
    // so first-click drags resize/reposition endpoints cleanly.
    var here = paneNear(py);
    var eb = null, ed = hitR();
    S.drawings.forEach(function (d) {
      if (paneOf(d) !== here || !shown(d)) return;
      if (d.type === "t") {
        ["a", "b"].forEach(function (k) {
          var dd = Math.hypot(px - GEO.X(d[k].t), py - yIn(GEO, here, d[k].p));
          if (dd <= ed) { ed = dd; eb = { id: d.id, k: k }; }
        });
      } else if (d.type === "a") {
        var ap = arrowPts(GEO, d), aRad = Math.min(12, ap.len * 0.30);
        var dt1 = Math.hypot(px - ap.x1, py - ap.y1), dt2 = Math.hypot(px - ap.x2, py - ap.y2);
        if (dt1 <= aRad && dt1 < ed) { ed = dt1; eb = { id: d.id, k: "tail" }; }
        if (dt2 <= aRad && dt2 < ed) { ed = dt2; eb = { id: d.id, k: "tip" }; }
      }
    });
    if (eb) return eb;
    var hs = handles(GEO);
    for (var i = 0; i < hs.length; i++) {
      var hr = hs[i].k === "tail" || hs[i].k === "tip" ? Math.min(12, arrowLen(GEO) * 0.30) : ((hs[i].k === "a" || hs[i].k === "b") ? hitR() : HIT);
      if (hs[i].pane === here && Math.hypot(px - hs[i].x, py - hs[i].y) <= hr) return { id: S.sel, k: hs[i].k };
    }
    var zb = null, zd = EDGE_HIT;
    S.drawings.forEach(function (d) {
      if (d.type !== "z" || paneOf(d) !== here || !shown(d)) return;
      var d1 = Math.abs(py - yIn(GEO, here, d.p1)), d2 = Math.abs(py - yIn(GEO, here, d.p2));
      if (d1 <= zd) { zd = d1; zb = { id: d.id, k: "p1" }; }
      if (d2 <= zd) { zd = d2; zb = { id: d.id, k: "p2" }; }
    });
    if (zb) return zb;
    var best = null, bd = HIT;
    S.drawings.forEach(function (d) {
      if (paneOf(d) !== here || !shown(d)) return;
      if (d.type === "c") {
        var cL = calloutLayout(ctx, GEO, d), pad = TOUCH_PTR ? 14 : 6;
        if (px >= cL.bx0 - pad && px <= cL.bx1 + pad && py >= cL.by0 - pad && py <= cL.by1 + pad) { bd = 0; best = { id: d.id, k: "body" }; return; }
        var cd0 = Math.hypot(px - cL.ax, py - cL.ay);
        if (cd0 <= hitR() && cd0 < bd) { bd = cd0; best = { id: d.id, k: "body" }; }
        return;
      }
      if (d.type === "z") {
        var y1 = yIn(GEO, here, d.p1), y2 = yIn(GEO, here, d.p2);
        if (py >= Math.min(y1, y2) && py <= Math.max(y1, y2) && !best) best = { id: d.id, k: "body" };
        return;
      }
      var dd;
      if (d.type === "h") dd = Math.abs(py - yIn(GEO, here, d.p));
      else if (d.type === "a") { var apb = arrowPts(GEO, d); dd = distSeg(px, py, apb.x1, apb.y1, apb.x2, apb.y2); }
      else dd = distSeg(px, py, GEO.X(d.a.t), yIn(GEO, here, d.a.p), GEO.X(d.b.t), yIn(GEO, here, d.b.p));
      if (dd <= bd) { bd = dd; best = { id: d.id, k: "body" }; }
    });
    return best;
  }
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  // Inside the price plot or (when open) the RSI pane.
  function paneAt(p) {
    if (!GEO || p.x < GEO.L || p.x > GEO.R) return null;
    if (p.y >= GEO.T && p.y <= GEO.B) return "price";
    if (GEO.rsi && p.y >= GEO.RT && p.y <= GEO.RB) return "rsi";
    return null;
  }
  function paneNear(y) { return GEO && GEO.rsi && y > (GEO.B + GEO.RT) / 2 ? "rsi" : "price"; }
  function inPlot(p) { return !!paneAt(p); }
  function clampY(y, pane) { return (pane || paneNear(y)) === "rsi" ? Math.max(GEO.RT, Math.min(GEO.RB, y)) : Math.max(GEO.T, Math.min(GEO.B, y)); }
  function clampX(x) { return Math.max(GEO.L, Math.min(GEO.R, x)); }
  function curView() { return { t0: GEO.t0, t1: GEO.t1 }; }
  function setView(v) { var D = data(); S.view = D ? clampView(v, D) : null; render(); }
  function resetView() { S.view = null; S.yv = null; S.yOff = 0; render(); }
  function curY() { return GEO.lin ? [GEO.bot, GEO.top] : [Math.log10(GEO.bot), Math.log10(GEO.top)]; }
  // Coordinate-space delta between two screen Y values (log10 units on log scale, value units on linear).
  function dCoord(y1, y0) { return GEO.lin ? GEO.iY(y1) - GEO.iY(y0) : Math.log10(GEO.iY(y1)) - Math.log10(GEO.iY(y0)); }
  function shiftVal(v, dl) { return GEO.lin ? v + dl : Math.pow(10, Math.log10(v) + dl); }
  function onAxis(p) { return GEO && p.x < GEO.L && p.x >= 0 && p.y >= GEO.T - 4 && p.y <= GEO.B + 4; }
  // Scale Y around the plot's vertical centre by factor f (>1 = zoom in). Turns auto-fit off.
  function scaleY(y0, f, anchor) {
    var span = (y0[1] - y0[0]) / f, a = anchor == null ? 0.5 : anchor;
    var la = y0[0] + a * (y0[1] - y0[0]);
    S.yv = clampYV([la - a * span, la + (1 - a) * span]); S.yOff = 0;
  }

  // Pointer handling: draw, select/move, pan, pinch-zoom, double-tap reset.
  var HOV = null; // id of the drawn line under the mouse (hover cue), or null
  var HOV_AXIS = false; // mouse hovering over the left Y-axis strip
  var PREVIEW = null; // pointer position (CSS px) for the live dashed drawing preview, or null
  var ptrs = {}, drag = null, pan = null, pinch = null, yscale = null, down = null, lastTap = null, lpTimer = 0, touchHover = false;
  function cancelLp() { if (lpTimer) { clearTimeout(lpTimer); lpTimer = 0; } }
  function nPtrs() { return Object.keys(ptrs).length; }
  cv.addEventListener("pointerdown", function (e) {
    if (!GEO) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    var p = pos(e);
    TOUCH_PTR = e.pointerType !== "mouse";
    ptrs[e.pointerId] = p;
    if (nPtrs() === 2) {
      // Second finger: 2D pinch zoom (horizontal=X, vertical=Y, diagonal=both) around midpoint.
      var k = Object.keys(ptrs), a = ptrs[k[0]], b = ptrs[k[1]];
      var mx0 = (a.x + b.x) / 2, my0 = (a.y + b.y) / 2, yr0 = curY();
      var fracY0 = (my0 - GEO.T) / (GEO.B - GEO.T);
      pinch = {
        dx0: Math.abs(a.x - b.x), dy0: Math.abs(a.y - b.y),
        mx0: mx0, my0: my0,
        mt: GEO.iX(mx0), ml: yr0[1] - fracY0 * (yr0[1] - yr0[0]),
        v: curView(), yr: yr0,
        rsi: paneNear(my0) === "rsi",
        axis: null
      };
      pan = null; drag = null; yscale = null; down = null; cancelLp(); touchHover = false; setHover(null);
      if (MAG) { MAG = null; hideMagOverlay(); render(); }
      return;
    }
    if (nPtrs() > 2) return;
    yscale = null;
    down = { x: p.x, y: p.y, id: e.pointerId };
    if (e.pointerType !== "mouse" && S.tool && inPlot(p)) setHover(p.x, p.y);
    if (onAxis(p)) { yscale = { y0: p.y, r: curY(), moved: false }; syncUi(); return; }
    if (S.tool) { if (TOUCH_PTR && (S.tool === "t" || S.tool === "c") && inPlot(p)) { MAG = { x: p.x, y: p.y }; setPreview(p); render(); } return; }
    var h = hitTest(p.x, p.y);
    if (h) {
      S.sel = h.id;
      var selD = selected(), ap0 = selD && selD.type === "a" ? arrowPts(GEO, selD) : null;
      drag = { before: snapState(), k: h.k, x0: p.x, y0: p.y, orig: JSON.parse(JSON.stringify(selD)), tailX: ap0 ? ap0.x1 : 0, tailY: ap0 ? ap0.y1 : 0, moved: false };
      if (TOUCH_PTR && selD && selD.type === "t" && (h.k === "a" || h.k === "b")) MAG = { x: GEO.X(selD[h.k].t), y: yIn(GEO, paneOf(selD), selD[h.k].p), ep: true };
      render();
      return;
    }
    pan = { x0: p.x, y0: p.y, v: curView(), yr: curY(), moved: false, my: false, rsi: paneNear(p.y) === "rsi" }; // RSI pane: time pan only (its Y is fixed 0-100)
    if (e.pointerType !== "mouse" && hoverAllowed()) {
      // Touch: hold still ~300 ms to show the crosshair, then slide to scrub. A move first pans.
      cancelLp();
      var lp0 = down;
      lpTimer = setTimeout(function () {
        lpTimer = 0;
        if (pan && !pan.moved && down && nPtrs() === 1) { pan = null; touchHover = true; setHover(down.x, lp0.y); }
      }, 300);
    }
  });
  cv.addEventListener("pointermove", function (e) {
    if (!(e.pointerId in ptrs)) {
      // Mouse hover (no button down): crosshair over the plot while idle.
      if (e.pointerType === "mouse" && GEO) {
        var hp = pos(e); setHover(inPlot(hp) ? hp.x : null, hp.y);
        var ax = onAxis(hp);
        if (ax !== HOV_AXIS) { HOV_AXIS = ax; syncUi(); }
        if (S.tool) setPreview(hp);
        setHov(hp, true);
      }
      return;
    }
    e.preventDefault();
    var p = pos(e);
    ptrs[e.pointerId] = p;
    if (touchHover && e.pointerId === (down && down.id)) { setHover(p.x, p.y); return; }
    if (S.tool && e.pointerId === (down && down.id)) { setPreview(p); setHover(inPlot(p) ? p.x : null, p.y); if (MAG) { MAG.x = p.x; MAG.y = p.y; render(); } }
    if (yscale && e.pointerId === (down && down.id)) {
      // Drag on the price axis: vertical zoom around the plot centre (down = compress / widen range).
      if (!yscale.moved && Math.abs(p.y - yscale.y0) >= 3) yscale.moved = true;
      if (!yscale.moved) return;
      scaleY(yscale.r, Math.exp(-(p.y - yscale.y0) * 0.006));
      if (HOVER != null) setHover(null);
      render();
      return;
    }
    if (pinch && nPtrs() >= 2) {
      var k = Object.keys(ptrs), a = ptrs[k[0]], b = ptrs[k[1]];
      var dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
      var adx = Math.abs(dx - pinch.dx0), ady = Math.abs(dy - pinch.dy0);
      if (!pinch.axis && Math.hypot(adx, ady) >= 8) {
        if (pinch.rsi) pinch.axis = "x";
        else if (adx >= ady * 2.2) pinch.axis = "x";
        else if (ady >= adx * 2.2) pinch.axis = "y";
        else pinch.axis = "xy";
      }
      var ax = pinch.axis;
      if (!ax) return;
      if (ax === "y" || ax === "xy") {
        var fy = Math.max(20, dy) / Math.max(20, pinch.dy0);
        var spanY = (pinch.yr[1] - pinch.yr[0]) / fy;
        var fracY = ((a.y + b.y) / 2 - GEO.T) / (GEO.B - GEO.T);
        var newTop = pinch.ml + fracY * spanY;
        S.yv = clampYV([newTop - spanY, newTop]); S.yOff = 0;
      }
      if (ax === "x" || ax === "xy") {
        var fx = Math.max(20, dx) / Math.max(20, pinch.dx0);
        var span = (pinch.v.t1 - pinch.v.t0) / fx, PD = data();
        if (PD) span = Math.min(span, maxSpan(PD));
        var frac = ((a.x + b.x) / 2 - GEO.L) / (GEO.R - GEO.L);
        setView({ t0: pinch.mt - frac * span, t1: pinch.mt - frac * span + span });
      } else {
        render();
      }
      return;
    }
    if (!down || e.pointerId !== down.id) return;
    if (drag) {
      if (!drag.moved && Math.hypot(p.x - drag.x0, p.y - drag.y0) < 3) return;
      drag.moved = true;
      var dd = selected(), o = drag.orig, pn = paneOf(dd);
      if (dd.type === "c") {
        closeCoPop();
        dd.dx = (o.dx || 0) + (p.x - drag.x0);
        dd.dy = (o.dy || 46) + (p.y - drag.y0);
        var cl = calloutLayout(ctx, GEO, dd);
        dd.dx = cl.lx - cl.ax; dd.dy = cl.ly - cl.ay;
      } else if (dd.type === "h") dd.p = vIn(GEO, pn, clampY(p.y, pn));
      else if (dd.type === "a") {
        if (drag.k === "tail") {
          var tipX = GEO.X(o.t), tipY = yIn(GEO, pn, o.p);
          if (Math.hypot(tipX - p.x, tipY - p.y) > 2) dd.ang = Math.atan2(tipY - p.y, tipX - p.x);
        } else if (drag.k === "tip") {
          var dtx = p.x - drag.tailX, dty = p.y - drag.tailY;
          if (Math.hypot(dtx, dty) > 2) {
            var na = Math.atan2(dty, dtx), alen = arrowLen(GEO);
            dd.ang = na;
            dd.t = GEO.iX(clampX(drag.tailX + Math.cos(na) * alen));
            dd.p = vIn(GEO, pn, clampY(drag.tailY + Math.sin(na) * alen, pn));
          }
        } else if (pn === "rsi") {
          dd.t = o.t + (GEO.iX(p.x) - GEO.iX(drag.x0));
          dd.p = o.p + (GEO.iRY(p.y) - GEO.iRY(drag.y0));
        } else {
          var dla = dCoord(p.y, drag.y0);
          dd.t = o.t + (GEO.iX(p.x) - GEO.iX(drag.x0));
          dd.p = shiftVal(o.p, dla);
        }
      } else if (dd.type === "z") {
        if (drag.k === "p1" || drag.k === "p2") dd[drag.k] = vIn(GEO, pn, clampY(p.y, pn));
        else if (pn === "rsi") {
          var dvz = GEO.iRY(p.y) - GEO.iRY(drag.y0);
          dd.p1 = o.p1 + dvz; dd.p2 = o.p2 + dvz;
        } else {
          var dlz = dCoord(p.y, drag.y0);
          dd.p1 = shiftVal(o.p1, dlz);
          dd.p2 = shiftVal(o.p2, dlz);
        }
      } else if (drag.k === "a" || drag.k === "b") { dd[drag.k] = { t: GEO.iX(clampX(p.x)), p: vIn(GEO, pn, clampY(p.y, pn)) }; if (MAG) MAG = { x: GEO.X(dd[drag.k].t), y: yIn(GEO, pn, dd[drag.k].p), ep: true }; }
      else if (pn === "rsi") {
        // RSI pane: linear shift in RSI units.
        var dtr = GEO.iX(p.x) - GEO.iX(drag.x0), dv = GEO.iRY(p.y) - GEO.iRY(drag.y0);
        dd.a = { t: o.a.t + dtr, p: o.a.p + dv };
        dd.b = { t: o.b.t + dtr, p: o.b.p + dv };
      } else {
        var dt = GEO.iX(p.x) - GEO.iX(drag.x0), dl = dCoord(p.y, drag.y0);
        dd.a = { t: o.a.t + dt, p: shiftVal(o.a.p, dl) };
        dd.b = { t: o.b.t + dt, p: shiftVal(o.b.p, dl) };
      }
      render();
    } else if (pan) {
      if (!pan.moved && Math.hypot(p.x - pan.x0, p.y - pan.y0) < 4) return;
      pan.moved = true; cancelLp(); if (HOVER != null) setHover(null);
      // Free 2D pan, 1:1 with the pointer: X in time, Y in log space.
      var sh = (p.x - pan.x0) / (GEO.R - GEO.L) * (pan.v.t1 - pan.v.t0);
      var dy = p.y - pan.y0;
      if (!pan.my && !pan.rsi && Math.abs(dy) >= 3) pan.my = true;
      if (pan.my) {
        var dl = dy / (GEO.B - GEO.T) * (pan.yr[1] - pan.yr[0]);
        // A vertical plot pan shifts Y but does not lock it: unless the price axis was dragged, Y keeps
        // auto-fitting to the visible candles on zoom, carried along by this offset.
        if (S.yv) S.yv = clampYV([pan.yr[0] + dl, pan.yr[1] + dl]);
        else if (GEO.lin) S.yOff = (pan.yr[0] + dl) - GEO.autoY[0];
        else S.yOff = Math.max(-8, Math.min(8, (pan.yr[0] + dl) - GEO.autoY[0]));
      }
      setView({ t0: pan.v.t0 - sh, t1: pan.v.t1 - sh });
    }
  });
  function up(e) {
    if (!(e.pointerId in ptrs)) return;
    delete ptrs[e.pointerId];
    if (nPtrs() < 2) pinch = null;
    if (MAG) { MAG = null; hideMagOverlay(); setTimeout(render, 0); }
    if (!down || e.pointerId !== down.id) return;
    cancelLp();
    if (touchHover) { touchHover = false; down = null; pan = null; setHover(null); return; }
    var touchLike = e.pointerType !== "mouse";
    var p = pos(e), tap = Math.hypot(p.x - down.x, p.y - down.y) < 10 && e.type !== "pointercancel";
    down = null;
    if (yscale) {
      var ymv = yscale.moved; yscale = null;
      if (!ymv && tap) {
        var nowA = Date.now();
        if (lastTap && nowA - lastTap.t < 350 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) {
          lastTap = null; S.yv = null; S.yOff = 0; render(); return;
        }
        lastTap = { t: nowA, x: p.x, y: p.y };
      }
      syncUi();
      return;
    }
    if (drag) {
      var mv = drag.moved, before = drag.before; drag = null;
      if (mv) { if (before) pushUndo(before); save(); render(); return; } // the whole drag is one action
      // A click on a callout opens its compact picker/editor; clicking another drawing selects it.
      var selAfter = selected();
      if (selAfter && selAfter.type === "c") { render(); openCoPop(selAfter); return; }
      var nowS = Date.now();
      if (lastTap && nowS - lastTap.t < 350 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) { lastTap = null; resetView(); return; }
      lastTap = { t: nowS, x: p.x, y: p.y };
      render();
      return;
    }
    if (touchLike && HOVER != null) setHover(null);
    if (touchLike) setPreview(null); // finger lifted: no live preview until the next touch
    var wasPan = pan && pan.moved;
    pan = null;
    if (wasPan || (!tap && !(touchLike && S.tool === "c" && e.type !== "pointercancel"))) return;
    if (!S.tool) {
      // Tap on empty chart: deselect; a second quick tap resets zoom and pan.
      var now = Date.now();
      if (lastTap && now - lastTap.t < 350 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 30) { lastTap = null; resetView(); return; }
      lastTap = { t: now, x: p.x, y: p.y };
      if (S.sel) { S.sel = null; closeCoPop(); render(); }
      return;
    }
    var pn = paneAt(p);
    if (!pn) return;
    if ((S.tool === "t" || S.tool === "z") && S.pending) pn = paneOf(S.pending);
    var pt = { t: GEO.iX(p.x), p: vIn(GEO, pn, clampY(p.y, pn)) };
    if (S.tool === "c") {
      var cD = data();
      if (!cD) return;
      var ci = nearestBarIndex(GEO, cD, p.x, pn);
      if (ci < 0) return;
      var isRelC = S.mode === "relative";
      var src0 = "close", val0 = calloutAnchorVal(cD, ci, pn, src0, isRelC);
      if (val0 == null) return;
      var stats0 = calloutStats(cD, ci, pn, src0), pick0 = stats0[0];   // first meaningful phrase, otherwise Value only
      var dc = {
        id: uid(), type: "c", pane: pn, tf: S.tf, iso: cD.W[ci][0],
        t: barCenterT(cD, ci), p: val0, src: src0,
        v: fmtCalloutVal(val0, pn, isRelC), sub: pick0 ? pick0.label : "",
        statKey: pick0 ? pick0.key : "val", custom: false,
        dx: 0, dy: 46, color: S.dcol || "white"
      };
      if (!coNextManualColor) dc.zoneColor = true;
      coNextManualColor = false;
      if (pn === "price") dc.mode = S.mode;
      autoPlaceCallout(GEO, cD, dc, stats0[0] ? stats0[0].dir : 0);
      pushUndo();
      S.drawings.push(dc); S.sel = dc.id; S.tool = null; PREVIEW = null; save();
      render();
      openCoPop(dc);
      return;
    }
    if (S.tool === "h") {
      var d = { id: uid(), type: "h", p: pt.p, pane: pn };
      pushUndo();
      if (pn === "price") d.mode = S.mode; S.drawings.push(d); d.color = S.dcol || "white"; S.sel = d.id; S.tool = null; PREVIEW = null; save();
    } else if (S.tool === "a") {
      var da = { id: uid(), type: "a", t: pt.t, p: pt.p, ang: Math.PI / 4, pane: pn };
      pushUndo();
      if (pn === "price") da.mode = S.mode; S.drawings.push(da); da.color = S.dcol || "white"; S.sel = da.id; S.tool = null; PREVIEW = null; save();
    } else if (S.tool === "t") {
      if (!S.pending) { pushUndo(); S.pending = { t: pt.t, p: pt.p, pane: pn }; }
      else {
        pushUndo();
        var d2 = { id: uid(), type: "t", a: { t: S.pending.t, p: S.pending.p }, b: pt, pane: pn };
        if (pn === "price") d2.mode = S.mode; S.drawings.push(d2); d2.color = S.dcol || "white"; S.sel = d2.id; S.pending = null; S.tool = null; PREVIEW = null; save();
      }
    } else if (S.tool === "z") {
      if (!S.pending) { pushUndo(); S.pending = { t: pt.t, p: pt.p, pane: pn }; }
      else {
        pushUndo();
        var zy1 = yIn(GEO, pn, S.pending.p), zy2 = clampY(p.y, pn);
        var p1 = S.pending.p, p2 = pt.p;
        if (Math.abs(zy2 - zy1) < 6) {
          p1 = vIn(GEO, pn, clampY(zy1 - 10, pn));
          p2 = vIn(GEO, pn, clampY(zy1 + 10, pn));
        }
        var dz = { id: uid(), type: "z", p1: p1, p2: p2, pane: pn };
        if (pn === "price") dz.mode = S.mode; S.drawings.push(dz); dz.color = S.dcol || "white"; S.sel = dz.id; S.pending = null; S.tool = null; PREVIEW = null; save();
      }
    }
    render();
  }
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse" && !(e.pointerId in ptrs)) { HOV_AXIS = false; setHover(null); setPreview(null); setHov(null); syncUi(); } });
  cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", function (e) {
    if (!GEO) return;
    e.preventDefault();
    var p = pos(e), mult = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 400 : 1);
    var dx = e.deltaX * mult, dy = e.deltaY * mult;
    if (onAxis(p)) {
      var anchor = Math.max(0, Math.min(1, 1 - (p.y - GEO.T) / (GEO.B - GEO.T)));
      var fy = Math.exp(-Math.max(-0.5, Math.min(0.5, dy * (e.ctrlKey ? 0.008 : 0.002))));
      scaleY(curY(), fy, anchor);
      render();
      return;
    }
    if (!e.ctrlKey && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 0) {
      var vp = curView(), sh = dx / (GEO.R - GEO.L) * (vp.t1 - vp.t0);
      setView({ t0: vp.t0 + sh, t1: vp.t1 + sh });
      return;
    }
    var v = curView(), tm = GEO.iX(clampX(p.x)), sens = e.ctrlKey ? 0.008 : 0.0015;
    var z = Math.exp(Math.max(-0.5, Math.min(0.5, dy * sens)));
    var D = data(), mx = D ? maxSpan(D) : Infinity;
    if ((v.t1 - v.t0) * z > mx) z = mx / (v.t1 - v.t0); // at full zoom-out: stay put under the cursor
    setView({ t0: tm - (tm - v.t0) * z, t1: tm + (v.t1 - tm) * z });
  }, { passive: false });
  // Safari trackpad / iOS gesture events: prevent browser page zoom; zoom desktop trackpad cleanly.
  var gest = null;
  cv.addEventListener("gesturestart", function (e) {
    if (!GEO) return;
    e.preventDefault();
    if (nPtrs() >= 2) { gest = null; return; }
    var p = pos(e);
    gest = { p: p, axis: onAxis(p), v: curView(), yr: curY(), tm: GEO.iX(clampX(p.x)), anchor: Math.max(0, Math.min(1, 1 - (p.y - GEO.T) / (GEO.B - GEO.T))) };
  }, { passive: false });
  cv.addEventListener("gesturechange", function (e) {
    if (!GEO) return;
    e.preventDefault();
    if (!gest || nPtrs() >= 2 || !(e.scale > 0)) return;
    if (gest.axis) { scaleY(gest.yr, e.scale, gest.anchor); render(); return; }
    var D = data(), mx = D ? maxSpan(D) : Infinity, z = 1 / e.scale;
    if ((gest.v.t1 - gest.v.t0) * z > mx) z = mx / (gest.v.t1 - gest.v.t0);
    setView({ t0: gest.tm - (gest.tm - gest.v.t0) * z, t1: gest.tm + (gest.v.t1 - gest.tm) * z });
  }, { passive: false });
  cv.addEventListener("gestureend", function (e) { e.preventDefault(); gest = null; }, { passive: false });

  function deleteSelected() {
    if (!S.sel) return;
    pushUndo();
    S.drawings = S.drawings.filter(function (d) { return d.id !== S.sel; });
    S.sel = null; closeCoPop(); save(); render();
  }
  var smaPop = document.getElementById("sma-pop"), smaBtnEl = document.getElementById("b-sma");
  function closeSmaPop() {
    if (!smaPop || smaPop.hidden) return;
    smaPop.hidden = true;
    if (smaBtnEl) smaBtnEl.setAttribute("aria-expanded", "false");
  }
  function openSmaPop() {
    if (!smaPop || !smaBtnEl) return;
    smaPop.hidden = false;
    smaBtnEl.setAttribute("aria-expanded", "true");
    var r = smaBtnEl.getBoundingClientRect(), ph = smaPop.offsetHeight || 190;
    if (window.innerWidth <= 720) {
      // Mobile bottom bar: open upward, above the SMA button.
      var pw = smaPop.offsetWidth || 90;
      smaPop.style.left = Math.max(6, Math.min(Math.round(r.left), window.innerWidth - pw - 6)) + "px";
      smaPop.style.top = Math.max(8, Math.round(r.top - ph - 6)) + "px";
    } else {
      smaPop.style.left = Math.round(r.right + 6) + "px";
      smaPop.style.top = Math.max(8, Math.min(Math.round(r.top), window.innerHeight - ph - 8)) + "px";
    }
  }

  var coPop = document.getElementById("co-pop"), coSrc = document.getElementById("co-src"),
      coSwap = document.getElementById("co-swap"), coV = document.getElementById("co-v"), coSub = document.getElementById("co-sub");
  var coEditUndo = false, coPhrases = [];
  function closeCoPop() {
    if (!coPop || coPop.hidden) return;
    coPop.hidden = true; coEditUndo = false;
  }
  function populateCoPop(d) {
    if (!coPop || !d || d.type !== "c") return;
    var pn = paneOf(d), D = data();
    if (coSrc) {
      coSrc.hidden = pn !== "price";
      coSrc.querySelectorAll("[data-src]").forEach(function (b) {
        b.setAttribute("aria-checked", b.getAttribute("data-src") === (d.src || "close") ? "true" : "false");
      });
    }
    var bi = D ? barIndexByIso(D, d.iso) : -1;
    coPhrases = bi >= 0 ? calloutStats(D, bi, pn, d.src || "close").filter(function (st) { return !!st.label; }) : [];
    if (coSwap) {
      coSwap.hidden = coPhrases.length < 2;
      coSwap.parentNode.classList.toggle("has-swap", !coSwap.hidden);
    }
    if (coV) coV.value = d.v || "";
    if (coSub) coSub.value = d.sub || "";
  }
  function fitCoSub() {
    if (!coPop || coPop.hidden || !coSub) return;
    coPop.style.width = "";
    if (!window.matchMedia("(max-width: 720px)").matches) {
      var cs = window.getComputedStyle(coSub), tw = 0;
      ctx.save();
      ctx.font = cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
      [coSub.value].concat(coPhrases.map(function (st) { return st.label; })).forEach(function (t) {
        tw = Math.max(tw, ctx.measureText(t || "").width);
      });
      ctx.restore();
      var need = Math.ceil(tw + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2 + 14 + 4);
      coPop.style.width = Math.min(window.innerWidth - 12, Math.max(236, need)) + "px";
    }
    coSub.style.height = "auto";
    coSub.style.height = (coSub.scrollHeight + 2) + "px";
    if (coPop.style.left) {
      var left = parseFloat(coPop.style.left), top = parseFloat(coPop.style.top);
      left = Math.max(6, Math.min(left, window.innerWidth - coPop.offsetWidth - 6));
      top = Math.max(6, Math.min(top, window.innerHeight - coPop.offsetHeight - 6));
      coPop.style.left = Math.round(left) + "px";
      coPop.style.top = Math.round(top) + "px";
    }
  }
  function openCoPop(d) {
    if (!coPop || !GEO || !d || d.type !== "c") return;
    populateCoPop(d);
    coPop.hidden = false;
    coPop.style.left = "";
    fitCoSub();
    var L = calloutLayout(ctx, GEO, d), cr = cv.getBoundingClientRect();
    var pw = coPop.offsetWidth || 236, ph = coPop.offsetHeight || 160;
    var vw = window.innerWidth, vh = window.innerHeight;
    var left = cr.left + L.bx1 + 10;
    if (left + pw > vw - 6) left = cr.left + L.bx0 - pw - 10;
    if (left < 6) left = Math.max(6, Math.min(vw - pw - 6, cr.left + L.lx - pw / 2));
    var top = cr.top + L.by0;
    if (top + ph > vh - 6) top = Math.max(6, vh - ph - 6);
    if (top < 6) top = 6;
    coPop.style.left = Math.round(left) + "px";
    coPop.style.top = Math.round(top) + "px";
  }
  if (coPop) {
    coPop.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    if (coSwap) coSwap.addEventListener("click", function () {
      var cur = selected();
      if (!cur || cur.type !== "c" || coPhrases.length < 2) return;
      var at = -1;
      for (var i = 0; i < coPhrases.length; i++) if (coPhrases[i].label === cur.sub) { at = i; break; }
      var st = coPhrases[(at + 1) % coPhrases.length];
      pushUndo(); coEditUndo = false;
      cur.sub = st.label; cur.statKey = st.key; cur.custom = false;
      coSub.value = cur.sub;
      save(); render(); fitCoSub();
    });
    if (coSrc) coSrc.addEventListener("click", function (e) {
      var b = e.target.closest("[data-src]"); if (!b) return;
      var src = b.getAttribute("data-src"), cur = selected(), D = data();
      if (!cur || cur.type !== "c" || !D || cur.src === src) return;
      var bi = barIndexByIso(D, cur.iso); if (bi < 0) return;
      var isRelC = S.mode === "relative", nv = calloutAnchorVal(D, bi, "price", src, isRelC);
      if (nv == null) return;
      pushUndo();
      cur.src = src; cur.p = nv; cur.v = fmtCalloutVal(nv, "price", isRelC);
      var stats = calloutStats(D, bi, "price", src), pick = stats[0];
      cur.sub = pick ? pick.label : ""; cur.statKey = pick ? pick.key : "val"; cur.custom = false;
      autoPlaceCallout(GEO, D, cur, pick ? pick.dir : (src === "low" ? 1 : (src === "high" ? -1 : 0)));
      save(); render(); openCoPop(cur);
    });
    [coV, coSub].forEach(function (inp) {
      if (!inp) return;
      inp.addEventListener("focus", function () { coEditUndo = false; });
      inp.addEventListener("input", function () {
        var cur = selected(); if (!cur || cur.type !== "c") return;
        if (!coEditUndo) { pushUndo(); coEditUndo = true; }
        if (inp === coV) cur.v = inp.value; else cur.sub = inp.value;
        cur.custom = true;
        save(); render();
        if (inp === coSub) fitCoSub();
      });
      inp.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); inp.blur(); closeCoPop(); }
      });
    });
  }
  document.addEventListener("pointerdown", function (e) {
    if (smaPop && !smaPop.hidden && !smaPop.contains(e.target) && e.target !== smaBtnEl && !smaBtnEl.contains(e.target)) closeSmaPop();
    var cge = document.getElementById("g-color"), delB = document.getElementById("b-del");
    if (coPop && !coPop.hidden && !coPop.contains(e.target) && (!cge || !cge.contains(e.target)) && (!delB || !delB.contains(e.target))) closeCoPop();
  });
  document.addEventListener("keydown", function (e) {
    var k = e.key && e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (k === "z" || e.code === "KeyZ")) {
      var te = e.target, tg = te && te.tagName;
      if (tg === "INPUT" || tg === "TEXTAREA" || (te && te.isContentEditable)) return; // normal text undo
      e.preventDefault(); // also stops the browser's own undo (e.g. Safari reopening a closed tab)
      if (e.shiftKey) redo(); else undo();
      return;
    }
    if (e.key === "Escape" && coPop && !coPop.hidden) { closeCoPop(); return; }
    if (e.key === "Escape" && smaPop && !smaPop.hidden) { closeSmaPop(); return; }
    if (e.key === "Escape" && (S.tool || S.pending)) { S.tool = null; S.pending = null; PREVIEW = null; render(); return; }
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    var t = e.target, tag = t && t.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || (t && t.isContentEditable)) return;
    if (!S.sel) return;
    e.preventDefault();
    deleteSelected();
  });

  // ---------------------------------------------------------------- controls
  function onGroup(id, attr, fn) {
    document.getElementById(id).addEventListener("click", function (e) {
      var b = e.target.closest("[data-" + attr + "]");
      if (b) fn(b.getAttribute("data-" + attr));
    });
  }
  var sel = document.getElementById("coin");
  // Grouped dropdown: one <optgroup> per COINS group, in list order.
  var og = null;
  COINS.forEach(function (c) {
    if (!og || og.label !== c.group) { og = document.createElement("optgroup"); og.label = c.group; sel.appendChild(og); }
    var o = document.createElement("option"); o.value = c.id; o.textContent = c.name; og.appendChild(o);
  });
  sel.addEventListener("change", function () { setCoin(sel.value); });
  onGroup("g-mode", "mode", function (m) {
    if ((m === "relative" ? "relative" : "price") !== S.mode) { S.view = null; S.yv = null; S.yOff = 0; }
    S.mode = m === "relative" ? "relative" : "price";
    if (S.mode === "relative" && !S.n) { S.n = S.lastN || 200; S.mult = 1; } // Multiple always has an SMA
    S.pending = null; closeCoPop(); if (S.sel && !visDrawing(selected())) S.sel = null; HOV = null;
    PREVIEW = null;
    render();
  });
  onGroup("g-tf", "tf", function (t) { S.tf = t; S.view = null; S.yv = null; S.yOff = 0; S.pending = null; PREVIEW = null; closeCoPop(); if (S.sel && !visDrawing(selected())) S.sel = null; render(); });
  onGroup("g-style", "style", function (s) { S.style = s; render(); });
  document.getElementById("b-rsi").addEventListener("click", function () {
    S.rsi = !S.rsi;
    if (!S.rsi) {
      // RSI-pane drawings stay saved but are not shown or hit-tested while the pane is closed.
      var d = selected(); if (d && paneOf(d) === "rsi") { S.sel = null; closeCoPop(); }
      if (S.pending && paneOf(S.pending) === "rsi") S.pending = null;
      HOV = null;
    }
    PREVIEW = null; render();
  });
  if (smaBtnEl) smaBtnEl.addEventListener("click", function () {
    if (smaPop.hidden) openSmaPop(); else closeSmaPop();
  });
  if (smaPop) smaPop.addEventListener("click", function (e) {
    var ob = e.target.closest("[data-zones]");
    if (ob) {
      S.zones = !S.zones;
      render();
      return;
    }
    var b = e.target.closest("[data-sma]");
    if (!b || b.disabled) return;
    var raw = b.getAttribute("data-sma");
    if (!raw) {
      if (S.mode !== "relative") { S.n = null; S.mult = 1; }
    } else {
      var n = +raw;
      S.n = n; S.lastN = n;
    }
    closeSmaPop();
    render();
  });
  onGroup("g-tool", "tool", function (t) { S.tool = S.tool === t ? null : t; S.pending = null; PREVIEW = null; closeCoPop(); if (S.tool) S.sel = null; render(); });
  document.getElementById("mult-dn").addEventListener("click", function () { S.mult = Math.max(MULT_MIN, S.mult - 1); render(); });
  document.getElementById("mult-up").addEventListener("click", function () { S.mult = Math.min(MULT_MAX, S.mult + 1); render(); });
  document.getElementById("b-del").addEventListener("click", deleteSelected);
  var cgEl = document.getElementById("g-color");
  if (cgEl) {
    cgEl.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    cgEl.addEventListener("click", function (e) {
      var b = e.target.closest("[data-color]");
      if (!b) return;
      var c = b.getAttribute("data-color");
      if (!DCOLS[c]) return;
      S.dcol = c;
      var sd = S.sel ? selected() : null;
      if (sd && (sd.color !== c || sd.zoneColor)) pushUndo();
      if (sd) {
        sd.color = c;
        if (sd.type === "c") delete sd.zoneColor;
        save();
      } else coNextManualColor = true;
      render();
    });
  }
  document.getElementById("b-share").addEventListener("click", function () { downloadPng(); });

  function getJson(url) { return fetch(url, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("http " + r.status); return r.json(); }); }
  function resolveSymbol(raw) {
    if (!raw) return null;
    var norm = String(raw).toLowerCase().replace(/[^a-z0-9]/g, "");
    for (var i = 0; i < COINS.length; i++) {
      if (COINS[i].id === norm || COINS[i].name.toLowerCase().replace(/[^a-z0-9]/g, "") === norm) return COINS[i].id;
    }
    return null;
  }
  function setCoin(c) {
    if (!coinDef(c)) return;
    S.coin = c; S.sel = null; S.pending = null; PREVIEW = null; closeCoPop(); S.view = null; S.yv = null; S.yOff = 0; S.drawings = load(c);
    try { localStorage.setItem("surfcharts.draw.v1.lastCoin", c); } catch (e) {}
    syncUi();
    if (RAW[c + "-weekly"] && RAW[c + "-monthly"]) { render(); return; }
    Promise.all([getJson("data/" + c + "-weekly.json"), getJson("data/" + c + "-monthly.json")]).then(function (js) {
      RAW[c + "-weekly"] = js[0]; RAW[c + "-monthly"] = js[1];
      if (S.coin === c) render();
      fetchLive(c).then(function (lv) { if (lv) { LIVE[c] = lv; if (S.coin === c) render(); } });
    });
  }

  // ---------------------------------------------------------------- share
  function shareCanvas() {
    var D = data(), off = document.createElement("canvas");
    var G = layout(SHARE_W, true); // 1200 x 900, taller by the RSI pane when it is open
    off.width = SHARE_W * SHARE_D; off.height = G.H * SHARE_D;
    var x = off.getContext("2d");
    x.scale(SHARE_D, SHARE_D);
    PFP_SCALE = SHARE_D;
    LASTSHARE = draw(x, scales(G, D), D, { ui: false, dpr: SHARE_D });
    return off;
  }
  function downloadPng() {
    var out = shareCanvas();
    var name = S.coin + "-" + S.tf + "-" + (S.n ? SMAS[S.n].toLowerCase() + "-" + S.mult + "x" : "naked") + "-draw.png";
    var url = out.toDataURL("image/png");
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    if (touch && navigator.share && navigator.canShare && window.File) {
      try {
        var bin = atob(url.split(",")[1]), arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        var file = new File([arr], name, { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file] }).catch(function (err) {
            if (err && err.name === "AbortError") return;
            saveLink(URL.createObjectURL(file), name);
          });
          return;
        }
      } catch (e) { /* fall through */ }
    }
    saveLink(url, name);
  }
  function saveLink(href, name) {
    var a = document.createElement("a");
    a.href = href; a.download = name; a.rel = "noopener"; a.style.display = "none";
    document.body.appendChild(a); a.click();
    setTimeout(function () { a.remove(); if (href.indexOf("blob:") === 0) URL.revokeObjectURL(href); }, 1500);
  }

  var rt = null;
  // Log/Linear toggle: one click/tap switches the scale. Desktop: next to the chart-style controls.
  // Mobile (<=720px): moved into the second top row, between the symbol and Share PNG.
  (function () {
    var btn = document.getElementById("b-scale");
    if (!btn) return;
    var home = btn.parentNode, next = btn.nextSibling, share = document.getElementById("b-share");
    var mq = window.matchMedia("(max-width: 720px)");
    function place() {
      if (mq.matches) { if (btn.parentNode !== share.parentNode) share.parentNode.insertBefore(btn, share); }
      else if (btn.parentNode !== home) home.insertBefore(btn, next);
    }
    place();
    if (mq.addEventListener) mq.addEventListener("change", place); else if (mq.addListener) mq.addListener(place);
    btn.addEventListener("click", function () {
      S.scale = isLin() ? "log" : "lin"; S.yv = null; S.yOff = 0;
      render();
    });
  })();
  window.addEventListener("resize", function () { closeSmaPop(); clearTimeout(rt); rt = setTimeout(render, 50); });
  if (window.ResizeObserver) new ResizeObserver(function () { render(); }).observe(cv.parentNode);

  // QA hook (read-only helpers used by the test script).
  window.SurfDraw = {
    hover: function () { return LAST ? LAST.hover : null; },
    hov: function () { return HOV; },
    ystate: function () { return { yv: S.yv, yOff: S.yOff }; },
    preview: function () { return PREVIEW && { x: PREVIEW.x, y: PREVIEW.y, tool: S.tool, pending: !!S.pending }; },
    view2d: function () { return GEO && { t0: GEO.t0, t1: GEO.t1, l0: Math.log10(GEO.bot), l1: Math.log10(GEO.top), auto: !S.yv, autoY: GEO.autoY }; },
    state: function () { return { lastN: S.lastN, rsi: S.rsi, coin: S.coin, mode: S.mode, tf: S.tf, style: S.style, n: S.n, mult: S.mult, tool: S.tool, sel: S.sel, view: S.view && clampView(S.view, data()), drawings: JSON.parse(JSON.stringify(S.drawings)) }; },
    geo: function () { return GEO && { L: GEO.L, R: GEO.R, T: GEO.T, B: GEO.B, RT: GEO.RT, RB: GEO.RB, rsi: GEO.rsi, H: GEO.H, t0: GEO.t0, t1: GEO.t1 }; },
    toScreen: function (t, p, pane) { return { x: GEO.X(t), y: pane === "rsi" ? GEO.RY(p) : GEO.Y(p) }; },
    ticks: function () { return LAST ? LAST.ticks : []; },
    nums: function () { return LAST ? LAST.nums : []; },
    shareNums: function () { return LASTSHARE ? { nums: LASTSHARE.nums, ticks: LASTSHARE.ticks, legend: LASTSHARE.legend } : null; },
    shareLay: function () { var e = OUTG.filter(function (o) { return o[0].share; }).pop(); if (!e) return null; var G = e[0]; return { L: G.L, R: G.R, T: G.T, B: G.B, RT: G.RT, RB: G.RB, BB: G.BB, rsi: G.rsi, yr: G.yr, zly: G.zly, ny: G.ny, H: G.H,
      rsiMin: G.rsi ? G.rsiMin : null, rsiMax: G.rsi ? G.rsiMax : null, yTop: G.rsi ? G.RY(G.rsiMax) : null, yBot: G.rsi ? G.RY(G.rsiMin) : null, y30: G.rsi ? G.RY(30) : null, y70: G.rsi ? G.RY(70) : null, fs: G.fs }; },
    lay: function () { var G = GEO; return G && { L: G.L, R: G.R, share: false, mob: G.mob, T: G.T, B: G.B, RT: G.RT, RB: G.RB, BB: G.BB, rsi: G.rsi, yr: G.yr, zly: G.zly, ny: G.ny, H: G.H,
      rsiMin: G.rsi ? G.rsiMin : null, rsiMax: G.rsi ? G.rsiMax : null, yTop: G.rsi ? G.RY(G.rsiMax) : null, yBot: G.rsi ? G.RY(G.rsiMin) : null, y30: G.rsi ? G.RY(30) : null, y70: G.rsi ? G.RY(70) : null, fs: G.fs }; },
    rsiTop: function () { return GEO && GEO.rsi ? { RT: GEO.RT, y100: GEO.RY(100), y0: GEO.RY(0), RB: GEO.RB } : null; },
    rsi: function () { var D = data(); return D && { t: D.W.map(function (b) { return b[0]; }), cl: D.cl, rsi: D.rsi }; },
    first: function () { var D = data(); return D && { first: D.W[0][0], maStart: D.noSma ? null : D.W[D.f][0], noSma: !!D.noSma, last: D.W[D.W.length - 1] }; },
    bars: function () { var D = data(); return D && { count: D.W.length, first: D.W[0], last: D.W[D.W.length - 1], rsiLast: D.rsi[D.rsi.length - 1] }; },
    arrowPts: function (id) {
      if (!GEO) return null;
      var d = S.drawings.filter(function (q) { return q.id === id && q.type === "a"; })[0];
      return d ? arrowPts(GEO, d) : null;
    },
    pieces: function () { return LAST ? LAST.pieces : []; },
    metrics: function () { return LAST && { price: LAST.price, sma: LAST.sma, mult: LAST.mult }; },
    drawColor: function () { return DRAW_C; },
    legend: function () { return LAST && { items: LAST.legend, fs: LAST.fs, W: LAST.W }; },
    screenInfo: function () { return LAST && { mode: LAST.mode, style: LAST.style, tf: LAST.tf, t0: LAST.t0, t1: LAST.t1, n: LAST.n, m: LAST.m, nd: LAST.nd }; },
    shareInfo: function () { return LASTSHARE && { mode: LASTSHARE.mode, style: LASTSHARE.style, tf: LASTSHARE.tf, t0: LASTSHARE.t0, t1: LASTSHARE.t1, n: LASTSHARE.n, m: LASTSHARE.m, nd: LASTSHARE.nd, legend: LASTSHARE.legend, W: LASTSHARE.W }; },
    shareDataUrl: function () { return shareCanvas().toDataURL("image/png"); },
    hdr: function () { return JSON.parse(JSON.stringify(HDR)); },
    ready: function () { return !!(RAW[S.coin + "-weekly"] && RAW[S.coin + "-monthly"] && GEO); },
  };

  // Full chart state persistence (UI settings + per symbol/timeframe/mode viewport).
  var UI_KEY = "surfcharts.draw.v1.ui", VIEW_PFX = "surfcharts.draw.v1.view.";
  var UI_RESTORED = false;
  function viewKey() { return VIEW_PFX + S.coin + "." + S.tf + "." + S.mode; }
  function persistState() {
    try {
      localStorage.setItem(UI_KEY, JSON.stringify({ mode: S.mode, tf: S.tf, style: S.style, n: S.n, lastN: S.lastN, mult: S.mult, rsi: !!S.rsi, dcol: S.dcol || "white", scale: S.scale, zones: S.zones !== false }));
      localStorage.setItem(viewKey(), JSON.stringify({ view: S.view, yv: S.yv, yOff: S.yOff || 0, scale: S.scale }));
    } catch (e) {}
  }
  function restoreUi() {
    var u;
    try { u = JSON.parse(localStorage.getItem(UI_KEY) || "null"); } catch (e) { u = null; }
    if (!u || typeof u !== "object") return;
    if (u.mode === "price" || u.mode === "relative") S.mode = u.mode;
    if (u.tf === "weekly" || u.tf === "monthly" || u.tf === "3m") S.tf = u.tf;
    if (u.style === "candle" || u.style === "line") S.style = u.style;
    if (u.lastN === 52 || u.lastN === 104 || u.lastN === 156 || u.lastN === 200 || u.lastN === 260) S.lastN = u.lastN === 260 ? 200 : u.lastN;
    if (u.n === null) S.n = null;
    else if (u.n === 52 || u.n === 104 || u.n === 156 || u.n === 200 || u.n === 260) S.n = u.n === 260 ? 200 : u.n;
    if (S.mode === "relative" && !S.n) S.n = S.lastN || 200;
    var m = Math.round(+u.mult); if (isFinite(m)) S.mult = Math.max(1, Math.min(4, m));
    S.rsi = u.rsi === true;
    if (u.dcol === "white" || u.dcol === "cyan" || u.dcol === "orange") S.dcol = u.dcol;
    if (u.scale === "lin" || u.scale === "log") S.scale = u.scale;
    if (u.zones === false) S.zones = false;
  }
  function restoreView() {
    var v;
    try { v = JSON.parse(localStorage.getItem(viewKey()) || "null"); } catch (e) { v = null; }
    if (!v || typeof v !== "object") return;
    var fin = function (x) { return typeof x === "number" && isFinite(x); };
    S.view = v.view && fin(v.view.t0) && fin(v.view.t1) && v.view.t1 > v.view.t0 ? { t0: v.view.t0, t1: v.view.t1 } : null;
    S.yv = Array.isArray(v.yv) && fin(v.yv[0]) && fin(v.yv[1]) && v.yv[1] > v.yv[0] ? v.yv : null;
    S.yOff = fin(v.yOff) ? (isLin() ? v.yOff : Math.max(-8, Math.min(8, v.yOff))) : 0;
    // Y ranges are stored in the scale's own units: ignore them if saved under the other scale.
    if ((v.scale === "lin" ? "lin" : "log") !== S.scale) { S.yv = null; S.yOff = 0; }
  }
  var initCoin = null, urlCoin = null;
  try {
    var sp = new URLSearchParams(window.location.search);
    urlCoin = resolveSymbol(sp.get("symbol")) || resolveSymbol(sp.get("coin"));
    initCoin = urlCoin;
  } catch (e) {}
  var prevCoin = null;
  try { prevCoin = resolveSymbol(localStorage.getItem("surfcharts.draw.v1.lastCoin")); } catch (e) {}
  if (!initCoin) initCoin = prevCoin;
  restoreUi();
  setCoin(initCoin || "btc");
  // URL symbol that differs from the last-used one: clean viewport for the new symbol (a plain refresh keeps ?symbol= and restores).
  if (urlCoin && prevCoin && urlCoin !== prevCoin) { S.view = null; S.yv = null; S.yOff = 0; try { localStorage.removeItem(viewKey()); } catch (e) {} }
  else restoreView();
  UI_RESTORED = true;
  render();
})();
