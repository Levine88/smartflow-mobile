/* SmartFlow VN — giao diện thị trường Việt Nam */
(function () {
  "use strict";

  var TABS = [
    ["overview", "Tổng quan"],
    ["stocks", "Cổ phiếu"],
    ["trend", "Xu hướng"],
    ["sectors", "Ngành"],
    ["watch", "Theo dõi"],
  ];
  var S = {
    view: "overview",
    snap: null,
    snapAt: 0,
    overview: null,
    ovAt: 0,
    watch: loadWatch(),
    q: "",
    exchange: "all",
    group: "all",
    sector: "",
    sortKey: "market_cap",
    sortDir: -1,
    page: 0,
    size: 40,
    heat: null,
    heatRaf: 0,
    heatEl: null,
    renderBusy: false,
    renderQueued: false,
    force: false,
  };
  var modalTV = null;
  var modalSeq = 0;
  var modalFin = null;
  var stmtMode = "annual";
  var stmtView = "chart";
  var finCharts = [];
  var searchTimer = null;

  var SECTORS_VI = [
    "Tài chính", "Bất động sản", "Công nghiệp", "Xây dựng", "Nguyên vật liệu",
    "Năng lượng", "Tiện ích", "Công nghệ", "Tiêu dùng không thiết yếu",
    "Tiêu dùng thiết yếu", "Y tế", "Dịch vụ", "Khác",
  ];

  // ---------------------------------------------------------------- utils
  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function isNum(v) { return v !== null && v !== undefined && isFinite(v); }
  function num(v, d) {
    if (!isNum(v)) return "–";
    d = d === undefined ? 2 : d;
    return Number(v).toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(v, d) {
    if (!isNum(v)) return "–";
    d = d === undefined ? 2 : d;
    var s = (v * 100).toFixed(d).replace(".", ",") + "%";
    return v > 0 ? "+" + s : s;
  }
  function price(v) {
    if (!isNum(v)) return "–";
    return Math.round(v).toLocaleString("vi-VN") + " đ";
  }
  function shortPrice(v) {
    if (!isNum(v)) return "–";
    return Math.round(v).toLocaleString("vi-VN");
  }
  function volFmt(v) {
    if (!isNum(v) || v <= 0) return "–";
    if (v >= 1e9) return (v / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " tỷ";
    if (v >= 1e6) return (v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tr";
    if (v >= 1e3) return (v / 1e3).toLocaleString("vi-VN", { maximumFractionDigits: 0 }) + " N";
    return Math.round(v).toLocaleString("vi-VN");
  }
  function capFmt(v) {
    if (!isNum(v) || v <= 0) return "–";
    if (v >= 1e12) return (v / 1e12).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " nghìn tỷ";
    if (v >= 1e9) return (v / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tỷ";
    if (v >= 1e6) return (v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 0 }) + " tr";
    return Math.round(v).toLocaleString("vi-VN");
  }
  function moneyFmt(v) {
    if (!isNum(v)) return "–";
    var sign = v < 0 ? "-" : "";
    var a = Math.abs(v);
    if (a >= 1e12) return sign + (a / 1e12).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " nghìn tỷ";
    if (a >= 1e9) return sign + (a / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + " tỷ";
    if (a >= 1e6) return sign + (a / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 0 }) + " tr";
    return sign + Math.round(a).toLocaleString("vi-VN");
  }
  function cls(v) { return !isNum(v) || v === 0 ? "flat" : v > 0 ? "up" : "down"; }
  function rowCls(r) { return (r && r.status) ? r.status : cls(r ? r.change_pct : null); }
  function chgBadge(v, status) {
    if (!isNum(v)) return "–";
    return '<span class="chg-badge ' + (status || cls(v)) + '">' + pct(v, 2) + "</span>";
  }
  function moneyVi(v) { return moneyFmt(v); }
  function tyFmt(v) {
    if (!isNum(v)) return "–";
    var x = v / 1e9;
    var a = Math.abs(x);
    var d = a >= 100 ? 0 : a >= 10 ? 1 : 2;
    return x.toLocaleString("vi-VN", { maximumFractionDigits: d });
  }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function shortName(name) {
    name = String(name || "");
    return name.length > 34 ? name.slice(0, 33) + "…" : name;
  }
  // Mở rộng các từ viết tắt phổ biến trong tên doanh nghiệp (chỉ để hiển thị).
  function displayName(name) {
    var s = String(name || "");
    s = s.replace(/\bNHTM\s+CP\b/gi, "Ngân hàng Thương mại Cổ phần");
    s = s.replace(/\bTMCP\b/gi, "Thương mại Cổ phần");
    s = s.replace(/\bCTCP\b/gi, "Công ty Cổ phần");
    s = s.replace(/\bTNHH\b/gi, "Trách nhiệm hữu hạn");
    s = s.replace(/\bNHTM\b/gi, "Ngân hàng Thương mại");
    s = s.replace(/\bĐTPT\b/gi, "Đầu tư và Phát triển");
    s = s.replace(/\bBĐS\b/gi, "Bất động sản");
    s = s.replace(/\bXNK\b/gi, "Xuất nhập khẩu");
    s = s.replace(/\bSXKD\b/gi, "Sản xuất kinh doanh");
    return s;
  }
  function monogramHTML(sym, size) {
    size = size || 26;
    var s = String(sym || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return '<span class="vn-mono" style="width:' + size + "px;height:" + size +
      "px;font-size:" + Math.round(size * 0.36) + "px;background:hsl(" + h + ',46%,34%)">' + esc(s) + "</span>";
  }
  function logoHTML(sym, logo, size) {
    size = size || 26;
    var src = "";
    if (logo) src = /^https?:\/\//i.test(logo) ? logo : "/api/logo/" + encodeURIComponent(logo);
    if (src) {
      return '<span class="vn-logo" style="width:' + size + "px;height:" + size + 'px">' +
        '<img class="vn-logo-img" src="' + esc(src) + '" width="' + size +
        '" height="' + size + '" data-size="' + size + '" loading="lazy" alt="" data-sym="' + esc(sym) +
        '" onerror="sfVnLogoFail(this)"></span>';
    }
    return monogramHTML(sym, size);
  }
  window.sfVnLogoFail = function (img) {
    var sym = img.getAttribute("data-sym") || "?";
    var size = parseInt(img.getAttribute("data-size") || img.getAttribute("width") || "26", 10);
    var wrap = img.closest(".vn-logo");
    var mono = monogramHTML(sym, size);
    if (wrap) wrap.outerHTML = mono; else img.outerHTML = mono;
  };
  function debounce(fn, ms) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }

  async function get(path) {
    var r = await fetch(path, { cache: "no-store" });
    if (!r.ok) {
      var msg = r.statusText;
      try { msg = (await r.json()).detail || msg; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return r.json();
  }

  // ---------------------------------------------------------------- theme
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  }
  function applyTheme(t) {
    if (t === "light") document.documentElement.setAttribute("data-theme", "light");
    else document.documentElement.removeAttribute("data-theme");
    try { localStorage.setItem("sf_theme", t); } catch (e) { /* ignore */ }
    var b = q("#themeBtn");
    if (b) { b.textContent = t === "light" ? "🌙" : "☀"; b.title = t === "light" ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng"; }
    if (modalTV) modalTV.draw();
    render();
  }

  // ---------------------------------------------------------------- clock
  function sessionInfo() {
    var now = new Date();
    var parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Ho_Chi_Minh", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
    }).formatToParts(now);
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    var wd = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(o.weekday);
    var hm = parseInt(o.hour, 10) * 60 + parseInt(o.minute, 10);
    var phase, label;
    if (wd < 0 || wd >= 5) { phase = "closed"; label = "Cuối tuần"; }
    else if (hm < 540) { phase = "pre"; label = "Trước giờ"; }
    else if (hm < 690) { phase = "morning"; label = "Phiên sáng"; }
    else if (hm < 780) { phase = "lunch"; label = "Nghỉ trưa"; }
    else if (hm < 885) { phase = "afternoon"; label = "Phiên chiều"; }
    else if (hm < 900) { phase = "atc"; label = "ATC"; }
    else { phase = "closed"; label = "Đóng cửa"; }
    return { time: o.hour + ":" + o.minute, phase: phase, label: label, open: ["morning", "afternoon", "atc"].indexOf(phase) >= 0 };
  }
  function tickClock() {
    var si = sessionInfo();
    var el = q("#vnClock");
    if (el) el.textContent = si.time;
    var pill = q("#mktStatus");
    if (pill) {
      pill.innerHTML = '<span class="dot" style="background:' + (si.open ? "var(--up)" : "var(--muted)") + '"></span><span>' + esc(si.label) + "</span>";
    }
  }

  // ---------------------------------------------------------------- data
  async function ensureSnap(force) {
    if (!force && S.snap && Date.now() - S.snapAt < 60000) return S.snap;
    S.snap = await get("/api/stocks");
    S.snapAt = Date.now();
    return S.snap;
  }
  function findRow(sym) {
    if (!S.snap) return null;
    for (var i = 0; i < S.snap.items.length; i++) if (S.snap.items[i].symbol === sym) return S.snap.items[i];
    return null;
  }

  // ---------------------------------------------------------------- router
  function buildTabs() {
    q("#tabs").innerHTML = TABS.map(function (t) {
      return '<button data-view="' + t[0] + '" class="' + (S.view === t[0] ? "active" : "") + '">' + t[1] + "</button>";
    }).join("");
  }
  function go(view) {
    S.view = view;
    S.page = 0;
    buildTabs();
    render();
  }

  async function render() {
    if (S.renderBusy) { S.renderQueued = true; return; }
    S.renderBusy = true;
    try {
      if (S.view === "overview") await viewOverview();
      else if (S.view === "stocks") await viewStocks();
      else if (S.view === "trend") await viewTrend();
      else if (S.view === "sectors") await viewSectors();
      else await viewWatch();
      tickClock();
    } catch (e) {
      q("#view").innerHTML = '<div class="note" style="margin:20px">' + esc(e.message || "Không tải được dữ liệu") + "</div>";
    } finally {
      S.renderBusy = false;
      if (S.renderQueued) { S.renderQueued = false; render(); }
    }
  }

  // ---------------------------------------------------------------- overview
  function indexCard(x) {
    return '<div class="stat vn-idx" data-idx="' + esc(x.symbol) + '">' +
      '<div class="lbl">' + esc(x.name) + "</div>" +
      '<div class="px">' + num(x.value, 2) + "</div>" +
      '<div class="chg ' + cls(x.change_pct) + '">' + pct(x.change_pct, 2) + "</div>" +
      '<canvas class="vn-spark" data-spark="' + esc(x.symbol) + '"></canvas></div>';
  }

  function moverTable(title, rows, sub) {
    var body = (rows || []).map(function (r) {
      return '<tr data-sym="' + esc(r.symbol) + '">' +
        '<td class="vn-msym"><div class="vn-msym-row">' + logoHTML(r.symbol, r.logo, 28) +
        '<div><b>' + esc(r.symbol) + '</b><small title="' + esc(displayName(r.name)) + '">' + esc(displayName(r.name)) + "</small></div></div></td>" +
        '<td class="num">' + shortPrice(r.price) + "</td>" +
        '<td class="num">' + chgBadge(r.change_pct, r.status) + "</td>" +
        '<td class="num vn-muted">' + volFmt(r.volume) + "</td></tr>";
    }).join("");
    return '<div class="card vn-pad"><h3>' + esc(title) + ' <span class="sub">' + esc(sub || "") + "</span></h3>" +
      '<div class="vn-mini-wrap"><table class="vn-mini-table"><thead><tr><th>Mã</th><th class="num">Giá</th><th class="num">%</th><th class="num">KL</th></tr></thead><tbody>' +
      (body || '<tr><td colspan="4" class="vn-muted">Không có dữ liệu</td></tr>') + "</tbody></table></div></div>";
  }

  function sectorRows(sectors) {
    sectors = sectors || [];
    var max = 0.0001;
    sectors.forEach(function (s) { max = Math.max(max, Math.abs(s.wchange_pct || 0)); });
    var order = {};
    SECTORS_VI.forEach(function (n, i) { order[n] = i; });
    return sectors.slice().sort(function (a, b) {
      return (order[a.name] === undefined ? 99 : order[a.name]) - (order[b.name] === undefined ? 99 : order[b.name]);
    }).map(function (s) {
      var w = Math.min(100, Math.abs(s.wchange_pct || 0) / max * 100);
      return '<div class="vn-sector-row" data-sector="' + esc(s.name) + '">' +
        '<div class="vn-sector-name"><b>' + esc(s.name) + "</b><span>" + s.count + " mã</span></div>" +
        '<div class="vn-sector-track"><i class="' + cls(s.wchange_pct) + '" style="width:' + w.toFixed(1) + '%"></i></div>' +
        '<span class="vn-sector-chg ' + cls(s.wchange_pct) + '">' + pct(s.wchange_pct, 2) + "</span></div>";
    }).join("");
  }

  async function viewOverview() {
    var d = await get("/api/overview");
    S.overview = d;
    var st = d.status || {}, b = d.breadth || {}, idx = d.indices || [];
    var sectors = d.sectors || [], movers = d.movers || {};
    var total = Math.max(1, (b.advancers || 0) + (b.decliners || 0) + (b.unchanged || 0));
    var upW = (b.advancers || 0) / total * 100;
    var dnW = (b.decliners || 0) / total * 100;
    var flW = Math.max(0, 100 - upW - dnW);
    var leader = sectors.length ? sectors[0] : null;
    var laggard = sectors.length ? sectors[sectors.length - 1] : null;

    var html = "";
    html += '<div class="card vn-hero section">' +
      '<div class="vn-hero-top">' +
        '<div><div class="vn-eyebrow">PHIÊN GIAO DỊCH · ' + esc((st.date || "").split("-").reverse().join("/")) + "</div>" +
        '<div class="vn-clock" id="vnClock">' + esc(st.time || "--:--") + "</div>" +
        '<div class="vn-sub">' + esc(st.label || "") + " · giờ Việt Nam</div></div>" +
        '<div class="vn-hero-stats">' +
          '<div class="vn-hstat"><span>Tăng</span><b class="up">' + (b.advancers || 0) + "</b></div>" +
          '<div class="vn-hstat"><span>Giảm</span><b class="down">' + (b.decliners || 0) + "</b></div>" +
          '<div class="vn-hstat"><span>Đứng giá</span><b>' + (b.unchanged || 0) + "</b></div>" +
          '<div class="vn-hstat"><span>Tỷ lệ tăng</span><b>' + num(b.pct_up, 1) + "%</b></div>" +
        "</div></div>" +
      '<div class="grid g-4">' + idx.map(indexCard).join("") + "</div></div>";

    html += '<div class="grid g-3 section">' +
      '<div class="card vn-pad"><h3>Độ rộng thị trường <span class="sub">' + (b.total || 0) + " mã có giá</span></h3>" +
        '<div class="vn-breadth-bar"><i class="up" style="width:' + upW.toFixed(1) + '%"></i><i class="flat" style="width:' + flW.toFixed(1) + '%"></i><i class="down" style="width:' + dnW.toFixed(1) + '%"></i></div>' +
        '<div class="vn-breadth-legend">' +
          '<span><i class="up"></i>Tăng ' + (b.advancers || 0) + '</span>' +
          '<span><i class="down"></i>Giảm ' + (b.decliners || 0) + '</span>' +
          '<span><i class="flat"></i>Đứng ' + (b.unchanged || 0) + '</span></div>' +
        '<div class="vn-kv"><span>Tỷ lệ tăng/giảm</span><b>' + num(b.adv_ratio, 2) + "</b></div>" +
        '<div class="vn-kv"><span>Biến động TB</span><b class="' + cls(b.avg_change) + '">' + pct(b.avg_change, 2) + "</b></div>" +
      "</div>" +
      '<div class="card vn-pad"><h3>Ngành dẫn dắt <span class="sub">theo vốn hoá</span></h3>' +
        (leader ? '<div class="vn-lead"><span>Mạnh nhất</span><b>' + esc(leader.name) + '</b><i class="up">' + pct(leader.wchange_pct, 2) + "</i></div>" +
          '<div class="vn-lead"><span>Yếu nhất</span><b>' + esc(laggard.name) + '</b><i class="down">' + pct(laggard.wchange_pct, 2) + "</i></div>" : '<div class="vn-muted">Chưa có dữ liệu</div>') +
        '<div class="vn-lead"><span>Số ngành</span><b>' + sectors.length + "</b><i></i></div>" +
      "</div>" +
      '<div class="card vn-pad"><h3>Thanh khoản <span class="sub">tổng giá trị khớp</span></h3>' +
        '<div class="vn-big">' + moneyFmt(d.total_value || 0) + "</div>" +
        '<div class="vn-muted" style="margin-top:4px">Toàn thị trường · ' + (d.universe || 0) + " mã · ước tính từ quote hiện tại</div>" +
      "</div></div>";

    html += '<div class="grid g-2 section">' +
      moverTable("Tăng mạnh nhất", movers.gainers, "phiên hôm nay") +
      moverTable("Giảm mạnh nhất", movers.losers, "phiên hôm nay") +
      "</div>";

    html += '<div class="card vn-pad section"><h3>Sức mạnh ngành <span class="sub">thay đổi bình quân theo vốn hoá</span></h3>' +
      '<div class="vn-sector-list">' + sectorRows(sectors) + "</div></div>";

    q("#view").innerHTML = html;
    idx.forEach(function (x) { drawSpark(x.symbol, x.spark, x.change_pct); });
  }

  function drawSpark(sym, data, chg) {
    var cv = q('[data-spark="' + sym + '"]');
    if (!cv || !data || data.length < 2) return;
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = cv.clientWidth || 160, h = cv.clientHeight || 38;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    var ctx = cv.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var lo = Math.min.apply(null, data), hi = Math.max.apply(null, data);
    if (lo === hi) { lo -= 1; hi += 1; }
    var pad = 3;
    function X(i) { return pad + (w - 2 * pad) * i / (data.length - 1); }
    function Y(v) { return h - pad - (h - 2 * pad) * (v - lo) / (hi - lo); }
    var up = chg >= 0;
    var color = up ? cssVar("--up") : cssVar("--down");
    ctx.beginPath();
    data.forEach(function (v, i) { if (i) ctx.lineTo(X(i), Y(v)); else ctx.moveTo(X(i), Y(v)); });
    ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.lineJoin = "round"; ctx.stroke();
    ctx.lineTo(X(data.length - 1), h); ctx.lineTo(X(0), h); ctx.closePath();
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, up ? "rgba(38,166,154,.30)" : "rgba(239,83,80,.30)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fill();
  }

  // ---------------------------------------------------------------- stocks
  function filteredStocks() {
    var items = (S.snap && S.snap.items) || [];
    var ql = S.q.toLowerCase();
    return items.filter(function (r) {
      if (S.exchange !== "all" && r.exchange !== S.exchange) return false;
      if (S.group !== "all" && (r.groups || []).indexOf(S.group) < 0) return false;
      if (S.sector && r.sector !== S.sector) return false;
      if (!ql) return true;
      return r.symbol.toLowerCase().indexOf(ql) >= 0 || String(r.name).toLowerCase().indexOf(ql) >= 0;
    });
  }
  function sortStocks(rows) {
    var k = S.sortKey, dir = S.sortDir;
    return rows.slice().sort(function (a, b) {
      var av = a[k], bv = b[k];
      var an = av === null || av === undefined || (typeof av === "number" && !isFinite(av));
      var bn = bv === null || bv === undefined || (typeof bv === "number" && !isFinite(bv));
      if (an && bn) return 0;
      if (an) return 1;
      if (bn) return -1;
      if (typeof av === "string" || typeof bv === "string") return String(av).localeCompare(String(bv)) * dir;
      return (av - bv) * dir;
    });
  }

  function stockTable(rows, opts) {
    opts = opts || {};
    var start = S.page * S.size;
    var pageRows = rows.slice(start, start + S.size);
    var cols = [
      ["symbol", "Mã"], ["name", "Tên"], ["exchange", "Sàn"], ["sector", "Ngành"],
      ["price", "Giá"], ["change_pct", "%1D"], ["volume", "KL"], ["market_cap", "Vốn hoá"], ["", "Nhóm"],
    ];
    var head = cols.map(function (c) {
      if (!c[0]) return '<th class="no-sort">' + c[1] + "</th>";
      var sorted = S.sortKey === c[0];
      return '<th data-sort="' + c[0] + '" class="' + (sorted ? "sorted " : "") + (/price|change_pct|volume|market_cap/.test(c[0]) ? "num" : "") + '">' +
        c[1] + (sorted ? (S.sortDir > 0 ? " ▲" : " ▼") : "") + "</th>";
    }).join("");
    var body = pageRows.map(function (r) {
      var watched = S.watch.indexOf(r.symbol) >= 0;
      var tag = r.groups && r.groups.indexOf("VN30") >= 0 ? "VN30" : (r.groups && r.groups.indexOf("HNX30") >= 0 ? "HNX30" : "");
      return '<tr data-sym="' + esc(r.symbol) + '" class="' + (r.live ? "" : "vn-stale") + '">' +
        '<td class="vn-symcell"><button class="vn-star' + (watched ? " on" : "") + '" data-watch="' + esc(r.symbol) + '" title="Theo dõi">' + (watched ? "★" : "☆") + "</button>" +
        logoHTML(r.symbol, r.logo, 26) + "<b>" + esc(r.symbol) + "</b></td>" +
        '<td class="vn-namecell" title="' + esc(displayName(r.name)) + '">' + esc(displayName(r.name)) + "</td>" +
        '<td><span class="vn-ex">' + esc(r.exchange) + "</span></td>" +
        '<td class="vn-muted">' + esc(r.sector) + "</td>" +
        '<td class="num">' + shortPrice(r.price) + "</td>" +
        '<td class="num">' + (r.live ? chgBadge(r.change_pct, r.status) : "–") + "</td>" +
        '<td class="num vn-muted">' + volFmt(r.volume) + "</td>" +
        '<td class="num vn-muted">' + capFmt(r.market_cap) + "</td>" +
        '<td>' + (tag ? '<span class="vn-tag">' + tag + "</span>" : "") + "</td></tr>";
    }).join("");
    var pages = Math.max(1, Math.ceil(rows.length / S.size));
    var pager = "";
    if (pages > 1) {
      pager = '<div class="vn-pager"><button data-page="' + Math.max(0, S.page - 1) + '"' + (S.page === 0 ? " disabled" : "") + ">‹ Trước</button>" +
        '<span>Trang ' + (S.page + 1) + " / " + pages + " · " + rows.length + " mã</span>" +
        '<button data-page="' + Math.min(pages - 1, S.page + 1) + '"' + (S.page >= pages - 1 ? " disabled" : "") + ">Sau ›</button></div>";
    }
    return '<div class="vn-table-wrap"><table class="vn-table"><thead><tr>' + head + "</tr></thead><tbody>" +
      (body || '<tr><td colspan="9" class="vn-muted" style="padding:18px">Không có mã phù hợp.</td></tr>') +
      "</tbody></table></div>" + pager;
  }

  async function viewStocks() {
    await ensureSnap(S.force);
    S.force = false;
    var rows = sortStocks(filteredStocks());
    var exChips = [["all", "Tất cả"], ["HOSE", "HOSE"], ["HNX", "HNX"], ["UPCOM", "UPCoM"]].map(function (x) {
      return '<span class="chip' + (S.exchange === x[0] ? " active" : "") + '" data-exchange="' + x[0] + '">' + x[1] + "</span>";
    }).join("");
    var groups = [["all", "Tất cả"], ["VN30", "VN30"], ["VN100", "VN100"], ["HNX30", "HNX30"], ["VNDIAMOND", "Kim cương"]].map(function (x) {
      return '<span class="chip' + (S.group === x[0] ? " active" : "") + '" data-group="' + x[0] + '">' + x[1] + "</span>";
    }).join("");
    var secChip = S.sector ? '<span class="chip active" data-sector="">Ngành: ' + esc(S.sector) + " ×</span>" : "";
    var html = '<div class="vn-pad section">' +
      '<div class="vn-toolbar">' +
        '<input id="stockSearch" class="vn-input" placeholder="Lọc theo mã hoặc tên…" value="' + esc(S.q) + '">' +
        '<div class="chips">' + exChips + "</div>" +
        '<div class="chips">' + groups + "</div>" + secChip +
        '<span class="vn-count">' + rows.length + " mã</span>" +
      "</div>" + stockTable(rows) + "</div>";
    q("#view").innerHTML = html;
    var inp = q("#stockSearch");
    if (inp) {
      inp.addEventListener("input", debounce(function () {
        S.q = inp.value.trim(); S.page = 0; render();
      }, 180));
      inp.focus();
      try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { /* ignore */ }
    }
  }

  // ---------------------------------------------------------------- sectors / heatmap
  function worstRatio(row, length) {
    var sum = 0, max = 0, min = Infinity;
    for (var i = 0; i < row.length; i++) {
      var a = row[i].area;
      sum += a;
      if (a > max) max = a;
      if (a < min) min = a;
    }
    if (sum <= 0 || min <= 0 || length <= 0) return Infinity;
    var s2 = sum * sum, l2 = length * length;
    return Math.max((l2 * max) / s2, s2 / (l2 * min));
  }
  function squarify(items, x, y, w, h) {
    var nodes = items.slice().sort(function (a, b) { return b.value - a.value; });
    var total = nodes.reduce(function (s, n) { return s + n.value; }, 0) || 1;
    var scale = (w * h) / total;
    var areas = nodes.map(function (n) { return { item: n.item, area: n.value * scale }; });
    var out = [], i = 0, rx = x, ry = y, rw = w, rh = h;
    while (i < areas.length && rw > 0.5 && rh > 0.5) {
      var horizontal = rw >= rh;
      var length = horizontal ? rw : rh;
      var row = [areas[i]];
      i++;
      while (i < areas.length) {
        var trial = row.concat([areas[i]]);
        if (worstRatio(trial, length) <= worstRatio(row, length)) { row.push(areas[i]); i++; }
        else break;
      }
      var sum = row.reduce(function (s, a) { return s + a.area; }, 0);
      if (horizontal) {
        var rowH = sum / rw, ox = rx;
        for (var k = 0; k < row.length; k++) {
          var rwI = row[k].area / rowH;
          out.push({ item: row[k].item, x: ox, y: ry, w: rwI, h: rowH });
          ox += rwI;
        }
        ry += rowH; rh -= rowH;
      } else {
        var rowW = sum / rh, oy = ry;
        for (var m = 0; m < row.length; m++) {
          var rhI = row[m].area / rowW;
          out.push({ item: row[m].item, x: rx, y: oy, w: rowW, h: rhI });
          oy += rhI;
        }
        rx += rowW; rw -= rowW;
      }
    }
    return out;
  }
  function hmClamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function heatGroup(items) {
    var map = {};
    items.forEach(function (it) {
      var key = it.sector || "Khác";
      var g = map[key];
      if (!g) g = map[key] = { key: key, name: key, size: 0, items: [], change: 0 };
      g.items.push(it);
      g.size += Math.max(1, it.size || 1);
    });
    var out = [];
    Object.keys(map).forEach(function (k) {
      var g = map[k], num = 0, den = 0;
      g.items.forEach(function (it) {
        var w = Math.max(1, it.size || 1);
        var v = it.change_pct;
        if (isNum(v)) { num += v * w; den += w; }
      });
      g.change = den ? num / den : 0;
      out.push(g);
    });
    out.sort(function (a, b) { return b.size - a.size; });
    return out;
  }
  function heatLayout() {
    var el = q("#hm");
    if (!el || !S.heatItems || !S.heatItems.length) return null;
    var W = Math.max(320, el.clientWidth || 1000);
    var H = Math.max(440, Math.min(760, Math.round(W * 0.56)));
    el.style.height = H + "px";
    var groups = heatGroup(S.heatItems);
    var secRects = squarify(groups.map(function (g) { return { item: g, value: g.size }; }), 0, 0, W, H);
    var GAP = 3, sectors = [], cells = [];
    secRects.forEach(function (sr) {
      var g = sr.item;
      var sx = sr.x + GAP / 2, sy = sr.y + GAP / 2;
      var sw = Math.max(1, sr.w - GAP), sh = Math.max(1, sr.h - GAP);
      sectors.push({ g: g, x: sx, y: sy, w: sw, h: sh });
      var inner = squarify(g.items.map(function (x) { return { item: x, value: Math.max(1, x.size || 1) }; }), sx, sy, sw, sh);
      inner.forEach(function (r) { cells.push({ it: r.item, sec: g, x: r.x, y: r.y, w: r.w, h: r.h }); });
    });
    return { W: W, H: H, groups: groups, sectors: sectors, cells: cells, scale: 1, ox: 0, oy: 0, el: el };
  }
  function hmFont(w, h) { return hmClamp(Math.sqrt(w * h) / 6.2, 9, 18); }
  function hmApply() {
    var V = S.heat;
    if (!V) return;
    var s = V.scale, ox = V.ox, oy = V.oy, W = V.W, H = V.H;
    function sx(wx) { return (wx - ox) * s; }
    V.secEls.forEach(function (o, i) {
      var r = V.sectors[i];
      var x = sx(r.x), y = sx(r.y), w = r.w * s, h = r.h * s;
      var vis = x + w > -60 && x < W + 60 && y + h > -60 && y < H + 60;
      o.el.style.display = vis ? "" : "none";
      if (!vis) return;
      o.el.style.left = x.toFixed(1) + "px"; o.el.style.top = y.toFixed(1) + "px";
      o.el.style.width = Math.max(0.5, w).toFixed(1) + "px"; o.el.style.height = Math.max(0.5, h).toFixed(1) + "px";
      o.name.style.display = (w > 52 && h > 26) ? "" : "none";
    });
    V.cellEls.forEach(function (o, i) {
      var c = V.cells[i];
      var x = sx(c.x), y = sx(c.y), w = c.w * s, h = c.h * s;
      if (x > W || y > H || x + w < -1 || y + h < -1) {
        if (o.el.style.display !== "none") o.el.style.display = "none";
        return;
      }
      var e = o.el;
      if (e.style.display === "none") e.style.display = "";
      var iw = Math.max(0.5, w - 1), ih = Math.max(0.5, h - 1);
      e.style.left = x.toFixed(1) + "px"; e.style.top = y.toFixed(1) + "px";
      e.style.width = iw.toFixed(1) + "px"; e.style.height = ih.toFixed(1) + "px";
      var showLogo = iw >= 34 && ih >= 54;
      if (showLogo && o.logo && !o.logo.childElementCount) {
        o.logo.innerHTML = logoHTML(c.it.symbol, c.it.logo, 24);
      }
      if (o.logo) o.logo.style.display = showLogo ? "" : "none";
      var showSym = iw >= 24 && ih >= 12;
      var showPct = iw >= 30 && ih >= 28;
      o.sym.style.display = showSym ? "" : "none";
      o.pct.style.display = showPct ? "" : "none";
      if (showSym) o.sym.style.fontSize = hmFont(iw, ih).toFixed(1) + "px";
      if (showPct) o.pct.style.fontSize = hmClamp(hmFont(iw, ih) * 0.72, 8, 13).toFixed(1) + "px";
    });
  }
  function hmSchedule() {
    if (S.heatRaf) return;
    S.heatRaf = requestAnimationFrame(function () { S.heatRaf = 0; hmApply(); });
    setTimeout(function () {
      if (S.heatRaf) { cancelAnimationFrame(S.heatRaf); S.heatRaf = 0; hmApply(); }
    }, 60);
  }
  function hmClampPan() {
    var V = S.heat;
    if (!V) return;
    V.scale = hmClamp(V.scale, 1, 18);
    var vw = V.W / V.scale, vh = V.H / V.scale;
    V.ox = hmClamp(V.ox, 0, V.W - vw);
    V.oy = hmClamp(V.oy, 0, V.H - vh);
  }
  function hmZoomAt(factor, mx, my) {
    var V = S.heat;
    if (!V) return;
    if (mx === undefined) { mx = V.W / 2; my = V.H / 2; }
    var wx = V.ox + mx / V.scale, wy = V.oy + my / V.scale;
    V.scale = hmClamp(V.scale * factor, 1, 18);
    V.ox = wx - mx / V.scale; V.oy = wy - my / V.scale;
    hmClampPan(); hmSchedule();
  }
  function hmReset() { if (!S.heat) return; S.heat.scale = 1; S.heat.ox = 0; S.heat.oy = 0; hmSchedule(); }
  function hmZoomSector(i) {
    var V = S.heat;
    if (!V || !V.sectors[i]) return;
    var r = V.sectors[i];
    var target = Math.min(V.W / Math.max(1, r.w), V.H / Math.max(1, r.h)) * 0.9;
    V.scale = hmClamp(target, 1, 18);
    V.ox = r.x + r.w / 2 - V.W / (2 * V.scale);
    V.oy = r.y + r.h / 2 - V.H / (2 * V.scale);
    hmClampPan(); hmSchedule();
  }
  function hmBind(el) {
    if (el.__hmBound) return;
    el.__hmBound = true;
    el.addEventListener("wheel", function (e) {
      if (!S.heat) return;
      e.preventDefault();
      var r = el.getBoundingClientRect();
      hmZoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    el.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || !S.heat) return;
      if (e.target.closest("[data-hmz]")) return;
      S.heat.drag = { x: e.clientX, y: e.clientY, ox: S.heat.ox, oy: S.heat.oy, moved: false };
    });
    el.addEventListener("dblclick", function (e) {
      if (e.target.closest(".hm-cell") || e.target.closest("[data-hmz]")) return;
      hmReset();
    });
    if (!window.__vnHmWin) {
      window.__vnHmWin = true;
      window.addEventListener("mousemove", function (e) {
        var V = S.heat;
        if (!V || !V.drag) return;
        var dx = e.clientX - V.drag.x, dy = e.clientY - V.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) V.drag.moved = true;
        V.ox = V.drag.ox - dx / V.scale; V.oy = V.drag.oy - dy / V.scale;
        hmClampPan(); V.el.style.cursor = "grabbing"; hmSchedule();
      });
      window.addEventListener("mouseup", function () {
        var V = S.heat;
        if (!V || !V.drag) return;
        if (V.drag.moved) S.heatSuppress = true;
        V.drag = null; V.el.style.cursor = "";
      });
    }
  }
  function renderHeatmap() {
    var el = q("#hm");
    if (!el) return;
    var items = S.heatItems || [];
    if (!items.length) { el.style.height = "auto"; el.innerHTML = '<div class="note" style="padding:16px">Không có dữ liệu bản đồ nhiệt.</div>'; return; }
    var V = heatLayout();
    if (!V) return;
    S.heat = V;
    var full = 0.03;
    var html = "";
    V.sectors.forEach(function (s, i) {
      html += '<div class="hm-sec" data-hmsec="' + i + '" style="left:' + s.x.toFixed(1) + "px;top:" + s.y.toFixed(1) + "px;width:" + s.w.toFixed(1) + "px;height:" + s.h.toFixed(1) + 'px">' +
        '<span class="hm-sec-name" data-hmsec="' + i + '" title="Phóng to ngành ' + esc(s.g.name) + '" style="display:none">' + esc(s.g.name) + " <i>" + pct(s.g.change, 1) + "</i></span></div>";
    });
    V.cells.forEach(function (c, i) {
      var x = c.it;
      var v = x.change_pct || 0;
      var a = 0.18 + 0.72 * Math.min(Math.abs(v) / full, 1);
      var bg = v >= 0 ? "rgba(38,166,154," + a.toFixed(2) + ")" : "rgba(239,83,80," + a.toFixed(2) + ")";
      html += '<div class="hm-cell" data-idx="' + i + '" data-sym="' + esc(x.symbol) + '" title="' + esc(x.symbol + " · " + x.name + " · " + pct(v, 2)) + '" style="left:' + c.x.toFixed(1) + "px;top:" + c.y.toFixed(1) + "px;width:" + Math.max(1, c.w - 1).toFixed(1) + "px;height:" + Math.max(1, c.h - 1).toFixed(1) + "px;background:" + bg + '">' +
        '<span class="hm-logo" style="display:none"></span>' +
        '<span class="hm-sym" style="display:none">' + esc(x.symbol) + "</span>" +
        '<span class="hm-pct" style="display:none">' + pct(v, 2) + "</span></div>";
    });
    el.innerHTML = html;
    var secNodes = el.querySelectorAll(".hm-sec"), cellNodes = el.querySelectorAll(".hm-cell");
    V.secEls = [];
    for (var i = 0; i < secNodes.length; i++) V.secEls.push({ el: secNodes[i], name: secNodes[i].querySelector(".hm-sec-name") });
    V.cellEls = [];
    for (var j = 0; j < cellNodes.length; j++) {
      var node = cellNodes[j];
      V.cellEls.push({ el: node, sym: node.querySelector(".hm-sym"), pct: node.querySelector(".hm-pct"), logo: node.querySelector(".hm-logo") });
    }
    hmBind(el);
    hmApply();
  }

  async function viewSectors() {
    await ensureSnap(S.force);
    S.force = false;
    S.heatItems = S.snap.items.filter(function (r) { return r.price && isNum(r.change_pct); });
    var html = '<div class="card vn-pad section"><h3>Bản đồ nhiệt theo ngành <span class="sub">' + S.heatItems.length + " mã · kích thước theo vốn hoá/thanh khoản</span></h3>" +
      '<div class="hm-toolbar"><div class="hm-hint">Lăn chuột để zoom · kéo để di chuyển · nhấn tên ngành để phóng to</div>' +
      '<div class="hm-zoomctl"><button type="button" data-hmz="out" title="Thu nhỏ">−</button><button type="button" data-hmz="in" title="Phóng to">+</button><button type="button" data-hmz="reset" title="Về mặc định">↺</button></div></div>' +
      '<div id="hm" class="heatmap"></div></div>';
    var sectors = (S.overview && S.overview.sectors) || [];
    html += '<div class="card vn-pad section"><h3>Hiệu suất ngành <span class="sub">bình quân theo vốn hoá</span></h3>' +
      '<div class="vn-sector-list">' + sectorRows(sectors) + "</div></div>";
    q("#view").innerHTML = html;
    renderHeatmap();
  }

  // ---------------------------------------------------------------- watch
  function loadWatch() {
    try { return JSON.parse(localStorage.getItem("sfvn_watch") || "[]"); } catch (e) { return []; }
  }
  function saveWatch() { try { localStorage.setItem("sfvn_watch", JSON.stringify(S.watch)); } catch (e) { /* ignore */ } }
  function toggleWatch(sym) {
    var i = S.watch.indexOf(sym);
    if (i >= 0) S.watch.splice(i, 1); else S.watch.push(sym);
    saveWatch();
    qa("[data-watch]").forEach(function (b) {
      var s = b.getAttribute("data-watch");
      var on = S.watch.indexOf(s) >= 0;
      b.classList.toggle("on", on);
      b.textContent = on ? "★" : "☆";
    });
    if (S.view === "watch") render();
  }
  async function viewWatch() {
    await ensureSnap(S.force);
    S.force = false;
    var rows = (S.snap.items || []).filter(function (r) { return S.watch.indexOf(r.symbol) >= 0; });
    var html = '<div class="vn-pad section"><div class="vn-toolbar"><div class="section-title" style="margin:0">Danh mục theo dõi <span class="sub" style="font-size:12px;color:var(--muted)">' + rows.length + " mã</span></div></div>" +
      (rows.length ? stockTable(sortStocks(rows)) : '<div class="note">Chưa có mã nào. Nhấn ☆ cạnh mã trong bảng Cổ phiếu để thêm.</div>') + "</div>";
    q("#view").innerHTML = html;
  }

  // ---------------------------------------------------------------- xu hướng
  function trendBar(v, att) {
    v = isNum(v) ? Math.max(0, Math.min(100, v)) : 0;
    var color = att ? "#ff9800" : "#2962ff";
    return '<span class="trend-meter"><span class="trend-meter-fill" style="width:' + v +
      "%;background:" + color + '"></span></span><b class="trend-val">' + num(v, 0) + "</b>";
  }

  async function viewTrend() {
    q("#view").innerHTML = '<div class="vn-pad section"><div class="section-title">Đang uptrend &amp; được chú ý</div>' +
      '<div id="trendBody" class="vn-muted" style="padding:10px">Đang tải dữ liệu thị trường và tin tức…</div></div>';
    var box = q("#trendBody");
    var d;
    try { d = await get("/api/trending"); }
    catch (e) { box.innerHTML = '<div class="note">' + esc(e.message || "Không tải được dữ liệu") + "</div>"; return; }
    var rows = d.items || [];
    if (!rows.length) { box.innerHTML = '<div class="note">Chưa có mã nào đạt tiêu chí.</div>'; return; }
    var head = '<tr><th>Mã</th><th class="num">Giá</th><th class="num">Ngày</th>' +
      '<th class="num">Xu hướng</th><th class="num">Chú ý</th><th class="num">KL đột biến</th>' +
      '<th class="num">GT (tỷ)</th><th class="num">Tin</th><th class="num">Điểm</th></tr>';
    var body = rows.map(function (r) {
      var news = (r.news || [])[0];
      var newsCell = "–";
      if (r.news_count) {
        newsCell = '<span class="chip">' + r.news_count + " tin</span>";
        if (news) {
          newsCell += ' <a class="trend-news" title="' + esc(String(news.title || "")) +
            '" href="' + esc(news.link || "#") +
            '" target="_blank" rel="noopener noreferrer">' + esc(String(news.title || "").slice(0, 70)) + "</a>";
        }
      }
      return '<tr data-sym="' + esc(r.symbol) + '">' +
        '<td class="vn-msym"><div class="vn-msym-row">' + logoHTML(r.symbol, r.logo, 26) +
        "<div><b>" + esc(r.symbol) + '</b><small title="' + esc(r.name) + '">' + esc(r.name) + "</small></div></div></td>" +
        '<td class="num">' + shortPrice(r.price) + "</td>" +
        '<td class="num">' + chgBadge(r.change_pct, r.status) + "</td>" +
        '<td class="num">' + trendBar(r.trend, false) + "</td>" +
        '<td class="num">' + trendBar(r.attention, true) + "</td>" +
        '<td class="num">' + (isNum(r.rel_volume) ? num(r.rel_volume, 2) + "x" : "–") + "</td>" +
        '<td class="num">' + (isNum(r.value) ? num(r.value / 1e9, 1) : "–") + "</td>" +
        '<td class="num trend-news-cell">' + newsCell + "</td>" +
        '<td class="num"><b>' + num(r.score, 1) + "</b></td></tr>";
    }).join("");
    box.innerHTML = '<div class="tbl-wrap"><table class="vn-table trend-table"><thead>' + head + "</thead><tbody>" + body +
      '</tbody></table></div><div class="vn-muted" style="padding:8px 2px;font-size:12px">Nguồn: ' + esc(d.source || "") +
      " · " + rows.length + " mã · cập nhật " + esc(String(d.updated || "").slice(11, 16)) + "</div>";
  }

  // ---------------------------------------------------------------- modal
  function closeModal() {
    if (modalTV) { try { modalTV.destroy(); } catch (e) { /* ignore */ } modalTV = null; }
    modalFin = null;
    stmtMode = "annual";
    stmtView = "chart";
    finCharts = [];
    q("#modalRoot").innerHTML = "";
  }
  function openStock(sym) {
    var row = findRow(sym);
    var seq = ++modalSeq;
    q("#modalRoot").innerHTML = '<div class="overlay" id="ov"><div class="modal vn-modal">' +
      '<div class="vn-mhead"><div class="vn-mlogo">' + logoHTML(sym, row ? row.logo : "", 56) + "</div>" +
      '<div><div class="vn-msym">' + esc(sym) + '</div><div class="vn-mname">' + esc(row ? displayName(row.name) : "") + "</div></div>" +
      '<div class="vn-mpx"><b class="' + rowCls(row) + '">' + (row ? price(row.price) : "–") + '</b><span>' + (row ? chgBadge(row.change_pct, row.status) : "") + "</span></div>" +
      '<button class="btn" id="mlClose">Đóng ✕</button></div>' +
      '<div class="chips" id="vnMeta">' + (row ? '<span class="chip">' + esc(row.exchange) + '</span><span class="chip">' + esc(row.sector) + "</span>" : "") + "</div>" +
      '<div id="tvChart" class="vn-tv"></div>' +
      '<div class="card section" style="margin-top:14px"><h3>Chỉ số</h3><div class="pt-metrics" id="vnStats"><div class="vn-muted" style="padding:8px">Đang tải…</div></div></div>' +
      '<div class="grid g-2" id="vnMore"></div>' +
      '<div id="vnProfile"><div class="card vn-pad" style="margin-top:14px"><h3>Hồ sơ doanh nghiệp</h3><div class="vn-muted">Đang tải…</div></div></div>' +
      '<div id="vnFin"><div class="card vn-pad" style="margin-top:14px"><h3>Báo cáo tài chính</h3><div class="vn-muted">Đang tải…</div></div></div>' +
      "</div></div>";
    q("#ov").onclick = function (e) { if (e.target.id === "ov") closeModal(); };
    q("#mlClose").onclick = closeModal;
    if (typeof TVChart === "function") {
      modalTV = new TVChart(q("#tvChart"), { symbol: sym, name: row ? row.name : "" });
    }
    get("/api/stock/" + encodeURIComponent(sym)).then(function (d) {
      if (seq !== modalSeq) return;
      paintDetail(d);
    }).catch(function (e) {
      if (seq !== modalSeq) return;
      var st = q("#vnStats"); if (st) st.innerHTML = '<div class="vn-muted">' + esc(e.message) + "</div>";
    });
    get("/api/financials/" + encodeURIComponent(sym)).then(function (f) {
      if (seq !== modalSeq) return;
      modalFin = f;
      renderProfile(f);
      loadVnProfileWiki(sym, (row && row.name) || (f.profile && f.profile.name) || "");
      renderFin(f);
    }).catch(function (e) {
      if (seq !== modalSeq) return;
      var p = q("#vnProfile");
      if (p) p.innerHTML = '<div class="card vn-pad" style="margin-top:14px"><h3>Hồ sơ doanh nghiệp</h3><div class="vn-muted">' + esc(e.message) + "</div></div>";
      var fb = q("#vnFin");
      if (fb) fb.innerHTML = '<div class="card vn-pad" style="margin-top:14px"><h3>Báo cáo tài chính</h3><div class="vn-muted">' + esc(e.message) + "</div></div>";
    });
  }
  function paintDetail(d) {
    var meta = q("#vnMeta");
    if (meta) {
      var groups = (d.groups || []).filter(function (g) { return ["VN30", "VN100", "HNX30", "VNDIAMOND", "VN30F1M"].indexOf(g) >= 0; });
      meta.innerHTML = '<span class="chip">' + esc(d.exchange) + '</span><span class="chip">' + esc(d.sector) + "</span>" +
        groups.map(function (g) { return '<span class="chip">' + esc(g) + "</span>"; }).join("") +
        '<span class="chip">' + (d.live ? "Đang khớp" : "Giá tham chiếu") + "</span>";
    }
    function m(label, value, sub, klass) {
      return "<div><span>" + esc(label) + "</span><b class=\"" + (klass || "") + "\">" + value + "</b><small>" + (sub || "") + "</small></div>";
    }
    var st = q("#vnStats");
    if (st) {
      st.innerHTML = m("Giá hiện tại", price(d.price), d.live ? "khớp gần nhất" : "tham chiếu") +
        m("Tham chiếu", price(d.ref), "giá đóng cửa trước") +
        m("Mở cửa", price(d.open), "") +
        m("Cao / Thấp", shortPrice(d.high) + " / " + shortPrice(d.low), "trong phiên") +
        m("Trần / Sàn", shortPrice(d.ceiling) + " / " + shortPrice(d.floor), "biên độ") +
        m("Khối lượng", volFmt(d.volume), "khớp lệnh") +
        m("Giá trị", moneyFmt(d.value), "ước tính") +
        m("Vốn hoá", capFmt(d.market_cap), d.shares ? volFmt(d.shares) + " CP" : "") +
        m("52T cao / thấp", shortPrice(d.high52) + " / " + shortPrice(d.low52), "một năm") +
        m("KL TB 20 phiên", volFmt(d.avg_volume20), "khối lượng") +
        m("1 tuần", pct(d.ret1w, 2), "so với 5 phiên", cls(d.ret1w)) +
        m("1 tháng", pct(d.ret1m, 2), "so với 21 phiên", cls(d.ret1m)) +
        m("3 tháng", pct(d.ret3m, 2), "so với 63 phiên", cls(d.ret3m)) +
        m("Từ đầu năm", pct(d.ret_ytd, 2), "YTD", cls(d.ret_ytd));
    }
    var more = q("#vnMore");
    if (more) {
      var netCls = cls(d.foreign_net_value);
      more.innerHTML = '<div class="card vn-pad"><h3>Khối ngoại <span class="sub">phiên gần nhất</span></h3>' +
        '<div class="vn-kv"><span>Mua</span><b class="up">' + moneyFmt(d.foreign_buy_value) + " · " + volFmt(d.foreign_buy_qty) + " CP</b></div>" +
        '<div class="vn-kv"><span>Bán</span><b class="down">' + moneyFmt(d.foreign_sell_value) + " · " + volFmt(d.foreign_sell_qty) + " CP</b></div>" +
        '<div class="vn-kv"><span>Ròng</span><b class="' + netCls + '">' + moneyFmt(d.foreign_net_value) + " · " + volFmt(d.foreign_net_qty) + " CP</b></div></div>" +
        '<div class="card vn-pad"><h3>Thông tin <span class="sub">SSI iBoard</span></h3>' +
        '<div class="vn-kv"><span>Mã</span><b>' + esc(d.symbol) + "</b></div>" +
        '<div class="vn-kv"><span>Sàn</span><b>' + esc(d.exchange) + "</b></div>" +
        '<div class="vn-kv"><span>Ngành</span><b>' + esc(d.sector) + "</b></div>" +
        '<div class="vn-kv"><span>Ngày giao dịch</span><b>' + esc(d.trading_date || "–") + "</b></div>" +
        '<div class="vn-kv"><span>Cập nhật</span><b>' + esc((d.updated || "").replace("T", " ").slice(0, 16)) + "</b></div></div>";
    }
  }

  // ---------------------------------------------------------------- profile + financials
  function loadVnProfileWiki(sym, name) {
    get("/api/profile/" + encodeURIComponent(sym) + "?name=" + encodeURIComponent(name || "")).then(function (w) {
      var card = q("#vnProfile .vn-profile-card");
      if (!card || !w) return;
      var secs = card.querySelector(".vn-prof-sections") || card;
      if (w.description_vi && w.description_vi.length > 220) {
        var d = document.createElement("details");
        d.open = true;
        d.innerHTML = "<summary>Giới thiệu đầy đủ (Wikipedia)</summary>" +
          '<div class="profile-text">' + esc(w.description_vi) + "</div>";
        secs.appendChild(d);
      }
      var prod = w.products || [];
      if (prod.length) {
        var g = document.createElement("div");
        g.className = "vn-prod";
        g.innerHTML = '<div class="hl-title">Sản phẩm đặc sắc</div><div class="co-prod-grid">' +
          prod.map(function (p) {
            return '<figure class="co-prod-card"><img src="' + esc(p.image) + '" loading="lazy" alt="' + esc(p.name) +
              '" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'"><figcaption>' + esc(p.name) + "</figcaption></figure>";
          }).join("") + "</div>";
        card.appendChild(g);
      }
      if (w.url) {
        var l = document.createElement("div");
        l.className = "vn-muted";
        l.style.marginTop = "8px";
        l.style.fontSize = "12px";
        l.innerHTML = '<a href="' + esc(w.url) + '" target="_blank" rel="noopener noreferrer">Xem trên Wikipedia ↗</a>';
        card.appendChild(l);
      }
    }).catch(function () { /* ignore */ });
  }

  function renderProfile(f) {
    var box = q("#vnProfile");
    if (!box) return;
    var p = f.profile || {};
    if (!p.name && !p.summary) { box.innerHTML = ""; return; }
    function metric(label, value, sub) {
      return "<div><span>" + esc(label) + "</span><b>" + value + "</b><small>" + (sub || "") + "</small></div>";
    }
    var meta = [p.sector, p.industry, p.country].filter(Boolean).map(esc).join(" · ");
    var metrics =
      metric("Vốn hoá", capFmt(p.market_cap), "Simplize") +
      metric("P/E", p.pe != null ? num(p.pe, 2) : "–", "") +
      metric("P/B", p.pb != null ? num(p.pb, 2) : "–", "") +
      metric("EPS", p.eps != null ? num(p.eps, 0) + " đ" : "–", "12T") +
      metric("BVPS", p.book_value != null ? num(p.book_value, 0) + " đ" : "–", "") +
      metric("Beta 5Y", p.beta != null ? num(p.beta, 2) : "–", "") +
      metric("Cổ tức", p.dividend_yield != null ? num(p.dividend_yield, 2) + "%" : "–", "") +
      metric("Free float", p.free_float != null ? num(p.free_float, 1) + "%" : "–", "") +
      metric("CP lưu hành", p.shares ? volFmt(p.shares) : "–", "") +
      metric("Khuyến nghị", p.recommendations != null ? num(p.recommendations, 0) : "–", "chuyên gia") +
      metric("DT 5 năm", p.revenue_growth_5y != null ? (p.revenue_growth_5y > 0 ? "+" : "") + num(p.revenue_growth_5y, 1) + "%" : "–", "bình quân") +
      metric("LN 5 năm", p.profit_growth_5y != null ? (p.profit_growth_5y > 0 ? "+" : "") + num(p.profit_growth_5y, 1) + "%" : "–", "bình quân") +
      metric("DT LTM", p.revenue_growth_ltm != null ? (p.revenue_growth_ltm > 0 ? "+" : "") + num(p.revenue_growth_ltm, 1) + "%" : "–", "so cùng kỳ") +
      metric("LN LTM", p.profit_growth_ltm != null ? (p.profit_growth_ltm > 0 ? "+" : "") + num(p.profit_growth_ltm, 1) + "%" : "–", "so cùng kỳ") +
      metric("52T cao/thấp", (p.high52 ? shortPrice(p.high52) : "–") + " / " + (p.low52 ? shortPrice(p.low52) : "–"), "") +
      metric("Nhân viên", p.employees ? num(p.employees, 0) : "–", "");
    var sections = "";
    function sec(title, text, open) {
      if (!text) return;
      sections += "<details" + (open ? " open" : "") + "><summary>" + esc(title) +
        '</summary><div class="profile-text">' + esc(text) + "</div></details>";
    }
    sec("Giới thiệu", p.summary || p.business_line, true);
    sec("Hoạt động chính", p.main_service);
    sec("Chiến lược", p.strategy);
    sec("Rủi ro", p.risk);
    box.innerHTML = '<div class="card section vn-profile-card"><h3>Hồ sơ doanh nghiệp <span class="sub">Simplize</span></h3>' +
      '<div class="vn-prof-top"><div class="vn-prof-logo">' + logoHTML(f.symbol, p.logo, 56) + "</div>" +
      '<div class="vn-prof-id"><div class="vn-prof-name">' + esc(p.name || f.name) + "</div>" +
      (p.name_en ? '<div class="vn-prof-en">' + esc(p.name_en) + "</div>" : "") +
      '<div class="vn-prof-meta">' + meta + "</div>" +
      (p.website ? '<div class="vn-prof-web"><a href="' + esc(p.website) +
        '" target="_blank" rel="noopener noreferrer">' + esc(p.website) + "</a></div>" : "") +
      "</div></div>" +
      '<div class="pt-metrics">' + metrics + "</div>" +
      (sections ? '<div class="vn-prof-sections">' + sections + "</div>" : "") +
      "</div>";
  }

  function _stmtMap(st) {
    var m = {};
    ((st && st.rows) || []).forEach(function (r) { m[r.key] = r.values || []; });
    return m;
  }
  function _revArr(a) { return (a || []).slice().reverse(); }
  function _stmtRow(st, key) {
    var rows = (st && st.rows) || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].key === key) return rows[i];
    return null;
  }
  function _hasRow(st, key) { return !!_stmtRow(st, key); }
  function _shortPeriod(p, mode) {
    var s = String(p || "");
    if (mode === "quarter") {
      var m = /^(\d{4})-(\d{2})/.exec(s);
      if (m) return "Q" + Math.ceil(parseInt(m[2], 10) / 3) + "/" + m[1].slice(2);
    }
    return s.slice(0, 4);
  }

  function stmtTable(title, st, mode) {
    if (!st || !st.rows || !st.rows.length) return "";
    var head = '<tr><th class="no-sort">Khoản mục</th>' +
      (st.periods || []).map(function (p) { return '<th class="no-sort">' + esc(_shortPeriod(p, mode)) + "</th>"; }).join("") + "</tr>";
    var body = st.rows.map(function (r) {
      var eps = String(r.key).indexOf("EPS") >= 0;
      return '<tr><td style="text-align:left">' + esc(r.label) + "</td>" +
        (r.values || []).map(function (v) {
          var t = (v === null || v === undefined) ? "–" : (eps ? num(v, 2) + " đ" : tyFmt(v));
          return '<td class="' + cls(v) + '">' + t + "</td>";
        }).join("") + "</tr>";
    }).join("");
    return '<div style="margin-bottom:16px"><div class="section-title" style="font-size:12.5px;margin:10px 0 5px">' +
      esc(title) + '</div><div class="tbl-wrap" style="max-height:none"><table>' + head + body + "</table></div></div>";
  }

  function _finMiniSection(title, st, kind, unit) {
    if (!st || !st.rows || !st.rows.length) return "";
    var cards = st.rows.map(function (r) {
      var eps = String(r.key).indexOf("EPS") >= 0;
      var vals = r.values || [], last = null;
      for (var i = 0; i < vals.length; i++) {
        if (vals[i] !== null && vals[i] !== undefined) { last = vals[i]; break; }
      }
      var lastTxt = last === null ? "–" : (eps ? num(last, 0) + " đ" : tyFmt(last) + " tỷ");
      return '<div class="fin-mini"><div class="fin-mini-head"><span>' + esc(r.label) + '</span><b class="' + cls(last) + '">' +
        lastTxt + '</b></div><canvas data-fc="' + kind + "|" + esc(r.key) + '"></canvas></div>';
    }).join("");
    return '<div class="fin-sec"><div class="fin-sec-head">' + esc(title) +
      "<span>" + esc(unit || "tỷ đồng") + " · " + st.rows.length + " chỉ tiêu</span></div>" +
      '<div class="fin-grid">' + cards + "</div></div>";
  }

  function finHTML(co, mode) {
    if (!co) return "";
    var inc = mode === "quarter" ? co.q_income : co.income;
    var bal = mode === "quarter" ? co.q_balance : co.balance;
    var cf = mode === "quarter" ? co.q_cashflow : co.cashflow;
    if (!inc && !bal && !cf) {
      return '<div class="note">Các nguồn công khai (WiChart, Yahoo Finance) chưa có báo cáo tài chính cho mã này. Hồ sơ doanh nghiệp và chỉ số vẫn hiển thị.</div>';
    }
    var links = co.profile && co.profile.website
      ? '<a class="rel" href="' + esc(co.profile.website) + '" target="_blank" rel="noopener noreferrer">🏢 Trang nhà đầu tư</a>'
      : "";
    var toolbar = '<div class="fin-toolbar"><div class="fin-src">' + links + "</div>" +
      '<div class="seg">' +
        '<button class="btn' + (stmtMode === "annual" ? " primary" : "") + '" data-stmt="annual">Năm</button>' +
        '<button class="btn' + (stmtMode === "quarter" ? " primary" : "") + '" data-stmt="quarter">Quý</button>' +
      "</div>" +
      '<div class="seg">' +
        '<button class="btn' + (stmtView === "chart" ? " primary" : "") + '" data-finv="chart">Biểu đồ</button>' +
        '<button class="btn' + (stmtView === "table" ? " primary" : "") + '" data-finv="table">Bảng</button>' +
      "</div></div>";
    if (stmtView === "table") {
      return toolbar + stmtTable("Kết quả kinh doanh", inc, mode) +
        stmtTable("Bảng cân đối kế toán", bal, mode) +
        stmtTable("Lưu chuyển tiền tệ", cf, mode);
    }
    var chartsHtml = "";
    if (inc) {
      var incLeg = "";
      if (_hasRow(inc, "Total Revenue")) incLeg += '<span><i style="background:#2962ff"></i>Doanh thu</span>';
      if (_hasRow(inc, "Gross Profit")) incLeg += '<span><i style="background:#26a69a"></i>Lợi nhuận gộp</span>';
      if (_hasRow(inc, "Net Income")) incLeg += '<span><i style="background:#ff9800"></i>Lợi nhuận ròng</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Doanh thu &amp; lợi nhuận <span>tỷ đồng</span></div>' +
        '<div class="fin-legend">' + incLeg + '</div><canvas id="fc_inc"></canvas></div>';
      var marLeg = "";
      if (_hasRow(inc, "Gross Profit")) marLeg += '<span><i style="background:#26a69a"></i>Biên gộp</span>';
      if (_hasRow(inc, "Operating Income")) marLeg += '<span><i style="background:#2962ff"></i>Biên hoạt động</span>';
      if (_hasRow(inc, "Net Income")) marLeg += '<span><i style="background:#ff9800"></i>Biên ròng</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Biên lợi nhuận <span>%</span></div>' +
        '<div class="fin-legend">' + marLeg + '</div><canvas id="fc_margin"></canvas></div>';
    }
    if (bal) {
      var balLeg = "";
      if (_hasRow(bal, "Total Assets")) balLeg += '<span><i style="background:#2962ff"></i>Tổng tài sản</span>';
      if (_hasRow(bal, "Total Liabilities Net Minority Interest")) balLeg += '<span><i style="background:#ef5350"></i>Tổng nợ phải trả</span>';
      if (_hasRow(bal, "Total Equity Gross Minority Interest")) balLeg += '<span><i style="background:#26a69a"></i>Vốn chủ sở hữu</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Tài sản &amp; nguồn vốn <span>tỷ đồng</span></div>' +
        '<div class="fin-legend">' + balLeg + '</div><canvas id="fc_bal"></canvas></div>';
    }
    if (cf) {
      var cfLeg = "";
      if (_hasRow(cf, "Operating Cash Flow")) cfLeg += '<span><i style="background:#26a69a"></i>Dòng tiền hoạt động</span>';
      if (_hasRow(cf, "Capital Expenditure")) cfLeg += '<span><i style="background:#ef5350"></i>CapEx</span>';
      if (_hasRow(cf, "Free Cash Flow")) cfLeg += '<span><i style="background:#2962ff"></i>Dòng tiền tự do</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Dòng tiền <span>tỷ đồng</span></div>' +
        '<div class="fin-legend">' + cfLeg + '</div><canvas id="fc_cf"></canvas></div>';
    }
    return toolbar +
      (chartsHtml ? '<div class="fin-charts">' + chartsHtml + "</div>" : "") +
      _finMiniSection("Kết quả kinh doanh", inc, "inc", "tỷ đồng") +
      _finMiniSection("Bảng cân đối kế toán", bal, "bal", "tỷ đồng") +
      _finMiniSection("Lưu chuyển tiền tệ", cf, "cf", "tỷ đồng");
  }

  function finMkChart(el, cfg) {
    if (!el) return null;
    var c = new SFChart.Chart(el, cfg);
    finCharts.push(c);
    return c;
  }

  function drawFinCharts(co, mode) {
    if (!co) return;
    finCharts = finCharts.filter(function (c) { return c.canvas && document.documentElement.contains(c.canvas); });
    var inc = mode === "quarter" ? co.q_income : co.income;
    var bal = mode === "quarter" ? co.q_balance : co.balance;
    var cf = mode === "quarter" ? co.q_cashflow : co.cashflow;
    var labels = (inc && inc.periods ? inc.periods.slice().reverse() : [])
      .map(function (p) { return _shortPeriod(p, mode); });
    var im = _stmtMap(inc);
    var rev = _revArr(im["Total Revenue"]);
    var gp = _revArr(im["Gross Profit"]);
    var oi = _revArr(im["Operating Income"]);
    var ni = _revArr(im["Net Income"]);
    function toTy(a) {
      return (a || []).map(function (v) { return (v === null || v === undefined) ? null : v / 1e9; });
    }
    var incBars = [];
    if (_hasRow(inc, "Total Revenue")) incBars.push({ name: "Doanh thu", data: toTy(rev), color: "#2962ff" });
    if (_hasRow(inc, "Gross Profit")) incBars.push({ name: "Lợi nhuận gộp", data: toTy(gp), color: "#26a69a" });
    if (_hasRow(inc, "Net Income")) incBars.push({ name: "Lợi nhuận ròng", data: toTy(ni), color: "#ff9800" });
    finMkChart(document.getElementById("fc_inc"), {
      height: 240, padL: 46, labels: labels, bars: incBars,
      yFormat: function (v) { return num(v, 0); },
      tipFormat: function (v) { return num(v, 1) + " tỷ"; },
    });
    var gm = [], om = [], nm = [];
    for (var i = 0; i < labels.length; i++) {
      (function (k) {
        var r = rev[k];
        function rate(arr) {
          var x = arr[k];
          if (!r || x === null || x === undefined || !isFinite(x)) return null;
          return (x / r) * 100;
        }
        gm.push(rate(gp)); om.push(rate(oi)); nm.push(rate(ni));
      })(i);
    }
    var marSeries = [];
    if (_hasRow(inc, "Gross Profit")) marSeries.push({ name: "Biên gộp", data: gm, color: "#26a69a", width: 1.9 });
    if (_hasRow(inc, "Operating Income")) marSeries.push({ name: "Biên hoạt động", data: om, color: "#2962ff", width: 1.7 });
    if (_hasRow(inc, "Net Income")) marSeries.push({ name: "Biên ròng", data: nm, color: "#ff9800", width: 1.7 });
    finMkChart(document.getElementById("fc_margin"), {
      height: 210, padL: 46, labels: labels, zeroLine: true, series: marSeries,
      yFormat: function (v) { return num(v, 0) + "%"; },
      tipFormat: function (v) { return num(v, 1) + "%"; },
    });
    var bm = _stmtMap(bal);
    var balBars = [];
    if (_hasRow(bal, "Total Assets")) balBars.push({ name: "Tổng tài sản", data: toTy(_revArr(bm["Total Assets"])), color: "#2962ff" });
    if (_hasRow(bal, "Total Liabilities Net Minority Interest")) balBars.push({ name: "Tổng nợ", data: toTy(_revArr(bm["Total Liabilities Net Minority Interest"])), color: "#ef5350" });
    if (_hasRow(bal, "Total Equity Gross Minority Interest")) balBars.push({ name: "Vốn chủ sở hữu", data: toTy(_revArr(bm["Total Equity Gross Minority Interest"])), color: "#26a69a" });
    finMkChart(document.getElementById("fc_bal"), {
      height: 240, padL: 52,
      labels: (bal && bal.periods ? bal.periods.slice().reverse() : []).map(function (p) { return _shortPeriod(p, mode); }),
      bars: balBars,
      yFormat: function (v) { return num(v, 0); },
      tipFormat: function (v) { return num(v, 1) + " tỷ"; },
    });
    var cm = _stmtMap(cf);
    var cfBars = [];
    if (_hasRow(cf, "Operating Cash Flow")) cfBars.push({ name: "Dòng tiền HĐ", data: toTy(_revArr(cm["Operating Cash Flow"])), color: "#26a69a" });
    if (_hasRow(cf, "Capital Expenditure")) cfBars.push({ name: "CapEx", data: toTy(_revArr(cm["Capital Expenditure"])), color: "#ef5350" });
    if (_hasRow(cf, "Free Cash Flow")) cfBars.push({ name: "Dòng tiền tự do", data: toTy(_revArr(cm["Free Cash Flow"])), color: "#2962ff" });
    finMkChart(document.getElementById("fc_cf"), {
      height: 240, padL: 46,
      labels: (cf && cf.periods ? cf.periods.slice().reverse() : []).map(function (p) { return _shortPeriod(p, mode); }),
      bars: cfBars,
      yFormat: function (v) { return num(v, 0); },
      tipFormat: function (v) { return num(v, 1) + " tỷ"; },
    });
    var COLORS = { inc: "#2962ff", bal: "#26a69a", cf: "#ff9800" };
    var stmts = { inc: inc, bal: bal, cf: cf };
    qa("#vnFinBox canvas[data-fc]").forEach(function (el) {
      var spec = String(el.getAttribute("data-fc") || "").split("|");
      var kind = spec[0], st = stmts[kind];
      var row = _stmtRow(st, spec.slice(1).join("|"));
      if (!st || !row) return;
      var eps = String(row.key).indexOf("EPS") >= 0;
      var periods = (st.periods || []).slice().reverse();
      var vals = (row.values || []).slice().reverse().map(function (v) {
        if (v === null || v === undefined) return null;
        return eps ? v : v / 1e9;
      });
      var color = (kind === "cf" && row.key === "Capital Expenditure") ? "#ef5350" : COLORS[kind];
      finMkChart(el, {
        height: 116, padL: 44,
        labels: periods.map(function (p) { return _shortPeriod(p, mode); }),
        bars: [{ name: row.label, data: vals, color: color }],
        yFormat: eps ? function (v) { return num(v, 1); } : function (v) { return num(v, 0); },
        tipFormat: eps ? function (v) { return num(v, 0) + " đ"; } : function (v) { return num(v, 1) + " tỷ"; },
      });
    });
  }

  function renderFin(f) {
    var box = q("#vnFin");
    if (!box) return;
    if (!f.available) {
      box.innerHTML = '<div class="card vn-pad" style="margin-top:14px"><h3>Báo cáo tài chính</h3>' +
        '<div class="note">Các nguồn công khai (WiChart, Yahoo Finance) chưa có báo cáo tài chính cho mã này. Hồ sơ doanh nghiệp và chỉ số vẫn hiển thị.</div></div>';
      return;
    }
    var src = f.statement_source || f.source || "WiChart";
    box.innerHTML = '<div class="card section" style="padding:14px"><h3>Báo cáo tài chính <span class="sub">' +
      esc(src) + " · tỷ đồng</span></h3>" +
      '<div id="vnFinBox">' + finHTML(f, stmtMode) + "</div></div>";
    drawFinCharts(f, stmtMode);
  }

  function refreshFin() {
    if (!modalFin) return;
    var box = q("#vnFinBox");
    if (!box) return;
    box.innerHTML = finHTML(modalFin, stmtMode);
    drawFinCharts(modalFin, stmtMode);
  }

  // ---------------------------------------------------------------- search
  function hideSearch() { var r = q("#searchResults"); if (r) { r.style.display = "none"; r.innerHTML = ""; } }
  function renderSearch(items) {
    var box = q("#searchResults");
    if (!box) return;
    if (!items.length) { box.innerHTML = '<div class="vn-muted" style="padding:8px">Không tìm thấy</div>'; box.style.display = "block"; return; }
    box.innerHTML = items.map(function (r) {
      return '<div class="search-row" data-sym="' + esc(r.symbol) + '">' + logoHTML(r.symbol, r.logo, 24) +
        '<span class="sym">' + esc(r.symbol) + '</span><span class="nm" title="' + esc(displayName(r.name)) + '">' + esc(displayName(r.name)) +
        "</span><span class=\"px\">" + shortPrice(r.price) + "</span></div>";
    }).join("");
    box.style.display = "block";
  }

  // ---------------------------------------------------------------- init
  function bindEvents() {
    q("#tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-view]");
      if (b) go(b.dataset.view);
    });
    q("#themeBtn").addEventListener("click", function () {
      applyTheme(currentTheme() === "light" ? "dark" : "light");
    });
    q("#refreshBtn").addEventListener("click", function () {
      S.force = true; S.snapAt = 0; S.ovAt = 0; render();
    });
    var si = q("#searchInput");
    if (si) {
      si.addEventListener("input", function () {
        var v = si.value.trim();
        clearTimeout(searchTimer);
        if (!v) { hideSearch(); return; }
        searchTimer = setTimeout(async function () {
          try {
            await ensureSnap(false);
            var ql = v.toLowerCase();
            var res = (S.snap.items || []).filter(function (r) {
              return r.symbol.toLowerCase().indexOf(ql) >= 0 || String(r.name).toLowerCase().indexOf(ql) >= 0;
            }).slice(0, 8);
            renderSearch(res);
          } catch (e) { hideSearch(); }
        }, 160);
      });
      si.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { si.value = ""; hideSearch(); }
        if (e.key === "Enter") {
          var first = q("#searchResults [data-sym]");
          if (first) { openStock(first.getAttribute("data-sym")); si.value = ""; hideSearch(); }
        }
      });
    }
    document.addEventListener("click", function (e) {
      var star = e.target.closest("[data-watch]");
      if (star) { toggleWatch(star.getAttribute("data-watch")); e.stopPropagation(); return; }

      var view = e.target.closest("[data-view]");
      if (view && e.target.closest("#tabs")) { go(view.dataset.view); return; }

      var page = e.target.closest("[data-page]");
      if (page) { S.page = parseInt(page.dataset.page, 10) || 0; render(); return; }
      var ex = e.target.closest("[data-exchange]");
      if (ex) { S.exchange = ex.dataset.exchange; S.page = 0; render(); return; }
      var grp = e.target.closest("[data-group]");
      if (grp) { S.group = grp.dataset.group; S.page = 0; render(); return; }
      var sec = e.target.closest("[data-sector]");
      if (sec) {
        S.sector = sec.dataset.sector; S.view = "stocks"; S.page = 0; buildTabs(); render(); return;
      }
      var th = e.target.closest("th[data-sort]");
      if (th) {
        var k = th.dataset.sort;
        if (S.sortKey === k) S.sortDir = -S.sortDir; else { S.sortKey = k; S.sortDir = k === "name" || k === "sector" || k === "exchange" || k === "symbol" ? 1 : -1; }
        S.page = 0; render(); return;
      }
      var idx = e.target.closest("[data-idx]");
      if (idx) { openStock(idx.dataset.idx); return; }

      var hmz = e.target.closest("[data-hmz]");
      if (hmz) {
        if (hmz.dataset.hmz === "in") hmZoomAt(1.35);
        else if (hmz.dataset.hmz === "out") hmZoomAt(1 / 1.35);
        else hmReset();
        e.stopPropagation(); return;
      }
      var hmsec = e.target.closest("[data-hmsec]");
      if (hmsec) { hmZoomSector(parseInt(hmsec.dataset.hmsec, 10)); e.stopPropagation(); return; }

      if (e.target.closest("#searchResults")) {
        var sr = e.target.closest("[data-sym]");
        if (sr) { openStock(sr.getAttribute("data-sym")); var si2 = q("#searchInput"); if (si2) si2.value = ""; hideSearch(); return; }
      }
      if (e.target.closest("#searchInput")) return;
      hideSearch();

      var stBtn = e.target.closest("[data-stmt]");
      if (stBtn) { stmtMode = stBtn.dataset.stmt; refreshFin(); e.stopPropagation(); return; }
      var fvBtn = e.target.closest("[data-finv]");
      if (fvBtn) { stmtView = fvBtn.dataset.finv; refreshFin(); e.stopPropagation(); return; }

      if (e.target.closest("a")) return;
      var sym = e.target.closest("[data-sym]");
      if (sym && sym.getAttribute("data-sym")) {
        if (S.heatSuppress) { S.heatSuppress = false; return; }
        openStock(sym.getAttribute("data-sym"));
      }
    });
    window.addEventListener("resize", debounce(function () {
      if (S.view === "sectors" && q("#hm")) renderHeatmap();
      if (modalTV) modalTV.resize();
    }, 150));
    setInterval(tickClock, 30000);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && q("#ov")) closeModal();
    });
  }

  function boot() {
    var t = "dark";
    try { t = localStorage.getItem("sf_theme") === "light" ? "light" : "dark"; } catch (e) { /* ignore */ }
    if (t === "light") document.documentElement.setAttribute("data-theme", "light");
    var b = q("#themeBtn");
    if (b) { b.textContent = t === "light" ? "🌙" : "☀"; b.title = t === "light" ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng"; }
    buildTabs();
    bindEvents();
    tickClock();
    render();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
