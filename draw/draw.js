/* SurfCharts Draw (hidden page). Weekly close line coloured against one SMA:
   cyan at or below the SMA, orange at or above N x SMA, white in between,
   cut exactly at the crossings (same log-space split as chart.js).
   Horizontal and trend lines, anchored in data coordinates (time ms, price),
   saved per coin in localStorage. Share PNG re-renders the same view at
   2400x1800 with the pfp + @_CryptoSurf lockup. */
(function () {
  "use strict";
  var FONT = 'system-ui,-apple-system,"Segoe UI",Roboto,Inter,sans-serif';
  var BG = "#12161c", GRID = "#272d36", AX = "#b0b6bf", INK = "#f2f1ec", WMC = "#8a919c";
  var SMA_C = "#8a919c", CYAN = "#0CD7F1", WHITE = "#e6e8eb", ORANGE = "#FF9800";
  var DRAW_C = "#B388FF", HANDLE_FILL = "#12161c";
  var DAY = 864e5, WEEK = 7 * DAY;
  var SHARE_W = 1200, SHARE_H = 900, SHARE_D = 2;
  var KK = "https://api.kraken.com/0/public/Ticker?pair=";
  var CB = "https://api.exchange.coinbase.com/products/";
  var COINS = {
    btc:  { name: "BTC",  data: "../data/btc-weekly.json",  live: [KK + "XBTUSD", CB + "BTC-USD/ticker"] },
    ltc:  { name: "LTC",  data: "../data/ltc-weekly.json",  live: [KK + "LTCUSD", CB + "LTC-USD/ticker"] },
    doge: { name: "DOGE", data: "../data/doge-weekly.json", live: [KK + "XDGUSD", CB + "DOGE-USD/ticker"] },
  };
  var SMAS = { 200: "200W", 52: "1Y", 104: "2Y", 156: "3Y", 260: "5Y" };
  var PFP = new Image();
  PFP.src = "../cryptosurf-pfp.png";
  PFP.onload = function () { render(); };

  var S = { coin: "btc", n: 200, mult: 2, tool: "select", sel: null, pending: null, drawings: [] };
  var RAW = {}, LIVE = {}, UNDO = {};
  var cv = document.getElementById("cv"), ctx = cv.getContext("2d");
  var GEO = null; // last on-screen geometry

  function key(c) { return "surfcharts.draw.v1." + c; }
  function load(c) {
    try { var a = JSON.parse(localStorage.getItem(key(c)) || "[]"); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function save() { try { localStorage.setItem(key(S.coin), JSON.stringify(S.drawings)); } catch (e) {} }
  function pushUndo() { (UNDO[S.coin] = UNDO[S.coin] || []).push(JSON.stringify(S.drawings)); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // ---------------------------------------------------------------- data
  function ms(s) { return Date.parse(s + "T00:00:00Z"); }
  function smaArr(cl, n) {
    var sm = new Array(cl.length).fill(null), su = 0;
    for (var i = 0; i < cl.length; i++) {
      su += cl[i];
      if (i >= n) su -= cl[i - n];
      if (i >= n - 1) sm[i] = su / n;
    }
    return sm;
  }
  function weekStart(iso) {
    var d = new Date(iso + "T00:00:00Z"), wd = (d.getUTCDay() + 6) % 7;
    return new Date(d.getTime() - wd * DAY).toISOString().slice(0, 10);
  }
  function series() {
    var j = RAW[S.coin];
    if (!j) return null;
    var W = j.W.map(function (b) { return b.slice(); });
    var lv = LIVE[S.coin];
    if (lv && lv.price > 0 && W.length) {
      // Same rule as chart.js: live price is the open week's close; a new week opens a new bar.
      var cur = weekStart(new Date(lv.at).toISOString().slice(0, 10));
      if (W[W.length - 1][0] < cur) W.push([cur, lv.price, lv.price, lv.price, lv.price]);
      else W[W.length - 1][4] = lv.price;
    }
    var t = W.map(function (b) { return ms(b[0]); });
    var cl = W.map(function (b) { return +b[4]; });
    var sm = smaArr(cl, S.n);
    var f = Math.max(S.n, 200) - 1; // start where the chosen SMA (and the 200W) exists
    if (f >= W.length) f = W.length - 1;
    return { t: t, cl: cl, sm: sm, f: f };
  }

  // ---------------------------------------------------------------- live price (Kraken, then Coinbase Exchange, else cached close)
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
  function fetchLive(c) {
    var u = COINS[c].live;
    return ticker(u[0]).catch(function () { return ticker(u[1]); }).catch(function () { return null; });
  }

  // ---------------------------------------------------------------- layout + scales
  function layout(w, h, share) {
    var mob = !share && w < 720;
    var L = share ? 96 : (mob ? 46 : 72);
    return {
      W: w, H: h, share: share, mob: mob, L: L,
      R: w - (share ? 56 : (mob ? 10 : 24)),
      T: share ? 132 : (mob ? 46 : 70),
      B: h - (share ? 120 : (mob ? 58 : 76)),
      fs: share ? 17.5 : (mob ? 11 : 14),
      lw: share ? 2.25 : (mob ? 1.75 : 2.25),
      smaw: share ? 1.5 : 1.25,
    };
  }
  function scales(G, D) {
    var f = D.f, n = D.t.length - 1;
    var t0 = D.t[f] - 3 * WEEK;
    var lastEnd = D.t[n] + WEEK;
    var t1 = lastEnd + (lastEnd - t0) * 0.035;
    var lo = Infinity, hi = -Infinity;
    for (var i = f; i <= n; i++) {
      var c = D.cl[i], s = D.sm[i];
      lo = Math.min(lo, c); hi = Math.max(hi, c);
      if (s) { lo = Math.min(lo, s); hi = Math.max(hi, s * S.mult); }
    }
    var l0 = Math.log10(lo), l1 = Math.log10(hi), pad = (l1 - l0) * 0.06;
    l0 -= pad; l1 += pad;
    G.t0 = t0; G.t1 = t1; G.l0 = l0; G.l1 = l1;
    G.X = function (t) { return G.L + (t - t0) / (t1 - t0) * (G.R - G.L); };
    G.Y = function (p) { return G.T + (l1 - Math.log10(p)) / (l1 - l0) * (G.B - G.T); };
    G.iX = function (x) { return t0 + (x - G.L) / (G.R - G.L) * (t1 - t0); };
    G.iY = function (y) { return Math.pow(10, l1 - (y - G.T) / (G.B - G.T) * (l1 - l0)); };
    return G;
  }

  // Colour runs of the close line, split exactly where the ratio crosses 1 and N.
  function colorOf(r) { return r <= 1 ? CYAN : (r >= S.mult ? ORANGE : WHITE); }
  function buildRuns(G, D) {
    var runs = [], cur = null, segs = [];
    for (var i = D.f; i < D.t.length - 1; i++) {
      if (!D.sm[i] || !D.sm[i + 1]) continue;
      var ra = D.cl[i] / D.sm[i], rb = D.cl[i + 1] / D.sm[i + 1];
      var xa = G.X(D.t[i] + WEEK / 2), xb = G.X(D.t[i + 1] + WEEK / 2);
      var ya = G.Y(D.cl[i]), yb = G.Y(D.cl[i + 1]);
      var la = Math.log(ra), lb = Math.log(rb), fr = [0];
      [1, S.mult].forEach(function (k) { if ((ra - k) * (rb - k) < 0) fr.push((Math.log(k) - la) / (lb - la)); });
      fr.push(1);
      fr.sort(function (p, q) { return p - q; });
      for (var j = 0; j < fr.length - 1; j++) {
        var u0 = fr[j], u1 = fr[j + 1];
        if (!(u1 > u0)) continue;
        var col = colorOf(Math.exp(la + (u0 + u1) / 2 * (lb - la)));
        var r0 = Math.exp(la + u0 * (lb - la)), r1 = Math.exp(la + u1 * (lb - la));
        segs.push({ c: col, r0: r0, r1: r1 });
        var x0 = xa + (xb - xa) * u0, y0 = ya + (yb - ya) * u0, x1 = xa + (xb - xa) * u1, y1 = ya + (yb - ya) * u1;
        if (cur && cur.c === col) cur.p.push(x1, y1);
        else { cur = { c: col, p: [x0, y0, x1, y1] }; runs.push(cur); }
      }
    }
    return { runs: runs, segs: segs };
  }

  function usdTick(v) {
    var s = function (x) { return String(+x.toPrecision(3)); };
    if (v >= 1e9) return "$" + s(v / 1e9) + "B";
    if (v >= 1e6) return "$" + s(v / 1e6) + "M";
    if (v >= 1e3) return "$" + s(v / 1e3) + "k";
    return "$" + s(v);
  }

  // ---------------------------------------------------------------- render
  function draw(x, G, D, opts) {
    var F = function (wt, z) { x.font = wt + " " + z + "px " + FONT; };
    var Tx = function (s, X, Y, col, al) { x.fillStyle = col; x.textAlign = al || "left"; x.fillText(s, X, Y); };
    x.fillStyle = BG; x.fillRect(0, 0, G.W, G.H);
    x.textBaseline = "alphabetic";
    var smaL = SMAS[S.n], multL = String(S.mult) + "x";
    // Title + lockup (share: site name, then pfp + handle, as chart.js does).
    var tt = G.share ? 36 : (G.mob ? 18 : 24), ty = G.share ? 82 : (G.mob ? 28 : 42);
    F(600, tt); Tx(COINS[S.coin].name, G.share ? 56 : G.L - (G.mob ? 36 : 48), ty, INK);
    var tw = x.measureText(COINS[S.coin].name).width;
    F(500, G.share ? 18 : (G.mob ? 11 : 14));
    Tx("Weekly", (G.share ? 56 : G.L - (G.mob ? 36 : 48)) + tw + (G.share ? 14 : 8), ty, WMC);
    var wmX = G.share ? G.W - 56 : G.R;
    if (G.share) {
      var wmY = ty - Math.round((36 - 20) * 0.75);
      F(500, 20); Tx("surfcharts.github.io", wmX, wmY, INK, "right");
      F(500, 13); Tx("@_CryptoSurf", wmX, wmY + 26, WMC, "right");
      if (PFP.complete && PFP.naturalWidth) {
        var hw = x.measureText("@_CryptoSurf").width, cy = wmY + 26 - 13 * 0.36, pd = 22;
        var px0 = wmX - hw - 7 - pd;
        x.save(); x.beginPath(); x.arc(px0 + pd / 2, cy, pd / 2, 0, Math.PI * 2); x.clip();
        x.drawImage(PFP, px0, cy - pd / 2, pd, pd); x.restore();
      }
    } else {
      F(500, G.mob ? 11 : 14); Tx("@_CryptoSurf", wmX, ty, WMC, "right");
    }

    // Price grid (log, 1/2/5 steps thinned to fit).
    F(400, G.fs);
    var minPx = G.mob ? 22 : 30, cand = [];
    for (var e = -8; e <= 13; e++) [1, 2, 5].forEach(function (m) { cand.push(+(m * Math.pow(10, e)).toPrecision(3)); });
    var inR = cand.filter(function (v) { var y = G.Y(v); return y >= G.T && y <= G.B; });
    var ticks = inR, last = null;
    if (inR.length > 1 && Math.abs(G.Y(inR[0]) - G.Y(inR[1])) < minPx) ticks = inR.filter(function (v) { return v.toExponential().charAt(0) === "1"; });
    ticks = ticks.filter(function (v) { var y = G.Y(v); if (last != null && Math.abs(last - y) < minPx) return false; last = y; return true; });
    x.strokeStyle = GRID; x.lineWidth = 1;
    ticks.forEach(function (v) {
      var y = Math.round(G.Y(v)) + 0.5;
      x.beginPath(); x.moveTo(G.L, y); x.lineTo(G.R, y); x.stroke();
      Tx(usdTick(v), G.L - 8, y + G.fs * 0.35, AX, "right");
    });
    // Year labels.
    var spanY = (G.t1 - G.t0) / (365.25 * DAY), need = x.measureText("2026").width + 20;
    var step = [1, 2, 4, 5, 10].filter(function (s) { return (G.R - G.L) / spanY * s >= need; })[0] || 10;
    for (var yy = new Date(G.t0).getUTCFullYear(); yy <= new Date(G.t1).getUTCFullYear(); yy++) {
      if (yy % step) continue;
      var xx = G.X(Date.UTC(yy, 0, 1)), w2 = x.measureText(String(yy)).width / 2;
      if (xx - w2 < G.L || xx + w2 > G.R) continue;
      Tx(String(yy), xx, G.B + G.fs + 10, AX, "center");
    }

    x.save();
    x.beginPath(); x.rect(G.L, G.T, G.R - G.L, G.B - G.T); x.clip();
    // SMA (solid) and N x SMA (dashed).
    var pts = [];
    for (var i = D.f; i < D.t.length; i++) if (D.sm[i]) pts.push([G.X(D.t[i] + WEEK / 2), D.sm[i]]);
    x.lineWidth = G.smaw; x.strokeStyle = SMA_C; x.lineJoin = "round";
    x.beginPath(); pts.forEach(function (p, k) { k ? x.lineTo(p[0], G.Y(p[1])) : x.moveTo(p[0], G.Y(p[1])); }); x.stroke();
    x.setLineDash(G.share || !G.mob ? [6, 5] : [4, 4]);
    x.beginPath(); pts.forEach(function (p, k) { var y = G.Y(p[1] * S.mult); k ? x.lineTo(p[0], y) : x.moveTo(p[0], y); }); x.stroke();
    x.setLineDash([]);
    // Close line.
    var R = buildRuns(G, D);
    x.lineWidth = G.lw; x.lineCap = "butt";
    R.runs.forEach(function (rn) {
      x.beginPath(); x.moveTo(rn.p[0], rn.p[1]);
      for (var k = 2; k < rn.p.length; k += 2) x.lineTo(rn.p[k], rn.p[k + 1]);
      x.strokeStyle = rn.c; x.stroke();
    });
    // Drawings.
    x.lineWidth = G.share ? 2 : (G.mob ? 1.75 : 2); x.strokeStyle = DRAW_C; x.lineCap = "round";
    S.drawings.forEach(function (d) {
      x.beginPath();
      if (d.type === "h") { var y = G.Y(d.p); x.moveTo(G.L, y); x.lineTo(G.R, y); }
      else { x.moveTo(G.X(d.a.t), G.Y(d.a.p)); x.lineTo(G.X(d.b.t), G.Y(d.b.p)); }
      x.stroke();
    });
    if (opts.ui) {
      var hs = handles();
      hs.forEach(function (h) {
        x.beginPath(); x.arc(h.x, h.y, G.mob ? 7 : 6, 0, Math.PI * 2);
        x.fillStyle = HANDLE_FILL; x.fill(); x.lineWidth = 2; x.strokeStyle = INK; x.stroke();
      });
      if (S.pending) {
        x.beginPath(); x.arc(G.X(S.pending.t), G.Y(S.pending.p), G.mob ? 7 : 6, 0, Math.PI * 2);
        x.fillStyle = INK; x.fill();
      }
    }
    x.restore();

    // Legend: only the two coloured items.
    var items = [{ s: "\u2264 " + smaL, c: CYAN }, { s: "\u2265 " + multL + " " + smaL, c: ORANGE }];
    var ks = G.share ? 15 : (G.mob ? 11.5 : 14), gap = G.share ? 40 : (G.mob ? 22 : 32);
    F(700, ks);
    var wd = items.map(function (it) { return x.measureText(it.s).width; });
    var tot = wd[0] + wd[1] + gap, lx = (G.L + G.R) / 2 - tot / 2;
    var ly = G.B + G.fs + 10 + (G.share ? 50 : (G.mob ? 26 : 34));
    items.forEach(function (it, k) { Tx(it.s, lx, ly, it.c); lx += wd[k] + gap; });
    return R;
  }

  // ---------------------------------------------------------------- on-screen
  function size() {
    var w = cv.parentNode.clientWidth;
    var h = w < 720 ? Math.min(Math.round(w * 0.95), 440) : Math.min(Math.round(w * 0.56), 660);
    var dpr = window.devicePixelRatio || 1;
    cv.style.height = h + "px";
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    return { w: w, h: h, dpr: dpr };
  }
  var SZ = null, LASTRUNS = null;
  function render() {
    var D = series();
    if (!D) return;
    if (!SZ) SZ = size();
    ctx.setTransform(SZ.dpr, 0, 0, SZ.dpr, 0, 0);
    GEO = scales(layout(SZ.w, SZ.h, false), D);
    LASTRUNS = draw(ctx, GEO, D, { ui: true });
    syncUi();
  }
  function syncUi() {
    var del = document.getElementById("b-del"), un = document.getElementById("b-undo"), cl = document.getElementById("b-clear");
    del.disabled = !S.sel;
    un.disabled = !(UNDO[S.coin] && UNDO[S.coin].length);
    cl.disabled = !S.drawings.length;
    document.getElementById("mult-val").textContent = S.mult + "x";
    document.getElementById("mult-dn").disabled = S.mult <= 1.5;
    document.getElementById("mult-up").disabled = S.mult >= 5;
    [["g-coin", "coin", S.coin], ["g-sma", "sma", String(S.n)], ["g-tool", "tool", S.tool]].forEach(function (g) {
      document.querySelectorAll("#" + g[0] + " [data-" + g[1] + "]").forEach(function (b) {
        b.setAttribute("aria-checked", b.getAttribute("data-" + g[1]) === g[2] ? "true" : "false");
      });
    });
    cv.style.cursor = S.tool === "select" ? "default" : "crosshair";
  }
  function selected() { for (var i = 0; i < S.drawings.length; i++) if (S.drawings[i].id === S.sel) return S.drawings[i]; return null; }
  function handles() {
    var d = selected();
    if (!d || !GEO) return [];
    if (d.type === "h") return [{ k: "body", x: (GEO.L + GEO.R) / 2, y: GEO.Y(d.p) }];
    return [{ k: "a", x: GEO.X(d.a.t), y: GEO.Y(d.a.p) }, { k: "b", x: GEO.X(d.b.t), y: GEO.Y(d.b.p) }];
  }
  function distSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    var u = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    return Math.hypot(px - (ax + u * dx), py - (ay + u * dy));
  }
  var HIT = 24;
  function hitTest(px, py) {
    var hs = handles();
    for (var i = 0; i < hs.length; i++) if (Math.hypot(px - hs[i].x, py - hs[i].y) <= HIT) return { id: S.sel, k: hs[i].k };
    var best = null, bd = HIT;
    S.drawings.forEach(function (d) {
      var dd = d.type === "h" ? Math.abs(py - GEO.Y(d.p))
        : distSeg(px, py, GEO.X(d.a.t), GEO.Y(d.a.p), GEO.X(d.b.t), GEO.Y(d.b.p));
      if (dd <= bd) { bd = dd; best = { id: d.id, k: "body" }; }
    });
    return best;
  }
  function pos(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function clampY(y) { return Math.max(GEO.T, Math.min(GEO.B, y)); }
  function clampX(x) { return Math.max(GEO.L, Math.min(GEO.R, x)); }

  var drag = null, down = null;
  cv.addEventListener("pointerdown", function (e) {
    if (!GEO) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (er) {}
    var p = pos(e);
    down = { x: p.x, y: p.y, id: e.pointerId };
    if (S.tool !== "select") return;
    var h = hitTest(p.x, p.y);
    if (!h) { S.sel = null; drag = null; render(); return; }
    S.sel = h.id;
    var d = selected();
    drag = { k: h.k, x0: p.x, y0: p.y, orig: JSON.parse(JSON.stringify(d)), moved: false };
    render();
  });
  cv.addEventListener("pointermove", function (e) {
    if (!drag || !down || e.pointerId !== down.id) return;
    e.preventDefault();
    var p = pos(e);
    if (!drag.moved && Math.hypot(p.x - drag.x0, p.y - drag.y0) < 3) return;
    if (!drag.moved) { pushUndo(); drag.moved = true; }
    var d = selected(), o = drag.orig;
    if (d.type === "h") d.p = GEO.iY(clampY(p.y));
    else if (drag.k === "a" || drag.k === "b") d[drag.k] = { t: GEO.iX(clampX(p.x)), p: GEO.iY(clampY(p.y)) };
    else {
      var dt = GEO.iX(p.x) - GEO.iX(drag.x0), dl = Math.log10(GEO.iY(p.y)) - Math.log10(GEO.iY(drag.y0));
      d.a = { t: o.a.t + dt, p: Math.pow(10, Math.log10(o.a.p) + dl) };
      d.b = { t: o.b.t + dt, p: Math.pow(10, Math.log10(o.b.p) + dl) };
    }
    render();
  });
  function up(e) {
    if (!down || e.pointerId !== down.id) return;
    var p = pos(e), tap = Math.hypot(p.x - down.x, p.y - down.y) < 10;
    down = null;
    if (drag) { if (drag.moved) save(); drag = null; render(); return; }
    if (!tap || e.type === "pointercancel") return;
    if (p.x < GEO.L || p.x > GEO.R || p.y < GEO.T || p.y > GEO.B) return;
    var pt = { t: GEO.iX(p.x), p: GEO.iY(p.y) };
    if (S.tool === "h") {
      pushUndo();
      var d = { id: uid(), type: "h", p: pt.p };
      S.drawings.push(d); S.sel = d.id; S.tool = "select"; save();
    } else if (S.tool === "t") {
      if (!S.pending) S.pending = pt;
      else {
        pushUndo();
        var d2 = { id: uid(), type: "t", a: S.pending, b: pt };
        S.drawings.push(d2); S.sel = d2.id; S.pending = null; S.tool = "select"; save();
      }
    }
    render();
  }
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);

  // ---------------------------------------------------------------- controls
  function onGroup(id, attr, fn) {
    document.getElementById(id).addEventListener("click", function (e) {
      var b = e.target.closest("[data-" + attr + "]");
      if (b) fn(b.getAttribute("data-" + attr));
    });
  }
  onGroup("g-coin", "coin", function (c) { setCoin(c); });
  onGroup("g-sma", "sma", function (n) { S.n = +n; render(); });
  onGroup("g-tool", "tool", function (t) { S.tool = t; S.pending = null; if (t !== "select") S.sel = null; render(); });
  document.getElementById("mult-dn").addEventListener("click", function () { S.mult = Math.max(1.5, S.mult - 0.25); render(); });
  document.getElementById("mult-up").addEventListener("click", function () { S.mult = Math.min(5, S.mult + 0.25); render(); });
  document.getElementById("b-del").addEventListener("click", function () {
    if (!S.sel) return;
    pushUndo();
    S.drawings = S.drawings.filter(function (d) { return d.id !== S.sel; });
    S.sel = null; save(); render();
  });
  document.getElementById("b-undo").addEventListener("click", function () {
    var st = UNDO[S.coin];
    if (!st || !st.length) return;
    S.drawings = JSON.parse(st.pop()); S.sel = null; S.pending = null; save(); render();
  });
  document.getElementById("b-clear").addEventListener("click", function () {
    if (!S.drawings.length) return;
    pushUndo(); S.drawings = []; S.sel = null; S.pending = null; save(); render();
  });
  document.getElementById("b-share").addEventListener("click", function () { downloadPng(); });

  function setCoin(c) {
    if (!COINS[c]) return;
    S.coin = c; S.sel = null; S.pending = null; S.drawings = load(c);
    syncUi();
    if (RAW[c]) { render(); return; }
    fetch(COINS[c].data, { cache: "no-cache" }).then(function (r) { return r.json(); }).then(function (j) {
      RAW[c] = j;
      if (S.coin === c) render();
      fetchLive(c).then(function (lv) { if (lv) { LIVE[c] = lv; if (S.coin === c) render(); } });
    });
  }

  // ---------------------------------------------------------------- share
  function shareCanvas() {
    var D = series();
    var off = document.createElement("canvas");
    off.width = SHARE_W * SHARE_D; off.height = SHARE_H * SHARE_D;
    var x = off.getContext("2d");
    x.scale(SHARE_D, SHARE_D);
    draw(x, scales(layout(SHARE_W, SHARE_H, true), D), D, { ui: false });
    return off;
  }
  function downloadPng() {
    var out = shareCanvas();
    var name = S.coin + "-" + SMAS[S.n].toLowerCase() + "-" + S.mult + "x-draw.png";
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
  window.addEventListener("resize", function () {
    clearTimeout(rt);
    rt = setTimeout(function () { SZ = null; render(); }, 100);
  });

  // QA hook (read-only helpers used by the test script).
  window.SurfDraw = {
    state: function () { return { coin: S.coin, n: S.n, mult: S.mult, tool: S.tool, sel: S.sel, drawings: JSON.parse(JSON.stringify(S.drawings)) }; },
    geo: function () { return GEO && { L: GEO.L, R: GEO.R, T: GEO.T, B: GEO.B }; },
    toScreen: function (t, p) { return { x: GEO.X(t), y: GEO.Y(p) }; },
    segments: function () { return LASTRUNS ? LASTRUNS.segs : []; },
    shareDataUrl: function () { return shareCanvas().toDataURL("image/png"); },
    ready: function () { return !!(RAW[S.coin] && GEO); },
  };

  setCoin("btc");
})();
