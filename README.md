# TinyFish × Linear 🐟

**Turn any Linear issue into a live web-browsing AI agent.** Add the `tinyfish` label to a Linear ticket, watch a real TinyFish cloud browser execute the task on the live web, and get a structured Markdown table, raw JSON, and replay link posted straight back into the issue thread.

---

## Why Linear?

Linear is where high-velocity engineering, product, and GTM teams already live — and Linear has leaned heavily into **AI agents as first-class teammates inside issues** (coding agents, triage agents, QA agents).

The missing piece is the **live web**:
- **Competitor pricing & changelog audits** ("Check Vercel / Stripe / competitor live pricing tiers before Q1 planning")
- **Live web QA & staging verification** ("Walk through our live signup/docs flow and verify it loads cleanly")
- **Zero-API research & vendor checks** ("Pull live directory listings, live flight/travel quotes, or partner portal statuses")

Coding agents can read your repo, **but they can't drive a real browser across the 85% of the web that has no API.** **TinyFish** fills that exact gap natively inside Linear:
- **Zero context-switching:** Triggered with a single Linear label (`L` → `tinyfish`).
- **Real-time transparency:** Updates a live Linear comment step-by-step as TinyFish browses, with a clickable **Watch Live Cloud Browser ↗** link (complete with the TinyFish 🐟 cursor).
- **Structured team artifacts:** Renders arrays of extracted objects directly as clean **Markdown tables** inside Linear, plus collapsible raw JSON and the full step-by-step execution trace, then swaps the label to `tinyfish-done`.
- **Untapped ecosystem gap:** TinyFish doesn't have an official Linear integration yet, and Linear's startup/enterprise user base is a 1:1 match with TinyFish's highest-value B2B customers.

---

## How It Works

```text
Linear Issue (labeled `tinyfish`)
        │
        ▼
  linear-tinyfish watcher (@linear/sdk)
        │  1. Parses URL + natural-language goal from ticket
        │  2. Posts live "🐟 Running" comment in Linear
        ▼
  TinyFish Cloud Browser (@tiny-fish/sdk -> agent.stream)
        │  3. Streams STARTED -> STREAMING_URL -> PROGRESS -> COMPLETE
        │  4. Updates Linear comment live + opens browser viewport
        ▼
  Linear Issue Comment + Label Swap (`tinyfish` -> `tinyfish-done`)
        └─ Clean Markdown table + collapsible JSON + live replay link
```

---

## Quick Start (Under 60 Seconds)

### Prerequisites
- Node.js 20+
- A [Linear](https://linear.app) workspace + Personal API key (**Linear → Settings → Security & access → Personal API keys**)
- A [TinyFish API key](https://agent.tinyfish.ai/api-keys) *(or an existing TinyFish CLI login via `tinyfish auth`)*

### 1. Clone & install
```bash
git clone https://github.com/WilliamxJiang/linear-tinyfish.git
cd linear-tinyfish
npm install
```

### 2. Configure `.env`
```bash
cp .env.example .env
```
Add your `LINEAR_API_KEY` to `.env`. *(If you already authenticated the TinyFish CLI, `TINYFISH_API_KEY` is read automatically from `~/.tinyfish/config.json` — otherwise paste it in `.env` too.)*

### 3. Seed demo issues (optional)
```bash
npm run seed
```
This automatically creates the `tinyfish` (`#FF6700`), `tinyfish-done` (`#1B7064`), and `tinyfish-failed` labels in your Linear workspace and creates two ready-to-run demo issues (without the trigger label, so you can trigger them live).

### 4. Start the live watcher
```bash
npm run dev
```
Open any Linear issue containing a URL (like one of the seeded issues), press **`L`** to add the **`tinyfish`** label, and watch:
1. A live **🐟 TinyFish Web Agent — Running Live** comment appears in Linear within ~3 seconds.
2. The **TinyFish Live Cloud Browser** opens automatically so you can watch the 🐟 cursor work on the real website.
3. Steps stream into the Linear comment in real time.
4. When finished, the comment updates into a **✅ Completed** report with a formatted Markdown table, collapsible JSON, execution trace, and the label flips to **`tinyfish-done`**.

### One-Shot CLI Mode
You can also run a single Linear issue directly by identifier:
```bash
npm run run-issue -- ENG-12
```

---

## Writing Issues for TinyFish

Any Linear issue with a URL works — either structured or freeform:

**Structured (recommended for fastest runs):**
```markdown
URL: https://vercel.com/pricing
Goal: Extract all pricing plans (plan name, monthly price, and top 3 limits per plan). Return clean JSON with a 'plans' array.
Profile: lite
```
*(Set `Profile: stealth` for bot-protected sites.)*

**Freeform:** Just paste any URL in the issue description — `linear-tinyfish` automatically extracts the URL and uses your issue title + description as the agent's goal.

---

## Tech Stack
- **Linear SDK:** `@linear/sdk`
- **TinyFish Official TypeScript SDK:** `@tiny-fish/sdk` (`client.agent.stream` with SSE progress & live browser `streaming_url`)
- **Runtime:** TypeScript + Node.js (`tsx`)
