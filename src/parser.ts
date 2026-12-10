export type TriggerMode = "review_qa" | "comment_mention" | "label";

export interface ParsedTask {
  url: string;
  goal: string;
  browserProfile: "lite" | "stealth";
  mode: TriggerMode;
}

const URL_REGEX = /https?:\/\/[^\s)>"'`\]]+/i;

export function parseIssueTask(
  title: string,
  description?: string | null,
  mode: TriggerMode = "label",
  commentInstruction?: string
): ParsedTask | null {
  const desc = (description ?? "").trim();
  // Strip Linear's @-autocomplete label links (e.g. [tinyfish](https://linear.app/.../issue-label/tinyfish)) before URL extraction
  const commentText = (commentInstruction ?? "")
    .replace(/\[[^\]]+\]\(https:\/\/linear\.app\/[^)]+\)/gi, "")
    .trim();

  // 1. Look for URL in comment first (if mention), then explicit `URL: ...`, then description/title
  const explicitUrlMatch = desc.match(/^\s*url\s*:\s*\[?(https?:\/\/[^\s\]\)>]+)/im);
  const urlMatch =
    commentText.match(URL_REGEX)?.[0] ??
    explicitUrlMatch?.[1] ??
    desc.match(URL_REGEX)?.[0] ??
    title.match(URL_REGEX)?.[0];

  if (!urlMatch) {
    return null;
  }

  const cleanUrl = urlMatch.replace(/[.,;!?]+$/, "");

  // 2. Check explicit `Profile: stealth` or `Mode: stealth`
  const combined = `${desc}\n${commentText}`;
  const stealthMatch = combined.match(/^\s*(?:profile|browser_profile|mode)\s*:\s*stealth\b/im);
  const browserProfile: "lite" | "stealth" = stealthMatch ? "stealth" : "lite";

  // 3. Build mode-specific high-signal goal
  if (mode === "comment_mention" && commentText) {
    const cleanedComment = commentText
      .replace(/\[[^\]]+\]\(https:\/\/linear\.app\/[^)]+\)/gi, "")
      .replace(/@tinyfish/gi, "")
      .trim();
    const context = cleanedComment || title;
    const goal = [
      `Task requested from Linear bug ticket "${title.trim()}": ${context}`,
      desc ? `Ticket context:\n${desc}` : "",
      `Verify or reproduce the steps on the live website. Do not submit destructive forms or make purchases. Return structured JSON with keys: "overall_status" ("REPRODUCED" | "PASSED" | "BLOCKED"), "summary", and "checks" (an array of objects with "step", "status", and "observed").`,
    ]
      .filter(Boolean)
      .join("\n\n");
    return { url: cleanUrl, goal, browserProfile, mode };
  }

  if (mode === "review_qa") {
    const cleanedDesc = desc
      .replace(/^\s*url\s*:\s*\[?https?:\/\/[^\s\]\)>]+\]?\s*$/gim, "")
      .replace(/^\s*(?:profile|browser_profile|mode)\s*:\s*\w+\s*$/gim, "")
      .trim();
    const goal = [
      `Run live QA verification for Linear ticket "${title.trim()}".`,
      cleanedDesc ? `Acceptance criteria & details:\n${cleanedDesc}` : "",
      `Walk through each check on the live page (click toggles/filters if specified, do not complete purchases or signups). Return structured JSON with keys: "qa_verdict" ("PASS" or "FAIL"), "summary" (1 concise sentence), and "checks" (an array of objects with "check" (short 4-8 word label), "result" ("PASS" or "FAIL"), and "details" (1 crisp sentence, max 15 words, no walls of text)).`,
    ]
      .filter(Boolean)
      .join("\n\n");
    return { url: cleanUrl, goal, browserProfile, mode };
  }

  const explicitGoalMatch = desc.match(/^\s*goal\s*:\s*([\s\S]+)/im);
  let goal: string;
  if (explicitGoalMatch?.[1]?.trim()) {
    goal = explicitGoalMatch[1]
      .replace(/^\s*(?:profile|browser_profile|mode)\s*:\s*\w+\s*$/gim, "")
      .trim();
  } else {
    const cleanedDesc = desc
      .replace(/^\s*url\s*:\s*\[?https?:\/\/[^\s\]\)>]+\]?\s*$/gim, "")
      .replace(/^\s*(?:profile|browser_profile|mode)\s*:\s*\w+\s*$/gim, "")
      .trim();
    goal = cleanedDesc
      ? `${title.trim()}. ${cleanedDesc}\n\nReturn clean structured JSON with a short "summary" string and an array of objects (e.g. "items" or "checks") so results render as a clean table.`
      : `${title.trim()}. Extract the key structured information from this page and return clean JSON with a "summary" string and an "items" array of objects.`;
  }

  return {
    url: cleanUrl,
    goal,
    browserProfile,
    mode,
  };
}
