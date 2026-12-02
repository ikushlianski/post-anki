import type http from "node:http";
import {
  answerSocraticInput,
  socraticTutorUnavailableCode,
  startSocraticSessionInput,
} from "@post-anki/shared";
import { readJsonBody, sendError, sendJson } from "../shared/http.js";
import {
  answerSocraticSession,
  checkSessionIdle,
  completeSessionNow,
  startSocraticSession,
  type SocraticError,
} from "./socratic.service.js";
import { TutorUnavailableError } from "./tutor-unavailable.error.js";

const STATUS: Record<SocraticError, number> = {
  not_found: 404,
  not_confirmed: 409,
  turn_not_found: 404,
  already_answered: 409,
  session_completed: 409,
  calibration_required: 409,
};

export async function handleStartSocratic(
  req: http.IncomingMessage,
  res: http.ServerResponse,
): Promise<void> {
  const body = await readJsonBody(req, startSocraticSessionInput);

  if (!body.ok) {
    sendJson(res, 400, { error: "invalid_input", message: body.issues });
    return;
  }

  const result = await startSocraticSession(body.data, new Date().toISOString());

  if ("error" in result) {
    sendError(res, STATUS[result.error], result.error);
    return;
  }

  sendJson(res, 200, result);
}

export async function handleAnswerSocratic(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  sessionId: string,
): Promise<void> {
  const body = await readJsonBody(
    req,
    answerSocraticInput.omit({ sessionId: true }),
  );

  if (!body.ok) {
    sendJson(res, 400, { error: "invalid_input", message: body.issues });
    return;
  }

  let result: Awaited<ReturnType<typeof answerSocraticSession>>;

  try {
    result = await answerSocraticSession(
      { ...body.data, sessionId },
      new Date().toISOString(),
    );
  } catch (err) {
    if (err instanceof TutorUnavailableError) {
      sendJson(res, 503, {
        error: socraticTutorUnavailableCode,
        code: socraticTutorUnavailableCode,
      });

      return;
    }

    throw err;
  }

  if ("error" in result) {
    sendError(res, STATUS[result.error], result.error);
    return;
  }

  sendJson(res, 200, result);
}

// Bot-called only, not user-facing — polled by the /session-idle-sweep
// scheduled job (issue #27, spec.md Decision 5).
export async function handleCheckSocraticSessionIdle(
  res: http.ServerResponse,
  sessionId: string,
): Promise<void> {
  const result = await checkSessionIdle(sessionId, new Date().toISOString());

  if ("error" in result) {
    sendError(res, STATUS[result.error], result.error);
    return;
  }

  sendJson(res, 200, result);
}

// Backs the `/done` command (spec.md Decision 3) — shares the same
// active -> completed CAS and summary-build path checkSessionIdle uses.
export async function handleCompleteSocraticSession(
  res: http.ServerResponse,
  sessionId: string,
): Promise<void> {
  const result = await completeSessionNow(sessionId, new Date().toISOString());

  if ("error" in result) {
    sendError(res, STATUS[result.error], result.error);
    return;
  }

  sendJson(res, 200, result);
}
