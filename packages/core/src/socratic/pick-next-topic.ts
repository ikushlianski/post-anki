export interface TopicProgress {
  id: string;
  included: boolean;
  openConceptCount: number;
}

export function pickNextTopic(
  topics: TopicProgress[],
  currentTopicId: string,
): TopicProgress | null {
  const currentIndex = topics.findIndex((t) => t.id === currentTopicId);

  return (
    topics
      .slice(currentIndex + 1)
      .find((t) => t.included && t.openConceptCount > 0) ?? null
  );
}
