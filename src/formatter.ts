export function formatRunningComment(params: {
  url: string;
  goal: string;
  browserProfile: "lite" | "stealth";
  runId?: string;
  streamingUrl?: string;
  steps: string[];
  elapsedSec: number;
}): string {
  const lines: string[] = [
    `### 🐟 TinyFish Web Agent — Running Live`,
    ``,
    `**Target:** ${params.url} · **Profile:** \`${params.browserProfile}\` · **Elapsed:** \`${params.elapsedSec}s\``,
    `> **Goal:** ${params.goal}`,
  ];

  if (params.streamingUrl) {
    lines.push(``, `🔴 **[Watch Live Cloud Browser ↗](${params.streamingUrl})**`);
  }

  lines.push(``, `**Live Steps (${params.steps.length}):**`);
  if (params.steps.length === 0) {
    lines.push(`- Booting cloud browser and opening target page…`);
  } else {
    params.steps.forEach((s, i) => {
      lines.push(`${i + 1}. ${s}`);
    });
  }

  if (params.runId) {
    lines.push(``, `<sub>TinyFish Run ID: \`${params.runId}\`</sub>`);
  }

  return lines.join("\n");
}

function renderValue(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "object") return `\`${JSON.stringify(val)}\``;
  return String(val).replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export function formatStructuredResult(result: Record<string, unknown> | null | undefined): string {
  if (!result || Object.keys(result).length === 0) {
    return "_No structured result returned._";
  }

  const sections: string[] = [];

  for (const [key, value] of Object.entries(result)) {
    const heading = key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

    if (Array.isArray(value) && value.length > 0 && typeof value[0] === "object" && value[0] !== null) {
      // Render clean Markdown table for arrays of objects!
      const objects = value as Record<string, unknown>[];
      const cols = Array.from(
        new Set(objects.flatMap((obj) => Object.keys(obj)))
      ).slice(0, 6);

      sections.push(`#### ${heading} (${objects.length})`);
      sections.push(`| ${cols.map((c) => c.replace(/_/g, " ")).join(" | ")} |`);
      sections.push(`| ${cols.map(() => "---").join(" | ")} |`);
      for (const obj of objects) {
        sections.push(`| ${cols.map((c) => renderValue(obj[c])).join(" | ")} |`);
      }
      sections.push(``);
    } else if (Array.isArray(value)) {
      sections.push(`#### ${heading} (${value.length})`);
      for (const item of value) {
        sections.push(`- ${renderValue(item)}`);
      }
      sections.push(``);
    } else if (value && typeof value === "object") {
      sections.push(`#### ${heading}`);
      sections.push("```json");
      sections.push(JSON.stringify(value, null, 2));
      sections.push("```");
      sections.push(``);
    } else {
      sections.push(`- **${heading}:** ${renderValue(value)}`);
    }
  }

  return sections.join("\n").trim();
}

export function formatCompletedComment(params: {
  url: string;
  goal: string;
  browserProfile: "lite" | "stealth";
  runId?: string;
  streamingUrl?: string;
  steps: string[];
  durationSec: number;
  result?: Record<string, unknown> | null;
  error?: string;
  status: "COMPLETED" | "FAILED" | "CANCELLED";
}): string {
  const header =
    params.status === "COMPLETED"
      ? `### ✅ TinyFish Web Agent — Completed in ${params.durationSec}s`
      : `### ❌ TinyFish Web Agent — ${params.status} (${params.durationSec}s)`;

  const lines: string[] = [
    header,
    ``,
    `**Target:** ${params.url} · **Steps:** \`${params.steps.length}\` · **Profile:** \`${params.browserProfile}\``,
  ];

  if (params.streamingUrl) {
    lines.push(`**Live Browser Session:** [Open Replay / Stream ↗](${params.streamingUrl})`);
  }

  lines.push(``);

  if (params.status === "COMPLETED") {
    lines.push(formatStructuredResult(params.result));
    if (params.result && Object.keys(params.result).length > 0) {
      lines.push(
        ``,
        `<details>`,
        `<summary>Raw Structured JSON</summary>`,
        ``,
        "```json",
        JSON.stringify(params.result, null, 2),
        "```",
        `</details>`
      );
    }
  } else {
    lines.push(`**Error:** \`${params.error ?? "Unknown error"}\``);
  }

  if (params.steps.length > 0) {
    lines.push(
      ``,
      `<details>`,
      `<summary>Execution Trace (${params.steps.length} live browser steps)</summary>`,
      ``,
      ...params.steps.map((s, i) => `${i + 1}. ${s}`),
      `</details>`
    );
  }

  if (params.runId) {
    lines.push(``, `<sub>Powered by TinyFish Web Agent · Run ID: \`${params.runId}\`</sub>`);
  }

  return lines.join("\n");
}
