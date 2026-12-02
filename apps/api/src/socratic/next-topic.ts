import type { SocraticNextTopic } from "@post-anki/shared";
import { inScopeGaps, pickNextTopic } from "@post-anki/core";
import { listGapsForTopics } from "../gap/gap.repo.js";
import { rowDepth, type TopicRow } from "../topic/topic-progress.repo.js";
import { listCourseTopicsInOrder } from "./next-topic.repo.js";

export async function findNextTopic(current: TopicRow): Promise<SocraticNextTopic | null> {
  const ordered = await listCourseTopicsInOrder(current.curriculumId);
  const gapsByTopic = await listGapsForTopics(ordered.map((t) => t.id));
  const progress = ordered.map((t) => ({
    id: t.id,
    included: t.included,
    openConceptCount: inScopeGaps(gapsByTopic.get(t.id) ?? [], rowDepth(t)).filter(
      (g) => g.state === "open",
    ).length,
  }));
  const next = pickNextTopic(progress, current.id);
  const nextRow = next ? ordered.find((t) => t.id === next.id) : null;

  return nextRow ? { topicId: nextRow.id, title: nextRow.title } : null;
}
