import { getCurriculum } from "../curriculum/curriculum.repo.js";
import { log } from "../shared/log.js";
import { fileKeyedNotes, type KeyedNote } from "../mcp/file-keyed-notes.js";
import type { TopicRow } from "../topic/topic-progress.repo.js";
import { setReviewFiledCount, type SocraticTurnRow } from "./socratic.repo.js";

const ORIGIN_MAX = 120;

export interface ReviewOutcome {
  missedConcepts: string[];
  reviewFiledCount: number | null;
}

function isMissed(turn: SocraticTurnRow): boolean {
  return turn.rung === "REVEAL" || turn.rung === "MOVE_ON";
}

export function missedConceptLabels(turns: SocraticTurnRow[]): string[] {
  return [...new Set(turns.filter(isMissed).map((t) => t.conceptLabel))];
}

export function buildReviewNotes(sessionId: string, turns: SocraticTurnRow[]): KeyedNote[] {
  const byKey = new Map<string, KeyedNote>();

  for (const turn of turns.filter(isMissed)) {
    const key = `socratic:${sessionId}:${turn.gapId ?? "opening"}`;

    if (!byKey.has(key)) {
      const text = turn.referenceAnswer
        ? `${turn.conceptLabel}\n\n${turn.referenceAnswer}`
        : turn.conceptLabel;

      byKey.set(key, { key, text });
    }
  }

  return [...byKey.values()];
}

export async function fileSessionReviewNotes(
  sessionId: string,
  curriculumId: string,
  topicRow: TopicRow,
  turns: SocraticTurnRow[],
): Promise<ReviewOutcome> {
  const missedConcepts = missedConceptLabels(turns);
  const notes = buildReviewNotes(sessionId, turns);

  try {
    const curriculum = await getCurriculum(curriculumId);

    if (!curriculum) {
      return { missedConcepts, reviewFiledCount: null };
    }

    if (notes.length > 0) {
      await fileKeyedNotes(notes, curriculum.subjectId, {
        sourceKind: "ai-session",
        origin: `Socratic tutor: ${curriculum.name} / ${topicRow.title}`.slice(0, ORIGIN_MAX),
      });
    }

    await setReviewFiledCount(sessionId, notes.length);

    return { missedConcepts, reviewFiledCount: notes.length };
  } catch (err) {
    log.error({ err, sessionId }, "socratic_review_filing_failed");

    return { missedConcepts, reviewFiledCount: null };
  }
}
