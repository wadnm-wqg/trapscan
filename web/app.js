import { fetchPack } from "./api.js";
import {
  buildScan, fmtUsd, fmtPrice, fmtPct, fmtAge, exitImpact, safeExit,
} from "./core.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const state = { scan: null, band: "ALL", q: "", sort: "score", selected: null, countdown: 60 };
let timer = null;

function filtered() {
  if (!state.scan) return [];
  let rows = state.scan.rows;
  if (state.band === "FRESH") rows = rows.filter((r) => r.ageH != null && r.ageH < 6);
  else if (state.band !== "ALL") rows = rows.filter((r) => r.band === state.band);
  if (state.q) {
    const q = state.q.toLowerCase();
    rows = rows.filter((r) => (r.symbol + " " + r.name + " " + r.pair).toLowerCase().includes(q));
  }
  const s = state.sort;
  const sorted = [...rows].sort((a, b) => {
    if (s === "ageH") return (a.ageH ?? 1e9) - (b.ageH ?? 1e9);
    if (s === "chg24") return (b.chg24 ?? -1e9) - (a.chg24 ?? -1e9);
    if (s === "score") return b.score - a.score || b.vol24 - a.vol24;
    return (b[s] || 0) - (a[s] || 0);
  });
  return sorted;
}

function renderStats() {
  const st = state.scan?.stats;
  if (!st) return;
  $("s-scanned").textContent = st.scanned;
  $("s-traps").textContent = st.traps;
  $("s-vol").textContent = "$" + fmtUsd(st.volAtRisk);
  $("s-median").textContent = st.median != null ? "$" + fmtUsd(st.median) : "–";
}

function rowHtml(r, i) {
  const chg = r.chg24 == null ? "–" : fmtPct(r.chg24);
  const chgCls = r.chg24 > 0 ? "up" : r.chg24 < 0 ? "down" : "";
  const flags = (r.flags || []).map((f) => `<span class="flag ${f.k === "churn" || f.k === "dump" || f.k === "sell" ? "hot" : ""}">${esc(f.t)}</span>`).join("");
  const srcTag = r.src ? `<span class="src">${esc(r.src)}</span>` : "";
  const img = r.img ? `<img src="${esc(r.img)}" alt="" loading="lazy" onerror="this.remove()">` : "";
  return `<tr data-pool="${esc(r.pool)}" class="${state.selected && state.selected.pool === r.pool ? "sel" : ""}">
    <td class="num" style="color:var(--faint)">${i + 1}</td>
    <td><div class="tok">${img}<div><div class="sym">${esc(r.symbol)}${srcTag}</div><div class="pair">${esc(r.pair)} · ${esc(r.dex)}</div></div></div></td>
    <td class="num">${fmtPrice(r.price)}</td>
    <td class="num ${chgCls}">${chg}</td>
    <td class="num">$${fmtUsd(r.vol24)}</td>
    <td class="num">$${fmtUsd(r.liq)}</td>
    <td class="num">${r.buys ?? "–"} / ${r.sells ?? "–"}</td>
    <td class="num"><span class="badge ${r.band.toLowerCase()}">${r.score} ${r.band}</span></td>
    <td>${flags}</td>
  </tr>`;
}

function renderRows() {
  const rows = filtered();
  $("rows").innerHTML = rows.length
    ? rows.map(rowHtml).join("")
    : `<tr><td colspan="9" style="text-align:center;color:var(--faint);padding:28px">No pools match this filter.</td></tr>`;
  for (const tr of $("rows").querySelectorAll("tr[data-pool]")) {
    tr.addEventListener("click", () => {
      const row = state.scan.rows.find((r) => r.pool === tr.dataset.pool);
      if (row) selectRow(row);
    });
  }
  const t = new Date(state.scan?.generatedAt || Date.now());
  $("meta").textContent = `${rows.length} of ${state.scan?.stats.scanned ?? 0} pools shown · scanned ${t.toLocaleTimeString("en-US", { hour12: false })} UTC · auto-refresh 60s`;
}

function selectRow(r) {
  state.selected = r;
  renderRows();
  renderDetail(r);
  const u = new URL(location.href);
  u.searchParams.set("pool", r.pool);
  history.replaceState(null, "", u);
}

function closeDetail() {
  state.selected = null;
  $("detail").hidden = true;
  renderRows();
  const u = new URL(location.href);
  u.searchParams.delete("pool");
  history.replaceState(null, "", u);
}

function cardText(r, amount, impact) {
  const flags = (r.flags || []).map((f) => f.t).join(", ");
  return `TrapScan: $${r.symbol} (${r.pair})\n` +
    `Trap score ${r.score}/100 — ${r.band}\n` +
    `24h: $${fmtUsd(r.vol24)} volume on $${fmtUsd(r.liq)} liquidity (${r.vol24 && r.liq ? (r.vol24 / r.liq).toFixed(0) + "× churn" : "n/a"})\n` +
    `Buys/sells: ${r.buys ?? "–"} / ${r.sells ?? "–"}${flags ? "\nFlags: " + flags : ""}\n` +
    `Exit $${amount.toLocaleString("en-US")} → ≈${impact}% price impact\n` +
    `live: ${location.origin}/?pool=${r.pool}`;
}

function renderDetail(r) {
  const d = $("detail");
  d.hidden = false;
  const bandCls = r.band.toLowerCase();
  const parts = r.parts.slice().sort((a, b) => b.pts - a.pts);
  const bars = parts.length
    ? parts.map((p) => `<div class="bar"><div class="top"><span>${esc(p.label)}</span><b>+${p.pts}</b></div><div class="track"><div class="fill" style="width:${Math.min(100, (p.pts / 35) * 100)}%"></div></div></div>`).join("")
    : `<div class="bar"><div class="top"><span>No risk factors found — clean book.</span></div></div>`;

  $("detailBody").innerHTML = `
    <div class="d-head">
      ${r.img ? `<img src="${esc(r.img)}" alt="">` : ""}
      <div>
        <h2>$${esc(r.symbol)} <span style="color:var(--faint);font-size:13px">/ ${esc(r.pair)}</span></h2>
        <div class="sub">${esc(r.name)} · ${esc(r.dex)} · ${r.ageH != null ? fmtAge(r.ageH) + " old" : "age n/a"}</div>
      </div>
    </div>
    <div class="d-score">
      <div><div class="n ${bandCls}">${r.score}</div><div class="lab">trap score / 100</div></div>
      <span class="badge ${bandCls}">${r.band}</span>
    </div>
    <div class="bars">${bars}</div>
    <div class="d-grid">
      <div><div class="k">price</div><div class="v">${fmtPrice(r.price)}</div></div>
      <div><div class="k">24h</div><div class="v">${fmtPct(r.chg24)}</div></div>
      <div><div class="k">1h</div><div class="v">${fmtPct(r.chg1)}</div></div>
      <div><div class="k">24h volume</div><div class="v">$${fmtUsd(r.vol24)}</div></div>
      <div><div class="k">liquidity</div><div class="v">$${fmtUsd(r.liq)}</div></div>
      <div><div class="k">buys / sells</div><div class="v">${r.buys ?? "–"} / ${r.sells ?? "–"}</div></div>
    </div>
    <div class="calc">
      <h3>exit calculator</h3>
      <div class="row"><input id="amt" type="text" inputmode="decimal" value="1000" aria-label="Exit amount in USD"></div>
      <div class="out">
        <div>price impact exiting <b>$${""}<span id="amtLabel">1,000</span></b></div>
        <div class="big bad" id="impact">–</div>
        <div style="color:var(--dim)">largest exit at ≤2% impact: <b id="safe">–</b></div>
      </div>
      <div class="note">Estimate assumes a constant-product book with half the pool's USD liquidity on each side. Thin books move fast — that is the point.</div>
    </div>
    <div class="d-actions">
      <button class="btn" id="copyCard">Copy trader card</button>
      <a class="btn ghost" style="text-align:center;text-decoration:none" href="https://www.geckoterminal.com/solana/pools/${esc(r.pool)}" target="_blank" rel="noopener">Chart ↗</a>
    </div>`;

  const calc = () => {
    const amt = Math.max(1, parseFloat(($("amt").value || "").replace(/[^\d.]/g, "")) || 0);
    const imp = exitImpact(r.liq, amt);
    const safe = safeExit(r.liq);
    $("amtLabel").textContent = amt.toLocaleString("en-US");
    $("impact").textContent = imp == null ? "–" : (imp * 100).toFixed(imp < 0.01 ? 2 : 1) + "%";
    $("safe").textContent = safe == null ? "–" : "$" + fmtUsd(safe);
    return { amt, imp };
  };
  calc();
  $("amt").addEventListener("input", calc);
  $("copyCard").addEventListener("click", async () => {
    const { amt, imp } = calc();
    const text = cardText(r, amt, imp == null ? "–" : (imp * 100).toFixed(1));
    try {
      await navigator.clipboard.writeText(text);
      $("copyCard").textContent = "Copied ✓";
      setTimeout(() => { $("copyCard").textContent = "Copy trader card"; }, 1600);
    } catch {
      $("copyCard").textContent = "Copy failed";
    }
  });
}

async function load(first = false) {
  clearInterval(timer);
  state.countdown = 60;
  $("dot").classList.remove("stale");
  $("liveLabel").textContent = "live";
  try {
    const pack = await fetchPack();
    state.scan = buildScan(pack);
    $("error").hidden = true;
    renderStats();
    renderRows();
    if (state.selected) {
      const again = state.scan.rows.find((r) => r.pool === state.selected.pool);
      if (again) { state.selected = again; renderDetail(again); }
      else closeDetail();
    }
    if (first) {
      const want = new URL(location.href).searchParams.get("pool");
      if (want) {
        const row = state.scan.rows.find((r) => r.pool === want);
        if (row) selectRow(row);
      }
    }
  } catch (e) {
    $("dot").classList.add("stale");
    $("liveLabel").textContent = "offline";
    const el = $("error");
    el.hidden = false;
    el.innerHTML = `Live API is rate-limited right now (CoinGecko keyless mirror). <a href="#" id="retry">Retry →</a>`;
    el.querySelector("#retry").addEventListener("click", (ev) => { ev.preventDefault(); load(); });
  }
  timer = setInterval(() => {
    state.countdown -= 1;
    $("countdown").textContent = state.countdown;
    if (state.countdown <= 0) load();
  }, 1000);
}

for (const chip of document.querySelectorAll(".chip")) {
  chip.addEventListener("click", () => {
    document.querySelectorAll(".chip").forEach((c) => c.classList.remove("on"));
    chip.classList.add("on");
    state.band = chip.dataset.band;
    renderRows();
  });
}
$("search").addEventListener("input", (e) => { state.q = e.target.value.trim(); renderRows(); });
$("sort").addEventListener("change", (e) => { state.sort = e.target.value; renderRows(); });
$("closeDetail").addEventListener("click", closeDetail);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDetail(); });

load(true);
