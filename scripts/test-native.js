const fs = require("fs");
const vm = require("vm");
const market = process.env.MARKET || "vn";
const store = {};

global.window = global;
global.document = {
  documentElement: { getAttribute: (n) => (n === "data-market" ? market : null) },
  getElementById: () => null,
  addEventListener: () => {},
  createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, innerHTML: "" }),
  body: { appendChild() {} }
};
global.location = { origin: "https://localhost", pathname: "/" + market + "/index.html", href: "https://localhost/" + market + "/index.html" };
global.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => (store[k] = v), removeItem: (k) => delete store[k] };
global.navigator = {};
global.window.fetch = global.fetch;

const code = fs.readFileSync(__dirname + "/../www/native-api.js", "utf8");
vm.runInThisContext(code);

async function call(path) {
  const r = await window.fetch(path);
  return await r.json();
}

(async () => {
  if (market === "vn") {
    const s = await call("/api/stocks");
    console.log("VN /api/stocks:", s.count, "| sample", (s.items || []).slice(0, 3).map((x) => x.symbol + ":" + x.price));
    const o = await call("/api/overview");
    console.log("VN /api/overview indices:", (o.indices || []).map((x) => x.symbol + "=" + x.value));
    console.log("  breadth:", o.breadth && { adv: o.breadth.advancers, dec: o.breadth.decliners, total: o.breadth.total });
    const h = await call("/api/history/VNM?range=1mo&interval=1d");
    console.log("VN /api/history/VNM:", h.count, "bars | last", (h.c || []).slice(-2), "| ma20", (h.ind.ma20 || []).slice(-1));
    const d = await call("/api/stock/VNM");
    console.log("VN /api/stock/VNM:", d.price, d.sector, d.status, "| ret1m", d.ret1m);
    const p = await call("/api/profile/VNM?name=" + encodeURIComponent("Công ty Cổ phần Sữa Việt Nam"));
    console.log("VN /api/profile/VNM:", (p.description_vi || "").slice(0, 50), "| products", (p.products || []).map((x) => x.name));
  } else {
    const s = await call("/api/companies");
    console.log("US /api/companies:", (s.rows || []).length, "| sample", (s.rows || []).slice(0, 3).map((x) => x.s + ":" + x.p));
    const o = await call("/api/overview");
    console.log("US /api/overview indices:", (o.indices || []).map((x) => x.symbol + "=" + x.value));
    const h = await call("/api/history/AAPL?range=1mo&interval=1d");
    console.log("US /api/history/AAPL:", h.count, "bars | last", (h.c || []).slice(-2));
    const t = await call("/api/ticker/AAPL");
    console.log("US /api/ticker/AAPL:", t.price, "| r1m", t.stats && t.stats.r1m, "| rsi", t.stats && t.stats.rsi14);
  }
})().catch((e) => { console.error("ERR", e); process.exit(1); });