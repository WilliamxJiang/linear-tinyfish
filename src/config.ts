import "dotenv/config";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

export interface AppConfig {
  linearApiKey: string;
  tinyfishApiKey: string;
  triggerLabel: string;
  doneLabel: string;
  failedLabel: string;
  qaStates: string[];
  mentionKeyword: string;
  autoOpenBrowser: boolean;
  pollIntervalMs: number;
}

function resolveTinyFishApiKey(): string | undefined {
  if (process.env.TINYFISH_API_KEY?.trim()) {
    return process.env.TINYFISH_API_KEY.trim();
  }
  try {
    const cfgPath = path.join(os.homedir(), ".tinyfish", "config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf-8")) as { api_key?: string };
      if (parsed.api_key?.trim()) {
        return parsed.api_key.trim();
      }
    }
  } catch {
    // Ignore unreadable CLI config
  }
  return undefined;
}

export function loadConfig(): AppConfig {
  const linearApiKey = process.env.LINEAR_API_KEY?.trim();
  if (!linearApiKey) {
    throw new Error(
      "Missing LINEAR_API_KEY. Copy .env.example to .env and add your Linear personal API key."
    );
  }

  const tinyfishApiKey = resolveTinyFishApiKey();
  if (!tinyfishApiKey) {
    throw new Error(
      "Missing TINYFISH_API_KEY. Set it in .env or authenticate via `tinyfish auth` (~/.tinyfish/config.json)."
    );
  }

  const triggerLabel = process.env.TINYFISH_TRIGGER_LABEL?.trim() || "TinyFish";
  const qaStatesRaw = process.env.TINYFISH_QA_STATES?.trim() || "In Review,Ready for QA";

  return {
    linearApiKey,
    tinyfishApiKey,
    triggerLabel,
    doneLabel: `${triggerLabel} Done`,
    failedLabel: `${triggerLabel} Failed`,
    qaStates: qaStatesRaw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
    mentionKeyword: (process.env.TINYFISH_MENTION?.trim() || "@tinyfish").toLowerCase(),
    autoOpenBrowser: (process.env.AUTO_OPEN_BROWSER ?? "true").toLowerCase() !== "false",
    pollIntervalMs: Math.max(3000, Number(process.env.POLL_INTERVAL_MS) || 8000),
  };
}
