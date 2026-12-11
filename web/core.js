// Pure data shaping + trap scoring, shared by the browser app and node sanity checks.

export const STABLES = new Set([
  "So11111111111111111111111111111111111111112", // wSOL
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
]);

const num = (v) => {
  if (v == null) return null;
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) ? n : null;
};

export function fmtUsd(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(1) + "K";
  if (a >= 1) return n.toFixed(0);
  return n.toFixed(2);
}

export function fmtPrice(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (n >= 1) return "$" + n.toFixed(2);
  if (n >= 0.01) return "$" + n.toFixed(4);
  if (n >= 0.0001) return "$" + n.toFixed(6);
  return "$" + n.toPrecision(4);
}

export function fmtPct(n) {
  if (n == null || !Number.isFinite(n)) return "–";
  return (n > 0 ? "+" : "") + n.toFixed(1) + "%";
}

export function fmtAge(hours) {
  if (hours == null || !Number.isFinite(hours)) return "–";
  if (hours < 1) return Math.max(1, Math.round(hours * 60)) + "m";
  if (hours < 48) return hours.toFixed(1) + "h";
  return Math.round(hours / 24) + "d";
}

function ageHours(iso) {
  const t = iso ? Date.parse(iso) : NaN;
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (Date.now() - t) / 3_600_000);
}

// Approximate price impact of exiting $amount into a pool with $liq total reserve,
// assuming a constant-product book with equal value on both sides.
export function exitImpact(liq, amount) {
  if (!(liq > 0) || !(amount > 0)) return null;
  return amount / (liq / 2 + amount); // fraction 0..1
}

// Largest exit that keeps impact at or under pct (fraction), given total liquidity.
export function safeExit(liq, pct = 0.02) {
  if (!(liq > 0)) return null;
  return (pct / (1 - pct)) * (liq / 2);
}

export function scoreOf(row) {
  const parts = [];
  const push = (label, pts) => { if (pts > 0) parts.push({ label, pts: Math.round(pts) }); };
  let pts = 0;

  if (row.liq > 0 && row.vol24 > 0) {
    const ratio = row.vol24 / row.liq;
    const p = 35 * Math.min(ratio / 40, 1);
    if (p >= 3) push(`Churn — $${fmtUsd(row.vol24)} traded on $${fmtUsd(row.liq)} liquidity (${ratio.toFixed(0)}×)`, p);
  }
  if (row.liq != null) {
    if (row.liq < 5_000) push(`Thin book — under $5K liquidity`, 20);
    else if (row.liq < 20_000) push(`Thin book — under $20K liquidity`, 12);
    else if (row.liq < 50_000) push(`Modest liquidity — under $50K`, 6);
  }
  if (row.sells != null && row.buys != null) {
    const trades = row.sells + row.buys;
    if (row.sells >= 2 * row.buys && row.sells >= 200) push(`Sell wall — ${row.sells} sells vs ${row.buys} buys in 24h`, 15);
    else if (row.sells >= 1.5 * row.buys && row.sells >= 100) push(`Sell pressure — ${row.sells} sells vs ${row.buys} buys`, 8);
    if (trades < 20) push(`Quiet book — only ${trades} trades in 24h`, 10);
  }
  if (row.chg24 != null) {
    if (row.chg24 <= -50) push(`Dumping — ${fmtPct(row.chg24)} in 24h`, 18);
    else if (row.chg24 <= -35) push(`Dumping — ${fmtPct(row.chg24)} in 24h`, 15);
    else if (row.chg24 <= -20) push(`Selling off — ${fmtPct(row.chg24)} in 24h`, 8);
    if (row.chg24 >= 300) push(`Blow-off top — ${fmtPct(row.chg24)} in 24h`, 10);
    else if (row.chg24 >= 100) push(`Parabolic — ${fmtPct(row.chg24)} in 24h`, 5);
  }
  if (row.ageH != null) {
    if (row.ageH < 6) push(`Fresh pool — ${fmtAge(row.ageH)} old`, 10);
    else if (row.ageH < 24) push(`New pool — ${fmtAge(row.ageH)} old`, 5);
  }

  for (const p of parts) pts += p.pts;
  const score = Math.min(100, Math.round(pts));
  const band = score >= 60 ? "TRAP" : score >= 35 ? "WATCH" : "CLEAN";
  return { score, band, parts };
}

export const BAND_COLOR = { TRAP: "trap", WATCH: "watch", CLEAN: "clean" };

export function flagsFor(row) {
  const f = [];
  if (row.liq > 0 && row.vol24 != null && row.vol24 / row.liq >= 40) f.push({ k: "churn", t: "churn 40×+" });
  if (row.liq != null && row.liq < 20_000) f.push({ k: "thin", t: "thin liq" });
  if (row.sells != null && row.buys != null && row.sells >= 2 * row.buys && row.sells >= 200) f.push({ k: "sell", t: "sell wall" });
  if (row.ageH != null && row.ageH < 6) f.push({ k: "new", t: "new pool" });
  if (row.chg24 != null && row.chg24 >= 100) f.push({ k: "pump", t: "pump" });
  if (row.chg24 != null && row.chg24 <= -35) f.push({ k: "dump", t: "dump" });
  if (row.buys != null && row.sells != null && row.buys + row.sells < 20) f.push({ k: "quiet", t: "quiet book" });
  return f;
}

function tokenIndex(json) {
  const map = new Map();
  for (const t of (json && json.included) || []) {
    if (t.type === "token" && t.id) map.set(t.id, t.attributes || {});
  }
  return map;
}

function rowsFrom(poolsJson, src) {
  const toks = tokenIndex(poolsJson);
  const rows = [];
  for (const item of (poolsJson && poolsJson.data) || []) {
    const a = item.attributes || {};
    const rel = item.relationships || {};
    const baseId = rel.base_token && rel.base_token.data && rel.base_token.data.id;
    if (!baseId) continue;
    const [leftName, rightName] = (a.name || "").split(" / ");
    const bt = toks.get(baseId);
    const qt = rel.quote_token && rel.quote_token.data ? toks.get(rel.quote_token.data.id) : null;
    const mint = baseId.replace(/^solana_/, "");
    const pchg = a.price_change_percentage || {};
    const row = {
      pool: a.address,
      mint,
      src,
      symbol: (bt && bt.symbol) || leftName || mint.slice(0, 6),
      name: (bt && bt.name) || leftName || "",
      img: (bt && bt.image_url) || null,
      pair: rightName || (qt && qt.symbol) || "",
      dex: (rel.dex && rel.dex.data && rel.dex.data.id) || "",
      price: num(a.base_token_price_usd),
      chg1: num(pchg.h1),
      chg24: num(pchg.h24),
      vol24: num(a.volume_usd && a.volume_usd.h24),
      liq: num(a.reserve_in_usd),
      fdv: num(a.fdv_usd),
      buys: num(a.transactions && a.transactions.h24 && a.transactions.h24.buys),
      sells: num(a.transactions && a.transactions.h24 && a.transactions.h24.sells),
      ageH: ageHours(a.pool_created_at),
    };
    if (STABLES.has(mint)) continue;
    if (!(row.liq >= 1000) || !(row.vol24 >= 1000)) continue;
    row.flags = flagsFor(row);
    const s = scoreOf(row);
    row.score = s.score;
    row.band = s.band;
    row.parts = s.parts;
    rows.push(row);
  }
  return rows;
}

export function buildScan(pack) {
  const byPool = new Map();
  for (const [src, json] of [["top", pack.top], ["trending", pack.trending], ["fresh", pack.fresh]]) {
    for (const r of rowsFrom(json, src)) {
      const prev = byPool.get(r.pool);
      if (!prev) byPool.set(r.pool, r);
      else if (r.vol24 > prev.vol24) { r.src = prev.src === r.src ? r.src : prev.src + "+" + r.src; byPool.set(r.pool, r); }
    }
  }
  const rows = [...byPool.values()].sort((a, b) => b.score - a.score || b.vol24 - a.vol24);

  const liqs = rows.map((r) => r.liq).sort((a, b) => a - b);
  const median = liqs.length ? liqs[Math.floor(liqs.length / 2)] : null;
  const traps = rows.filter((r) => r.band === "TRAP");
  const watch = rows.filter((r) => r.band === "WATCH");
  const volAtRisk = traps.reduce((s, r) => s + (r.vol24 || 0), 0);

  return {
    generatedAt: new Date().toISOString(),
    rows, traps, watch,
    stats: {
      scanned: rows.length,
      traps: traps.length,
      watch: watch.length,
      volAtRisk,
      median,
      newestH: rows.reduce((m, r) => (r.ageH != null && (m == null || r.ageH < m) ? r.ageH : m), null),
    },
  };
}
