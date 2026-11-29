import { importRunRecordSchema } from "@post-anki/shared";
import { describe, expect, it } from "vitest";
import { buildRunRecord, parseTrigger, type RunRecordInput } from "./run-record.js";
import type { RunState } from "./support-files.js";

const RUN_ID = "0b0f5f0e-4a3c-4d57-9a53-0a2d3f6c9b11";

function state(overrides: Partial<RunState> = {}): RunState {
  return {
    lastRunAt: "2026-11-29T07:30:00.000Z",
    sites: { "Yandex Books": { ok: true, fetched: 5, error: null }, LitRes: { ok: true, fetched: 2, error: null } },
    filed: 4,
    alreadyPresent: 1,
    remainingUnfiled: 2,
    warnings: [],
    lastError: null,
    ...overrides,
  };
}

function input(overrides: Partial<RunRecordInput> = {}): RunRecordInput {
  return {
    runId: RUN_ID,
    trigger: "daily",
    startedAt: new Date("2026-11-29T07:30:00Z"),
    endedAt: new Date("2026-11-29T07:31:00Z"),
    secrets: [],
    result: { state: state(), skipped: 1, failedQuotes: 0 },
    setupFailures: [],
    crashMessage: null,
    ...overrides,
  };
}

describe("buildRunRecord", () => {
  it("should report a clean run as success with the counts the owner sees in the status file", () => {
    const record = buildRunRecord(input());

    expect(record).toMatchObject({ outcome: "success", filed: 4, alreadyPresent: 1, skipped: 1, failed: 0, remainingUnfiled: 2, errorText: null });
    expect(record.sites).toEqual([
      { site: "Yandex Books", ok: true, fetched: 5, error: null },
      { site: "LitRes", ok: true, fetched: 2, error: null },
    ]);
  });

  it("should call a run partial when one site failed but another worked", () => {
    const record = buildRunRecord(
      input({ result: { state: state({ sites: { LitRes: { ok: true, fetched: 1, error: null } } }), skipped: 0, failedQuotes: 0 }, setupFailures: [{ site: "Yandex Books", message: "no token" }] }),
    );

    expect(record.outcome).toBe("partial");
    expect(record.sites).toContainEqual({ site: "Yandex Books", ok: false, fetched: 0, error: "no token" });
  });

  it("should call a run failed when no site worked or the run crashed", () => {
    const noSite = buildRunRecord(input({ result: { state: state({ sites: {} }), skipped: 0, failedQuotes: 0 } }));
    const crashed = buildRunRecord(input({ result: null, crashMessage: "boom" }));

    expect(noSite.outcome).toBe("failed");
    expect(crashed).toMatchObject({ outcome: "failed", errorText: "boom", sites: [] });
  });

  it("should call a run partial when some quotes could not be filed", () => {
    const record = buildRunRecord(input({ result: { state: state({ lastError: "Book: refused" }), skipped: 0, failedQuotes: 3 } }));

    expect(record).toMatchObject({ outcome: "partial", failed: 3, errorText: "Book: refused" });
  });

  it("should clean secrets from every text before it can leave the machine", () => {
    const record = buildRunRecord(
      input({
        secrets: ["hunter2-token"],
        result: {
          state: state({
            sites: { LitRes: { ok: false, fetched: 0, error: "login hunter2-token failed" } },
            warnings: ["warn hunter2-token"],
            lastError: "bad hunter2-token",
          }),
          skipped: 0,
          failedQuotes: 0,
        },
        crashMessage: "crash hunter2-token",
      }),
    );

    expect(JSON.stringify(record)).not.toContain("hunter2-token");
    expect(record.errorText).toContain("[redacted]");
  });

  it("should cap warning and error lengths and counts to the server contract", () => {
    const record = buildRunRecord(
      input({
        result: { state: state({ warnings: Array.from({ length: 80 }, () => "w".repeat(900)), lastError: "e".repeat(5000) }), skipped: 0, failedQuotes: 0 },
      }),
    );

    expect(record.warnings).toHaveLength(50);
    expect(record.warnings[0]).toHaveLength(500);
    expect(record.errorText).toHaveLength(2000);
    expect(importRunRecordSchema.safeParse(record).success).toBe(true);
  });

  it("should carry only contract fields so quote text cannot ride along", () => {
    expect(Object.keys(buildRunRecord(input())).sort()).toEqual(Object.keys(importRunRecordSchema.shape).sort());
  });
});

describe("parseTrigger", () => {
  it("should read the button trigger and fall back to daily for anything else", () => {
    expect(parseTrigger(["--trigger", "button"])).toBe("button");
    expect(parseTrigger(["--trigger", "weird"])).toBe("daily");
    expect(parseTrigger([])).toBe("daily");
  });
});
