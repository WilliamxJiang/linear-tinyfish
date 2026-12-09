export interface ParsedTask {
  url: string;
  goal: string;
  browserProfile: "lite" | "stealth";
}

const URL_REGEX = /https?:\/\/[^\s)>"'`\]]+/i;

export function parseIssueTask(title: string, description?: string | null): ParsedTask | null {
  const desc = (description ?? "").trim();

  // 1. Check explicit `URL: ...` line first, otherwise fall back to first http(s) URL in description or title
  const explicitUrlMatch = desc.match(/^\s*url\s*:\s*\[?(https?:\/\/[^\s\]\)>]+)/im);
  const urlMatch = explicitUrlMatch?.[1] ?? desc.match(URL_REGEX)?.[0] ?? title.match(URL_REGEX)?.[0];

  if (!urlMatch) {
    return null;
  }

  const cleanUrl = urlMatch.replace(/[.,;!?]+$/, "");

  // 2. Check explicit `Profile: stealth` or `Mode: stealth`
  const stealthMatch = desc.match(/^\s*(?:profile|browser_profile|mode)\s*:\s*stealth\b/im);
  const browserProfile: "lite" | "stealth" = stealthMatch ? "stealth" : "lite";

  // 3. Extract explicit `Goal: ...` or compose goal from title + description
  const explicitGoalMatch = desc.match(/^\s*goal\s*:\s*([\s\S]+)/im);
  let goal: string;
  if (explicitGoalMatch?.[1]?.trim()) {
    goal = explicitGoalMatch[1]
      .replace(/^\s*(?:profile|browser_profile|mode)\s*:\s*\w+\s*$/gim, "")
      .trim();
  } else {
    const cleanedDesc = desc
      .replace(/^\s*url\s*:\s*https?:\/\/[^\s]+\s*$/gim, "")
      .replace(/^\s*(?:profile|browser_profile|mode)\s*:\s*\w+\s*$/gim, "")
      .trim();
    goal = cleanedDesc
      ? `${title.trim()}. ${cleanedDesc}`
      : `${title.trim()}. Extract the key structured information from this page and return clean JSON.`;
  }

  return {
    url: cleanUrl,
    goal,
    browserProfile,
  };
}
