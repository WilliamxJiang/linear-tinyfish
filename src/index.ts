import { LinearClient } from "@linear/sdk";
import { TinyFish } from "@tiny-fish/sdk";
import { loadConfig } from "./config.js";
import { ensureLabels, runIssueWithTinyFish } from "./runner.js";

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

  // One-shot mode for a specific Linear issue identifier (e.g. `npm run run-issue -- ENG-12`)
  if (issueIdentifier) {
    const issue = await linear.issue(issueIdentifier);
    await runIssueWithTinyFish(linear, tinyfish, issue, labels, config);
    return;
  }

  console.log(`   Watching for issues labeled "${config.triggerLabel}" every ${config.pollIntervalMs / 1000}s...`);
  console.log(`   Auto-open live browser: ${config.autoOpenBrowser ? "ON" : "OFF"}`);
  console.log(`   Tip: Add the "${config.triggerLabel}" label to any Linear issue with a URL to trigger TinyFish!\n`);

  const inFlight = new Set<string>();

  async function pollOnce() {
    const result = await linear.issues({
      filter: {
        labels: { some: { id: { eq: labels.triggerId } } },
      },
      first: 10,
    });

    for (const issue of result.nodes) {
      if (inFlight.has(issue.id)) continue;
      inFlight.add(issue.id);
      try {
        await runIssueWithTinyFish(linear, tinyfish, issue, labels, config);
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
