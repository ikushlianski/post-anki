import { asc, eq } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { modules, topics } from "../db/schema.js";
import type { TopicRow } from "../topic/topic-progress.repo.js";

export async function listCourseTopicsInOrder(curriculumId: string): Promise<TopicRow[]> {
  const rows = await getDb()
    .select({ topic: topics })
    .from(topics)
    .innerJoin(modules, eq(topics.moduleId, modules.id))
    .where(eq(topics.curriculumId, curriculumId))
    .orderBy(asc(modules.order), asc(topics.order));

  return rows.map((r) => r.topic);
}
