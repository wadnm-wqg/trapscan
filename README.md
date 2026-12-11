# TrapScan

**A live Solana pool scanner that scores traps before you trade.**

[Live site](https://trapscan-ftqinp9pg78.qoder.zone) · built for the **Long Tail: Trading & Financial Markets with Coingecko Data** hackathon by CoinGecko × Superteam.

## What it does

Solana's volume leaderboards are trivially gamed: a pool can trade $40M against $0.29 of liquidity, print a -96% "chart", and rank first. Trapscan flips the question from *what is trading* to *what is safe to touch*:

- **Trap score (0–100)** for every pool, blending six live signals:
  - volume/liquidity churn (35 pts) — wash-trading fingerprint
  - thin book (≤20 pts) — under $5K/$20K/$50K liquidity
  - sell wall (≤15 pts) — 24h sells vs buys
  - dump / parabolic pump (≤18 pts) — price action extremes
  - fresh pool (≤10 pts) — under 6h old
  - quiet book (10 pts) — under 20 trades in 24h
- **Exit calculator** — enter a position size and see the estimated price impact of exiting, plus the largest exit that stays under 2% impact. Assumes a constant-product book with half the pool's USD liquidity per side.
- **Live scan** of Solana's top-volume, trending and new pools (pumpswap, raydium, orca, meteora, …), deduped and normalized, refreshed every 60s, with retry/backoff for rate limits.
- **Trader card** — one click copies a share-ready summary for any pool.
- Filters (traps / watch / clean / fresh), search, sorting, and shareable pool links (`?pool=<address>`).

## Why it matters

The Long Tail hackathon brief asks for insight behind the numbers, not the numbers. Trapscan's thesis: **on Solana, liquidity is the only honest number.** Volume can be faked at near-zero cost; the depth of the book cannot. The exit calculator turns that thesis into an action a trader can take before signing a swap.

## Data

All data comes from CoinGecko's onchain API (GeckoTerminal mirror, no key required):

- `GET /networks/solana/pools?sort=h24_volume_usd_desc&include=base_token`
- `GET /networks/solana/trending_pools?include=base_token`
- `GET /networks/solana/new_pools?include=base_token`

Each pool ships price, 1h/24h change, 24h volume, `reserve_in_usd`, buy/sell counts and `pool_created_at` — everything the score needs, computed client-side.

## Run locally

```bash
node dev/server.mjs   # http://localhost:4174
```

No build step, no dependencies — plain HTML/CSS/ES modules. The browser talks to the API directly.

## Structure

```
web/        index.html · styles.css · app.js (UI) · core.js (scoring + formatting) · api.js (fetch + retry)
dev/        server.mjs (static preview)
docs/       screenshots
```

## Related projects

- [TokenCheck](https://tokencheck-ftqinp9pg78.qoder.zone) — plain-language risk card for any Solana token
- [SolBrief](https://solbrief-ftqinp9pg78.qoder.zone) — daily on-chain brief with wash-trade flags

## Disclaimer

Research tool, not financial advice. Scores are heuristics on live data; always verify before trading.
