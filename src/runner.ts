import { Issue, LinearClient } from "@linear/sdk";
import { TinyFish } from "@tiny-fish/sdk";
import { exec } from "child_process";
import { AppConfig } from "./config.js";
import { formatCompletedComment, formatRunningComment } from "./formatter.js";
import { parseIssueTask, TriggerMode } from "./parser.js";

export interface LabelSet {
  triggerId: string;
  doneId: string;
  failedId: string;
}

const FALLBACK_TINYFISH_ICON_URL =
  "https://raw.githubusercontent.com/WilliamxJiang/linear-tinyfish/main/assets/tinyfish-icon.png";

let cachedIconUrl: string | undefined;

async function resolveTinyFishIconUrl(linear: LinearClient): Promise<string> {
  if (cachedIconUrl) return cachedIconUrl;
  try {
    const emojis = await linear.emojis();
    const custom = emojis.nodes.find((e) => e.name.toLowerCase() === "tinyfish");
    if (custom?.url) {
      cachedIconUrl = custom.url;
      return cachedIconUrl;
    }
  } catch {
    // Fall back to bundled GitHub PNG icon
  }
  cachedIconUrl = FALLBACK_TINYFISH_ICON_URL;
  return cachedIconUrl;
}

function openUrlInBrowser(url: string) {
  if (process.platform === "darwin") {
    exec(`open "${url}"`);
  } else if (process.platform === "win32") {
    exec(`start "" "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

export async function ensureLabels(linear: LinearClient, config: AppConfig): Promise<LabelSet> {
  const existing = await linear.issueLabels({ first: 250 });
  const byName = new Map(existing.nodes.map((l) => [l.name.toLowerCase(), l.id]));

  async function getOrCreate(name: string, color: string, description: string): Promise<string> {
    const found = byName.get(name.toLowerCase());
    if (found) return found;
    const created = await linear.createIssueLabel({ name, color, description });
    const label = await created.issueLabel;
    if (!label) throw new Error(`Failed to create Linear label: ${name}`);
    console.log(`🏷️  Created Linear label "${name}" (${color})`);
    return label.id;
  }

  const triggerId = await getOrCreate(
    config.triggerLabel,
    "#FF6700",
    "Triggers TinyFish Web Agent to execute this issue on the live web"
  );
  const doneId = await getOrCreate(
    config.doneLabel,
    "#1B7064",
    "TinyFish Web Agent completed live web execution"
  );
  const failedId = await getOrCreate(
    config.failedLabel,
    "#DC2626",
    "TinyFish Web Agent run failed"
  );

  return { triggerId, doneId, failedId };
}

export async function runIssueWithTinyFish(
  linear: LinearClient,
  tinyfish: TinyFish,
  issue: Issue,
  labels: LabelSet,
  config: AppConfig,
  options: { mode?: TriggerMode; commentInstruction?: string; triggerCommentId?: string } = {}
): Promise<void> {
  const mode: TriggerMode = options.mode ?? "label";
  const startedAt = Date.now();
  const parsed = parseIssueTask(issue.title, issue.description, mode, options.commentInstruction);

  // React to the triggering @tinyfish comment with custom :tinyfish: emoji (falling back to 🐟)
  if (options.triggerCommentId) {
    try {
      await linear.createReaction({ commentId: options.triggerCommentId, emoji: "tinyfish" });
      console.log(`   🐟 Reacted to comment with :tinyfish:`);
    } catch {
      try {
        await linear.createReaction({ commentId: options.triggerCommentId, emoji: "🐟" });
        console.log(`   🐟 Reacted to comment with 🐟 (fallback)`);
      } catch {
        // Non-fatal if reaction already exists
      }
    }
  }

  // Ensure the orange `tinyfish` label is visible while running
  if (mode !== "label") {
    await addIssueLabel(linear, issue, labels.triggerId);
  }

  const triggerDesc =
    mode === "review_qa"
      ? "In Review QA Trigger"
      : mode === "comment_mention"
        ? "@tinyfish Comment Mention"
        : "Label Trigger";

  console.log(`\n🐟 [${triggerDesc}] Picked up [${issue.identifier}] "${issue.title}"`);

  if (!parsed) {
    console.log(`⚠️  No URL found in [${issue.identifier}]: skipping.`);
    if (mode !== "review_qa") {
      await linear.createComment({
        issueId: issue.id,
        body: [
          `### ⚠️ TinyFish Web Agent: Missing Target URL`,
          ``,
          `Add a target URL in this issue description (e.g. \`URL: https://vercel.com/pricing\`) or inside your \`@tinyfish\` comment.`,
        ].join("\n"),
      });
    }
    return;
  }

  console.log(`   URL:     ${parsed.url}`);
  console.log(`   Profile: ${parsed.browserProfile}`);

  // Only auto-move to "In Progress" for label triggers (keep "In Review" tickets in "In Review" during QA!)
  if (mode === "label") {
    await moveIssueToStateType(linear, issue, ["started"]);
  }

  const steps: string[] = [];
  let runId: string | undefined;
  let streamingUrl: string | undefined;
  let openedBrowser = false;

  const initialCommentPayload = await linear.createComment({
    issueId: issue.id,
    body: formatRunningComment({
      url: parsed.url,
      goal: parsed.goal,
      browserProfile: parsed.browserProfile,
      steps,
      elapsedSec: 0,
    }),
  });
  const comment = await initialCommentPayload.comment;
  const commentId = comment?.id;

  const updateLiveComment = async () => {
    if (!commentId) return;
    const elapsedSec = Math.round((Date.now() - startedAt) / 1000);
    await linear.updateComment(commentId, {
      body: formatRunningComment({
        url: parsed.url,
        goal: parsed.goal,
        browserProfile: parsed.browserProfile,
        runId,
        streamingUrl,
        steps,
        elapsedSec,
      }),
    });
  };

  try {
    const stream = await tinyfish.agent.stream({
      url: parsed.url,
      goal: parsed.goal,
      browser_profile: parsed.browserProfile,
      agent_config: {
        cursor_style: "fish",
      },
    });

    for await (const event of stream) {
      if (event.type === "STARTED") {
        runId = event.run_id;
        console.log(`   ▶ STARTED (run_id: ${runId})`);
        await updateLiveComment();
      } else if (event.type === "STREAMING_URL") {
        streamingUrl = event.streaming_url;
        console.log(`   🔴 LIVE BROWSER: ${streamingUrl}`);
        await updateLiveComment();
        await upsertTinyFishAttachment(linear, {
          issueId: issue.id,
          url: streamingUrl,
          title: mode === "review_qa" ? "TinyFish Live QA: Running" : "TinyFish Live Browser: Running",
          subtitle: `Browsing ${safeHost(parsed.url)} live…`,
        });
        if (config.autoOpenBrowser && !openedBrowser) {
          openedBrowser = true;
          openUrlInBrowser(streamingUrl);
        }
      } else if (event.type === "PROGRESS") {
        steps.push(event.purpose);
        console.log(`   • Step ${steps.length}: ${event.purpose}`);
        await updateLiveComment();
      } else if (event.type === "COMPLETE") {
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const finalStatus =
          event.status === "COMPLETED"
            ? "COMPLETED"
            : event.status === "CANCELLED"
              ? "CANCELLED"
              : "FAILED";
        const errText = event.error ? (event.error.message ?? JSON.stringify(event.error)) : undefined;

        console.log(`   ✅ ${finalStatus} in ${durationSec}s (${steps.length} steps)`);

        const finalBody = formatCompletedComment({
          url: parsed.url,
          goal: parsed.goal,
          browserProfile: parsed.browserProfile,
          runId,
          streamingUrl,
          steps,
          durationSec,
          result: event.result ?? null,
          error: errText,
          status: finalStatus,
        });

        if (commentId) {
          await linear.updateComment(commentId, { body: finalBody });
        } else {
          await linear.createComment({ issueId: issue.id, body: finalBody });
        }

        const qaFailed =
          mode === "review_qa" &&
          String((event.result as Record<string, unknown> | null)?.qa_verdict ?? "").toUpperCase() === "FAIL";

        await swapIssueLabel(
          linear,
          issue,
          labels.triggerId,
          finalStatus === "COMPLETED" && !qaFailed ? labels.doneId : labels.failedId
        );

        await upsertTinyFishAttachment(linear, {
          issueId: issue.id,
          url: streamingUrl ?? parsed.url,
          title:
            finalStatus === "COMPLETED"
              ? mode === "review_qa"
                ? `TinyFish Live QA: ${qaFailed ? "FAILED" : "PASSED"} (${durationSec}s)`
                : `TinyFish Web Agent: Completed (${durationSec}s)`
              : `TinyFish Web Agent: ${finalStatus}`,
          subtitle: `${steps.length} live steps · ${safeHost(parsed.url)}`,
        });

        // Auto-check acceptance criteria checkboxes (- [ ] -> - [x]) when QA passes!
        if (finalStatus === "COMPLETED" && !qaFailed && mode === "review_qa" && issue.description?.includes("- [ ]")) {
          const checkedDesc = issue.description.replace(/- \[ \]/g, "- [x]");
          await linear.updateIssue(issue.id, { description: checkedDesc });
          console.log(`   ☑️  Auto-checked acceptance criteria checkboxes in [${issue.identifier}]`);
        }

        // Move to Done on clean completion (unless QA explicitly failed or it's an ad-hoc bug repro comment)
        if (finalStatus === "COMPLETED" && !qaFailed && mode !== "comment_mention") {
          await moveIssueToStateType(linear, issue, ["completed"]);
        }
      }
    }
  } catch (err) {
    const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`   ❌ Error on [${issue.identifier}]: ${msg}`);

    const failBody = formatCompletedComment({
      url: parsed.url,
      goal: parsed.goal,
      browserProfile: parsed.browserProfile,
      runId,
      streamingUrl,
      steps,
      durationSec,
      error: msg,
      status: "FAILED",
    });

    if (commentId) {
      await linear.updateComment(commentId, { body: failBody });
    } else {
      await linear.createComment({ issueId: issue.id, body: failBody });
    }

    await swapIssueLabel(linear, issue, labels.triggerId, labels.failedId);
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

async function upsertTinyFishAttachment(
  linear: LinearClient,
  params: { issueId: string; url: string; title: string; subtitle: string }
): Promise<void> {
  try {
    const iconUrl = await resolveTinyFishIconUrl(linear);
    await linear.createAttachment({
      issueId: params.issueId,
      url: params.url,
      title: params.title,
      subtitle: params.subtitle,
      iconUrl,
    });
  } catch {
    // Non-fatal if workspace restricts attachments
  }
}

async function moveIssueToStateType(
  linear: LinearClient,
  issue: Issue,
  preferredTypes: string[]
): Promise<void> {
  try {
    const team = await issue.team;
    if (!team) return;
    const states = await team.states();
    for (const type of preferredTypes) {
      const target = states.nodes.find((s) => s.type === type);
      if (target) {
        await linear.updateIssue(issue.id, { stateId: target.id });
        return;
      }
    }
  } catch {
    // Non-fatal if workspace uses custom states
  }
}

async function addIssueLabel(
  linear: LinearClient,
  issue: Issue,
  addLabelId: string
): Promise<void> {
  try {
    const currentLabels = await issue.labels();
    const existingIds = currentLabels.nodes.map((l) => l.id);
    if (existingIds.includes(addLabelId)) return;
    await linear.updateIssue(issue.id, { labelIds: [...existingIds, addLabelId] });
  } catch {
    // Non-fatal
  }
}

async function swapIssueLabel(
  linear: LinearClient,
  issue: Issue,
  removeLabelId: string,
  addLabelId: string
): Promise<void> {
  const currentLabels = await issue.labels();
  const nextIds = Array.from(
    new Set([
      ...currentLabels.nodes.map((l) => l.id).filter((id) => id !== removeLabelId),
      addLabelId,
    ])
  );
  await linear.updateIssue(issue.id, { labelIds: nextIds });
}
