import { sql } from "drizzle-orm";
import { getDb } from "../db/client.js";

export async function listKnowledgeSubjectSuggestions(): Promise<string[]> {
  const result = await getDb().execute<{ id: string }>(sql`
    WITH submissions AS (
      SELECT subject_id, MAX(created_at) AS submitted_at
      FROM knowledge_sources
      WHERE kind = 'prose' AND source_url IS NULL AND origin IS NULL
        AND subject_id IS NOT NULL
        AND (import_key IS NULL OR import_key LIKE 'split:%')
      GROUP BY subject_id, CASE WHEN import_key LIKE 'split:%'
        THEN regexp_replace(import_key, ':[0-9]+$', '') ELSE id END
    ), usage AS (
      SELECT subject_id, COUNT(*) FILTER (WHERE submitted_at >= now() - interval '7 days') AS weekly_count,
        MAX(submitted_at) AS last_used
      FROM submissions GROUP BY subject_id
    )
    SELECT subjects.id FROM usage JOIN subjects ON subjects.id = usage.subject_id
    ORDER BY weekly_count DESC, last_used DESC, subjects.id
    LIMIT 3
  `);

  return result.rows.map((row) => row.id);
}
