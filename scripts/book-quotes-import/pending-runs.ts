import { promises as fs } from "node:fs";
import path from "node:path";
import { importRunRecordSchema, type ImportRunRecord } from "@post-anki/shared";

export const PENDING_RUNS_DIR = "pending-runs";
export const MAX_PENDING_RUNS = 100;
export const POST_TIMEOUT_MS = 15_000;
export const STALE_TEMP_MS = 24 * 60 * 60 * 1000;
const RETRYABLE_CLIENT_STATUSES = new Set([401, 403, 408, 429]);

export interface PostPendingDeps {
  supportDir: string;
  apiUrl: string;
  token: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  log: (line: string) => void;
}

function pendingDir(supportDir: string): string {
  return path.join(supportDir, PENDING_RUNS_DIR);
}

async function pendingFiles(supportDir: string): Promise<string[]> {
  try {
    return (await fs.readdir(pendingDir(supportDir))).filter((name) => name.endsWith(".json")).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

export async function enqueueRun(supportDir: string, record: ImportRunRecord, log: (line: string) => void): Promise<void> {
  const dir = pendingDir(supportDir);
  const stamp = String(new Date(record.endedAt).getTime()).padStart(15, "0");
  const file = path.join(dir, `${stamp}-${record.runId}.json`);
  const temp = `${file}.${process.pid}.tmp`;

  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(temp, JSON.stringify(record), { encoding: "utf8", mode: 0o600 });
  await fs.rename(temp, file);

  const files = await pendingFiles(supportDir);

  for (const name of files.slice(0, Math.max(0, files.length - MAX_PENDING_RUNS))) {
    await fs.rm(path.join(dir, name), { force: true });
    log(`pending run queue is full; dropped the oldest record ${name}`);
  }
}

async function sweepStaleTemps(dir: string): Promise<void> {
  let names: string[];

  try {
    names = await fs.readdir(dir);
  } catch {
    return;
  }

  for (const name of names.filter((n) => n.endsWith(".tmp"))) {
    const file = path.join(dir, name);

    try {
      if (Date.now() - (await fs.stat(file)).mtimeMs > STALE_TEMP_MS) {
        await fs.rm(file, { force: true });
      }
    } catch {
      continue;
    }
  }
}

export async function postPendingRuns(deps: PostPendingDeps): Promise<void> {
  const doFetch = deps.fetchImpl ?? fetch;
  const dir = pendingDir(deps.supportDir);

  try {
    await sweepStaleTemps(dir);

    for (const name of await pendingFiles(deps.supportDir)) {
      const file = path.join(dir, name);
      const parsed = importRunRecordSchema.safeParse(await readJson(file));

      if (!parsed.success) {
        await fs.rm(file, { force: true });
        deps.log(`dropped unreadable pending run ${name}`);

        continue;
      }

      let status: number;

      try {
        const response = await doFetch(new URL("/import-runs", deps.apiUrl), {
          method: "POST",
          headers: { Authorization: `Bearer ${deps.token}`, "Content-Type": "application/json" },
          body: JSON.stringify(parsed.data),
          signal: AbortSignal.timeout(deps.timeoutMs ?? POST_TIMEOUT_MS),
        });

        status = response.status;
      } catch (error) {
        deps.log(`run history post failed (${error instanceof Error ? error.name : "error"}); ${name} kept for the next run`);

        return;
      }

      if (status === 200 || status === 201) {
        await fs.rm(file, { force: true });
      } else if (status >= 400 && status < 500 && !RETRYABLE_CLIENT_STATUSES.has(status)) {
        await fs.rm(file, { force: true });
        deps.log(`run history post rejected with ${status}; dropped ${name}`);
      } else {
        deps.log(`run history post answered ${status}; ${name} kept for the next run`);
      }
    }
  } catch (error) {
    deps.log(`run history post skipped: ${error instanceof Error ? error.name : "error"}`);
  }
}
