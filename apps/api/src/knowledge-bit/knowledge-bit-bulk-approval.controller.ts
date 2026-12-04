import type http from "node:http";
import { z } from "zod";
import { approvePendingSubjectInput, bulkApproveKnowledgeBitsInput } from "@post-anki/shared";
import { readJsonBody, sendJson } from "../shared/http.js";
import { embedApprovedKnowledgeBits } from "./knowledge-bit-approval-embedding.orchestrator.js";
import {
  approveKnowledgeBitsBulk,
  approveAllPendingKnowledgeBits,
  approvePendingKnowledgeBitsForSubject,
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
  const body = await readJsonBody(req, z.union([
    bulkApproveKnowledgeBitsInput.strict(),
    approvePendingSubjectInput,
    z.object({ allPending: z.literal(true) }).strict(),
  ]));

  if (!body.ok) {
    sendJson(res, 400, { error: "invalid_input", message: body.issues });
    return;
  }

  const input = body.data;
  const result = "subjectId" in input
    ? await approvePendingKnowledgeBitsForSubject(input.subjectId)
    : "allPending" in input
      ? await approveAllPendingKnowledgeBits()
      : await approveKnowledgeBitsBulk(input.knowledgeBitIds);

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
