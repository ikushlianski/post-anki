import type { Gap } from "@post-anki/shared";
import { nextGapToProbe } from "@post-anki/core";
import { newId } from "../shared/id.js";
import { listGapsForTopic } from "../gap/gap.repo.js";
import { rowDepth, type TopicRow } from "../topic/topic-progress.repo.js";
import { buildProbeQuestionForGap } from "../probe/probe.service.js";
import {
  getMostRecentTurnArchetype,
  insertTurn,
  listTurnRows,
  type SocraticTurnRow,
} from "./socratic.repo.js";

export async function openNextConcept(
  sessionId: string,
  topicRow: TopicRow,
  now: string,
): Promise<SocraticTurnRow | null> {
  const gaps = await listGapsForTopic(topicRow.id);
  const gap = nextGapToProbe(gaps, rowDepth(topicRow));

  if (!gap) {
    return makeOpeningTurn(sessionId, topicRow, now);
  }

  return makeTurnForGap(sessionId, topicRow, gap, now);
}

export async function makeTurnForGap(
  sessionId: string,
  topicRow: TopicRow,
  gap: Gap,
  now: string,
  promptOverride?: string | null,
): Promise<SocraticTurnRow> {
  // LRU archetype rotation (issue #36) — always passes sessionId, so a
  // retry on this same (session, gap) pair later finds it via
  // getMostRecentTurnArchetype and reuses the framing instead of rotating
  // mid-conversation. This is the one caller that always passes it; push
  // and startProbe never do (see buildProbeQuestionForGap's own comment).
  const question = promptOverride
    ? null
    : await buildProbeQuestionForGap(topicRow.id, gap, "socratic", now, sessionId);
  const archetype = promptOverride
    ? await getMostRecentTurnArchetype(sessionId, gap.id)
    : (question?.archetype ?? null);
  const prompt =
    promptOverride ??
    question?.prompt ??
    `In your own words, explain ${gap.label} — and the tradeoffs you'd weigh.`;

  const order = (await listTurnRows(sessionId)).length + 1;
  const turn: SocraticTurnRow = {
    id: newId("sturn"),
    sessionId,
    gapId: gap.id,
    conceptLabel: gap.label,
    order,
    prompt,
    answer: null,
    degree: null,
    action: null,
    createdAt: new Date(now),
    answeredAt: null,
    archetype,
    referenceAnswer: null,
    rung: null,
  };

  await insertTurn(turn);

  return turn;
}

export async function makeOpeningTurn(
  sessionId: string,
  topicRow: TopicRow,
  now: string,
  promptOverride?: string | null,
): Promise<SocraticTurnRow> {
  const prompt =
    promptOverride ||
    `In your own words, walk me through ${topicRow.title} — and where you'd choose differently and why.`;

  const order = (await listTurnRows(sessionId)).length + 1;
  const turn: SocraticTurnRow = {
    id: newId("sturn"),
    sessionId,
    gapId: null,
    conceptLabel: topicRow.title,
    order,
    prompt,
    answer: null,
    degree: null,
    action: null,
    createdAt: new Date(now),
    answeredAt: null,
    archetype: null,
    referenceAnswer: null,
    rung: null,
  };

  await insertTurn(turn);

  return turn;
}
