import { LinearClient } from "@linear/sdk";
import { TinyFish } from "@tiny-fish/sdk";
import * as fs from "fs";
import * as path from "path";
import { loadConfig } from "./config.js";
import { ensureLabels, runIssueWithTinyFish } from "./runner.js";

const STATE_FILE = path.join(process.cwd(), ".tinyfish-state.json");

interface PersistedState {
  processedCommentIds: string[];
}

function loadState(): PersistedState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const data = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8")) as Partial<PersistedState>;
      return { processedCommentIds: data.processedCommentIds ?? [] };
    }
  } catch {
    // Ignore corrupt state file
  }
  return { processedCommentIds: [] };
}

function saveState(state: PersistedState) {
  fs.writeFileSync(
    STATE_FILE,
    JSON.stringify({ processedCommentIds: state.processedCommentIds.slice(-200) }, null, 2)
  );
}

function parseArgs() {
  const args = process.argv.slice(2);
  let issueIdentifier: string | undefined;
  let once = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--issue" && args[i + 1]) {
      issueIdentifier = args[++i];
    } else if (args[i] === "--once") {
      once = true;
    } else if (!args[i].startsWith("-")) {
      issueIdentifier = args[i];
    }
  }
  return { issueIdentifier, once };
}

async function main() {
  const config = loadConfig();
  const { issueIdentifier, once } = parseArgs();

  const linear = new LinearClient({ apiKey: config.linearApiKey });
  const tinyfish = new TinyFish({ apiKey: config.tinyfishApiKey });

  const viewer = await linear.viewer;
  console.log(`\n🐟 TinyFish × Linear Agent Bridge`);
  console.log(`   Connected to Linear as: ${viewer.name} (${viewer.email})`);

  const labels = await ensureLabels(linear, config);

  // One-shot mode for a specific Linear issue identifier (e.g. `npm run run-issue -- TIN-5`)
  if (issueIdentifier) {
    const issue = await linear.issue(issueIdentifier);
    await runIssueWithTinyFish(linear, tinyfish, issue, labels, config, { mode: "label" });
    return;
  }

  const state = loadState();
  const processedComments = new Set<string>(state.processedCommentIds);
  const inFlight = new Set<string>();
  const startedAtIso = new Date().toISOString();

  // Pre-mark any existing @tinyfish comments created before startup so we only react to NEW mentions
  try {
    const recentComments = await linear.comments({ first: 50 });
    for (const c of recentComments.nodes) {
      processedComments.add(c.id);
    }
    saveState({ processedCommentIds: Array.from(processedComments) });
  } catch {
    // Non-fatal
  }

  console.log(`   Triggers active (polling every ${config.pollIntervalMs / 1000}s):`);
  console.log(`     1. Move ticket to "${config.qaStates.join('" or "')}" → Automated Live QA`);
  console.log(`     2. Comment "${config.mentionKeyword} <instructions>" → Live Bug Repro`);
  console.log(`     3. Add label "${config.triggerLabel}" → On-Demand Live Web Agent`);
  console.log(`   Auto-open live browser: ${config.autoOpenBrowser ? "ON" : "OFF"}\n`);

  async function pollOnce() {
    // Trigger A: Issues labeled `tinyfish`
    const labeled = await linear.issues({
      filter: { labels: { some: { id: { eq: labels.triggerId } } } },
      first: 10,
    });
    for (const issue of labeled.nodes) {
      if (inFlight.has(issue.id)) continue;
      inFlight.add(issue.id);
      try {
        await runIssueWithTinyFish(linear, tinyfish, issue, labels, config, { mode: "label" });
      } finally {
        inFlight.delete(issue.id);
      }
    }

    // Trigger B: Issues moved to "In Review" / "Ready for QA" (without tinyfish-done or tinyfish-failed)
    const activeIssues = await linear.issues({
      filter: {
        state: {
          name: { in: ["In Review", "Ready for QA", "In review", "Ready for qa"] },
        },
      },
      first: 15,
    });
    for (const issue of activeIssues.nodes) {
      if (inFlight.has(issue.id)) continue;
      const issueLabels = await issue.labels();
      const labelIds = new Set(issueLabels.nodes.map((l) => l.id));
      if (labelIds.has(labels.doneId) || labelIds.has(labels.failedId)) continue;

      inFlight.add(issue.id);
      try {
        await runIssueWithTinyFish(linear, tinyfish, issue, labels, config, { mode: "review_qa" });
      } finally {
        inFlight.delete(issue.id);
      }
    }

    // Trigger C: New comments mentioning `@tinyfish`
    const comments = await linear.comments({
      filter: { createdAt: { gte: startedAtIso } },
      first: 25,
    });
    for (const comment of comments.nodes) {
      if (processedComments.has(comment.id)) continue;
      const body = comment.body ?? "";
      // Ignore TinyFish's own generated comments
      if (body.includes("TinyFish Agent is browsing live") || body.includes("TinyFish Live Web Report")) {
        processedComments.add(comment.id);
        continue;
      }
      if (!body.toLowerCase().includes(config.mentionKeyword)) {
        processedComments.add(comment.id);
        continue;
      }

      const issue = await comment.issue;
      if (!issue || inFlight.has(issue.id)) continue;

      processedComments.add(comment.id);
      saveState({ processedCommentIds: Array.from(processedComments) });

      inFlight.add(issue.id);
      try {
        await runIssueWithTinyFish(linear, tinyfish, issue, labels, config, {
          mode: "comment_mention",
          commentInstruction: body,
        });
      } finally {
        inFlight.delete(issue.id);
      }
    }
  }

  await pollOnce();
  if (once) return;

  setInterval(() => {
    void pollOnce().catch((err) => {
      console.error("Poll error:", err instanceof Error ? err.message : String(err));
    });
  }, config.pollIntervalMs);
}

main().catch((err) => {
  console.error("\n❌ Fatal:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
