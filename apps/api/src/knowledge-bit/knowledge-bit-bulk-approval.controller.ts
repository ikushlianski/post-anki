import type http from "node:http";
import { z } from "zod";
import { bulkApproveKnowledgeBitsInput } from "@post-anki/shared";
import { readJsonBody, sendJson } from "../shared/http.js";
import { embedApprovedKnowledgeBits } from "./knowledge-bit-approval-embedding.orchestrator.js";
import {
  approveKnowledgeBitsBulk,
  approveAllPendingKnowledgeBits,
  countPendingKnowledgeBits,
} from "./knowledge-bit-bulk-approval.repo.js";
import { getTriageEnabled } from "../admin-settings/admin-settings.repo.js";
import { countInboxKnowledgeBits } from "./knowledge-bit-inbox.repo.js";
import { countSourcesNeedingAttention } from "./knowledge-source-attention.repo.js";

// POST /knowledge-bits/approvals
export async function handleBulkApproveKnowledgeBits(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const body = await readJsonBody(req, z.union([bulkApproveKnowledgeBitsInput, z.object({ allPending: z.literal(true) })]));

  if (!body.ok) {
    sendJson(res, 400, { error: "invalid_input", message: body.issues });
    return;
  }

  const result = "allPending" in body.data
    ? await approveAllPendingKnowledgeBits()
    : await approveKnowledgeBitsBulk(body.data.knowledgeBitIds);

  await embedApprovedKnowledgeBits(result.approved);

  sendJson(res, 200, result);
}

// GET /knowledge-bits/pending-review/count
export async function handleCountPendingKnowledgeBits(res: http.ServerResponse): Promise<void> {
  const [count, attentionCount, inboxCount, triageEnabled] = await Promise.all([
    countPendingKnowledgeBits(),
    countSourcesNeedingAttention(),
    countInboxKnowledgeBits(),
    getTriageEnabled(),
  ]);

  sendJson(res, 200, { count, attentionCount, inboxCount, triageEnabled });
}
