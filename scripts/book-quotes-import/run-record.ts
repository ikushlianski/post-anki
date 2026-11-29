import {
  IMPORT_RUN_ERROR_MAX_LENGTH,
  IMPORT_RUN_MAX_WARNINGS,
  IMPORT_RUN_WARNING_MAX_LENGTH,
  importRunRecordSchema,
  type ImportRunRecord,
  type ImportRunSite,
} from "@post-anki/shared";
import { redactSecrets } from "./redact.js";
import type { ImportResult } from "./run-import.js";

export type RunTrigger = ImportRunRecord["trigger"];

export interface SetupFailure {
  site: string;
  message: string;
}

export interface RunRecordInput {
  runId: string;
  trigger: RunTrigger;
  startedAt: Date;
  endedAt: Date;
  secrets: readonly string[];
  result: Pick<ImportResult, "state" | "skipped" | "failedQuotes"> | null;
  setupFailures: readonly SetupFailure[];
  crashMessage: string | null;
}

const MAX_SITES = 20;
const MAX_SITE_NAME = 100;

function clean(text: string, secrets: readonly string[], max: number): string {
  return redactSecrets(text, secrets).slice(0, max);
}

function cleanOrNull(text: string | null, secrets: readonly string[], max: number): string | null {
  const cleaned = text === null ? "" : clean(text, secrets, max);

  return cleaned === "" ? null : cleaned;
}

function offsetTimestamp(date: Date): string {
  return date.toISOString();
}

export function parseTrigger(args: readonly string[]): RunTrigger {
  const value = args[args.indexOf("--trigger") + 1];

  return args.includes("--trigger") && value === "button" ? "button" : "daily";
}

export function buildRunRecord(input: RunRecordInput): ImportRunRecord {
  const { secrets, result, setupFailures } = input;
  const state = result?.state;
  const sites: ImportRunSite[] = [
    ...Object.entries(state?.sites ?? {}).map(([site, outcome]) => ({
      site: clean(site, secrets, MAX_SITE_NAME) || "unknown",
      ok: outcome.ok,
      fetched: Math.max(0, outcome.fetched),
      error: cleanOrNull(outcome.error, secrets, IMPORT_RUN_ERROR_MAX_LENGTH),
    })),
    ...setupFailures.map((failure) => ({
      site: clean(failure.site, secrets, MAX_SITE_NAME) || "unknown",
      ok: false,
      fetched: 0,
      error: cleanOrNull(failure.message, secrets, IMPORT_RUN_ERROR_MAX_LENGTH),
    })),
  ].slice(0, MAX_SITES);
  const filed = Math.max(0, state?.filed ?? 0);
  const alreadyPresent = Math.max(0, state?.alreadyPresent ?? 0);
  const failed = Math.max(0, result?.failedQuotes ?? 0);
  const anySiteWorked = sites.some((site) => site.ok);
  const anyProblem = sites.some((site) => !site.ok) || failed > 0 || state?.lastError != null;
  const outcome =
    input.crashMessage !== null || !anySiteWorked || (failed > 0 && filed + alreadyPresent === 0)
      ? "failed"
      : anyProblem
        ? "partial"
        : "success";
  const errorParts = [
    ...(input.crashMessage === null ? [] : [input.crashMessage]),
    ...(state?.lastError ? [state.lastError] : []),
  ];

  return importRunRecordSchema.parse({
    runId: input.runId,
    trigger: input.trigger,
    startedAt: offsetTimestamp(input.startedAt),
    endedAt: offsetTimestamp(input.endedAt),
    outcome,
    sites,
    filed,
    alreadyPresent,
    skipped: Math.max(0, result?.skipped ?? 0),
    failed,
    remainingUnfiled: Math.max(0, state?.remainingUnfiled ?? 0),
    warnings: (state?.warnings ?? [])
      .slice(0, IMPORT_RUN_MAX_WARNINGS)
      .map((warning) => clean(warning, secrets, IMPORT_RUN_WARNING_MAX_LENGTH)),
    errorText: cleanOrNull(errorParts.join("; "), secrets, IMPORT_RUN_ERROR_MAX_LENGTH),
  });
}
