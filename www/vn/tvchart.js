/* SmartFlow — chart kiểu TradingView (canvas thuần, không phụ thuộc CDN)
 * Nến/thanh/đường/vùng, đa khung thời gian, MA/EMA/BB, RSI, MACD, volume,
 * crosshair, zoom/pan, toàn màn hình.
 */
(function (global) {
  "use strict";

  var UP = "#26a69a";
  var DOWN = "#ef5350";
  var BG = "#131722";
  var GRID = "rgba(42,46,57,.55)";
  var GRID_STRONG = "rgba(42,46,57,.9)";
  var AXIS = "#787b86";
  var TEXT = "#d1d4dc";
  var BLUE = "#2962ff";
  var ORANGE = "#ff9800";
  var VIOLET = "#b06bd6";
  var CYAN = "#26c6da";
  var FONT = '500 11px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
  var MONO = '500 11px "Cascadia Mono", ui-monospace, Consolas, monospace';
  var TAG_BG = "#363a45";
  var TAG_TEXT = "#ffffff";
  var LIGHT = false;

  function syncPalette() {
    LIGHT = document.documentElement.getAttribute("data-theme") === "light";
    if (LIGHT) {
      UP = "#089981";
      DOWN = "#f23645";
      BG = "#ffffff";
      GRID = "rgba(224,227,235,.95)";
      GRID_STRONG = "#e0e3eb";
      AXIS = "#6a6d78";
      TEXT = "#131722";
      BLUE = "#2962ff";
      ORANGE = "#f0a202";
      VIOLET = "#8e6bbf";
      CYAN = "#0891b2";
      TAG_BG = "#e0e3eb";
      TAG_TEXT = "#131722";
    } else {
      UP = "#26a69a";
      DOWN = "#ef5350";
      BG = "#131722";
      GRID = "rgba(42,46,57,.55)";
      GRID_STRONG = "rgba(42,46,57,.9)";
      AXIS = "#787b86";
      TEXT = "#d1d4dc";
      BLUE = "#2962ff";
      ORANGE = "#ff9800";
      VIOLET = "#b06bd6";
      CYAN = "#26c6da";
      TAG_BG = "#363a45";
      TAG_TEXT = "#ffffff";
    }
  }

  var INTERVALS = [
    { k: "1m", l: "1m" }, { k: "5m", l: "5m" }, { k: "15m", l: "15m" },
    { k: "30m", l: "30m" }, { k: "1h", l: "1H" }, { k: "4h", l: "4H" },
    { k: "1d", l: "1D" }, { k: "1wk", l: "1W" }, { k: "1mo", l: "1M" },
  ];
  var RANGES = [
    { k: "5d", l: "5D" }, { k: "1mo", l: "1M" }, { k: "3mo", l: "3M" },
    { k: "6mo", l: "6M" }, { k: "ytd", l: "YTD" }, { k: "1y", l: "1Y" },
    { k: "2y", l: "2Y" }, { k: "5y", l: "5Y" }, { k: "all", l: "ALL" },
  ];
  var INTERVAL_LABEL = {
    "1m": "1 phút", "5m": "5 phút", "15m": "15 phút", "30m": "30 phút",
    "1h": "1 giờ", "4h": "4 giờ", "1d": "1 ngày", "1wk": "1 tuần", "1mo": "1 tháng",
  };
  var RANGE_LABEL = {
    "5d": "5 ngày", "1mo": "1 tháng", "3mo": "3 tháng", "6mo": "6 tháng",
    "ytd": "từ đầu năm", "1y": "1 năm", "2y": "2 năm", "5y": "5 năm", "all": "tất cả",
  };
  var ALLOWED = {
    "1m": ["5d"],
    "5m": ["5d", "1mo"],
    "15m": ["5d", "1mo"],
    "30m": ["5d", "1mo"],
    "1h": ["5d", "1mo"],
    "4h": ["5d", "1mo"],
    "1d": ["5d", "1mo", "3mo", "6mo", "ytd", "1y", "2y", "5y", "all"],
    "1wk": ["1mo", "3mo", "6mo", "ytd", "1y", "2y", "5y", "all"],
    "1mo": ["6mo", "1y", "2y", "5y", "all"],
  };
  var DEFAULT_RANGE = {
    "1m": "5d", "5m": "5d", "15m": "1mo", "30m": "1mo",
    "1h": "1mo", "4h": "1mo", "1d": "1y", "1wk": "1y", "1mo": "1y",
  };
  var TYPES = [
    { k: "candles", l: "Nến" }, { k: "bars", l: "Thanh" },
    { k: "line", l: "Đường" }, { k: "area", l: "Vùng" },
  ];
  var DEFAULT_IND = {
    ma20: true, ma50: true, ma200: true, ema9: false, ema21: false,
    bb: false, vol: true, rsi: true, macd: true,
  };
  var CACHE = {};
  var CACHE_MS = 300000;

  function q(sel, root) { return (root || document).querySelector(sel); }
  function esc(s) {
    return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function isNum(v) { return v !== null && v !== undefined && isFinite(v); }
  function fmt(v, digits) {
    if (!isNum(v)) return "–";
    var d = digits === undefined ? 2 : digits;
    return Number(v).toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtPrice(v) {
    if (!isNum(v)) return "–";
    var a = Math.abs(v);
    return fmt(v, a >= 1000 ? 0 : a >= 10 ? 1 : 2);
  }
  function fmtVol(v) {
    if (!isNum(v)) return "–";
    var a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(2) + " tỷ";
    if (a >= 1e6) return (v / 1e6).toFixed(1) + " tr";
    if (a >= 1e3) return (v / 1e3).toFixed(0) + " N";
    return String(Math.round(v));
  }
  function niceTicks(lo, hi, count) {
    if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
    if (lo === hi) { hi = lo + (Math.abs(lo) || 1) * 0.1; lo -= (Math.abs(lo) || 1) * 0.1; }
    var span = hi - lo;
    var step0 = span / Math.max(2, count);
    var mag = Math.pow(10, Math.floor(Math.log10(step0)));
    var norm = step0 / mag;
    var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    step *= mag;
    var t0 = Math.floor(lo / step) * step;
    var t1 = Math.ceil(hi / step) * step;
    var ticks = [];
    for (var v = t0; v <= t1 + step * 0.5; v += step) ticks.push(v);
    return { lo: t0, hi: t1, ticks: ticks };
  }
  function timeText(data, i, prevI) {
    var d = data.d[i] || "";
    var hm = data.hm[i] || "";
    if (hm) {
      if (prevI === null || prevI === undefined || data.d[prevI] !== d) {
        return d.slice(5).replace("-", "/");
      }
      return hm;
    }
    if (data.interval === "1mo") return d.slice(5, 7) + "/" + d.slice(2, 4);
    if (data.interval === "1wk") return d.slice(5).replace("-", "/");
    if (data.interval === "1d" && data.d.length > 900) {
      return d.slice(5, 7) + "/" + d.slice(2, 4);
    }
    return d.slice(5).replace("-", "/");
  }

  function smaArr(arr, n) {
    var out = [], sum = 0;
    for (var i = 0; i < arr.length; i++) {
      sum += isNum(arr[i]) ? arr[i] : 0;
      if (i >= n) sum -= isNum(arr[i - n]) ? arr[i - n] : 0;
      out.push(i >= n - 1 ? sum / n : null);
    }
    return out;
  }
  function emaArr(arr, n) {
    var out = [], prev = null, k = 2 / (n + 1);
    for (var i = 0; i < arr.length; i++) {
      if (!isNum(arr[i])) { out.push(null); continue; }
      prev = prev === null ? arr[i] : arr[i] * k + prev * (1 - k);
      out.push(prev);
    }
    return out;
  }
  function bbArr(arr, n, mult) {
    var mid = smaArr(arr, n), up = [], lo = [];
    for (var i = 0; i < arr.length; i++) {
      if (i < n - 1 || !isNum(mid[i])) { up.push(null); lo.push(null); continue; }
      var sum = 0;
      for (var j = i - n + 1; j <= i; j++) sum += Math.pow((arr[j] || 0) - mid[i], 2);
      var sd = Math.sqrt(sum / n);
      up.push(mid[i] + mult * sd);
      lo.push(mid[i] - mult * sd);
    }
    return { up: up, mid: mid, lo: lo };
  }
  function normalizeInitial(c, sym, name) {
    var close = (c.close || []).slice();
    var open = (c.open && c.open.length ? c.open : close).slice();
    var high = (c.high && c.high.length ? c.high : close).slice();
    var low = (c.low && c.low.length ? c.low : close).slice();
    var vol = (c.volume || []).slice();
    var bb = bbArr(close, 20, 2);
    var ema9 = emaArr(close, 9);
    var ema21 = emaArr(close, 21);
    var dates = (c.t || []).map(function (x) { return String(x).slice(0, 10); });
    return {
      symbol: sym,
      name: name || sym,
      range: "1y",
      interval: "1d",
      requested_interval: "1d",
      fallback: false,
      tz: "America/New_York",
      d: dates,
      hm: dates.map(function () { return ""; }),
      t: dates.map(function (x) { return Date.parse(x + "T12:00:00Z") / 1000; }),
      o: open,
      h: high,
      l: low,
      c: close,
      v: vol.length === close.length ? vol : close.map(function () { return null; }),
      ind: {
        ma20: c.ma20 || [], ma50: c.ma50 || [], ma200: c.ma200 || [],
        ema9: ema9, ema21: ema21,
        bb_lo: bb.lo, bb_mid: bb.mid, bb_up: bb.up,
        rsi: c.rsi || [], macd: c.macd || [], signal: c.macd_signal || [],
        hist: c.macd_hist || [], atr: c.atr || [], vwap: [],
      },
      meta: { bars: close.length, source: "SSI iBoard", delay: "10–15 phút" },
    };
  }

  function readPrefs() {
    try { return JSON.parse(localStorage.getItem("sf_tv_prefs") || "{}") || {}; }
    catch (e) { return {}; }
  }
  function savePrefs(p) {
    try { localStorage.setItem("sf_tv_prefs", JSON.stringify(p)); } catch (e) { /* ignore */ }
  }

  function TVChart(host, opts) {
    opts = opts || {};
    this.host = host;
    this.symbol = String(opts.symbol || "").toUpperCase();
    this.name = opts.name || "";
    var prefs = readPrefs();
    this.interval = opts.interval || prefs.interval || "1d";
    if (!ALLOWED[this.interval]) this.interval = "1d";
    this.range = opts.range || prefs.range || DEFAULT_RANGE[this.interval] || "1y";
    if (ALLOWED[this.interval].indexOf(this.range) < 0) this.range = DEFAULT_RANGE[this.interval] || ALLOWED[this.interval][0];
    this.type = opts.type || prefs.type || "candles";
    if (!TYPES.some(function (t) { return t.k === this.type; }, this)) this.type = "candles";
    this.ind = Object.assign({}, DEFAULT_IND, prefs.ind || {}, opts.ind || {});
    this.initial = opts.initial || null;
    this.initialUsed = false;
    this.data = null;
    this.error = null;
    this.loading = false;
    this.seq = 0;
    this.cmpSeq = 0;
    this.compare = null;
    this.compareSymbol = "";
    this.cmpMapped = null;
    this.cmpError = "";
    this.tool = "cursor";
    this.drawings = this._loadDrawings();
    this.drawing = null;
    this.view = null;
    this.hover = null;
    this.drag = null;
    this.pinch = null;
    this.legendKey = "";
    this.refs = {};
    this._build();
    this._bind();
    this.load();
  }

  TVChart.prototype._build = function () {
    var self = this;
    var intervalHtml = INTERVALS.map(function (it) {
      return '<button type="button" class="tvc-btn tvc-iv" data-iv="' + it.k + '">' + it.l + "</button>";
    }).join("");
    var rangeHtml = RANGES.map(function (r) {
      return '<button type="button" class="tvc-btn tvc-rg" data-rg="' + r.k + '">' + r.l + "</button>";
    }).join("");
    var inds = [
      ["ma20", "MA 20", "#ff9800"], ["ma50", "MA 50", "#2962ff"],
      ["ma200", "MA 200", "#b06bd6"], ["ema9", "EMA 9", "#26a69a"],
      ["ema21", "EMA 21", "#f0b429"], ["bb", "Bollinger 20,2", "#64b5f6"],
      ["vol", "Khối lượng", "#787b86"], ["rsi", "RSI 14", "#b06bd6"],
      ["macd", "MACD 12,26,9", "#2962ff"],
    ];
    var indHtml = inds.map(function (it) {
      return '<label class="tvc-ind-row"><input type="checkbox" data-ind="' + it[0] + '"' +
        (self.ind[it[0]] ? " checked" : "") + "><i style=\"background:" + it[2] + '"></i>' +
        esc(it[1]) + "</label>";
    }).join("");

    this.host.innerHTML =
      '<div class="tvc-top">' +
        '<div class="tvc-ivs">' + intervalHtml + "</div>" +
        '<div class="tvc-actions">' +
          '<button type="button" class="tvc-btn tvc-type" data-tvc="type">Nến</button>' +
          '<button type="button" class="tvc-btn" data-tvc="ind">Chỉ báo</button>' +
          '<button type="button" class="tvc-btn" data-tvc="cmp">So sánh</button>' +
          '<button type="button" class="tvc-btn tvc-icon" data-tvc="fit" title="Vừa khung">⤢</button>' +
          '<button type="button" class="tvc-btn tvc-icon" data-tvc="shot" title="Tải ảnh PNG">⤓</button>' +
          '<button type="button" class="tvc-btn tvc-icon" data-tvc="csv" title="Tải CSV">CSV</button>' +
          '<button type="button" class="tvc-btn tvc-icon" data-tvc="full" title="Toàn màn hình">⛶</button>' +
        "</div>" +
      "</div>" +
      '<div class="tvc-rgs">' + rangeHtml + "</div>" +
      '<div class="tvc-cmpbox"><input type="text" maxlength="10" placeholder="Mã so sánh, vd VCB" spellcheck="false"><button type="button" data-cvcmp="go">So sánh</button><button type="button" data-cvcmp="clear" title="Bỏ so sánh">×</button></div>' +
      '<div class="tvc-menu">' + indHtml + "</div>" +
      '<div class="tvc-wrap"><canvas></canvas>' +
        '<div class="tvc-drawbar">' +
          '<button type="button" data-tool="cursor" class="active" title="Con trỏ / kéo để di chuyển">↖</button>' +
          '<button type="button" data-tool="trend" title="Vẽ đường xu hướng">╱</button>' +
          '<button type="button" data-tool="hline" title="Đường ngang">━</button>' +
          '<button type="button" data-tool="rect" title="Vùng chữ nhật">□</button>' +
          '<button type="button" data-tool="fib" title="Fibonacci">F</button>' +
          '<button type="button" data-tool="measure" title="Đo biến động">↔</button>' +
          '<button type="button" data-tool="eraser" title="Xóa đối tượng">⌫</button>' +
          '<button type="button" data-drawclear="1" title="Xóa tất cả">×</button>' +
        "</div>" +
        '<div class="tvc-legend"></div>' +
        '<div class="tvc-loading"><span class="spinner"></span> Đang tải dữ liệu...</div>' +
      "</div>" +
      '<div class="tvc-status"></div>' +
      '<div class="tvc-analysis"></div>';

    this.canvas = q("canvas", this.host);
    this.ctx = this.canvas.getContext("2d");
    this.wrap = q(".tvc-wrap", this.host);
    this.legend = q(".tvc-legend", this.host);
    this.loadingEl = q(".tvc-loading", this.host);
    this.statusEl = q(".tvc-status", this.host);
    this.analysisEl = q(".tvc-analysis", this.host);
    this.menu = q(".tvc-menu", this.host);
    this.drawbar = q(".tvc-drawbar", this.host);
    this.cmpBox = q(".tvc-cmpbox", this.host);
    this.cmpInput = q("input", this.cmpBox);
    this._setWrapHeight();
    this._syncToolbar();
  };

  TVChart.prototype._setWrapHeight = function () {
    if (this.host.classList.contains("tvc-fullscreen")) return;
    var price = global.innerWidth < 700 ? 280 : 360;
    var panes = 1 + (this.ind.vol ? 1 : 0) + (this.ind.rsi ? 1 : 0) + (this.ind.macd ? 1 : 0);
    var h = price + 8 + 22 + (this.ind.vol ? 52 : 0) + (this.ind.rsi ? 84 : 0) +
      (this.ind.macd ? 92 : 0) + (panes - 1) * 4;
    this.wrap.style.height = h + "px";
  };

  TVChart.prototype._bind = function () {
    var self = this;
    this._onClick = function (e) {
      var toolBtn = e.target.closest("[data-tool]");
      if (toolBtn) { self.setTool(toolBtn.dataset.tool); return; }
      var clearBtn = e.target.closest("[data-drawclear]");
      if (clearBtn) { self.drawings = []; self._saveDrawings(); self.draw(); return; }
      var cvc = e.target.closest("[data-cvcmp]");
      if (cvc) {
        if (cvc.dataset.cvcmp === "go") self.setCompare(self.cmpInput.value);
        else self.setCompare("");
        return;
      }
      var iv = e.target.closest("[data-iv]");
      if (iv) { self.setInterval(iv.dataset.iv); return; }
      var rg = e.target.closest("[data-rg]");
      if (rg) { self.setRange(rg.dataset.rg); return; }
      var act = e.target.closest("[data-tvc]");
      if (!act) {
        if (!e.target.closest(".tvc-menu")) self.menu.classList.remove("open");
        return;
      }
      var a = act.dataset.tvc;
      if (a === "type") self.cycleType();
      else if (a === "ind") { self.menu.classList.toggle("open"); }
      else if (a === "cmp") { self.cmpBox.classList.toggle("open"); if (self.cmpBox.classList.contains("open")) self.cmpInput.focus(); }
      else if (a === "shot") self.downloadShot();
      else if (a === "csv") self.downloadCsv();
      else if (a === "fit") { self.resetView(); }
      else if (a === "full") { self.toggleFullscreen(); }
    };
    this.host.addEventListener("click", this._onClick);
    this.host.addEventListener("change", function (e) {
      var cb = e.target.closest("[data-ind]");
      if (!cb) return;
      var k = cb.dataset.ind;
      self.ind[k] = !!cb.checked;
      self._savePrefs();
      self._syncToolbar();
      if (k === "vol" || k === "rsi" || k === "macd") {
        self._setWrapHeight();
        self.resize();
      } else {
        self.draw();
      }
    });
    this.cmpInput.addEventListener("keydown", function (e) {
      if (e.key !== "Enter") return;
      e.preventDefault();
      self.setCompare(self.cmpInput.value);
    });
    this._onResize = function () { self.resize(); };
    if (global.ResizeObserver) {
      this._ro = new ResizeObserver(this._onResize);
      this._ro.observe(this.wrap);
    }
    global.addEventListener("resize", this._onResize);

    this.canvas.addEventListener("mousemove", function (e) { self._onMove(e); });
    this.canvas.addEventListener("mouseleave", function () {
      self.hover = null;
      self.draw();
      self._syncLegend(self.data ? self.data.c.length - 1 : 0);
    });
    this.canvas.addEventListener("wheel", function (e) {
      self._onWheel(e);
    }, { passive: false });
    this.canvas.addEventListener("mousedown", function (e) {
      if (e.button !== 0) return;
      var pt = self._pointEvent(e);
      if (!pt) return;
      if (self.tool === "hline") {
        self._addDrawing({ type: "hline", a: { p: pt.price }, color: "blue" });
        return;
      }
      if (self.tool === "eraser") { self._eraseAt(pt); return; }
      if (self.tool !== "cursor") {
        self.drawing = {
          type: self.tool,
          a: { k: self._timeKey(pt.idx), p: pt.price },
          b: { k: self._timeKey(pt.idx), p: pt.price },
          color: "blue",
        };
        self.draw();
        return;
      }
      self.drag = { x: e.clientX, a: self.view.a, b: self.view.b, moved: false };
      self.canvas.style.cursor = "grabbing";
    });
    this.canvas.addEventListener("dblclick", function () { self.resetView(); });
    this.canvas.addEventListener("touchstart", function (e) {
      if (e.touches.length === 1) {
        var t = e.touches[0];
        self.drag = { x: t.clientX, a: self.view.a, b: self.view.b, moved: false };
      } else if (e.touches.length === 2) {
        var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        self.pinch = { d: d, a: self.view.a, b: self.view.b };
        self.drag = null;
      }
    }, { passive: true });
    this.canvas.addEventListener("touchmove", function (e) {
      if (e.touches.length === 2 && self.pinch) {
        var d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        var factor = self.pinch.d / Math.max(1, d);
        self._applyZoom(factor, (self.pinch.a + self.pinch.b) / 2);
        e.preventDefault();
      } else if (e.touches.length === 1 && self.drag) {
        self._panTo(self.drag.a, self.drag.b, e.touches[0].clientX - self.drag.x);
        e.preventDefault();
      }
    }, { passive: false });
    this.canvas.addEventListener("touchend", function () { self.drag = null; self.pinch = null; });
    this._onWinMove = function (e) {
      if (self.drawing) {
        var pt = self._pointEvent(e);
        if (pt) {
          self.drawing.b = { k: self._timeKey(pt.idx), p: pt.price };
          self.draw();
        }
        return;
      }
      if (!self.drag) return;
      self._panTo(self.drag.a, self.drag.b, e.clientX - self.drag.x);
    };
    this._onWinUp = function () {
      if (self.drawing) {
        var d = self.drawing;
        self.drawing = null;
        var ax = self._drawingXY(d, d.a, self._layout(), self._lastPriceRange);
        var bx = self._drawingXY(d, d.b, self._layout(), self._lastPriceRange);
        if (ax && bx && (Math.abs(ax.x - bx.x) > 3 || Math.abs(ax.y - bx.y) > 3 || d.type === "hline")) {
          self.drawings.push(d);
          if (self.drawings.length > 120) self.drawings.shift();
          self._saveDrawings();
        }
        self.draw();
      }
      if (self.drag) self.canvas.style.cursor = self.tool === "cursor" ? "crosshair" : "crosshair";
      self.drag = null;
    };
    global.addEventListener("mousemove", this._onWinMove);
    global.addEventListener("mouseup", this._onWinUp);
  };

  TVChart.prototype._insidePane = function (x, y, p) {
    return !!p && x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h;
  };

  TVChart.prototype._panTo = function (a0, b0, dx) {
    var L = this._layout();
    if (!L) return;
    var span = b0 - a0;
    var shift = -(dx / L.price.w) * span;
    var a = a0 + shift;
    var b = b0 + shift;
    this._clampView(a, b);
    this.drag.moved = true;
    this.hover = null;
    this.draw();
    this._syncLegend(this.data ? this.data.c.length - 1 : 0);
  };

  TVChart.prototype._clampView = function (a, b) {
    var n = this.data ? this.data.c.length : 0;
    var minSpan = 8;
    var span = b - a;
    if (span < minSpan) { var mid = (a + b) / 2; a = mid - minSpan / 2; b = mid + minSpan / 2; span = minSpan; }
    var maxB = n - 0.4;
    var minA = -0.6;
    if (span > n + 1.0) { a = -0.6; b = n - 0.4; }
    if (a < minA) { b += minA - a; a = minA; }
    if (b > maxB) { a -= b - maxB; b = maxB; }
    if (a < minA) a = minA;
    this.view = { a: a, b: b };
  };

  TVChart.prototype._applyZoom = function (factor, pivot) {
    if (!this.view) this._defaultView();
    var a = this.view.a, b = this.view.b;
    var na = pivot - (pivot - a) * factor;
    var nb = pivot + (b - pivot) * factor;
    this._clampView(na, nb);
    this.hover = null;
    this.draw();
  };

  TVChart.prototype._onWheel = function (e) {
    if (!this.data) return;
    var r = this.canvas.getBoundingClientRect();
    var L = this._layout();
    if (!L) return;
    var mx = e.clientX - r.left;
    if (mx < L.price.x || mx > L.price.x + L.price.w) return;
    e.preventDefault();
    var pivot = this.view.a + ((mx - L.price.x) / L.price.w) * (this.view.b - this.view.a);
    var factor = e.deltaY < 0 ? 0.86 : 1.16;
    this._applyZoom(factor, pivot);
  };

  TVChart.prototype._onMove = function (e) {
    if (!this.data || this.drag || this.drawing) return;
    var r = this.canvas.getBoundingClientRect();
    var x = e.clientX - r.left;
    var y = e.clientY - r.top;
    var L = this._layout();
    if (!L) return;
    var n = this.data.c.length;
    var idx = Math.round(this.view.a + ((x - L.price.x) / L.price.w) * (this.view.b - this.view.a));
    idx = clamp(idx, 0, n - 1);
    var pane = null;
    if (this._insidePane(x, y, L.price)) pane = "price";
    else if (this._insidePane(x, y, L.vol)) pane = "vol";
    else if (this._insidePane(x, y, L.rsi)) pane = "rsi";
    else if (this._insidePane(x, y, L.macd)) pane = "macd";
    this.hover = { i: idx, x: x, y: y, pane: pane };
    this.draw();
    this._syncLegend(idx);
  };

  TVChart.prototype._defaultView = function () {
    var n = this.data ? this.data.c.length : 0;
    this.view = { a: -0.6, b: Math.max(1, n - 0.4) };
  };

  TVChart.prototype.resetView = function () {
    this._defaultView();
    this.hover = null;
    this.draw();
    this._syncLegend(this.data ? this.data.c.length - 1 : 0);
  };

  TVChart.prototype._setLoading = function (on, text) {
    this.loadingEl.style.display = on ? "flex" : "none";
    if (text) this.loadingEl.innerHTML = '<span class="spinner"></span> ' + esc(text);
    this.statusEl.textContent = on ? (text || "Đang tải...") : "";
  };

  TVChart.prototype.load = function () {
    var self = this;
    var key = this.symbol + "|" + this.interval + "|" + this.range;
    var cached = CACHE[key];
    if (cached && Date.now() - cached.at < CACHE_MS) {
      this._apply(cached.data);
      return;
    }
    if (!this.initialUsed && this.initial && this.interval === "1d" && this.range === "1y") {
      this.initialUsed = true;
      var d0 = normalizeInitial(this.initial, this.symbol, this.name);
      CACHE[key] = { at: Date.now(), data: d0 };
      this._apply(d0);
      return;
    }
    if (this._abort) this._abort.abort();
    var ctrl = null;
    try { ctrl = new AbortController(); this._abort = ctrl; } catch (e) { this._abort = null; }
    var seq = ++this.seq;
    this.loading = true;
    this.error = null;
    this._setLoading(true, "Đang tải " + this.symbol + "...");
    var url = "/api/history/" + encodeURIComponent(this.symbol) +
      "?range=" + encodeURIComponent(this.range) + "&interval=" + encodeURIComponent(this.interval);
    fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        if (!r.ok) {
          return r.json().then(function (j) { throw new Error(j.detail || r.statusText); },
            function () { throw new Error(r.statusText); });
        }
        return r.json();
      })
      .then(function (d) {
        if (seq !== self.seq) return;
        CACHE[key] = { at: Date.now(), data: d };
        self._apply(d);
      })
      .catch(function (e) {
        if (seq !== self.seq || (e && e.name === "AbortError")) return;
        self.loading = false;
        self.error = e.message || "Không tải được dữ liệu";
        self._setLoading(false);
        self.statusEl.textContent = self.error;
        self.draw();
      });
  };

  TVChart.prototype._apply = function (d) {
    this.data = d;
    if (!this.data.ind) this.data.ind = {};
    this._timeIndex = {};
    for (var ti = 0; ti < d.c.length; ti++) {
      this._timeIndex[(d.d[ti] || "") + "|" + (d.hm[ti] || "")] = ti;
    }
    this.loading = false;
    this.error = null;
    this._setLoading(false);
    this._defaultView();
    this.legendKey = "";
    if (d.interval && d.interval !== this.interval) {
      /* giữ nút người dùng đã chọn; status sẽ ghi khung thực tế */
    }
    this._syncToolbar();
    this._syncLegend(d.c.length - 1);
    this.resize();
    if (this.compareSymbol) {
      this.compare = null;
      this.cmpMapped = null;
      this.cmpError = "";
      this._loadCompare();
    } else {
      this._renderAnalysis();
    }
  };

  TVChart.prototype.setCompare = function (sym) {
    sym = String(sym || "").trim().toUpperCase();
    if (!sym || sym === this.symbol) {
      this.compareSymbol = "";
      this.compare = null;
      this.cmpMapped = null;
      this.cmpError = "";
      this.cmpInput.value = "";
      this.cmpBox.classList.remove("open");
      this.draw();
      this._syncLegend(this.data ? this.data.c.length - 1 : 0);
      this._renderAnalysis();
      return;
    }
    this.compareSymbol = sym;
    this.cmpInput.value = sym;
    this.cmpBox.classList.add("open");
    this._loadCompare();
  };

  TVChart.prototype._loadCompare = function () {
    var self = this;
    if (!this.compareSymbol || !this.data) return;
    var sym = this.compareSymbol;
    var key = "cmp|" + sym + "|" + this.interval + "|" + this.range;
    var cached = CACHE[key];
    if (cached && Date.now() - cached.at < CACHE_MS) {
      this.compare = cached.data;
      this.cmpError = "";
      this._buildCompare();
      this.draw();
      this._syncLegend(this.data.c.length - 1);
      this._renderAnalysis();
      return;
    }
    var seq = ++this.cmpSeq;
    var url = "/api/history/" + encodeURIComponent(sym) +
      "?range=" + encodeURIComponent(this.range) + "&interval=" + encodeURIComponent(this.interval);
    fetch(url, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("Không tải được " + sym);
        return r.json();
      })
      .then(function (d) {
        if (seq !== self.cmpSeq) return;
        CACHE[key] = { at: Date.now(), data: d };
        self.compare = d;
        self.cmpError = "";
        self._buildCompare();
        self.draw();
        self._syncLegend(self.data.c.length - 1);
        self._renderAnalysis();
      })
      .catch(function () {
        if (seq !== self.cmpSeq) return;
        self.compare = null;
        self.cmpMapped = null;
        self.cmpError = "Không so sánh được " + sym;
        self.draw();
        self._renderAnalysis();
      });
  };

  TVChart.prototype._buildCompare = function () {
    var main = this.data, cmp = this.compare;
    this.cmpMapped = null;
    this.cmpBase = null;
    if (!main || !cmp || !cmp.c || !cmp.c.length) return;
    var map = {};
    for (var i = 0; i < cmp.c.length; i++) {
      map[(cmp.d[i] || "") + "|" + (cmp.hm[i] || "")] = cmp.c[i];
    }
    var baseM = null, baseC = null;
    for (var a = 0; a < main.c.length; a++) if (isNum(main.c[a])) { baseM = main.c[a]; break; }
    for (var b = 0; b < cmp.c.length; b++) if (isNum(cmp.c[b])) { baseC = cmp.c[b]; break; }
    if (!baseM || !baseC) return;
    var same = cmp.c.length === main.c.length;
    var out = [];
    for (var j = 0; j < main.c.length; j++) {
      var v = map[(main.d[j] || "") + "|" + (main.hm[j] || "")];
      if (v === undefined && same) v = cmp.c[j];
      out.push(isNum(v) ? baseM * v / baseC : null);
    }
    this.cmpMapped = out;
    this.cmpBase = baseC;
  };

  TVChart.prototype._cmpRelative = function (i) {
    if (!this.compare || !this.compare.c || !this.cmpBase) return null;
    var v = this.compare.c[i];
    if (!isNum(v)) return null;
    return v / this.cmpBase - 1;
  };

  TVChart.prototype._loadDrawings = function () {
    try {
      var raw = localStorage.getItem("sf_tv_draw_" + this.symbol);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.filter(function (d) { return d && d.type; }).slice(-120) : [];
    } catch (e) { return []; }
  };

  TVChart.prototype._saveDrawings = function () {
    try { localStorage.setItem("sf_tv_draw_" + this.symbol, JSON.stringify(this.drawings.slice(-120))); }
    catch (e) { /* ignore */ }
  };

  TVChart.prototype.setTool = function (tool) {
    this.tool = tool || "cursor";
    this.drawing = null;
    if (this.drawbar) {
      var btns = this.drawbar.querySelectorAll("[data-tool]");
      for (var i = 0; i < btns.length; i++) btns[i].classList.toggle("active", btns[i].dataset.tool === this.tool);
    }
    this.canvas.style.cursor = this.tool === "eraser" ? "not-allowed" : "crosshair";
    this.draw();
  };

  TVChart.prototype._timeKey = function (idx) {
    var i = clamp(Math.round(idx), 0, this.data.c.length - 1);
    return this.data.d[i] + "|" + (this.data.hm[i] || "");
  };

  TVChart.prototype._pointEvent = function (e) {
    if (!this.data) return null;
    var L = this._layout();
    if (!L || !this._lastPriceRange) return null;
    var r = this.canvas.getBoundingClientRect();
    var x = e.clientX - r.left;
    var y = e.clientY - r.top;
    if (!this._insidePane(x, y, L.price)) return null;
    var idx = this.view.a + ((x - L.price.x) / (L.price.w || 1)) * (this.view.b - this.view.a);
    idx = clamp(idx, 0, this.data.c.length - 1);
    var price = this._lastPriceRange.lo + (1 - (y - L.price.y) / L.price.h) *
      (this._lastPriceRange.hi - this._lastPriceRange.lo);
    return { x: x, y: y, idx: idx, price: price };
  };

  TVChart.prototype._drawingXY = function (d, anchor, L, scale) {
    if (!L || !scale || !anchor) return null;
    var x = null;
    if (anchor.k && this._timeIndex && this._timeIndex[anchor.k] !== undefined) {
      x = this._xOf(this._timeIndex[anchor.k], L.price);
    }
    var y = this._yOf(anchor.p, scale, L.price);
    if (y === null) return null;
    return { x: x, y: y };
  };

  TVChart.prototype._addDrawing = function (d) {
    this.drawings.push(d);
    if (this.drawings.length > 120) this.drawings.shift();
    this._saveDrawings();
    this.draw();
  };

  TVChart.prototype._eraseAt = function (pt) {
    var L = this._layout(), scale = this._lastPriceRange, self = this;
    if (!L || !scale) return;
    function segDist(px, py, ax, ay, bx, by) {
      var dx = bx - ax, dy = by - ay;
      if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
      var t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
      return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    }
    for (var i = self.drawings.length - 1; i >= 0; i--) {
      var d = self.drawings[i];
      var a = self._drawingXY(d, d.a, L, scale);
      var b = d.b ? self._drawingXY(d, d.b, L, scale) : null;
      var hit = false;
      if (d.type === "hline" && a) hit = Math.abs(pt.y - a.y) < 7;
      else if (a && b) {
        if (d.type === "rect") {
          hit = pt.x >= Math.min(a.x, b.x) - 3 && pt.x <= Math.max(a.x, b.x) + 3 &&
            pt.y >= Math.min(a.y, b.y) - 3 && pt.y <= Math.max(a.y, b.y) + 3;
        } else if (d.type === "fib") {
          for (var k = 0; k <= 6; k++) {
            var fy = a.y + (b.y - a.y) * (k / 6);
            if (Math.abs(pt.y - fy) < 6 && pt.x >= Math.min(a.x, b.x) - 4 && pt.x <= Math.max(a.x, b.x) + 4) {
              hit = true; break;
            }
          }
        } else {
          hit = segDist(pt.x, pt.y, a.x, a.y, b.x, b.y) < 7;
        }
      }
      if (hit) {
        self.drawings.splice(i, 1);
        self._saveDrawings();
        self.draw();
        return;
      }
    }
  };

  TVChart.prototype._drawDrawings = function (L, scale) {
    if (!L || !scale || (!this.drawings.length && !this.drawing)) return;
    var ctx = this.ctx;
    var p = L.price;
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    var list = this.drawings.slice();
    if (this.drawing) list.push(this.drawing);
    for (var i = 0; i < list.length; i++) this._drawOneDrawing(list[i], L, scale);
    ctx.restore();
  };

  TVChart.prototype._drawOneDrawing = function (d, L, scale) {
    var ctx = this.ctx, p = L.price;
    var a = this._drawingXY(d, d.a, L, scale);
    var b = d.b ? this._drawingXY(d, d.b, L, scale) : null;
    if (!a) return;
    var col = d.type === "measure" ? ORANGE : BLUE;
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = 1.1;
    if (d.type === "hline") {
      ctx.setLineDash([5, 3]);
      ctx.beginPath(); ctx.moveTo(p.x, a.y + 0.5); ctx.lineTo(p.x + p.w, a.y + 0.5); ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = MONO; ctx.textAlign = "left"; ctx.textBaseline = "bottom";
      ctx.fillText(fmtPrice(d.a.p), p.x + 5, a.y - 3);
      return;
    }
    if (!b || a.x === null || b.x === null) return;
    if (d.type === "trend" || d.type === "measure") {
      ctx.setLineDash(d.type === "measure" ? [5, 3] : []);
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(a.x, a.y, 2.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(b.x, b.y, 2.5, 0, Math.PI * 2); ctx.fill();
      if (d.type === "measure") {
        var pct = d.a.p ? (d.b.p / d.a.p - 1) * 100 : 0;
        var bars = Math.abs(Math.round(b.x - a.x));
        var txt = (pct >= 0 ? "+" : "") + pct.toFixed(2) + "% · " + bars + " nến";
        ctx.font = MONO;
        var tw = ctx.measureText(txt).width + 10;
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 - 14;
        ctx.fillStyle = col;
        ctx.fillRect(mx - tw / 2, my - 9, tw, 18);
        ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(txt, mx, my + 0.5);
      }
    } else if (d.type === "rect") {
      var x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
      var w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y);
      ctx.fillStyle = "rgba(41,98,255,.08)";
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x + 0.5, y + 0.5, w, h);
    } else if (d.type === "fib") {
      var levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      var x1 = Math.min(a.x, b.x), x2 = Math.max(a.x, b.x);
      ctx.font = MONO; ctx.textAlign = "left"; ctx.textBaseline = "middle";
      for (var k = 0; k < levels.length; k++) {
        var yy = a.y + (b.y - a.y) * levels[k];
        ctx.setLineDash(levels[k] === 0 || levels[k] === 1 ? [] : [4, 3]);
        ctx.beginPath(); ctx.moveTo(x1, yy + 0.5); ctx.lineTo(x2, yy + 0.5); ctx.stroke();
        var pv = d.a.p + (d.b.p - d.a.p) * levels[k];
        ctx.fillText((levels[k] * 100).toFixed(1) + "% " + fmtPrice(pv), x2 + 5, yy);
      }
      ctx.setLineDash([]);
    }
  };

  TVChart.prototype.downloadShot = function () {
    if (!this.canvas || !this.data) return;
    try {
      var a = document.createElement("a");
      a.download = this.symbol + "_" + (this.data.interval || this.interval) + "_" + this.range + ".png";
      a.href = this.canvas.toDataURL("image/png");
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (e) { /* ignore */ }
  };

  TVChart.prototype.downloadCsv = function () {
    if (!this.data) return;
    var d = this.data;
    var lines = ["date,time,open,high,low,close,volume,ma20,ma50,ma200,rsi,macd,signal,hist,atr"];
    for (var i = 0; i < d.c.length; i++) {
      var ind = d.ind || {};
      lines.push([
        d.d[i] || "",
        d.hm[i] || "",
        d.o[i], d.h[i], d.l[i], d.c[i], d.v[i],
        ind.ma20 ? ind.ma20[i] : "", ind.ma50 ? ind.ma50[i] : "",
        ind.ma200 ? ind.ma200[i] : "", ind.rsi ? ind.rsi[i] : "",
        ind.macd ? ind.macd[i] : "", ind.signal ? ind.signal[i] : "",
        ind.hist ? ind.hist[i] : "", ind.atr ? ind.atr[i] : "",
      ].join(","));
    }
    try {
      var blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = this.symbol + "_" + (d.interval || this.interval) + "_" + this.range + ".csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (e) { /* ignore */ }
  };

  TVChart.prototype._renderAnalysis = function () {
    if (!this.analysisEl) return;
    if (!this.data) { this.analysisEl.innerHTML = ""; return; }
    var d = this.data, n = d.c.length, i = n - 1;
    var c = d.c[i];
    var ind = d.ind || {};
    var ma20 = ind.ma20 ? ind.ma20[i] : null;
    var ma50 = ind.ma50 ? ind.ma50[i] : null;
    var ma200 = ind.ma200 ? ind.ma200[i] : null;
    var rsi = ind.rsi ? ind.rsi[i] : null;
    var macd = ind.macd ? ind.macd[i] : null;
    var sig = ind.signal ? ind.signal[i] : null;
    var atr = ind.atr ? ind.atr[i] : null;
    var score = 0, maxScore = 0;
    function check(cond) {
      if (cond === null || cond === undefined) return;
      maxScore++;
      if (cond) score++;
    }
    if (isNum(c) && isNum(ma20)) check(c > ma20);
    if (isNum(c) && isNum(ma50)) check(c > ma50);
    if (isNum(c) && isNum(ma200)) check(c > ma200);
    if (isNum(ma20) && isNum(ma50)) check(ma20 > ma50);
    if (isNum(ma50) && isNum(ma200)) check(ma50 > ma200);
    if (isNum(macd) && isNum(sig)) check(macd > sig);
    if (isNum(rsi)) check(rsi > 50);
    var ratio = maxScore ? score / maxScore : 0.5;
    var verdict = ratio >= 0.72 ? "Mua mạnh" : ratio >= 0.56 ? "Mua" : ratio > 0.43 ? "Trung tính" : ratio > 0.28 ? "Bán" : "Bán mạnh";
    var tone = ratio >= 0.56 ? "up" : ratio <= 0.43 ? "down" : "flat";
    var rsiLbl = !isNum(rsi) ? "–" : rsi >= 70 ? "Quá mua" : rsi <= 30 ? "Quá bán" : "Trung tính";
    var macdLbl = !isNum(macd) || !isNum(sig) ? "–" : macd >= sig ? "Trên tín hiệu" : "Dưới tín hiệu";
    var atrPct = isNum(atr) && isNum(c) && c ? atr / c * 100 : null;
    var hi20 = -Infinity, lo20 = Infinity, hi52 = -Infinity, lo52 = Infinity;
    var vols = [];
    for (var j = 0; j < n; j++) {
      if (j >= n - 20) {
        if (isNum(d.h[j])) hi20 = Math.max(hi20, d.h[j]);
        if (isNum(d.l[j])) lo20 = Math.min(lo20, d.l[j]);
      }
      if (j >= n - 252) {
        if (isNum(d.h[j])) hi52 = Math.max(hi52, d.h[j]);
        if (isNum(d.l[j])) lo52 = Math.min(lo52, d.l[j]);
      }
      if (j >= n - 20 && isNum(d.v[j])) vols.push(d.v[j]);
    }
    var avgVol = vols.length ? vols.reduce(function (a, b) { return a + b; }, 0) / vols.length : null;
    var last = d.c[n - 1], lastO = d.o[n - 1], lastH = d.h[n - 1], lastL = d.l[n - 1];
    var pivot = isNum(last) && isNum(lastH) && isNum(lastL) ? (lastH + lastL + last) / 3 : null;
    var r1 = pivot !== null ? 2 * pivot - lastL : null;
    var s1 = pivot !== null ? 2 * pivot - lastH : null;
    var pos52 = isNum(last) && hi52 > lo52 ? (last - lo52) / (hi52 - lo52) * 100 : null;
    var html = '<div class="tvc-an-head"><span class="ov-eyebrow">PHÂN TÍCH KỸ THUẬT</span>' +
      '<span class="tvc-verdict ' + tone + '">' + verdict + " · " + score + "/" + maxScore + "</span></div>" +
      '<div class="tvc-an-grid">' +
      '<div class="tvc-an-card"><span>Xu hướng</span><b class="' + tone + '">' + verdict + '</b><small>' + score + "/" + maxScore + " tín hiệu tăng</small></div>" +
      '<div class="tvc-an-card"><span>RSI (14)</span><b class="' + (isNum(rsi) && rsi >= 70 ? "down" : isNum(rsi) && rsi <= 30 ? "up" : "") + '">' + (isNum(rsi) ? rsi.toFixed(1) : "–") + "</b><small>" + rsiLbl + "</small></div>" +
      '<div class="tvc-an-card"><span>MACD</span><b class="' + (isNum(macd) && isNum(sig) ? (macd >= sig ? "up" : "down") : "") + '">' + (isNum(macd) ? macd.toFixed(3) : "–") + "</b><small>" + macdLbl + "</small></div>" +
      '<div class="tvc-an-card"><span>ATR (14)</span><b>' + (atrPct === null ? "–" : atrPct.toFixed(2) + "%") + "</b><small>biến động / giá</small></div>" +
      '<div class="tvc-an-card"><span>Hỗ trợ 20 phiên</span><b>' + (isFinite(lo20) ? fmtPrice(lo20) : "–") + "</b><small>đáy gần nhất</small></div>" +
      '<div class="tvc-an-card"><span>Kháng cự 20 phiên</span><b>' + (isFinite(hi20) ? fmtPrice(hi20) : "–") + "</b><small>đỉnh gần nhất</small></div>" +
      '<div class="tvc-an-card"><span>Pivot</span><b>' + (pivot === null ? "–" : fmtPrice(pivot)) + "</b><small>R1 " + (r1 === null ? "–" : fmtPrice(r1)) + " · S1 " + (s1 === null ? "–" : fmtPrice(s1)) + "</small></div>" +
      '<div class="tvc-an-card"><span>KL so TB20</span><b>' + (isNum(d.v[i]) && avgVol ? (d.v[i] / avgVol).toFixed(2) + "×" : "–") + "</b><small>" + (pos52 === null ? "–" : "vị trí 52T " + pos52.toFixed(0) + "%") + "</small></div>" +
      "</div>" +
      '<div class="tvc-an-note">Tín hiệu tham khảo từ dữ liệu đang xem; không phải khuyến nghị đầu tư.</div>';
    this.analysisEl.innerHTML = html;
  };

  TVChart.prototype.setInterval = function (k) {
    if (!ALLOWED[k] || k === this.interval) return;
    this.interval = k;
    if (ALLOWED[k].indexOf(this.range) < 0) this.range = DEFAULT_RANGE[k] || ALLOWED[k][0];
    this._savePrefs();
    this._syncToolbar();
    this.load();
  };

  TVChart.prototype.setRange = function (k) {
    if (!k || k === this.range) return;
    if (ALLOWED[this.interval].indexOf(k) < 0) return;
    this.range = k;
    this._savePrefs();
    this._syncToolbar();
    this.load();
  };

  TVChart.prototype.cycleType = function () {
    var i = 0;
    for (var j = 0; j < TYPES.length; j++) if (TYPES[j].k === this.type) i = j;
    this.type = TYPES[(i + 1) % TYPES.length].k;
    this._savePrefs();
    this._syncToolbar();
    this.draw();
  };

  TVChart.prototype._savePrefs = function () {
    savePrefs({ interval: this.interval, range: this.range, type: this.type, ind: this.ind });
  };

  TVChart.prototype._syncToolbar = function () {
    var self = this;
    var ivs = this.host.querySelectorAll("[data-iv]");
    for (var i = 0; i < ivs.length; i++) {
      var on = ivs[i].dataset.iv === this.interval;
      ivs[i].classList.toggle("active", on);
    }
    var allowed = ALLOWED[this.interval] || [];
    var rgs = this.host.querySelectorAll("[data-rg]");
    for (var j = 0; j < rgs.length; j++) {
      var k = rgs[j].dataset.rg;
      var off = allowed.indexOf(k) < 0;
      rgs[j].classList.toggle("off", off);
      rgs[j].classList.toggle("active", !off && k === this.range);
      rgs[j].disabled = off;
    }
    var tBtn = q(".tvc-type", this.host);
    for (var t = 0; t < TYPES.length; t++) if (TYPES[t].k === this.type) tBtn.textContent = TYPES[t].l;
    var nInd = 0;
    for (var key in this.ind) if (this.ind[key]) nInd++;
    var indBtn = this.host.querySelector('[data-tvc="ind"]');
    if (indBtn) indBtn.textContent = "Chỉ báo" + (nInd ? " · " + nInd : "");
  };

  TVChart.prototype._syncLegend = function (idx) {
    if (!this.data) return;
    var d = this.data;
    var n = d.c.length;
    idx = clamp(idx || n - 1, 0, n - 1);
    var o = d.o[idx], h = d.h[idx], l = d.l[idx], c = d.c[idx], v = d.v[idx];
    var prev = idx > 0 ? d.c[idx - 1] : null;
    var chg = isNum(prev) && isNum(c) && prev !== 0 ? c / prev - 1 : null;
    var up = isNum(c) && isNum(o) ? c >= o : true;
    var cls = chg === null ? "" : chg >= 0 ? "up" : "down";
    var ind = d.ind || {};
    var parts = [];
    parts.push('<span class="tvc-l-sym">' + esc(d.symbol) + "</span>");
    parts.push('<span class="tvc-l-tf">' + esc(this.intervalLabel(d.interval)) + "</span>");
    parts.push('<span class="tvc-l-src">SSI</span>');
    if (this.type === "line" || this.type === "area") {
      parts.push('<span class="tvc-l-ohlc">C <b class="' + (up ? "up" : "down") + '">' + fmtPrice(c) + "</b></span>");
    } else {
      parts.push('<span class="tvc-l-ohlc">O <b>' + fmtPrice(o) + "</b> H <b>" + fmtPrice(h) +
        "</b> L <b>" + fmtPrice(l) + "</b> C <b class=\"" + (up ? "up" : "down") + '">' + fmtPrice(c) + "</b></span>");
    }
    if (chg !== null) parts.push('<span class="tvc-l-chg ' + cls + '">' + (chg >= 0 ? "+" : "") + (chg * 100).toFixed(2) + "%</span>");
    if (isNum(v)) parts.push('<span class="tvc-l-vol">KL ' + fmtVol(v) + "</span>");
    var over = [];
    if (this.ind.ma20) over.push(["MA20", ind.ma20 && ind.ma20[idx], "#ff9800"]);
    if (this.ind.ma50) over.push(["MA50", ind.ma50 && ind.ma50[idx], "#2962ff"]);
    if (this.ind.ma200) over.push(["MA200", ind.ma200 && ind.ma200[idx], "#b06bd6"]);
    if (this.ind.ema9) over.push(["EMA9", ind.ema9 && ind.ema9[idx], "#26a69a"]);
    if (this.ind.ema21) over.push(["EMA21", ind.ema21 && ind.ema21[idx], "#f0b429"]);
    if (over.length) {
      parts.push('<span class="tvc-l-ind">' + over.map(function (x) {
        return '<i style="background:' + x[2] + '"></i>' + x[0] + " " + fmtPrice(x[1]);
      }).join(" ") + "</span>");
    }
    var cmpRel = this._cmpRelative(idx);
    if (this.compareSymbol && cmpRel !== null) {
      parts.push('<span class="tvc-l-cmp"><i style="background:#26c6da"></i>' + esc(this.compareSymbol) +
        " " + (cmpRel >= 0 ? "+" : "") + (cmpRel * 100).toFixed(2) + "%</span>");
    }
    var key = idx + "|" + this.type + "|" + JSON.stringify(this.ind) + "|" + this.compareSymbol;
    if (key === this.legendKey) return;
    this.legendKey = key;
    this.legend.innerHTML = parts.join("");
  };

  TVChart.prototype.intervalLabel = function (k) {
    return INTERVAL_LABEL[k] || k;
  };

  TVChart.prototype.resize = function () {
    if (!this.wrap) return;
    var r = this.wrap.getBoundingClientRect();
    var W = Math.max(280, Math.round(r.width));
    var H = Math.max(220, Math.round(r.height));
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    this.W = W;
    this.H = H;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    this.canvas.style.width = "100%";
    this.canvas.style.height = "100%";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  };

  TVChart.prototype.toggleFullscreen = function () {
    var on = this.host.classList.toggle("tvc-fullscreen");
    document.body.classList.toggle("tvc-lock", on);
    var btn = this.host.querySelector('[data-tvc="full"]');
    if (btn) btn.textContent = on ? "⤡" : "⛶";
    var self = this;
    setTimeout(function () {
      if (!on) self._setWrapHeight();
      self.resize();
      self.draw();
    }, 30);
  };

  TVChart.prototype._layout = function () {
    if (!this.W || !this.H) return null;
    var axisW = 62, left = 38, top = 8, timeH = 22, gap = 4;
    var volH = this.ind.vol ? 52 : 0;
    var rsiH = this.ind.rsi ? 84 : 0;
    var macdH = this.ind.macd ? 92 : 0;
    var panes = 1 + (volH ? 1 : 0) + (rsiH ? 1 : 0) + (macdH ? 1 : 0);
    var avail = this.H - top - timeH - gap * (panes - 1);
    var priceH = avail - volH - rsiH - macdH;
    if (priceH < 120) priceH = 120;
    var x = left, w = this.W - left - axisW;
    var p = { x: x, y: top, w: w, h: priceH };
    var y = top + priceH + gap;
    var out = { price: p, vol: null, rsi: null, macd: null, time: { x: x, y: this.H - timeH, w: w, h: timeH }, axisW: axisW };
    if (volH) { out.vol = { x: x, y: y, w: w, h: volH }; y += volH + gap; }
    if (rsiH) { out.rsi = { x: x, y: y, w: w, h: rsiH }; y += rsiH + gap; }
    if (macdH) { out.macd = { x: x, y: y, w: w, h: macdH }; }
    return out;
  };

  TVChart.prototype._xOf = function (i, p) {
    var n = this.view.b - this.view.a;
    return p.x + ((i - this.view.a) / (n || 1)) * p.w;
  };

  TVChart.prototype._idxAt = function (x, p) {
    return clamp(Math.round(this.view.a + ((x - p.x) / p.w) * (this.view.b - this.view.a)), 0, this.data.c.length - 1);
  };

  TVChart.prototype._priceRange = function (p, i0, i1) {
    var d = this.data, lo = Infinity, hi = -Infinity;
    var line = this.type === "line" || this.type === "area";
    for (var i = i0; i <= i1; i++) {
      if (line) {
        if (isNum(d.c[i])) { if (d.c[i] < lo) lo = d.c[i]; if (d.c[i] > hi) hi = d.c[i]; }
      } else {
        if (isNum(d.h[i])) { if (d.h[i] < lo) lo = d.h[i]; if (d.h[i] > hi) hi = d.h[i]; }
        if (isNum(d.l[i])) { if (d.l[i] < lo) lo = d.l[i]; if (d.l[i] > hi) hi = d.l[i]; }
      }
      var arrs = [];
      if (this.ind.ma20) arrs.push(d.ind.ma20);
      if (this.ind.ma50) arrs.push(d.ind.ma50);
      if (this.ind.ma200) arrs.push(d.ind.ma200);
      if (this.ind.ema9) arrs.push(d.ind.ema9);
      if (this.ind.ema21) arrs.push(d.ind.ema21);
      if (this.ind.bb) { arrs.push(d.ind.bb_up); arrs.push(d.ind.bb_lo); }
      for (var a = 0; a < arrs.length; a++) {
        var v = arrs[a] && arrs[a][i];
        if (isNum(v)) { if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      if (this.cmpMapped && isNum(this.cmpMapped[i])) {
        if (this.cmpMapped[i] < lo) lo = this.cmpMapped[i];
        if (this.cmpMapped[i] > hi) hi = this.cmpMapped[i];
      }
    }
    if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
    if (lo === hi) { var e = Math.abs(lo) * 0.02 || 1; lo -= e; hi += e; }
    var pad = (hi - lo) * 0.06;
    return { lo: lo - pad, hi: hi + pad };
  };

  TVChart.prototype._yOf = function (v, range, p) {
    if (!isNum(v) || !range) return null;
    return p.y + (1 - (v - range.lo) / (range.hi - range.lo || 1)) * p.h;
  };

  TVChart.prototype._line = function (arr, range, p, color, width, dash) {
    var ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(p.x, p.y, p.w, p.h);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1.2;
    ctx.setLineDash(dash || []);
    var started = false;
    var n = this.data.c.length;
    var i0 = Math.max(0, Math.floor(this.view.a) - 1);
    var i1 = Math.min(n - 1, Math.ceil(this.view.b) + 1);
    for (var i = i0; i <= i1; i++) {
      var v = arr && arr[i];
      if (!isNum(v)) { started = false; continue; }
      var x = this._xOf(i, p);
      var y = this._yOf(v, range, p);
      if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
    }
    if (started) ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  };

  TVChart.prototype._timeTicks = function () {
    var n = this.data.c.length;
    var count = Math.max(3, Math.min(8, Math.floor(this.W / 115)));
    var out = [];
    for (var k = 0; k <= count; k++) {
      var idx = Math.round(this.view.a + ((this.view.b - this.view.a) * k) / count);
      idx = clamp(idx, 0, n - 1);
      if (out.length && out[out.length - 1] === idx) continue;
      out.push(idx);
    }
    return out;
  };

  TVChart.prototype._drawGrid = function (L) {
    var ctx = this.ctx;
    var p = L.price;
    ctx.save();
    ctx.strokeStyle = GRID;
    ctx.lineWidth = 1;
    var ticks = this._timeTicks();
    for (var i = 0; i < ticks.length; i++) {
      var x = this._xOf(ticks[i], p);
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, p.y);
      ctx.lineTo(Math.round(x) + 0.5, L.time.y);
      ctx.stroke();
    }
    ctx.restore();
  };

  TVChart.prototype._drawPrice = function (L, range, i0, i1) {
    var ctx = this.ctx, p = L.price, d = this.data;
    var y0 = this._yOf(range.lo, range, p);
    var y1 = this._yOf(range.hi, range, p);
    var tk = niceTicks(range.lo, range.hi, 5);
    var scale = tk;
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    ctx.restore();

    ctx.save();
    ctx.font = MONO; ctx.textAlign = "right"; ctx.textBaseline = "middle";
    for (var t = 0; t < tk.ticks.length; t++) {
      var y = this._yOf(tk.ticks[t], scale, p);
      if (y === null) continue;
      ctx.strokeStyle = GRID; ctx.beginPath();
      ctx.moveTo(p.x, Math.round(y) + 0.5); ctx.lineTo(p.x + p.w, Math.round(y) + 0.5); ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    var band = p.w / (this.view.b - this.view.a || 1);
    if (this.type === "candles" || this.type === "bars") {
      var cw = Math.max(1, Math.min(16, band * 0.68));
      for (var i = i0; i <= i1; i++) {
        var o = d.o[i], h = d.h[i], l = d.l[i], c = d.c[i];
        if (!isNum(o) || !isNum(h) || !isNum(l) || !isNum(c)) continue;
        var x = this._xOf(i, p);
        if (x < p.x - 2 || x > p.x + p.w + 2) continue;
        var up = c >= o;
        var col = up ? UP : DOWN;
        var yo = this._yOf(o, scale, p), yc = this._yOf(c, scale, p);
        var yh = this._yOf(h, scale, p), yl = this._yOf(l, scale, p);
        ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
        if (band < 1.4) {
          ctx.beginPath(); ctx.moveTo(x, yh); ctx.lineTo(x, yl); ctx.stroke();
        } else if (this.type === "bars") {
          ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yh); ctx.lineTo(Math.round(x) + 0.5, yl); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(Math.round(x) - 3.5, yo); ctx.lineTo(Math.round(x) + 0.5, yo); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yc); ctx.lineTo(Math.round(x) + 3.5, yc); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yh); ctx.lineTo(Math.round(x) + 0.5, yl); ctx.stroke();
          var top = Math.min(yo, yc);
          var bh = Math.max(1, Math.abs(yc - yo));
          ctx.fillRect(Math.round(x - cw / 2), Math.round(top), Math.round(cw), Math.round(bh));
        }
      }
    } else {
      var pts = [];
      for (var k = i0; k <= i1; k++) {
        if (isNum(d.c[k])) pts.push([this._xOf(k, p), this._yOf(d.c[k], scale, p)]);
      }
      if (pts.length) {
        if (this.type === "area") {
          var grad = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
          grad.addColorStop(0, "rgba(41,98,255,.28)");
          grad.addColorStop(1, "rgba(41,98,255,.01)");
          ctx.beginPath();
          ctx.moveTo(pts[0][0], p.y + p.h);
          for (var a = 0; a < pts.length; a++) ctx.lineTo(pts[a][0], pts[a][1]);
          ctx.lineTo(pts[pts.length - 1][0], p.y + p.h);
          ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
        }
        ctx.beginPath();
        for (var b = 0; b < pts.length; b++) {
          if (b === 0) ctx.moveTo(pts[b][0], pts[b][1]); else ctx.lineTo(pts[b][0], pts[b][1]);
        }
        ctx.strokeStyle = BLUE; ctx.lineWidth = 1.7; ctx.stroke();
      }
    }

    if (this.ind.bb) {
      var upPts = [], loPts = [];
      for (var q = i0; q <= i1; q++) {
        if (isNum(d.ind.bb_up[q]) && isNum(d.ind.bb_lo[q])) {
          upPts.push([this._xOf(q, p), this._yOf(d.ind.bb_up[q], scale, p)]);
          loPts.push([this._xOf(q, p), this._yOf(d.ind.bb_lo[q], scale, p)]);
        }
      }
      if (upPts.length > 1) {
        ctx.beginPath();
        ctx.moveTo(upPts[0][0], upPts[0][1]);
        for (var u = 1; u < upPts.length; u++) ctx.lineTo(upPts[u][0], upPts[u][1]);
        for (var v = loPts.length - 1; v >= 0; v--) ctx.lineTo(loPts[v][0], loPts[v][1]);
        ctx.closePath(); ctx.fillStyle = "rgba(100,181,246,.055)"; ctx.fill();
      }
      this._line(d.ind.bb_up, scale, p, "rgba(100,181,246,.75)", 1);
      this._line(d.ind.bb_lo, scale, p, "rgba(100,181,246,.75)", 1);
      this._line(d.ind.bb_mid, scale, p, "rgba(176,107,214,.8)", 1, [3, 2]);
    }
    if (this.ind.ma20) this._line(d.ind.ma20, scale, p, "#ff9800", 1.2);
    if (this.ind.ma50) this._line(d.ind.ma50, scale, p, "#2962ff", 1.2);
    if (this.ind.ma200) this._line(d.ind.ma200, scale, p, "#b06bd6", 1.2);
    if (this.ind.ema9) this._line(d.ind.ema9, scale, p, "#26a69a", 1.1, [4, 3]);
    if (this.ind.ema21) this._line(d.ind.ema21, scale, p, "#f0b429", 1.1, [4, 3]);
    if (this.cmpMapped && this.compareSymbol) {
      this._line(this.cmpMapped, scale, p, CYAN, 1.35, [4, 3]);
    }

    var last = d.c.length - 1;
    if (isNum(d.c[last])) {
      var ly = this._yOf(d.c[last], scale, p);
      if (ly >= p.y && ly <= p.y + p.h) {
        ctx.strokeStyle = "rgba(180,185,200,.55)";
        ctx.setLineDash([4, 3]); ctx.beginPath();
        ctx.moveTo(p.x, Math.round(ly) + 0.5); ctx.lineTo(p.x + p.w, Math.round(ly) + 0.5); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
    return scale;
  };

  TVChart.prototype._drawLastTag = function (L, scale) {
    var p = L.price, d = this.data;
    var last = d.c.length - 1;
    if (!isNum(d.c[last])) return;
    var ly = this._yOf(d.c[last], scale, p);
    if (ly < p.y || ly > p.y + p.h) return;
    var upLast = last > 0 ? d.c[last] >= d.c[last - 1] : true;
    this._tag(p.x + p.w, ly, d.c[last], upLast ? UP : DOWN, L.axisW);
  };

  TVChart.prototype._tag = function (x, y, value, color, width) {
    var ctx = this.ctx;
    var h = 18;
    var top = clamp(y - h / 2, 4, this.H - h - 4);
    ctx.fillStyle = color;
    ctx.fillRect(x, top, width || 62, h);
    ctx.fillStyle = "#fff";
    ctx.font = MONO;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(fmtPrice(value), x + 5, top + h / 2 + 0.5);
  };

  TVChart.prototype._drawTimeAxis = function (L) {
    var ctx = this.ctx;
    var ticks = this._timeTicks();
    ctx.save();
    ctx.font = MONO;
    ctx.fillStyle = AXIS;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    var lastX = -999;
    var left = L.price.x + 2;
    var right = L.price.x + L.price.w - 2;
    for (var i = 0; i < ticks.length; i++) {
      var idx = ticks[i];
      var x = this._xOf(idx, L.price);
      var txt = timeText(this.data, idx, i ? ticks[i - 1] : null);
      var w = ctx.measureText(txt).width;
      if (w > right - left) continue;
      var tx = x;
      if (tx - w / 2 < left) tx = left + w / 2;
      if (tx + w / 2 > right) tx = right - w / 2;
      if (tx - w / 2 < lastX + 7) continue;
      ctx.fillText(txt, tx, L.time.y + 5);
      lastX = tx + w / 2;
    }
    ctx.strokeStyle = GRID_STRONG;
    ctx.beginPath(); ctx.moveTo(L.price.x, L.time.y + 0.5); ctx.lineTo(L.price.x + L.time.w, L.time.y + 0.5); ctx.stroke();
    ctx.restore();
  };

  TVChart.prototype._drawAxes = function (L, scale) {
    var ctx = this.ctx;
    var p = L.price;
    var axisX = p.x + p.w;
    var tk = niceTicks(scale.lo, scale.hi, 5);
    ctx.save();
    ctx.font = MONO;
    ctx.fillStyle = AXIS;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (var i = 0; i < tk.ticks.length; i++) {
      var y = this._yOf(tk.ticks[i], scale, p);
      if (y === null || y < p.y + 6 || y > p.y + p.h - 4) continue;
      ctx.fillText(fmtPrice(tk.ticks[i]), axisX + 5, y);
    }
    ctx.strokeStyle = GRID_STRONG;
    ctx.beginPath(); ctx.moveTo(axisX + 0.5, p.y); ctx.lineTo(axisX + 0.5, L.time.y); ctx.stroke();
    ctx.restore();
    this._drawTimeAxis(L);
  };

  TVChart.prototype._drawVolume = function (L, i0, i1) {
    var p = L.vol;
    if (!p) return;
    var ctx = this.ctx, d = this.data;
    var max = 0;
    for (var i = i0; i <= i1; i++) if (isNum(d.v[i]) && d.v[i] > max) max = d.v[i];
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    var band = p.w / (this.view.b - this.view.a || 1);
    var bw = Math.max(1, Math.min(14, band * 0.7));
    for (var k = i0; k <= i1; k++) {
      var v = d.v[k];
      if (!isNum(v) || !max) continue;
      var x = this._xOf(k, p);
      var h = (v / max) * (p.h - 2);
      ctx.fillStyle = d.c[k] >= d.o[k] ? "rgba(38,166,154,.55)" : "rgba(239,83,80,.55)";
      ctx.fillRect(Math.round(x - bw / 2), Math.round(p.y + p.h - h), Math.round(bw), Math.round(h));
    }
    ctx.restore();
    ctx.font = FONT; ctx.fillStyle = AXIS; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText("KL", p.x + 4, p.y + 3);
    ctx.textAlign = "right";
    ctx.fillText(fmtVol(max), p.x + p.w, p.y + 3);
  };

  TVChart.prototype._drawRSI = function (L, i0, i1) {
    var p = L.rsi;
    if (!p) return;
    var ctx = this.ctx, d = this.data;
    if (!d.ind || !d.ind.rsi || !d.ind.rsi.length) return;
    var range = { lo: 0, hi: 100 };
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    ctx.strokeStyle = GRID;
    [30, 50, 70].forEach(function (v) {
      var y = p.y + (1 - v / 100) * p.h;
      ctx.setLineDash(v === 50 ? [2, 3] : [4, 3]);
      ctx.beginPath(); ctx.moveTo(p.x, y); ctx.lineTo(p.x + p.w, y); ctx.stroke();
    });
    ctx.setLineDash([]);
    this._line(d.ind.rsi, range, p, VIOLET, 1.35);
    ctx.restore();
    ctx.font = FONT; ctx.fillStyle = AXIS; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText("RSI 14", p.x + 4, p.y + 3);
    var hv = this.hover ? d.ind.rsi[this.hover.i] : d.ind.rsi[d.c.length - 1];
    ctx.textAlign = "right";
    ctx.fillText(isNum(hv) ? hv.toFixed(1) : "–", p.x + p.w, p.y + 3);
  };

  TVChart.prototype._drawMACD = function (L, i0, i1) {
    var p = L.macd;
    if (!p) return;
    var ctx = this.ctx, d = this.data;
    if (!d.ind || !d.ind.macd || !d.ind.macd.length) return;
    var max = 0;
    for (var i = i0; i <= i1; i++) {
      var vals = [d.ind.macd[i], d.ind.signal[i], d.ind.hist[i]];
      for (var j = 0; j < 3; j++) {
        if (isNum(vals[j])) max = Math.max(max, Math.abs(vals[j]));
      }
    }
    if (!max) max = 1;
    max *= 1.12;
    var range = { lo: -max, hi: max };
    ctx.save();
    ctx.beginPath(); ctx.rect(p.x, p.y, p.w, p.h); ctx.clip();
    var zero = this._yOf(0, range, p);
    ctx.strokeStyle = GRID; ctx.beginPath(); ctx.moveTo(p.x, zero); ctx.lineTo(p.x + p.w, zero); ctx.stroke();
    var band = p.w / (this.view.b - this.view.a || 1);
    var bw = Math.max(1, Math.min(12, band * 0.55));
    for (var k = i0; k <= i1; k++) {
      var h = d.ind.hist[k];
      if (!isNum(h)) continue;
      var y = this._yOf(h, range, p);
      var x = this._xOf(k, p);
      ctx.fillStyle = h >= 0 ? "rgba(38,166,154,.55)" : "rgba(239,83,80,.55)";
      ctx.fillRect(Math.round(x - bw / 2), Math.min(y, zero), Math.round(bw), Math.max(1, Math.abs(zero - y)));
    }
    this._line(d.ind.macd, range, p, "#2962ff", 1.25);
    this._line(d.ind.signal, range, p, "#ff9800", 1.15);
    ctx.restore();
    ctx.font = FONT; ctx.fillStyle = AXIS; ctx.textAlign = "left"; ctx.textBaseline = "top";
    ctx.fillText("MACD 12,26,9", p.x + 4, p.y + 3);
    var iv = this.hover ? this.hover.i : d.c.length - 1;
    ctx.textAlign = "right";
    var ht = d.ind.hist[iv];
    ctx.fillText(isNum(ht) ? ht.toFixed(3) : "–", p.x + p.w, p.y + 3);
  };

  TVChart.prototype._drawCrosshair = function (L) {
    if (!this.hover || !this.data) return;
    var ctx = this.ctx;
    var i = this.hover.i;
    var x = this._xOf(i, L.price);
    if (x < L.price.x || x > L.price.x + L.price.w) return;
    var hover = this.hover;
    var p = hover.pane === "vol" ? L.vol : hover.pane === "rsi" ? L.rsi : hover.pane === "macd" ? L.macd : L.price;
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = LIGHT ? "rgba(106,109,120,.55)" : "rgba(180,185,200,.45)";
    ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, L.price.y); ctx.lineTo(Math.round(x) + 0.5, L.time.y); ctx.stroke();
    if (p && hover.y >= p.y && hover.y <= p.y + p.h) {
      ctx.beginPath(); ctx.moveTo(p.x, Math.round(hover.y) + 0.5); ctx.lineTo(p.x + p.w, Math.round(hover.y) + 0.5); ctx.stroke();
    }
    ctx.setLineDash([]);
    var tag = timeText(this.data, i, i > 0 ? i - 1 : null);
    if (this.data.hm[i]) tag += " " + this.data.hm[i];
    ctx.font = MONO;
    var tw = ctx.measureText(tag).width + 12;
    var tx = clamp(x - tw / 2, 2, this.W - tw - 2);
    ctx.fillStyle = TAG_BG;
    ctx.fillRect(tx, L.time.y + 1, tw, 19);
    ctx.fillStyle = TAG_TEXT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(tag, tx + tw / 2, L.time.y + 10);
    if (p === L.price) {
      var rng = this._lastPriceRange;
      if (rng) {
        var val = rng.lo + (1 - (hover.y - p.y) / p.h) * (rng.hi - rng.lo);
        var tagw = 62;
        ctx.fillStyle = TAG_BG;
        ctx.fillRect(p.x + p.w, hover.y - 9, tagw, 18);
        ctx.fillStyle = TAG_TEXT; ctx.textAlign = "left";
        ctx.fillText(fmtPrice(val), p.x + p.w + 5, hover.y + 0.5);
      }
    }
    ctx.restore();
  };

  TVChart.prototype.draw = function () {
    if (!this.ctx || !this.W || !this.H) return;
    syncPalette();
    var ctx = this.ctx;
    ctx.clearRect(0, 0, this.W, this.H);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, this.W, this.H);

    if (!this.data || !this.data.c || !this.data.c.length) {
      ctx.font = FONT; ctx.fillStyle = AXIS; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(this.loading ? "Đang tải dữ liệu..." : (this.error || "Không có dữ liệu cho khung này"), this.W / 2, this.H / 2);
      return;
    }
    var L = this._layout();
    if (!L) return;
    var d = this.data;
    var n = d.c.length;
    var i0 = Math.max(0, Math.floor(this.view.a));
    var i1 = Math.min(n - 1, Math.ceil(this.view.b));
    if (i1 < i0) { i0 = 0; i1 = n - 1; }

    var range = this._priceRange(L.price, i0, i1);
    var tk = niceTicks(range.lo, range.hi, 5);
    range = { lo: tk.lo, hi: tk.hi };
    this._lastPriceRange = range;

    this._drawGrid(L);
    var scale = this._drawPrice(L, range, i0, i1);
    this._drawVolume(L, i0, i1);
    this._drawRSI(L, i0, i1);
    this._drawMACD(L, i0, i1);
    this._drawAxes(L, range);
    this._drawLastTag(L, range);

    var wm = d.symbol || this.symbol;
    ctx.save();
    ctx.font = '600 54px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = LIGHT ? "rgba(19,23,34,.045)" : "rgba(209,212,220,.045)";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(wm, L.price.x + L.price.w / 2, L.price.y + L.price.h / 2);
    ctx.restore();

    this._drawDrawings(L, range);
    this._drawCrosshair(L);

    var iv = d.interval || this.interval;
    var status = d.symbol + " · " + this.intervalLabel(iv) + " · " + (RANGE_LABEL[this.range] || this.range) +
      " · " + d.c.length + " nến · " + (d.meta && d.meta.source ? d.meta.source : "SSI iBoard");
    if (d.fallback) status += " · SSI giới hạn khung, đang dùng " + this.intervalLabel(iv);
    if (this.compareSymbol) status += " · So sánh " + this.compareSymbol;
    if (this.cmpError) status += " · " + this.cmpError;
    this.statusEl.textContent = status;
  };

  TVChart.prototype.destroy = function () {
    if (this._abort) { try { this._abort.abort(); } catch (e) { /* ignore */ } }
    if (this._ro) { this._ro.disconnect(); this._ro = null; }
    global.removeEventListener("resize", this._onResize);
    global.removeEventListener("mousemove", this._onWinMove);
    global.removeEventListener("mouseup", this._onWinUp);
    document.body.classList.remove("tvc-lock");
    this.host.innerHTML = "";
    this.data = null;
  };

  global.TVChart = TVChart;
  global.TVChart.INTERVALS = INTERVALS;
  global.TVChart.RANGES = RANGES;
})(window);