import type { SocraticSessionSummary } from "@post-anki/shared";
import { listGapsForTopic } from "../gap/gap.repo.js";
import { getTopicRow } from "../topic/topic-progress.repo.js";
import {
  completeSocraticSession,
  getSocraticSessionRow,
  listTurnRows,
  type SocraticEndReason,
} from "./socratic.repo.js";
import { fileSessionReviewNotes } from "./session-review-notes.js";
import { buildSessionSummary } from "./session-summary.js";

export interface FinalizeResult {
  completed: boolean;
  summary: SocraticSessionSummary | null;
}

export async function finalizeSession(
  sessionId: string,
  now: string,
  endReason: SocraticEndReason,
): Promise<FinalizeResult | { error: "not_found" }> {
  const session = await getSocraticSessionRow(sessionId);

  if (!session) {
    return { error: "not_found" };
  }

  const turns = await listTurnRows(session.id);
  const updated = await completeSocraticSession(session.id, now, endReason);

  if (!updated) {
    return { completed: false, summary: null };
  }

  if (!turns.some((t) => t.answeredAt)) {
    return { completed: true, summary: null };
  }

  const topicRow = await getTopicRow(session.topicId);

  if (!topicRow) {
    return { completed: true, summary: null };
  }

  const gaps = await listGapsForTopic(session.topicId);
  const base = buildSessionSummary(turns, topicRow, gaps);
  const review = await fileSessionReviewNotes(session.id, session.curriculumId, topicRow, turns);
  const summary: SocraticSessionSummary = {
    ...base,
    missedConcepts: review.missedConcepts,
    ...(review.reviewFiledCount === null ? {} : { reviewFiledCount: review.reviewFiledCount }),
  };

  return { completed: true, summary };
}
