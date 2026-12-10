# TinyFish × Linear 🐟

**Turn Linear into an autonomous live-web QA & bug-reproduction engine.** Drag a ticket into **In Review**, comment **`@tinyfish`** on a customer bug report, or add the **`TinyFish`** label: TinyFish spins up a real cloud browser, executes the steps on the live web, attaches a native Linear link card with the TinyFish icon, and posts a clean Pass/Fail Markdown table + browser replay link straight back into the issue.

> **65-Second Demo Video:** [Watch on YouTube ↗](https://youtu.be/X4B-KiAuV9U)
> **Uncut End-to-End Screen Recording (No Cuts):** [Watch the full live run on Google Drive ↗](https://drive.google.com/file/d/1iOf-9knuMg0iRZDAnXuzTwHFE0wuPTQs/view?usp=sharing)

---

## Why Linear?

Linear is where high-velocity engineering, product, and GTM teams already live: and Linear has leaned heavily into **AI agents as first-class teammates inside issues** (coding agents, triage agents, QA agents).

The missing piece is the **live web**:
- **Live Production & Staging QA on Ticket Move:** Drag a ticket to **`In Review`** → TinyFish opens the staging/prod URL, walks through the acceptance criteria in a real browser (no brittle Playwright scripts to maintain), and posts a structured Pass/Fail table + replay link.
- **Customer Bug Reproduction on `@tinyfish` Mention:** Support creates a Linear bug ticket → an engineer comments **`@tinyfish reproduce this`** → TinyFish executes the exact steps live and attaches structured reproduction findings + browser replay before the engineer even opens their IDE.
- **Zero-API Competitor & Vendor Audits:** Label any planning ticket **`tinyfish`** → TinyFish checks live pricing pages, changelogs, or directories and drops a clean Markdown table into Linear.

Coding agents can read your repo, **but they can't drive a real browser across the 85% of the web that has no API.** **TinyFish** fills that exact gap natively inside Linear:
- **3 Zero-Friction Native Triggers:** Move to **`In Review` / `Ready for QA`**, mention **`@tinyfish`** in any comment, or apply the orange **`tinyfish`** label.
- **Real-time transparency:** Updates a live Linear comment step-by-step and attaches a native **Linear Attachment Card** with the TinyFish icon linking straight to the live cloud browser (complete with the TinyFish 🐟 cursor).
- **Clean Linear-native output:** Renders clean **Markdown tables** with Linear-native collapsible toggles (`+++`) for Execution Trace and Raw JSON, then automatically updates the label (`tinyfish-done` / `tinyfish-failed`) and workflow state.
- **Untapped ecosystem gap:** TinyFish doesn't have an official Linear integration yet, and Linear's startup/enterprise user base is a 1:1 match with TinyFish's highest-value B2B customers.

---

## How It Works

```text
Linear Issue (Dragged to `In Review`, `@tinyfish` comment, or `TinyFish` label)
        │
        ▼
  linear-tinyfish watcher (@linear/sdk)
        │  1. Parses URL + acceptance criteria / goal from ticket
        │  2. Reacts `:tinyfish:` on mention & posts live running comment
        ▼
  TinyFish Cloud Browser (@tiny-fish/sdk -> agent.stream)
        │  3. Streams STARTED -> STREAMING_URL -> PROGRESS -> COMPLETE
        │  4. Attaches native Linear TinyFish card + opens live browser viewport
        ▼
  Linear Issue Updated Automatically
        └─ Clean Pass/Fail Markdown table + collapsible trace/JSON
           + auto-checked `- [x]` acceptance criteria + `TinyFish Done` + `Done`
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
Add your `LINEAR_API_KEY` to `.env`. *(If you already authenticated the TinyFish CLI, `TINYFISH_API_KEY` is read automatically from `~/.tinyfish/config.json`: otherwise paste it in `.env` too.)*

### 3. Seed demo issues (optional)
```bash
npm run seed
```
This automatically creates the **`TinyFish`** (`#FF6700`), **`TinyFish Done`** (`#1B7064`), and **`TinyFish Failed`** labels, ensures an **`In Review`** workflow state exists, and seeds two ready-to-run QA & Bug Repro issues in **In Progress**.

### 4. Start the live watcher
```bash
npm run dev
```
Trigger TinyFish directly inside Linear in any of 3 ways:
1. **Live QA:** Drag any ticket with a URL + acceptance criteria into **`In Review`** (or **`Ready for QA`**).
2. **Bug Reproduction:** Comment **`@tinyfish reproduce this`** on any issue: it reacts with `:tinyfish:` (or `🐟`) and runs the steps live.
3. **On-Demand Audit:** Press **`L`** and add the orange **`TinyFish`** label.

Watch what happens automatically:
- A live **`:tinyfish:` TinyFish Agent is browsing live…** comment appears and updates step-by-step.
- A native **Linear Attachment Card** with the TinyFish icon links straight to the live cloud browser (and auto-opens on macOS so you can watch the 🐟 cursor work live).
- On completion, the comment updates into a clean **Markdown Pass/Fail table** with collapsible Execution Trace & Raw JSON (`+++`), acceptance criteria checkboxes flip `- [ ]` → `- [x]`, the label swaps to **`TinyFish Done`**, and the ticket moves to **`Done`**.

### One-Shot CLI Mode
You can also run a single Linear issue directly by identifier:
```bash
npm run run-issue -- ENG-12
```

---

## Writing Issues for TinyFish

Any Linear issue with a URL works: either structured or freeform:

**Structured (recommended for fastest runs):**
```markdown
URL: https://vercel.com/pricing
Goal: Extract all pricing plans (plan name, monthly price, and top 3 limits per plan). Return clean JSON with a 'plans' array.
Profile: lite
```
*(Set `Profile: stealth` for bot-protected sites.)*

**Freeform:** Just paste any URL in the issue description: `linear-tinyfish` automatically extracts the URL and uses your issue title + description as the agent's goal.

---

## Tech Stack
- **Linear SDK:** `@linear/sdk`
- **TinyFish Official TypeScript SDK:** `@tiny-fish/sdk` (`client.agent.stream` with SSE progress & live browser `streaming_url`)
- **Runtime:** TypeScript + Node.js (`tsx`)
