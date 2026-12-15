#!/usr/bin/env node
/* Chuẩn bị www/: gộp web của 2 app, đổi đường dẫn tuyệt đối -> tương đối,
 * chèn native-api.js + PWA, và tạo icon PNG. */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const ROOT = path.resolve(__dirname, "..");
const WWW = path.join(ROOT, "www");
const SRC = {
  us: path.resolve(ROOT, "../smartflow/web"),
  vn: path.resolve(ROOT, "../smartflow-vn/web"),
};

function rmrf(p) { if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true }); }
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) {
    const s = path.join(src, f), d = path.join(dst, f);
    const st = fs.statSync(s);
    if (st.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

const INJECT = `
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#000000">
<meta name="format-detection" content="telephone=no">
<link rel="manifest" href="../pwa.webmanifest">
<link rel="apple-touch-icon" href="../icons/apple-touch-icon.png">
<link rel="stylesheet" href="../mobile.css">
<script src="../native-api.js"></script>
<script>try{if('serviceWorker' in navigator){navigator.serviceWorker.register('../sw.js');}}catch(e){}</script>`;

function rewriteIndex(file, market) {
  let h = fs.readFileSync(file, "utf8");
  // /styles.css -> styles.css ; /app.js -> app.js (giữ nguyên https://)
  h = h.replace(/(\b(?:href|src)=")\/(?!\/)/g, "$1");
  // viewport-fit=cover cho safe-area iPhone
  h = h.replace(/(<meta\s+name="viewport"\s+content="[^"]*)"/i, (m, p1) =>
    /viewport-fit/.test(p1) ? m : p1 + ", viewport-fit=cover\"");
  // thêm data-market
  h = h.replace(/<html\b([^>]*)>/i, (m, attrs) =>
    /data-market=/.test(attrs) ? m : `<html data-market="${market}"${attrs}>`);
  // chèn shim + PWA ngay trước </head> (sau meta charset để tiếng Việt đúng)
  h = h.replace(/<\/head>/i, INJECT + "\n</head>");
  fs.writeFileSync(file, h, "utf8");
}

// ---------------- PNG icon ----------------
function crc32(buf) {
  let c = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c ^= buf[n];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}
function makeIcon(size, file) {
  const w = size, h = size;
  const stride = w * 4 + 1;
  const raw = Buffer.alloc(stride * h);
  const bg = [0x13, 0x17, 0x22];
  const fg = [0x26, 0xa6, 0x9a];
  const accent = [0xf0, 0xa2, 0x02];
  function put(x, y, col) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const o = y * stride + 1 + x * 4;
    raw[o] = col[0]; raw[o + 1] = col[1]; raw[o + 2] = col[2]; raw[o + 3] = 255;
  }
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * stride + 1 + x * 4;
      raw[o] = bg[0]; raw[o + 1] = bg[1]; raw[o + 2] = bg[2]; raw[o + 3] = 255;
    }
  }
  const pts = [[0.2, 0.68], [0.42, 0.46], [0.58, 0.57], [0.8, 0.3]];
  const thick = Math.max(2, Math.round(size * 0.022));
  for (let i = 0; i < pts.length - 1; i++) {
    const x0 = pts[i][0] * w, y0 = pts[i][1] * h, x1 = pts[i + 1][0] * w, y1 = pts[i + 1][1] * h;
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      for (let a = -thick; a <= thick; a++) for (let b = -thick; b <= thick; b++) {
        if (a * a + b * b <= thick * thick) put(x + a, y + b, fg);
      }
    }
  }
  // điểm nhấn cuối
  const ex = pts[3][0] * w, ey = pts[3][1] * h, r = Math.round(size * 0.03);
  for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (a * a + b * b <= r * r) put(ex + a, ey + b, accent);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png);
}

// ---------------- chạy ----------------
for (const market of Object.keys(SRC)) {
  const dst = path.join(WWW, market);
  rmrf(dst);
  if (!fs.existsSync(SRC[market])) { console.error("Thiếu thư mục nguồn:", SRC[market]); continue; }
  copyDir(SRC[market], dst);
  rewriteIndex(path.join(dst, "index.html"), market);
  console.log("✓ www/" + market);
}
makeIcon(192, path.join(WWW, "icons/icon-192.png"));
makeIcon(512, path.join(WWW, "icons/icon-512.png"));
makeIcon(180, path.join(WWW, "icons/apple-touch-icon.png"));
console.log("✓ icons");