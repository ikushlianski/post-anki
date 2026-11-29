import { mkdtemp, readdir, readFile, mkdir, writeFile, utimes } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { ImportRunRecord } from "@post-anki/shared";
import { describe, expect, it, vi } from "vitest";
import { enqueueRun, MAX_PENDING_RUNS, postPendingRuns } from "./pending-runs.js";

function record(n: number): ImportRunRecord {
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

  return {
    runId: id,
    trigger: "daily",
    startedAt: new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString(),
    endedAt: new Date(Date.UTC(2026, 0, 1, 0, n, 30)).toISOString(),
    outcome: "success",
    sites: [],
    filed: n,
    alreadyPresent: 0,
    skipped: 0,
    failed: 0,
    remainingUnfiled: 0,
    warnings: [],
    errorText: null,
  };
}

async function dir() {
  return mkdtemp(path.join(os.tmpdir(), "bq-pending-"));
}

const pendingNames = async (d: string) => readdir(path.join(d, "pending-runs"));

describe("pending run queue", () => {
  it("should send queued records oldest first and remove each after the server accepts it", async () => {
    const d = await dir();
    const sent: number[] = [];
    const fetchImpl = vi.fn(async (_url: URL | string | Request, init?: RequestInit) => {
      sent.push((JSON.parse(String(init?.body)) as ImportRunRecord).filed);

      return new Response("{}", { status: 201 });
    }) as unknown as typeof fetch;

    for (const n of [3, 1, 2]) {
      await enqueueRun(d, record(n), () => {});
    }

    await postPendingRuns({ supportDir: d, apiUrl: "https://example.test", token: "pat_x", fetchImpl, log: () => {} });

    expect(sent).toEqual([1, 2, 3]);
    expect(await pendingNames(d)).toEqual([]);
    expect(vi.mocked(fetchImpl).mock.calls[0]?.[1]?.headers).toMatchObject({ Authorization: "Bearer pat_x" });
  });

  it("should keep every record and not throw when Post Anki is unreachable", async () => {
    const d = await dir();
    const logs: string[] = [];

    await enqueueRun(d, record(1), () => {});
    await enqueueRun(d, record(2), () => {});
    await postPendingRuns({
      supportDir: d,
      apiUrl: "https://example.test",
      token: "pat_x",
      fetchImpl: (async () => Promise.reject(new TypeError("fetch failed pat_x"))) as unknown as typeof fetch,
      log: (line) => logs.push(line),
    });

    expect(await pendingNames(d)).toHaveLength(2);
    expect(logs.join("\n")).not.toContain("pat_x");
  });

  it("should keep a record the server answers with an error and continue with the next", async () => {
    const d = await dir();
    let call = 0;
    const fetchImpl = (async () => new Response("{}", { status: call++ === 0 ? 500 : 200 })) as unknown as typeof fetch;

    await enqueueRun(d, record(1), () => {});
    await enqueueRun(d, record(2), () => {});
    await postPendingRuns({ supportDir: d, apiUrl: "https://example.test", token: "t", fetchImpl, log: () => {} });

    expect(await pendingNames(d)).toHaveLength(1);
  });

  it("should give up on a post after the timeout", async () => {
    const d = await dir();
    const fetchImpl = ((_url: unknown, init?: RequestInit) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      })) as unknown as typeof fetch;

    await enqueueRun(d, record(1), () => {});
    await postPendingRuns({ supportDir: d, apiUrl: "https://example.test", token: "t", fetchImpl, timeoutMs: 20, log: () => {} });

    expect(await pendingNames(d)).toHaveLength(1);
  });

  it("should keep at most 100 files and drop the oldest first", async () => {
    const d = await dir();
    const logs: string[] = [];

    for (let n = 1; n <= MAX_PENDING_RUNS + 2; n += 1) {
      await enqueueRun(d, record(n), (line) => logs.push(line));
    }

    const names = await pendingNames(d);
    const oldest = JSON.parse(await readFile(path.join(d, "pending-runs", names[0] ?? ""), "utf8")) as ImportRunRecord;

    expect(names).toHaveLength(MAX_PENDING_RUNS);
    expect(oldest.filed).toBe(3);
    expect(logs).toHaveLength(2);
  });

  it("should drop an unreadable queue file instead of blocking later records", async () => {
    const d = await dir();
    const fetchImpl = (async () => new Response("{}", { status: 201 })) as unknown as typeof fetch;

    await mkdir(path.join(d, "pending-runs"));
    await writeFile(path.join(d, "pending-runs", "000-bad.json"), "{not json");
    await enqueueRun(d, record(1), () => {});
    await postPendingRuns({ supportDir: d, apiUrl: "https://example.test", token: "t", fetchImpl, log: () => {} });

    expect(await pendingNames(d)).toEqual([]);
  });

  it("should drop a record the server permanently rejects and keep one it may accept later", async () => {
    const d = await dir();
    const logs: string[] = [];
    const statuses = [422, 429, 401, 403, 408];
    let call = 0;
    const fetchImpl = (async () => new Response("{}", { status: statuses[call++] ?? 500 })) as unknown as typeof fetch;

    for (const n of [1, 2, 3, 4, 5]) {
      await enqueueRun(d, record(n), () => {});
    }

    await postPendingRuns({ supportDir: d, apiUrl: "https://example.test", token: "pat_x", fetchImpl, log: (line) => logs.push(line) });

    expect(await pendingNames(d)).toHaveLength(4);
    expect(logs.filter((line) => line.includes("422"))).toHaveLength(1);
    expect(logs.join("\n")).not.toContain("pat_x");
  });

  it("should sweep temp files older than a day and leave fresh ones", async () => {
    const d = await dir();
    const old = path.join(d, "pending-runs", "a.json.1.tmp");
    const fresh = path.join(d, "pending-runs", "b.json.2.tmp");
    const longAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

    await mkdir(path.join(d, "pending-runs"));
    await writeFile(old, "x");
    await writeFile(fresh, "x");
    await utimes(old, longAgo, longAgo);
    await postPendingRuns({ supportDir: d, apiUrl: "https://example.test", token: "t", fetchImpl: (async () => new Response("{}")) as unknown as typeof fetch, log: () => {} });

    expect(await pendingNames(d)).toEqual(["b.json.2.tmp"]);
  });
});
