import { desc } from "drizzle-orm";
import type { ImportRunRecord, StoredImportRun } from "@post-anki/shared";
import { getDb, type DbExecutor } from "../db/client.js";
import { importRuns } from "../db/schema.js";

function toStored(row: typeof importRuns.$inferSelect): StoredImportRun {
  return {
    runId: row.runId,
    importer: row.importer,
    trigger: row.trigger as StoredImportRun["trigger"],
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt.toISOString(),
    outcome: row.outcome as StoredImportRun["outcome"],
    sites: row.sites,
    filed: row.filed,
    alreadyPresent: row.alreadyPresent,
    skipped: row.skipped,
    failed: row.failed,
    remainingUnfiled: row.remainingUnfiled,
    warnings: row.warnings,
    errorText: row.errorText,
    postedAt: row.postedAt.toISOString(),
  };
}

export async function upsertImportRun(
  record: ImportRunRecord,
  db: DbExecutor = getDb(),
): Promise<{ run: StoredImportRun; created: boolean }> {
  const [inserted] = await db
    .insert(importRuns)
    .values({
      ...record,
      startedAt: new Date(record.startedAt),
      endedAt: new Date(record.endedAt),
    })
    .onConflictDoNothing({ target: importRuns.runId })
    .returning();

  if (inserted) {
    return { run: toStored(inserted), created: true };
  }

  const stored = await db.query.importRuns.findFirst({ where: (t, { eq }) => eq(t.runId, record.runId) });

  if (!stored) {
    throw new Error("import_run_vanished_after_conflict");
  }

  return { run: toStored(stored), created: false };
}

export async function listImportRuns(limit: number, db: DbExecutor = getDb()): Promise<StoredImportRun[]> {
  const rows = await db.select().from(importRuns).orderBy(desc(importRuns.startedAt)).limit(limit);

  return rows.map(toStored);
}
