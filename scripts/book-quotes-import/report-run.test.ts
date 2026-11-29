import { mkdtemp, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { reportRun, type ReportRunInput, type RunContext } from "./report-run.js";

async function setup(overrides: Partial<ReportRunInput> = {}, ctxOverrides: Partial<RunContext> = {}) {
  const supportDir = await mkdtemp(path.join(os.tmpdir(), "bq-report-"));
  const ctx: RunContext = {
    postAnkiToken: "pat_secret",
    apiUrl: "https://example.test",
    setupFailures: [],
    result: {
      state: { lastRunAt: "2026-11-29T07:30:00.000Z", sites: { LitRes: { ok: true, fetched: 1, error: null } }, filed: 1, alreadyPresent: 0, remainingUnfiled: 0, warnings: [], lastError: null },
      skipped: 0,
      failedQuotes: 0,
    },
    ...ctxOverrides,
  };
  const input: ReportRunInput = {
    dryRun: false,
    runId: "0b0f5f0e-4a3c-4d57-9a53-0a2d3f6c9b11",
    trigger: "button",
    startedAt: new Date("2026-11-29T07:30:00Z"),
    ctx,
    crashMessage: null,
    secrets: ["pat_secret"],
    supportDir,
    loadToken: async () => null,
    ...overrides,
  };

  return { input, supportDir };
}

describe("reportRun", () => {
  it("should post nothing and store nothing for a dry run", async () => {
    const fetchImpl = vi.fn();
    const { input, supportDir } = await setup({ dryRun: true, fetchImpl: fetchImpl as unknown as typeof fetch });

    await reportRun(input);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readdir(supportDir)).toEqual([]);
  });

  it("should post the record and clear the queue after a normal run", async () => {
    const fetchImpl = vi.fn(async () => new Response("{}", { status: 201 }));
    const { input, supportDir } = await setup({ fetchImpl: fetchImpl as unknown as typeof fetch });

    await reportRun(input);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(await readdir(path.join(supportDir, "pending-runs"))).toEqual([]);
  });

  it("should resolve quietly and keep the record when the post fails, so the exit code never changes", async () => {
    const fetchImpl = (async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch;
    const { input, supportDir } = await setup({ fetchImpl });

    await expect(reportRun(input)).resolves.toBeUndefined();
    expect(await readdir(path.join(supportDir, "pending-runs"))).toHaveLength(1);
  });

  it("should keep the record queued when no Post Anki token is available", async () => {
    const fetchImpl = vi.fn();
    const { input, supportDir } = await setup({ fetchImpl: fetchImpl as unknown as typeof fetch }, { postAnkiToken: null });

    await reportRun(input);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect(await readdir(path.join(supportDir, "pending-runs"))).toHaveLength(1);
  });
});
