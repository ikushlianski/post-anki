import { enqueueRun, postPendingRuns } from "./pending-runs.js";
import { redactSecrets } from "./redact.js";
import { buildRunRecord, type RunRecordInput, type RunTrigger, type SetupFailure } from "./run-record.js";
import { readSecret } from "./support-files.js";

export interface RunContext {
  postAnkiToken: string | null;
  apiUrl: string | null;
  result: RunRecordInput["result"];
  setupFailures: SetupFailure[];
}

export interface ReportRunInput {
  dryRun: boolean;
  runId: string;
  trigger: RunTrigger;
  startedAt: Date;
  ctx: RunContext;
  crashMessage: string | null;
  secrets: string[];
  supportDir: string;
  fetchImpl?: typeof fetch;
  loadToken?: () => Promise<string | null>;
}

export async function reportRun(input: ReportRunInput): Promise<void> {
  if (input.dryRun) {
    return;
  }

  const { ctx, secrets, supportDir } = input;
  const log = (line: string) => console.log(redactSecrets(line, secrets));

  try {
    const record = buildRunRecord({
      runId: input.runId,
      trigger: input.trigger,
      startedAt: input.startedAt,
      endedAt: new Date(),
      secrets,
      result: ctx.result,
      setupFailures: ctx.setupFailures,
      crashMessage: input.crashMessage,
    });

    await enqueueRun(supportDir, record, log);

    const loadToken = input.loadToken ?? (() => readSecret(supportDir, "postanki-token-command").catch(() => null));
    const token = ctx.postAnkiToken ?? (await loadToken());

    if (token && ctx.apiUrl) {
      secrets.push(token);
      await postPendingRuns({ supportDir, apiUrl: ctx.apiUrl, token, fetchImpl: input.fetchImpl, log });
    }
  } catch (error) {
    console.error(redactSecrets(`Run history was not recorded: ${error instanceof Error ? error.message : "failed"}`, secrets));
  }
}
