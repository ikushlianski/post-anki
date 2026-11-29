import type http from "node:http";
import { IMPORT_RUNS_LIST_LIMIT, importRunRecordSchema } from "@post-anki/shared";
import { hasScope } from "../api-token/api-token.scopes.js";
import { getRequestAuthContext } from "../auth/request-auth-context.js";
import { readJsonBody, sendError, sendJson } from "../shared/http.js";
import { listImportRuns, upsertImportRun } from "./import-run.repo.js";

export async function handleCreateImportRun(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (!hasScope(getRequestAuthContext(req).scopes, "import-runs:write")) {
    sendError(res, 403, "missing_scope");

    return;
  }

  const body = await readJsonBody(req, importRunRecordSchema);

  if (!body.ok) {
    sendError(res, 400, "invalid_input", body.issues);

    return;
  }

  const { run, created } = await upsertImportRun(body.data);

  sendJson(res, created ? 201 : 200, run);
}

export async function handleListImportRuns(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  if (getRequestAuthContext(req).kind === "device_token") {
    sendError(res, 403, "api_key_cannot_read_import_runs");

    return;
  }

  const url = new URL(req.url ?? "/", "http://localhost");
  const requested = Number(url.searchParams.get("limit") ?? IMPORT_RUNS_LIST_LIMIT);
  const limit = Number.isInteger(requested) && requested > 0 ? Math.min(requested, IMPORT_RUNS_LIST_LIMIT) : IMPORT_RUNS_LIST_LIMIT;

  sendJson(res, 200, { runs: await listImportRuns(limit) });
}
