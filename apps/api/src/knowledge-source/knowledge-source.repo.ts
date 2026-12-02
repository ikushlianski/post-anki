import { TransactionRollbackError, eq } from "drizzle-orm";
import { normalizeTargetPhrases, type KnowledgeHighlight } from "@post-anki/shared";
import { getDb, type DbExecutor } from "../db/client.js";
import { knowledgeSources } from "../db/schema.js";
import { newId } from "../shared/id.js";

export interface KnowledgeSource {
  id: string;
  kind: string;
  rawText: string | null;
  status: string;
  createdAt: Date;
  subjectId: string | null;
  extractionModelId: string | null;
  sourceUrl?: string | null;
  summary?: string | null;
  importKey?: string | null;
}

export async function insertKnowledgeSource(
  rawText: string,
  subjectId: string | null = null,
  extractionModelId: string | null = null,
  sourceUrl: string | null = null,
  targetPhrases?: string[],
  highlights?: KnowledgeHighlight[],
  sourceAuthor: string | null = null,
  origin?: "imported-text",
): Promise<KnowledgeSource> {
  const accent = normalizeTargetPhrases(targetPhrases);
  const row = {
    id: newId("ks"),
    kind: "prose",
    rawText,
    status: "pending",
    subjectId,
    extractionModelId,
    ...(sourceUrl === null ? {} : { sourceUrl }),
    ...(sourceAuthor === null ? {} : { sourceAuthor }),
    ...(origin ? { origin } : {}),
    ...(accent === null ? {} : { targetPhrases: accent }),
    ...(highlights && highlights.length > 0 ? { highlights } : {}),
  };

  await getDb().insert(knowledgeSources).values(row);

  return {
    ...row,
    createdAt: new Date(),
  };
}

export async function updateKnowledgeSourceSummary(sourceId: string, summary: string): Promise<void> {
  await getDb().update(knowledgeSources).set({ summary }).where(eq(knowledgeSources.id, sourceId));
}

// Batch counterpart to insertKnowledgeSource — one submission, several separate prose sources,
// each detected into its own knowledge bits independently once the scan picks it up.
export const MAX_SOURCES_PER_BATCH_ADD = 100;

export async function insertKnowledgeSources(
  rawTexts: string[],
  subjectId: string | null = null,
  extractionModelId: string | null = null,
  targetPhrases?: string[],
  origin?: "imported-text",
): Promise<KnowledgeSource[]> {
  if (rawTexts.length === 0) {
    return [];
  }

  const accent = normalizeTargetPhrases(targetPhrases);

  const rows = rawTexts.slice(0, MAX_SOURCES_PER_BATCH_ADD).map((rawText) => ({
    id: newId("ks"),
    kind: "prose",
    rawText,
    status: "pending",
    subjectId,
    extractionModelId,
    ...(accent === null ? {} : { targetPhrases: accent }),
    ...(origin ? { origin } : {}),
  }));

  await getDb().insert(knowledgeSources).values(rows);

  return rows.map((row) => ({ ...row, createdAt: new Date() }));
}

export interface SplitKnowledgeSourceOptions {
  subjectId: string | null;
  modelId: string | null;
  sourceUrl: string | null;
  targetPhrases?: string[];
  importKeyBase: string | null;
  origin?: "imported-text";
}

export async function insertSplitKnowledgeSources(
  parts: string[],
  options: SplitKnowledgeSourceOptions,
): Promise<KnowledgeSource[]> {
  if (parts.length === 0) {
    return [];
  }

  const accent = normalizeTargetPhrases(options.targetPhrases);
  const rows = parts.map((rawText, index) => ({
    id: newId("ks"),
    kind: "prose",
    rawText,
    status: "pending",
    subjectId: options.subjectId,
    extractionModelId: options.modelId,
    importKey: options.importKeyBase === null ? null : `${options.importKeyBase}:${index}`,
    ...(options.origin ? { origin: options.origin } : {}),
    ...(options.sourceUrl === null ? {} : { sourceUrl: options.sourceUrl }),
    ...(accent === null ? {} : { targetPhrases: accent }),
  }));
  const inserted = await getDb().transaction(async (tx) => {
    const written = await tx
      .insert(knowledgeSources)
      .values(rows)
      .onConflictDoNothing({ target: knowledgeSources.importKey })
      .returning();

    if (written.length < rows.length) {
      tx.rollback();
    }

    return written;
  }).catch((err: unknown) => {
    if (err instanceof TransactionRollbackError) {
      return [];
    }

    throw err;
  });

  return inserted.map((row) => ({ ...row, createdAt: row.createdAt ?? new Date() }));
}
