/* SmartFlow - ứng dụng giao diện */
(function () {
  "use strict";

  // =========================================================================
  // Tiện ích
  // =========================================================================
  var charts = [];
  var sparks = [];
  var tableRegistry = {};
  var modalCompany = null;
  var stmtMode = "annual";
  var stmtView = "chart";
  var modalTV = null;
  // Mở modal tức thì: shell trước, dữ liệu giá và hồ sơ về sau (cache ngắn hạn).
  var modalSeq = 0;
  var companyTimer = null;
  var companyStart = 0;
  var tickerCache = {};
  var companyCache = {};
  var tickerInflight = {};
  var companyInflight = {};
  var MODAL_CACHE_MS = 5 * 60 * 1000;
  var heatItems = [];
  var heatMetric = "change_pct";
  var compState = {
    data: null, at: 0, group: "all", sector: "", etfGroup: "", exchange: "",
    q: "", sort: "mc", dir: -1, page: 0, size: 50, loading: false
  };

  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, d) {
    if (v === null || v === undefined || !isFinite(v)) return "–";
    d = d === undefined ? 2 : d;
    return Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function big(v) {
    if (v === null || v === undefined || !isFinite(v)) return "–";
    return SFChart.fmtCompact(v);
  }
  // Số tiền kiểu Việt Nam: quy về tỷ / triệu (không dùng "nghìn tỷ")
  function moneyVi(v) {
    if (v === null || v === undefined || !isFinite(v)) return "–";
    var a = Math.abs(v), sign = v < 0 ? "-" : "";
    if (a >= 1e9) {
      var b = a / 1e9;
      var s = b >= 1000
        ? Math.round(b).toLocaleString("de-DE")
        : b.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      return sign + s + " tỷ";
    }
    if (a >= 1e6) return sign + (a / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " triệu";
    return sign + a.toLocaleString("de-DE", { maximumFractionDigits: 0 });
  }
  // Số kiểu Việt Nam (dấu chấm ngăn nghìn, dấu phẩy thập phân)
  function tyNum(v, d) {
    if (v === null || v === undefined || !isFinite(v)) return "–";
    d = d === undefined ? 1 : d;
    return Number(v).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function pct(v, d, signed) {
    if (v === null || v === undefined || !isFinite(v)) return "–";
    d = d === undefined ? 2 : d;
    var s = (v * 100).toFixed(d) + "%";
    if (signed !== false && v > 0) s = "+" + s;
    return s;
  }
  function cls(v) { return v === null || v === undefined || !isFinite(v) ? "flat" : v > 0 ? "up" : v < 0 ? "down" : "flat"; }
  function colorOf(v) { return v === null || !isFinite(v) ? "#787b86" : v > 0 ? "#26a69a" : v < 0 ? "#ef5350" : "#787b86"; }

  // --- Logo: Google favicon (nếu biết domain) -> Parqet -> nvstly -> FMP -> monogram
  // Icon nhận biết nhanh cho ETF ngành / chủ đề (thay cho logo trùng nhau của nhà phát hành)
  var TICKER_ICONS = {
    // 11 nhóm ngành SPDR
    XLK: "💻", XLC: "📡", XLY: "🛍️", XLP: "🧺", XLF: "🏦", XLV: "🏥",
    XLI: "⚙️", XLE: "🛢️", XLB: "⛏️", XLU: "⚡", XLRE: "🏢",
    // Ngành hẹp / chủ đề
    SMH: "🔌", SOXX: "🔌", XBI: "🧬", IBB: "🧬", KRE: "🏦", KBE: "🏦",
    XRT: "🛒", ITA: "✈️", XOP: "🛢️", OIH: "🛢️", GDX: "🪙", GDXJ: "🪙",
    SIL: "🥈", COPX: "🔶", LIT: "🔋", TAN: "☀️", ICLN: "🌱", XME: "⛏️",
    IYR: "🏢", VNQ: "🏢", ITB: "🏗️", XHB: "🏗️", ARKK: "🚀", PPH: "💊",
    // Tài sản
    GLD: "🥇", SLV: "🥈", USO: "🛢️", UNG: "🔥",
    TLT: "📜", IEF: "📜", SHY: "📜", LQD: "📜", HYG: "📜", JNK: "📜", TIP: "📜",
    UUP: "💵", IBIT: "₿", BITO: "₿",
  };

  function iconTile(emoji, size, sym) {
    return '<span class="logo-icon" title="' + esc(sym) + '" style="width:' + size + "px;height:" +
      size + "px;font-size:" + Math.round(size * 0.6) + 'px">' + emoji + "</span>";
  }

  function logoChain(sym, domain) {
    var c = [];
    var plain = !(/^\^/.test(String(sym)) || String(sym).indexOf("=") >= 0 || String(sym).indexOf(".") >= 0 || /-USD$/i.test(String(sym)));
    if (plain) {
      var s = encodeURIComponent(sym);
      // SVG của Parqet là vector -> nét ở mọi kích thước
      c.push("https://assets.parqet.com/logos/symbol/" + s + "?format=svg");
      c.push("https://assets.parqet.com/logos/symbol/" + s + "?format=png&size=512");
      c.push("https://cdn.jsdelivr.net/gh/nvstly/icons/ticker_icons/" + s + ".png");
      c.push("https://financialmodelingprep.com/image-stock/" + s + ".png");
    }
    if (domain) c.push("https://www.google.com/s2/favicons?domain=" + encodeURIComponent(domain) + "&sz=256");
    return c;
  }

  function monogramHTML(sym, size) {
    var s = String(sym || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "?";
    var h = 0;
    for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
    return '<span class="logo-mono" style="width:' + size + "px;height:" + size +
      "px;background:hsl(" + h + ",45%,30%);font-size:" + Math.round(size * 0.38) + 'px">' + esc(s) + "</span>";
  }

  function logoImg(sym, size, domain) {
    size = size || 24;
    if (TICKER_ICONS[sym]) return iconTile(TICKER_ICONS[sym], size, sym);
    var chain = logoChain(sym, domain);
    if (!chain.length) return monogramHTML(sym, size);
    return '<img class="logo" src="' + esc(chain[0]) + '" width="' + size + '" height="' + size +
      '" loading="lazy" referrerpolicy="no-referrer" alt="" data-sym="' + esc(sym) +
      '" data-chain="' + esc(chain.slice(1).join("|")) + '" onerror="sfLogoFail(this)">';
  }
  window.sfLogoFail = function (img) {
    var rest = (img.getAttribute("data-chain") || "").split("|").filter(Boolean);
    if (rest.length) {
      img.setAttribute("data-chain", rest.slice(1).join("|"));
      img.src = rest[0];
      return;
    }
    var size = String(img.getAttribute("width") || 24);
    img.outerHTML = monogramHTML(img.getAttribute("data-sym") || "?", parseInt(size, 10));
  };
  // Logo duy nhất cho mỗi mã: <img> sẽ tự thử chain rồi thay bằng monogram,
  // nên không cần dựng sẵn monogram phía sau (tránh ảnh hưởng bố cục).
  function logoOnlyHTML(sym, size, domain) {
    size = size || 24;
    if (TICKER_ICONS[sym]) return iconTile(TICKER_ICONS[sym], size, sym);
    var chain = logoChain(sym, domain);
    if (!chain.length) return monogramHTML(sym, size);
    return '<img class="logo" src="' + esc(chain[0]) + '" width="' + size + '" height="' + size +
      '" loading="lazy" referrerpolicy="no-referrer" alt="" data-sym="' + esc(sym) +
      '" data-chain="' + esc(chain.slice(1).join("|")) + '" onerror="sfLogoFail(this)">';
  }
  function heatBg(v, full) {
    if (v === null || v === undefined || !isFinite(v)) return "#1e222d";
    var a = Math.min(Math.abs(v) / (full || 0.025), 1);
    a = 0.08 + 0.62 * a;
    return v >= 0 ? "rgba(38,166,154," + a.toFixed(2) + ")" : "rgba(239,83,80," + a.toFixed(2) + ")";
  }
  function barColor(score) {
    return score >= 65 ? "#26a69a" : score >= 50 ? "#66bb6a" : score >= 38 ? "#ff9800" : "#ef5350";
  }
  function toneColor(tone) {
    return { good: "#26a69a", goodish: "#66bb6a", neutral: "#ff9800", badish: "#ff7043", bad: "#ef5350" }[tone] || "#787b86";
  }
  function q(sel, root) { return (root || document).querySelector(sel); }
  function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  async function get(path) {
    var r = await fetch(path, { cache: "no-store" });
    if (!r.ok) {
      var msg = r.statusText;
      try { msg = (await r.json()).detail || msg; } catch (e) { /* ignore */ }
      throw new Error(msg);
    }
    return r.json();
  }

  // =========================================================================
  // AI giải thích (LLM nếu đã cấu hình, không thì phân tích offline)
  // =========================================================================
  var aiPayload = {};

  function aiSettings() {
    try { return JSON.parse(localStorage.getItem("sf_ai") || "{}") || {}; } catch (e) { return {}; }
  }
  function aiCfg() {
    var s = aiSettings();
    if (!s.base && !s.key) return null;
    return { base: s.base || "", model: s.model || "", key: s.key || "" };
  }
  function aiBox(id, label) {
    return '<div class="ai-row"><button class="ai-btn" data-ai="' + id + '">✨ ' +
      esc(label || "Giải thích") + '</button><div class="ai-out" id="ai-' + id + '"></div></div>';
  }

  async function runAi(id, btn) {
    var fn = aiPayload[id];
    if (!fn) return;
    var out = document.getElementById("ai-" + id);
    var row = document.getElementById("row_" + id);
    if (row) row.style.display = "table-row";
    if (btn) btn.disabled = true;
    if (out) out.innerHTML = '<span class="spinner"></span> <span class="muted">Đang phân tích…</span>';
    try {
      var r = await fetch("/api/explain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payload: fn(), llm: aiCfg() }),
      });
      var d = await r.json();
      if (!r.ok) throw new Error(d.detail || r.statusText);
      var badge = d.engine === "llm"
        ? '<span class="badge ai">AI · ' + esc(d.model || "LLM") + "</span>"
        : '<span class="badge">phân tích offline</span>';
      var warn = d.warning ? '<div class="note" style="margin-top:6px">' + esc(d.warning) + "</div>" : "";
      if (out) out.innerHTML = badge + '<div class="ai-text">' + esc(d.text) + "</div>" + warn;
    } catch (err) {
      if (out) out.innerHTML = '<div class="note">Không phân tích được: ' + esc(err.message) + "</div>";
    }
    if (btn) btn.disabled = false;
  }

  function openAiSettings() {
    var s = aiSettings();
    var root = q("#modalRoot");
    root.innerHTML = '<div class="overlay" id="ov2"><div class="modal" style="max-width:540px">' +
      '<div class="modal-head"><div><div class="sym" style="font-size:18px">✨ Cấu hình AI</div>' +
      '<div class="nm">Để trống để dùng bộ phân tích offline có sẵn.</div></div>' +
      '<button class="btn" id="aiClose">Đóng ✕</button></div>' +
      '<div class="field"><label>Base URL (tương thích OpenAI)</label><input id="aiBase" placeholder="https://api.openai.com/v1" value="' + esc(s.base || "") + '"></div>' +
      '<div class="field"><label>Model</label><input id="aiModel" placeholder="gpt-4o-mini" value="' + esc(s.model || "") + '"></div>' +
      '<div class="field"><label>API key (chỉ lưu trong trình duyệt)</label><input id="aiKey" type="password" placeholder="sk-..." value="' + esc(s.key || "") + '"></div>' +
      '<div class="note">OpenAI → <b>https://api.openai.com/v1</b> · DeepSeek → <b>https://api.deepseek.com/v1</b> · Groq → <b>https://api.groq.com/openai/v1</b> · Ollama local → <b>http://localhost:11434/v1</b> (không cần key).</div>' +
      '<div style="display:flex;gap:8px;margin-top:12px"><button class="btn primary" id="aiSave">Lưu</button>' +
      '<button class="btn" id="aiClear">Xoá cấu hình</button></div></div></div>';
    q("#aiClose").onclick = closeModal;
    q("#ov2").onclick = function (e) { if (e.target.id === "ov2") closeModal(); };
    q("#aiSave").onclick = function () {
      localStorage.setItem("sf_ai", JSON.stringify({
        base: q("#aiBase").value.trim(),
        model: q("#aiModel").value.trim(),
        key: q("#aiKey").value.trim(),
      }));
      closeModal();
    };
    q("#aiClear").onclick = function () { localStorage.removeItem("sf_ai"); closeModal(); };
  }

  function flushSparks() {
    sparks.forEach(function (s) {
      var el = document.querySelector('[data-spark="' + s.id + '"]');
      if (el) SFChart.sparkline(el, s.data, s.color, s.h || 30);
    });
    sparks = [];
  }
  function flushCharts() {
    charts.forEach(function (c) { c.resize(); });
  }

  function mkChart(el, cfg) {
    if (!el) return null;
    var c = new SFChart.Chart(el, cfg);
    charts.push(c);
    return c;
  }

  // =========================================================================
  // Bảng dữ liệu có sắp xếp
  // =========================================================================
  function makeTable(id, cols, rows, sortKey, sortDir) {
    tableRegistry[id] = { cols: cols, rows: rows, key: sortKey || cols[0].key, dir: sortDir || -1, id: id };
    return '<div class="tbl-wrap"><table id="' + id + '"></table></div>';
  }
  function paintTable(id) {
    var t = tableRegistry[id];
    var el = document.getElementById(id);
    if (!t || !el) return;
    var rows = t.rows.slice().sort(function (a, b) {
      var av = a[t.key], bv = b[t.key];
      var an = av === null || av === undefined || (typeof av === "number" && !isFinite(av));
      var bn = bv === null || bv === undefined || (typeof bv === "number" && !isFinite(bv));
      if (an && bn) return 0;
      if (an) return 1;
      if (bn) return -1;
      if (typeof av === "string" || typeof bv === "string") return String(av).localeCompare(String(bv)) * t.dir;
      return (av - bv) * t.dir;
    });
    var head = t.cols.map(function (c) {
      var sorted = c.key === t.key;
      return '<th data-table="' + id + '" data-key="' + c.key + '" class="' +
        (c.nosort ? "no-sort " : "") + (sorted ? "sorted" : "") + '">' +
        esc(c.label) + (sorted ? (t.dir > 0 ? " ▲" : " ▼") : "") + "</th>";
    }).join("");
    var body = rows.map(function (r) {
      return '<tr data-sym="' + esc(r.symbol || "") + '">' + t.cols.map(function (c) {
        var v = r[c.key];
        var content = c.fmt ? c.fmt(v, r) : esc(v === null || v === undefined ? "–" : v);
        var klass = c.cls ? c.cls(v, r) : "";
        if (c.key === "change_pct") {
          klass = "";
          content = (v === null || v === undefined || !isFinite(v)) ? "–"
            : '<span class="chg-badge ' + cls(v) + '">' + content + "</span>";
        }
        return '<td class="' + klass + '">' + content + "</td>";
      }).join("") + "</tr>";
    }).join("");
    el.innerHTML = "<thead><tr>" + head + "</tr></thead><tbody>" + body + "</tbody>";
  }

  // =========================================================================
  // Cột dùng chung
  // =========================================================================
  var COL = {
    symbol: {
      key: "symbol", label: "Mã",
      fmt: function (v) {
        return '<span class="tbl-sym">' + logoOnlyHTML(v, 24) + "<b>" + esc(v) + "</b></span>";
      },
      cls: function () { return "symcell"; }
    },
    name: { key: "name", label: "Tên", fmt: function (v) { return '<span class="muted">' + esc(v || "") + "</span>"; }, cls: function () { return "muted"; } },
    price: { key: "price", label: "Giá", fmt: function (v) { return num(v); } },
    chg: { key: "change_pct", label: "1D", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
    r1w: { key: "r1w", label: "1T", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
    r1m: { key: "r1m", label: "1Th", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
    r3m: { key: "r3m", label: "3Th", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
    r6m: { key: "r6m", label: "6Th", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
    rytd: { key: "rytd", label: "YTD", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
    r1y: { key: "r1y", label: "1N", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
    dist_ma50: { key: "dist_ma50", label: "%MA50", fmt: function (v) { return pct(v, 1); }, cls: function (v) { return cls(v); } },
    dist_ma200: { key: "dist_ma200", label: "%MA200", fmt: function (v) { return pct(v, 1); }, cls: function (v) { return cls(v); } },
    rsi14: { key: "rsi14", label: "RSI", fmt: function (v) { return num(v, 0); }, cls: function (v) { return v > 70 ? "down" : v < 30 ? "up" : "flat"; } },
    rel_volume: { key: "rel_volume", label: "KL tương đối", fmt: function (v) { return v === null || !isFinite(v) ? "–" : v.toFixed(2) + "×"; }, cls: function (v) { return v >= 1.5 ? "up" : "flat"; } },
    volume: { key: "volume", label: "Khối lượng", fmt: function (v) { return big(v); } },
    dollar_volume: { key: "dollar_volume", label: "Giá trị GD", fmt: function (v) { return v ? "$" + moneyVi(v) : "–"; } },
    aum: { key: "aum", label: "Tài sản (AUM)", fmt: function (v) { return v ? "$" + moneyVi(v) : "–"; } },
    premium: { key: "premium", label: "Chênh NAV", fmt: function (v) { return v === null || v === undefined ? "–" : (v * 10000).toFixed(1) + " bp"; }, cls: function (v) { return cls(v); } },
    vol20: { key: "vol20", label: "Vol 20D", fmt: function (v) { return pct(v, 1, false); } },
  };

  // =========================================================================
  // Header: tab, trạng thái, tìm kiếm, auto refresh
  // =========================================================================
  var TABS = [
    ["overview", "Tổng quan"],
    ["trending", "Xu hướng"],
    ["sectors", "Ngành"],
    ["companies", "TradFi"],
    ["etfs", "ETF"],
    ["breadth", "Độ rộng"],
    ["options", "Quyền chọn"],
    ["macro", "Vĩ mô"],
    ["fred", "FRED"],
    ["watchlist", "Theo dõi"],
  ];

  var state = {
    view: "overview",
    refreshSec: 60,
    left: 60,
    optionsSym: "SPY",
    watchlist: null,
    liveStatus: null,
  };

  function loadWatchlist() {
    try {
      var w = JSON.parse(localStorage.getItem("sf_watchlist") || "null");
      if (Array.isArray(w) && w.length) return w;
    } catch (e) { /* ignore */ }
    return ["SPY", "QQQ", "NVDA", "AAPL", "MSFT", "GOOGL", "GLD", "TLT", "HYG", "IBIT"];
  }
  function saveWatchlist() { localStorage.setItem("sf_watchlist", JSON.stringify(state.watchlist)); }

  function buildTabs() {
    q("#tabs").innerHTML = TABS.map(function (t) {
      return '<button data-view="' + t[0] + '" class="' + (state.view === t[0] ? "active" : "") + '">' + t[1] + "</button>";
    }).join("");
  }

  function setStatus(s) {
    state.liveStatus = s;
    var el = q("#mktStatus");
    el.className = "pill " + s.state;
    el.innerHTML = '<span class="dot"></span><span>' + esc(s.label) + " · " + esc(s.now_et.slice(11, 16)) + " ET</span>";
  }

  // =========================================================================
  // View: Tổng quan
  // =========================================================================
  async function viewOverview() {
      var view = q("#view");
      var data = await get("/api/overview");
      setStatus(data.status);

      var regime = data.regime || {};
      var b = data.breadth || {};
      var m = data.macro || {};
      var secs = data.sectors || [];
      var assets = data.assets || [];
      var tickers = data.tickers || [];

      aiPayload["regime"] = function () {
        return { kind: "regime", title: "Chế độ thị trường Mỹ", score: regime.score, label: regime.label, parts: regime.parts };
      };

      function findTick(sym) {
        for (var i = 0; i < tickers.length; i++) if (tickers[i].symbol === sym) return tickers[i];
        return null;
      }
      var vix = findTick("^VIX");
      var dxy = findTick("DX-Y.NYB");
      var btc = findTick("BTC-USD");
      var gold = findTick("GC=F");
      var tnx = findTick("^TNX");
      var oil = findTick("CL=F");

      function macroVal(key, suffix, dec) {
        var o = m[key];
        if (!o || o.value === null || o.value === undefined) return "–";
        var s = num(o.value, dec === undefined ? 2 : dec) + (suffix || "");
        if (o.change_1w !== null && o.change_1w !== undefined) {
          s += ' <span class="' + cls(o.change_1w) + '" style="font-size:10.5px">1T ' + num(o.change_1w, 2) + "</span>";
        }
        return s;
      }

      var adv = b.advancers || 0;
      var dec = b.decliners || 0;
      var advTotal = Math.max(1, adv + dec);
      var advPct = Math.round((adv / advTotal) * 100);
      var phases = [
        ["pre", "Trước giờ", "04:00 – 09:30"],
        ["open", "Mở cửa", "09:30 – 16:00"],
        ["after", "Sau giờ", "16:00 – 20:00"],
        ["closed", "Đóng cửa", "20:00 – 04:00"]
      ];
      var state = data.status.state;
      var html = "";

      /* ---------------------------------------------------------------- HERO */
      html += '<div class="ov-hero section">';

      html += '<div class="card ov-session">' +
        '<div class="ov-card-head"><span class="ov-eyebrow">PHIÊN GIAO DỊCH MỸ</span>' +
        '<span class="pill ' + state + '"><span class="dot"></span>' + esc(data.status.is_holiday ? "Ngày lễ" : data.status.label) + "</span></div>" +
        '<div class="ov-session-time">' + esc(data.status.now_et.slice(11, 16)) + " ET <span>· " + esc(data.status.now_et.slice(0, 10)) + "</span></div>" +
        '<div class="ov-phases">' + phases.map(function (p) {
          return '<div class="ov-phase ' + (state === p[0] ? "active " + p[0] : "") + '">' +
            "<b>" + p[1] + "</b><span>" + p[2] + "</span></div>";
        }).join("") + "</div>" +
        '<div class="ov-session-foot">Dữ liệu trễ 10–15 phút · giờ New York</div></div>';

      html += '<div class="card ov-regime">' +
        '<div class="ov-card-head"><span class="ov-eyebrow">CHẾ ĐỘ THỊ TRƯỜNG</span>' +
        '<span class="ov-big" style="color:' + toneColor(regime.tone) + '">' + (regime.score === undefined ? "–" : regime.score) + "</span></div>" +
        '<div class="ov-regime-label" style="color:' + toneColor(regime.tone) + '">' + esc(regime.label || "–") + "</div>" +
        '<div class="bars ov-bars">' + (regime.parts || []).map(function (p) {
          return '<div class="bar-row" title="' + esc(p.detail) + '"><span class="ov-bar-name">' + esc(p.name) + "</span>" +
            '<div class="bar-track"><div class="bar-fill" style="width:' + p.score + "%;background:" + barColor(p.score) + '"></div></div>' +
            '<span class="mono">' + p.score + "</span></div>";
        }).join("") + "</div>" +
        '<div class="ov-mini-note">' + esc((regime.parts || []).map(function (p) { return p.name; }).join(" · ")) + "</div></div>";

      html += '<div class="card ov-breadth">' +
        '<div class="ov-card-head"><span class="ov-eyebrow">ĐỘ RỘNG THỊ TRƯỜNG</span>' +
        '<span class="ov-big ' + (b.pct_above_ma50 >= 50 ? "up" : "down") + '">' + num(b.pct_above_ma50, 1) + "%</span></div>" +
        '<div class="ov-sub">mã trên MA50 · ' + (b.n_symbols || "–") + " mã theo dõi</div>" +
        '<div class="ov-advbar"><div class="adv" style="width:' + advPct + '%"></div><div class="dec" style="width:' + (100 - advPct) + '%"></div></div>' +
        '<div class="ov-advlbl"><span class="up">' + adv + ' tăng</span><span class="down">' + dec + " giảm</span></div>" +
        '<div class="ov-grid2">' +
          '<div class="ov-mini"><span>MA20</span><b class="' + (b.pct_above_ma20 >= 50 ? "up" : "down") + '">' + num(b.pct_above_ma20, 1) + "%</b></div>" +
          '<div class="ov-mini"><span>MA200</span><b class="' + (b.pct_above_ma200 >= 50 ? "up" : "down") + '">' + num(b.pct_above_ma200, 1) + "%</b></div>" +
          '<div class="ov-mini"><span>Đỉnh 52T</span><b class="up">' + (b.new_highs || 0) + "</b></div>" +
          '<div class="ov-mini"><span>Đáy 52T</span><b class="down">' + (b.new_lows || 0) + "</b></div>" +
        "</div></div>";

      html += '<div class="card ov-vol">' +
        '<div class="ov-card-head"><span class="ov-eyebrow">BIẾN ĐỘNG &amp; RỦI RO</span>' +
        '<span class="ov-sub">VIX · USD · lãi suất</span></div>' +
        '<div class="ov-grid2 ov-vol-grid">' +
          '<div class="ov-mini"><span>VIX</span><b>' + (vix ? num(vix.price, 2) : "–") + '</b><i class="' + (vix ? cls(vix.change_pct) : "") + '">' + (vix ? pct(vix.change_pct, 2) : "") + "</i></div>" +
          '<div class="ov-mini"><span>DXY</span><b>' + (dxy ? num(dxy.price, 2) : "–") + '</b><i class="' + (dxy ? cls(dxy.change_pct) : "") + '">' + (dxy ? pct(dxy.change_pct, 2) : "") + "</i></div>" +
          '<div class="ov-mini"><span>10Y</span><b>' + (m.DGS10 ? num(m.DGS10.value, 2) + "%" : tnx ? num(tnx.price, 2) + "%" : "–") + "</b></div>" +
          '<div class="ov-mini"><span>10Y–2Y</span><b class="' + (m.T10Y2Y ? cls(m.T10Y2Y.value) : "") + '">' + (m.T10Y2Y ? num(m.T10Y2Y.value, 2) + "%" : "–") + "</b></div>" +
        "</div>" +
        '<div class="ov-vol-bottom">' + (btc ? '<span><i>₿</i> BTC ' + num(btc.price, 0) + ' <b class="' + cls(btc.change_pct) + '">' + pct(btc.change_pct, 1) + "</b></span>" : "") +
        (gold ? '<span><i>◉</i> Vàng ' + num(gold.price, 0) + ' <b class="' + cls(gold.change_pct) + '">' + pct(gold.change_pct, 1) + "</b></span>" : "") +
        (oil ? '<span><i>◍</i> WTI ' + num(oil.price, 1) + ' <b class="' + cls(oil.change_pct) + '">' + pct(oil.change_pct, 1) + "</b></span>" : "") + "</div>" +
        "</div>";

      html += "</div>";

      /* ----------------------------------------------------------- BENCHMARKS */
      html += '<div class="section"><div class="section-title">Chỉ số chính <span class="section-sub">ETF đại diện · cập nhật liên tục</span></div><div class="grid g-auto">';
      data.benchmarks.forEach(function (bk, i) { html += statCard(bk, bk.name, "bk" + i); });
      html += "</div></div>";

      /* --------------------------------------------------------- ANALYTICS ROW */
      html += '<div class="grid g-3 section">';

      var maxSector = 0.0001;
      secs.forEach(function (x) { maxSector = Math.max(maxSector, Math.abs(x.change_pct || 0)); });
      html += '<div class="card"><h3>Sức mạnh ngành <span class="sub">1 ngày · 1 tháng</span></h3>' +
        '<div class="sector-head"><span>Ngành</span><span></span><span>1D</span><span>1M</span></div><div class="sector-list">' +
        secs.map(function (s) {
          var w = Math.min(100, Math.abs(s.change_pct || 0) / maxSector * 100);
          return '<div class="sector-row" data-sym="' + esc(s.symbol) + '">' +
            '<div class="sector-name"><b>' + esc(s.symbol) + "</b><span>" + esc(s.name) + "</span></div>" +
            '<div class="sector-track"><div class="sector-fill ' + cls(s.change_pct) + '" style="width:' + w + '%"></div></div>' +
            '<span class="sector-chg ' + cls(s.change_pct) + '">' + pct(s.change_pct, 2) + "</span>" +
            '<span class="sector-r1m ' + cls(s.r1m) + '">' + pct(s.r1m, 1) + "</span></div>";
        }).join("") + "</div></div>";

      html += '<div class="card"><h3>Độ rộng chi tiết <span class="sub">MA20 · MA50 · MA200</span></h3>' +
        [["Trên MA20", b.pct_above_ma20], ["Trên MA50", b.pct_above_ma50], ["Trên MA200", b.pct_above_ma200]].map(function (r) {
          var v = r[1] === undefined || r[1] === null ? 0 : r[1];
          return '<div class="ov-meter"><div class="ov-meter-head"><span>' + r[0] + "</span><b>" + num(r[1], 1) + "%</b></div>" +
            '<div class="ov-meter-track"><div class="ov-meter-fill" style="width:' + v + "%;background:" + (v >= 50 ? "var(--up)" : "var(--down)") + '"></div></div></div>';
        }).join("") +
        '<div class="ov-stats">' +
          '<div><span>Tỷ lệ tăng/giảm</span><b>' + num(b.adv_ratio, 2) + "</b></div>" +
          '<div><span>Đỉnh / Đáy 52T</span><b><span class="up">' + (b.new_highs || 0) + '</span> / <span class="down">' + (b.new_lows || 0) + "</span></b></div>" +
          '<div><span>Mã theo dõi</span><b>' + (b.n_symbols || "–") + "</b></div>" +
        "</div></div>";

      html += '<div class="card"><h3>Lãi suất &amp; hàng hoá <span class="sub">FRED · thị trường</span></h3>' +
        kv("Lợi suất 10 năm", m.DGS10 ? macroVal("DGS10", "%", 2) : tnx ? num(tnx.price, 2) + "%" : "–") +
        kv("Lợi suất 2 năm", macroVal("DGS2", "%", 2)) +
        kv("Chênh lệch 10Y–2Y", macroVal("T10Y2Y", "%", 2)) +
        kv("Chênh lệch 10Y–3M", macroVal("T10Y3M", "%", 2)) +
        kv("Lợi suất thực 10Y", macroVal("DFII10", "%", 2)) +
        kv(m.BAMLH0A0HYM2 && m.BAMLH0A0HYM2.proxy ? "Tín dụng (ETF)" : "HY OAS", macroVal("BAMLH0A0HYM2", m.BAMLH0A0HYM2 && m.BAMLH0A0HYM2.proxy ? "" : "%", 2)) +
        '<div class="note" style="margin-top:10px">Nguồn: ' + esc(m._source || "FRED") + "</div></div>";

      html += "</div>";

      /* --------------------------------------------------------------- ASSETS */
      html += '<div class="section"><div class="section-title">Tài sản tham chiếu <span class="section-sub">hàng hoá · trái phiếu · tiền tệ · crypto</span></div><div class="grid g-auto">';
      assets.forEach(function (a, i) {
        if (a.spark) sparks.push({ id: "oa" + i, data: a.spark, color: colorOf(a.change_pct), h: 30 });
        html += '<div class="stat asset" data-sym="' + esc(a.symbol) + '">' +
          '<div class="stat-head">' + logoImg(a.symbol, 30) +
          '<div><div class="lbl">' + esc(a.label) + '</div><div class="sym">' + esc(a.symbol) + " · " + esc(a.category || "") + "</div></div></div>" +
          '<div class="px">' + num(a.price, 2) + "</div>" +
          '<div class="chg ' + cls(a.change_pct) + '">' + pct(a.change_pct, 2) + "</div>" +
          (a.spark ? '<canvas data-spark="oa' + i + '"></canvas>' : "") + "</div>";
      });
      html += "</div></div>";

      html += '<div class="section"><div class="section-title">Biến động mạnh trong phiên</div><div class="grid g-2" id="moversBox"><div class="card">Đang tải...</div></div></div>';

      view.innerHTML = html;
      flushSparks();

      get("/api/movers").then(function (mv) {
        var box = q("#moversBox");
        if (!box) return;
        var cols = [
          COL.symbol, COL.name,
          { key: "price", label: "Giá", fmt: function (v) { return num(v); } },
          { key: "change_pct", label: "%", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
          { key: "volume", label: "KL", fmt: function (v) { return big(v); } }
        ];
        box.innerHTML =
          '<div class="card"><h3>Tăng mạnh nhất</h3>' + makeTable("mv_gainers", cols, mv.gainers || [], "change_pct", -1) + "</div>" +
          '<div class="card"><h3>Giảm mạnh nhất</h3>' + makeTable("mv_losers", cols, mv.losers || [], "change_pct", 1) + "</div>";
        paintTable("mv_gainers");
        paintTable("mv_losers");
      }).catch(function (e) { var box = q("#moversBox"); if (box) box.innerHTML = '<div class="card">Không lấy được dữ liệu: ' + esc(e.message) + "</div>"; });
    }

  function statCard(item, label, id) {
    if (item.spark) sparks.push({ id: id, data: item.spark, color: colorOf(item.change_pct), h: 32 });
    return '<div class="stat" data-sym="' + esc(item.symbol) + '">' +
      '<div class="stat-head">' + logoImg(item.symbol, 34, item.domain) +
      '<div><div class="lbl">' + esc(label) + '</div><div class="sym">' + esc(item.symbol) + "</div></div></div>" +
      '<div class="px">' + num(item.price, 2) + "</div>" +
      '<div class="chg ' + cls(item.change_pct) + '">' + pct(item.change_pct, 2) + "</div>" +
      (item.spark ? '<canvas data-spark="' + id + '"></canvas>' : "") +
      "</div>";
  }

  function kv(k, v) { return '<div class="kv"><span class="k">' + esc(k) + '</span><span class="v">' + v + "</span></div>"; }

  // =========================================================================
  // Treemap kiểu TradingView
  // =========================================================================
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
        var rowH = sum / rw;
        var ox = rx;
        for (var k = 0; k < row.length; k++) {
          var rwI = row[k].area / rowH;
          out.push({ item: row[k].item, x: ox, y: ry, w: rwI, h: rowH });
          ox += rwI;
        }
        ry += rowH; rh -= rowH;
      } else {
        var rowW = sum / rh;
        var oy = ry;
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

  // ----- Bản đồ nhiệt theo ngành + zoom/pan -----
  var heatView = null;          // layout + transform hiện tại
  var heatSuppressClick = false;
  var heatRaf = 0;

  function hmClamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function heatGroup(items) {
    var map = {};
    items.forEach(function (it) {
      var key = it.sec || "Khác";
      var g = map[key];
      if (!g) g = map[key] = { key: key, name: it.sec_vi || key, size: 0, items: [], change: 0 };
      g.items.push(it);
      g.size += Math.max(1, it.size || 1);
    });
    var out = [];
    Object.keys(map).forEach(function (k) {
      var g = map[k], num = 0, den = 0;
      g.items.forEach(function (it) {
        var w = Math.max(1, it.size || 1);
        var v = it[heatMetric];
        if (v !== null && v !== undefined && isFinite(v)) { num += v * w; den += w; }
      });
      g.change = den ? num / den : 0;
      out.push(g);
    });
    out.sort(function (a, b) { return b.size - a.size; });
    return out;
  }

  function heatLayout() {
    var el = document.getElementById("hm");
    if (!el || !heatItems.length) return null;
    var W = Math.max(320, el.clientWidth || 1000);
    var H = Math.max(440, Math.min(760, Math.round(W * 0.56)));
    el.style.height = H + "px";
    var groups = heatGroup(heatItems);
    var secRects = squarify(groups.map(function (g) { return { item: g, value: g.size }; }), 0, 0, W, H);
    var GAP = 3;
    var sectors = [], cells = [];
    secRects.forEach(function (sr) {
      var g = sr.item;
      var sx = sr.x + GAP / 2, sy = sr.y + GAP / 2;
      var sw = Math.max(1, sr.w - GAP), sh = Math.max(1, sr.h - GAP);
      sectors.push({ g: g, x: sx, y: sy, w: sw, h: sh });
      var inner = squarify(g.items.map(function (x) { return { item: x, value: Math.max(1, x.size || 1) }; }), sx, sy, sw, sh);
      inner.forEach(function (r) {
        cells.push({ it: r.item, sec: g, x: r.x, y: r.y, w: r.w, h: r.h });
      });
    });
    return { W: W, H: H, groups: groups, sectors: sectors, cells: cells, scale: 1, ox: 0, oy: 0, el: el };
  }

  function hmFontFor(w, h) { return hmClamp(Math.sqrt(w * h) / 6.2, 9, 19); }

  function hmApply() {
    var V = heatView;
    if (!V) return;
    var s = V.scale, ox = V.ox, oy = V.oy, W = V.W, H = V.H;
    function sx(wx) { return (wx - ox) * s; }
    V.secEls.forEach(function (o, i) {
      var r = V.sectors[i];
      var x = sx(r.x), y = sx(r.y), w = r.w * s, h = r.h * s;
      var vis = x + w > -60 && x < W + 60 && y + h > -60 && y < H + 60;
      o.el.style.display = vis ? "" : "none";
      if (!vis) return;
      o.el.style.left = x.toFixed(1) + "px";
      o.el.style.top = y.toFixed(1) + "px";
      o.el.style.width = Math.max(0.5, w).toFixed(1) + "px";
      o.el.style.height = Math.max(0.5, h).toFixed(1) + "px";
      o.name.style.display = (w > 52 && h > 26) ? "" : "none";
    });
    V.cellEls.forEach(function (o, i) {
      var c = V.cells[i];
      var x = sx(c.x), y = sx(c.y);
      var w = c.w * s, h = c.h * s;
      if (x > W || y > H || x + w < -1 || y + h < -1) {
        if (o.el.style.display !== "none") o.el.style.display = "none";
        return;
      }
      var e = o.el;
      if (e.style.display === "none") e.style.display = "";
      var iw = Math.max(0.5, w - 1), ih = Math.max(0.5, h - 1);
      e.style.left = x.toFixed(1) + "px";
      e.style.top = y.toFixed(1) + "px";
      e.style.width = iw.toFixed(1) + "px";
      e.style.height = ih.toFixed(1) + "px";
      var showSym = iw >= 24 && ih >= 12;
      var showLogo = iw >= 32 && ih >= 40;
      var showPct = iw >= 30 && ih >= 30;
      o.sym.style.display = showSym ? "" : "none";
      o.logo.style.display = showLogo ? "" : "none";
      o.pct.style.display = showPct ? "" : "none";
      if (showSym) o.sym.style.fontSize = hmFontFor(iw, ih).toFixed(1) + "px";
      if (showPct) o.pct.style.fontSize = hmClamp(hmFontFor(iw, ih) * 0.72, 8, 13).toFixed(1) + "px";
    });
  }

  function hmSchedule() {
    if (heatRaf) return;
    heatRaf = requestAnimationFrame(function () { heatRaf = 0; hmApply(); });
    // Fallback: rAF có thể bị hoãn ở tab nền — vẫn đảm bảo áp dụng thay đổi.
    setTimeout(function () {
      if (heatRaf) { cancelAnimationFrame(heatRaf); heatRaf = 0; hmApply(); }
    }, 60);
  }

  function hmClampPan() {
    var V = heatView;
    if (!V) return;
    V.scale = hmClamp(V.scale, 1, 18);
    var vw = V.W / V.scale, vh = V.H / V.scale;
    V.ox = hmClamp(V.ox, 0, V.W - vw);
    V.oy = hmClamp(V.oy, 0, V.H - vh);
  }

  function hmZoomAt(factor, mx, my) {
    var V = heatView;
    if (!V) return;
    if (mx === undefined) { mx = V.W / 2; my = V.H / 2; }
    var wx = V.ox + mx / V.scale, wy = V.oy + my / V.scale;
    V.scale = hmClamp(V.scale * factor, 1, 18);
    V.ox = wx - mx / V.scale;
    V.oy = wy - my / V.scale;
    hmClampPan();
    hmSchedule();
  }

  function hmResetView() {
    if (!heatView) return;
    heatView.scale = 1; heatView.ox = 0; heatView.oy = 0;
    hmSchedule();
  }

  function hmZoomSector(i) {
    var V = heatView;
    if (!V || !V.sectors[i]) return;
    var r = V.sectors[i];
    var target = Math.min(V.W / Math.max(1, r.w), V.H / Math.max(1, r.h)) * 0.9;
    V.scale = hmClamp(target, 1, 18);
    V.ox = r.x + r.w / 2 - V.W / (2 * V.scale);
    V.oy = r.y + r.h / 2 - V.H / (2 * V.scale);
    hmClampPan();
    hmSchedule();
  }

  function hmLogo(sym) {
    return logoOnlyHTML(sym, 18)
      .replace('class="logo"', 'class="logo hm-logo-img"')
      .replace('class="logo-mono"', 'class="logo-mono hm-logo-img"')
      .replace('class="logo-icon"', 'class="logo-icon hm-logo-img"');
  }

  function hmBind(el) {
    if (el.__hmBound) return;
    el.__hmBound = true;
    el.addEventListener("wheel", function (e) {
      if (!heatView) return;
      e.preventDefault();
      var r = el.getBoundingClientRect();
      hmZoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    el.addEventListener("mousedown", function (e) {
      if (e.button !== 0 || !heatView) return;
      if (e.target.closest("[data-hmz]")) return;
      heatSuppressClick = false;
      heatView.drag = { x: e.clientX, y: e.clientY, ox: heatView.ox, oy: heatView.oy, moved: false };
    });
    el.addEventListener("dblclick", function (e) {
      if (e.target.closest(".hm-cell") || e.target.closest("[data-hmz]")) return;
      hmResetView();
    });
    if (!window.__hmWinBound) {
      window.__hmWinBound = true;
      window.addEventListener("mousemove", function (e) {
        var V = heatView;
        if (!V || !V.drag) return;
        var dx = e.clientX - V.drag.x, dy = e.clientY - V.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) V.drag.moved = true;
        V.ox = V.drag.ox - dx / V.scale;
        V.oy = V.drag.oy - dy / V.scale;
        hmClampPan();
        V.el.style.cursor = "grabbing";
        hmSchedule();
      });
      window.addEventListener("mouseup", function () {
        var V = heatView;
        if (!V || !V.drag) return;
        if (V.drag.moved) heatSuppressClick = true;
        V.drag = null;
        V.el.style.cursor = "";
      });
    }
  }

  function renderHeatmap() {
    var el = document.getElementById("hm");
    if (!el) return;
    if (!heatItems.length) {
      el.style.height = "auto";
      el.innerHTML = '<div class="note" style="padding:16px">Không có dữ liệu bản đồ nhiệt.</div>';
      return;
    }
    var V = heatLayout();
    if (!V) return;
    heatView = V;
    var full = heatMetric === "change_pct" ? 0.03 : heatMetric === "r1w" ? 0.06 : 0.10;
    var html = "";

    V.sectors.forEach(function (s, i) {
      html += '<div class="hm-sec" data-hmsec="' + i + '" style="left:' + s.x.toFixed(1) + "px;top:" +
        s.y.toFixed(1) + "px;width:" + s.w.toFixed(1) + "px;height:" + s.h.toFixed(1) + 'px">' +
        '<span class="hm-sec-name" data-hmsec="' + i + '" title="Phóng to ngành ' + esc(s.g.name) + '" style="display:none">' + esc(s.g.name) +
        " <i>" + pct(s.g.change, 1) + "</i></span></div>";
    });

    V.cells.forEach(function (c, i) {
      var x = c.it;
      var v = x[heatMetric];
      if (v === null || v === undefined || !isFinite(v)) v = 0;
      var a = 0.18 + 0.72 * Math.min(Math.abs(v) / full, 1);
      var bg = v >= 0 ? "rgba(38,166,154," + a.toFixed(2) + ")" : "rgba(239,83,80," + a.toFixed(2) + ")";
      html += '<div class="hm-cell" data-idx="' + i + '" data-sym="' + esc(x.symbol) + '" title="' +
        esc(x.symbol) + (x.mktcap ? " · $" + moneyVi(x.mktcap) : "") + " · " + pct(v, 2) + " · " +
        esc(c.sec.name) + '" style="left:' + c.x.toFixed(1) + "px;top:" + c.y.toFixed(1) + "px;width:" +
        Math.max(1, c.w - 1).toFixed(1) + "px;height:" + Math.max(1, c.h - 1).toFixed(1) +
        "px;background:" + bg + '">' +
        '<span class="hm-logo" style="display:none">' + hmLogo(x.symbol) + "</span>" +
        '<span class="hm-sym" style="display:none">' + esc(x.symbol) + "</span>" +
        '<span class="hm-pct" style="display:none">' + pct(v, 2) + "</span>" +
        "</div>";
    });

    el.innerHTML = html;
    var secNodes = el.querySelectorAll(".hm-sec");
    var cellNodes = el.querySelectorAll(".hm-cell");
    V.secEls = [];
    for (var si = 0; si < secNodes.length; si++) {
      V.secEls.push({ el: secNodes[si], name: secNodes[si].querySelector(".hm-sec-name") });
    }
    V.cellEls = [];
    for (var ci = 0; ci < cellNodes.length; ci++) {
      var node = cellNodes[ci];
      V.cellEls.push({
        el: node,
        logo: node.querySelector(".hm-logo"),
        sym: node.querySelector(".hm-sym"),
        pct: node.querySelector(".hm-pct"),
      });
    }
    hmBind(el);
    hmApply();
  }

  // =========================================================================
  // View: Ngành
  // =========================================================================
  async function viewSectors() {
    var view = q("#view");
    var d = await get("/api/sectors");
    var hm = null;
    try { hm = await get("/api/heatmap"); } catch (e) { hm = null; }
    heatItems = (hm && hm.items) || [];
    var html = "";

    html += '<div class="card section"><h3>Bản đồ nhiệt thị trường <span class="sub">' +
      (hm ? hm.count + " mã · " + hm.with_cap + " có vốn hoá" : "") + "</span></h3>" +
      '<div class="hm-toolbar"><div class="chips">' +
      [["change_pct", "1 ngày"], ["r1w", "1 tuần"], ["r1m", "1 tháng"]].map(function (m) {
        return '<span class="chip' + (heatMetric === m[0] ? " active" : "") + '" data-hm="' + m[0] + '">' + m[1] + "</span>";
      }).join("") + "</div>" +
      '<div class="hm-zoomctl"><span class="hm-hint">Theo ngành · lăn chuột để zoom · kéo để di chuyển</span>' +
      '<button type="button" data-hmz="out" title="Thu nhỏ">−</button>' +
      '<button type="button" data-hmz="in" title="Phóng to">+</button>' +
      '<button type="button" data-hmz="reset" title="Về mặc định">↺</button></div></div>' +
      '<div id="hm" class="heatmap"></div>' +
      '<div class="note" style="margin-top:9px">Kích thước ô theo vốn hoá, màu theo % thay đổi, nhóm theo 11 ngành GICS. Lăn chuột hoặc nút +/− để zoom tới từng mã; nhấn tên ngành để phóng to nhóm; nhấn ô để mở chi tiết.</div></div>';

    html += '<div class="section"><div class="section-title">Bản đồ nhiệt 11 nhóm ngành (thay đổi 1 ngày)</div><div class="heat">';
    d.sectors.forEach(function (s) {
      html += '<div class="cell" data-sym="' + esc(s.symbol) + '" style="background:' + heatBg(s.change_pct) + '">' +
        '<div class="n">' + esc(s.name) + "</div>" +
        '<div class="t"><span class="tbl-sym">' + logoOnlyHTML(s.symbol, 28) + "<span>" + esc(s.symbol) + "</span></span></div>" +
        '<div class="p">' + pct(s.change_pct, 2) + "</div>" +
        '<div class="n">' + pct(s.r1m, 1) + " / 1 tháng</div></div>";
    });
    html += "</div></div>";

    html += '<div class="card section"><h3>Chi tiết nhóm ngành <span class="sub">RS = chênh lệch lợi suất so với SPY · nhấn tiêu đề cột để sắp xếp</span></h3>';
    html += makeTable("tbl_sectors", [
      COL.symbol, COL.name, COL.price, COL.chg, COL.r1w, COL.r1m, COL.r3m, COL.r6m, COL.rytd,
      { key: "rs1m", label: "RS 1Th", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
      { key: "rs3m", label: "RS 3Th", fmt: function (v) { return pct(v, 2); }, cls: function (v) { return cls(v); } },
      COL.rsi14, COL.rel_volume, COL.dist_ma50, COL.dist_ma200,
    ], d.sectors, "r1m", -1);
    html += "</div>";

    html += '<div class="card section"><h3>ETF ngành hẹp / chủ đề</h3>';
    html += makeTable("tbl_industry", [
      COL.symbol, COL.name, COL.price, COL.chg, COL.r1w, COL.r1m, COL.r3m, COL.rytd, COL.rsi14, COL.rel_volume, COL.dist_ma50,
    ], d.industry, "r1m", -1);
    html += "</div>";

    view.innerHTML = html;
    paintTable("tbl_sectors");
    paintTable("tbl_industry");
    renderHeatmap();
  }

  // =========================================================================
  // View: TradFi — toàn bộ cổ phiếu/ADR Mỹ + thành phần chỉ số + ETF đại diện
  // =========================================================================
  function cHas(v) { return v !== null && v !== undefined && isFinite(v); }

  // Tên ngành hiển thị tiếng Việt: ưu tiên GICS cho thành phần S&P 500,
  // sau đó đến ngành TradingView cho các mã còn lại.
  var GICS_VI = {
    "Information Technology": "Công nghệ",
    "Communication Services": "Truyền thông",
    "Consumer Discretionary": "Tiêu dùng không thiết yếu",
    "Consumer Staples": "Tiêu dùng thiết yếu",
    "Financials": "Tài chính",
    "Health Care": "Y tế",
    "Industrials": "Công nghiệp",
    "Energy": "Năng lượng",
    "Materials": "Nguyên vật liệu",
    "Utilities": "Tiện ích",
    "Real Estate": "Bất động sản",
    "Khác": "Khác",
  };
  var TV_SEC_VI = {
    "Electronic Technology": "Công nghệ điện tử",
    "Technology Services": "Dịch vụ công nghệ",
    "Communications": "Truyền thông",
    "Consumer Durables": "Hàng lâu bền",
    "Consumer Non-Durables": "Hàng thiết yếu",
    "Retail Trade": "Bán lẻ",
    "Distribution Services": "Phân phối",
    "Finance": "Tài chính",
    "Health Technology": "Công nghệ y tế",
    "Health Services": "Dịch vụ y tế",
    "Producer Manufacturing": "Sản xuất công nghiệp",
    "Industrial Services": "Dịch vụ công nghiệp",
    "Commercial Services": "Dịch vụ thương mại",
    "Transportation": "Vận tải",
    "Energy Minerals": "Năng lượng",
    "Non-Energy Minerals": "Khoáng sản",
    "Process Industries": "Chế biến",
    "Utilities": "Tiện ích",
    "Real Estate": "Bất động sản",
    "Miscellaneous": "Khác",
  };

  function cSector(r) {
    var d = compState.data;
    var g = d && d.sp_sector ? d.sp_sector[r.s] : "";
    if (g) return GICS_VI[g] || g;
    return TV_SEC_VI[r.sec] || r.sec || "–";
  }

  function cCap(v) {
    if (!cHas(v)) return "–";
    return moneyVi(v) + " USD";
  }

  function cPrice(v) {
    if (!cHas(v)) return "–";
    return num(v, Math.abs(v) < 1 ? 4 : 2);
  }

  // Ưu tiên phiên trước giờ vào buổi sáng, sau giờ cho phần còn lại.
  // Không trộn pre/post của hai phiên khác nhau khi một trường bị thiếu.
  function cOvernight(r) {
    var st = state.liveStatus ? state.liveStatus.state : "closed";
    var usePre = st === "pre" || st === "open";
    var pctv = usePre ? r.pre : r.post;
    var px = usePre ? r.prepx : r.postpx;
    if (!cHas(px) && cHas(pctv) && cHas(r.p)) px = r.p * (1 + pctv);
    return { pct: pctv, px: px };
  }

  function cRowsForTable() {
    var d = compState.data;
    if (!d || !d.rows) return [];
    var group = compState.group;
    var isEtf = group === "etf";
    var src = isEtf ? (d.etfs || []) : d.rows;
    var set = null;
    if (group === "sector") {
      set = {};
      (d.groups.sp500 || []).forEach(function (s) { set[s] = 1; });
    } else if (!isEtf && group !== "all") {
      set = {};
      (d.groups[group] || []).forEach(function (s) { set[s] = 1; });
    }
    var q = compState.q.trim().toUpperCase();
    var ex = compState.exchange;
    var sector = compState.sector;
    var arr = src.filter(function (r) {
      if (set && !set[r.s]) return false;
      if (ex && r.e !== ex) return false;
      if (isEtf && compState.etfGroup && r.g !== compState.etfGroup) return false;
      if (group === "sector" && sector && d.sp_sector[r.s] !== sector) return false;
      if (q && r.s.indexOf(q) < 0 && String(r.n || "").toUpperCase().indexOf(q) < 0 &&
          String(r.nv || "").toUpperCase().indexOf(q) < 0) return false;
      return true;
    });
    arr.forEach(function (r) {
      var o = cOvernight(r);
      r._op = o.px;
      r._on = o.pct;
      r._sec = isEtf ? (r.g || "ETF") : cSector(r);
      r._nm = isEtf ? (r.nv || r.n || r.s) : (r.n || "");
    });
    var key = compState.sort, dir = compState.dir;
    arr.sort(function (a, b) {
      var av = key === "sec" ? a._sec : key === "n" ? a._nm : a[key];
      var bv = key === "sec" ? b._sec : key === "n" ? b._nm : b[key];
      var an = !cHas(av), bn = !cHas(bv);
      if (an && bn) return String(a.s).localeCompare(String(b.s));
      if (an) return 1;
      if (bn) return -1;
      if (typeof av === "string" || typeof bv === "string") {
        return String(av).localeCompare(String(bv), "vi") * dir;
      }
      return (av - bv) * dir;
    });
    return arr;
  }

  function cIndexHTML(x) {
    return '<div class="c-idx"><div class="c-idx-top"><span>' + esc(x.label) +
      '</span><small>' + esc(x.symbol) + '</small></div>' +
      '<div class="c-idx-val">' + (cHas(x.value) ? num(x.value, 2) : "–") + "</div>" +
      '<div class="c-idx-chg ' + cls(x.change_pct) + '">' + pct(x.change_pct, 2) + "</div></div>";
  }

  function cTableHTML(rows, total, pages, start) {
    var isEtf = compState.group === "etf";
    var cols = [
      ["s", "Mã", 0], ["n", isEtf ? "Tên ETF" : "Công ty", 0],
      ["e", "Sàn", 0], ["sec", isEtf ? "Nhóm" : "Ngành", 0],
      ["p", "Giá đóng cửa", 1], ["c", "% đóng cửa", 1],
      ["_op", "Giá qua đêm", 1], ["_on", "% qua đêm", 1],
      ["v", "Khối lượng", 1],
    ];
    if (!isEtf) cols.push(["mc", "Vốn hoá", 1]);
    var head = cols.map(function (c) {
      var active = compState.sort === c[0];
      return '<th data-csort="' + c[0] + '" class="' + (c[2] ? "num " : "") +
        (active ? "sort-active" : "") + '">' + c[1] + (active ? (compState.dir > 0 ? " ▲" : " ▼") : "") + "</th>";
    }).join("");
    var body = rows.map(function (r) {
      var o = cOvernight(r);
      return '<tr data-sym="' + esc(r.s) + '">' +
        '<td class="c-sym"><span class="tbl-sym">' + logoOnlyHTML(r.s, 24) + "<b>" + esc(r.s) + "</b></span></td>" +
        '<td class="c-name">' + esc(r._nm || r.n || "–") + "</td>" +
        "<td>" + esc(r.e || "–") + "</td>" +
        '<td class="c-sec">' + esc(r._sec || "–") + "</td>" +
        '<td class="num">' + cPrice(r.p) + "</td>" +
        '<td class="num">' + (cHas(r.c) ? '<span class="chg-badge ' + cls(r.c) + '">' + pct(r.c, 2) + "</span>" : "–") + "</td>" +
        '<td class="num">' + cPrice(o.px) + "</td>" +
        '<td class="num">' + (cHas(o.pct) ? '<span class="chg-badge ' + cls(o.pct) + '">' + pct(o.pct, 2) + "</span>" : "–") + "</td>" +
        '<td class="num">' + big(r.v) + "</td>" +
        (isEtf ? "" : '<td class="num">' + cCap(r.mc) + "</td>") + "</tr>";
    }).join("");
    var order = compState.sort === "mc" ? "Vốn hoá"
      : compState.sort === "v" ? "Khối lượng"
      : compState.sort === "n" ? (isEtf ? "Tên ETF" : "Công ty")
      : compState.sort === "e" ? "Sàn"
      : compState.sort === "sec" ? (isEtf ? "Nhóm" : "Ngành")
      : compState.sort === "_op" ? "Giá qua đêm"
      : compState.sort === "_on" ? "% qua đêm"
      : compState.sort === "p" ? "Giá"
      : compState.sort === "c" ? "% đóng cửa"
      : compState.sort === "s" ? "Mã" : "Giá trị";
    var pager = '<div class="c-pager">' +
      '<button class="btn" data-cpage="prev" ' + (compState.page <= 0 ? "disabled" : "") + ">‹ Trước</button>" +
      "<span>Trang <b>" + (compState.page + 1) + "</b> / " + pages +
      "</span><span class=\"muted c-sort\">Sắp xếp: " + order + " " + (compState.dir > 0 ? "tăng" : "giảm") + "</span>" +
      '<button class="btn" data-cpage="next" ' + (compState.page >= pages - 1 ? "disabled" : "") + ">Sau ›</button>" +
      '<span class="muted">' + (total ? (start + 1) + "–" + (start + rows.length) + " / " + total.toLocaleString("de-DE") : "0") + " mã</span></div>";
    if (!rows.length) {
      return '<div class="c-empty">Không tìm thấy mã phù hợp với bộ lọc.</div>' + pager;
    }
    return '<table class="c-table"><thead><tr>' + head + "</tr></thead><tbody>" + body + "</tbody></table>" + pager;
  }

  function paintCompanyTable() {
    var box = q("#cTableBox");
    if (!box) return;
    var arr = cRowsForTable();
    var total = arr.length;
    var pages = Math.max(1, Math.ceil(total / compState.size));
    if (compState.page >= pages) compState.page = pages - 1;
    if (compState.page < 0) compState.page = 0;
    var start = compState.page * compState.size;
    var rows = arr.slice(start, start + compState.size);
    box.innerHTML = cTableHTML(rows, total, pages, start);
    var cnt = q("#cCount");
    if (cnt) cnt.textContent = total.toLocaleString("de-DE") + " mã";
  }

  function renderCompanies() {
    var view = q("#view");
    var d = compState.data;
    if (!d || !d.rows) return;
    var isEtf = compState.group === "etf";
    var html = "";
    html += '<div class="card section c-panel">';
    html += '<div class="c-panel-head"><div><h3>' +
      (isEtf ? 'ETF Mỹ <span class="sub">chỉ số, ngành &amp; tài sản</span>'
             : 'Toàn bộ công ty niêm yết Mỹ <span class="sub">cổ phiếu &amp; ADR</span>') + "</h3>" +
      '<div class="note">' + (isEtf
        ? "Giá đóng cửa, % thay đổi và giá/% qua đêm của " + (d.etfs || []).length + " ETF đại diện. Nhấn một dòng để mở hồ sơ ETF."
        : "Giá đóng cửa, % thay đổi và giá/% qua đêm. Nhấn một dòng để mở hồ sơ công ty.") + "</div></div>" +
      '<div class="c-updated">Cập nhật<br><b>' + esc(String(d.updated || "").slice(0, 16).replace("T", " ")) + "</b></div></div>";

    html += '<div class="c-idx-title">Chỉ số chính</div><div class="c-indices">' +
      (d.indices || []).map(cIndexHTML).join("") + "</div>";

    var groups = [
      ["all", "Tất cả", d.total],
      ["sp500", "S&P 500", d.counts.sp500],
      ["dow", "Dow Jones", d.counts.dow],
      ["ndx", "Nasdaq-100", d.counts.ndx],
      ["sector", "11 ngành", d.counts.sp500],
      ["sox", "SOX bán dẫn", d.counts.sox],
      ["djt", "DJ Vận tải", d.counts.djt],
      ["etf", "ETF", (d.etfs || []).length],
    ];
    html += '<div class="c-groups">' + groups.map(function (g) {
      return '<button class="chip ' + (compState.group === g[0] ? "active" : "") +
        '" data-cgroup="' + g[0] + '">' + g[1] + ' <small>' + (g[2] || 0) + "</small></button>";
    }).join("") + "</div>";

    if (isEtf) {
      html += '<div class="c-etf-head"><div class="c-idx-title">ETF theo nhóm <span>' +
        (d.etfs || []).length + " quỹ đại diện</span></div>" +
        '<div class="c-sector-chips">' +
        '<button class="chip ' + (!compState.etfGroup ? "active" : "") + '" data-cetfgroup="">Tất cả ETF</button>' +
        (d.etf_groups || []).map(function (g) {
          var cnt = (d.etf_counts || {})[g[0]] || (g[1] || []).length;
          return '<button class="chip ' + (compState.etfGroup === g[0] ? "active" : "") +
            '" data-cetfgroup="' + esc(g[0]) + '">' + esc(g[0]) + " <small>" + cnt + "</small></button>";
        }).join("") + "</div></div>";
    }

    if (compState.group === "sector") {
      html += '<div class="c-idx-title">11 chỉ số ngành <span>ETF đại diện</span></div><div class="c-indices c-sector-cards">' +
        (d.sectors || []).map(function (s) {
          return '<div class="c-idx c-click ' + (compState.sector === s.name_en ? "sel" : "") +
            '" data-csector="' + esc(s.name_en) + '"><div class="c-idx-top"><span class="c-idx-name">' + logoOnlyHTML(s.etf, 24) + esc(s.name_vi) +
            '</span><small>' + esc(s.etf) + "</small></div>" +
            '<div class="c-idx-val">' + (cHas(s.value) ? num(s.value, 2) : "–") + "</div>" +
            '<div class="c-idx-chg ' + cls(s.change_pct) + '">' + pct(s.change_pct, 2) + "</div>" +
            '<div class="c-idx-count">' + s.count + " mã</div></div>";
        }).join("") + "</div>";
      html += '<div class="c-sector-chips"><button class="chip ' + (!compState.sector ? "active" : "") +
        '" data-csector="">Tất cả ngành</button>' +
        (d.sectors || []).map(function (s) {
          return '<button class="chip ' + (compState.sector === s.name_en ? "active" : "") +
            '" data-csector="' + esc(s.name_en) + '">' + esc(s.name_vi) + " <small>" + s.count + "</small></button>";
        }).join("") + "</div>";
    }

    var exSrc = isEtf ? (d.etfs || []) : d.rows;
    var exMap = {};
    exSrc.forEach(function (r) {
      var e = r.e || "Khác";
      exMap[e] = (exMap[e] || 0) + 1;
    });
    var exs = Object.keys(exMap).sort(function (a, b) { return exMap[b] - exMap[a]; });
    html += '<div class="c-toolbar"><input id="cSearch" placeholder="' + (isEtf ? "Tìm mã hoặc tên ETF…" : "Tìm mã hoặc tên công ty…") + '" value="' + esc(compState.q) + '">' +
      '<select id="cExchange"><option value="">Tất cả sàn</option>' + exs.map(function (e) {
        return '<option value="' + esc(e) + '"' + (compState.exchange === e ? " selected" : "") + ">" +
          esc(e) + " · " + exMap[e].toLocaleString("de-DE") + "</option>";
      }).join("") + "</select>" +
      '<select id="cPageSize"><option value="50"' + (compState.size === 50 ? " selected" : "") + ">50 dòng</option>" +
      '<option value="100"' + (compState.size === 100 ? " selected" : "") + ">100 dòng</option>" +
      '<option value="200"' + (compState.size === 200 ? " selected" : "") + ">200 dòng</option></select>" +
      '<span class="muted" id="cCount"></span></div>';

    html += '<div class="c-table-wrap" id="cTableBox"></div>';
    html += '<div class="c-updated-mobile">Cập nhật <b>' + esc(String(d.updated || "").slice(0, 16).replace("T", " ")) + "</b> · nguồn TradingView, Wikipedia, Slickcharts</div>";
    html += '<div class="c-note">' + esc(d.note || "") + "</div></div>";
    view.innerHTML = html;

    var si = q("#cSearch");
    var timer = null;
    if (si) {
      si.addEventListener("input", function () {
        clearTimeout(timer);
        var v = si.value;
        timer = setTimeout(function () {
          compState.q = v;
          compState.page = 0;
          paintCompanyTable();
        }, 160);
      });
    }
    var ex = q("#cExchange");
    if (ex) ex.onchange = function () {
      compState.exchange = ex.value;
      compState.page = 0;
      paintCompanyTable();
    };
    var ps = q("#cPageSize");
    if (ps) ps.onchange = function () {
      compState.size = parseInt(ps.value, 10) || 50;
      compState.page = 0;
      paintCompanyTable();
    };
    paintCompanyTable();
  }

  async function viewCompanies() {
    var view = q("#view");
    if (compState.loading) return;
    if (!compState.data || Date.now() - compState.at > 10 * 60 * 1000) {
      compState.loading = true;
      view.innerHTML = '<div class="loading"><span class="spinner"></span> Đang tải toàn bộ cổ phiếu/ADR Mỹ… lần đầu có thể mất 5–10 giây.</div>';
      try {
        var data = await get("/api/companies");
        compState.data = data;
        compState.at = Date.now();
        if (state.view === "companies") renderCompanies();
      } catch (e) {
        if (state.view === "companies") {
          view.innerHTML = '<div class="card"><h3>Không tải được danh sách công ty</h3>' +
            '<div class="note">' + esc(e.message) + "</div></div>";
        }
      } finally {
        compState.loading = false;
      }
      return;
    }
    renderCompanies();
  }

  // =========================================================================
  // View: ETF & dòng tiền
  // =========================================================================
  async function viewETFs() {
    var view = q("#view");
    var d = await get("/api/etfs");
    var html = "";

    html += '<div class="note section">' + esc(d.note) + "</div>";

    html += '<div class="grid g-2 section">';
    html += '<div class="card"><h3>Khối lượng tăng vọt <span class="sub">dấu hiệu dòng tiền chú ý</span></h3>' + makeTable("tbl_hot", [
      COL.symbol, COL.name, COL.chg, COL.rel_volume, COL.dollar_volume, COL.r1m,
    ], d.hot, "rel_volume", -1) + "</div>";
    html += '<div class="card"><h3>Khối lượng cạn kiệt <span class="sub">thiếu chú ý</span></h3>' + makeTable("tbl_cold", [
      COL.symbol, COL.name, COL.chg, COL.rel_volume, COL.dollar_volume, COL.r1m,
    ], d.cold, "rel_volume", 1) + "</div>";
    html += "</div>";

    d.groups.forEach(function (gr, i) {
      html += '<div class="card section"><h3>' + esc(gr.label) + '</h3>' + makeTable("tbl_grp" + i, [
        COL.symbol, COL.name, COL.price, COL.chg, COL.r1m, COL.r3m, COL.rytd,
        COL.aum, COL.premium, COL.rel_volume, COL.dollar_volume, COL.vol20,
      ], gr.items, "rel_volume", -1) + "</div>";
    });

    view.innerHTML = html;
    paintTable("tbl_hot");
    paintTable("tbl_cold");
    d.groups.forEach(function (gr, i) { paintTable("tbl_grp" + i); });
  }

  // =========================================================================
  // View: Độ rộng
  // =========================================================================
  async function viewBreadth() {
    var view = q("#view");
    var d = await get("/api/breadth");
    var html = "";

    aiPayload["breadth"] = function () {
      return {
        kind: "breadth", title: "Độ rộng thị trường Mỹ",
        pct_above_ma20: d.pct_above_ma20, pct_above_ma50: d.pct_above_ma50,
        pct_above_ma200: d.pct_above_ma200, advancers: d.advancers,
        decliners: d.decliners, new_highs: d.new_highs, new_lows: d.new_lows,
      };
    };

    function mcard(label, value, sub, color) {
      return '<div class="card"><h3>' + esc(label) + '</h3><div class="px mono" style="font-size:26px;font-weight:800;color:' +
        (color || "#d1d4dc") + '">' + value + '</div><div class="muted" style="font-size:12px">' + esc(sub || "") + "</div></div>";
    }

    html += '<div class="grid g-3 section">';
    html += mcard("Trên MA20", num(d.pct_above_ma20, 1) + "%", "trên " + (d.universe || "?") + " mã");
    html += mcard("Trên MA50", num(d.pct_above_ma50, 1) + "%", "trên " + (d.universe || "?") + " mã",
      d.pct_above_ma50 >= 50 ? "#26a69a" : "#ef5350");
    html += mcard("Trên MA200", num(d.pct_above_ma200, 1) + "%", "xu hướng dài hạn",
      d.pct_above_ma200 >= 50 ? "#26a69a" : "#ef5350");
    html += mcard("Tăng / Giảm", (d.advancers || 0) + " / " + (d.decliners || 0), "tỷ lệ " + num(d.adv_ratio, 2));
    html += mcard("Đỉnh 52 tuần", String(d.new_highs || 0), "mã chạm đỉnh", "#26a69a");
    html += mcard("Đáy 52 tuần", String(d.new_lows || 0), "mã chạm đáy", "#ef5350");
    html += "</div>";

    html += '<div class="card section"><h3>Tỷ lệ mã trên MA50 (%)</h3><canvas id="c_breadth"></canvas>' +
      aiBox("breadth", "Giải thích độ rộng") + "</div>";
    html += '<div class="card section"><h3>Đường Tăng/Giảm tích luỹ (A/D line)</h3><canvas id="c_ad"></canvas></div>';

    html += '<div class="grid g-2 section">';
    html += '<div class="card"><h3>Dẫn dắt 1 tháng</h3>' + makeTable("tbl_lead", [COL.symbol, COL.price, COL.chg, COL.r1m, COL.rel_volume], d.leaders, "r1m", -1) + "</div>";
    html += '<div class="card"><h3>Kém nhất 1 tháng</h3>' + makeTable("tbl_lag", [COL.symbol, COL.price, COL.chg, COL.r1m, COL.rel_volume], d.laggards, "r1m", -1) + "</div>";
    html += "</div>";

    view.innerHTML = html;

    var s1 = d.pct_above_ma50_series || [];
    mkChart(q("#c_breadth"), {
      height: 230,
      labels: s1.map(function (p) { return p.t; }),
      series: [{ name: "% trên MA50", data: s1.map(function (p) { return p.v; }), color: "#2962ff", fill: true, width: 1.8 }],
      yFormat: function (v) { return v.toFixed(0) + "%"; },
      tipFormat: function (v) { return v.toFixed(1) + "%"; },
    });
    var ad = d.ad_line || [];
    mkChart(q("#c_ad"), {
      height: 200,
      labels: ad.map(function (p) { return p.t; }),
      series: [{ name: "A/D", data: ad.map(function (p) { return p.v; }), color: "#b06bd6", fill: true, width: 1.6 }],
      yFormat: function (v) { return big(v); },
    });

    paintTable("tbl_lead");
    paintTable("tbl_lag");
  }

  // =========================================================================
  // View: Quyền chọn
  // =========================================================================
  async function viewOptions() {
    var view = q("#view");
    var syms = ["SPY", "QQQ", "AAPL", "NVDA", "TSLA", "MSFT", "AMD", "META"];
    view.innerHTML = '<div class="card section"><h3>Phân tích quyền chọn</h3>' +
      '<div class="chips" style="margin-bottom:12px">' + syms.map(function (s) {
        return '<span class="chip" data-optsym="' + s + '">' + s + "</span>";
      }).join("") + "</div>" +
      '<div><input id="optIn" class="mono" placeholder="Nhập mã (VD: SPY)" value="' + esc(state.optionsSym) + '" style="background:var(--panel-2);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:8px 11px;font-size:13px"> ' +
      '<button class="btn primary" id="optGo">Phân tích</button></div>' +
      '<div id="optBody" style="margin-top:16px"></div></div>';

    q("#optGo").onclick = function () {
      var v = q("#optIn").value.trim().toUpperCase();
      if (v) { state.optionsSym = v; loadOptions(v); }
    };
    q("#optIn").addEventListener("keydown", function (e) { if (e.key === "Enter") q("#optGo").click(); });
    qa("[data-optsym]").forEach(function (c) {
      c.onclick = function () { state.optionsSym = c.dataset.optsym; q("#optIn").value = c.dataset.optsym; loadOptions(c.dataset.optsym); };
    });
    loadOptions(state.optionsSym);
  }

  async function loadOptions(sym) {
    var box = q("#optBody");
    if (!box) return;
    box.innerHTML = '<div class="loading"><span class="spinner"></span> Đang tải chuỗi quyền chọn ' + esc(sym) + "…</div>";
    var d;
    try { d = await get("/api/options/" + encodeURIComponent(sym)); }
    catch (e) { box.innerHTML = '<div class="note">' + esc(e.message) + "</div>"; return; }

    var pcrV = d.pcr_volume, pcrO = d.pcr_oi;
    function pcrTone(v) { return v === null ? "flat" : v > 1.2 ? "down" : v < 0.7 ? "up" : "flat"; }
    function pcrLabel(v) {
      if (v === null) return "–";
      if (v > 1.3) return "Nghiêng phòng thủ / bearish";
      if (v > 1.0) return "Hơi nghiêng phòng thủ";
      if (v < 0.7) return "Nghiêng lạc quan / bullish";
      return "Trung tính";
    }

    var html = '<div class="grid g-3" style="margin-bottom:14px">';
    html += '<div class="card"><h3>Put/Call (khối lượng)</h3><div class="mono" style="font-size:24px;font-weight:800">' + num(pcrV, 3) +
      '</div><div class="muted" style="font-size:12px">' + pcrLabel(pcrV) + "</div></div>";
    html += '<div class="card"><h3>Put/Call (OI)</h3><div class="mono" style="font-size:24px;font-weight:800">' + num(pcrO, 3) +
      '</div><div class="muted" style="font-size:12px">' + pcrLabel(pcrO) + "</div></div>";
    html += '<div class="card"><h3>Giá hiện tại</h3><div class="mono" style="font-size:24px;font-weight:800">' + num(d.spot) +
      '</div><div class="muted" style="font-size:12px">' + esc((d.expiries || []).length) + " kỳ hạn gần nhất</div></div>";
    html += '<div class="card"><h3>KL Call</h3><div class="mono up" style="font-size:24px;font-weight:800">' + big(d.call_volume) +
      '</div><div class="muted" style="font-size:12px">OI ' + big(d.call_oi) + "</div></div>";
    html += '<div class="card"><h3>KL Put</h3><div class="mono down" style="font-size:24px;font-weight:800">' + big(d.put_volume) +
      '</div><div class="muted" style="font-size:12px">OI ' + big(d.put_oi) + "</div></div>";
    html += '<div class="card"><h3>IV ATM &amp; Skew</h3><div class="mono" style="font-size:20px;font-weight:800">' +
      pct(d.atm_iv_put, 1, false) + " put / " + pct(d.atm_iv_call, 1, false) + " call</div>" +
      '<div class="muted" style="font-size:12px">Skew: ' + (d.iv_skew === null ? "–" : num(d.iv_skew, 2) + " điểm %") +
      (d.iv_skew > 3 ? " · put đắt hơn = phòng thủ" : d.iv_skew < -1 ? " · call đắt hơn = hưng phấn" : "") + "</div></div>";
    html += "</div>";

    html += '<div class="card section"><h3>Giao dịch bất thường <span class="sub">khối lượng ≥ 300 và ≥ 1.5× open interest</span></h3>';
    if (!d.unusual || !d.unusual.length) {
      html += '<div class="note">Không phát hiện hợp đồng bất thường trong các kỳ hạn gần.</div>';
    } else {
      html += '<div class="tbl-wrap"><table><thead><tr><th class="no-sort">Loại</th><th class="no-sort">Kỳ hạn</th><th class="no-sort">Strike</th>' +
        '<th class="no-sort">Giá</th><th class="no-sort">KL</th><th class="no-sort">OI</th><th class="no-sort">KL/OI</th><th class="no-sort">IV</th><th class="no-sort">Giá trị</th></tr></thead><tbody>' +
        d.unusual.map(function (u) {
          return "<tr><td class=\"" + (u.side === "call" ? "up" : "down") + '" style="text-align:left">' + (u.side === "call" ? "CALL" : "PUT") +
            "</td><td>" + esc(u.expiry) + "</td><td>" + num(u.strike) + "</td><td>" + num(u.last) + "</td><td>" + big(u.volume) +
            "</td><td>" + big(u.oi) + "</td><td>" + num(u.ratio, 2) + "×</td><td>" + pct(u.iv, 1, false) + "</td><td>$" + moneyVi(u.notional) + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    }
    html += "</div>";

    html += '<div class="grid g-2 section">';
    html += '<div class="card"><h3>Call khối lượng lớn nhất</h3><div class="tbl-wrap"><table><thead><tr><th class="no-sort">Kỳ hạn</th><th class="no-sort">Strike</th><th class="no-sort">KL</th><th class="no-sort">OI</th><th class="no-sort">IV</th></tr></thead><tbody>' +
      (d.top_calls || []).map(function (c) { return "<tr><td>" + esc(c.expiry) + "</td><td>" + num(c.strike) + "</td><td>" + big(c.volume) + "</td><td>" + big(c.oi) + "</td><td>" + pct(c.iv, 1, false) + "</td></tr>"; }).join("") + "</tbody></table></div></div>";
    html += '<div class="card"><h3>Put khối lượng lớn nhất</h3><div class="tbl-wrap"><table><thead><tr><th class="no-sort">Kỳ hạn</th><th class="no-sort">Strike</th><th class="no-sort">KL</th><th class="no-sort">OI</th><th class="no-sort">IV</th></tr></thead><tbody>' +
      (d.top_puts || []).map(function (c) { return "<tr><td>" + esc(c.expiry) + "</td><td>" + num(c.strike) + "</td><td>" + big(c.volume) + "</td><td>" + big(c.oi) + "</td><td>" + pct(c.iv, 1, false) + "</td></tr>"; }).join("") + "</tbody></table></div></div>";
    html += "</div>";

    html += '<div class="note">Put/Call ratio là chỉ báo cảm xúc: cao = phòng thủ, thấp = lạc quan. Khối lượng bất thường có thể là mua mới, đóng vị thế hoặc phòng ngừa của tổ chức — cần đọc cùng giá và khối lượng cổ phiếu. IV lấy từ Yahoo nên thường nhiễu với hợp đồng 0DTE hoặc thanh khoản thấp (giá trị không hợp lệ hiển thị "–").</div>';

    box.innerHTML = html;
  }

  // =========================================================================
  // View: Vĩ mô
  // =========================================================================
  async function viewMacro() {
    var view = q("#view");
    var d = await get("/api/macro");
    var html = '<div class="note section">Nguồn dữ liệu vĩ mô: ' + esc(d.source || "FRED") + "</div>";

    aiPayload["macro_yield"] = function () {
      var blk = (d.rates || []).filter(function (x) { return x.id === "DGS10"; })[0];
      return {
        kind: "series", title: "Lợi suất trái phiếu 10 năm Mỹ", label: "Lợi suất 10 năm",
        series: blk ? blk.series : [], value: blk ? blk.value : null,
        change_1w: blk ? blk.change_1w : null, source: d.source, unit: "%",
        hint: "Lợi suất tăng làm chiết khấu dòng tiền tương lai mạnh hơn, thường gây áp lực lên cổ phiếu tăng trưởng.",
      };
    };
    aiPayload["macro_credit"] = function () {
      var blk = (d.credit || [])[0];
      return {
        kind: "series", title: blk ? blk.label : "Chênh lệch tín dụng",
        label: blk ? blk.label : "Tín dụng",
        series: blk ? blk.series : [], value: blk ? blk.value : null,
        change_1w: blk ? blk.change_1w : null, source: d.source,
        hint: "Chênh lệch tín dụng nới rộng (giá trị xấu đi) trong khi cổ phiếu vẫn tăng là cảnh báo risk-off sớm.",
      };
    };

    html += '<div class="grid g-2 section">';

    // Lãi suất
    html += '<div class="card"><h3>Đường cong lợi suất Mỹ <span class="sub">% · thay đổi 1 tuần</span></h3>' +
      '<div class="tbl-wrap"><table><thead><tr><th class="no-sort">Kỳ hạn</th><th class="no-sort">Lợi suất</th><th class="no-sort">Δ 1 tuần</th></tr></thead><tbody>' +
      d.rates.map(function (r) {
        return '<tr><td style="text-align:left">' + esc(r.label) + "</td><td>" + num(r.value, 3) + '</td><td class="' + cls(r.change_1w) + '">' + (r.change_1w > 0 ? "+" : "") + num(r.change_1w, 3) + "</td></tr>";
      }).join("") + "</tbody></table></div></div>";

    // Tín dụng
    if (d.credit && d.credit.length) {
      html += '<div class="card"><h3>Chênh lệch tín dụng <span class="sub">' +
        (d.credit[0].higher_is_risk_on ? "chỉ số ETF — tăng = tốt" : "OAS — cao = rủi ro") +
        '</span></h3>' +
        '<div class="tbl-wrap"><table><thead><tr><th class="no-sort">Loại</th><th class="no-sort">Giá trị</th><th class="no-sort">Δ 1 tuần</th></tr></thead><tbody>' +
        d.credit.map(function (r) {
          var better = r.higher_is_risk_on ? 1 : -1;
          return '<tr><td style="text-align:left">' + esc(r.label) + "</td><td>" + num(r.value, 2) + '</td><td class="' + cls(better * r.change_1w) + '">' + (r.change_1w > 0 ? "+" : "") + num(r.change_1w, 2) + "</td></tr>";
        }).join("") + "</tbody></table></div>" +
        '<div class="note" style="margin-top:10px">Khi OAS (hoặc chỉ số tín dụng ETF) xấu đi trong khi cổ phiếu vẫn tăng → cảnh báo risk-off sớm.</div></div>';
    } else {
      html += '<div class="card"><h3>Chênh lệch tín dụng</h3><div class="note">Không có dữ liệu.</div></div>';
    }

    html += "</div>";

    html += d.rates && d.rates.length
      ? '<div class="card section"><h3>Lợi suất 10Y (xanh) vs 2Y (tím)</h3><canvas id="c_yield"></canvas>' +
        aiBox("macro_yield", "Giải thích lợi suất") + "</div>"
      : '<div class="card section"><h3>Đường cong lợi suất</h3><div class="note">Không có dữ liệu.</div></div>';

    html += '<div class="grid g-2 section">';
    html += d.rates && d.rates.length
      ? '<div class="card"><h3>Chênh lệch 10Y-2Y (vàng) &amp; 10Y-3M (xanh)</h3><canvas id="c_spread"></canvas></div>'
      : '<div class="card"><h3>Chênh lệch 10Y-2Y</h3><div class="note">Không có dữ liệu.</div></div>';
    html += d.credit && d.credit.length
      ? '<div class="card"><h3>Chỉ báo tín dụng</h3><canvas id="c_credit"></canvas>' +
        aiBox("macro_credit", "Giải thích tín dụng") + "</div>"
      : '<div class="card"><h3>Chỉ báo tín dụng</h3><div class="note">Không có dữ liệu.</div></div>';
    html += "</div>";

    html += '<div class="grid g-2 section">';
    html += d.inflation && d.inflation.length
      ? '<div class="card"><h3>Lạm phát kỳ vọng &amp; lợi suất thực 10Y</h3><canvas id="c_infl"></canvas></div>'
      : '<div class="card"><h3>Lạm phát kỳ vọng &amp; lợi suất thực 10Y</h3><div class="note">Không có dữ liệu (FRED không truy cập được).</div></div>';
    html += d.liquidity && d.liquidity.length
      ? '<div class="card"><h3>Thanh khoản hệ thống (Fed, RRP, TGA)</h3><canvas id="c_liq"></canvas></div>'
      : '<div class="card"><h3>Thanh khoản hệ thống (Fed, RRP, TGA)</h3><div class="note">Không có dữ liệu (FRED không truy cập được).</div></div>';
    html += "</div>";

    html += '<div class="grid g-2 section">';
    html += '<div class="card"><h3>Cấu trúc kỳ hạn VIX</h3><div class="tbl-wrap"><table><thead><tr><th class="no-sort">Chỉ số</th><th class="no-sort">Giá trị</th><th class="no-sort">Δ</th></tr></thead><tbody>' +
      (d.volatility.rows || []).map(function (r) {
        return '<tr><td style="text-align:left">' + esc(r.label) + "</td><td>" + num(r.value, 2) + '</td><td class="' + cls(r.change_pct) + '">' + pct(r.change_pct, 2) + "</td></tr>";
      }).join("") + "</tbody></table></div>" +
      '<div class="note" style="margin-top:10px">Tỷ lệ VIX 30 ngày / VIX 3 tháng: ' + num(d.volatility.vix_ratio, 3) +
      (d.volatility.vix_ratio && d.volatility.vix_ratio > 1 ? " · &gt;1 = đảo ngược, căng thẳng ngắn hạn" : " · &lt;1 = bình thường") + "</div></div>";

    html += '<div class="card"><h3>Hàng hoá &amp; USD</h3><div class="tbl-wrap"><table><thead><tr><th class="no-sort">Tài sản</th><th class="no-sort">Giá</th><th class="no-sort">Δ</th></tr></thead><tbody>' +
      (d.commodities || []).filter(Boolean).map(function (r) {
        return '<tr><td style="text-align:left">' + esc(r.label) + "</td><td>" + num(r.price) + '</td><td class="' + cls(r.change_pct) + '">' + pct(r.change_pct, 2) + "</td></tr>";
      }).join("") + "</tbody></table></div></div>";
    html += "</div>";

    view.innerHTML = html;

    function mk(id, blocks, names, colors) {
      if (!blocks || !blocks.length) return;
      var labels = blocks[0].series.map(function (p) { return p.t; });
      mkChart(q(id), {
        height: 210,
        labels: labels,
        series: blocks.map(function (b, i) {
          var map = {}; b.series.forEach(function (p) { map[p.t] = p.v; });
          return { name: names[i] || b.label, data: labels.map(function (t) { return map[t] === undefined ? null : map[t]; }), color: colors[i], width: 1.7 };
        }),
        yFormat: function (v) { return v.toFixed(2); },
        tipFormat: function (v) { return v.toFixed(3); },
        zeroLine: true,
      });
    }
    function byId(arr, id) { return (arr || []).filter(function (r) { return r.id === id; }); }

    mk("#c_yield", byId(d.rates, "DGS10").concat(byId(d.rates, "DGS2")), ["10 năm (%)", "2 năm (%)"], ["#2962ff", "#b06bd6"]);
    mk("#c_spread", d.spreads, [], ["#ff9800", "#2962ff"]);
    mk("#c_credit", d.credit, [], ["#ef5350", "#2962ff"]);
    mk("#c_infl", d.inflation, [], ["#ff9800", "#26a69a"]);
    mk("#c_liq", d.liquidity, [], ["#2962ff", "#b06bd6", "#ff9800"]);
  }

  // =========================================================================
  // View: Danh mục theo dõi
  // =========================================================================
  async function viewWatchlist() {
    var view = q("#view");
    view.innerHTML = '<div class="card section"><h3>Danh mục theo dõi</h3>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">' +
      '<input id="wlIn" class="mono" placeholder="Thêm mã…" style="background:var(--panel-2);border:1px solid var(--border);color:var(--text);border-radius:8px;padding:8px 11px;font-size:13px;text-transform:uppercase">' +
      '<button class="btn primary" id="wlAdd">Thêm</button>' +
      '<button class="btn" id="wlReset">Đặt lại mặc định</button>' +
      '<span class="muted" style="align-self:center;font-size:12px">Chu kỳ làm mới: </span>' +
      '<select id="wlRefresh" class="btn"><option value="30">30 giây</option><option value="60" selected>60 giây</option><option value="300">5 phút</option></select>' +
      "</div><div id=\"wlBody\"></div></div>";

    q("#wlAdd").onclick = function () {
      var v = q("#wlIn").value.trim().toUpperCase();
      if (v && state.watchlist.indexOf(v) < 0) { state.watchlist.push(v); saveWatchlist(); loadWatchlistView(); }
      q("#wlIn").value = "";
    };
    q("#wlIn").addEventListener("keydown", function (e) { if (e.key === "Enter") q("#wlAdd").click(); });
    q("#wlReset").onclick = function () {
      state.watchlist = ["SPY", "QQQ", "NVDA", "AAPL", "MSFT", "GOOGL", "GLD", "TLT", "HYG", "IBIT"];
      saveWatchlist(); loadWatchlistView();
    };
    q("#wlRefresh").onchange = function () {
      state.refreshSec = parseInt(this.value, 10); state.left = state.refreshSec;
    };
    loadWatchlistView();
  }

  async function loadWatchlistView() {
    var box = q("#wlBody");
    if (!box) return;
    box.innerHTML = '<div class="loading"><span class="spinner"></span> Đang tải…</div>';
    var d;
    try { d = await get("/api/watchlist?symbols=" + encodeURIComponent(state.watchlist.join(","))); }
    catch (e) { box.innerHTML = '<div class="note">' + esc(e.message) + "</div>"; return; }

    sparks = [];
    var cards = d.items.map(function (it, i) { return statCard(it, it.symbol, "wl" + i); }).join("");
    var html = '<div class="grid g-auto" style="margin-bottom:16px">' + cards +
      '<div class="stat" style="display:flex;align-items:center;justify-content:center;color:var(--muted-2);font-size:13px;cursor:default">+ thêm mã ở ô trên</div></div>';
    html += makeTable("tbl_wl", [
      COL.symbol, COL.price, COL.chg, COL.r1w, COL.r1m, COL.r3m, COL.rytd, COL.r1y, COL.rsi14, COL.dist_ma50, COL.dist_ma200, COL.rel_volume,
      { key: "_x", label: "", nosort: true, fmt: function (v, r) { return '<span class="chip" data-rm="' + esc(r.symbol) + '">✕</span>'; } },
    ], d.items, "change_pct", -1);
    box.innerHTML = html;
    flushSparks();
    paintTable("tbl_wl");
  }

  // =========================================================================
  // View: Xu hướng (uptrend + được chú ý)
  // =========================================================================
  async function viewTrending() {
    var view = q("#view");
    view.innerHTML = '<div class="card section"><h3>Đang uptrend &amp; được chú ý ' +
      '<span class="muted" style="font-size:12px;font-weight:400">Dữ liệu thị trường + tin tức</span></h3>' +
      '<div id="trBody"><div class="loading"><span class="spinner"></span> Đang tải dữ liệu thị trường và tin tức…</div></div></div>';
    var box = q("#trBody");
    var d;
    try { d = await get("/api/trending"); }
    catch (e) { box.innerHTML = '<div class="note">' + esc(e.message || "Không tải được dữ liệu") + "</div>"; return; }
    var rows = d.items || [];
    if (!rows.length) { box.innerHTML = '<div class="note">Chưa có mã nào đạt tiêu chí.</div>'; return; }

    function meter(v, att) {
      v = isFinite(v) ? Math.max(0, Math.min(100, v)) : 0;
      var c = att ? "#ff9800" : "#2962ff";
      return '<span class="trend-meter"><span class="trend-meter-fill" style="width:' + v +
        "%;background:" + c + '"></span></span><b class="trend-val">' + num(v, 0) + "</b>";
    }
    var head = '<tr><th>Mã</th><th class="num">Giá</th><th class="num">Ngày</th>' +
      '<th class="num">Xu hướng</th><th class="num">Chú ý</th><th class="num">KL đột biến</th>' +
      '<th class="num">GT ($)</th><th class="num">Tin</th><th class="num">Điểm</th></tr>';
    var body = rows.map(function (r) {
      var news = (r.news || [])[0];
      var nc = "–";
      if (r.news_count) {
        nc = '<span class="chip">' + r.news_count + " tin</span>";
        if (news) {
          nc += ' <a class="trend-news" title="' + esc(String(news.title || "")) +
            '" href="' + esc(news.link || "#") +
            '" target="_blank" rel="noopener noreferrer">' + esc(String(news.title || "").slice(0, 80)) + "</a>";
        }
      }
      return '<tr data-sym="' + esc(r.symbol) + '">' +
        '<td class="tk"><b>' + esc(r.symbol) + '</b> <span class="muted">' + esc(r.name || "") + "</span></td>" +
        '<td class="num">' + (isFinite(r.price) ? "$" + num(r.price, 2) : "–") + "</td>" +
        '<td class="num">' + (isFinite(r.change_pct) ? '<span class="chg-badge ' + cls(r.change_pct) + '">' + pct(r.change_pct, 2) + "</span>" : "–") + "</td>" +
        '<td class="num">' + meter(r.trend, false) + "</td>" +
        '<td class="num">' + meter(r.attention, true) + "</td>" +
        '<td class="num">' + (isFinite(r.rel_volume) ? num(r.rel_volume, 2) + "x" : "–") + "</td>" +
        '<td class="num">' + (isFinite(r.dollar_volume) ? big(r.dollar_volume) : "–") + "</td>" +
        '<td class="num trend-news-cell">' + nc + "</td>" +
        '<td class="num"><b>' + num(r.score, 1) + "</b></td></tr>";
    }).join("");
    box.innerHTML = '<div class="tbl-wrap"><table class="trend-table"><thead>' + head + "</thead><tbody>" + body +
      '</tbody></table></div><div class="muted" style="padding:8px 2px;font-size:12px">Nguồn: ' + esc(d.source || "") +
      " · " + rows.length + " mã · cập nhật " + esc(String(d.updated || "").slice(11, 16)) + "</div>";
  }

  // =========================================================================
  // View: Dữ liệu FRED đầy đủ
  // =========================================================================
  async function viewFred() {
    var view = q("#view");
    var d = await get("/api/fred");
    var html = '<div class="note section">' + esc(d.source) + " · " +
      d.available + "/" + d.total + " chuỗi có dữ liệu. Nhấn ✨ để giải thích.</div>";

    d.groups.forEach(function (g) {
      html += '<div class="card section"><h3>' + esc(g.label) + '</h3>' +
        '<div class="tbl-wrap"><table><thead><tr>' +
        '<th class="no-sort">Chuỗi</th><th class="no-sort">Giá trị</th><th class="no-sort">Δ 6 kỳ</th>' +
        '<th class="no-sort" style="width:120px">Xu hướng</th><th class="no-sort">Nguồn</th><th class="no-sort"></th>' +
        "</tr></thead><tbody>";
      g.items.forEach(function (it) {
        if (!it.available) {
          html += '<tr><td style="text-align:left">' + esc(it.label) +
            ' <span class="tag">' + esc(it.id) + '</span></td>' +
            '<td colspan="5" class="muted" style="text-align:left">chưa có dữ liệu</td></tr>';
          return;
        }
        var id = "fred_" + it.id;
        aiPayload[id] = (function (item) {
          return function () {
            return {
              kind: "series", title: item.label, label: item.label,
              series: item.series, value: item.value, change_1w: item.change_1w,
              source: item.source, unit: "",
            };
          };
        })(it);
        var dec = Math.abs(it.value) < 1000 ? 3 : 0;
        html += '<tr><td style="text-align:left">' + esc(it.label) +
          ' <span class="tag">' + esc(it.id) + '</span></td>' +
          "<td>" + num(it.value, dec) + "</td>" +
          '<td class="' + cls(it.change_1w) + '">' + (it.change_1w > 0 ? "+" : "") + num(it.change_1w, 3) + "</td>" +
          '<td><div style="width:110px"><canvas data-spark="sp_' + id + '"></canvas></div></td>' +
          '<td><span class="tag">' + esc(it.source || "–") + "</span></td>" +
          '<td><button class="ai-btn" data-ai="' + id + '">✨</button></td></tr>' +
          '<tr class="ai-expand" id="row_' + id + '" style="display:none"><td colspan="6">' +
          '<div class="ai-out" id="ai-' + id + '"></div></td></tr>';
        sparks.push({
          id: "sp_" + id,
          data: (it.series || []).map(function (p) { return p.v; }),
          color: colorOf(it.change_1w), h: 22,
        });
      });
      html += "</tbody></table></div></div>";
    });

    view.innerHTML = html;
    flushSparks();
  }

  // =========================================================================
  // Modal chi tiết mã
  // =========================================================================
  async function openTicker(sym) {
    var root = q("#modalRoot");
    root.innerHTML = '<div class="overlay" id="ov"><div class="modal">' +
      '<div class="pt-openhead"><div>' + logoImg(sym, 44) + "</div>" +
      '<div style="flex:1;min-width:0"><div class="sym">' + esc(sym) + "</div>" +
      '<div class="nm pt-openstatus">Đang tải giá và hồ sơ…</div></div>' +
      '<button class="btn" id="mlClose">Đóng ✕</button></div>' +
      '<div class="loading"><span class="spinner"></span> Đang tải ' + esc(sym) + "…</div></div></div>";
    q("#ov").onclick = function (e) { if (e.target.id === "ov") closeModal(); };
    q("#mlClose").onclick = closeModal;
    var enc = encodeURIComponent(sym);
    var coP = get("/api/company/" + enc).then(
      function (x) { return { ok: true, value: x }; },
      function (e) { return { ok: false, error: e }; }
    );
    var d;
    try {
      d = await get("/api/ticker/" + enc + "?period=1y");
    } catch (e) {
      q("#ov .modal").innerHTML = '<div class="note">' + esc(e.message || "Không tải được dữ liệu") + "</div>" +
        '<div style="margin-top:10px"><button class="btn" id="mlErr">Đóng</button></div>';
      q("#mlErr").onclick = closeModal;
      return;
    }
    renderModal(d, null);
    coP.then(function (r) {
      if (!r.ok || !q("#companyBox")) return;
      modalCompany = r.value;
      q("#companyBox").innerHTML = companySections(r.value);
      initFinBox(r.value);
      if (r.value && r.value.is_etf) {
        var pb = q("#ptBox");
        if (pb) pb.remove();
      } else {
        ptRefreshName(sym, r.value && r.value.name);
      }
      var nmEl = q("#ov .modal .nm");
      if (nmEl && r.value && r.value.name && nmEl.textContent.trim() === sym) {
        nmEl.textContent = r.value.name;
      }
    });
  }

  function closeModal() {
    ptSeq += 1; ptData = {};
    if (modalTV) { modalTV.destroy(); modalTV = null; }
    q("#modalRoot").innerHTML = "";
  }

  // =========================================================================
  // Định giá & giá mục tiêu (9 định chế, xếp theo quy mô/uy tín)
  // =========================================================================
  var PT_SOURCES = [
    { key: "jpm", name: "J.P. Morgan", short: "JPM", rank: 1, home: "https://www.jpmm.com/research/disclosures?disclosure=globalEquity" },
    { key: "gs", name: "Goldman Sachs", short: "GS", rank: 2, home: "https://publishing.gs.com/disclosures/hedge.html#/coverage/equity" },
    { key: "bofa", name: "BofA Securities", short: "BofA", rank: 3, home: "https://pricecharts.baml.com/Research/Home" },
    { key: "citi", name: "Citi Research", short: "Citi", rank: 4, home: "https://ir.citi.com" },
    { key: "ms", name: "Morgan Stanley", short: "MS", rank: 5, home: "https://www.morganstanley.com/eqr/disclosures/webapp/coverage" },
    { key: "db", name: "Deutsche Bank", short: "DB", rank: 6, home: "https://research.db.com/Research/Disclosures/EquityResearchDisclosures" },
    { key: "ubs", name: "UBS", short: "UBS", rank: 7, home: "https://research.ibb.ubs.com/openaccess/compliance/browseA_new.html" },
    { key: "barclays", name: "Barclays", short: "BARC", rank: 8, home: "https://publicresearch.barclays.com/search/index.htm" },
    { key: "piper", name: "Piper Sandler", short: "PIPER", rank: 9, home: "https://piper2.bluematrix.com/sellside/Disclosures.action" },
  ];
  var ptSeq = 0;

  function ptRating(v) {
    var k = String(v || "").trim().toLowerCase();
    var strongBuy = { "ow": 1, "overweight": 1, "o": 1, "op": 1, "outperform": 1, "add": 1, "positive": 1 };
    var buy = { "buy": 1, "b": 1, "buy 1": 1, "buy 2": 1 };
    var neutral = {
      "n": 1, "neutral": 1, "ew": 1, "equal weight": 1, "equalweight": 1,
      "hold": 1, "h": 1, "market perform": 1, "marketperform": 1,
      "sector perform": 1, "in line": 1, "inline": 1, "e": 1,
    };
    var strongSell = { "uw": 1, "underweight": 1, "u": 1, "reduce": 1 };
    var sell = { "sell": 1, "s": 1, "un": 1, "underperform": 1 };
    var none = { "nr": 1, "not rated": 1, "notrated": 1, "na": 1, "no rec": 1, "no rating": 1 };
    if (strongBuy[k]) return "Mua mạnh";
    if (buy[k]) return "Mua";
    if (neutral[k]) return "Trung tính";
    if (strongSell[k]) return "Bán mạnh";
    if (sell[k]) return "Bán";
    if (none[k]) return "Chưa xếp hạng";
    return String(v || "").trim() || "–";
  }

  var PT_POS = { "ow": 1, "overweight": 1, "o": 1, "op": 1, "outperform": 1, "add": 1, "positive": 1, "buy": 1, "b": 1, "buy 1": 1, "buy 2": 1 };
  var PT_NEG = { "uw": 1, "underweight": 1, "u": 1, "reduce": 1, "sell": 1, "s": 1, "un": 1, "underperform": 1 };

  function ptRatingCls(v) {
    var k = String(v || "").trim().toLowerCase();
    if (PT_POS[k]) return "up";
    if (PT_NEG[k]) return "down";
    return "";
  }

  function ptAccCls(v) {
    if (v === null || v === undefined || !isFinite(v)) return "";
    return v >= 80 ? "up" : v >= 65 ? "warn" : "down";
  }

  function ptShell() {
    return '<div class="card section" id="ptBox">' +
      '<h3>Định giá &amp; giá mục tiêu <span class="sub">9 định chế · xếp theo quy mô &amp; uy tín</span></h3>' +
      '<div class="pt-method">Accuracy 12 tháng = 100 − sai lệch trung bình giữa giá mục tiêu và giá thực tế sau đúng 12 tháng; chỉ tính các khuyến nghị đã đủ 12 tháng. Bảng số nằm trong biểu đồ ảnh của Citi/Morgan Stanley và nhãn rating–giá mục tiêu của Piper Sandler/BlueMatrix được đọc tự động bằng OCR và ghi rõ; không suy diễn khi nguồn không công bố. Đây là thống kê quá khứ, không phải xác suất cho tương lai.</div>' +
      '<div class="pt-list">' + PT_SOURCES.map(ptRowShell).join("") + "</div>" +
      '<div class="pt-compare" id="ptCompare"></div>' +
      '<div class="pt-foot">Nguồn: trang công bố công khai của từng định chế. SmartFlow không vượt paywall, không suy diễn rating/giá mục tiêu khi nguồn không công bố.</div>' +
      "</div>";
  }

  function ptRowShell(s) {
    return '<div class="pt-item" id="pt-' + s.key + '">' +
      '<div class="pt-head"><span class="pt-rank">' + s.rank + "</span>" +
      '<div class="pt-id"><b>' + esc(s.name) + "</b><span>" + esc(s.short) + "</span></div>" +
      '<a class="pt-ext" href="' + esc(s.home) + '" target="_blank" rel="noopener noreferrer">Mở ↗</a>' +
      '<span class="pt-status load"><span class="spinner"></span> Đang tải…</span></div>' +
      '<div class="pt-body"><div class="pt-skel"></div></div></div>';
  }

  var ptTokens = {};
  var ptData = {};
  var ptQuotePrice = null;
  var ptQuoteSymbol = "";

  function ptFetchSource(sym, s, name, seq) {
    var tokKey = sym + ":" + s.key;
    var tok = (ptTokens[tokKey] || 0) + 1;
    ptTokens[tokKey] = tok;
    var url = "/api/pt/" + encodeURIComponent(sym) + "/" + s.key + "?name=" + encodeURIComponent(name || "");
    get(url).then(function (d) {
      if (seq !== ptSeq || ptTokens[tokKey] !== tok || !q("#pt-" + s.key)) return;
      ptFill(s, d);
    }).catch(function (e) {
      if (seq !== ptSeq || ptTokens[tokKey] !== tok || !q("#pt-" + s.key)) return;
      var item = q("#pt-" + s.key);
      var st = item.querySelector(".pt-status");
      st.className = "pt-status err";
      st.textContent = "Lỗi tải";
      ptData[s.key] = { covered: false, error: true, message: (e && e.message) || "Không tải được nguồn này" };
      ptCompare();
      item.querySelector(".pt-body").innerHTML = '<div class="pt-note">' +
        esc((e && e.message) || "Không tải được nguồn này") +
        '. <a href="' + esc(s.home) + '" target="_blank" rel="noopener noreferrer">Mở trang chính thức ↗</a></div>';
    });
  }

  function loadPT(sym, name, price) {
    var seq = ++ptSeq;
    ptData = {};
    ptQuoteSymbol = sym;
    ptQuotePrice = isFinite(price) && price > 0 ? price : null;
    ptCompare();
    PT_SOURCES.forEach(function (s) {
      ptFetchSource(sym, s, name, seq);
    });
  }

  function ptRefreshName(sym, name) {
    if (!name || name === sym) return;
    ["gs", "db", "ms", "ubs"].forEach(function (key) {
      var item = q("#pt-" + key);
      if (!item) return;
      var st = item.querySelector(".pt-status");
      if (st && st.classList.contains("ok")) return;
      var s = PT_SOURCES.filter(function (x) { return x.key === key; })[0];
      ptFetchSource(sym, s, name, ptSeq);
    });
  }

  function ptFill(s, d) {
    var item = q("#pt-" + s.key);
    if (!item) return;
    var st = item.querySelector(".pt-status");
    if (d.covered) {
      st.className = "pt-status ok";
      st.textContent = "Đã công bố";
    } else {
      st.className = "pt-status none";
      st.textContent = "Không coverage";
    }
    var body = item.querySelector(".pt-body");
    ptData[s.key] = d;
    body.innerHTML = ptBody(s, d);
    ptCompare();
    var hist = (d.history || []).filter(function (x) { return x.target; });
    var cv = q("#ptc_" + s.key);
    if (cv && hist.length > 1) {
      var hasPrice = hist.some(function (x) { return x.price; });
      var priceNow = ptQuotePrice || d.price_now || null;
      var series = [];
      if (hasPrice) {
        series.push({
          name: "Giá cổ phiếu tại thời điểm đánh giá",
          data: hist.map(function (x) { return x.price; }),
          color: "#2962ff", width: 1.6,
        });
      }
      series.push({
        name: "Giá mục tiêu " + s.short,
        data: hist.map(function (x) { return x.target; }),
        color: "#ff9800", width: 1.8,
      });
      if (priceNow) {
        series.push({
          name: "Giá hiện tại", data: hist.map(function () { return priceNow; }),
          color: "#787b86", width: 1.1, dash: [4, 3],
        });
      }
      mkChart(cv, {
        height: 180,
        labels: hist.map(function (x) { return x.date; }),
        series: series,
        yFormat: function (v) { return "$" + num(v, 0); },
        tipFormat: function (v) { return "$" + num(v, 2); },
      });
    }
  }

  function ptImg(u, alt) {
    var img = '<img class="pt-img" src="' + esc(u) + '" alt="' + esc(alt) + '">';
    if (/^https?:/i.test(String(u || ""))) {
      return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer" title="Mở ảnh gốc">' + img + "</a>";
    }
    return img;
  }

  function ptCompare() {
    var box = q("#ptCompare");
    if (!box) return;
    var loaded = Object.keys(ptData).length;
    var price = ptQuotePrice;
    var targets = [];
    var gaps = [];
    var rows = PT_SOURCES.map(function (s) {
      var d = ptData[s.key] || null;
      var latest = (d && d.latest) || {};
      var target = latest.target || null;
      var gap = null;
      if (target && price) gap = (target / price - 1) * 100;
      else if (d && d.target_upside_pct !== null && d.target_upside_pct !== undefined) gap = d.target_upside_pct;
      var acc = d && d.stats ? d.stats.accuracy : null;
      var n = d && d.stats ? d.stats.n : 0;
      if (target) targets.push(target);
      if (gap !== null && gap !== undefined && isFinite(gap)) gaps.push(gap);
      var status = !d ? "Đang tải…" : d.error ? "Lỗi tải" : d.covered
        ? ((!target && (d.chart_url || (d.chart_urls || []).length)) ? "Biểu đồ ảnh" : "")
        : "Không coverage";
      return { s: s, d: d, target: target, gap: gap, acc: acc, n: n, status: status };
    });
    var avgTarget = targets.length ? targets.reduce(function (a, b) { return a + b; }, 0) / targets.length : null;
    var avgGap = gaps.length ? gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length : null;
    var chart = "";
    if (targets.length >= 2) {
      chart = '<div class="pt-compare-chart"><div class="pt-cap">Giá mục tiêu 12 tháng tới theo định chế' +
        '<span>so với giá hiện tại' + (price ? " $" + num(price, 2) : "") + "</span></div>" +
        '<div class="pt-legend"><span><i style="background:#ff9800"></i>Giá mục tiêu 12T</span>' +
        '<span><i style="background:#2962ff"></i>Giá hiện tại</span></div>' +
        '<canvas id="ptc_compare"></canvas></div>';
    }
    var body = rows.map(function (r) {
      var gapTxt = r.gap === null || r.gap === undefined ? "–" : (r.gap >= 0 ? "+" : "") + num(r.gap, 1) + "%";
      var gapCls = r.gap === null || r.gap === undefined ? "" : r.gap >= 0 ? "up" : "down";
      var accTxt = r.acc === null || r.acc === undefined ? "–" : num(r.acc, 1) + "%";
      return "<tr><td>" + r.s.rank + "</td><td><b>" + esc(r.s.short) + "</b><small>" + esc(r.s.name) + "</small></td>" +
        "<td>" + (r.target ? "$" + num(r.target) : "–") + "</td>" +
        "<td>" + esc(r.d && r.d.latest ? ptRating(r.d.latest.rating) : "–") + "</td>" +
        '<td class="' + gapCls + '">' + gapTxt + "</td>" +
        "<td>" + accTxt + "</td>" +
        "<td>" + (r.n ? r.n : "–") + "</td>" +
        "<td>" + esc(r.d && r.d.latest && r.d.latest.date ? r.d.latest.date : r.status || "–") + "</td></tr>";
    }).join("");
    if (avgTarget !== null) {
      body += '<tr class="pt-compare-total"><td></td><td><b>Trung bình</b><small>' + targets.length + " định chế có số</small></td>" +
        "<td>$" + num(avgTarget) + "</td><td>–</td>" +
        '<td class="' + (avgGap === null ? "" : avgGap >= 0 ? "up" : "down") + '">' +
        (avgGap === null ? "–" : (avgGap >= 0 ? "+" : "") + num(avgGap, 1) + "%") + "</td>" +
        "<td>–</td><td>–</td><td>–</td></tr>";
    }
    box.innerHTML = '<div class="pt-compare-head"><div><b>So sánh 9 định chế</b>' +
      '<span>Giá mục tiêu 12 tháng tới, gap so với giá hiện tại và độ chính xác quá khứ</span></div>' +
      '<span class="pt-compare-count">' + loaded + "/" + PT_SOURCES.length + " nguồn</span></div>" +
      (chart || '<div class="pt-compare-empty">Chưa đủ dữ liệu số để vẽ biểu đồ so sánh.</div>') +
      '<div class="pt-compare-wrap"><table class="pt-compare-table"><thead><tr>' +
      "<th>#</th><th>Định chế</th><th>Giá mục tiêu 12T</th><th>Rating</th><th>Gap vs giá hiện tại</th>" +
      "<th>Accuracy 12T</th><th>Mẫu</th><th>Cập nhật / trạng thái</th></tr></thead><tbody>" + body +
      "</tbody></table></div>" +
      '<div class="pt-compare-note">Gap = giá mục tiêu 12 tháng tới / giá hiện tại − 1. Giá mục tiêu là quan điểm của từng định chế, không phải dự báo chắc chắn. Nguồn chỉ công bố biểu đồ ảnh được đọc bằng OCR và ghi rõ.</div>';

    var cv = q("#ptc_compare");
    if (cv && price && targets.length >= 2) {
      var labels = PT_SOURCES.map(function (s) { return s.short; });
      var data = PT_SOURCES.map(function (s) {
        var d = ptData[s.key] || {};
        return (d.latest && d.latest.target) || null;
      });
      mkChart(cv, {
        height: 210,
        labels: labels,
        bars: [{ name: "Giá mục tiêu 12T", data: data, color: "#ff9800" }],
        series: [{ name: "Giá hiện tại", data: labels.map(function () { return price; }), color: "#2962ff", width: 1.5 }],
        allLabels: true,
        yFormat: function (v) { return "$" + num(v, 0); },
        tipFormat: function (v) { return "$" + num(v, 2); },
      });
    }
  }

  function ptBody(s, d) {
    var st = d.stats || {};
    var latest = d.latest || {};
    var hist = (d.history || []).filter(function (x) { return x.target; });
    var target = latest.target;
    var rating = latest.rating;
    var acc = st.accuracy;
    var n = st.n || 0;
    var priceNow = ptQuotePrice || d.price_now || null;
    var gap = (target && priceNow) ? (target / priceNow - 1) * 100 : d.target_upside_pct;
    var out = "";

    if (!d.covered) {
      out += '<div class="pt-note">' +
        esc(d.message || ("Không tìm thấy mã này trong dữ liệu công khai của " + s.name + " tại thời điểm hiện tại.")) +
        ' <a href="' + esc(d.source_url || s.home) + '" target="_blank" rel="noopener noreferrer">Tra cứu trực tiếp ↗</a></div>';
      return out;
    }

    out += '<div class="pt-metrics">' +
      '<div><span>Giá mục tiêu 12T</span><b>' + (target ? "$" + num(target) : "–") + "</b><small>" +
        (latest.date ? "cập nhật " + esc(latest.date) : target ? "nguồn công bố gần nhất" : "không công bố dạng số") +
      "</small></div>" +
      '<div><span>Rating</span><b class="' + ptRatingCls(rating) + '">' + esc(ptRating(rating)) + "</b><small>" +
        esc(d.analyst || d.company_name || s.short) + "</small></div>" +
      '<div><span>Accuracy 12 tháng</span><b class="' + ptAccCls(acc) + '">' +
        (acc === null || acc === undefined ? "–" : num(acc, 1) + "%") + "</b><small>" +
        (n ? n + " mẫu đã đủ 12 tháng" : hist.length ? "chưa đủ dữ liệu 12 tháng" : (d.chart_url || (d.chart_urls || []).length) ? "biểu đồ ảnh, không chấm điểm" : "nguồn không công bố chuỗi số") + "</small></div>" +
      '<div><span>Đúng hướng</span><b>' +
        (st.hit_rate_pct === null || st.hit_rate_pct === undefined ? "–" : num(st.hit_rate_pct, 1) + "%") + "</b><small>" +
        (st.hit_rate_pct === null || st.hit_rate_pct === undefined ? (n ? "nguồn không kèm rating" : "chưa đủ mẫu") : "TB lệch " + num(st.bias_pct, 1) + "%") + "</small></div>" +
      "</div>";

    if (priceNow) {
      out += '<div class="pt-gap"><span>Giá hiện tại <b>$' + num(priceNow) + "</b></span>";
      if (target && gap !== null && gap !== undefined && isFinite(gap)) {
        out += '<span class="pt-arrow">→</span>' +
          '<span>Kỳ vọng 12T <b>$' + num(target) + "</b></span>" +
          '<b class="' + (gap >= 0 ? "up" : "down") + '">' + (gap >= 0 ? "+" : "") + num(gap, 1) + "%</b>" +
          '<small>gap tới giá mục tiêu</small>';
      } else if (target) {
        out += '<span class="pt-arrow">→</span><span>Giá mục tiêu <b>$' + num(target) +
          "</b></span><small>chưa tính được gap</small>";
      } else {
        out += '<small>chưa có giá mục tiêu dạng số</small>';
      }
      out += "</div>";
    } else if (target) {
      out += '<div class="pt-gap"><span>Giá mục tiêu 12T <b>$' + num(target) +
        '</b></span><small>chưa có giá hiện tại</small></div>';
    }

    if (acc !== null && acc !== undefined) {
      out += '<div class="pt-acc"><div class="pt-acc-head"><span>Sai lệch tuyệt đối trung bình ' +
        (st.mape_pct === null || st.mape_pct === undefined ? "–" : num(st.mape_pct, 1) + "%") + "</span><span>" +
        (st.window ? esc(st.window[0]) + " → " + esc(st.window[1]) : "") + "</span></div>" +
        '<div class="pt-acc-track"><i class="' + ptAccCls(acc) + '" style="width:' +
        Math.max(2, Math.min(100, acc)).toFixed(1) + '%"></i></div></div>';
    }

    if (hist.length > 1) {
      var hasPrice = hist.some(function (x) { return x.price; });
      out += '<div class="pt-chart"><div class="pt-cap">Lịch sử giá mục tiêu <span>' +
        hist.length + " lần công bố</span></div>" +
        '<div class="pt-legend">' +
          (hasPrice ? '<span><i style="background:#2962ff"></i>Giá cổ phiếu tại thời điểm đánh giá</span>' : "") +
          '<span><i style="background:#ff9800"></i>Giá mục tiêu</span>' +
          (priceNow ? '<span><i style="background:#787b86"></i>Giá hiện tại</span>' : "") +
        "</div>" +
        '<canvas id="ptc_' + s.key + '"></canvas></div>';
    }

    if (d.chart_url) {
      if (hist.length > 1) {
        out += '<details class="pt-disc"><summary>Biểu đồ ảnh công bố chính thức (đã đọc thành số ở trên)</summary>' +
          '<div class="pt-chart" style="margin-top:8px">' + ptImg(d.chart_url, "Biểu đồ giá mục tiêu " + s.name) + "</div></details>";
      } else {
        out += '<div class="pt-chart"><div class="pt-cap">Biểu đồ công bố chính thức</div>' +
          ptImg(d.chart_url, "Biểu đồ giá mục tiêu " + s.name) + "</div>";
      }
    }

    if ((d.chart_urls || []).length) {
      out += '<div class="pt-chart"><div class="pt-cap">Biểu đồ định giá công bố chính thức <span>' +
        d.chart_urls.length + " biểu đồ</span></div><div class=\"pt-imgs\">" +
        d.chart_urls.map(function (u) {
          return ptImg(u, "Biểu đồ định giá " + s.name);
        }).join("") + "</div></div>";
    }

    if (d.valuation) {
      var val = String(d.valuation);
      var shortVal = val.length > 1200 ? val.slice(0, 1200) + "…" : val;
      out += '<details class="pt-val"><summary>Định giá &amp; luận điểm của ' + esc(s.name) +
        "</summary><div>" + esc(shortVal) + "</div></details>";
    }

    if ((d.disclosures || []).length) {
      out += '<details class="pt-disc"><summary>Disclosure &amp; xung đột lợi ích (' +
        d.disclosures.length + ")</summary><ul>" +
        d.disclosures.slice(0, 10).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") +
        (d.disclosures.length > 10 ? '<li class="muted">… còn ' + (d.disclosures.length - 10) + " mục</li>" : "") +
        "</ul></details>";
    }

    if (!hist.length && !d.chart_url && !(d.chart_urls || []).length) {
      out += '<div class="pt-note">' + esc(d.message ||
        (s.name + " chỉ công bố coverage/analyst hoặc đường dẫn tra cứu; không có chuỗi giá mục tiêu dạng số trong dữ liệu công khai.")) + "</div>";
    }

    out += '<div class="pt-links"><a class="rel" href="' + esc(d.source_url || s.home) +
      '" target="_blank" rel="noopener noreferrer">Mở trang công bố chính thức ↗</a>' +
      (d.ric ? '<span class="pt-tag">RIC ' + esc(d.ric) + "</span>" : "") +
      (d.ocr ? '<span class="pt-tag" title="' + esc(d.ocr_note || "Đọc tự động từ biểu đồ ảnh") + '">OCR biểu đồ ảnh</span>' : "") +
      (d.single_stock_covered === false ? '<span class="pt-tag">Coverage theo danh mục</span>' : "") +
      "</div>";
    return out;
  }

  // =========================================================================
  // Công ty & tài chính nâng cao (kiểu app chứng khoán)
  // =========================================================================
  var fundData = null, fundCharts = [], fundTab = "indicators";
  var fundMetric = "eps", fundPeriod = "quarter", fundEst = "revenue", fundPer = "revenuePer";
  var ORANGE = "#f0a202";
  // Bảng màu sống động cho các chỉ báo
  var FUND_COLORS = { eps: "#f0a202", fcf: "#22c55e", roe: "#8b5cf6", roa: "#06b6d4", currentRatio: "#f43f5e", equityRatio: "#3b82f6" };
  var PER_COLORS = { revenuePer: "#3b82f6", opPer: "#8b5cf6", netPer: "#14b8a6" };
  var KPIC = ["#3b82f6", "#8b5cf6", "#22c55e", "#f0a202", "#06b6d4", "#ec4899", "#f43f5e", "#14b8a6", "#a855f7"];
  var SECTION_COLORS = { indicators: "#8b5cf6", estimates: "#06b6d4", dividends: "#f0a202", holders: "#ec4899", profile: "#22c55e" };

  function fundShell() {
    return '<div class="card section fund-panel"><h3>Công ty &amp; tài chính ' +
      '<span class="sub">Chỉ báo · Ước tính · Cổ tức · Cổ đông · Hồ sơ</span></h3>' +
      '<div id="fundBody"><div class="loading"><span class="spinner"></span> Đang tải dữ liệu công ty…</div></div></div>';
  }

  function loadFundamentals(sym) {
    fundData = null;
    get("/api/fundamentals/" + encodeURIComponent(sym)).then(function (d) {
      if (!q("#fundBody")) return;
      fundData = d;
      renderFund();
    }).catch(function (e) {
      var b = q("#fundBody");
      if (b) b.innerHTML = '<div class="note">' + esc(e.message || "Không tải được dữ liệu công ty") + "</div>";
    });
  }

  function fchart(el, cfg) { if (!el) return; var c = new SFChart.Chart(el, cfg); fundCharts.push(c); return c; }
  function fPeriod(p, mode) {
    p = String(p || "");
    if (mode === "quarter") { var m = /^(\d{4})-(\d{2})/.exec(p); if (m) return "Q" + Math.ceil(parseInt(m[2], 10) / 3) + "/" + m[1].slice(2); }
    return p.slice(0, 4);
  }
  function fundCards(tabsHtml, paneHtml) {
    return '<div class="chips fund-tabs">' + tabsHtml + '</div><div id="fundPane">' + paneHtml + "</div>";
  }
  function chips(cur, items, attr) {
    return items.map(function (x) {
      return '<span class="chip' + (cur === x[0] ? " active" : "") + '" data-' + attr + '="' + x[0] + '">' + x[1] + "</span>";
    }).join("");
  }
  function drawDonut(canvas, items) {
    if (!canvas) return;
    var dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    var w = canvas.clientWidth || 240, h = canvas.clientHeight || 240;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    var cx = w / 2, cy = h / 2, r = Math.min(w, h) / 2 - 4, ir = r * 0.6;
    var total = items.reduce(function (s, x) { return s + (x.value || 0); }, 0) || 1;
    var a = -Math.PI / 2;
    items.forEach(function (it) {
      var ang = (it.value || 0) / total * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a, a + ang); ctx.closePath();
      ctx.fillStyle = it.color; ctx.fill(); a += ang;
    });
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath(); ctx.arc(cx, cy, ir, 0, Math.PI * 2); ctx.fill();
    ctx.globalCompositeOperation = "source-over";
  }

  function renderFund() {
    var body = q("#fundBody");
    if (!body || !fundData) return;
    fundCharts = [];
    body.innerHTML = fundStackHTML();
    drawFundStack();
  }

  function fundMetricsData(mode) {
    var ind = ((fundData.indicators || {})[mode]) || { periods: [] };
    var periods = (ind.periods || []).slice().reverse();
    var lag = mode === "quarter" ? 4 : 1;
    function pack(key) {
      var raw = (ind[key] || []).slice().reverse();
      var grow = raw.map(function (v, i) { var p = raw[i - lag]; return (v != null && p) ? (v / p - 1) : null; });
      return { raw: raw, grow: grow };
    }
    return { periods: periods, labels: periods.map(function (p) { return fPeriod(p, mode); }), pack: pack };
  }

  function miniChart(id, label, unit) {
    return '<div class="fin-mini"><div class="fin-mini-head"><span>' + label + '</span><b class="muted">' + unit +
      '</b></div><canvas id="' + id + '"></canvas></div>';
  }

  function fundStackHTML() {
    var cur = fundData.current || {};
    var indDefs = [["eps", "EPS", "USD"], ["fcf", "FCF", "USD"], ["roe", "ROE", "%"], ["roa", "ROA", "%"], ["currentRatio", "Tỷ lệ hiện tại", "×"], ["equityRatio", "Tỷ lệ vốn CSH", "%"]];
    var perDefs = [["revenuePer", "Doanh thu/Nhân viên"], ["opPer", "Lợi nhuận HĐ/Nhân viên"], ["netPer", "Thu nhập ròng/Nhân viên"]];
    var h = '<div class="chips" style="margin-bottom:4px">' + chips(fundPeriod, [["quarter", "Hàng quý"], ["annual", "Hàng năm"]], "fper") + "</div>";

    h += secHead("indicators", "Chỉ báo tài chính");
    h += '<div class="grid g-3 fund-kpis">' + [
      ["P/E", cur.pe != null ? num(cur.pe, 1) : "–"],
      ["Forward P/E", cur.forwardPE != null ? num(cur.forwardPE, 1) : "–"],
      ["P/B", cur.pb != null ? num(cur.pb, 2) : "–"],
      ["ROE", cur.roe != null ? pct(cur.roe, 1) : "–"],
      ["ROA", cur.roa != null ? pct(cur.roa, 1) : "–"],
      ["Beta", cur.beta != null ? num(cur.beta, 2) : "–"],
      ["Cổ tức", cur.dividendYield != null ? num(cur.dividendYield, 2) + "%" : "–"],
      ["Giá mục tiêu", cur.targetMean != null ? "$" + num(cur.targetMean, 1) : "–"],
      ["Chuyên gia", cur.analysts != null ? num(cur.analysts, 0) : "–"],
    ].map(function (r, i) { return kpi(r[0], r[1], KPIC[i % KPIC.length]); }).join("") + "</div>";
    h += '<div class="fund-grid">' + indDefs.map(function (m) {
      return '<div class="fin-mini" style="--mc:' + (FUND_COLORS[m[0]] || ORANGE) + '"><div class="fin-mini-head"><span>' + m[1] + '</span><b class="muted">' + m[2] + '</b></div><canvas id="fum_' + m[0] + '"></canvas></div>';
    }).join("") + "</div>";

    h += secHead("estimates", "Ước tính tài chính") +
      '<div class="fund-grid g-2">' +
      '<div class="fin-chart"><div class="fin-cap">Doanh thu <span>thực tế &amp; ước tính</span></div><canvas id="fest_rev"></canvas></div>' +
      '<div class="fin-chart"><div class="fin-cap">EPS <span>thực tế &amp; ước tính</span></div><canvas id="fest_eps"></canvas></div>' +
      "</div>" + estimatesTablesHTML();

    h += secHead("dividends", "Cổ tức &amp; chia tách") + dividendsHTML();
    h += secHead("holders", "Cổ đông &amp; giao dịch nội bộ") + holdersHTML();
    h += secHead("profile", "Hồ sơ &amp; hiệu quả hoạt động") + profileHTML();
    return h;
  }

  function secHead(key, label) {
    return '<h4 class="fund-h" style="--hc:' + (SECTION_COLORS[key] || "var(--accent)") + '">' + label + "</h4>";
  }

  function estimatesTablesHTML() {
    var est = fundData.estimate || {};
    function tbl(title, rows) {
      if (!rows.length) return "";
      return '<div class="tbl-wrap" style="margin-top:8px"><table class="tbl"><thead><tr><th>' + esc(title) +
        '</th><th class="num">Giá trị TB</th><th class="num">Tăng trưởng</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return "<tr><td>" + esc(r[0]) + '</td><td class="num">' + r[1] + '</td><td class="num ' + cls(parseFloat(String(r[2]))) + '">' + r[2] + "</td></tr>";
        }).join("") + "</tbody></table></div>";
    }
    var rev = (est.revenue || []).map(function (r, i) { return ["Doanh thu kỳ " + (i + 1), "$" + moneyVi(r.avg), pct(r.growth, 1)]; });
    var eps = (est.eps || []).map(function (r, i) { return ["EPS kỳ " + (i + 1), num(r.avg, 2), pct(r.growth, 1)]; });
    return tbl("Ước tính doanh thu", rev) + tbl("Ước tính EPS", eps) + earningsTable();
  }

  function dividendsHTML() {
    var dv = (fundData.dividends || []).slice(-24);
    var sp = fundData.splits || [];
    var splits = sp.length ? sp.slice().reverse().slice(0, 6).map(function (x) {
      return '<div class="kv"><span class="k">' + esc(x.date) + '</span><span class="v">Chia tách ' + num(x.ratio, 2) + " : 1</span></div>";
    }).join("") : '<div class="muted" style="padding:6px 0">Không có dữ liệu chia tách.</div>';
    var recent = dv.slice(-6).reverse().map(function (x) {
      return '<div class="kv"><span class="k">' + esc(x.date) + '</span><span class="v">$' + num(x.value, 2) + "</span></div>";
    }).join("");
    return '<div class="fin-chart"><div class="fin-cap">Cổ tức trên mỗi cổ phiếu <span>' + esc(fundData.currency || "USD") + '</span></div>' +
      '<div class="fin-legend"><span><i style="background:' + ORANGE + '"></i>Cổ tức/cổ phiếu</span></div><canvas id="fdiv"></canvas></div>' +
      '<div class="grid g-2" style="margin-top:12px"><div class="card"><h3>Chia tách cổ phiếu</h3>' + splits + "</div>" +
      '<div class="card"><h3>Cổ tức gần đây</h3>' + recent + "</div></div>";
  }

  function holdersHTML() {
    var inst = ((fundData.holders || {}).institutions || []).slice(0, 6);
    var ins = ((fundData.insiders || {}).transactions) || [];
    return '<div class="grid g-2">' +
      '<div class="card"><h3>Tổng quan cổ đông</h3><canvas id="fdonut" style="width:100%;height:230px"></canvas>' +
      '<div id="fdonutList" class="tbl-wrap" style="margin-top:8px"></div></div>' +
      '<div class="card"><h3>Hoạt động của Insider</h3><canvas id="fins"></canvas>' +
      '<div class="tbl-wrap" style="margin-top:8px;max-height:300px"><table class="tbl"><thead><tr><th>Người</th><th>Chức danh</th><th class="num">Cổ phiếu</th><th class="num">Giá trị</th><th>Ngày</th></tr></thead><tbody>' +
      ins.slice(0, 12).map(function (t) {
        return "<tr><td>" + esc(t.Insider || "–") + '</td><td class="muted">' + esc(t.Position || "–") +
          '</td><td class="num">' + big(Math.abs(t.Shares || 0)) + '</td><td class="num">$' + moneyVi(Math.abs(t.Value || 0)) +
          "</td><td>" + esc(String(t["Start Date"] || "")) + "</td></tr>";
      }).join("") + "</tbody></table></div></div></div>";
  }

  function profileHTML() {
    var p = fundData.profile || {};
    return '<div class="grid g-2">' +
      '<div class="card"><h3>Tổng quan công ty</h3>' + [
        ["Mã", esc(fundData.symbol)], ["Công ty", esc(p.name || "–")], ["Loại", esc(p.type || "–")],
        ["Sàn", esc(p.exchange || "–")], ["Ngành", esc(p.industry || p.sector || "–")],
        ["Thả nổi", p.floatShares ? big(p.floatShares) : "–"],
        ["% thả nổi", p.floatPct != null ? num(p.floatPct * 100, 1) + "%" : "–"],
        ["Vốn hóa thị trường", p.marketCap ? "$" + moneyVi(p.marketCap) : "–"],
        ["Nhân viên", p.employees ? num(p.employees, 0) : "–"],
      ].map(function (r) { return '<div class="kv"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + "</span></div>"; }).join("") + "</div>" +
      '<div class="card"><h3>Liên hệ</h3>' + [
        ["Địa chỉ", esc([p.address, p.city, p.state, p.country].filter(Boolean).join(", ") || "–")],
        ["Mã bưu chính", esc(p.zip || "–")], ["Số điện thoại", esc(p.phone || "–")],
        ["Trang web", p.website ? '<a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">' + esc(p.website) + "</a>" : "–"],
      ].map(function (r) { return '<div class="kv"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + "</span></div>"; }).join("") + "</div></div>" +
      '<div class="fund-grid" style="margin-top:12px">' +
      ['<div class="fin-mini"><div class="fin-mini-head"><span>Doanh thu/Nhân viên</span><b class="muted">USD</b></div><canvas id="fpe_revenuePer"></canvas></div>',
       '<div class="fin-mini"><div class="fin-mini-head"><span>Lợi nhuận HĐ/Nhân viên</span><b class="muted">USD</b></div><canvas id="fpe_opPer"></canvas></div>',
       '<div class="fin-mini"><div class="fin-mini-head"><span>Thu nhập ròng/Nhân viên</span><b class="muted">USD</b></div><canvas id="fpe_netPer"></canvas></div>'].join("") +
      "</div>" + (p.summary ? '<div class="note" style="margin-top:10px">' + esc(p.summary) + "</div>" : "");
  }

  function drawFundStack() {
    var d = fundMetricsData(fundPeriod);
    [["eps", "usd"], ["fcf", "usd"], ["roe", "pct"], ["roa", "pct"], ["currentRatio", "x"], ["equityRatio", "pct"]].forEach(function (m) {
      var el = document.getElementById("fum_" + m[0]); if (!el) return;
      var p = d.pack(m[0]);
      fchart(el, {
        height: 180, labels: d.labels, bars: [{ name: m[0], data: p.raw, color: FUND_COLORS[m[0]] || ORANGE }],
        yFormat: m[1] === "pct" ? function (v) { return num(v * 100, 0) + "%"; } : function (v) { return SFChart.fmtCompact(v); },
        tipFormat: m[1] === "pct" ? function (v) { return num(v * 100, 1) + "%"; } : m[1] === "x" ? function (v) { return num(v, 2) + "×"; } : function (v) { return "$" + moneyVi(v); },
      });
    });

    var qtr = (fundData.statements || {}).quarter || {};
    function estChart(id, kind) {
      var el = document.getElementById(id); if (!el) return;
      var estRows = ((fundData.estimate || {})[kind === "rev" ? "revenue" : "eps"]) || [];
      var acts, labels;
      if (kind === "rev") {
        var row = ((qtr.income || {}).rows || []).filter(function (r) { return r.key === "Total Revenue" || r.key === "Operating Revenue"; })[0] || {};
        acts = (row.values || []).slice(0, 4).reverse();
        labels = ((qtr.income || {}).periods || []).slice(0, 4).reverse().map(function (x) { return fPeriod(x, "quarter"); });
      } else {
        var ind = ((fundData.indicators || {}).quarter) || {};
        acts = (ind.eps || []).slice(0, 4).reverse();
        labels = (ind.periods || []).slice(0, 4).reverse().map(function (x) { return fPeriod(x, "quarter"); });
      }
      var ev = estRows.map(function (r) { return r.avg; });
      var series = [
        { name: "Thực tế", data: acts, color: kind === "rev" ? "#22d3ee" : "#a78bfa", width: 2 },
        { name: "Ước tính", data: acts.map(function () { return null; }).concat(ev), color: "#f0a202", width: 2 },
      ];
      labels = labels.concat(estRows.map(function (r, i) { return "ƯT" + (i + 1); }));
      fchart(el, {
        height: 210, labels: labels, series: series, zeroLine: true,
        yFormat: function (v) { return SFChart.fmtCompact(v); }, tipFormat: function (v) { return "$" + moneyVi(v); },
      });
    }
    estChart("fest_rev", "rev");
    estChart("fest_eps", "eps");

    var dv = (fundData.dividends || []).slice(-24);
    fchart(document.getElementById("fdiv"), {
      height: 200, bars: [{ name: "Cổ tức", data: dv.map(function (x) { return x.value; }), color: "#ff8a00" }],
      labels: dv.map(function (x) { return String(x.date).slice(0, 7); }),
      yFormat: function (v) { return "$" + num(v, 2); }, tipFormat: function (v) { return "$" + num(v, 2); },
    });

    var inst = ((fundData.holders || {}).institutions || []).slice(0, 6);
    var colors = ["#1f6feb", "#4c9aff", "#2ea043", "#f0a202", "#e8890c", "#9aa0ab"];
    var items = inst.map(function (x, i) { return { name: x.Holder, value: x.pctHeld, color: colors[i % colors.length] }; });
    var known = items.reduce(function (s, x) { return s + (x.value || 0); }, 0);
    if (known < 1) items.push({ name: "Khác", value: Math.max(0, 1 - known), color: "#8b949e" });
    drawDonut(document.getElementById("fdonut"), items);
    var dl = document.getElementById("fdonutList");
    if (dl) dl.innerHTML = '<table class="tbl"><thead><tr><th>Người nắm giữ</th><th class="num">% nắm giữ</th></tr></thead><tbody>' +
      items.map(function (x) { return '<tr><td><span class="dot" style="background:' + x.color + '"></span>' + esc(x.name || "–") + '</td><td class="num">' + num((x.value || 0) * 100, 2) + "%</td></tr>"; }).join("") + "</tbody></table>";

    var ins = ((fundData.insiders || {}).transactions) || [];
    var byMonth = {};
    ins.forEach(function (t) {
      var m = String(t["Start Date"] || "").slice(0, 7); if (!m) return;
      var buy = /purchase|buy|acqui|gift/i.test(String(t.Transaction || "") + String(t.Text || ""));
      var sh = Math.abs(t.Shares || 0);
      byMonth[m] = byMonth[m] || { buy: 0, sell: 0 };
      if (buy) byMonth[m].buy += sh; else byMonth[m].sell -= sh;
    });
    var mk = Object.keys(byMonth).sort().slice(-8);
    fchart(document.getElementById("fins"), {
      height: 200, labels: mk, zeroLine: true,
      bars: [
        { name: "Mua", data: mk.map(function (m) { return byMonth[m].buy || null; }), color: "#2ea043" },
        { name: "Bán", data: mk.map(function (m) { return byMonth[m].sell || null; }), color: "#ef5350" },
      ],
      yFormat: function (v) { return SFChart.fmtCompact(v); }, tipFormat: function (v) { return big(Math.abs(v)); },
    });

    var pe = ((fundData.perEmployee || {})[fundPeriod]) || null;
    if (pe) {
      var pperiods = (pe.periods || []).slice().reverse();
      ["revenuePer", "opPer", "netPer"].forEach(function (k) {
        var el = document.getElementById("fpe_" + k); if (!el) return;
        fchart(el, {
          height: 180, bars: [{ name: k, data: (pe[k] || []).slice().reverse(), color: PER_COLORS[k] || ORANGE }],
          labels: pperiods.map(function (x) { return fPeriod(x, fundPeriod); }),
          yFormat: function (v) { return "$" + SFChart.fmtCompact(v); }, tipFormat: function (v) { return "$" + moneyVi(v); },
        });
      });
    }
  }

  // ---- Chỉ báo tài chính
  function fundIndicators(pane) {
    var ind = ((fundData.indicators || {})[fundPeriod]) || { periods: [] };
    var cur = fundData.current || {};
    var metrics = [["eps", "EPS"], ["fcf", "FCF"], ["roe", "ROE"], ["roa", "ROA"], ["currentRatio", "Tỷ lệ hiện tại"], ["equityRatio", "Tỷ lệ vốn CSH"]];
    var periods = (ind.periods || []).slice().reverse();
    var raw = (ind[fundMetric] || []).slice().reverse();
    var lag = fundPeriod === "quarter" ? 4 : 1;
    var grow = raw.map(function (v, i) { var p = raw[i - lag]; return (v != null && p) ? (v / p - 1) : null; });
    var isPct = (fundMetric === "roe" || fundMetric === "roa" || fundMetric === "currentRatio" || fundMetric === "equityRatio");
    var labels = periods.map(function (p) { return fPeriod(p, fundPeriod); });
    pane.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;gap:10px;margin:2px 0 10px">' +
        '<div class="chips">' + chips(fundPeriod, [["quarter", "Hàng quý"], ["annual", "Hàng năm"]], "fper") + "</div>" +
        '<div class="chips">' + chips(fundMetric, metrics, "ind") + "</div>" +
      "</div>" +
      '<div class="fin-chart"><div class="fin-cap">' + (metrics.filter(function (m) { return m[0] === fundMetric; })[0] || ["", "Chỉ báo"])[1] + ' <span>' + (isPct ? "%" : "USD") + "</span></div>" +
        '<canvas id="fu_ind"></canvas></div>' +
      '<div class="fin-chart"><div class="fin-cap">Tăng trưởng so với cùng kỳ <span>%</span></div><canvas id="fu_grow"></canvas></div>' +
      '<div class="tbl-wrap" style="margin-top:8px"><table class="tbl"><thead><tr><th>Kỳ</th>' +
        periods.map(function (p) { return "<th>" + esc(fPeriod(p, fundPeriod)) + "</th>"; }).reverse().join("") + "</tr></thead><tbody>" +
        '<tr><td>Giá trị</td>' + raw.slice().reverse().map(function (v) {
          var cell = v == null ? "–" : (fundMetric === "eps" ? "$" + num(v, 2) : isPct ? num(v * 100, 1) + "%" : "$" + moneyVi(v));
          return "<td>" + cell + "</td>";
        }).join("") + "</tr>" +
        '<tr><td>So cùng kỳ</td>' + grow.slice().reverse().map(function (v) { return '<td class="' + cls(v) + '">' + (v == null ? "–" : pct(v, 1)) + "</td>"; }).join("") + "</tr>" +
      "</tbody></table></div>" +
      '<h4 class="fund-h">Chỉ số hiện tại</h4>' +
      '<div class="grid g-3 fund-kpis">' +
        kpi("P/E", cur.pe != null ? num(cur.pe, 1) : "–") +
        kpi("Forward P/E", cur.forwardPE != null ? num(cur.forwardPE, 1) : "–") +
        kpi("P/B", cur.pb != null ? num(cur.pb, 2) : "–") +
        kpi("ROE", cur.roe != null ? pct(cur.roe, 1) : "–") +
        kpi("ROA", cur.roa != null ? pct(cur.roa, 1) : "–") +
        kpi("Beta", cur.beta != null ? num(cur.beta, 2) : "–") +
        kpi("Cổ tức", cur.dividendYield != null ? num(cur.dividendYield, 2) + "%" : "–") +
        kpi("Giá mục tiêu", cur.targetMean != null ? "$" + num(cur.targetMean, 1) : "–") +
        kpi("Số chuyên gia", cur.analysts != null ? num(cur.analysts, 0) : "–") +
      "</div>";
    fchart(document.getElementById("fu_ind"), {
      height: 220, labels: labels, bars: [{ name: "Giá trị", data: raw, color: ORANGE }],
      yFormat: function (v) { return isPct ? num(v * 100, 0) + "%" : SFChart.fmtCompact(v); },
      tipFormat: function (v) { return isPct ? num(v * 100, 1) + "%" : "$" + moneyVi(v); },
    });
    fchart(document.getElementById("fu_grow"), {
      height: 170, labels: labels, zeroLine: true, series: [{ name: "Tăng trưởng", data: grow, color: "#d1d4dc", width: 1.8 }],
      yFormat: function (v) { return num(v * 100, 0) + "%"; }, tipFormat: function (v) { return pct(v, 1); },
    });
  }
  function kpi(label, value, color) {
    return '<div class="fund-kpi" style="--kc:' + (color || "var(--accent)") + '"><span>' + esc(label) + "</span><b>" + value + "</b></div>";
  }

  // ---- Ước tính
  function fundEstimates(pane) {
    var est = fundData.estimate || {};
    var q = (fundData.statements || {}).quarter || {};
    var series, rows, labels = [];
    if (fundEst === "revenue") {
      var inc = q.income; var acts = inc ? (inc.rows.filter(function (r) { return r.key === "Total Revenue" || r.key === "Operating Revenue"; })[0] || {}).values || [] : [];
      labels = (inc ? inc.periods : []).slice(0, 4).reverse().map(function (p) { return fPeriod(p, "quarter"); });
      var av = acts.slice(0, 4).reverse();
      var ev = (est.revenue || []).map(function (r) { return r.avg; });
      var el = (est.revenue || []).map(function (r, i) { return "Ước tính " + (i + 1); });
      series = [
        { name: "Thực tế", data: av, color: "#d1d4dc", width: 2 },
        { name: "Ước tính", data: av.map(function () { return null; }).concat(ev), color: ORANGE, width: 2 },
      ];
      labels = labels.concat(el);
      rows = (est.revenue || []).map(function (r, i) { return ["Ước tính " + (i + 1), "$" + moneyVi(r.avg), pct(r.growth, 1)]; });
    } else if (fundEst === "eps") {
      var ind = ((fundData.indicators || {}).quarter) || {};
      var ae = (ind.eps || []).slice(0, 4).reverse();
      labels = (ind.periods || []).slice(0, 4).reverse().map(function (p) { return fPeriod(p, "quarter"); });
      var ee = (est.eps || []).map(function (r) { return r.avg; });
      series = [
        { name: "Thực tế", data: ae, color: "#d1d4dc", width: 2 },
        { name: "Ước tính", data: ae.map(function () { return null; }).concat(ee), color: ORANGE, width: 2 },
      ];
      labels = labels.concat((est.eps || []).map(function (r, i) { return "Ước tính " + (i + 1); }));
      rows = (est.eps || []).map(function (r, i) { return ["Ước tính " + (i + 1), num(r.avg, 2), pct(r.growth, 1)]; });
    } else {
      var ni = q.income ? (q.income.rows.filter(function (r) { return r.key === "Net Income"; })[0] || {}).values || [] : [];
      labels = (q.income ? q.income.periods : []).slice(0, 4).reverse().map(function (p) { return fPeriod(p, "quarter"); });
      var ann = ni.slice(0, 4).reverse();
      series = [{ name: "Thu nhập ròng", data: ann, color: ORANGE, width: 2 }];
      rows = [];
    }
    pane.innerHTML =
      '<div class="chips" style="margin-bottom:10px">' + chips(fundEst, [["revenue", "Doanh thu"], ["netIncome", "Thu nhập ròng"], ["eps", "EPS"]], "est") + "</div>" +
      '<div class="fin-chart"><div class="fin-cap">Thực tế &amp; ước tính <span>USD</span></div>' +
        '<div class="fin-legend"><span><i style="background:#d1d4dc"></i>Thực tế</span><span><i style="background:' + ORANGE + '"></i>Ước tính</span></div>' +
        '<canvas id="fu_est"></canvas></div>' +
      (rows.length ? '<div class="tbl-wrap" style="margin-top:8px"><table class="tbl"><thead><tr><th>Ước tính tài chính</th><th class="num">Giá trị TB</th><th class="num">Tăng trưởng</th></tr></thead><tbody>' +
        rows.map(function (r) { return "<tr><td>" + esc(r[0]) + '</td><td class="num">' + r[1] + '</td><td class="num ' + cls(parseFloat(String(r[2]))) + '">' + r[2] + "</td></tr>"; }).join("") +
        "</tbody></table></div>" : "") +
      earningsTable();
    fchart(document.getElementById("fu_est"), {
      height: 240, labels: labels, series: series, zeroLine: true,
      yFormat: function (v) { return SFChart.fmtCompact(v); }, tipFormat: function (v) { return "$" + moneyVi(v); },
    });
  }
  function earningsTable() {
    var dates = (fundData.estimate || {}).earningsDates || [];
    if (!dates.length) return "";
    var rows = dates.slice(0, 8).map(function (r) {
      var est = r["EPS Estimate"], act = r["Reported EPS"], sur = r["Surprise(%)"];
      return "<tr><td>" + esc(String(r.period || "").slice(0, 10)) + '</td><td class="num">' + (est == null ? "–" : num(est, 2)) +
        '</td><td class="num">' + (act == null ? "–" : num(act, 2)) + '</td><td class="num ' + cls(sur) + '">' +
        (sur == null ? "–" : num(sur, 1) + "%") + "</td></tr>";
    }).join("");
    return '<h4 class="fund-h">Kết quả gần đây (ước tính vs thực tế)</h4><div class="tbl-wrap"><table class="tbl">' +
      '<thead><tr><th>Kỳ</th><th class="num">EPS ước tính</th><th class="num">EPS thực tế</th><th class="num">Bất ngờ</th></tr></thead><tbody>' + rows + "</tbody></table></div>";
  }

  // ---- Cổ tức & chia tách
  function fundDividends(pane) {
    var dv = (fundData.dividends || []).slice(-24);
    var labels = dv.map(function (x) { return String(x.date).slice(0, 7); });
    var vals = dv.map(function (x) { return x.value; });
    pane.innerHTML =
      '<div class="fin-chart"><div class="fin-cap">Cổ tức trên mỗi cổ phiếu <span>' + (fundData.currency || "USD") + "</span></div>" +
        '<div class="fin-legend"><span><i style="background:' + ORANGE + '"></i>Cổ tức/cổ phiếu</span></div>' +
        '<canvas id="fu_div"></canvas></div>' +
      '<div class="grid g-2" style="margin-top:12px">' +
        '<div class="card"><h3>Chia tách cổ phiếu</h3>' + splitRows() + "</div>" +
        '<div class="card"><h3>Cổ tức gần đây</h3>' + dv.slice(-6).reverse().map(function (x) {
          return '<div class="kv"><span class="k">' + esc(x.date) + '</span><span class="v">$' + num(x.value, 2) + "</span></div>";
        }).join("") + "</div>" +
      "</div>";
    fchart(document.getElementById("fu_div"), {
      height: 220, bars: [{ name: "Cổ tức", data: vals, color: ORANGE }], labels: labels,
      yFormat: function (v) { return "$" + num(v, 2); }, tipFormat: function (v) { return "$" + num(v, 2); },
    });
  }
  function splitRows() {
    var sp = fundData.splits || [];
    if (!sp.length) return '<div class="muted" style="padding:6px 0">Không có dữ liệu chia tách.</div>';
    return sp.slice().reverse().slice(0, 6).map(function (x) {
      return '<div class="kv"><span class="k">' + esc(x.date) + '</span><span class="v">Chia tách ' + num(x.ratio, 2) + " : 1</span></div>";
    }).join("");
  }

  // ---- Cổ đông
  function fundHolders(pane) {
    var h = fundData.holders || {};
    var inst = (h.institutions || []).slice(0, 6);
    var colors = ["#1f6feb", "#4c9aff", "#2ea043", "#f0a202", "#e8890c", "#9aa0ab"];
    var items = inst.map(function (x, i) { return { name: x.Holder, value: x.pctHeld, color: colors[i % colors.length] }; });
    var known = items.reduce(function (s, x) { return s + (x.value || 0); }, 0);
    if (known < 1) items.push({ name: "Khác", value: Math.max(0, 1 - known), color: "#8b949e" });
    var ins = (fundData.insiders || {}).transactions || [];
    pane.innerHTML =
      '<div class="grid g-2">' +
        '<div class="card"><h3>Tổng quan cổ đông</h3><canvas id="fu_donut" style="width:100%;height:230px"></canvas>' +
          '<div class="tbl-wrap" style="margin-top:8px"><table class="tbl"><thead><tr><th>Người nắm giữ</th><th class="num">% nắm giữ</th></tr></thead><tbody>' +
          items.map(function (x) { return '<tr><td><span class="dot" style="background:' + x.color + '"></span>' + esc(x.name || "–") + '</td><td class="num">' + num((x.value || 0) * 100, 2) + "%</td></tr>"; }).join("") +
          "</tbody></table></div></div>" +
        '<div class="card"><h3>Hoạt động của Insider</h3><canvas id="fu_ins"></canvas>' +
          '<div class="tbl-wrap" style="margin-top:8px;max-height:320px"><table class="tbl"><thead><tr><th>Người</th><th>Chức danh</th><th class="num">Cổ phiếu</th><th class="num">Giá trị</th><th>Ngày</th></tr></thead><tbody>' +
          ins.slice(0, 12).map(function (t) {
            return "<tr><td>" + esc(t.Insider || "–") + '</td><td class="muted">' + esc(t.Position || "–") +
              '</td><td class="num">' + big(Math.abs(t.Shares || 0)) + '</td><td class="num">$' + moneyVi(Math.abs(t.Value || 0)) +
              "</td><td>" + esc(String(t["Start Date"] || "")) + "</td></tr>";
          }).join("") + "</tbody></table></div></div>" +
      "</div>";
    drawDonut(document.getElementById("fu_donut"), items);
    // insider net by month
    var byMonth = {};
    ins.forEach(function (t) {
      var d = String(t["Start Date"] || "").slice(0, 7); if (!d) return;
      var buy = /purchase|buy|acqui|gift/i.test(String(t.Transaction || "") + String(t.Text || ""));
      var sh = Math.abs(t.Shares || 0);
      byMonth[d] = byMonth[d] || { buy: 0, sell: 0 };
      if (buy) byMonth[d].buy += sh; else byMonth[d].sell -= sh;
    });
    var mk = Object.keys(byMonth).sort().slice(-8);
    fchart(document.getElementById("fu_ins"), {
      height: 210, labels: mk, zeroLine: true,
      bars: [
        { name: "Mua", data: mk.map(function (m) { return byMonth[m].buy || null; }), color: "#2ea043" },
        { name: "Bán", data: mk.map(function (m) { return byMonth[m].sell || null; }), color: "#ef5350" },
      ],
      yFormat: function (v) { return SFChart.fmtCompact(v); }, tipFormat: function (v) { return big(Math.abs(v)); },
    });
  }

  // ---- Hồ sơ + hiệu quả theo nhân viên
  function fundProfile(pane) {
    var p = fundData.profile || {};
    var pe = ((fundData.perEmployee || {})[fundPeriod]) || null;
    var metrics = [["revenuePer", "Doanh thu/Nhân viên"], ["opPer", "Lợi nhuận HĐ/Nhân viên"], ["netPer", "Thu nhập ròng/Nhân viên"]];
    var periods = pe ? (pe.periods || []).slice().reverse() : [];
    var vals = pe ? ((pe[fundPer] || []).slice().reverse()) : [];
    pane.innerHTML =
      '<div class="grid g-2">' +
        '<div class="card"><h3>Tổng quan công ty</h3>' + [
          ["Mã", esc(fundData.symbol)], ["Công ty", esc(p.name || "–")], ["Loại", esc(p.type || "–")],
          ["Sàn", esc(p.exchange || "–")], ["Ngành", esc(p.industry || p.sector || "–")],
          ["Thả nổi", p.floatShares ? big(p.floatShares) : "–"],
          ["% thả nổi", p.floatPct != null ? num(p.floatPct * 100, 1) + "%" : "–"],
          ["Vốn hóa thị trường", p.marketCap ? "$" + moneyVi(p.marketCap) : "–"],
          ["Nhân viên", p.employees ? num(p.employees, 0) : "–"],
        ].map(function (r) { return '<div class="kv"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + "</span></div>"; }).join("") + "</div>" +
        '<div class="card"><h3>Liên hệ</h3>' + [
          ["Địa chỉ", esc([p.address, p.city, p.state, p.country].filter(Boolean).join(", ") || "–")],
          ["Mã bưu chính", esc(p.zip || "–")], ["Số điện thoại", esc(p.phone || "–")],
          ["Trang web", p.website ? '<a href="' + esc(p.website) + '" target="_blank" rel="noopener noreferrer">' + esc(p.website) + "</a>" : "–"],
        ].map(function (r) { return '<div class="kv"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + "</span></div>"; }).join("") + "</div>" +
      "</div>" +
      '<h4 class="fund-h">Hiệu quả hoạt động</h4>' +
      '<div style="display:flex;flex-wrap:wrap;gap:10px;margin-bottom:8px">' +
        '<div class="chips">' + chips(fundPeriod, [["quarter", "Hàng quý"], ["annual", "Hàng năm"]], "fper") + "</div>" +
        '<div class="chips">' + chips(fundPer, metrics, "perm") + "</div></div>" +
      (pe ? '<div class="fin-chart"><div class="fin-cap">' + (metrics.filter(function (m) { return m[0] === fundPer; })[0] || ["", ""])[1] + ' <span>USD</span></div><canvas id="fu_pe"></canvas></div>' : '<div class="note">Không có dữ liệu nhân sự.</div>') +
      (p.summary ? '<div class="note" style="margin-top:10px">' + esc(p.summary) + "</div>" : "");
    if (pe) fchart(document.getElementById("fu_pe"), {
      height: 220, bars: [{ name: "Giá trị", data: vals, color: ORANGE }], labels: periods.map(function (x) { return fPeriod(x, fundPeriod); }),
      yFormat: function (v) { return "$" + SFChart.fmtCompact(v); }, tipFormat: function (v) { return "$" + moneyVi(v); },
    });
  }

  function renderModal(d, co) {
    if (modalTV) { modalTV.destroy(); modalTV = null; }
    var s = d.stats || {};
    var info = d.info || {};
    var coStats = {};
    ((co && co.stats) || []).forEach(function (st) { coStats[st.key] = st.value; });
    var modal = q("#ov .modal");
    if (!modal) return;
    var pos = null;
    if (s.lo52 !== null && s.hi52 !== null && s.hi52 !== s.lo52 && s.price !== null) {
      pos = ((s.price - s.lo52) / (s.hi52 - s.lo52)) * 100;
    }

    var html = '<div class="modal-head"><div style="display:flex;gap:12px;align-items:flex-start">' +
      '<div>' + logoImg(d.symbol, 56, co && co.domain) + '</div>' +
      '<div>' +
      '<div class="sym">' + esc(d.symbol) + "</div>" +
      '<div class="nm">' + esc(info.shortName || info.longName || (co && co.name) || d.name || "") + " " + (info.quoteType ? "· " + esc(info.quoteType) : "") + "</div>" +
      '<div class="chips" style="margin-top:8px">' +
      '<span class="chip" data-opensym="' + esc(d.symbol) + '">Xem quyền chọn →</span>' +
      "</div></div></div>" +
      '<div style="text-align:right"><div class="px">' + num(s.price) + '</div><div class="chg ' + cls(s.change_pct) + '" style="font-size:15px">' +
      (s.change > 0 ? "+" : "") + num(s.change) + " (" + pct(s.change_pct, 2) + ")</div>" +
      '<button class="btn" id="mlClose" style="margin-top:8px">Đóng ✕</button></div></div>';

    if (pos !== null) {
      html += '<div class="range-bar"><div class="mark" style="left:calc(' + pos.toFixed(1) + '% - 1.5px)"></div></div>' +
        '<div class="range-lbls"><span>Đáy 52T ' + num(s.lo52) + "</span><span>Đỉnh 52T " + num(s.hi52) + "</span></div>";
    }

    html += '<div class="grid g-3" style="margin:14px 0">' +
      kvCard("Hiệu suất", [
        ["1 ngày", pct(s.change_pct, 2), cls(s.change_pct)], ["1 tuần", pct(s.r1w, 2), cls(s.r1w)],
        ["1 tháng", pct(s.r1m, 2), cls(s.r1m)], ["3 tháng", pct(s.r3m, 2), cls(s.r3m)],
        ["6 tháng", pct(s.r6m, 2), cls(s.r6m)], ["YTD", pct(s.rytd, 2), cls(s.rytd)],
        ["1 năm", pct(s.r1y, 2), cls(s.r1y)],
      ]) +
      kvCard("Kỹ thuật", [
        ["RSI(14)", num(s.rsi14, 0), s.rsi14 > 70 ? "down" : s.rsi14 < 30 ? "up" : ""],
        ["MA50", num(s.ma50), cls(s.dist_ma50)], ["MA200", num(s.ma200), cls(s.dist_ma200)],
        ["% trên MA50", pct(s.dist_ma50, 1), cls(s.dist_ma50)],
        ["% trên MA200", pct(s.dist_ma200, 1), cls(s.dist_ma200)],
        ["Biến động 20D", pct(s.vol20, 1, false), ""],
        ["Sụt giảm tối đa 1N", pct(s.max_dd_1y, 1), "down"],
      ]) +
      kvCard("Thanh khoản &amp; quy mô", [
        ["Khối lượng", big(s.volume), ""], ["TB 20 phiên", big(s.avg_volume), ""],
        ["KL tương đối", s.rel_volume === null ? "–" : num(s.rel_volume, 2) + "×", s.rel_volume >= 1.5 ? "up" : ""],
        ["Giá trị GD", s.dollar_volume ? "$" + moneyVi(s.dollar_volume) : "–", ""],
        ["AUM / Vốn hoá", (info.totalAssets || coStats.marketCap) ? "$" + moneyVi(info.totalAssets || coStats.marketCap) : "–", ""],
        ["NAV", info.navPrice ? num(info.navPrice) : "–", ""],
        ["Nhóm", esc((co && co.category_vi) || info.category || (co && co.sector_vi) || info.sector || "–"), ""],
      ]) +
      "</div>";

    html += '<div class="card section tvc-card"><div class="tvc-card-head"><h3>Biểu đồ giá <span class="sub">TradingView style · đa khung thời gian</span></h3>' +
      '<span class="tvc-card-note">Cuộn để zoom · kéo để di chuyển · nhấp đúp để vừa khung</span></div>' +
      '<div id="tvChart" class="tvc-host"></div></div>';

    if (info.longBusinessSummary) {
      html += '<div class="note">' + esc(info.longBusinessSummary) + "</div>";
    }

    var aiId = "tk_" + d.symbol;
    aiPayload[aiId] = function () {
      return {
        kind: "series", title: "Phân tích kỹ thuật " + d.symbol,
        series: d.chart.t.map(function (t, i) { return { t: t, v: d.chart.close[i] }; }),
        stats: s,
        hint: "Đọc cùng độ rộng thị trường, xu hướng nhóm ngành và khối lượng giao dịch.",
      };
    };
    html += '<div class="section">' + aiBox(aiId, "Giải thích kỹ thuật") + "</div>";

    modalCompany = co || null;
    stmtMode = "annual";
    stmtView = "chart";
    var isEtf = !!(info && String(info.quoteType || "").toUpperCase() === "ETF");
    if (!isEtf) html += ptShell();
    html += '<div id="companyBox">' + companySections(co) + "</div>";
    if (!isEtf) html += fundShell();

    modal.innerHTML = html;
    q("#mlClose").onclick = closeModal;
    if (!isEtf) { fundTab = "indicators"; loadFundamentals(d.symbol); }
    var fb = q("#finBox");
    if (fb && modalCompany) {
      fb.innerHTML = finHTML(modalCompany, stmtMode);
      drawFinCharts(modalCompany, stmtMode);
    }
    qa("[data-stmt]").forEach(function (b) { b.classList.toggle("primary", b.dataset.stmt === stmtMode); });
    if (!isEtf) loadPT(d.symbol, (info && (info.longName || info.shortName)) || (co && co.name) || d.name || d.symbol, s.price);
    if (q("#tvChart") && typeof TVChart === "function") {
      modalTV = new TVChart(q("#tvChart"), {
        symbol: d.symbol,
        name: info.shortName || info.longName || (co && co.name) || d.name || d.symbol,
        initial: d.chart || null,
      });
    }
  }

  function kvCard(title, rows) {
    return '<div class="card"><h3>' + title + "</h3>" + rows.map(function (r) {
      return '<div class="kv"><span class="k">' + esc(r[0]) + '</span><span class="v ' + (r[2] || "") + '">' + r[1] + "</span></div>";
    }).join("") + "</div>";
  }

  // =========================================================================
  // Hồ sơ doanh nghiệp & báo cáo tài chính
  // =========================================================================
  function fmtStat(st) {
    var v = st.value;
    if (v === null || v === undefined || !isFinite(v)) return "–";
    switch (st.kind) {
      case "money": return "$" + moneyVi(v);
      case "pct": return pct(v, 1);
      case "pct_raw": return num(v, 1) + "%";
      case "x": return num(v, 2) + "×";
      case "int": return num(v, 0);
      default: return num(v, 2);
    }
  }

  var FIN_DEF = {
    report: "Báo cáo tài chính tổng hợp kết quả kinh doanh, bảng cân đối kế toán và lưu chuyển tiền tệ của doanh nghiệp, lấy từ hồ sơ nộp SEC / Yahoo Finance.",
    income: "Báo cáo kết quả kinh doanh: doanh thu, chi phí và lợi nhuận trong kỳ. Cho biết doanh nghiệp kiếm được bao nhiêu và chi phí ra sao.",
    balance: "Bảng cân đối kế toán: tài sản, nợ phải trả và vốn chủ sở hữu tại một thời điểm. Cho biết doanh nghiệp sở hữu gì và tài trợ bằng nguồn nào.",
    cashflow: "Báo cáo lưu chuyển tiền tệ: tiền vào/ra từ hoạt động kinh doanh, đầu tư và tài chính. Phản ánh khả năng tạo tiền thực tế, khác với lợi nhuận kế toán.",
    rev: "Doanh thu là tổng tiền bán hàng trong kỳ. Lợi nhuận gộp = doanh thu − giá vốn; lợi nhuận ròng là phần còn lại sau toàn bộ chi phí và thuế.",
    margin: "Biên lợi nhuận = lợi nhuận ÷ doanh thu. Biên gộp, biên hoạt động và biên ròng cho thấy hiệu quả sinh lời qua từng bước.",
    assets: "Tài sản là những gì doanh nghiệp sở hữu; nguồn vốn gồm nợ phải trả và vốn chủ sở hữu. Tổng tài sản luôn bằng tổng nguồn vốn.",
    cash: "Dòng tiền gồm dòng tiền hoạt động kinh doanh, CapEx (chi đầu tư) và dòng tiền tự do = dòng tiền hoạt động − CapEx."
  };
  var STMT_DEF = {
    // Kết quả kinh doanh
    "Total Revenue": "Tổng doanh thu thuần từ bán hàng và dịch vụ trong kỳ.",
    "Cost Of Revenue": "Giá vốn hàng bán: chi phí trực tiếp tạo ra doanh thu (nguyên vật liệu, sản xuất, dịch vụ).",
    "Gross Profit": "Lợi nhuận gộp = doanh thu − giá vốn hàng bán.",
    "Operating Expense": "Chi phí hoạt động: bán hàng, quản lý, R&D… (không gồm giá vốn, lãi vay, thuế).",
    "Operating Income": "Lợi nhuận hoạt động = lợi nhuận gộp − chi phí hoạt động.",
    "Research And Development": "Chi phí R&D: tiền đầu tư cho nghiên cứu và phát triển sản phẩm.",
    "Selling General And Administration": "Chi phí bán hàng & quản lý (SG&A): lương, marketing, vận hành bộ máy.",
    "Net Income": "Lợi nhuận ròng: phần còn lại sau toàn bộ chi phí, lãi vay và thuế.",
    "Net Income Common Stockholders": "Lợi nhuận ròng thuộc về cổ đông phổ thông (sau khi trừ cổ tức ưu đãi).",
    "Pretax Income": "Lợi nhuận trước thuế = lợi nhuận hoạt động + thu nhập khác − lãi vay.",
    "Tax Provision": "Thuế thu nhập doanh nghiệp phải nộp trong kỳ.",
    "Interest Expense": "Chi phí lãi vay: tiền lãi phải trả cho các khoản nợ.",
    "EBIT": "Lợi nhuận trước lãi vay và thuế (Earnings Before Interest & Taxes).",
    "EBITDA": "Lợi nhuận trước lãi vay, thuế và khấu hao (Earnings Before Interest, Taxes, Depreciation & Amortization).",
    "Basic EPS": "EPS cơ bản = lợi nhuận ròng ÷ số cổ phiếu lưu hành bình quân.",
    "Diluted EPS": "EPS pha loãng: tính cả cổ phiếu tiềm năng như quyền chọn, trái phiếu chuyển đổi.",
    // Bảng cân đối kế toán
    "Total Assets": "Tổng tài sản = tài sản ngắn hạn + tài sản dài hạn.",
    "Current Assets": "Tài sản ngắn hạn: tiền, khoản phải thu, hàng tồn kho… dự kiến chuyển thành tiền trong 12 tháng.",
    "Cash And Cash Equivalents": "Tiền mặt và các khoản tương đương tiền có tính thanh khoản cao.",
    "Inventory": "Hàng tồn kho: nguyên vật liệu, sản phẩm dở dang và thành phẩm chưa bán.",
    "Total Liabilities Net Minority Interest": "Tổng nợ phải trả: nghĩa vụ tài chính với bên ngoài (ngắn hạn + dài hạn).",
    "Current Liabilities": "Nợ ngắn hạn: các khoản phải trả trong vòng 12 tháng.",
    "Total Debt": "Tổng nợ vay: nợ ngắn hạn và dài hạn có lãi.",
    "Net Debt": "Nợ ròng = tổng nợ vay − tiền & tương đương tiền.",
    "Total Equity Gross Minority Interest": "Vốn chủ sở hữu: phần còn lại của tài sản sau khi trừ nợ phải trả.",
    "Working Capital": "Vốn lưu động = tài sản ngắn hạn − nợ ngắn hạn.",
    "Goodwill": "Lợi thế thương mại: phần trả thêm khi mua công ty so với giá trị tài sản ròng.",
    "Retained Earnings": "Lợi nhuận giữ lại: lợi nhuận tích luỹ chưa chia cổ tức, dùng tái đầu tư.",
    // Lưu chuyển tiền tệ
    "Operating Cash Flow": "Dòng tiền từ hoạt động kinh doanh: tiền thực tế tạo ra từ bán hàng sau chi phí vận hành.",
    "Capital Expenditure": "CapEx: tiền chi để mua/sửa tài sản cố định (thường ghi âm).",
    "Free Cash Flow": "Dòng tiền tự do = dòng tiền hoạt động − CapEx; tiền còn lại để trả cổ tức, mua lại cổ phiếu, giảm nợ.",
    "Investing Cash Flow": "Dòng tiền từ hoạt động đầu tư: mua/bán tài sản, chứng khoán, thương vụ M&A.",
    "Financing Cash Flow": "Dòng tiền từ hoạt động tài chính: vay/trả nợ, phát hành/mua lại cổ phiếu, trả cổ tức.",
    "Repurchase Of Capital Stock": "Tiền dùng để mua lại cổ phiếu quỹ (buyback), thường ghi âm.",
    "Cash Dividends Paid": "Tiền mặt đã trả cổ tức cho cổ đông, thường ghi âm."
  };
  function infoMark(tip) {
    if (!tip) return "";
    return '<i class="fin-info" tabindex="0" role="note" aria-label="' + esc(tip) +
      '" data-tip="' + esc(tip) + '">!</i>';
  }
  function finInfo(key) { return infoMark(FIN_DEF[key]); }
  function stmtInfo(key) { return infoMark(STMT_DEF[key]); }

  function stmtTable(title, st, infoKey) {
    if (!st || !st.rows || !st.rows.length) return "";
    var head = '<tr><th class="no-sort">Khoản mục</th>' +
      (st.periods || []).map(function (p) { return '<th class="no-sort">' + esc(p) + "</th>"; }).join("") + "</tr>";
    var body = st.rows.map(function (r) {
      var eps = String(r.key).indexOf("EPS") >= 0;
      return '<tr><td style="text-align:left">' + esc(r.label) + stmtInfo(r.key) + "</td>" +
        (r.values || []).map(function (v) {
          var t = (v === null || v === undefined) ? "–" : (eps ? num(v, 2) : moneyVi(v));
          return '<td class="' + cls(v) + '">' + t + "</td>";
        }).join("") + "</tr>";
    }).join("");
    return '<div style="margin-bottom:16px"><div class="section-title" style="font-size:12.5px;margin:10px 0 5px">' +
      esc(title) + finInfo(infoKey) + '</div><div class="tbl-wrap" style="max-height:none"><table>' + head + body + "</table></div></div>";
  }

  function _stmtMap(st) {
    var m = {};
    ((st && st.rows) || []).forEach(function (r) { m[r.key] = r.values || []; });
    return m;
  }

  function _revArr(a) { return (a || []).slice().reverse(); }

  function _shortPeriod(p, mode) {
    var s = String(p || "");
    if (mode === "quarter") {
      var m = /^(\d{4})-(\d{2})/.exec(s);
      if (m) return "Q" + Math.ceil(parseInt(m[2], 10) / 3) + "/" + m[1].slice(2);
    }
    return s.slice(0, 4);
  }

  function _stmtRow(st, key) {
    var rows = (st && st.rows) || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].key === key) return rows[i];
    return null;
  }

  function _hasRow(st, key) { return !!_stmtRow(st, key); }

  function _finMiniSection(title, st, kind, unit) {
    if (!st || !st.rows || !st.rows.length) return "";
    var cards = st.rows.map(function (r) {
      var eps = String(r.key).indexOf("EPS") >= 0;
      var vals = r.values || [], last = null;
      for (var i = 0; i < vals.length; i++) {
        if (vals[i] !== null && vals[i] !== undefined) { last = vals[i]; break; }
      }
      var lastTxt = last === null ? "–" : (eps ? "$" + num(last, 2) : moneyVi(last));
      return '<div class="fin-mini">' +
        '<div class="fin-mini-head"><div class="fin-mini-label"><span class="fin-mini-txt">' + esc(r.label) +
        "</span>" + stmtInfo(r.key) + "</div>" +
        '<b class="' + cls(last) + '">' + lastTxt + "</b></div>" +
        '<canvas data-fc="' + kind + "|" + esc(r.key) + '"></canvas></div>';
    }).join("");
    var infoKey = kind === "inc" ? "income" : kind === "bal" ? "balance" : "cashflow";
    return '<div class="fin-sec"><div class="fin-sec-head"><div class="fin-sec-title">' + esc(title) + finInfo(infoKey) +
      '</div><span>' + esc(unit || "tỷ USD") + " · " + st.rows.length + " chỉ tiêu</span></div>" +
      '<div class="fin-grid">' + cards + "</div></div>";
  }

  function initFinBox(co) {
    var fb = q("#finBox");
    if (fb && co) {
      fb.innerHTML = finHTML(co, stmtMode);
      drawFinCharts(co, stmtMode);
    }
  }

  function finHTML(co, mode) {
    if (!co) return "";
    var inc = mode === "quarter" ? co.q_income : co.income;
    var bal = mode === "quarter" ? co.q_balance : co.balance;
    var cf = mode === "quarter" ? co.q_cashflow : co.cashflow;
    if (!inc && !bal && !cf) {
      return '<div class="note">Không có dữ liệu báo cáo tài chính cho mã này.</div>';
    }

    var links = "";
    var sr = co.sec_release || {};
    if (sr.release && sr.release.url) {
      links += '<a class="rel" href="' + esc(sr.release.url) + '" target="_blank" rel="noopener noreferrer">📄 ' +
        esc(sr.release.title || "Công bố chính thức") +
        (sr.release.date ? " · " + esc(sr.release.date) : "") + "</a>";
    }
    if (sr.annual && sr.annual.index_url) {
      links += '<a href="' + esc(sr.annual.index_url) + '" target="_blank" rel="noopener noreferrer">📑 Báo cáo thường niên (' +
        esc(sr.annual.form || "10-K") + (sr.annual.date ? " · " + esc(sr.annual.date) : "") + ")</a>";
    }
    if (co.ir_url) {
      links += '<a href="' + esc(co.ir_url) + '" target="_blank" rel="noopener noreferrer">🏢 Trang nhà đầu tư</a>';
    }
    if (!links && co.sec_url) {
      links += '<a href="' + esc(co.sec_url) + '" target="_blank" rel="noopener noreferrer">📄 Hồ sơ SEC</a>';
    }

    var toolbar = '<div class="fin-toolbar"><div class="fin-src">' + links + "</div>" +
      '<div class="seg">' +
        '<button class="btn' + (stmtView === "chart" ? " primary" : "") + '" data-finv="chart">Biểu đồ</button>' +
        '<button class="btn' + (stmtView === "table" ? " primary" : "") + '" data-finv="table">Bảng</button>' +
      "</div></div>";

    if (stmtView === "table") {
      return toolbar + stmtTable("Kết quả kinh doanh", inc, "income") +
        stmtTable("Bảng cân đối kế toán", bal, "balance") +
        stmtTable("Lưu chuyển tiền tệ", cf, "cashflow");
    }

    var chartsHtml = "";
    if (inc) {
      var incLeg = "";
      if (_hasRow(inc, "Total Revenue")) incLeg += '<span><i style="background:#2962ff"></i>Doanh thu</span>';
      if (_hasRow(inc, "Gross Profit")) incLeg += '<span><i style="background:#26a69a"></i>Lợi nhuận gộp</span>';
      if (_hasRow(inc, "Net Income")) incLeg += '<span><i style="background:#ff9800"></i>Lợi nhuận ròng</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Doanh thu &amp; lợi nhuận' + finInfo("rev") + ' <span>tỷ USD</span></div>' +
        '<div class="fin-legend">' + incLeg + "</div>" +
        '<canvas id="fc_inc"></canvas></div>';
      var marLeg = "";
      if (_hasRow(inc, "Gross Profit")) marLeg += '<span><i style="background:#26a69a"></i>Biên gộp</span>';
      if (_hasRow(inc, "Operating Income")) marLeg += '<span><i style="background:#2962ff"></i>Biên hoạt động</span>';
      if (_hasRow(inc, "Net Income")) marLeg += '<span><i style="background:#ff9800"></i>Biên ròng</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Biên lợi nhuận' + finInfo("margin") + ' <span>%</span></div>' +
        '<div class="fin-legend">' + marLeg + "</div>" +
        '<canvas id="fc_margin"></canvas></div>';
    }
    if (bal) {
      var balLeg = "";
      if (_hasRow(bal, "Total Assets")) balLeg += '<span><i style="background:#2962ff"></i>Tổng tài sản</span>';
      if (_hasRow(bal, "Total Liabilities Net Minority Interest")) balLeg += '<span><i style="background:#ef5350"></i>Tổng nợ phải trả</span>';
      if (_hasRow(bal, "Total Equity Gross Minority Interest")) balLeg += '<span><i style="background:#26a69a"></i>Vốn chủ sở hữu</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Tài sản &amp; nguồn vốn' + finInfo("assets") + ' <span>tỷ USD</span></div>' +
        '<div class="fin-legend">' + balLeg + "</div>" +
        '<canvas id="fc_bal"></canvas></div>';
    }
    if (cf) {
      var cfLeg = "";
      if (_hasRow(cf, "Operating Cash Flow")) cfLeg += '<span><i style="background:#26a69a"></i>Dòng tiền hoạt động</span>';
      if (_hasRow(cf, "Capital Expenditure")) cfLeg += '<span><i style="background:#ef5350"></i>CapEx</span>';
      if (_hasRow(cf, "Free Cash Flow")) cfLeg += '<span><i style="background:#2962ff"></i>Dòng tiền tự do</span>';
      chartsHtml += '<div class="fin-chart"><div class="fin-cap">Dòng tiền' + finInfo("cash") + ' <span>tỷ USD</span></div>' +
        '<div class="fin-legend">' + cfLeg + "</div>" +
        '<canvas id="fc_cf"></canvas></div>';
    }

    return toolbar +
      (chartsHtml ? '<div class="fin-charts">' + chartsHtml + "</div>" : "") +
      _finMiniSection("Kết quả kinh doanh", inc, "inc", "tỷ USD · EPS: $/CP") +
      _finMiniSection("Bảng cân đối kế toán", bal, "bal", "tỷ USD") +
      _finMiniSection("Lưu chuyển tiền tệ", cf, "cf", "tỷ USD");
  }

  function drawFinCharts(co, mode) {
    if (!co) return;
    charts = charts.filter(function (c) { return c.canvas && document.documentElement.contains(c.canvas); });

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
    mkChart(document.getElementById("fc_inc"), {
      height: 240, padL: 46, labels: labels, bars: incBars,
      yFormat: function (v) { return tyNum(v, 0); },
      tipFormat: function (v) { return tyNum(v, 1) + " tỷ"; },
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
    mkChart(document.getElementById("fc_margin"), {
      height: 210, padL: 46, labels: labels, zeroLine: true, series: marSeries,
      yFormat: function (v) { return num(v, 0) + "%"; },
      tipFormat: function (v) { return num(v, 1) + "%"; },
    });

    var bm = _stmtMap(bal);
    var balBars = [];
    if (_hasRow(bal, "Total Assets")) balBars.push({ name: "Tổng tài sản", data: toTy(_revArr(bm["Total Assets"])), color: "#2962ff" });
    if (_hasRow(bal, "Total Liabilities Net Minority Interest")) balBars.push({ name: "Tổng nợ", data: toTy(_revArr(bm["Total Liabilities Net Minority Interest"])), color: "#ef5350" });
    if (_hasRow(bal, "Total Equity Gross Minority Interest")) balBars.push({ name: "Vốn chủ sở hữu", data: toTy(_revArr(bm["Total Equity Gross Minority Interest"])), color: "#26a69a" });
    mkChart(document.getElementById("fc_bal"), {
      height: 240, padL: 52,
      labels: (bal && bal.periods ? bal.periods.slice().reverse() : [])
        .map(function (p) { return _shortPeriod(p, mode); }),
      bars: balBars,
      yFormat: function (v) { return tyNum(v, 0); },
      tipFormat: function (v) { return tyNum(v, 1) + " tỷ"; },
    });

    var cm = _stmtMap(cf);
    var cfBars = [];
    if (_hasRow(cf, "Operating Cash Flow")) cfBars.push({ name: "Dòng tiền HĐ", data: toTy(_revArr(cm["Operating Cash Flow"])), color: "#26a69a" });
    if (_hasRow(cf, "Capital Expenditure")) cfBars.push({ name: "CapEx", data: toTy(_revArr(cm["Capital Expenditure"])), color: "#ef5350" });
    if (_hasRow(cf, "Free Cash Flow")) cfBars.push({ name: "Dòng tiền tự do", data: toTy(_revArr(cm["Free Cash Flow"])), color: "#2962ff" });
    mkChart(document.getElementById("fc_cf"), {
      height: 240, padL: 46,
      labels: (cf && cf.periods ? cf.periods.slice().reverse() : [])
        .map(function (p) { return _shortPeriod(p, mode); }),
      bars: cfBars,
      yFormat: function (v) { return tyNum(v, 0); },
      tipFormat: function (v) { return tyNum(v, 1) + " tỷ"; },
    });

    // Toàn bộ chỉ tiêu: mỗi khoản mục một biểu đồ cột nhỏ
    var COLORS = { inc: "#2962ff", bal: "#26a69a", cf: "#ff9800" };
    var stmts = { inc: inc, bal: bal, cf: cf };
    qa("#finBox canvas[data-fc]").forEach(function (el) {
      var spec = String(el.getAttribute("data-fc") || "").split("|");
      var kind = spec[0];
      var st = stmts[kind];
      var row = _stmtRow(st, spec.slice(1).join("|"));
      if (!st || !row) return;
      var eps = String(row.key).indexOf("EPS") >= 0;
      var periods = (st.periods || []).slice().reverse();
      var vals = (row.values || []).slice().reverse().map(function (v) {
        if (v === null || v === undefined) return null;
        return eps ? v : v / 1e9;
      });
      var color = (kind === "cf" && row.key === "Capital Expenditure") ? "#ef5350" : COLORS[kind];
      mkChart(el, {
        height: 116, padL: 44,
        labels: periods.map(function (p) { return _shortPeriod(p, mode); }),
        bars: [{ name: row.label, data: vals, color: color }],
        yFormat: eps ? function (v) { return tyNum(v, 1); } : function (v) { return tyNum(v, 0); },
        tipFormat: eps ? function (v) { return "$" + tyNum(v, 2); } : function (v) { return tyNum(v, 1) + " tỷ"; },
      });
    });
  }

  function descriptionHTML(co) {
    var desc = (co.wiki && co.wiki.description_vi) || co.summary_vi || co.profile_vi || "";
    if (!desc) return "";
    var wikiLink = (co.wiki && co.wiki.url)
      ? '<div style="margin-top:6px;font-size:12px"><a href="' + esc(co.wiki.url) + '" target="_blank" rel="noopener noreferrer">Xem trên Wikipedia ↗</a></div>' : "";
    if (desc.length <= 900) return '<div class="profile-text">' + esc(desc) + "</div>" + wikiLink;
    return '<div class="profile-text">' + esc(desc.slice(0, 900).replace(/\s+$/, "") + "…") + "</div>" +
      '<details class="en"><summary>Xem thêm mô tả doanh nghiệp</summary><div class="profile-text">' + esc(desc) + "</div></details>" + wikiLink;
  }

  function companyInfoHTML(co) {
    var rows = [
      ["Mã", esc(co.symbol)],
      ["Sàn", esc(co.exchange || "–")],
      ["Ngành", esc(co.sector_vi || co.sector || "–")],
      ["Lĩnh vực", esc(co.industry_vi || co.industry || "–")],
      ["Quốc gia", esc(co.country_vi || co.country || "–")],
      ["Nhân viên", co.employees ? num(co.employees, 0) : "–"],
      ["Trụ sở", esc(co.city || "–")],
      ["Website", co.website ? '<a href="' + esc(co.website) + '" target="_blank" rel="noopener noreferrer">' + esc(co.domain || co.website) + "</a>" : "–"],
      ["Loại", esc(co.quote_type || "–")],
    ];
    return '<div class="hl-title" style="margin-top:12px">Thông tin doanh nghiệp</div><div class="co-info">' +
      rows.map(function (r) { return '<div class="kv"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + "</span></div>"; }).join("") + "</div>";
  }

  function productsHTML(co) {
    var ps = (co.wiki && co.wiki.products) || [];
    if (!ps.length) return "";
    return '<div class="co-prod"><div class="hl-title">Sản phẩm đặc sắc</div><div class="co-prod-grid">' +
      ps.map(function (p) {
        return '<figure class="co-prod-card"><img src="' + esc(p.image) + '" loading="lazy" alt="' + esc(p.name) +
          '" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'"><figcaption>' + esc(p.name) + "</figcaption></figure>";
      }).join("") + "</div></div>";
  }

  function companySections(co) {
    if (!co) return "";
    var html = "";

    var meta = [co.sector_vi || co.sector, co.industry_vi || co.industry,
      co.country_vi || co.country, co.exchange].filter(Boolean).map(esc).join(" · ");
    var showProfile = co.is_etf || !!(co.sector || co.industry || co.summary || (co.highlights && co.highlights.length));
    if (showProfile) html += '<div class="card section" style="margin-top:16px"><h3>' + (co.is_etf ? "Hồ sơ quỹ" : "Hồ sơ doanh nghiệp") + "</h3>" +
      '<div style="display:flex;gap:14px;align-items:flex-start">' +
      "<div>" + logoImg(co.symbol, 72) + "</div>" +
      '<div style="flex:1;min-width:0">' +
      '<div style="font-weight:700;font-size:16px">' + esc(co.name) + "</div>" +
      '<div class="muted" style="font-size:12.5px;margin-top:3px">' + meta + "</div>" +
      (co.website ? '<div style="font-size:12.5px;margin-top:5px"><a href="' + esc(co.website) +
        '" target="_blank" rel="noopener noreferrer">' + esc(co.domain || co.website) + "</a></div>" : "") +
      (co.employees ? '<div class="muted" style="font-size:12.5px;margin-top:3px">Nhân viên: ' +
        num(co.employees, 0) + "</div>" : "") +
      "</div></div>" +
      descriptionHTML(co) +
      companyInfoHTML(co) +
      productsHTML(co) +
      (co.highlights && co.highlights.length
        ? '<div class="hl-title">Điểm nhấn riêng</div><ul class="highlights">' +
          co.highlights.map(function (h) { return "<li>" + esc(h) + "</li>"; }).join("") + "</ul>"
        : "") +
      (co.summary ? '<details class="en"><summary>Xem mô tả gốc (tiếng Anh)</summary>' +
        '<div class="profile-text en">' + esc(co.summary) + "</div></details>" : "") +
      "</div>";

    if (!co.is_etf && co.officers && co.officers.length) {
      html += '<div class="card section"><h3>Ban lãnh đạo chủ chốt</h3>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Họ tên</th><th>Chức danh</th><th class="num">Tuổi</th></tr></thead><tbody>' +
        co.officers.map(function (o) {
          return "<tr><td>" + esc(o.name) + '</td><td class="muted">' + esc(o.title_vi || o.title) +
            '</td><td class="num">' + (o.age ? o.age : "–") + "</td></tr>";
        }).join("") + "</tbody></table></div></div>";
    }

    if (co.is_etf && co.etf) {
      var e = co.etf;
      var rows = [
        ["Nhóm quỹ", esc(co.category_vi || e.category || "–")],
        ["Công ty quản lý", esc(e.fund_family || "–")],
        ["Loại quỹ", esc(e.legal_type_vi || e.legal_type || "–")],
        ["Tổng tài sản (AUM)", e.total_assets ? "$" + moneyVi(e.total_assets) : "–"],
        ["NAV", e.nav !== null && e.nav !== undefined ? num(e.nav) : "–"],
        ["Phí quản lý", e.expense_ratio !== null && e.expense_ratio !== undefined ? num(e.expense_ratio, 3) + "%" : "–"],
        ["Lợi suất YTD", e.ytd_return !== null && e.ytd_return !== undefined ? num(e.ytd_return, 2) + "%" : "–"],
        ["Lợi suất 3 năm", e.y3_return !== null && e.y3_return !== undefined ? pct(e.y3_return, 1, false) : "–"],
        ["Lợi suất 5 năm", e.y5_return !== null && e.y5_return !== undefined ? pct(e.y5_return, 1, false) : "–"],
        ["Beta 3 năm", e.beta3y !== null && e.beta3y !== undefined ? num(e.beta3y, 2) : "–"],
      ];
      html += '<div class="card section"><h3>Thông tin quỹ</h3>' +
        rows.map(function (r) { return '<div class="kv"><span class="k">' + r[0] + '</span><span class="v">' + r[1] + "</span></div>"; }).join("") +
        "</div>";

      var f = e.funds || {};

      if (f.top_holdings && f.top_holdings.length) {
        html += '<div class="card section"><h3>10 khoản nắm giữ hàng đầu</h3>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Mã</th><th>Tên</th><th class="num">Tỷ trọng</th></tr></thead><tbody>' +
          f.top_holdings.map(function (h) {
            return '<tr><td><span class="tbl-sym">' + logoImg(h.symbol, 22) + esc(h.symbol) + '</span></td><td class="muted">' + esc(h.name) +
              '</td><td class="num">' + pct(h.weight, 2, false) + "</td></tr>";
          }).join("") + "</tbody></table></div></div>";
      }

      var sw = (f.sector_weights || []).filter(function (x) { return (x.weight || 0) >= 0.005; });
      if (sw.length) {
        html += '<div class="card section"><h3>Phân bổ theo ngành</h3>' +
          sw.map(function (x) {
            var w = Math.max(0, Math.min(1, x.weight || 0));
            return '<div class="bar-row"><span class="bar-lbl">' + esc(x.sector) + '</span>' +
              '<span class="bar-track"><i style="width:' + (w * 100).toFixed(1) + '%"></i></span>' +
              '<span class="bar-val">' + (w * 100).toFixed(1) + "%</span></div>";
          }).join("") + "</div>";
      }
    }

    var stats = co.stats || [];
    if (stats.length) {
      var per = Math.ceil(stats.length / 3);
      var cols = [];
      for (var i = 0; i < stats.length; i += per) cols.push(stats.slice(i, i + per));
      html += '<div class="card section"><h3>Chỉ số tài chính</h3><div class="grid g-3">' +
        cols.map(function (col) {
          return "<div>" + col.map(function (st) {
            return '<div class="kv"><span class="k">' + esc(st.label) + '</span><span class="v ' +
              (st.kind === "pct" ? cls(st.value) : "") + '">' + fmtStat(st) + "</span></div>";
          }).join("") + "</div>";
        }).join("") + "</div></div>";
    }

    if (!co.is_etf && (co.income || co.q_income)) {
      html += '<div class="card section"><h3><span class="fin-h3-title">Báo cáo tài chính' + finInfo("report") + '</span><span class="sub">' +
        '<button class="btn" data-stmt="annual" style="padding:3px 10px;font-size:11px">Năm</button> ' +
        '<button class="btn" data-stmt="quarter" style="padding:3px 10px;font-size:11px">Quý</button>' +
        '</span></h3><div id="finBox"></div></div>';
    }

    var a = co.analyst;
    if (a && (a.target_mean || a.recommendation)) {
      var cur = a.current;
      var up = (a.target_mean && cur) ? (a.target_mean / cur - 1) : null;
      html += '<div class="card section"><h3>Khuyến nghị phân tích</h3>' +
        '<div class="kv"><span class="k">Khuyến nghị</span><span class="v">' + esc(String(a.recommendation || "–")) + "</span></div>" +
        '<div class="kv"><span class="k">Giá mục tiêu trung bình</span><span class="v">' +
        (a.target_mean ? num(a.target_mean) : "–") + (up !== null ? ' <span class="' + cls(up) + '">(' + pct(up, 1) + ")</span>" : "") + "</span></div>" +
        '<div class="kv"><span class="k">Cao / Thấp</span><span class="v">' +
        (a.target_high ? num(a.target_high) : "–") + " / " + (a.target_low ? num(a.target_low) : "–") + "</span></div>" +
        '<div class="kv"><span class="k">Số chuyên gia</span><span class="v">' +
        (a.analyst_count ? num(a.analyst_count, 0) : "–") + "</span></div>" +
        "</div>";
    }

    return html;
  }

  // =========================================================================
  // Router
  // =========================================================================
  // Các view đều ghi thẳng vào #view sau khi await dữ liệu. Nếu người dùng đổi
  // tab trong lúc request cũ chưa xong, kết quả cũ có thể ghi đè tab mới.
  // Vì vậy chỉ chạy một render tại một thời điểm và giữ lại yêu cầu mới nhất.
  var renderBusy = false;
  var renderQueued = null;

  async function render(keepScroll) {
    if (renderBusy) {
      renderQueued = { keepScroll: !!(renderQueued && renderQueued.keepScroll) || !!keepScroll };
      return;
    }
    renderBusy = true;
    var view = q("#view");
    var y = keepScroll ? window.scrollY : 0;
    charts = [];
    try {
      if (state.view === "overview") await viewOverview();
      else if (state.view === "trending") await viewTrending();
      else if (state.view === "sectors") await viewSectors();
      else if (state.view === "companies") await viewCompanies();
      else if (state.view === "etfs") await viewETFs();
      else if (state.view === "breadth") await viewBreadth();
      else if (state.view === "options") await viewOptions();
      else if (state.view === "macro") await viewMacro();
      else if (state.view === "fred") await viewFred();
      else if (state.view === "watchlist") await viewWatchlist();
      charts.forEach(function (c) { c.resize(); });
    } catch (e) {
      if (view.children.length === 0 || view.innerHTML.indexOf("loading") >= 0) {
        view.innerHTML = '<div class="card"><h3>Lỗi tải dữ liệu</h3><div class="note">' + esc(e.message) + "</div></div>";
      } else {
        view.insertAdjacentHTML("afterbegin", '<div class="card section"><div class="note">Lỗi làm mới: ' + esc(e.message) + "</div></div>");
      }
    } finally {
      if (keepScroll && y) window.scrollTo(0, y);
      renderBusy = false;
      if (renderQueued) {
        var next = renderQueued;
        renderQueued = null;
        render(next.keepScroll);
      }
    }
  }

  // =========================================================================
  // Tìm kiếm
  // =========================================================================
  function setupSearch() {
    var input = q("#searchInput");
    var box = q("#searchResults");
    var timer = null;
    input.addEventListener("input", function () {
      clearTimeout(timer);
      var v = input.value.trim();
      if (v.length < 1) { box.style.display = "none"; return; }
      timer = setTimeout(async function () {
        try {
          var r = await get("/api/search?q=" + encodeURIComponent(v));
          if (!r.results.length) { box.style.display = "none"; return; }
          box.innerHTML = r.results.map(function (x) {
            return '<div data-pick="' + esc(x.symbol) + '">' + logoImg(x.symbol, 22) +
              '<span class="sym">' + esc(x.symbol) + '</span><span class="nm">' + esc(x.name) + "</span></div>";
          }).join("");
          box.style.display = "block";
        } catch (e) { box.style.display = "none"; }
      }, 220);
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        var v = input.value.trim().toUpperCase();
        if (v) { box.style.display = "none"; input.value = ""; openTicker(v); }
      }
    });
    document.addEventListener("click", function (e) {
      var pick = e.target.closest("[data-pick]");
      if (pick) { box.style.display = "none"; input.value = ""; openTicker(pick.dataset.pick); }
      else if (!e.target.closest(".search-box")) box.style.display = "none";
    });
  }

  // =========================================================================
  // Sự kiện toàn cục
  // =========================================================================
  function setupEvents() {
    q("#tabs").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-view]");
      if (!b) return;
      state.view = b.dataset.view;
      state.left = state.refreshSec;
      buildTabs();
      render();
    });

    q("#refreshBtn").onclick = function () { state.left = state.refreshSec; render(); };
    if (q("#aiCfgBtn")) q("#aiCfgBtn").onclick = openAiSettings;

    document.addEventListener("click", function (e) {
      var aiB = e.target.closest("[data-ai]");
      if (aiB) { runAi(aiB.dataset.ai, aiB); e.stopPropagation(); return; }

      var cg = e.target.closest("[data-cgroup]");
      if (cg) {
        compState.group = cg.dataset.cgroup;
        if (compState.group !== "sector") compState.sector = "";
        if (compState.group !== "etf") compState.etfGroup = "";
        else {
          compState.exchange = "";
          if (compState.sort === "mc") { compState.sort = "c"; compState.dir = -1; }
        }
        compState.page = 0;
        renderCompanies();
        e.stopPropagation();
        return;
      }
      var ce = e.target.closest("[data-cetfgroup]");
      if (ce) {
        compState.group = "etf";
        compState.etfGroup = ce.dataset.cetfgroup || "";
        if (compState.sort === "mc") { compState.sort = "c"; compState.dir = -1; }
        compState.page = 0;
        renderCompanies();
        e.stopPropagation();
        return;
      }
      var cs = e.target.closest("[data-csector]");
      if (cs) {
        compState.group = "sector";
        compState.sector = cs.dataset.csector || "";
        compState.page = 0;
        renderCompanies();
        e.stopPropagation();
        return;
      }
      var cso = e.target.closest("th[data-csort]");
      if (cso) {
        var ck = cso.dataset.csort;
        if (compState.sort === ck) compState.dir = -compState.dir;
        else {
          compState.sort = ck;
          compState.dir = (ck === "s" || ck === "n" || ck === "e" || ck === "sec") ? 1 : -1;
        }
        compState.page = 0;
        paintCompanyTable();
        e.stopPropagation();
        return;
      }
      var cp = e.target.closest("[data-cpage]");
      if (cp) {
        compState.page += cp.dataset.cpage === "next" ? 1 : -1;
        paintCompanyTable();
        e.stopPropagation();
        return;
      }

      var ftab = e.target.closest("[data-fundtab]");
      if (ftab) { fundTab = ftab.dataset.fundtab; renderFund(); e.stopPropagation(); return; }
      var fInd = e.target.closest("[data-ind]");
      if (fInd) { fundMetric = fInd.dataset.ind; renderFund(); e.stopPropagation(); return; }
      var fPer = e.target.closest("[data-fper]");
      if (fPer) { fundPeriod = fPer.dataset.fper; renderFund(); e.stopPropagation(); return; }
      var fEst = e.target.closest("[data-est]");
      if (fEst) { fundEst = fEst.dataset.est; renderFund(); e.stopPropagation(); return; }
      var fPerm = e.target.closest("[data-perm]");
      if (fPerm) { fundPer = fPerm.dataset.perm; renderFund(); e.stopPropagation(); return; }
      if (e.target.closest("#fundBody")) return;
      var stBtn = e.target.closest("[data-stmt]");
      if (stBtn && modalCompany) {
        stmtMode = stBtn.dataset.stmt;
        var fb = document.getElementById("finBox");
        if (fb) {
          fb.innerHTML = finHTML(modalCompany, stmtMode);
          drawFinCharts(modalCompany, stmtMode);
        }
        qa("[data-stmt]").forEach(function (b) { b.classList.toggle("primary", b.dataset.stmt === stmtMode); });
        e.stopPropagation();
        return;
      }

      var fvBtn = e.target.closest("[data-finv]");
      if (fvBtn && modalCompany) {
        stmtView = fvBtn.dataset.finv;
        var fvb = document.getElementById("finBox");
        if (fvb) {
          fvb.innerHTML = finHTML(modalCompany, stmtMode);
          drawFinCharts(modalCompany, stmtMode);
        }
        e.stopPropagation();
        return;
      }

      var hmChip = e.target.closest("[data-hm]");
      if (hmChip) {
        heatMetric = hmChip.dataset.hm;
        qa("[data-hm]").forEach(function (b) { b.classList.toggle("active", b.dataset.hm === heatMetric); });
        renderHeatmap();
        e.stopPropagation();
        return;
      }
      var hmz = e.target.closest("[data-hmz]");
      if (hmz) {
        if (hmz.dataset.hmz === "in") hmZoomAt(1.35);
        else if (hmz.dataset.hmz === "out") hmZoomAt(1 / 1.35);
        else hmResetView();
        e.stopPropagation();
        return;
      }
      var hmsec = e.target.closest("[data-hmsec]");
      if (hmsec) { hmZoomSector(parseInt(hmsec.dataset.hmsec, 10)); e.stopPropagation(); return; }
      var hmCell = e.target.closest(".hm-cell[data-sym]");
      if (hmCell && hmCell.dataset.sym) {
        if (heatSuppressClick) { heatSuppressClick = false; e.stopPropagation(); return; }
        openTicker(hmCell.dataset.sym); return;
      }

      var th = e.target.closest("th[data-table]");
      if (th && !th.classList.contains("no-sort")) {
        var t = tableRegistry[th.dataset.table];
        if (t) {
          if (t.key === th.dataset.key) t.dir = -t.dir; else { t.key = th.dataset.key; t.dir = -1; }
          paintTable(t.id);
        }
        e.stopPropagation();
        return;
      }
      var rm = e.target.closest("[data-rm]");
      if (rm) {
        state.watchlist = state.watchlist.filter(function (x) { return x !== rm.dataset.rm; });
        saveWatchlist(); loadWatchlistView(); e.stopPropagation(); return;
      }
      var per = e.target.closest("[data-period]");
      if (per) { reloadModal(per.dataset.symbol, per.dataset.period); return; }
      var os = e.target.closest("[data-opensym]");
      if (os) {
        state.optionsSym = os.dataset.opensym;
        closeModal(); state.view = "options"; buildTabs();
        q("#view").innerHTML = "";
        render();
        return;
      }
      if (e.target.closest("a")) return;
      var tr = e.target.closest("tr[data-sym]");
      if (tr && tr.dataset.sym) { openTicker(tr.dataset.sym); return; }
      var st = e.target.closest(".stat[data-sym]");
      if (st && st.dataset.sym) { openTicker(st.dataset.sym); return; }
      var sr = e.target.closest(".sector-row[data-sym]");
      if (sr && sr.dataset.sym) { openTicker(sr.dataset.sym); return; }
      var hc = e.target.closest(".heat .cell[data-sym]");
      if (hc && hc.dataset.sym) { openTicker(hc.dataset.sym); return; }
    });

    window.addEventListener("resize", function () {
      clearTimeout(window.__rsz);
      window.__rsz = setTimeout(function () {
        charts.forEach(function (c) { c.resize(); });
        if (document.getElementById("hm")) renderHeatmap();
      }, 150);
    });
  }

  async function reloadModal(sym, period) {
    var modal = q("#ov .modal");
    if (!modal) return;
    modal.innerHTML = '<div class="loading"><span class="spinner"></span> Đang tải…</div>';
    try {
      var d = await get("/api/ticker/" + encodeURIComponent(sym) + "?period=" + period);
      renderModal(d, modalCompany);
    } catch (e) {
      modal.innerHTML = '<div class="note">' + esc(e.message) + "</div>";
    }
  }

  // =========================================================================
  // Đồng hồ làm mới + trạng thái
  // =========================================================================
  function tick() {
    state.left -= 1;
    if (state.left <= 0) {
      state.left = state.refreshSec;
      var ae = document.activeElement;
      var typing = ae && (ae.tagName === "INPUT" || ae.tagName === "SELECT" || ae.tagName === "TEXTAREA");
      if (!typing) render(true);
      get("/api/status").then(setStatus).catch(function () {});
    }
    var el = q("#countdown");
    if (el) el.textContent = state.left + "s";
  }

  // =========================================================================
  // Khởi động
  // =========================================================================
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  function applyTheme(theme) {
    theme = theme === "light" ? "light" : "dark";
    if (theme === "light") document.documentElement.setAttribute("data-theme", "light");
    else document.documentElement.removeAttribute("data-theme");
    try { localStorage.setItem("sf_theme", theme); } catch (e) { /* ignore */ }
    var btn = q("#themeBtn");
    if (btn) {
      btn.textContent = theme === "light" ? "🌙" : "☀";
      btn.title = theme === "light" ? "Chuyển sang giao diện tối" : "Chuyển sang giao diện sáng";
      btn.setAttribute("aria-label", btn.title);
    }
    window.dispatchEvent(new CustomEvent("sf-theme", { detail: { theme: theme } }));
  }

  function boot() {
    state.watchlist = loadWatchlist();
    buildTabs();
    setupEvents();
    setupSearch();
    applyTheme(currentTheme());
    var tb = q("#themeBtn");
    if (tb) tb.onclick = function () { applyTheme(currentTheme() === "light" ? "dark" : "light"); };
    window.addEventListener("sf-theme", function () {
      charts.forEach(function (c) { if (c && c.draw) c.draw(); });
      if (modalTV && modalTV.draw) modalTV.draw();
    });
    get("/api/status").then(setStatus).catch(function () {});
    render();
    setInterval(tick, 1000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
