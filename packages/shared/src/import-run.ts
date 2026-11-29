import { z } from "zod";

export const IMPORT_RUN_TRIGGERS = ["daily", "button"] as const;
export const IMPORT_RUN_OUTCOMES = ["success", "partial", "failed"] as const;
export const IMPORT_RUN_WARNING_MAX_LENGTH = 500;
export const IMPORT_RUN_MAX_WARNINGS = 50;
export const IMPORT_RUN_ERROR_MAX_LENGTH = 2000;
export const IMPORT_RUNS_LIST_LIMIT = 50;

const count = z.number().int().min(0);
const isoTimestamp = z.string().datetime({ offset: true });

export const importRunSiteSchema = z
  .object({
    site: z.string().trim().min(1).max(100),
    ok: z.boolean(),
    fetched: count,
    error: z.string().max(IMPORT_RUN_ERROR_MAX_LENGTH).nullable(),
  })
  .strict();

export const importRunRecordSchema = z
  .object({
    runId: z.string().uuid(),
    trigger: z.enum(IMPORT_RUN_TRIGGERS),
    startedAt: isoTimestamp,
    endedAt: isoTimestamp,
    outcome: z.enum(IMPORT_RUN_OUTCOMES),
    sites: z.array(importRunSiteSchema).max(20),
    filed: count,
    alreadyPresent: count,
    skipped: count,
    failed: count,
    remainingUnfiled: count,
    warnings: z.array(z.string().max(IMPORT_RUN_WARNING_MAX_LENGTH)).max(IMPORT_RUN_MAX_WARNINGS),
    errorText: z.string().max(IMPORT_RUN_ERROR_MAX_LENGTH).nullable(),
  })
  .strict();

export type ImportRunRecord = z.infer<typeof importRunRecordSchema>;
export type ImportRunSite = z.infer<typeof importRunSiteSchema>;

export const storedImportRunSchema = importRunRecordSchema.extend({
  importer: z.string(),
  postedAt: z.string(),
});

export type StoredImportRun = z.infer<typeof storedImportRunSchema>;

export const listImportRunsResponseSchema = z.object({ runs: z.array(storedImportRunSchema) });

export type ListImportRunsResponse = z.infer<typeof listImportRunsResponseSchema>;
