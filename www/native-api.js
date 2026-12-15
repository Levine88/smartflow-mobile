/* SmartFlow Mobile — lớp dữ liệu trên thiết bị (không cần server PC).
 *
 * - Gọi trực tiếp nguồn công khai: SSI iBoard (VN), Yahoo Finance + TradingView (US),
 *   Wikipedia/Wikimedia Commons (hồ sơ + ảnh sản phẩm).
 * - Trên iOS/Android dùng CapacitorHttp (native) để bỏ qua CORS.
 * - Chặn window.fetch cho các đường dẫn /api/* và trả dữ liệu tự dựng, nên giao diện
 *   web hiện tại chạy nguyên vẹn.
 * - Nếu người dùng cấu hình localStorage.sf_server thì chuyển sang dùng server đó.
 */
(function () {
  "use strict";

  var MARKET = (document.documentElement.getAttribute("data-market") ||
    (location.pathname.indexOf("/us") >= 0 ? "us" : "vn")).toLowerCase();
  // Mặc định theo giao diện sáng/tối của iOS (nếu người dùng chưa tự chọn)
  try {
    if (!localStorage.getItem("sf_theme")) {
      var prefersDark = !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      localStorage.setItem("sf_theme", prefersDark ? "dark" : "light");
    }
  } catch (e) {}
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
  var cache = {};
  var LS_PREFIX = "sfc:";
  var origFetch = window.fetch ? window.fetch.bind(window) : null;

  // Cache RAM + localStorage (bền qua khởi động lại)
  function cGet(k, ttl) {
    var e = cache[k];
    if (e && Date.now() - e.t < ttl) return e.v;
    try {
      var raw = localStorage.getItem(LS_PREFIX + k);
      if (raw) {
        var r = JSON.parse(raw);
        if (r && Date.now() - r.t < ttl) { cache[k] = r; return r.v; }
      }
    } catch (e2) {}
    return null;
  }
  function cGetAny(k) {
    var e = cache[k];
    if (e) return e.v;
    try {
      var raw = localStorage.getItem(LS_PREFIX + k);
      if (raw) { var r = JSON.parse(raw); cache[k] = r; return r.v; }
    } catch (e2) {}
    return null;
  }
  function cSet(k, v) {
    var rec = { t: Date.now(), v: v };
    cache[k] = rec;
    try {
      localStorage.setItem(LS_PREFIX + k, JSON.stringify(rec));
    } catch (e) {
      // Hết quota: xoá bớt cache cũ rồi thử lại
      try {
        var keys = [];
        for (var i = 0; i < localStorage.length; i++) {
          var key = localStorage.key(i);
          if (key && key.indexOf(LS_PREFIX) === 0) keys.push(key);
        }
        keys.slice(0, Math.max(1, Math.floor(keys.length / 3))).forEach(function (kk) { localStorage.removeItem(kk); });
        localStorage.setItem(LS_PREFIX + k, JSON.stringify(rec));
      } catch (e3) {}
    }
    return v;
  }
  function num(v) { var x = parseFloat(v); return isFinite(x) ? x : null; }
  function rnd(v, d) { return v == null ? null : Math.round(v * Math.pow(10, d)) / Math.pow(10, d); }
  function fold(s) {
    s = String(s == null ? "" : s).toLowerCase();
    try { s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); } catch (e) {}
    return s.replace(/đ/g, "d");
  }
  function isoNow() { return new Date().toISOString().slice(0, 19); }

  var _httpPlugin = null, _httpTried = false;
  function capHttp() {
    if (_httpTried) return _httpPlugin;
    _httpTried = true;
    var Cap = window.Capacitor;
    if (!Cap) return null;
    try {
      if (Cap.Plugins && Cap.Plugins.CapacitorHttp) { _httpPlugin = Cap.Plugins.CapacitorHttp; }
      else if (typeof Cap.registerPlugin === "function") { _httpPlugin = Cap.registerPlugin("CapacitorHttp"); }
    } catch (e) { _httpPlugin = null; }
    try { window.SF_HTTP_MODE = _httpPlugin ? "native" : "fetch"; } catch (e) {}
    return _httpPlugin;
  }

  async function req(url, opts) {
    opts = opts || {};
    var headers = Object.assign({ "User-Agent": UA, "Accept": "application/json, text/plain, */*" }, opts.headers || {});
    var payload = opts.data;
    if (payload != null && typeof payload === "object" && !(payload instanceof ArrayBuffer)) {
      payload = JSON.stringify(payload);
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
    }
    var cap = capHttp();
    var lastErr = null;
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        if (cap) {
          var r = await cap.request({
            url: url, method: opts.method || "GET", headers: headers, data: payload,
            responseType: opts.responseType || "json", connectTimeout: 25000, readTimeout: 25000
          });
          if (r.status === 429) { lastErr = new Error("HTTP 429"); await new Promise(function (res) { setTimeout(res, 700); }); continue; }
          if (r.status >= 400) throw new Error("HTTP " + r.status + " " + url);
          return r.data;
        }
        var res = await origFetch(url, { method: opts.method || "GET", headers: headers, body: payload });
        if (res.status === 429) { lastErr = new Error("HTTP 429"); await new Promise(function (rr) { setTimeout(rr, 700); }); continue; }
        if (!res.ok) throw new Error("HTTP " + res.status + " " + url);
        return opts.responseType === "text" ? res.text() : res.json();
      } catch (e) {
        lastErr = e;
        if (attempt === 0) { await new Promise(function (rr) { setTimeout(rr, 500); }); continue; }
        throw e;
      }
    }
    throw lastErr || new Error("request failed");
  }

  // ============================================================ CHỈ BÁO
  function sma(a, n) {
    var out = [], s = 0, q = [];
    for (var i = 0; i < a.length; i++) {
      var v = a[i];
      if (v == null || !isFinite(v)) { out.push(null); continue; }
      q.push(v); s += v;
      if (q.length > n) s -= q.shift();
      out.push(q.length === n ? s / n : null);
    }
    return out;
  }
  function ema(a, n) {
    var out = [], k = 2 / (n + 1), prev = null;
    for (var i = 0; i < a.length; i++) {
      var v = a[i];
      if (v == null || !isFinite(v)) { out.push(prev); continue; }
      prev = prev == null ? v : v * k + prev * (1 - k);
      out.push(prev);
    }
    return out;
  }
  function rsi(a, n) {
    var out = [], g = 0, l = 0, prev = null, cnt = 0;
    for (var i = 0; i < a.length; i++) {
      if (a[i] == null || !isFinite(a[i])) { out.push(null); continue; }
      if (prev != null) {
        var ch = a[i] - prev;
        var up = ch > 0 ? ch : 0, dn = ch < 0 ? -ch : 0;
        if (cnt < n) { g += up; l += dn; cnt++; if (cnt === n) { g /= n; l /= n; } }
        else { g = (g * (n - 1) + up) / n; l = (l * (n - 1) + dn) / n; }
      }
      prev = a[i];
      out.push(cnt < n ? null : (l === 0 ? 100 : 100 - 100 / (1 + g / l)));
    }
    return out;
  }
  function macd(a) {
    var e12 = ema(a, 12), e26 = ema(a, 26), line = [];
    for (var i = 0; i < a.length; i++) line.push(e12[i] != null && e26[i] != null ? e12[i] - e26[i] : null);
    var sig = ema(line, 9), hist = [];
    for (var j = 0; j < line.length; j++) hist.push(line[j] != null && sig[j] != null ? line[j] - sig[j] : null);
    return [line, sig, hist];
  }
  function boll(a, n, k) {
    var mid = sma(a, n), up = [], lo = [];
    for (var i = 0; i < a.length; i++) {
      if (mid[i] == null) { up.push(null); lo.push(null); continue; }
      var s = 0;
      for (var j = i - n + 1; j <= i; j++) s += Math.pow(a[j] - mid[i], 2);
      var sd = Math.sqrt(s / n);
      up.push(mid[i] + k * sd); lo.push(mid[i] - k * sd);
    }
    return [lo, mid, up];
  }
  function atr(h, l, c, n) {
    var tr = [], out = [];
    for (var i = 0; i < c.length; i++) {
      if (c[i] == null || h[i] == null || l[i] == null) { tr.push(null); continue; }
      var p = i > 0 ? c[i - 1] : c[i];
      tr.push(Math.max(h[i] - l[i], Math.abs(h[i] - p), Math.abs(l[i] - p)));
    }
    var q = [], s = 0;
    for (var j = 0; j < tr.length; j++) {
      if (tr[j] == null) { out.push(null); continue; }
      q.push(tr[j]); s += tr[j];
      if (q.length > n) s -= q.shift();
      out.push(q.length === n ? s / n : null);
    }
    return out;
  }
  function vwap(h, l, c, v) {
    var pv = 0, vv = 0, out = [];
    for (var i = 0; i < c.length; i++) {
      if (c[i] == null) { out.push(null); continue; }
      var tp = (h[i] + l[i] + c[i]) / 3;
      pv += tp * (v[i] || 0); vv += (v[i] || 0);
      out.push(vv ? pv / vv : null);
    }
    return out;
  }
  function indicators(o, h, l, c, v) {
    var bb = boll(c, 20, 2), m = macd(c);
    return {
      ma20: sma(c, 20), ma50: sma(c, 50), ma200: sma(c, 200),
      ema9: ema(c, 9), ema21: ema(c, 21),
      bb_lo: bb[0], bb_mid: bb[1], bb_up: bb[2],
      rsi: rsi(c, 14), macd: m[0], signal: m[1], hist: m[2],
      atr: atr(h, l, c, 14), vwap: vwap(h, l, c, v)
    };
  }
  function lastVal(a) { if (!a) return null; for (var i = a.length - 1; i >= 0; i--) if (a[i] != null) return a[i]; return null; }

  // ============================================================ VN — SSI
  var VN_SECTOR_GROUPS = {
    VNFIN: "Tài chính", VNFINSELECT: "Tài chính", VNFINLEAD: "Tài chính", HNXFinancialsIndex: "Tài chính",
    VNIND: "Công nghiệp", HNXManufacturingIndex: "Công nghiệp", HNXConstructionIndex: "Xây dựng",
    VNMAT: "Nguyên vật liệu", VNREAL: "Bất động sản", VNCOND: "Tiêu dùng không thiết yếu",
    VNCONS: "Tiêu dùng thiết yếu", VNUTI: "Tiện ích", VNENE: "Năng lượng", VNHEAL: "Y tế",
    VNIT: "Công nghệ", VNSI: "Dịch vụ"
  };
  var VN_PRIORITY = ["VNFIN", "VNFINSELECT", "VNFINLEAD", "HNXFinancialsIndex", "VNREAL", "VNMAT", "VNENE",
    "VNUTI", "VNIT", "VNHEAL", "VNIND", "HNXManufacturingIndex", "HNXConstructionIndex", "VNCONS", "VNCOND", "VNSI"];
  var VN_KEYWORDS = [
    ["Tài chính", ["ngan hang", "chung khoan", "bao hiem", "quy dau tu", "tai chinh", "tin dung", "quan ly quy"]],
    ["Bất động sản", ["bat dong san", "dia oc", "khu cong nghiep", "khu do thi", "cao oc", "phat trien nha", "dau tu xay dung"]],
    ["Nguyên vật liệu", ["thep", "xi mang", "nhua", "hoa chat", "phan bon", "cao su", "khoang san", "nhom", "dong", "sat", "vat lieu", "son", "go", "giay", "bao bi"]],
    ["Năng lượng", ["dau khi", "xang dau", "gas", "nang luong", "than", "loc dau", "khi dot"]],
    ["Tiện ích", ["dien luc", "dien", "cap nuoc", "nuoc sach", "moi truong"]],
    ["Y tế", ["duoc", "y te", "benh vien", "suc khoe", "duoc pham", "sinh pham", "vaccine"]],
    ["Công nghệ", ["cong nghe", "phan mem", "vien thong", "truyen thong", "tin hoc", "internet", "du lieu", "ban dan", "dien tu"]],
    ["Vận tải", ["van tai", "logistics", "cang", "hang khong", "duong bien", "duong sat", "taxi", "giao nhan"]],
    ["Xây dựng", ["xay dung", "cau duong", "ha tang", "kien truc", "thi cong", "cong trinh"]],
    ["Công nghiệp", ["san xuat", "co khi", "may moc", "thiet bi", "cong nghiep", "o to", "xe may", "dong tau"]],
    ["Tiêu dùng không thiết yếu", ["ban le", "thuong mai", "sieu thi", "may mac", "det may", "da giay", "noi that", "the thao", "du lich", "khach san", "nha hang", "thoi trang", "my pham", "trang suc"]],
    ["Tiêu dùng thiết yếu", ["thuc pham", "sua", "bia", "ruou", "nuoc giai khat", "banh", "keo", "ca phe", "che", "thuy san", "nong nghiep", "chan nuoi", "gao", "duong", "dau an", "gia vi", "thuoc la", "rau"]]
  ];
  function vnClassify(name, groups) {
    groups = groups || [];
    for (var i = 0; i < VN_PRIORITY.length; i++) if (groups.indexOf(VN_PRIORITY[i]) >= 0 && VN_SECTOR_GROUPS[VN_PRIORITY[i]]) return VN_SECTOR_GROUPS[VN_PRIORITY[i]];
    var f = fold(name);
    for (var s = 0; s < VN_KEYWORDS.length; s++) {
      var ws = VN_KEYWORDS[s][1];
      for (var w = 0; w < ws.length; w++) if (f.indexOf(ws[w]) >= 0) return VN_KEYWORDS[s][0];
    }
    return "Khác";
  }
  var VN_SSI = "https://iboard-query.ssi.com.vn";
  var VN_HIST = "https://iboard-api.ssi.com.vn/statistics/charts/history";
  var VN_INDEX = { VNINDEX: 1, HNXINDEX: 1, VN30: 1, HNX30: 1 };

  async function vnUniverse(force) {
    var hit = cache.vnuni;
    if (!force && hit && Date.now() - hit.t < 30000) return hit.v;
    var d;
    try { d = await req(VN_SSI + "/stock"); }
    catch (e) { var st = cGetAny("vnuni"); if (st) return st; throw e; }
    var arr = (d && d.data) || [];
    var keep = {};
    for (var i = 0; i < arr.length; i++) {
      var x = arr[i];
      if (x.stockType !== "s") continue;
      var ex = String(x.exchange || "").toLowerCase();
      if (ex !== "hose" && ex !== "hnx" && ex !== "upcom") continue;
      var sym = String(x.stockSymbol || "").toUpperCase();
      if (!sym) continue;
      var cur = keep[sym];
      if (!cur || (!cur.matchedPrice && x.matchedPrice)) keep[sym] = x;
    }
    var rows = Object.keys(keep).map(function (sym) {
      var x = keep[sym];
      var price = num(x.matchedPrice) || num(x.refPrice) || num(x.priorClosePrice) || 0;
      var ref = num(x.priorClosePrice) || num(x.refPrice) || price;
      var pct = num(x.priceChangePercent);
      if (pct == null) pct = ref ? (price / ref - 1) * 100 : 0;
      var chg = num(x.priceChange);
      if (chg == null) chg = price - ref;
      var vol = num(x.nmTotalTradedQty) || 0;
      var shares = num(x.listedShare) || 0;
      var cap = shares * price || null;
      var groups = (x.indexGroups || []).map(String);
      var name = String(x.companyNameVi || x.companyNameEn || sym);
      var ceiling = num(x.ceiling), floor = num(x.floor);
      var status = ceiling && price >= ceiling ? "ceiling" : floor && price <= floor ? "floor" : pct > 0 ? "up" : pct < 0 ? "down" : "flat";
      return {
        symbol: sym, name: name, exchange: String(x.exchange || "").toUpperCase(),
        price: rnd(price, 2), ref: rnd(ref, 2), change: rnd(chg, 2), change_pct: rnd(pct / 100, 6),
        ceiling: rnd(ceiling, 2), floor: rnd(floor, 2), status: status,
        volume: Math.round(vol), value: price * vol, shares: Math.round(shares), market_cap: cap,
        live: price > 0, groups: groups, sector: vnClassify(name, groups),
        trading_date: String(x.tradingDate || ""),
        logo: "https://cdn.simplize.vn/simplizevn/logo/" + sym + ".jpeg",
        logo_slug: "", size: cap || (price * vol * 10 || 1)
      };
    });
    rows.sort(function (a, b) { return (b.market_cap || 0) - (a.market_cap || 0) || (b.value || 0) - (a.value || 0); });
    return cSet("vnuni", rows);
  }

  function vnSectors(rows) {
    var g = {};
    rows.forEach(function (r) {
      if (!r.price) return;
      var o = g[r.sector] || (g[r.sector] = { name: r.sector, count: 0, sum: 0, wsum: 0, w: 0, cap: 0, value: 0, items: [] });
      o.count++; var p = r.change_pct || 0, w = r.market_cap || r.value || 1;
      o.sum += p; o.wsum += p * w; o.w += w; o.cap += r.market_cap || 0; o.value += r.value || 0;
      o.items.push(r);
    });
    var out = Object.keys(g).map(function (k) {
      var o = g[k];
      o.change_pct = o.count ? o.sum / o.count : 0;
      o.wchange_pct = o.w ? o.wsum / o.w : 0;
      o.items.sort(function (a, b) { return (b.market_cap || 0) - (a.market_cap || 0); });
      o.top = o.items.slice(0, 6).map(function (r) { return { symbol: r.symbol, name: r.name, change_pct: r.change_pct }; });
      delete o.items; delete o.sum; delete o.wsum; delete o.w;
      return o;
    });
    var order = ["Tài chính", "Bất động sản", "Công nghiệp", "Xây dựng", "Nguyên vật liệu", "Năng lượng", "Tiện ích", "Công nghệ", "Tiêu dùng không thiết yếu", "Tiêu dùng thiết yếu", "Y tế", "Dịch vụ", "Khác"];
    out.sort(function (a, b) { return (order.indexOf(a.name) < 0 ? 99 : order.indexOf(a.name)) - (order.indexOf(b.name) < 0 ? 99 : order.indexOf(b.name)) || b.wchange_pct - a.wchange_pct; });
    return out;
  }

  function vnSession() {
    var now = new Date();
    // giờ VN = UTC+7
    var vn = new Date(now.getTime() + (7 * 60 + now.getTimezoneOffset()) * 60000);
    var wd = vn.getDay(), hm = vn.getHours() * 60 + vn.getMinutes();
    var phase = "closed", label = "Đóng cửa";
    if (wd === 0 || wd === 6) { phase = "closed"; label = "Cuối tuần"; }
    else if (hm < 540) { phase = "pre"; label = "Trước giờ"; }
    else if (hm < 690) { phase = "morning"; label = "Phiên sáng"; }
    else if (hm < 780) { phase = "lunch"; label = "Nghỉ trưa"; }
    else if (hm < 885) { phase = "afternoon"; label = "Phiên chiều"; }
    else if (hm < 900) { phase = "atc"; label = "ATC"; }
    return { phase: phase, label: label, now: vn.toISOString().slice(0, 19), date: vn.toISOString().slice(0, 10),
      time: ("0" + vn.getHours()).slice(-2) + ":" + ("0" + vn.getMinutes()).slice(-2), weekday: wd, open: phase === "morning" || phase === "afternoon" || phase === "atc" };
  }

  async function vnIndex(sym) {
    var key = "vnidx:" + sym, hit = cGet(key, 120000);
    if (hit) return hit;
    var now = Math.floor(Date.now() / 1000), start = now - 420 * 86400;
    var d;
    try { d = await req(VN_HIST + "?resolution=1D&symbol=" + encodeURIComponent(sym) + "&from=" + start + "&to=" + now); }
    catch (e) { var st = cGetAny(key); if (st) return st; throw e; }
    var c = (((d || {}).data || {}).c || []).filter(function (v) { return v != null; });
    if (!c.length) return null;
    var last = c[c.length - 1], prev = c.length > 1 ? c[c.length - 2] : last, win = c.slice(-252);
    return cSet(key, { symbol: sym, value: rnd(last, 2), change: rnd(last - prev, 2), change_pct: prev ? rnd(last / prev - 1, 6) : 0,
      spark: c.slice(-60).map(function (v) { return rnd(v, 2); }), high52: rnd(Math.max.apply(null, win), 2), low52: rnd(Math.min.apply(null, win), 2), updated: null });
  }

  async function vnHistory(sym, range, interval) {
    sym = String(sym).toUpperCase(); range = range || "1y"; interval = interval || "1d";
    var key = "vnhist:" + sym + ":" + range + ":" + interval, hit = cGet(key, interval === "1d" ? 240000 : 45000);
    if (hit) return hit;
    var now = Math.floor(Date.now() / 1000), res = "1D", days = 375;
    var intra = { "1m": [1, 7], "5m": [5, 14], "15m": [15, 30], "30m": [30, 14], "1h": [60, 10], "4h": [60, 10] };
    if (intra[interval]) { res = String(intra[interval][0]); days = intra[interval][1]; }
    else if (range === "5d") days = 10; else if (range === "1mo") days = 45; else if (range === "3mo") days = 100;
    else if (range === "6mo") days = 200; else if (range === "2y") days = 750; else if (range === "5y" || range === "all") days = 1850;
    var start = now - days * 86400;
    var d;
    try { d = await req(VN_HIST + "?resolution=" + res + "&symbol=" + encodeURIComponent(sym) + "&from=" + start + "&to=" + now); }
    catch (e) { var st = cGetAny(key); if (st) return st; throw e; }
    var data = (d || {}).data || {};
    var t = data.t || [], o = data.o || [], h = data.h || [], l = data.l || [], c = data.c || [], v = data.v || [];
    var n = Math.min(t.length, o.length, h.length, l.length, c.length);
    if (!n) return { symbol: sym, d: [], hm: [], t: [], o: [], h: [], l: [], c: [], v: [], ind: {}, interval: interval, range: range, count: 0, meta: { symbol: sym, name: sym, currency: "VND", source: "SSI iBoard" } };
    var isIdx = !!VN_INDEX[sym], scale = isIdx ? 1 : 1000;
    var O = [], H = [], L = [], C = [], V = [], D = [], HM = [], T = [];
    for (var i = 0; i < n; i++) {
      if (c[i] == null || c[i] <= 0) continue;
      O.push(rnd(o[i] * scale, 2)); H.push(rnd(h[i] * scale, 2)); L.push(rnd(l[i] * scale, 2)); C.push(rnd(c[i] * scale, 2));
      V.push(Math.round(v[i] || 0)); T.push(t[i]);
      var dt = new Date(t[i] * 1000);
      D.push(dt.getFullYear() + "-" + ("0" + (dt.getMonth() + 1)).slice(-2) + "-" + ("0" + dt.getDate()).slice(-2));
      HM.push(interval === "1d" ? "" : ("0" + dt.getHours()).slice(-2) + ":" + ("0" + dt.getMinutes()).slice(-2));
    }
    var row = (await vnUniverse()).filter(function (r) { return r.symbol === sym; })[0] || {};
    var payload = { symbol: sym, d: D, hm: HM, t: T, o: O, h: H, l: L, c: C, v: V,
      ind: indicators(O, H, L, C, V), interval: interval, range: range,
      meta: { symbol: sym, name: row.name || sym, exchange: row.exchange, currency: "VND", source: "SSI iBoard", scaled: !isIdx }, count: C.length };
    return cSet(key, payload);
  }

  async function vnOverview() {
    var rows = await vnUniverse();
    var live = rows.filter(function (r) { return r.price; });
    var adv = live.filter(function (r) { return (r.change_pct || 0) > 0; }).length;
    var dec = live.filter(function (r) { return (r.change_pct || 0) < 0; }).length;
    var idx = [];
    for (var i = 0; i < ["VNINDEX", "HNXINDEX", "VN30", "HNX30"].length; i++) {
      var s = ["VNINDEX", "HNXINDEX", "VN30", "HNX30"][i];
      try { var p = await vnIndex(s); if (p) { p.name = { VNINDEX: "VN-Index", HNXINDEX: "HNX-Index", VN30: "VN30", HNX30: "HNX30" }[s]; idx.push(p); } } catch (e) {}
    }
    var mv = rows.filter(function (r) { return r.price && r.volume > 0 && (r.value || 0) >= 3e9 && r.price >= 1000; });
    var up = mv.slice().sort(function (a, b) { return (b.change_pct || 0) - (a.change_pct || 0); }).slice(0, 10);
    var down = mv.slice().sort(function (a, b) { return (a.change_pct || 0) - (b.change_pct || 0); }).slice(0, 10);
    return { status: vnSession(), indices: idx,
      breadth: { advancers: adv, decliners: dec, unchanged: live.length - adv - dec, total: live.length, adv_ratio: rnd(adv / Math.max(dec, 1), 2), pct_up: rnd(adv / Math.max(live.length, 1) * 100, 1), avg_change: live.length ? live.reduce(function (s, r) { return s + (r.change_pct || 0); }, 0) / live.length : 0 },
      movers: { gainers: up, losers: down }, sectors: vnSectors(rows),
      total_value: rows.reduce(function (s, r) { return s + (r.value || 0); }, 0),
      total_cap: rows.reduce(function (s, r) { return s + (r.market_cap || 0); }, 0),
      universe: rows.length, updated: isoNow(), source: "SSI iBoard" };
  }

  async function vnStock(sym) {
    sym = String(sym).toUpperCase();
    var rows = await vnUniverse();
    var row = rows.filter(function (r) { return r.symbol === sym; })[0] || {};
    var q = {};
    try { var d = await req(VN_SSI + "/stock/" + encodeURIComponent(sym)); q = (d && d.data) || {}; } catch (e) {}
    var price = num(q.matchedPrice) || row.price || 0, ref = num(q.priorClosePrice) || row.ref || price;
    var pct = num(q.priceChangePercent); if (pct == null) pct = ref ? (price / ref - 1) * 100 : 0;
    var vol = num(q.nmTotalTradedQty) || row.volume || 0, shares = num(q.listedShare) || row.shares || 0;
    var hist = await vnHistory(sym, "1y", "1d").catch(function () { return { c: [], d: [], v: [] }; });
    var C = hist.c || [], D = hist.d || [], V = hist.v || [];
    var hi = C.length ? Math.max.apply(null, C.slice(-252)) : null, lo = C.length ? Math.min.apply(null, C.slice(-252)) : null;
    function ret(k) { return C.length > k && C[C.length - 1 - k] ? C[C.length - 1] / C[C.length - 1 - k] - 1 : null; }
    var ytd = null;
    if (C.length) { var y = String(new Date().getFullYear()); for (var i = 0; i < D.length; i++) { if (D[i].slice(0, 4) === y) { ytd = C[C.length - 1] / C[i] - 1; break; } } }
    var g = row.groups || [];
    var cl = num(q.ceiling), fl = num(q.floor);
    var status = cl && price >= cl ? "ceiling" : fl && price <= fl ? "floor" : pct > 0 ? "up" : pct < 0 ? "down" : "flat";
    return { symbol: sym, name: String(q.companyNameVi || row.name || sym), exchange: String(q.exchange || row.exchange || "").toUpperCase(),
      sector: row.sector || vnClassify(row.name, g), groups: g, price: rnd(price, 2), ref: rnd(ref, 2),
      change: rnd(num(q.priceChange) != null ? num(q.priceChange) : price - ref, 2), change_pct: rnd(pct / 100, 6), status: status,
      open: num(q.openPrice), high: num(q.highest), low: num(q.lowest), ceiling: cl, floor: fl,
      volume: Math.round(vol), value: price * vol, shares: Math.round(shares), market_cap: shares * price,
      live: !!q.matchedPrice, trading_date: String(q.tradingDate || row.trading_date || ""),
      foreign_buy_qty: Math.round(num(q.buyForeignQtty) || 0), foreign_sell_qty: Math.round(num(q.sellForeignQtty) || 0),
      foreign_net_qty: Math.round((num(q.buyForeignQtty) || 0) - (num(q.sellForeignQtty) || 0)),
      foreign_net_value: (num(q.buyForeignValue) || 0) - (num(q.sellForeignValue) || 0),
      high52: hi, low52: lo, avg_volume20: V.length ? Math.round(V.slice(-20).reduce(function (a, b) { return a + b; }, 0) / Math.min(20, V.length)) : null,
      ret1w: ret(5), ret1m: ret(21), ret3m: ret(63), ret_ytd: ytd, updated: isoNow() };
  }

  // ============================================================ US — Yahoo / TradingView
  function usSession() {
    var now = new Date();
    var et = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
    var wd = et.getDay(), hm = et.getHours() * 60 + et.getMinutes();
    var state = "closed", label = "Đóng cửa";
    if (wd === 0 || wd === 6) { state = "closed"; label = "Đóng cửa"; }
    else if (hm >= 570 && hm < 960) { state = "open"; label = "Đang giao dịch"; }
    else if (hm >= 240 && hm < 570) { state = "pre"; label = "Trước giờ mở cửa"; }
    else if (hm >= 960 && hm < 1200) { state = "after"; label = "Sau giờ đóng cửa"; }
    return { state: state, label: label, now_et: et.toISOString().slice(0, 19).replace("T", " "), is_holiday: false };
  }

  async function yahooChart(sym, range, interval) {
    range = range || "1y"; interval = interval || "1d";
    var key = "yf:" + sym + ":" + range + ":" + interval, hit = cGet(key, interval === "1d" ? 240000 : 60000);
    if (hit) return hit;
    var u = "https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(sym) +
      "?range=" + encodeURIComponent(range) + "&interval=" + encodeURIComponent(interval) + "&includePrePost=false&events=div%2Csplit";
    var d;
    try { d = await req(u); }
    catch (e) { var st = cGetAny(key); if (st) return st; throw e; }
    var r = d && d.chart && d.chart.result && d.chart.result[0];
    if (!r) return null;
    var ts = r.timestamp || [], q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {};
    return cSet(key, { ts: ts, o: q.open || [], h: q.high || [], l: q.low || [], c: q.close || [], v: q.volume || [], meta: r.meta || {} });
  }

  var TV_URL = "https://scanner.tradingview.com/america/scan";
  var TV_COLUMNS = ["name", "description", "close", "change", "premarket_change", "premarket_close",
    "postmarket_change", "postmarket_close", "volume", "market_cap_basic", "sector", "exchange", "type", "subtype"];
  async function usCompanies() {
    var hit = cGet("usco", 900000);
    if (hit) return hit;
    var body = { filter: [], options: { lang: "en" }, markets: ["america"], symbols: { query: { types: [] }, tickers: [] },
      columns: TV_COLUMNS, sort: { sortBy: "market_cap_basic", sortOrder: "desc" }, range: [0, 22000] };
    var d;
    try {
      d = await req(TV_URL, { method: "POST", data: body, headers: { "Content-Type": "application/json", Origin: "https://www.tradingview.com", Referer: "https://www.tradingview.com/" } });
    } catch (e) { var st = cGetAny("usco"); if (st) return st; throw e; }
    var rows = [];
    ((d && d.data) || []).forEach(function (item) {
      var a = item.d || [];
      if (a.length < 14 || (a[12] !== "stock" && a[12] !== "dr")) return;
      if (["NASDAQ", "NYSE", "AMEX", "CBOE"].indexOf(String(a[11] || "").toUpperCase()) < 0) return;
      if (a[12] === "stock" && a[13] !== "common") return;
      var sym = String(a[0] || "").trim().toUpperCase();
      if (!/^[A-Z]{1,5}([.\-][A-Z])?$/.test(sym)) return;
      rows.push({ s: sym.replace(".", "-"), n: String(a[1] || sym).slice(0, 140), e: String(a[11] || ""),
        sec: String(a[10] || ""), p: num(a[2]), c: num(a[3]) != null ? num(a[3]) : null,
        pre: num(a[4]), prepx: num(a[5]), post: num(a[6]), postpx: num(a[7]),
        v: num(a[8]) != null ? Math.round(num(a[8])) : null, mc: num(a[9]) != null ? Math.round(num(a[9])) : null, t: a[12] });
    });
    rows.sort(function (a, b) { return (b.mc || 0) - (a.mc || 0) || a.s.localeCompare(b.s); });
    return cSet("usco", rows);
  }

  async function usIndex(sym) {
    var hit = cGet("usidx:" + sym, 120000); if (hit) return hit;
    var ch = await yahooChart(sym, "1y", "1d"); if (!ch) return null;
    var C = ch.c.filter(function (v) { return v != null; });
    if (!C.length) return null;
    var last = C[C.length - 1], prev = C.length > 1 ? C[C.length - 2] : last;
    return cSet("usidx:" + sym, { symbol: sym, value: rnd(last, 2), change_pct: prev ? rnd(last / prev - 1, 6) : 0,
      spark: C.slice(-60).map(function (v) { return rnd(v, 2); }), high52: rnd(Math.max.apply(null, C.slice(-252)), 2), low52: rnd(Math.min.apply(null, C.slice(-252)), 2) });
  }

  function frameStats(ch) {
    if (!ch) return null;
    var C = ch.c, O = ch.o, H = ch.h, L = ch.l, V = ch.v;
    var last = lastVal(C), prev = null;
    for (var i = C.length - 2; i >= 0; i--) { if (C[i] != null) { prev = C[i]; break; } }
    var ma20 = lastVal(sma(C, 20)), ma50 = lastVal(sma(C, 50)), ma200 = lastVal(sma(C, 200)), rsiV = lastVal(rsi(C, 14));
    function ret(k) { var n = C.length; var p = C[n - 1 - k]; return (last != null && p) ? last / p - 1 : null; }
    var hi = null, lo = null, win = C.filter(function (v) { return v != null; }).slice(-252);
    if (win.length) { hi = Math.max.apply(null, win); lo = Math.min.apply(null, win); }
    var vol = V.filter(function (v) { return v != null; });
    var avgVol = vol.length ? vol.slice(-20).reduce(function (a, b) { return a + b; }, 0) / Math.min(20, vol.length) : null;
    return { price: last, change: last != null && prev != null ? last - prev : null, change_pct: last != null && prev ? last / prev - 1 : null,
      volume: vol.length ? Math.round(vol[vol.length - 1]) : null, avg_volume: avgVol ? Math.round(avgVol) : null,
      rel_volume: avgVol ? (vol[vol.length - 1] / avgVol) : null,
      dollar_volume: last != null && vol.length ? last * vol[vol.length - 1] : null,
      r1w: ret(5), r1m: ret(21), r3m: ret(63), r6m: ret(126), r1y: ret(252),
      ma20: ma20, ma50: ma50, ma200: ma200, rsi14: rsiV,
      dist_ma50: last && ma50 ? last / ma50 - 1 : null, dist_ma200: last && ma200 ? last / ma200 - 1 : null,
      above_ma50: !!(last && ma50 && last > ma50), above_ma200: !!(last && ma200 && last > ma200),
      hi52: hi, lo52: lo };
  }

  async function usTicker(sym) {
    var ch = await yahooChart(sym, "2y", "1d");
    if (!ch) return null;
    var st = frameStats(ch) || {};
    var meta = ch.meta || {};
    var ts = ch.ts.map(function (t) { return t * 1000; });
    return { symbol: sym, name: meta.longName || meta.shortName || sym, price: st.price, change: st.change, change_pct: st.change_pct,
      stats: st, info: { shortName: meta.shortName, longName: meta.longName, quoteType: meta.instrumentType, exchange: meta.exchangeName, currency: meta.currency },
      chart: { t: ts, open: ch.o, high: ch.h, low: ch.l, close: ch.c, volume: ch.v } };
  }

  async function usHistory(sym, range, interval) {
    var ch = await yahooChart(sym, range || "1y", interval || "1d");
    if (!ch) return null;
    var isIntra = (interval || "1d") !== "1d";
    var D = [], HM = [], T = [], O = [], H = [], L = [], C = [], V = [];
    for (var i = 0; i < ch.ts.length; i++) {
      if (ch.c[i] == null) continue;
      var dt = new Date(ch.ts[i] * 1000);
      T.push(ch.ts[i]);
      D.push(dt.getFullYear() + "-" + ("0" + (dt.getMonth() + 1)).slice(-2) + "-" + ("0" + dt.getDate()).slice(-2));
      HM.push(isIntra ? ("0" + dt.getHours()).slice(-2) + ":" + ("0" + dt.getMinutes()).slice(-2) : "");
      O.push(ch.o[i]); H.push(ch.h[i]); L.push(ch.l[i]); C.push(ch.c[i]); V.push(ch.v[i] || 0);
    }
    return { symbol: sym, d: D, hm: HM, t: T, o: O, h: H, l: L, c: C, v: V,
      ind: indicators(O, H, L, C, V), interval: interval || "1d", range: range || "1y",
      meta: { symbol: sym, name: (ch.meta || {}).shortName || sym, currency: (ch.meta || {}).currency || "USD", source: "Yahoo Finance" }, count: C.length };
  }

  async function usOverview() {
    var idxDefs = [["^GSPC", "S&P 500", "SPX"], ["^DJI", "Dow Jones 30", "DJI"], ["^IXIC", "Nasdaq-100", "NDX"], ["^SOX", "PHLX Bán dẫn", "SOX"], ["^DJT", "Dow Jones Vận tải", "DJT"]];
    var indices = [];
    for (var i = 0; i < idxDefs.length; i++) {
      try { var q = await usIndex(idxDefs[i][0]); if (q) { q.label = idxDefs[i][1]; q.key = idxDefs[i][2]; indices.push(q); } } catch (e) {}
    }
    var rows = [];
    try { rows = await usCompanies(); } catch (e) {}
    var live = rows.filter(function (r) { return r.c != null; });
    var adv = live.filter(function (r) { return r.c > 0; }).length, dec = live.filter(function (r) { return r.c < 0; }).length;
    var mv = live.slice().sort(function (a, b) { return (b.c || 0) - (a.c || 0); });
    var advPct = rnd(adv / Math.max(adv + dec, 1) * 100, 1);
    var benchmarks = indices.map(function (q) {
      return { symbol: q.key, name: q.label, price: q.value, change_pct: q.change_pct, spark: q.spark,
        r1w: null, r1m: null, r3m: null, ry0: null, volume: null };
    });
    return { status: usSession(), indices: indices, benchmarks: benchmarks,
      breadth: { advancers: adv, decliners: dec, unchanged: live.length - adv - dec, total: live.length,
        pct_up: rnd(adv / Math.max(live.length, 1) * 100, 1), pct_above_ma50: advPct, pct_above_ma20: advPct,
        pct_above_ma200: advPct, n_symbols: live.length, new_highs: 0, new_lows: 0 },
      movers: { gainers: mv.slice(0, 15), losers: mv.slice(-15).reverse(), actives: live.slice().sort(function (a, b) { return (b.v || 0) - (a.v || 0); }).slice(0, 15) },
      sectors: [], assets: [], tickers: [],
      regime: { score: advPct, label: advPct >= 55 ? "Nghiêng Risk-ON" : advPct <= 45 ? "Nghiêng Risk-OFF" : "Trung tính",
        tone: advPct >= 55 ? "goodish" : advPct <= 45 ? "badish" : "neutral",
        parts: [{ name: "Độ rộng (% mã tăng)", score: advPct, detail: adv + " tăng / " + dec + " giảm" }] },
      macro: {}, source: "Yahoo Finance" };
  }

  // ============================================================ Wikipedia + Commons
  var PROD_US = {
    AAPL: ["iPhone 15", "iPad Pro", "MacBook Pro", "Apple Watch", "AirPods Pro"],
    MSFT: ["Windows 11", "Microsoft Surface", "Xbox Series X"], NVDA: ["GeForce RTX 4090", "Nvidia A100", "Nvidia Jetson"],
    TSLA: ["Tesla Model 3", "Tesla Model Y", "Tesla Cybertruck", "Tesla Powerwall"], KO: ["Coca-Cola bottle"],
    PEP: ["Pepsi", "Lay's", "Doritos"], MCD: ["Big Mac"], NKE: ["Nike Air Max", "Air Jordan"], BA: ["Boeing 737", "Boeing 787"],
    F: ["Ford Mustang", "Ford F-150"], PG: ["Tide detergent", "Gillette razor", "Pampers"], AMZN: ["Amazon Echo", "Amazon Kindle"],
    META: ["Meta Quest 3", "Instagram"], GOOGL: ["Google Pixel", "Google Nest"], GOOG: ["Google Pixel", "Google Nest"]
  };
  var PROD_VN = {
    VNM: ["Vinamilk", "Vinamilk milk"], HPG: ["steel coil"], FPT: ["FPT Corporation"], VIC: ["VinFast", "Vinhomes", "Vincom Center"],
    VHM: ["Vinhomes"], VRE: ["Vincom Center"], MSN: ["Omachi", "fish sauce"], MWG: ["Thegioididong"], SAB: ["Saigon beer", "Bia Saigon"],
    VJC: ["VietJet Air"], HVN: ["Vietnam Airlines"], GAS: ["PV Gas", "LPG cylinder"], PLX: ["Petrolimex station"],
    DGC: ["phosphoric acid"], QNS: ["Vinasoy soy milk"], VCS: ["Vicostone quartz"], GVR: ["rubber plantation"], BSR: ["Dung Quat refinery"]
  };
  var WIKI_VN = { VNM: "Vinamilk", HPG: "Tập đoàn Hòa Phát", FPT: "Tập đoàn FPT", VIC: "Vingroup", VHM: "Vinhomes", VRE: "Vincom Retail",
    MSN: "Tập đoàn Masan", MWG: "Thế Giới Di Động", SAB: "Sabeco", VJC: "VietJet Air", HVN: "Vietnam Airlines", GAS: "Tổng công ty Khí Việt Nam" };
  var BAD_WORDS = ["logo", "icon", "commons-logo", "wikimedia", "flag", "map", "symbol", "question", "edit-", "increase", "decrease",
    "ambox", "portal", "wikidata", "diagram", "chart", "screenshot", "graph", "poster", "banner", "headquarters", "building",
    "office", "campus", "exterior", "aerial", "portrait", "signature", "cover", "album"];
  function tokens(term) { return fold(term).split(/[^a-z0-9]+/).filter(function (w) { return w.length >= 3; }); }
  function matchScore(term, name) {
    var tk = tokens(term); if (!tk.length) return 0;
    var low = fold(name), strong = tk.filter(function (w) { return w.length >= 4; });
    if (strong.length) return strong.every(function (w) { return low.indexOf(w) >= 0; }) ? strong.length : 0;
    var longest = tk.slice().sort(function (a, b) { return b.length - a.length; })[0];
    return low.indexOf(longest) >= 0 ? 1 : 0;
  }
  function bad(name) { var l = fold(name); return BAD_WORDS.some(function (b) { return l.indexOf(b) >= 0; }); }
  function extOk(url) { return !/\.(svg|pdf|webm|gif|tif|tiff|ogg|ogv)$/i.test(String(url).split("?")[0]); }

  async function commonsSource(term) {
    var u = "https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrsearch=" +
      encodeURIComponent(term) + "&gsrnamespace=6&gsrlimit=8&prop=imageinfo&iiprop=url%7Cmime&iiurlwidth=700";
    var d = await req(u), best = null, bs = 0;
    var pages = (d && d.query && d.query.pages) || {};
    Object.keys(pages).forEach(function (k) {
      var pg = pages[k], ii = (pg.imageinfo || [{}])[0], name = String(pg.title || "");
      if ((ii.mime || "").indexOf("image/") !== 0 || ["image/jpeg", "image/png"].indexOf(ii.mime) < 0) return;
      if (bad(name)) return;
      var s = matchScore(term, name); if (s < 1) return;
      var score = s * 2 + (ii.mime === "image/jpeg" ? 1 : 0);
      if (score > bs) { bs = score; best = { src: "commons", image: ii.thumburl || ii.url, rel: s }; }
    });
    return best;
  }
  async function wikiProductSource(term) {
    var u = "https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&piprop=original&titles=" + encodeURIComponent(term);
    try {
      var d = await req(u), pages = (d && d.query && d.query.pages) || {};
      var keys = Object.keys(pages); if (!keys.length) return null;
      var pg = pages[keys[0]]; if (pg.missing != null) return null;
      var url = (pg.original || {}).source || "";
      if (!url || !extOk(url)) return null;
      var fn = url.split("/").pop();
      if (bad(fn) || matchScore(term, fn) < 1) return null;
      return { src: "wikipedia", image: url, rel: matchScore(term, fn) };
    } catch (e) { return null; }
  }
  async function bestImage(term) {
    var c = [];
    try { var a = await commonsSource(term); if (a) c.push(a); } catch (e) {}
    try { var b = await wikiProductSource(term); if (b) c.push(b); } catch (e) {}
    if (!c.length) return null;
    c.sort(function (x, y) { return (y.rel || 0) - (x.rel || 0) || (y.src === "commons" ? 1 : 0) - (x.src === "commons" ? 1 : 0); });
    return c[0];
  }
  async function profileProducts(sym, market) {
    var terms = (market === "vn" ? PROD_VN : PROD_US)[sym] || [];
    var out = [], seen = {};
    for (var i = 0; i < terms.length && out.length < 5; i++) {
      try {
        var img = await bestImage(terms[i]);
        if (img && img.image && !seen[img.image]) { seen[img.image] = 1; out.push({ name: terms[i], image: img.image, source: img.src }); }
      } catch (e) {}
    }
    return out;
  }
  function wikiCandidates(name, market) {
    var out = [name];
    var stripped = String(name || "").replace(/^(Tổng\s+Công\s+ty|Tổng\s+công\s+ty|Công\s+ty\s+Cổ\s+phần|Công\s+ty\s+cổ\s+phần|CTCP|Tập\s+đoàn)\s+/i, "")
      .replace(/[\s,]+(Inc\.?|Corp\.?|Corporation|Company|Ltd\.?|Limited|Group|Holdings)\.?$/i, "").trim();
    if (stripped && stripped !== name) out.push(stripped);
    return out;
  }
  async function wikiExtract(name, market) {
    var titles = [];
    if (market === "vn" && WIKI_VN[name]) titles.push(WIKI_VN[name]);
    titles = titles.concat(wikiCandidates(name, market));
    for (var l = 0; l < 2; l++) {
      var lang = l === 0 ? "vi" : "en";
      for (var i = 0; i < titles.length; i++) {
        try {
          var u = "https://" + lang + ".wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=extracts&exintro=1&explaintext=1&titles=" + encodeURIComponent(titles[i]);
          var d = await req(u), pages = (d && d.query && d.query.pages) || {};
          var keys = Object.keys(pages); if (!keys.length) continue;
          var pg = pages[keys[0]];
          if (pg.missing != null || !pg.extract) continue;
          return { text: pg.extract, lang: lang, title: pg.title };
        } catch (e) {}
      }
    }
    return null;
  }
  async function profilePayload(sym, name, market) {
    var key = "profx:" + market + ":" + sym;
    var hit = cGet(key, 7 * 86400000);
    if (hit) return hit;
    var w = null, prods = [];
    try { w = await wikiExtract(name || sym, market); } catch (e) {}
    try { prods = await profileProducts(sym, market); } catch (e) {}
    var out = {
      description_vi: (w && w.text) || "",
      lang: (w && w.lang) || "vi",
      url: w ? ("https://" + w.lang + ".wikipedia.org/wiki/" + encodeURIComponent(String(w.title).replace(/ /g, "_"))) : "",
      products: prods,
    };
    return cSet(key, out);
  }

  // ============================================================ ROUTER
  function json(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200, headers: { "Content-Type": "application/json" } });
  }
  function emptyTrending() { return { items: [], count: 0, updated: isoNow(), source: "on-device" }; }

  async function route(pathname, search) {
    var p = pathname.replace(/^\/+/, "");
    var seg = p.split("/");
    var qs = search || "";
    var m;
    // ---------- VN ----------
    if (MARKET === "vn") {
      if (p === "api/overview") return await vnOverview();
      if (p === "api/stocks") { var rows = await vnUniverse(); return { items: rows, count: rows.length, live: rows.filter(function (r) { return r.live; }).length, updated: isoNow(), source: "SSI iBoard" }; }
      if (p === "api/sectors") return { sectors: vnSectors(await vnUniverse()) };
      if (seg[0] === "api" && seg[1] === "stock") return await vnStock(decodeURIComponent(seg[2]));
      if (seg[0] === "api" && seg[1] === "history") {
        var hs = new URLSearchParams(qs);
        return await vnHistory(decodeURIComponent(seg[2]), hs.get("range") || "1y", hs.get("interval") || "1d");
      }
      if (seg[0] === "api" && seg[1] === "profile") {
        var ps = new URLSearchParams(qs);
        return await profilePayload(decodeURIComponent(seg[2]), ps.get("name") || "", "vn");
      }
      if (p === "api/trending") {
        var tr = await vnUniverse();
        var cand = tr.filter(function (r) { return r.live && r.price; }).slice(0, 40).map(function (r) {
          var trend = Math.max(0, Math.min(100, 50 + (r.change_pct || 0) * 300 + (r.status === "ceiling" ? 20 : r.status === "floor" ? -20 : 0)));
          var att = Math.max(0, Math.min(100, 40 + (r.value ? Math.log10(r.value / 1e9) * 10 : 0)));
          return { symbol: r.symbol, name: r.name, exchange: r.exchange, status: r.status, price: r.price, change_pct: r.change_pct,
            trend: rnd(trend, 1), attention: rnd(att, 1), score: rnd(trend * 0.6 + att * 0.4, 1), rel_volume: null,
            value: r.value, news_count: 0, news: [], foreign_net: null, r1m: null, r3m: null, rsi: null, logo: r.logo };
        }).sort(function (a, b) { return b.score - a.score; });
        return { items: cand, count: cand.length, universe: tr.length, updated: isoNow(), source: "SSI iBoard" };
      }
      if (seg[0] === "api" && seg[1] === "financials") return { symbol: decodeURIComponent(seg[2]), available: false, income: null, balance: null, cashflow: null, q_income: null, q_balance: null, q_cashflow: null, profile: {}, source: "on-device" };
      if (p === "api/search") { var q = (new URLSearchParams(qs).get("q") || "").toLowerCase(); var all = await vnUniverse(); return { items: all.filter(function (r) { return r.symbol.toLowerCase().indexOf(q) >= 0 || fold(r.name).indexOf(fold(q)) >= 0; }).slice(0, 20) }; }
      if (seg[0] === "api" && seg[1] === "logo") return json({ error: "logo" }, 404);
    }

    // ---------- US ----------
    if (MARKET === "us") {
      if (p === "api/status") return usSession();
      if (p === "api/companies") { var co = await usCompanies(); return { rows: co, total: co.length, indices: [], sectors: [], etfs: [], groups: { sp500: [], dow: [], ndx: [], sox: [], djt: [] }, sp_sector: {}, counts: {}, exchanges: {}, updated: isoNow() }; }
      if (p === "api/overview") return await usOverview();
      if (p === "api/movers") {
        var cs = await usCompanies(), li = cs.filter(function (r) { return r.c != null; });
        return { gainers: li.slice().sort(function (a, b) { return (b.c || 0) - (a.c || 0); }).slice(0, 25).map(function (r) { return { symbol: r.s, name: r.n, price: r.p, change_pct: r.c, volume: r.v }; }),
          losers: li.slice().sort(function (a, b) { return (a.c || 0) - (b.c || 0); }).slice(0, 25).map(function (r) { return { symbol: r.s, name: r.n, price: r.p, change_pct: r.c, volume: r.v }; }),
          actives: li.slice().sort(function (a, b) { return (b.v || 0) - (a.v || 0); }).slice(0, 25).map(function (r) { return { symbol: r.s, name: r.n, price: r.p, change_pct: r.c, volume: r.v }; }) };
      }
      if (p === "api/sectors") {
        var defs = [["XLK", "Information Technology", "Công nghệ"], ["XLC", "Communication Services", "Truyền thông"], ["XLY", "Consumer Discretionary", "Tiêu dùng không thiết yếu"], ["XLP", "Consumer Staples", "Tiêu dùng thiết yếu"], ["XLF", "Financials", "Tài chính"], ["XLV", "Health Care", "Y tế"], ["XLI", "Industrials", "Công nghiệp"], ["XLE", "Energy", "Năng lượng"], ["XLB", "Materials", "Nguyên vật liệu"], ["XLU", "Utilities", "Tiện ích"], ["XLRE", "Real Estate", "Bất động sản"]];
        var secs = [];
        for (var i = 0; i < defs.length; i++) { try { var qq = await usIndex(defs[i][0]); secs.push({ etf: defs[i][0], name_en: defs[i][1], name_vi: defs[i][2], change_pct: qq ? qq.change_pct : null, value: qq ? qq.value : null }); } catch (e) {} }
        return { sectors: secs };
      }
      if (seg[0] === "api" && seg[1] === "ticker") return await usTicker(decodeURIComponent(seg[2]));
      if (seg[0] === "api" && seg[1] === "history") { var hs2 = new URLSearchParams(qs); return await usHistory(decodeURIComponent(seg[2]), hs2.get("range") || "1y", hs2.get("interval") || "1d"); }
      if (seg[0] === "api" && seg[1] === "company") {
        var sym = decodeURIComponent(seg[2]);
        var tt = await usTicker(sym);
        var wp = await profilePayload(sym, (tt && tt.name) || sym, "us");
        return { symbol: sym, name: (tt && tt.name) || sym, quote_type: (tt && tt.info && tt.info.quoteType) || "EQUITY",
          exchange: (tt && tt.info && tt.info.exchange) || "", sector: "", industry: "", country: "", city: "", employees: null,
          website: "", summary: wp.description_vi, summary_vi: wp.description_vi, profile_vi: wp.description_vi,
          wiki: wp, stats: tt ? [{ key: "marketCap", value: null, kind: "money" }] : [], highlights: [], officers: [], is_etf: false };
      }
      if (seg[0] === "api" && seg[1] === "fundamentals") return { symbol: decodeURIComponent(seg[2]), name: "", profile: {}, current: {}, statements: { annual: { income: null, balance: null, cashflow: null }, quarter: { income: null, balance: null, cashflow: null } }, indicators: { annual: null, quarter: null, current: {} }, estimate: { revenue: [], eps: [], earnings: [], earningsDates: [] }, dividends: [], splits: [], holders: { institutions: [], funds: [], major: {}, institutionsPct: null, insidersPct: null }, insiders: { transactions: [], purchases: [], roster: [] }, perEmployee: { annual: null, quarter: null }, source: "on-device" };
      if (seg[0] === "api" && seg[1] === "watchlist") {
        var syms = (new URLSearchParams(qs).get("symbols") || "SPY,QQQ,NVDA,AAPL,MSFT").split(",").slice(0, 40);
        var items = [];
        for (var w = 0; w < syms.length; w++) { try { var it = await usTicker(syms[w].trim()); if (it) { it.symbol = syms[w].trim(); items.push(it.stats ? Object.assign({ symbol: it.symbol }, it.stats) : null); } } catch (e) {} }
        return { items: items.filter(Boolean) };
      }
      if (p === "api/trending") {
        var cc = await usCompanies();
        var live = cc.filter(function (r) { return r.c != null && r.mc; }).slice(0, 60).map(function (r) {
          var trend = Math.max(0, Math.min(100, 50 + (r.c || 0) * 200 + (r.p && r.mc ? 0 : 0)));
          var att = Math.max(0, Math.min(100, 40 + Math.log10((r.mc || 1) / 1e9) * 8));
          return { symbol: r.s, name: r.n, price: r.p, change_pct: r.c, rel_volume: null, dollar_volume: r.p && r.v ? r.p * r.v : null,
            trend: rnd(trend, 1), attention: rnd(att, 1), score: rnd(trend * 0.6 + att * 0.4, 1), news_count: 0, news: [] };
        }).sort(function (a, b) { return b.score - a.score; });
        return { items: live, count: live.length, updated: isoNow(), source: "Yahoo Finance" };
      }
      if (p === "api/search") {
        var q2 = new URLSearchParams(qs).get("q") || "";
        try { var sd = await req("https://query2.finance.yahoo.com/v1/finance/search?q=" + encodeURIComponent(q2) + "&quotesCount=12&newsCount=0&listsCount=0"); return { results: ((sd && sd.quotes) || []).map(function (x) { return { symbol: x.symbol, name: x.shortname || x.longname || x.symbol, type: x.quoteType || "", exchange: x.exchDisp || x.exchange || "" }; }) }; } catch (e) { return { results: [] }; }
      }
      if (p === "api/etfs") return { groups: [], counts: {} };
      if (p === "api/breadth") return await usOverview().then(function (o) { return o.breadth; });
      if (p === "api/heatmap") return { items: [], count: 0, with_cap: 0 };
      if (p === "api/macro" || p === "api/fred") return { groups: [], series: [], source: "on-device" };
      if (seg[0] === "api" && seg[1] === "pt") return { symbol: decodeURIComponent(seg[2] || ""), sources: [], method: "" };
      if (seg[0] === "api" && seg[1] === "options") return { symbol: decodeURIComponent(seg[2] || ""), expiries: [], calls: [], puts: [], message: "Không hỗ trợ trên thiết bị" };
    }
    return null;
  }

  // ============================================================ FETCH SHIM
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var server = null;
    try { server = localStorage.getItem("sf_server_" + MARKET) || localStorage.getItem("sf_server"); } catch (e) {}
    var isApi = url.indexOf("/api/") === 0 || url.indexOf(location.origin + "/api/") === 0;
    if (!isApi) return origFetch(input, init);
    if (server) return origFetch(server.replace(/\/$/, "") + url, init);
    var u = new URL(url, location.origin);
    return route(u.pathname, u.search).then(function (data) {
      if (data === null) return json({ error: "not_supported" }, 404);
      return json(data);
    }).catch(function (e) {
      return json({ error: String(e && e.message || e) }, 502);
    });
  };

  // Thanh chuyển nhanh US/VN + về trang chủ
  function mountNav() {
    if (document.getElementById("sf-mnav")) return;
    var d = document.createElement("div");
    d.id = "sf-mnav";
    d.style.cssText = "position:fixed;right:10px;bottom:16px;z-index:2147483000;display:flex;flex-direction:column;gap:6px;font-family:system-ui,sans-serif";
    var other = MARKET === "us" ? "vn" : "us";
    var label = MARKET === "us" ? "🇻🇳 VN" : "🇺🇸 US";
    d.innerHTML =
      '<a href="../' + other + '/index.html" style="background:#f0a202;color:#111;text-decoration:none;font-weight:700;font-size:12px;padding:8px 10px;border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.45);text-align:center">' + label + "</a>" +
      '<a href="../index.html" style="background:rgba(30,34,45,.92);color:#d1d4dc;text-decoration:none;font-size:14px;padding:8px 10px;border-radius:999px;box-shadow:0 2px 10px rgba(0,0,0,.45);text-align:center">⌂</a>';
    document.body.appendChild(d);
  }
  if (document.body) mountNav(); else document.addEventListener("DOMContentLoaded", mountNav);

  window.SF_MARKET = MARKET;
  window.SF_ON_DEVICE = true;
})();