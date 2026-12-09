# Solana Liquidity Half-Life

**How long does long-tail liquidity actually survive?**

Price dashboards show what a token costs *now*. They don't answer the question
that decides losses on Solana's long tail: how long does a new pool's liquidity
stay deep enough to exit, which venues produce pools that last, and is *this*
pool already a ghost? Solana Liquidity Half-Life measures liquidity survival
directly from CoinGecko onchain pool data.

Built for the CoinGecko × Superteam **Long Tail** hackathon (Analytics, Data &
Media track). **Data: CoinGecko API.**

## What it does

1. **Cohort survival curves** — Solana pools grouped by age (0–24h, 1–7d,
   7–30d, 30d+); for each cohort, the share of pools still holding ≥ $1k /
   $10k / $50k reserve, median reserve, and median 24h volume. A tracked
   cohort of 200 day-1 pool addresses is re-read daily (9–15 Dec 2026), so
   reserve decay is measured on the *same* pools over time, not only in
   cross-section.
2. **DEX breakdown** — the same survival shares per DEX (Pump.fun, PumpSwap,
   Raydium, Orca, Meteora, …) with sample sizes printed, so launchpad/venue
   quality is comparable at a glance.
3. **Pool X-Ray** — paste a Solana pool address (or pick a live example) for
   age, reserve, 24h churn (volume ÷ reserve), its reserve percentile inside
   its own age cohort, an hourly OHLCV chart, and a transparent verdict
   (Deep ≥ $50k · Thin $10k–$50k · Ghost < $10k).
4. **Liquidity Receipt + embed** — export any X-Ray as a 1200×675 PNG card or
   share text, or embed the X-Ray in an article with
   `?pool={address}&embed=1`. Attribution "Data: CoinGecko API" appears on
   every card and embed.

Day-1 finding (9 Dec 2026 snapshot, 1,263 pools after same-morning
deep-paging across listings and 40+ DEX routes): pools under 24h old have a
median reserve of ~$1,196 and only 11.9% (63/530) hold ≥ $10k, while 44.2%
(46/104) of 1–7d pools and 68.1% (47/69) of 7–30d pools do — with
survivorship bias stated openly on the Methodology page (older cohorts only
contain pools that still exist). The tracked day-1 cohort already shows
decay within ~71 minutes: all 200 addresses returned on re-read, 69.5% had
lower reserve, the ≥ $10k share fell from 28.3% to 23.2% (paired, n=198),
and 11 pools that held ≥ $1k at baseline reported < $1. That is a 71-minute
window, not a half-life — the daily series through 15 Dec is the product.

## Run it

Static site — no build step, no backend.

```bash
# 1) Serve the folder (any static server works; GitHub Pages in production)
python3 -m http.server 8000
# open http://localhost:8000

# 2) (Optional) Refresh the snapshot data
cp .env.example .env        # put YOUR CoinGecko key in .env, or leave empty for keyless
python3 scripts/snapshot.py # writes data/snapshot.json + data/archive/
```

`scripts/snapshot.py` is Python-3 stdlib only. With `COINGECKO_API_KEY` set it
samples cohorts in a balanced way from the CoinGecko onchain megafilter;
without a key it falls back to the keyless public GeckoTerminal API at a
polite pace. In production, `.github/workflows/snapshot.yml` runs it every
6 hours with the key stored as a GitHub Actions secret and commits only the
resulting JSON.

## How Coingecko API is used

CoinGecko data is the product's core, not a decoration:

- **Cohort survival + DEX breakdown** come from scheduled snapshots of
  onchain pool data: the Analyst **megafilter**
  (`GET https://pro-api.coingecko.com/api/v3/onchain/pools/megafilter`,
  `networks=solana`, per-cohort `pool_created_hour_min/max`,
  `include=base_token,dex`) when the key is active, and the keyless public
  GeckoTerminal endpoints (`/networks/solana/new_pools`, `/pools`,
  `/trending_pools`, `/dexes/{dex}/pools`) as fallback. Reserve
  (`reserve_in_usd`), 24h volume, creation time, and DEX relation drive every
  statistic on the page.
- **Longitudinal tracked cohort**: the 200 day-1 addresses are re-read via
  `/networks/solana/pools/multi/{addresses}` on every snapshot run, producing
  a true decay series per pool.
- **Pool X-Ray (live, in-browser)** uses the keyless public endpoints
  `/networks/solana/pools/{address}` and
  `/networks/solana/pools/{address}/ohlcv/hour`, cached in localStorage for
  5 minutes. The paid key is *never* shipped to the browser.
- Key safety: the key exists only as a GitHub Actions secret
  (`COINGECKO_API_KEY`); the workflow greps its own output for key-shaped
  strings before committing, and `.env.example` contains no real key.

## How Solana is used

The product is built entirely on Solana onchain data: every pool, reserve,
trade-volume, and OHLCV figure is a Solana mainnet liquidity pool (Pump.fun,
PumpSwap, Raydium, Orca, Meteora, …) indexed by CoinGecko's onchain
endpoints. Pool age is derived from onchain creation time, cohort survival
measures how Solana pool reserves decay after launch, and Pool X-Ray resolves
any Solana pool address to its live onchain state. No wallet connection is
required — the Solana integration is the onchain data itself, which is the
subject of every chart, verdict, and receipt.

## Methodology & honesty notes

- Cross-sectional cohorts are survivorship-skewed: dead pools vanish from
  listings, so older-cohort survival is an upper bound. The tracked cohort
  (same 200 addresses re-read daily, including collapsed ones) is the
  bias-controlled measurement.
- Keyless pagination caps at page 10 (`new_pools`/`pools` return HTTP 401
  beyond), and Solana creates pools so fast that even `new_pools` page 10 is
  minutes old — middle cohorts keyless come from activity-ranked listings.
  The megafilter's age-balanced sampling replaces this when the key is
  active. Every figure on the site prints its sample size.
- No fabricated data: all numbers come from saved snapshot JSON regenerated
  by `scripts/snapshot.py` from API responses archived under `data/archive/`.
  Any development placeholder would be labelled "SAMPLE DATA — development
  only, not live" (none are shipped).

## Screenshots

Day-1 evening snapshot (9 Dec 2026, 20:15 WIB — 1,283 pools; the live site
updates every 6 hours, so figures move):

![Cohort survival curves](assets/survival-curves.png)

![DEX breakdown](assets/dex-breakdown.png)

Pool X-Ray below uses the real UBF / SOL pool reading fetched 9 Dec 2026
20:43 WIB (44 hourly candles); on the live site the same lookup fetches
current data in the browser.

![Pool X-Ray](assets/pool-xray.png)

## Repo layout

```
index.html                  static site (Survival, DEX, X-Ray, Methodology)
style.css, app.js           vanilla front end, SVG charts, canvas receipt
data/snapshot.json          latest snapshot the site renders
data/baseline.json          immutable day-1 manifest (counts + address hash)
data/baseline-reserves.json day-1 reserve per tracked address (decay pairing)
data/tracked-addresses.json 200 day-1 addresses re-read every run
data/archive/               dated raw snapshots (audit trail)
scripts/snapshot.py         snapshot builder (megafilter + keyless fallback)
assets/                     README screenshots (day-1 snapshot)
.github/workflows/snapshot.yml  6-hourly snapshot job (secret key, keyless fallback)
.env.example                COINGECKO_API_KEY= (never commit a real key)
```

Data: CoinGecko API. Not financial advice — liquidity can vanish between
snapshots.
