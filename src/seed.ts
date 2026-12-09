import { LinearClient } from "@linear/sdk";
import { loadConfig } from "./config.js";
import { ensureLabels } from "./runner.js";

const DEMO_ISSUES = [
  {
    title: "QA: Verify live pricing tiers & interactive cards on vercel.com/pricing",
    description: [
      "URL: https://vercel.com/pricing",
      "",
      "Acceptance Criteria:",
      "- [ ] Page loads cleanly with Hobby, Pro, and Enterprise plans visible",
      "- [ ] Pro plan displays clear monthly pricing ($20/mo)",
      "- [ ] Each tier lists its key included features and a working primary CTA button",
      "",
      "(Drag this ticket to **In Review** to trigger TinyFish Live QA automatically!)",
    ].join("\n"),
  },
  {
    title: "Bug Repro: Verify live search & AI filter on Y Combinator company directory",
    description: [
      "URL: https://www.ycombinator.com/companies",
      "",
      "Customer / PM Report:",
      "Verify that typing 'agent' into the directory search returns live matching YC companies with batch tags and one-line descriptions.",
      "",
      "(Comment `@tinyfish reproduce this and extract the top 5 matching companies` to trigger live reproduction!)",
    ].join("\n"),
  },
];

async function main() {
  const config = loadConfig();
  const linear = new LinearClient({ apiKey: config.linearApiKey });
  await ensureLabels(linear, config);

  const teams = await linear.teams({ first: 5 });
  const team = teams.nodes[0];
  if (!team) {
    throw new Error("No Linear team found in this workspace.");
  }

  // Ensure an "In Review" state exists so drag-to-In-Review works out of the box
  const states = await team.states();
  let inProgressState = states.nodes.find((s) => s.name.toLowerCase() === "in progress") ?? states.nodes.find((s) => s.type === "started");
  const hasInReview = states.nodes.some((s) =>
    ["in review", "ready for qa"].includes(s.name.toLowerCase())
  );
  if (!hasInReview) {
    try {
      await linear.createWorkflowState({
        teamId: team.id,
        name: "In Review",
        type: "started",
        color: "#F2C94C",
      });
      console.log(`✨ Created Linear workflow state "In Review"`);
    } catch {
      // Non-fatal if workspace restricts state creation
    }
  }

  console.log(`\n🌱 Seeding ${DEMO_ISSUES.length} QA & Bug Repro demo issues into "${team.name}" (${team.key})...\n`);

  for (const item of DEMO_ISSUES) {
    const payload = await linear.createIssue({
      teamId: team.id,
      title: item.title,
      description: item.description,
      stateId: inProgressState?.id,
    });
    const created = await payload.issue;
    if (created) {
      console.log(`   ✓ [${created.identifier}] ${created.title}`);
      console.log(`     ${created.url}`);
    }
  }

  console.log(`\nNext: Run \`npm run dev\`, then:`);
  console.log(`  • Drag the QA ticket into "In Review" on your Linear board, OR`);
  console.log(`  • Comment "@tinyfish reproduce this" on the Bug Repro ticket!`);
}

main().catch((err) => {
  console.error("\n❌ Seed failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
