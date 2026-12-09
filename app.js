"use strict";
/* Solana Liquidity Half-Life — static front end.
   Cohort/DEX numbers come only from data/snapshot.json (saved API snapshots).
   Pool X-Ray live lookups use the keyless public GeckoTerminal API with a
   localStorage cache and a polite pace. No API key ever reaches the browser. */
const COHORT_ORDER = ["0-24h", "1-7d", "7-30d", "30d+"];
const COHORT_LABEL = { "0-24h": "0–24 hours", "1-7d": "1–7 days", "7-30d": "7–30 days", "30d+": "30+ days" };
const THRESHOLDS = [
  { key: "pct_reserve_ge_1000", label: "≥ $1k", color: "#14f195" },
  { key: "pct_reserve_ge_10000", label: "≥ $10k", color: "#9945ff" },
  { key: "pct_reserve_ge_50000", label: "≥ $50k", color: "#ffb454" }
];
const GT = "https://api.geckoterminal.com/api/v2/networks/solana";
const CACHE_TTL_MS = 5 * 60 * 1000;
let SNAPSHOT = null;
let LAST_XRAY = null;

const $ = (s) => document.querySelector(s);
const fmtUSD = (v) => v == null ? "—" : "$" + Math.round(v).toLocaleString("en-US");
const fmtPct = (v) => v == null ? "—" : v.toFixed(1) + "%";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function bucketOf(ageHours) {
  if (ageHours == null || isNaN(ageHours)) return "unknown";
  if (ageHours <= 24) return "0-24h";
  if (ageHours <= 24 * 7) return "1-7d";
  if (ageHours <= 24 * 30) return "7-30d";
  return "30d+";
}

function survivalChart(snap) {
  const W = 920, H = 340, L = 54, R = 16, T = 18, B = 44;
  const iw = W - L - R, ih = H - T - B;
  const x = (i) => L + (iw * i) / (COHORT_ORDER.length - 1);
  const y = (p) => T + ih - (ih * p) / 100;
  let g = "";
  for (let p = 0; p <= 100; p += 25) {
    g += `<line x1="${L}" y1="${y(p)}" x2="${W - R}" y2="${y(p)}" stroke="#243152"/><text x="${L - 8}" y="${y(p) + 4}" fill="#9fb0cc" font-size="12" text-anchor="end">${p}%</text>`;
  }
  COHORT_ORDER.forEach((c, i) => {
    const n = snap.cohorts[c]?.count ?? 0;
    const anchor = i === 0 ? "start" : (i === COHORT_ORDER.length - 1 ? "end" : "middle");
    g += `<text x="${x(i)}" y="${H - 22}" fill="#e8edf7" font-size="13" text-anchor="${anchor}">${COHORT_LABEL[c]}</text><text x="${x(i)}" y="${H - 6}" fill="#9fb0cc" font-size="11" text-anchor="${anchor}">n=${n}</text>`;
  });
  for (const t of THRESHOLDS) {
    const pts = COHORT_ORDER.map((c, i) => [x(i), y(snap.cohorts[c]?.[t.key] ?? 0)]);
    let d = `M ${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) d += ` H ${pts[i][0]} V ${pts[i][1]}`;
    g += `<path d="${d}" fill="none" stroke="${t.color}" stroke-width="2.5"/>`;
    pts.forEach(([px, py], i) => {
      const anchor = i === 0 ? "start" : (i === pts.length - 1 ? "end" : "middle");
      g += `<circle cx="${px}" cy="${py}" r="4" fill="${t.color}"/><text x="${px}" y="${py - 9}" fill="${t.color}" font-size="12" text-anchor="${anchor}">${fmtPct(snap.cohorts[COHORT_ORDER[i]]?.[t.key])}</text>`;
    });
  }
  const legend = THRESHOLDS.map((t, i) => `<span style="color:${t.color}">■</span> reserve ${t.label}`).join(" &nbsp; ");
  $("#survival-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="presentation">${g}</svg><p class="note">${legend} — share of pools in each age cohort still at/above the threshold.</p>`;
}

function pctCount(pct, count) {
  return count == null ? fmtPct(pct) : `${fmtPct(pct)} (${count})`;
}

function survivalTable(snap) {
  const rows = COHORT_ORDER.map((c) => {
    const s = snap.cohorts[c];
    const small = s.count < 50 ? ' <span class="note">small n</span>' : "";
    return `<tr><td>${COHORT_LABEL[c]}${small}</td><td>${s.count}</td><td>${s.with_reserve}</td><td>${fmtUSD(s.median_reserve_usd)}</td><td>${fmtUSD(s.median_volume_h24_usd)}</td><td>${pctCount(s.pct_reserve_ge_1000, s.count_ge_1000)}</td><td>${pctCount(s.pct_reserve_ge_10000, s.count_ge_10000)}</td><td>${pctCount(s.pct_reserve_ge_50000, s.count_ge_50000)}</td></tr>`;
  }).join("");
  $("#survival-table").innerHTML = `<table><thead><tr><th>Age cohort</th><th>Pools (n)</th><th>Reserve known</th><th>Median reserve</th><th>Median 24h volume</th><th>≥ $1k</th><th>≥ $10k</th><th>≥ $50k</th></tr></thead><tbody>${rows}</tbody></table>`;
  const b = snap.meta.baseline_counts || {};
  const hasBaseline = ["0-24h", "1-7d", "7-30d", "30d+"].some((k) => b[k] != null);
  const baselineClause = hasBaseline
    ? ` Day-1 baseline (${snap.meta.baseline_wib || "9 Dec 2026 07:44 WIB"}) counts: 0–24h n=${b["0-24h"] ?? "—"}, 1–7d n=${b["1-7d"] ?? "—"}, 7–30d n=${b["7-30d"] ?? "—"}, 30d+ n=${b["30d+"] ?? "—"}; later batches thickened the middle cohorts.`
    : "";
  const tracked = snap.tracked_cohort || {};
  const trackedClause = tracked.addresses
    ? ` Tracked day-1 cohort: ${tracked.returned ?? "—"}/${tracked.addresses} addresses returned on the latest re-read${tracked.returned_median_reserve_usd != null ? `, median reserve ${fmtUSD(tracked.returned_median_reserve_usd)}` : ""}${tracked.median_reserve_ratio != null ? `, median reserve ratio vs day-1 baseline ${tracked.median_reserve_ratio}× (paired returned pools; TVL-weighted ${tracked.tvl_weighted_ratio ?? "—"}×)` : ""}${tracked.lower_bound_pct_ge_10000 != null ? `; share ≥ $10k is ${tracked.paired_pct_ge_10000 ?? "—"}% paired, with a worst-case lower bound of ${tracked.lower_bound_pct_ge_10000}% if every not-returned pool were dead` : ""} (pools absent from the API response are counted as not returned; the lower bound is a bound, not an assumption).`
    : "";
  $("#survival-note").textContent = `Snapshot ${snap.meta.snapshot_wib} · ${snap.meta.total_pools} pools merged.${baselineClause}${trackedClause} Percentages use pools with a reported reserve as the denominator (see "Reserve known" column — e.g. a 100% figure means all pools *with known reserve*, not all pools). Cohort boundaries are inclusive: ≤24h, >24h–≤7d, >7d–≤30d, >30d. Older cohorts are survivorship-skewed — see Methodology.`;
}

function dexChart(snap) {
  const entries = Object.entries(snap.dexes).filter(([, s]) => s.pct_reserve_ge_10000 != null).sort((a, b) => b[1].pct_reserve_ge_10000 - a[1].pct_reserve_ge_10000);
  const W = 920, rowH = 34, L = 190, R = 90, T = 8;
  const H = T + entries.length * rowH + 8, iw = W - L - R;
  let g = "";
  entries.forEach(([dex, s], i) => {
    const y0 = T + i * rowH, w = (iw * s.pct_reserve_ge_10000) / 100;
    const thin = s.count < 10;
    g += `<text x="${L - 10}" y="${y0 + 16}" fill="#e8edf7" font-size="13" text-anchor="end">${esc(dex)}</text>`;
    g += `<rect x="${L}" y="${y0 + 4}" width="${Math.max(w, 2)}" height="16" rx="4" fill="${thin ? "#5b6b8c" : "#14f195"}"/>`;
    g += `<text x="${L + w + 8}" y="${y0 + 17}" fill="#9fb0cc" font-size="12">${fmtPct(s.pct_reserve_ge_10000)} · n=${s.count}${thin ? " (small n)" : ""}</text>`;
  });
  $("#dex-chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="presentation">${g}</svg>`;
  const rows = entries.map(([dex, s]) => `<tr><td>${esc(dex)}</td><td>${s.count}</td><td>${fmtUSD(s.median_reserve_usd)}</td><td>${fmtPct(s.pct_reserve_ge_1000)}</td><td>${fmtPct(s.pct_reserve_ge_10000)}</td><td>${fmtPct(s.pct_reserve_ge_50000)}</td></tr>`).join("");
  $("#dex-table").innerHTML = `<table><thead><tr><th>DEX</th><th>Pools (n)</th><th>Median reserve</th><th>≥ $1k</th><th>≥ $10k</th><th>≥ $50k</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function percentileInCohort(reserve, cohortKey) {
  const p = SNAPSHOT?.cohorts?.[cohortKey]?.reserve_percentiles_usd;
  if (!p || reserve == null) return null;
  const pts = [[10, p.p10], [25, p.p25], [50, p.p50], [75, p.p75], [90, p.p90]];
  if (reserve <= pts[0][1]) return { band: "below p10", approx: "<10th" };
  for (let i = 1; i < pts.length; i++) {
    if (reserve <= pts[i][1]) {
      const [p0, v0] = pts[i - 1], [p1, v1] = pts[i];
      const f = v1 > v0 ? (reserve - v0) / (v1 - v0) : 0;
      return { band: `p${p0}–p${p1}`, approx: "~" + Math.round(p0 + f * (p1 - p0)) + "th" };
    }
  }
  return { band: "above p90", approx: ">90th" };
}

function verdictOf(reserve) {
  if (reserve == null) return { label: "Unknown", cls: "thin" };
  if (reserve >= 50000) return { label: "Deep", cls: "deep" };
  if (reserve >= 10000) return { label: "Thin", cls: "thin" };
  return { label: "Ghost", cls: "ghost" };
}

async function gtFetch(path) {
  const url = GT + path;
  const cacheKey = "slh:" + url;
  try {
    const hit = JSON.parse(localStorage.getItem(cacheKey) || "null");
    if (hit && Date.now() - hit.t < CACHE_TTL_MS) return hit.d;
  } catch (_) { /* cache is best-effort */ }
  const resp = await fetch(url, { headers: { Accept: "application/json" } });
  if (!resp.ok) throw new Error("HTTP " + resp.status);
  const data = await resp.json();
  try { localStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), d: data })); } catch (_) { /* ignore */ }
  return data;
}

function candleChart(ohlcv) {
  if (!ohlcv || !ohlcv.length) return "<p class='note'>No OHLCV candles returned for this pool.</p>";
  const rows = [...ohlcv].reverse(); // oldest → newest
  const closes = rows.map((r) => r[4]);
  const W = 880, H = 220, P = 8;
  const min = Math.min(...closes), max = Math.max(...closes), span = max - min || 1;
  const pts = closes.map((c, i) => `${P + (i * (W - 2 * P)) / Math.max(closes.length - 1, 1)},${H - P - ((c - min) / span) * (H - 2 * P)}`).join(" ");
  return `<svg viewBox="0 0 ${W} ${H}" role="presentation"><polyline points="${pts}" fill="none" stroke="#14f195" stroke-width="2"/></svg><p class="note">Hourly close, last ${rows.length} candles (keyless OHLCV). Data: CoinGecko API.</p>`;
}

async function runXRay(address) {
  const box = $("#xray-result");
  box.hidden = false;
  box.innerHTML = "<p>Loading pool from the keyless public API…</p>";
  $("#receipt-tools").hidden = true;
  try {
    const detail = await gtFetch(`/pools/${encodeURIComponent(address)}`);
    const attr = detail?.data?.attributes || {};
    const dex = detail?.data?.relationships?.dex?.data?.id || "—";
    const created = attr.pool_created_at ? new Date(attr.pool_created_at) : null;
    const ageHours = created ? (Date.now() - created.getTime()) / 3.6e6 : null;
    const cohort = bucketOf(ageHours);
    const reserve = attr.reserve_in_usd != null ? Number(attr.reserve_in_usd) : null;
    const vol24 = attr.volume_usd?.h24 != null ? Number(attr.volume_usd.h24) : null;
    const churn = reserve && vol24 != null ? vol24 / reserve : null;
    const verdict = verdictOf(reserve);
    const pct = percentileInCohort(reserve, cohort);
    let ohlcv = [];
    try {
      const oh = await gtFetch(`/pools/${encodeURIComponent(address)}/ohlcv/hour?aggregate=1&limit=100`);
      ohlcv = oh?.data?.attributes?.ohlcv_list || [];
    } catch (_) { /* chart is optional; metrics still show */ }
    LAST_XRAY = { address, name: attr.name || address, dex, ageHours, cohort, reserve, vol24, churn, verdict: verdict.label, pct };
    box.innerHTML = `
      <h3 style="margin:0 0 4px">${esc(attr.name || "Pool")} <span class="verdict ${verdict.cls}">${verdict.label} liquidity</span></h3>
      <p class="note" style="margin:0">${esc(address)} · DEX ${esc(dex)} · created ${created ? created.toISOString() : "—"}</p>
      <div class="metric-grid">
        <div class="metric"><div class="k">Age</div><div class="v">${ageHours == null ? "—" : ageHours < 48 ? ageHours.toFixed(1) + " h" : (ageHours / 24).toFixed(1) + " d"}</div></div>
        <div class="metric"><div class="k">Reserve</div><div class="v">${fmtUSD(reserve)}</div></div>
        <div class="metric"><div class="k">24h volume</div><div class="v">${fmtUSD(vol24)}</div></div>
        <div class="metric"><div class="k">Churn (vol ÷ reserve)</div><div class="v">${churn == null ? "—" : churn.toFixed(2) + "×"}</div></div>
        <div class="metric"><div class="k">Age cohort</div><div class="v">${COHORT_LABEL[cohort] || cohort}</div></div>
        <div class="metric"><div class="k">Reserve percentile in cohort</div><div class="v">${pct ? pct.approx + " (" + pct.band + ")" : "—"}</div></div>
      </div>
      ${candleChart(ohlcv)}
      <p class="note">Cohort context from snapshot ${esc(SNAPSHOT?.meta?.snapshot_wib || "")} (n=${SNAPSHOT?.cohorts?.[cohort]?.count ?? "—"} pools in this cohort; median reserve ${fmtUSD(SNAPSHOT?.cohorts?.[cohort]?.median_reserve_usd)}). Data: CoinGecko API.</p>`;
    $("#receipt-tools").hidden = false;
  } catch (e) {
    box.innerHTML = `<p>Live lookup failed (${esc(e.message)}). The keyless public API allows only a few calls per minute — wait a moment and retry. Cohort context above still comes from the saved snapshot.</p>`;
  }
}

function receiptText(x) {
  return `Liquidity Receipt — ${x.name} (${x.dex})\nVerdict: ${x.verdict} liquidity · Reserve ${fmtUSD(x.reserve)} · 24h volume ${fmtUSD(x.vol24)} · Churn ${x.churn == null ? "—" : x.churn.toFixed(2) + "×"}\nAge cohort ${COHORT_LABEL[x.cohort] || x.cohort}, reserve percentile ${x.pct ? x.pct.approx : "—"} in cohort.\nPool: ${x.address}\nData: CoinGecko API · Solana Liquidity Half-Life`;
}

function downloadReceipt(x) {
  const c = document.createElement("canvas");
  c.width = 1200; c.height = 675;
  const g = c.getContext("2d");
  g.fillStyle = "#0b1020"; g.fillRect(0, 0, 1200, 675);
  g.fillStyle = "#14f195"; g.font = "600 30px system-ui"; g.fillText("SOLANA LIQUIDITY HALF-LIFE", 60, 80);
  g.fillStyle = "#e8edf7"; g.font = "700 54px system-ui"; g.fillText(String(x.name).slice(0, 34), 60, 160);
  g.font = "700 44px system-ui"; g.fillStyle = x.verdict === "Deep" ? "#14f195" : x.verdict === "Thin" ? "#ffb454" : "#ff6b6b";
  g.fillText(x.verdict.toUpperCase() + " LIQUIDITY", 60, 230);
  g.fillStyle = "#e8edf7"; g.font = "34px system-ui";
  const lines = [
    `Reserve: ${fmtUSD(x.reserve)}   24h volume: ${fmtUSD(x.vol24)}`,
    `Churn (vol/reserve): ${x.churn == null ? "—" : x.churn.toFixed(2) + "x"}`,
    `Age cohort: ${COHORT_LABEL[x.cohort] || x.cohort} · percentile ${x.pct ? x.pct.approx : "—"}`,
    `DEX: ${x.dex}`,
    `Pool: ${String(x.address).slice(0, 44)}…`
  ];
  lines.forEach((ln, i) => g.fillText(ln, 60, 320 + i * 52));
  g.fillStyle = "#9fb0cc"; g.font = "26px system-ui";
  g.fillText("Data: CoinGecko API · How long does long-tail liquidity survive?", 60, 620);
  const a = document.createElement("a");
  a.download = "liquidity-receipt.png";
  a.href = c.toDataURL("image/png");
  a.click();
}

async function copyText(text, statusEl) {
  try { await navigator.clipboard.writeText(text); statusEl.textContent = "Copied."; }
  catch (_) { statusEl.textContent = text; }
}

async function init() {
  const params = new URLSearchParams(location.search);
  if (params.get("embed") === "1") document.body.classList.add("embed");
  try {
    const resp = await fetch("data/snapshot.json");
    SNAPSHOT = await resp.json();
  } catch (e) {
    $("#snapshot-meta").textContent = "Snapshot file could not be loaded (" + e.message + "). Serve this folder over HTTP (GitHub Pages or a local server) — see README.";
    return;
  }
  const m = SNAPSHOT.meta;
  $("#snapshot-meta").innerHTML = `Snapshot ${esc(m.snapshot_wib)} · ${m.total_pools} Solana pools · ${esc(m.source)} · <strong>Data: CoinGecko API</strong>${m.sample_data ? ' · <span class="sample-banner">SAMPLE DATA — development only, not live</span>' : ""}`;
  survivalChart(SNAPSHOT);
  survivalTable(SNAPSHOT);
  dexChart(SNAPSHOT);
  const ex = $("#pool-examples");
  (SNAPSHOT.example_pools || []).forEach((p) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `${p.name} · ${p.dex} · ${fmtUSD(p.reserve_in_usd)}`;
    b.title = p.address;
    b.addEventListener("click", () => { $("#pool-input").value = p.address; runXRay(p.address); });
    ex.appendChild(b);
  });
  $("#pool-go").addEventListener("click", () => {
    const v = $("#pool-input").value.trim();
    if (v) runXRay(v);
  });
  $("#pool-input").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#pool-go").click(); });
  $("#receipt-png").addEventListener("click", () => { if (LAST_XRAY) downloadReceipt(LAST_XRAY); });
  $("#receipt-copy").addEventListener("click", () => { if (LAST_XRAY) copyText(receiptText(LAST_XRAY), $("#receipt-status")); });
  $("#embed-copy").addEventListener("click", () => {
    if (!LAST_XRAY) return;
    const src = `${location.origin}${location.pathname}?pool=${encodeURIComponent(LAST_XRAY.address)}&embed=1`;
    copyText(`<iframe src="${src}" width="100%" height="560" style="border:0" title="Solana Liquidity Half-Life — Pool X-Ray"></iframe>`, $("#receipt-status"));
  });
  const poolParam = params.get("pool");
  if (poolParam) { $("#pool-input").value = poolParam; runXRay(poolParam); }
}

init();
