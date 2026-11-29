import type http from "node:http";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ImportRunRecord, StoredImportRun } from "@post-anki/shared";

process.env.DATABASE_URL ??= "postgres://user:pass@localhost:5432/db";

const repo = vi.hoisted(() => ({ upsertImportRun: vi.fn(), listImportRuns: vi.fn() }));

vi.mock("./import-run.repo.js", () => repo);

const { setRequestAuthContext, fullAccessContext } = await import("../auth/request-auth-context.js");
const { handleCreateImportRun, handleListImportRuns } = await import("./import-run.controller.js");

const record: ImportRunRecord = {
  runId: "5b0f4b8e-6a43-4d6e-9c4f-2f1f7c0d9a11",
  trigger: "daily",
  startedAt: "2026-11-29T07:00:00+03:00",
  endedAt: "2026-11-29T07:02:10+03:00",
  outcome: "partial",
  sites: [
    { site: "yandex-books", ok: true, fetched: 12, error: null },
    { site: "litres", ok: false, fetched: 0, error: "timeout" },
  ],
  filed: 10,
  alreadyPresent: 2,
  skipped: 0,
  failed: 0,
  remainingUnfiled: 0,
  warnings: [],
  errorText: null,
};

const stored: StoredImportRun = { ...record, importer: "book-quotes", postedAt: "2026-11-29T04:02:12.000Z" };

type Caller = "session" | "writer" | "reader" | "full-secret";

function makeReq(caller: Caller, body?: unknown, url = "/import-runs"): http.IncomingMessage {
  const req = Readable.from(body === undefined ? [] : [Buffer.from(JSON.stringify(body))]) as unknown as http.IncomingMessage;

  req.headers = {};
  req.url = url;

  if (caller === "session") {
    setRequestAuthContext(req, fullAccessContext("session_token"));
  } else if (caller === "full-secret") {
    setRequestAuthContext(req, fullAccessContext("shared_secret"));
  } else if (caller === "writer") {
    setRequestAuthContext(req, { kind: "device_token", scopes: ["import-runs:write"] });
  } else {
    setRequestAuthContext(req, { kind: "device_token", scopes: ["knowledge:write"] });
  }

  return req;
}

function makeRes() {
  const state = { status: 0, body: undefined as unknown };
  const res = {
    headersSent: false,
    setHeader: vi.fn(),
    getHeader: vi.fn(),
    writeHead(status: number) {
      state.status = status;

      return this;
    },
    end(payload?: string) {
      state.body = payload ? JSON.parse(payload) : undefined;
    },
  } as unknown as http.ServerResponse;

  return { res, state };
}

beforeEach(() => {
  vi.clearAllMocks();
  repo.upsertImportRun.mockResolvedValue({ run: stored, created: true });
  repo.listImportRuns.mockResolvedValue([stored]);
});

describe("POST /import-runs", () => {
  it("should store a run posted by a token holding the import-runs:write scope", async () => {
    const { res, state } = makeRes();

    await handleCreateImportRun(makeReq("writer", record), res);

    expect(state.status).toBe(201);
    expect(repo.upsertImportRun).toHaveBeenCalledWith(record);
  });

  it("should accept the full-access secret", async () => {
    const { res, state } = makeRes();

    await handleCreateImportRun(makeReq("full-secret", record), res);

    expect(state.status).toBe(201);
  });

  it("should refuse an active token without the scope and store nothing", async () => {
    const { res, state } = makeRes();

    await handleCreateImportRun(makeReq("reader", record), res);

    expect(state.status).toBe(403);
    expect(repo.upsertImportRun).not.toHaveBeenCalled();
  });

  it("should answer 200 with the stored row when the same runId is posted again", async () => {
    repo.upsertImportRun.mockResolvedValue({ run: stored, created: false });

    const { res, state } = makeRes();

    await handleCreateImportRun(makeReq("writer", record), res);

    expect(state.status).toBe(200);
    expect(state.body).toEqual(stored);
  });

  it("should refuse a record carrying an unknown field such as quote text", async () => {
    const { res, state } = makeRes();

    await handleCreateImportRun(makeReq("writer", { ...record, quoteText: "to be or not to be" }), res);

    expect(state.status).toBe(400);
    expect(repo.upsertImportRun).not.toHaveBeenCalled();
  });

  it("should refuse an unknown field nested inside a site entry", async () => {
    const sites = [{ ...record.sites[0], quotes: ["secret line"] }];
    const { res, state } = makeRes();

    await handleCreateImportRun(makeReq("writer", { ...record, sites }), res);

    expect(state.status).toBe(400);
  });

  it("should refuse negative counts, a bad runId and an oversized warning", async () => {
    for (const bad of [
      { ...record, filed: -1 },
      { ...record, runId: "not-a-uuid" },
      { ...record, warnings: ["x".repeat(501)] },
      { ...record, errorText: "x".repeat(2001) },
    ]) {
      const { res, state } = makeRes();

      await handleCreateImportRun(makeReq("writer", bad), res);

      expect(state.status).toBe(400);
    }

    expect(repo.upsertImportRun).not.toHaveBeenCalled();
  });
});

describe("GET /import-runs", () => {
  it("should return the runs the repository lists, newest first, to the signed-in owner", async () => {
    const older = { ...stored, runId: "0b0f4b8e-6a43-4d6e-9c4f-2f1f7c0d9a00" };

    repo.listImportRuns.mockResolvedValue([stored, older]);

    const { res, state } = makeRes();

    await handleListImportRuns(makeReq("session"), res);

    expect(state.status).toBe(200);
    expect((state.body as { runs: StoredImportRun[] }).runs.map((r) => r.runId)).toEqual([stored.runId, older.runId]);
  });

  it("should refuse a scoped device token even one holding import-runs:write", async () => {
    const { res, state } = makeRes();

    await handleListImportRuns(makeReq("writer"), res);

    expect(state.status).toBe(403);
    expect(repo.listImportRuns).not.toHaveBeenCalled();
  });

  it("should cap the requested limit at 50 and ignore nonsense", async () => {
    await handleListImportRuns(makeReq("session", undefined, "/import-runs?limit=500"), makeRes().res);
    await handleListImportRuns(makeReq("session", undefined, "/import-runs?limit=abc"), makeRes().res);
    await handleListImportRuns(makeReq("full-secret", undefined, "/import-runs?limit=5"), makeRes().res);

    expect(repo.listImportRuns.mock.calls.map((c) => c[0])).toEqual([50, 50, 5]);
  });
});
