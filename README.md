# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/youngkhalee/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/youngkhalee/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

# LaunchScope — Token Launch Radar

LaunchScope answers one question: **which pre-token protocol is worth farming next, and what do I do about it?**

It scans the whole sealed DefiLlama snapshot (758 protocols), sets aside the ones whose token already trades, and ranks **226 protocols with no token yet** by implied launch value — all 40 house-watchlist protocols plus **186 early finds below the $50M watchlist floor**, with no cap and no hand-picked names. Run it on a future snapshot and the same function ranks protocols that do not exist yet. That is what makes it a radar, not a table.

## The model (radar-2)

One function of the snapshot's own figures scores every row — no name is ever special-cased:

```
implied = round( tvl × 0.30
               × (1 + clamp(change_7d, −50, 100) / 100 × 0.55)
               × (0.55 + min(age_days, 1095) / 1095 × 0.50)
               × (1 + 0.04 × min(chains − 1, 4)) )
```

TVL for scale, 7-day growth for momentum, age with no token for maturity, chain count for launch breadth. Each row also carries an **opportunity score** (log-value percentile plus momentum), a **confidence grade** (high only when age and growth are both actually reported) and a **risk label** (fragile when TVL falls 20%+ in a week) — so a strong number built on missing data says so.

## The dashboard

A dark, information-dense trading terminal that renders fully offline:

- **Ranked board** — sortable by rank, TVL, 7-day trend, age, score and implied value, with trend bars, score badges, risk labels and watchlist/early tags on every row.
- **Alerts** — the week's biggest riser, the strongest young early signal, and the fastest cooler, each opening its detail view.
- **Breakdowns** — pre-token TVL by category (bar chart) and chain surface chips that filter the board on click.
- **Filters** — full-text search, category and chain selects, All / Watchlist / Early / Live-token tabs, and a personal ★ watchlist.
- **Model sandbox** — drag the base multiple or growth weight and the whole board reprices and re-ranks live in the page; `board.json` always keeps the stated constants.
- **Detail view for every protocol** — the full implied-value equation (recomputed in the page and checked against `board.json`), peer comparison against its category median, radar signals, and a **7-step farm plan** with a concrete action, cost and time for each step, derived from the protocol's own category, chains, TVL and age.
- **Live-token view** — protocols that already trade, set aside at the market's own value as the comparison set.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
# writes out/board.json, out/data.js, out/dashboard/, out/screenshots/, out/dossier.json
# then open out/dashboard/index.html in a browser
```

Node.js 22.18+, standard library only — no install, no build step, no network.

## Layout

- `main.ts` — entrypoint: snapshot in, board + dashboard data + dossier out
- `lib/model.ts` — the radar-2 model, board builder, farm-plan derivation, gate self-check
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte as the kit ships it
- `dashboard/` — the static page (`index.html`, `app.css`, `app.js`)
- `screenshots/` — the board, a protocol detail view, and a filtered (Dexs · Early) view

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
