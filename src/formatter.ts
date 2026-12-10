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
    `### :tinyfish: TinyFish Agent is browsing live…`,
    ``,
    `**Target:** ${params.url} · **Elapsed:** \`${params.elapsedSec}s\``,
  ];

  if (params.streamingUrl) {
    lines.push(`**Live Browser:** 🌊 [Watch Agent Live ↗](${params.streamingUrl})`);
  }

  lines.push(``);
  if (params.steps.length === 0) {
    lines.push(`- 🌊 Booting cloud browser and loading page…`);
  } else {
    const recent = params.steps.slice(-5);
    const startIdx = params.steps.length - recent.length;
    recent.forEach((s, i) => {
      lines.push(`${startIdx + i + 1}. ${s}`);
    });
  }

  return lines.join("\n");
}

function renderTableCell(val: unknown): string {
  if (val === null || val === undefined || val === "") return " - ";
  if (typeof val === "boolean") return val ? "🫧 Yes" : "🪝 No";
  if (typeof val === "string") {
    const upper = val.trim().toUpperCase();
    if (upper === "PASS" || upper === "PASSED") return "🫧 PASS";
    if (upper === "FAIL" || upper === "FAILED") return "🪝 FAIL";
  }
  if (Array.isArray(val)) return val.map((v) => String(v)).join(", ");
  if (typeof val === "object") return Object.values(val as Record<string, unknown>).join(" · ");
  return String(val).replace(/\|/g, "\\|").replace(/\n+/g, " ");
}

function renderProse(val: unknown): string {
  if (val === null || val === undefined || val === "") return " - ";
  if (typeof val === "boolean") return val ? "✅ Yes" : "❌ No";
  return String(val).trim();
}

function humanizeKey(key: string): string {
  return key
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatStructuredResult(result: Record<string, unknown> | null | undefined): string {
  if (!result || Object.keys(result).length === 0) {
    return "_No structured findings returned._";
  }

  // If TinyFish returned a single prose/markdown `result` field, render it cleanly with full line breaks!
  const keys = Object.keys(result);
  if (keys.length === 1 && keys[0] === "result" && typeof result.result === "string") {
    return result.result.trim();
  }

  const sections: string[] = [];

  for (const [key, value] of Object.entries(result)) {
    const heading = humanizeKey(key);

    if (Array.isArray(value) && value.length > 0 && typeof value[0] === "object" && value[0] !== null) {
      const objects = value as Record<string, unknown>[];
      const cols = Array.from(new Set(objects.flatMap((obj) => Object.keys(obj)))).slice(0, 6);

      sections.push(`#### ${heading}`);
      sections.push(`| ${cols.map(humanizeKey).join(" | ")} |`);
      sections.push(`| ${cols.map(() => "---").join(" | ")} |`);
      for (const obj of objects) {
        sections.push(`| ${cols.map((c) => renderTableCell(obj[c])).join(" | ")} |`);
      }
      sections.push(``);
    } else if (Array.isArray(value)) {
      sections.push(`#### ${heading}`);
      for (const item of value) {
        sections.push(`- ${renderProse(item)}`);
      }
      sections.push(``);
    } else if (value && typeof value === "object") {
      sections.push(`#### ${heading}`);
      for (const [subKey, subVal] of Object.entries(value as Record<string, unknown>)) {
        sections.push(`- **${humanizeKey(subKey)}:** ${renderProse(subVal)}`);
      }
      sections.push(``);
    } else if (typeof value === "string" && value.includes("\n")) {
      sections.push(`#### ${heading}`);
      sections.push(value.trim());
      sections.push(``);
    } else {
      sections.push(`- **${heading}:** ${renderProse(value)}`);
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
      ? `### :tinyfish: TinyFish Live Web Report`
      : `### :tinyfish: TinyFish Run ${params.status}`;

  const metaParts = [
    `**Source:** [Open Page ↗](${params.url})`,
    `**Runtime:** \`${params.durationSec}s\``,
    `**Steps:** \`${params.steps.length}\``,
  ];
  if (params.streamingUrl) {
    metaParts.push(`🌊 **[Watch Browser Replay ↗](${params.streamingUrl})**`);
  }

  const lines: string[] = [header, ``, metaParts.join(" · "), ``];

  if (params.status === "COMPLETED") {
    lines.push(formatStructuredResult(params.result));
  } else {
    lines.push(`**Error:** ${params.error ?? "Unknown error"}`);
  }

  if (params.steps.length > 0) {
    lines.push(
      ``,
      `+++ Execution Trace (${params.steps.length} live browser steps)`,
      ...params.steps.map((s, i) => `${i + 1}. ${s}`),
      `+++`
    );
  }

  if (params.status === "COMPLETED" && params.result && Object.keys(params.result).length > 0) {
    lines.push(
      ``,
      `+++ Raw JSON Output`,
      "```json",
      JSON.stringify(params.result, null, 2),
      "```",
      `+++`
    );
  }

  return lines.join("\n");
}
