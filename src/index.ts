import { Issue, LinearClient } from "@linear/sdk";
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

function isTinyFishMention(body: string, mentionKeyword: string, triggerLabel: string): boolean {
  const lower = body.toLowerCase();
  if (lower.includes(mentionKeyword)) return true;
  // Linear's @-autocomplete turns `@tinyfish` into `[tinyfish](https://linear.app/.../issue-label/tinyfish)`
  if (lower.includes(`[${triggerLabel.toLowerCase()}](https://linear.app/`)) return true;
  return false;
}

function hasFishReaction(reactionData: unknown): boolean {
  if (!Array.isArray(reactionData)) return false;
  return reactionData.some((r) => {
    const emoji = String((r as { emoji?: string })?.emoji ?? "").toLowerCase();
    return emoji === "tinyfish" || emoji === ":tinyfish:" || emoji === "🐟" || emoji === "fish" || emoji === ":fish:";
  });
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

  if (issueIdentifier) {
    const issue = await linear.issue(issueIdentifier);
    await runIssueWithTinyFish(linear, tinyfish, issue, labels, config, { mode: "label" });
    return;
  }

  const state = loadState();
  const processedComments = new Set<string>(state.processedCommentIds);
  const inFlight = new Set<string>();
  // Look back 30 minutes so comments posted just before starting the watcher are still picked up!
  const lookbackIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  console.log(`   Triggers active (polling every ${config.pollIntervalMs / 1000}s):`);
  console.log(`     1. Move ticket to "${config.qaStates.join('" or "')}" → Automated Live QA`);
  console.log(`     2. Comment "${config.mentionKeyword} <instructions>" → Reacts 🐟 + Live Bug Repro`);
  console.log(`     3. Add label "${config.triggerLabel}" → On-Demand Live Web Agent`);
  console.log(`   Auto-open live browser: ${config.autoOpenBrowser ? "ON" : "OFF"}\n`);

  async function pollOnce() {
    // Helper to launch each run concurrently without blocking other triggers!
    const launchParallel = (
      issue: Issue,
      options: Parameters<typeof runIssueWithTinyFish>[5]
    ) => {
      inFlight.add(issue.id);
      void runIssueWithTinyFish(linear, tinyfish, issue, labels, config, options)
        .catch((err) => {
          console.error(`Run error on [${issue.identifier}]:`, err instanceof Error ? err.message : String(err));
        })
        .finally(() => {
          inFlight.delete(issue.id);
        });
    };

    // Trigger A: Issues labeled `TinyFish`
    const labeled = await linear.issues({
      filter: { labels: { some: { id: { eq: labels.triggerId } } } },
      first: 10,
    });
    for (const issue of labeled.nodes) {
      if (inFlight.has(issue.id)) continue;
      launchParallel(issue, { mode: "label" });
    }

    // Trigger B: Issues moved to "In Review" / "Ready for QA" (without TinyFish Done or TinyFish Failed)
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

      launchParallel(issue, { mode: "review_qa" });
    }

    // Trigger C: Recent comments mentioning `@tinyfish` that haven't received a 🐟/:tinyfish: reaction yet
    const comments = await linear.comments({
      filter: { createdAt: { gte: lookbackIso } },
      first: 50,
    });
    for (const comment of comments.nodes) {
      if (processedComments.has(comment.id)) continue;
      const body = comment.body ?? "";
      if (
        body.includes("TinyFish Agent is browsing live") ||
        body.includes("TinyFish Live Web Report") ||
        body.includes("TinyFish Run ")
      ) {
        processedComments.add(comment.id);
        continue;
      }
      if (!isTinyFishMention(body, config.mentionKeyword, config.triggerLabel)) {
        continue;
      }
      if (hasFishReaction(comment.reactionData)) {
        processedComments.add(comment.id);
        continue;
      }

      const issue = await comment.issue;
      if (!issue || inFlight.has(issue.id)) continue;

      processedComments.add(comment.id);
      saveState({ processedCommentIds: Array.from(processedComments) });

      launchParallel(issue, {
        mode: "comment_mention",
        commentInstruction: body,
        triggerCommentId: comment.id,
      });
    }
  }

  await pollOnce().catch((err) => {
    console.error("Initial poll error:", err instanceof Error ? err.message : String(err));
  });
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
