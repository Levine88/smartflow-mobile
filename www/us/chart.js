/* SmartFlow - thư viện vẽ biểu đồ bằng canvas thuần (không phụ thuộc CDN) */
(function (global) {
  "use strict";

  var DPR = Math.max(1, Math.min(2, global.devicePixelRatio || 1));

function cssVar(name, fallback) {
  try {
    var v = global.getComputedStyle(document.documentElement).getPropertyValue(name);
    return (v && v.trim()) || fallback;
  } catch (e) { return fallback; }
}

function palette() {
  return {
    axis: cssVar("--chart-axis", "#787b86"),
    grid: cssVar("--chart-grid", "rgba(209,212,220,0.07)"),
    up: cssVar("--up", "#26a69a"),
    down: cssVar("--down", "#ef5350"),
    tooltipBg: cssVar("--tooltip-bg", "#1e222d"),
    tooltipBorder: cssVar("--tooltip-border", "#2a2e39"),
    tooltipText: cssVar("--tooltip-text", "#d1d4dc"),
    tagBg: cssVar("--tag-bg", "#363a45"),
    tagText: cssVar("--tag-text", "#ffffff")
  };
}

  function niceTicks(min, max, count) {
    if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
    if (min === max) { max = min + (Math.abs(min) || 1) * 0.1; min = min - (Math.abs(min) || 1) * 0.1; }
    var span = max - min;
    var step0 = span / Math.max(2, count);
    var mag = Math.pow(10, Math.floor(Math.log10(step0)));
    var norm = step0 / mag;
    var step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    step *= mag;
    var lo = Math.floor(min / step) * step;
    var hi = Math.ceil(max / step) * step;
    var ticks = [];
    for (var v = lo; v <= hi + step * 0.5; v += step) ticks.push(v);
    return { ticks: ticks, lo: lo, hi: hi, step: step };
  }

  function fmtCompact(v) {
    if (v === null || v === undefined || !isFinite(v)) return "-";
    var a = Math.abs(v);
    if (a >= 1e12) return (v / 1e12).toFixed(2) + "T";
    if (a >= 1e9) return (v / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return (v / 1e3).toFixed(1) + "K";
    if (a >= 100) return v.toFixed(0);
    if (a >= 1) return v.toFixed(2);
    return v.toFixed(3);
  }

  function Chart(canvas, cfg) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.cfg = cfg || {};
    this.hoverIdx = null;
    this.W = 0; this.H = 0;
    var self = this;
    canvas.addEventListener("mousemove", function (e) { self._onMove(e); });
    canvas.addEventListener("mouseleave", function () { self.hoverIdx = null; self.draw(); });
    canvas.addEventListener("touchmove", function (e) {
      if (e.touches && e.touches[0]) { self._onMove(e.touches[0]); e.preventDefault(); }
    }, { passive: false });
    this.resize();
  }

  Chart.prototype.setData = function (cfg) {
    for (var k in cfg) if (Object.prototype.hasOwnProperty.call(cfg, k)) this.cfg[k] = cfg[k];
    this.hoverIdx = null;
    this.resize();
  };

  Chart.prototype.resize = function () {
    var c = this.cfg.height || 260;
    this.canvas.style.height = c + "px";
    this.canvas.style.width = "100%";
    var r = this.canvas.getBoundingClientRect();
    this.W = Math.max(240, Math.round(r.width));
    this.H = c;
    this.canvas.width = Math.round(this.W * DPR);
    this.canvas.height = Math.round(this.H * DPR);
    this.ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    this.draw();
  };

  Chart.prototype._layout = function () {
    var padL = 14;
    var padR = 58;
    var padT = 14, padB = 22;
    var volH = this.cfg.volume ? 48 : 0;
    var plot = { x: padL, y: padT, w: this.W - padL - padR, h: this.H - padT - padB - volH - (volH ? 8 : 0) };
    var vol = volH ? { x: padL, y: plot.y + plot.h + 8, w: plot.w, h: volH } : null;
    return { plot: plot, vol: vol };
  };

  Chart.prototype._range = function (series) {
    var lo = Infinity, hi = -Infinity, n = 0;
    for (var s = 0; s < series.length; s++) {
      var d = series[s].data || [];
      for (var i = 0; i < d.length; i++) {
        var v = d[i];
        if (v === null || v === undefined || !isFinite(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        n++;
      }
    }
    if (!n) return { lo: 0, hi: 1 };
    var pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.02 || 1;
    return { lo: lo - pad, hi: hi + pad };
  };

  Chart.prototype._xAt = function (i, n, plot) {
    if (n <= 1) return plot.x + plot.w / 2;
    return plot.x + (i / (n - 1)) * plot.w;
  };

  Chart.prototype._xBand = function (i, n, plot) {
    if (n <= 0) return plot.x + plot.w / 2;
    return plot.x + ((i + 0.5) / n) * plot.w;
  };

  Chart.prototype._yAt = function (v, rng, plot) {
    if (v === null || v === undefined || !isFinite(v)) return null;
    return plot.y + (1 - (v - rng.lo) / (rng.hi - rng.lo || 1)) * plot.h;
  };

  Chart.prototype.draw = function () {
    var ctx = this.ctx, cfg = this.cfg;
    var P = palette();
    ctx.clearRect(0, 0, this.W, this.H);
    var L = this._layout(), plot = L.plot, vol = L.vol;
    var series = cfg.series || [];
    var bars = cfg.bars || [];
    var band = bars.length > 0;
    var n = (cfg.labels || []).length;
    for (var s = 0; s < series.length; s++) n = Math.max(n, (series[s].data || []).length);
    for (var sb = 0; sb < bars.length; sb++) n = Math.max(n, (bars[sb].data || []).length);
    if (!n) {
      ctx.fillStyle = P.axis;
      ctx.font = '500 13px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("Chưa có dữ liệu", this.W / 2, this.H / 2);
      return;
    }

    var rsrc = series.slice();
    for (var rb = 0; rb < bars.length; rb++) rsrc.push({ data: bars[rb].data });
    if (cfg.candles) rsrc = rsrc.concat([{ data: cfg.candles.high }, { data: cfg.candles.low }]);
    var rng = cfg.yRange || this._range(rsrc);
    if (bars.length) {
      rng = { lo: Math.min(rng.lo, 0), hi: Math.max(rng.hi, 0) };
    }
    var tk = niceTicks(rng.lo, rng.hi, 5);
    rng = { lo: tk.lo, hi: tk.hi };

    // Lưới ngang + nhãn trục Y
    ctx.font = '500 11px "Cascadia Mono", ui-monospace, Consolas, monospace';
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (var t = 0; t < tk.ticks.length; t++) {
      var y = this._yAt(tk.ticks[t], rng, plot);
      if (y === null) continue;
      ctx.strokeStyle = P.grid;
      ctx.beginPath(); ctx.moveTo(plot.x, y); ctx.lineTo(plot.x + plot.w, y); ctx.stroke();
      ctx.fillStyle = P.axis;
      ctx.fillText(cfg.yFormat ? cfg.yFormat(tk.ticks[t]) : fmtCompact(tk.ticks[t]), plot.x + plot.w + 7, y);
    }

    // Nhãn trục X
    var labels = cfg.labels || [];
    if (labels.length) {
      var steps = cfg.allLabels ? labels.length : Math.min(6, labels.length);
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = P.axis;
      for (var k = 0; k < steps; k++) {
        var idx = Math.round((k / (steps - 1 || 1)) * (labels.length - 1));
        ctx.fillText(labels[idx], band ? this._xBand(idx, labels.length, plot) : this._xAt(idx, labels.length, plot), plot.y + plot.h + 6);
      }
    }

    // Vùng đáy (baseline) cho chỉ báo dạng dao động
    if (cfg.zeroLine && rng.lo < 0 && rng.hi > 0) {
      var zy = this._yAt(0, rng, plot);
      ctx.strokeStyle = P.grid;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(plot.x, zy); ctx.lineTo(plot.x + plot.w, zy); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Thanh khối lượng
    if (vol && cfg.volume) {
      var vmax = 0, vd = cfg.volume;
      for (var i2 = 0; i2 < vd.length; i2++) if (vd[i2] && vd[i2] > vmax) vmax = vd[i2];
      var bw = Math.max(1, plot.w / vd.length * 0.7);
      for (var j = 0; j < vd.length; j++) {
        if (!vd[j]) continue;
        var bh = (vd[j] / (vmax || 1)) * vol.h;
        var x = this._xAt(j, vd.length, vol);
        ctx.fillStyle = P.axis;
        ctx.fillRect(x - bw / 2, vol.y + vol.h - bh, bw, bh);
      }
      ctx.strokeStyle = P.grid;
      ctx.beginPath(); ctx.moveTo(vol.x, vol.y + vol.h); ctx.lineTo(vol.x + vol.w, vol.y + vol.h); ctx.stroke();
    }

    // Các chuỗi dữ liệu
    ctx.save();
    ctx.beginPath();
    ctx.rect(plot.x, plot.y, plot.w, plot.h);
    ctx.clip();

    // Cột nhóm (so sánh nhiều chỉ tiêu qua các kỳ)
    if (bars.length) {
      var slot = plot.w / n;
      var groupW = slot * 0.74;
      var barW = Math.max(1, groupW / bars.length - (bars.length > 1 ? 1 : 0));
      var y0 = this._yAt(0, rng, plot);
      for (var bi = 0; bi < bars.length; bi++) {
        var bd = bars[bi].data || [];
        ctx.fillStyle = bars[bi].color || "#2962ff";
        for (var ii = 0; ii < n; ii++) {
          var bv = bd[ii];
          if (bv === null || bv === undefined || !isFinite(bv)) continue;
          var byv = this._yAt(bv, rng, plot);
          if (byv === null) continue;
          var bx = plot.x + ii * slot + (slot - groupW) / 2 + bi * (groupW / bars.length);
          var btop = Math.min(y0, byv);
          var bhgt = Math.max(1, Math.abs(byv - y0));
          ctx.fillRect(Math.round(bx), Math.round(btop), Math.round(barW), Math.round(bhgt));
        }
      }
    }

    // Nến kiểu TradingView
    if (cfg.candles) {
      var cd = cfg.candles;
      var nBar = Math.max(1, labels.length);
      var cw = Math.max(1, (plot.w / nBar) * 0.68);
      var UP = cfg.upColor || P.up;
      var DN = cfg.downColor || P.down;
      for (var ci = 0; ci < nBar; ci++) {
        var o = cd.open[ci], hh = cd.high[ci], ll = cd.low[ci], cc = cd.close[ci];
        if (o === null || hh === null || ll === null || cc === null ||
            o === undefined || hh === undefined || ll === undefined || cc === undefined) continue;
        var cx = Math.round(this._xAt(ci, nBar, plot)) + 0.5;
        var yh = this._yAt(hh, rng, plot), yl = this._yAt(ll, rng, plot);
        var yo = this._yAt(o, rng, plot), yc = this._yAt(cc, rng, plot);
        if (yh === null || yl === null || yo === null || yc === null) continue;
        var up = cc >= o;
        ctx.strokeStyle = up ? UP : DN;
        ctx.fillStyle = up ? UP : DN;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, yh);
        ctx.lineTo(cx, yl);
        ctx.stroke();
        var bodyTop = Math.min(yo, yc);
        var bodyH = Math.max(1, Math.abs(yc - yo));
        var bodyW = Math.max(1, Math.round(cw));
        ctx.fillRect(Math.round(cx - bodyW / 2), Math.round(bodyTop), bodyW, Math.round(bodyH));
      }
    }

    for (var si = 0; si < series.length; si++) {
      var s2 = series[si];
      var d = s2.data || [];
      var color = s2.color || "#2962ff";
      if (s2.fill) {
        var grad = ctx.createLinearGradient(0, plot.y, 0, plot.y + plot.h);
        grad.addColorStop(0, color + "55");
        grad.addColorStop(1, color + "00");
        ctx.beginPath();
        var started = false;
        for (var a = 0; a < d.length; a++) {
          var ya = this._yAt(d[a], rng, plot);
          if (ya === null) continue;
          var xa = band ? this._xBand(a, d.length, plot) : this._xAt(a, d.length, plot);
          if (!started) { ctx.moveTo(xa, ya); started = true; } else ctx.lineTo(xa, ya);
        }
        if (started) {
          var lastX = band ? this._xBand(d.length - 1, d.length, plot) : this._xAt(d.length - 1, d.length, plot);
          var firstX = band ? this._xBand(0, d.length, plot) : this._xAt(0, d.length, plot);
          ctx.lineTo(lastX, plot.y + plot.h);
          ctx.lineTo(firstX, plot.y + plot.h);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }
      }
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = s2.width || 1.6;
      if (s2.dash) ctx.setLineDash(s2.dash); else ctx.setLineDash([]);
      var st = false;
      for (var b = 0; b < d.length; b++) {
        var yb = this._yAt(d[b], rng, plot);
        if (yb === null) { st = false; continue; }
        var xb = band ? this._xBand(b, d.length, plot) : this._xAt(b, d.length, plot);
        if (!st) { ctx.moveTo(xb, yb); st = true; } else ctx.lineTo(xb, yb);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();

    // Crosshair + tooltip
    if (this.hoverIdx !== null && labels.length) {
      var hi2 = Math.max(0, Math.min(labels.length - 1, this.hoverIdx));
      var hx = band ? this._xBand(hi2, labels.length, plot) : this._xAt(hi2, labels.length, plot);
      ctx.strokeStyle = P.axis;
      ctx.beginPath(); ctx.moveTo(hx, plot.y); ctx.lineTo(hx, plot.y + plot.h); ctx.stroke();

      var fmtv = cfg.tipFormat || fmtCompact;
      var tip = [{ text: labels[hi2], color: P.axis }];
      if (cfg.candles) {
        var co = cfg.candles;
        var o2 = co.open[hi2], h2 = co.high[hi2], l2 = co.low[hi2], c2 = co.close[hi2];
        if (c2 !== null && c2 !== undefined) {
          var upC = c2 >= o2 ? P.up : P.down;
          tip.push({ text: "O " + fmtv(o2) + "   H " + fmtv(h2), color: upC });
          tip.push({ text: "L " + fmtv(l2) + "   C " + fmtv(c2), color: upC });
        }
      }
      for (var qb = 0; qb < bars.length; qb++) {
        var vb = (bars[qb].data || [])[hi2];
        if (vb === null || vb === undefined || !isFinite(vb)) continue;
        tip.push({ text: (bars[qb].name || "") + ": " + fmtv(vb), color: bars[qb].color || "#2962ff" });
      }
      for (var q = 0; q < series.length; q++) {
        var vv = (series[q].data || [])[hi2];
        if (vv === null || vv === undefined || !isFinite(vv)) continue;
        var label = (series[q].name || "") + ": " + fmtv(vv);
        if (series[q].tipLabels && series[q].tipLabels[hi2]) label += " · " + series[q].tipLabels[hi2];
        tip.push({ text: label, color: series[q].color || "#2962ff" });
        var yq = this._yAt(vv, rng, plot);
        if (yq !== null) {
          ctx.beginPath();
          ctx.arc(hx, yq, 3.2, 0, Math.PI * 2);
          ctx.fillStyle = series[q].color || "#2962ff";
          ctx.fill();
        }
      }
      ctx.font = '500 11px "Cascadia Mono", ui-monospace, Consolas, monospace';
      var wmax = 0;
      for (var m = 0; m < tip.length; m++) wmax = Math.max(wmax, ctx.measureText(tip[m].text).width);
      var bw2 = wmax + 16, bh2 = tip.length * 15 + 10;
      var bx = Math.min(hx + 10, this.W - bw2 - 6);
      var by = plot.y + 6;
      ctx.fillStyle = P.tooltipBg;
      ctx.strokeStyle = P.tooltipBorder;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(bx, by, bw2, bh2, 6); else ctx.rect(bx, by, bw2, bh2);
      ctx.fill(); ctx.stroke();
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      for (var z = 0; z < tip.length; z++) {
        ctx.fillStyle = tip[z].color;
        ctx.fillText(tip[z].text, bx + 8, by + 6 + z * 15);
      }
    }
  };

  Chart.prototype._onMove = function (e) {
    var r = this.canvas.getBoundingClientRect();
    var L = this._layout();
    var mx = e.clientX - r.left;
    var labels = this.cfg.labels || [];
    var n = labels.length || 1;
    if (n < 2) return;
    var idx;
    if ((this.cfg.bars || []).length) {
      idx = Math.floor(((mx - L.plot.x) / (L.plot.w || 1)) * n);
    } else {
      var ratio = (mx - L.plot.x) / (L.plot.w || 1);
      idx = Math.round(ratio * (n - 1));
    }
    if (idx < 0) idx = 0; if (idx > n - 1) idx = n - 1;
    if (idx !== this.hoverIdx) { this.hoverIdx = idx; this.draw(); }
  };

  // ---------------------------------------------------------------------
  function sparkline(canvas, data, color, height) {
    var ctx = canvas.getContext("2d");
    var W = Math.max(40, canvas.clientWidth || 90);
    var H = height || 28;
    canvas.style.width = "100%"; canvas.style.height = H + "px";
    canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var d = (data || []).filter(function (v) { return v !== null && isFinite(v); });
    if (d.length < 2) return;
    var lo = Math.min.apply(null, d), hi = Math.max.apply(null, d);
    var pad = (hi - lo) * 0.12 || 1;
    lo -= pad; hi += pad;
    var X = function (i) { return (i / (data.length - 1)) * (W - 2) + 1; };
    var Y = function (v) { return H - 2 - ((v - lo) / (hi - lo)) * (H - 4); };
    var up = data[data.length - 1] >= data[0];
    color = color || (up ? "#2fbf71" : "#ef4d5a");
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, color + "4d");
    grad.addColorStop(1, color + "00");
    var started = false;
    ctx.beginPath();
    for (var i = 0; i < data.length; i++) {
      if (data[i] === null || !isFinite(data[i])) continue;
      if (!started) { ctx.moveTo(X(i), Y(data[i])); started = true; } else ctx.lineTo(X(i), Y(data[i]));
    }
    ctx.strokeStyle = color; ctx.lineWidth = 1.4; ctx.stroke();
    if (started) {
      ctx.lineTo(X(data.length - 1), H); ctx.lineTo(X(0), H); ctx.closePath();
      ctx.fillStyle = grad; ctx.fill();
    }
  }

  global.SFChart = { Chart: Chart, sparkline: sparkline, fmtCompact: fmtCompact };
})(window);
