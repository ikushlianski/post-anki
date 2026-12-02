import { log } from "../shared/log.js";
import { DEFAULT_LEARNING_INTENT, resolveSubjectLearningContext, type SubjectLearningContext } from "../subject/subject-learning-intent.js";

export { DEFAULT_LEARNING_INTENT };

export type LearningIntentLoader = (subjectId: string | null) => Promise<string>;

export async function loadLearningContextSafely(
  subjectId: string | null,
  sourceId: string,
  load?: LearningIntentLoader,
): Promise<SubjectLearningContext> {
  try {
    const context = load ? { learningIntent: await load(subjectId) } : await resolveSubjectLearningContext(subjectId);

    return { ...context, learningIntent: context.learningIntent.trim() || DEFAULT_LEARNING_INTENT };
  } catch (err) {
    log.warn({ err, knowledgeSourceId: sourceId }, "knowledge_bit_learning_intent_load_failed");

    return { learningIntent: DEFAULT_LEARNING_INTENT };
  }
}
