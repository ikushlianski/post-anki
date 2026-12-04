import { Readable } from "node:stream";
import type http from "node:http";
import { beforeEach, describe, expect, it, vi } from "vitest";

const approveKnowledgeBitsBulk = vi.fn();
const approveAllPendingKnowledgeBits = vi.fn();
const approvePendingKnowledgeBitsForSubject = vi.fn();
const countPendingKnowledgeBits = vi.fn();
const countSourcesNeedingAttention = vi.fn();
const countInboxKnowledgeBits = vi.fn();
const getTriageEnabled = vi.fn();

const embedApprovedKnowledgeBits = vi.fn();

vi.mock("./knowledge-bit-approval-embedding.orchestrator.js", () => ({
  embedApprovedKnowledgeBits: (...args: unknown[]) => embedApprovedKnowledgeBits(...args),
}));

vi.mock("./knowledge-bit-bulk-approval.repo.js", () => ({
  approveKnowledgeBitsBulk: (...args: unknown[]) => approveKnowledgeBitsBulk(...args),
  approveAllPendingKnowledgeBits: (...args: unknown[]) => approveAllPendingKnowledgeBits(...args),
  approvePendingKnowledgeBitsForSubject: (...args: unknown[]) => approvePendingKnowledgeBitsForSubject(...args),
  countPendingKnowledgeBits: (...args: unknown[]) => countPendingKnowledgeBits(...args),
}));

vi.mock("./knowledge-bit-inbox.repo.js", () => ({
  countInboxKnowledgeBits: (...args: unknown[]) => countInboxKnowledgeBits(...args),
}));

vi.mock("../admin-settings/admin-settings.repo.js", () => ({
  getTriageEnabled: (...args: unknown[]) => getTriageEnabled(...args),
}));

vi.mock("./knowledge-source-attention.repo.js", () => ({
  countSourcesNeedingAttention: (...args: unknown[]) => countSourcesNeedingAttention(...args),
}));

const { handleBulkApproveKnowledgeBits, handleCountPendingKnowledgeBits } = await import(
  "./knowledge-bit-bulk-approval.controller.js"
);

function fakeReq(body: unknown): http.IncomingMessage {
  return Readable.from([JSON.stringify(body)]) as unknown as http.IncomingMessage;
}

function fakeRes(): http.ServerResponse & { status: number | null; body: unknown } {
  const res = {
    status: null as number | null,
    body: undefined as unknown,
    writeHead(status: number) {
      res.status = status;
      return res;
    },
    end(payload?: string) {
      res.body = payload ? JSON.parse(payload) : undefined;
    },
  };

  return res as unknown as http.ServerResponse & { status: number | null; body: unknown };
}

describe("handleBulkApproveKnowledgeBits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return the approved ids and the skipped ids with reasons", async () => {
    const result = {
      approved: ["kb_1"],
      skipped: [{ id: "kb_2", reason: "no_variant" }],
    };

    approveKnowledgeBitsBulk.mockResolvedValue(result);

    const res = fakeRes();

    await handleBulkApproveKnowledgeBits(fakeReq({ knowledgeBitIds: ["kb_1", "kb_2"] }), res);

    expect(approveKnowledgeBitsBulk).toHaveBeenCalledWith(["kb_1", "kb_2"]);
    expect(embedApprovedKnowledgeBits).toHaveBeenCalledWith(["kb_1"]);
    expect(res.status).toBe(200);
    expect(res.body).toEqual(result);
  });

  it("should approve all pending items when explicitly requested", async () => {
    approveAllPendingKnowledgeBits.mockResolvedValue({ approved: ["kb_1"], skipped: [] });
    const res = fakeRes();

    await handleBulkApproveKnowledgeBits(fakeReq({ allPending: true }), res);

    expect(approveAllPendingKnowledgeBits).toHaveBeenCalledOnce();
    expect(embedApprovedKnowledgeBits).toHaveBeenCalledWith(["kb_1"]);
    expect(res.status).toBe(200);
  });

  it("should reject an empty id list without touching the repo", async () => {
    const res = fakeRes();

    await handleBulkApproveKnowledgeBits(fakeReq({ knowledgeBitIds: [] }), res);

    expect(res.status).toBe(400);
    expect(approveKnowledgeBitsBulk).not.toHaveBeenCalled();
  });

  it("should pass the selected subject to the scoped approval and embed only its accepted cards", async () => {
    approvePendingKnowledgeBitsForSubject.mockResolvedValue({ approved: ["kb_1"], skipped: [] });
    const res = fakeRes();

    await handleBulkApproveKnowledgeBits(fakeReq({ subjectId: "math" }), res);

    expect(res.status).toBe(200);
    expect(approvePendingKnowledgeBitsForSubject).toHaveBeenCalledWith("math");
    expect(approveAllPendingKnowledgeBits).not.toHaveBeenCalled();
    expect(embedApprovedKnowledgeBits).toHaveBeenCalledWith(["kb_1"]);
  });

  it.each([{ subjectId: "" }, { subjectId: "math", allPending: true }])(
    "should reject a missing or mixed subject scope without approving anything",
    async (input) => {
      const res = fakeRes();

      await handleBulkApproveKnowledgeBits(fakeReq(input), res);

      expect(res.status).toBe(400);
      expect(approveAllPendingKnowledgeBits).not.toHaveBeenCalled();
      expect(approvePendingKnowledgeBitsForSubject).not.toHaveBeenCalled();
      expect(approveKnowledgeBitsBulk).not.toHaveBeenCalled();
    },
  );

  it("should reject more than 200 ids", async () => {
    const res = fakeRes();
    const ids = Array.from({ length: 201 }, (_, i) => `kb_${i}`);

    await handleBulkApproveKnowledgeBits(fakeReq({ knowledgeBitIds: ids }), res);

    expect(res.status).toBe(400);
    expect(approveKnowledgeBitsBulk).not.toHaveBeenCalled();
  });
});

describe("handleCountPendingKnowledgeBits", () => {
  it("should return the pending count with the notes needing attention, the inbox size and the triage setting", async () => {
    countPendingKnowledgeBits.mockResolvedValue(7);
    countSourcesNeedingAttention.mockResolvedValue(2);
    countInboxKnowledgeBits.mockResolvedValue(3);
    getTriageEnabled.mockResolvedValue(false);

    const res = fakeRes();

    await handleCountPendingKnowledgeBits(res);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ count: 7, attentionCount: 2, inboxCount: 3, triageEnabled: false });
  });
});
