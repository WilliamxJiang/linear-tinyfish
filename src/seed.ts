import { LinearClient } from "@linear/sdk";
import { loadConfig } from "./config.js";
import { ensureLabels } from "./runner.js";

const DEMO_ISSUES = [
  {
    title: "Audit Vercel live pricing tiers for Q1 comparison",
    description: [
      "URL: https://vercel.com/pricing",
      "Goal: Extract all pricing plans (plan name, monthly price, and top 3 limits/features per plan). Do not click into checkout or signup flows. Return clean JSON with a 'plans' array.",
    ].join("\n"),
  },
  {
    title: "Find cheapest one-way flights YYZ → RAK (Google Flights)",
    description: [
      "URL: https://www.google.com/travel/flights?q=Flights%20to%20RAK%20from%20YYZ%20on%202027-01-20%20oneway",
      "Goal: Wait for the flight results to load, sort by Price (cheapest first) if needed, and extract the 5 cheapest flights with airline, departure_time, arrival_time, duration, stops, and price. Do not click into booking pages. Return JSON with a 'flights' array.",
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

  console.log(`\n🌱 Seeding ${DEMO_ISSUES.length} demo issues into Linear team "${team.name}" (${team.key})...`);
  console.log(`   (Created WITHOUT the "${config.triggerLabel}" label so you can trigger them live on video!)\n`);

  for (const item of DEMO_ISSUES) {
    const payload = await linear.createIssue({
      teamId: team.id,
      title: item.title,
      description: item.description,
    });
    const created = await payload.issue;
    if (created) {
      console.log(`   ✓ [${created.identifier}] ${created.title}`);
      console.log(`     ${created.url}`);
    }
  }

  console.log(`\nNext: Run \`npm run dev\`, open one of the issues above in Linear, and add the "${config.triggerLabel}" label!`);
}

main().catch((err) => {
  console.error("\n❌ Seed failed:", err instanceof Error ? err.message : String(err));
  process.exit(1);
});
