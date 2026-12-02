import { getDb } from "../db/client.js";
import { subjects } from "../db/schema.js";
import { DEFAULT_LEARNING_INTENT, pickLearningIntent } from "@post-anki/shared";
import { buildSubjectPathLabel } from "@post-anki/core";

export {
  BUSINESS_LEARNING_INTENT,
  DEFAULT_INTENT_BY_ROOT_NAME,
  DEFAULT_LEARNING_INTENT,
  pickLearningIntent,
} from "@post-anki/shared";

export interface SubjectLearningContext {
  learningIntent: string;
  subjectPath?: string;
}

export async function resolveSubjectLearningContext(subjectId: string | null): Promise<SubjectLearningContext> {
  if (!subjectId) {
    return { learningIntent: DEFAULT_LEARNING_INTENT };
  }

  const rows = await getDb()
    .select({
      id: subjects.id,
      parentId: subjects.parentId,
      name: subjects.name,
      learningIntent: subjects.learningIntent,
    })
    .from(subjects);

  const subjectPath = buildSubjectPathLabel(subjectId, rows);

  return { learningIntent: pickLearningIntent(subjectId, rows), ...(subjectPath ? { subjectPath } : {}) };
}

export async function resolveLearningIntent(subjectId: string | null): Promise<string> {
  const context = await resolveSubjectLearningContext(subjectId);

  return context.learningIntent;
}
