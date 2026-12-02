import type {
  AnswerSocraticInput,
  AnswerSocraticResult,
  CheckSessionIdleResult,
  CompleteSocraticSessionResult,
  SocraticDegree,
  SocraticNextTopic,
  SocraticRung,
  SocraticSession,
  SocraticSessionSummary,
  StartSocraticSessionInput,
} from "@post-anki/shared";
import {
  countPriorWrong,
  deriveMissRung,
  deriveSocraticAction,
  deriveSocraticRung,
  gapMaturity,
  hasPriorPartial,
  inScopeGaps,
  isBlankAnswer,
  progressFromGaps,
} from "@post-anki/core";
import { evaluateSocratic } from "../mastra/socratic.agent.js";
import { log } from "../shared/log.js";
import { newId } from "../shared/id.js";
import { recordActivityToday } from "../streak/streak.service.js";
import { listGapsForTopic, persistGaps } from "../gap/gap.repo.js";
import {
  getTopicRow,
  rowDepth,
  writeTopicProgress,
  type TopicRow,
} from "../topic/topic-progress.repo.js";
import { getCurriculumContextForTopic } from "../curriculum/curriculum.repo.js";
import { gatherProbeGrounding } from "../probe/probe-grounding.js";
import { recordAnswerActivity } from "../liveness/answer-activity.js";
import { isSocraticGatedByCalibration } from "../probe/probe.service.js";
import {
  claimTurnAnswer,
  createSocraticSession,
  getActiveSocraticSessionRow,
  getSocraticSessionRow,
  getTurnRow,
  listTurnRows,
  markCheckpointShown,
  pendingTurn,
  recordTurnAnswer,
  releaseTurnAnswer,
  type SocraticSessionRow,
  type SocraticTurnRow,
} from "./socratic.repo.js";
import { rowToTurn } from "./socratic.map.js";
import { composeTutorReply } from "./compose-tutor-reply.js";
import { makeOpeningTurn, makeTurnForGap, openNextConcept } from "./open-turn.js";
import { TutorUnavailableError } from "./tutor-unavailable.error.js";
import { finalizeSession } from "./finalize-session.js";
import { findNextTopic } from "./next-topic.js";
import {
  buildSessionSummary,
  lastActivityAt,
  SESSION_IDLE_THRESHOLD_MS,
} from "./session-summary.js";

export type SocraticError =
  | "not_found"
  | "not_confirmed"
  | "turn_not_found"
  | "already_answered"
  | "session_completed"
  | "calibration_required";

// Soft checkpoint at 5+ exchanges (issue #27) — the literal number from the
// issue itself, no per-depth scaling.
const SOFT_CHECKPOINT_THRESHOLD = 5;
const MAX_TRIES = 4;
export const SESSION_TURN_CAP = 30;

const DEGREES: readonly string[] = ["correct", "slightly_wrong", "mostly_wrong"];

function sameConceptTries(
  turns: SocraticTurnRow[],
  current: SocraticTurnRow,
): { answer: string; degree: SocraticDegree }[] {
  const tries: { answer: string; degree: SocraticDegree }[] = [];

  for (const t of turns) {
    const same =
      t.id !== current.id &&
      t.gapId === current.gapId &&
      t.conceptLabel === current.conceptLabel;

    if (same && t.answer !== null && t.degree !== null && DEGREES.includes(t.degree)) {
      tries.push({ answer: t.answer, degree: t.degree as SocraticDegree });
    }
  }

  return tries.slice(-MAX_TRIES);
}

export async function startSocraticSession(
  input: StartSocraticSessionInput,
  now: string,
): Promise<SocraticSession | { error: SocraticError }> {
  const topicRow = await getTopicRow(input.topicId);

  if (!topicRow) {
    return { error: "not_found" };
  }

  const ctx = await getCurriculumContextForTopic(input.topicId);

  if (!ctx || ctx.status !== "confirmed") {
    return { error: "not_confirmed" };
  }

  if (await isSocraticGatedByCalibration(input.topicId)) {
    return { error: "calibration_required" };
  }

  if (!input.regenerate) {
    const active = await getActiveSocraticSessionRow(input.topicId);

    if (active) {
      const pending = await pendingTurn(active.id);

      if (pending) {
        return sessionDto(active, "active", pending);
      }

      const created = await openNextConcept(active.id, topicRow, now);

      if (created) {
        return sessionDto(active, "active", created);
      }

      await finalizeSession(active.id, now, "topic_done");

      return sessionDto(active, "completed", null);
    }
  } else {
    const active = await getActiveSocraticSessionRow(input.topicId);

    if (active) {
      await finalizeSession(active.id, now, "learner");
    }
  }

  const sessionId = newId("ssess");

  await createSocraticSession({
    id: sessionId,
    topicId: input.topicId,
    curriculumId: ctx.curriculumId,
    status: "active",
    createdAt: new Date(now),
    completedAt: null,
  });

  const sessionRow = await getSocraticSessionRow(sessionId);
  const created = await openNextConcept(sessionId, topicRow, now);

  if (!created) {
    await finalizeSession(sessionId, now, "topic_done");

    return sessionDto(sessionRow!, "completed", null);
  }

  return sessionDto(sessionRow!, "active", created);
}

export async function answerSocraticSession(
  input: AnswerSocraticInput,
  now: string,
): Promise<AnswerSocraticResult | { error: SocraticError }> {
  const session = await getSocraticSessionRow(input.sessionId);

  if (!session) {
    return { error: "not_found" };
  }

  const turn = await getTurnRow(input.turnId);

  if (!turn || turn.sessionId !== input.sessionId) {
    return { error: "turn_not_found" };
  }

  const topicRow = await getTopicRow(session.topicId);

  if (!topicRow) {
    return { error: "not_found" };
  }

  if (session.status === "completed") {
    return { error: "session_completed" };
  }

  if (turn.answeredAt) {
    return { error: "already_answered" };
  }

  if (isBlankAnswer(input.answer)) {
    return retryResult(topicRow, turn);
  }

  if (!(await claimTurnAnswer(turn.id, input.answer, now))) {
    return { error: "already_answered" };
  }

  const depth = rowDepth(topicRow);
  const gaps = await listGapsForTopic(session.topicId);
  const gap = turn.gapId ? gaps.find((g) => g.id === turn.gapId) ?? null : null;

  let evaluation: Awaited<ReturnType<typeof evaluateSocratic>>;
  let action: ReturnType<typeof deriveSocraticAction>;
  let reply: ReturnType<typeof composeTutorReply>;
  let rung: SocraticRung;

  try {
    const priorTurns = await listTurnRows(session.id);
    const earlierTries = sameConceptTries(priorTurns, turn);
    const priorDegrees = earlierTries.map((t) => t.degree);
    const grounding = (
      await gatherProbeGrounding(session.curriculumId, topicRow.title, turn.conceptLabel)
    ).text;

    try {
      evaluation = await evaluateSocratic(
        topicRow.title,
        turn.conceptLabel,
        input.answer,
        grounding,
        session.curriculumId,
        deriveMissRung(priorDegrees, depth),
        earlierTries,
      );
    } catch (err) {
      log.error({ err, conceptLabel: turn.conceptLabel }, "socratic_eval_failed");

      throw new TutorUnavailableError(err);
    }

    rung = deriveSocraticRung({ degree: evaluation.degree, priorDegrees, depth }).rung;

    action = deriveSocraticAction({
      degree: evaluation.degree,
      priorWrongCount: countPriorWrong(priorTurns, turn.gapId),
      priorEverPartial: hasPriorPartial(priorTurns, turn.gapId),
      depth,
    });

    reply = composeTutorReply({ evaluation, rung, conceptLabel: turn.conceptLabel });

    await recordTurnAnswer(turn.id, input.answer, evaluation.degree, action, now, {
      referenceAnswer: reply.referenceAnswer,
      rung,
    });
  } catch (err) {
    await releaseTurnAnswer(turn.id);

    throw err;
  }

  const covered =
    action === "advance" || action === "give_answer" || action === "move_on";

  if (covered && gap && gap.state === "open") {
    await persistGaps([{ ...gap, state: "covered", lastEvaluatedAt: now }]);
  }

  await refreshTopicProgress(topicRow, now);
  await recordAnswerActivity(session.curriculumId, now);

  let next: SocraticTurnRow | null = null;
  let status: "active" | "completed" = "active";
  let topicDone = false;

  if (covered) {
    topicDone = turn.gapId === null;
    next = topicDone ? null : await openNextConcept(session.id, topicRow, now);
  } else if (gap) {
    next = await makeTurnForGap(session.id, topicRow, gap, now, reply.nextPrompt);
  } else {
    next = await makeOpeningTurn(session.id, topicRow, now, reply.nextPrompt);
  }

  const after = await listGapsForTopic(session.topicId);
  const inScope = inScopeGaps(after, depth);

  await recordActivityToday(now);

  // Soft checkpoint (issue #27, spec.md Decision 2) — counted LIVE from the
  // answered-turn count, computed AFTER recordTurnAnswer above so the
  // just-answered turn is included. Guarded by checkpointShownAt so it
  // fires at most once per session. Suppressed when this same answer
  // naturally completed the session (all gaps covered) — that path already
  // has its own "Topic complete" message, and there's no next exchange to
  // checkpoint into.
  const turnsAfterAnswer = await listTurnRows(session.id);
  const answeredCount = turnsAfterAnswer.filter((t) => t.answeredAt).length;
  const capReached = !topicDone && answeredCount >= SESSION_TURN_CAP;
  let endSummary: SocraticSessionSummary | null = null;
  let nextTopic: SocraticNextTopic | null | undefined;

  if (topicDone || capReached) {
    const fin = await finalizeSession(
      session.id,
      now,
      topicDone ? "topic_done" : "turn_cap",
    );

    status = "completed";
    endSummary = "error" in fin ? null : fin.summary;
    nextTopic = topicDone ? await findNextTopic(topicRow) : undefined;
  }

  const checkpointReached =
    status === "active" &&
    session.checkpointShownAt === null &&
    answeredCount >= SOFT_CHECKPOINT_THRESHOLD;

  let checkpointSummary: SocraticSessionSummary | null = null;

  if (checkpointReached) {
    await markCheckpointShown(session.id, now);
    checkpointSummary = buildSessionSummary(turnsAfterAnswer, topicRow, after);
  }

  return {
    action,
    degree: evaluation.degree,
    feedback: reply.feedback,
    conceptLabel: turn.conceptLabel,
    covered,
    next: next && !capReached ? rowToTurn(next) : null,
    status,
    conceptsCovered: inScope.filter((g) => g.state === "covered").length,
    conceptsTotal: inScope.length,
    topicMaturity: gapMaturity(after, depth),
    checkpointReached,
    checkpointSummary: checkpointSummary ?? endSummary,
    rung,
    ...(nextTopic === undefined ? {} : { nextTopic }),
  };
}

export async function checkSessionIdle(
  sessionId: string,
  now: string,
): Promise<CheckSessionIdleResult | { error: SocraticError }> {
  const session = await getSocraticSessionRow(sessionId);

  if (!session) {
    return { error: "not_found" };
  }

  if (session.status !== "active") {
    return { idle: false };
  }

  const turns = await listTurnRows(session.id);
  const pending = await pendingTurn(session.id);
  const last = lastActivityAt(pending, turns);
  const idleMs = new Date(now).getTime() - last.getTime();

  if (idleMs < SESSION_IDLE_THRESHOLD_MS) {
    return { idle: false };
  }

  const result = await finalizeSession(sessionId, now, "idle");

  if ("error" in result) {
    return result;
  }

  if (!result.completed) {
    return { idle: false };
  }

  return { idle: true, summary: result.summary };
}

export async function completeSessionNow(
  sessionId: string,
  now: string,
): Promise<CompleteSocraticSessionResult | { error: SocraticError }> {
  const result = await finalizeSession(sessionId, now, "learner");

  if ("error" in result) {
    return result;
  }

  return { completed: result.completed, summary: result.summary };
}

async function retryResult(
  topicRow: TopicRow,
  turn: SocraticTurnRow,
): Promise<AnswerSocraticResult> {
  const depth = rowDepth(topicRow);
  const gaps = await listGapsForTopic(topicRow.id);
  const inScope = inScopeGaps(gaps, depth);

  return {
    action: "retry",
    degree: null,
    feedback: "I didn't catch an answer there — give it another go:",
    conceptLabel: turn.conceptLabel,
    covered: false,
    next: rowToTurn(turn),
    status: "active",
    conceptsCovered: inScope.filter((g) => g.state === "covered").length,
    conceptsTotal: inScope.length,
    topicMaturity: gapMaturity(gaps, depth),
    checkpointReached: false,
    checkpointSummary: null,
  };
}

async function sessionDto(
  session: SocraticSessionRow,
  status: "active" | "completed",
  current: SocraticTurnRow | null,
): Promise<SocraticSession> {
  const topicRow = await getTopicRow(session.topicId);
  const depth = topicRow ? rowDepth(topicRow) : "working";
  const gaps = await listGapsForTopic(session.topicId);
  const inScope = inScopeGaps(gaps, depth);

  return {
    id: session.id,
    topicId: session.topicId,
    curriculumId: session.curriculumId,
    status,
    current: current ? rowToTurn(current) : null,
    conceptsTotal: inScope.length,
    conceptsCovered: inScope.filter((g) => g.state === "covered").length,
    topicMaturity: gapMaturity(gaps, depth),
  };
}

async function refreshTopicProgress(
  topicRow: TopicRow,
  now: string,
): Promise<void> {
  const gaps = await listGapsForTopic(topicRow.id);
  const attempts = Math.max(topicRow.progressAttempts, 1);
  const progress = progressFromGaps(gaps, rowDepth(topicRow), attempts, now);
  const remaining = inScopeGaps(gaps, rowDepth(topicRow)).filter(
    (g) => g.state === "open",
  );
  const learningStatus = remaining.length === 0 ? "reviewing" : "probing";

  await writeTopicProgress(topicRow.id, progress, learningStatus);
}
