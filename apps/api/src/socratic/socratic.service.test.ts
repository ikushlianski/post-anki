import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AnswerSocraticResult,
  CheckSessionIdleResult,
  CompleteSocraticSessionResult,
  Gap,
} from "@post-anki/shared";
import type { TopicRow } from "../topic/topic-progress.repo.js";
import type { SocraticSessionRow, SocraticTurnRow } from "./socratic.repo.js";

// A small stateful fake of socratic.repo.js — the checkpoint/finalize logic
// under test lives entirely in socratic.service.ts and depends on turn
// count and session status evolving realistically across several sequential
// calls (five-plus exchanges in one session), which a value-only mock
// can't express. Mirrors this codebase's existing pattern of mocking
// dependency modules with `vi.fn()` wrappers (probe.service.test.ts), just
// backed by an in-memory store instead of fixed return values.
const callLog: string[] = [];

let sessionRow: SocraticSessionRow;
let turnsStore: SocraticTurnRow[];

function resetFakeSocraticRepo(overrides: Partial<SocraticSessionRow> = {}): void {
  sessionRow = {
    id: "ss1",
    topicId: "t1",
    curriculumId: "c1",
    status: "active",
    createdAt: new Date("2026-08-14T08:00:00.000Z"),
    completedAt: null,
    checkpointShownAt: null,
    reviewFiledCount: null,
    endReason: null,
    ...overrides,
  };
  turnsStore = [];
  callLog.length = 0;
}

function seedTurn(over: Partial<SocraticTurnRow> = {}): SocraticTurnRow {
  const turn: SocraticTurnRow = {
    id: "turn-1",
    sessionId: "ss1",
    gapId: "g1",
    conceptLabel: "Server functions",
    order: turnsStore.length + 1,
    prompt: "Explain a server function.",
    answer: null,
    degree: null,
    action: null,
    createdAt: new Date("2026-08-14T08:00:00.000Z"),
    answeredAt: null,
    archetype: null,
    referenceAnswer: null,
    rung: null,
    ...over,
  };

  turnsStore.push(turn);

  return turn;
}

const getSocraticSessionRow = vi.fn(async (id: string) =>
  sessionRow.id === id ? { ...sessionRow } : null,
);
const getTurnRow = vi.fn(async (id: string) => {
  const t = turnsStore.find((x) => x.id === id);

  return t ? { ...t } : null;
});
const listTurnRows = vi.fn(async (sessionId: string) => {
  callLog.push("listTurnRows");

  return turnsStore
    .filter((t) => t.sessionId === sessionId)
    .sort((a, b) => a.order - b.order)
    .map((t) => ({ ...t }));
});
const pendingTurn = vi.fn(async (sessionId: string) => {
  const rows = turnsStore
    .filter((t) => t.sessionId === sessionId && t.answer === null)
    .sort((a, b) => b.order - a.order);

  return rows[0] ? { ...rows[0] } : null;
});
const insertTurn = vi.fn(async (turn: SocraticTurnRow) => {
  turnsStore.push({ ...turn });
});
const recordTurnAnswer = vi.fn(
  async (
    turnId: string,
    answer: string,
    degree: string,
    action: string,
    now: string,
    tutor: { referenceAnswer: string; rung: string } | null = null,
  ) => {
    callLog.push("recordTurnAnswer");
    const t = turnsStore.find((x) => x.id === turnId);

    if (t) {
      t.answer = answer;
      t.degree = degree as never;
      t.action = action as never;
      t.answeredAt = new Date(now);
      t.referenceAnswer = tutor?.referenceAnswer ?? null;
      t.rung = tutor?.rung ?? null;
    }
  },
);
const getMostRecentTurnArchetype = vi.fn(async (sessionId: string, gapId: string) => {
  const rows = turnsStore
    .filter((t) => t.sessionId === sessionId && t.gapId === gapId)
    .sort((a, b) => b.order - a.order);

  return rows[0]?.archetype ?? null;
});
const claimTurnAnswer = vi.fn(async (turnId: string, answer: string, now: string) => {
  const t = turnsStore.find((x) => x.id === turnId);

  if (!t || t.answeredAt) {
    return false;
  }

  t.answer = answer;
  t.answeredAt = new Date(now);

  return true;
});
const releaseTurnAnswer = vi.fn(async (turnId: string) => {
  const t = turnsStore.find((x) => x.id === turnId);

  if (t && t.degree === null) {
    t.answer = null;
    t.answeredAt = null;
  }
});
const completeSocraticSession = vi.fn(
  async (id: string, now: string, endReason: SocraticSessionRow["endReason"] = null) => {
  if (sessionRow.id === id && sessionRow.status === "active") {
    sessionRow = { ...sessionRow, status: "completed", completedAt: new Date(now), endReason };

    return { ...sessionRow };
  }

  return null;
});
const setReviewFiledCount = vi.fn(async (id: string, count: number) => {
  if (sessionRow.id === id) {
    sessionRow = { ...sessionRow, reviewFiledCount: count };
  }
});
const markCheckpointShown = vi.fn(async (id: string, now: string) => {
  if (sessionRow.id === id && sessionRow.checkpointShownAt === null) {
    sessionRow = { ...sessionRow, checkpointShownAt: new Date(now) };
  }
});
const createSocraticSession = vi.fn(async (session: SocraticSessionRow) => {
  sessionRow = { ...session };
});
const getActiveSocraticSessionRow = vi.fn(async () => null);

vi.mock("./socratic.repo.js", () => ({
  getSocraticSessionRow: (id: string) => getSocraticSessionRow(id),
  getTurnRow: (id: string) => getTurnRow(id),
  listTurnRows: (sessionId: string) => listTurnRows(sessionId),
  pendingTurn: (sessionId: string) => pendingTurn(sessionId),
  insertTurn: (turn: SocraticTurnRow) => insertTurn(turn),
  recordTurnAnswer: (
    turnId: string,
    answer: string,
    degree: string,
    action: string,
    now: string,
    tutor?: { referenceAnswer: string; rung: string } | null,
  ) => recordTurnAnswer(turnId, answer, degree, action, now, tutor),
  getMostRecentTurnArchetype: (sessionId: string, gapId: string) =>
    getMostRecentTurnArchetype(sessionId, gapId),
  claimTurnAnswer: (turnId: string, answer: string, now: string) =>
    claimTurnAnswer(turnId, answer, now),
  releaseTurnAnswer: (turnId: string) => releaseTurnAnswer(turnId),
  completeSocraticSession: (id: string, now: string, endReason?: SocraticSessionRow["endReason"]) =>
    completeSocraticSession(id, now, endReason),
  setReviewFiledCount: (id: string, count: number) => setReviewFiledCount(id, count),
  markCheckpointShown: (id: string, now: string) => markCheckpointShown(id, now),
  createSocraticSession: (session: SocraticSessionRow) => createSocraticSession(session),
  getActiveSocraticSessionRow: () => getActiveSocraticSessionRow(),
}));

const TOPIC_ROW = {
  id: "t1",
  title: "TanStack Start",
  depth: "working",
} as unknown as TopicRow;

const CORRECT_EVAL = {
  degree: "correct",
  whatWasRight: "",
  pointOut: "",
  explanation: "",
  correctAnswer: "",
  verdictLine: "Right.",
  hint: "",
  followUpQuestion: "",
};

const GAP: Gap = {
  id: "g1",
  topicId: "t1",
  label: "Server functions",
  depth: "working",
  origin: "ai",
  state: "open",
  wanted: true,
  concern: null,
  lastEvaluatedAt: null,
  triageState: "untriaged",
  triagedAt: null,
  deferredUntil: null,
  deferralCount: 0,
  dismissedAt: null,
  dismissedCheckinSentAt: null,
  untriagedSince: "2026-06-24T00:00:00.000Z",
  autoDeferredAt: null,
};

const getTopicRow = vi.fn(async () => TOPIC_ROW);
const writeTopicProgress = vi.fn(async (..._args: unknown[]) => {});

vi.mock("../topic/topic-progress.repo.js", () => ({
  getTopicRow: () => getTopicRow(),
  rowDepth: (row: TopicRow) => row.depth,
  writeTopicProgress: (...args: unknown[]) => writeTopicProgress(...args),
}));

const listGapsForTopic = vi.fn(async () => [GAP]);
const persistGaps = vi.fn(async (_gaps: unknown) => {});

vi.mock("../gap/gap.repo.js", () => ({
  listGapsForTopic: () => listGapsForTopic(),
  persistGaps: (gaps: unknown) => persistGaps(gaps),
}));

const gatherProbeGrounding = vi.fn(async (..._args: unknown[]) => ({
  text: "",
  citations: [] as string[],
}));

vi.mock("../probe/probe-grounding.js", () => ({
  gatherProbeGrounding: (...args: unknown[]) => gatherProbeGrounding(...args),
}));

const fileKeyedNotes = vi.fn(async (..._args: unknown[]) => ({
  created: 0,
  alreadyPresent: 0,
  sourceIds: [] as string[],
}));

vi.mock("../mcp/file-keyed-notes.js", () => ({
  fileKeyedNotes: (...args: unknown[]) => fileKeyedNotes(...args),
}));

const findNextTopic = vi.fn(async (..._args: unknown[]) => null as null | { topicId: string; title: string });

vi.mock("./next-topic.js", () => ({
  findNextTopic: (...args: unknown[]) => findNextTopic(...args),
}));

vi.mock("../curriculum/curriculum.repo.js", () => ({
  getCurriculum: vi.fn(async () => ({ id: "c1", name: "High-load", subjectId: "s1" })),
  getCurriculumContextForTopic: vi.fn(async () => ({
    curriculumId: "c1",
    status: "confirmed",
    speed: "normal",
    hinting: false,
  })),
}));

const buildProbeQuestionForGap = vi.fn(
  async (..._args: unknown[]) => null as null | { prompt: string; archetype: string | null },
);

vi.mock("../probe/probe.service.js", () => ({
  buildProbeQuestionForGap: (...args: unknown[]) => buildProbeQuestionForGap(...args),
  isSocraticGatedByCalibration: vi.fn(async () => false),
}));

vi.mock("../streak/streak.service.js", () => ({
  recordActivityToday: vi.fn(async () => {}),
}));

vi.mock("../liveness/answer-activity.js", () => ({
  recordAnswerActivity: vi.fn(async () => {}),
}));

vi.mock("../shared/log.js", () => ({
  log: { error: vi.fn(), info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

const evaluateSocratic = vi.fn();

vi.mock("../mastra/socratic.agent.js", () => ({
  evaluateSocratic: (...args: unknown[]) => evaluateSocratic(...args),
}));

const { TutorUnavailableError } = await import("./tutor-unavailable.error.js");
const { answerSocraticSession, checkSessionIdle, completeSessionNow, startSocraticSession } =
  await import("./socratic.service.js");

function unwrapAnswer(
  result: AnswerSocraticResult | { error: unknown },
): AnswerSocraticResult {
  if ("error" in result) {
    throw new Error(`unexpected error result: ${String(result.error)}`);
  }

  return result;
}

function unwrapComplete(
  result: CompleteSocraticSessionResult | { error: unknown },
): CompleteSocraticSessionResult {
  if ("error" in result) {
    throw new Error(`unexpected error result: ${String(result.error)}`);
  }

  return result;
}

function unwrapIdle(
  result: CheckSessionIdleResult | { error: unknown },
): CheckSessionIdleResult {
  if ("error" in result) {
    throw new Error(`unexpected error result: ${String(result.error)}`);
  }

  return result;
}

async function answer(turnId: string, now: string) {
  const result = await answerSocraticSession({ sessionId: "ss1", turnId, answer: "yes" }, now);

  return unwrapAnswer(result);
}

describe("answerSocraticSession — soft checkpoint at 5+ exchanges (issue #27)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFakeSocraticRepo();
    seedTurn();
    getTopicRow.mockResolvedValue(TOPIC_ROW);
    listGapsForTopic.mockResolvedValue([GAP]);
    evaluateSocratic.mockResolvedValue(CORRECT_EVAL);
  });

  it("does not fire before the 5th answered turn, and fires exactly on it (AC 5, 6, 9)", async () => {
    let turnId = "turn-1";

    for (let i = 1; i <= 4; i++) {
      const result = await answer(turnId, `2026-08-14T08:0${i}:00.000Z`);

      expect(result.checkpointReached).toBe(false);
      expect(result.status).toBe("active");
      turnId = result.next!.id;
    }

    const fifth = await answer(turnId, "2026-08-14T08:05:00.000Z");

    expect(fifth.checkpointReached).toBe(true);
    expect(fifth.status).toBe("active");
    expect(fifth.checkpointSummary).not.toBeNull();
    expect(fifth.checkpointSummary!.exchangeCount).toBe(5);
  });

  it("never re-fires on exchange 6, 7, 8 once already shown this session (AC 13)", async () => {
    let turnId = "turn-1";

    for (let i = 1; i <= 5; i++) {
      const result = await answer(turnId, `2026-08-14T08:0${i}:00.000Z`);
      turnId = result.next!.id;
    }

    for (let i = 6; i <= 8; i++) {
      const result = await answer(turnId, `2026-08-14T08:0${i}:00.000Z`);

      expect(result.checkpointReached).toBe(false);
      expect(result.checkpointSummary).toBeNull();
      turnId = result.next!.id;
    }
  });

  it("never re-triggers when checkpointShownAt is already set, even past the threshold (AC 6)", async () => {
    resetFakeSocraticRepo({ checkpointShownAt: new Date("2026-08-14T08:00:00.000Z") });
    seedTurn();

    for (let i = 0; i < 5; i++) {
      seedTurn({
        id: `pre-${i}`,
        order: turnsStore.length + 1,
        answer: "yes",
        degree: "correct",
        action: "advance",
        answeredAt: new Date("2026-08-14T07:00:00.000Z"),
      });
    }

    const result = await answer(turnsStore[0]!.id, "2026-08-14T09:00:00.000Z");

    expect(result.checkpointReached).toBe(false);
    expect(markCheckpointShown).not.toHaveBeenCalled();
  });

  it("keeps generating `next` eagerly and unmodified — checkpointReached is additive, not a branch that skips generation (AC 8)", async () => {
    let turnId = "turn-1";

    for (let i = 1; i <= 4; i++) {
      const result = await answer(turnId, `2026-08-14T08:0${i}:00.000Z`);
      turnId = result.next!.id;
    }

    const fifth = await answer(turnId, "2026-08-14T08:05:00.000Z");

    expect(fifth.checkpointReached).toBe(true);
    expect(fifth.next).not.toBeNull();
    expect(fifth.covered).toBe(true);
  });

  // AC 5 is an ordering claim, not just a value claim: the answered-turn
  // count that decides checkpointReached must be read AFTER
  // recordTurnAnswer persists the just-answered turn, not before.
  it("computes the checkpoint count from a listTurnRows call issued AFTER recordTurnAnswer (AC 5)", async () => {
    await answer("turn-1", "2026-08-14T08:01:00.000Z");

    const recordIndex = callLog.indexOf("recordTurnAnswer");
    const checkpointCountIndex = callLog.lastIndexOf("listTurnRows");

    expect(recordIndex).toBeGreaterThanOrEqual(0);
    expect(checkpointCountIndex).toBeGreaterThan(recordIndex);
  });
});

describe("finalizeSession (shared by /done and the inactivity sweep) — issue #27", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFakeSocraticRepo();
    getTopicRow.mockResolvedValue(TOPIC_ROW);
    listGapsForTopic.mockResolvedValue([GAP]);
  });

  it("completeSessionNow marks a never-answered session completed but returns no summary (AC 30)", async () => {
    seedTurn({ answer: null, answeredAt: null });

    const result = unwrapComplete(await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z"));

    expect(result.completed).toBe(true);
    expect(result.summary).toBeNull();
    expect(sessionRow.status).toBe("completed");
  });

  it("completeSessionNow returns a real summary once at least one turn was answered (Scenario 2)", async () => {
    seedTurn({
      answer: "yes",
      degree: "correct",
      action: "advance",
      answeredAt: new Date("2026-08-14T08:00:00.000Z"),
    });

    const result = unwrapComplete(await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z"));

    expect(result.completed).toBe(true);
    expect(result.summary).not.toBeNull();
    expect(result.summary!.exchangeCount).toBe(1);
    expect(result.summary!.solidConcepts).toEqual(["Server functions"]);
    // AC 28/29 — the honest-zero-gaps state, even for a session with real
    // solid-understanding content.
    expect(result.summary!.mostRecentGap).toBeNull();
    expect(result.summary!.gapsLoggedCount).toBe(0);
  });

  it("a second finalize call on an already-completed session loses the race and sends nothing (AC 24-26)", async () => {
    seedTurn({
      answer: "yes",
      degree: "correct",
      action: "advance",
      answeredAt: new Date("2026-08-14T08:00:00.000Z"),
    });

    const first = unwrapComplete(await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z"));
    const second = unwrapComplete(await completeSessionNow("ss1", "2026-08-14T09:00:05.000Z"));

    expect(first.completed).toBe(true);
    expect(second.completed).toBe(false);
    expect(second.summary).toBeNull();
  });

  it("checkSessionIdle returns idle:false when the pending turn is under 30 minutes old (AC 18)", async () => {
    seedTurn({ createdAt: new Date("2026-08-14T08:45:00.000Z") });

    const result = unwrapIdle(await checkSessionIdle("ss1", "2026-08-14T09:00:00.000Z"));

    expect(result).toEqual({ idle: false });
    expect(sessionRow.status).toBe("active");
  });

  it("checkSessionIdle completes the session and returns a summary once 30+ minutes have passed (AC 19)", async () => {
    seedTurn({
      id: "answered-1",
      order: 1,
      answer: "yes",
      degree: "correct",
      action: "advance",
      answeredAt: new Date("2026-08-14T08:00:00.000Z"),
    });
    seedTurn({ id: "pending-1", order: 2, createdAt: new Date("2026-08-14T08:10:00.000Z") });

    const result = unwrapIdle(await checkSessionIdle("ss1", "2026-08-14T08:41:00.000Z"));

    expect(result.idle).toBe(true);
    expect(result.summary).not.toBeNull();
    expect(sessionRow.status).toBe("completed");
  });

  it("checkSessionIdle never reads chat_context — its only inputs are the session's own turns/pending state (AC 17)", async () => {
    seedTurn({ createdAt: new Date("2026-08-14T08:00:00.000Z") });

    await checkSessionIdle("ss1", "2026-08-14T08:40:00.000Z");

    expect(pendingTurn).toHaveBeenCalledWith("ss1");
    expect(listTurnRows).toHaveBeenCalledWith("ss1");
  });
});

describe("LRU archetype rotation (issue #36) — session-id threading and turn stamping", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFakeSocraticRepo();
    getTopicRow.mockResolvedValue(TOPIC_ROW);
    listGapsForTopic.mockResolvedValue([GAP]);
  });

  it("AC 27, 30 — opening a new concept passes session.id as the trailing socraticSessionId and stamps the returned archetype onto the new turn", async () => {
    buildProbeQuestionForGap.mockResolvedValueOnce({
      prompt: "Framed question",
      archetype: "cross_cutting",
    });

    const result = await startSocraticSession({ topicId: "t1" }, "2026-08-14T08:00:00.000Z");

    if ("error" in result) throw new Error(`unexpected error: ${result.error}`);

    expect(buildProbeQuestionForGap).toHaveBeenCalledWith(
      "t1",
      GAP,
      "socratic",
      "2026-08-14T08:00:00.000Z",
      result.id,
    );

    const insertedTurn = insertTurn.mock.calls[0]![0] as { archetype: string | null };

    expect(insertedTurn.archetype).toBe("cross_cutting");
  });

  it("AC 27, 30 — the retry branch asks the tutor's narrower question and keeps the concept's archetype without a new model call", async () => {
    seedTurn({ id: "turn-1", archetype: "scenario_based" });
    evaluateSocratic.mockResolvedValue({
      ...CORRECT_EVAL,
      degree: "mostly_wrong",
      verdictLine: "Not quite yet.",
      correctAnswer: "the real answer",
      followUpQuestion: "What breaks first under load?",
    });

    const result = await answer("turn-1", "2026-08-14T08:01:00.000Z");

    expect(buildProbeQuestionForGap).not.toHaveBeenCalled();
    expect(result.next?.prompt).toBe("What breaks first under load?");

    const insertedTurn = insertTurn.mock.calls[0]![0] as { archetype: string | null };

    expect(insertedTurn.archetype).toBe("scenario_based");
  });

  it("stamps archetype: null on the new turn when buildProbeQuestionForGap falls back to null (defensive)", async () => {
    buildProbeQuestionForGap.mockResolvedValueOnce(null);

    await startSocraticSession({ topicId: "t1" }, "2026-08-14T08:00:00.000Z");

    const insertedTurn = insertTurn.mock.calls[0]![0] as { archetype: string | null };

    expect(insertedTurn.archetype).toBeNull();
  });
});

describe("answerSocraticSession — one answer per turn, none into a finished session", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFakeSocraticRepo();
    seedTurn();
    getTopicRow.mockResolvedValue(TOPIC_ROW);
    listGapsForTopic.mockResolvedValue([GAP]);
    evaluateSocratic.mockResolvedValue(CORRECT_EVAL);
  });

  it("should refuse a second submit for the same turn without calling the model again", async () => {
    const first = await answerSocraticSession(
      { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
      "2026-08-14T08:01:00.000Z",
    );
    const callsAfterFirst = evaluateSocratic.mock.calls.length;
    const second = await answerSocraticSession(
      { sessionId: "ss1", turnId: "turn-1", answer: "changed my mind" },
      "2026-08-14T08:02:00.000Z",
    );

    expect("error" in first).toBe(false);
    expect(second).toEqual({ error: "already_answered" });
    expect(evaluateSocratic.mock.calls.length).toBe(callsAfterFirst);
    expect(turnsStore.find((t) => t.id === "turn-1")!.answer).toBe("yes");
  });

  it("should let only one of two simultaneous submits reach the model", async () => {
    const results = await Promise.all([
      answerSocraticSession(
        { sessionId: "ss1", turnId: "turn-1", answer: "a" },
        "2026-08-14T08:01:00.000Z",
      ),
      answerSocraticSession(
        { sessionId: "ss1", turnId: "turn-1", answer: "b" },
        "2026-08-14T08:01:00.000Z",
      ),
    ]);
    const refused = results.filter((r) => "error" in r);

    expect(refused).toEqual([{ error: "already_answered" }]);
    expect(evaluateSocratic).toHaveBeenCalledTimes(1);
  });

  it("should refuse an answer into a completed session without calling the model", async () => {
    resetFakeSocraticRepo({ status: "completed", completedAt: new Date("2026-08-14T08:00:30.000Z") });
    seedTurn();

    const result = await answerSocraticSession(
      { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
      "2026-08-14T08:01:00.000Z",
    );

    expect(result).toEqual({ error: "session_completed" });
    expect(evaluateSocratic).not.toHaveBeenCalled();
  });

  it("should free the turn for a retry when grounding or evaluation fails", async () => {
    gatherProbeGrounding.mockRejectedValueOnce(new Error("provider down"));

    await expect(
      answerSocraticSession(
        { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
        "2026-08-14T08:01:00.000Z",
      ),
    ).rejects.toThrow("provider down");

    const retry = await answerSocraticSession(
      { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
      "2026-08-14T08:02:00.000Z",
    );

    expect("error" in retry).toBe(false);
  });

  it("should write nothing and free the turn when the tutor model fails, so the same question can be retried", async () => {
    evaluateSocratic.mockRejectedValueOnce(new Error("model down"));

    await expect(
      answerSocraticSession(
        { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
        "2026-08-14T08:01:00.000Z",
      ),
    ).rejects.toBeInstanceOf(TutorUnavailableError);

    const turn = turnsStore.find((t) => t.id === "turn-1")!;

    expect(turn.answer).toBeNull();
    expect(turn.degree).toBeNull();
    expect(recordTurnAnswer).not.toHaveBeenCalled();
    expect(persistGaps).not.toHaveBeenCalled();

    const retry = await answerSocraticSession(
      { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
      "2026-08-14T08:02:00.000Z",
    );

    expect("error" in retry).toBe(false);
  });

  it("should free the turn for a retry when saving the evaluated answer fails", async () => {
    recordTurnAnswer.mockRejectedValueOnce(new Error("db down"));

    await expect(
      answerSocraticSession(
        { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
        "2026-08-14T08:01:00.000Z",
      ),
    ).rejects.toThrow("db down");

    const retry = await answerSocraticSession(
      { sessionId: "ss1", turnId: "turn-1", answer: "yes" },
      "2026-08-14T08:02:00.000Z",
    );

    expect("error" in retry).toBe(false);
  });
});

describe("answerSocraticSession — tutor rung and reply", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFakeSocraticRepo();
    seedTurn();
    getTopicRow.mockResolvedValue(TOPIC_ROW);
    listGapsForTopic.mockResolvedValue([GAP]);
  });

  const MISS = {
    ...CORRECT_EVAL,
    degree: "slightly_wrong",
    verdictLine: "You're partly there.",
    hint: "Think about two writers.",
    explanation: "Short explanation.",
    correctAnswer: "The full reference answer for review cards only.",
    followUpQuestion: "What happens to a read after a write?",
  };

  it("should hand the model the earlier tries on the same concept and the rung a miss leads to", async () => {
    seedTurn({
      id: "turn-0",
      order: 0,
      answer: "first try",
      degree: "mostly_wrong",
      action: "explain_hint",
      answeredAt: new Date("2026-08-14T07:00:00.000Z"),
    });
    evaluateSocratic.mockResolvedValue(MISS);

    await answer("turn-1", "2026-08-14T08:01:00.000Z");

    const args = evaluateSocratic.mock.calls[0]!;

    expect(args[5]).toBe("RESOLVE");
    expect(args[6]).toEqual([{ answer: "first try", degree: "mostly_wrong" }]);
  });

  it("should store the reference answer and rung on the turn but never return the reference answer", async () => {
    evaluateSocratic.mockResolvedValue(MISS);

    const result = await answer("turn-1", "2026-08-14T08:01:00.000Z");
    const stored = turnsStore.find((t) => t.id === "turn-1")!;

    expect(stored.referenceAnswer).toBe(MISS.correctAnswer);
    expect(stored.rung).toBe("NARROW");
    expect(result.rung).toBe("NARROW");
    expect(result.degree).toBe("slightly_wrong");
    expect(JSON.stringify(result)).not.toContain(MISS.correctAnswer);
    expect(result.next?.prompt).toBe(MISS.followUpQuestion);
  });

  it("should park the concept without revealing anything when the learner was never partly right", async () => {
    seedTurn({
      id: "turn-0",
      order: 0,
      answer: "no idea",
      degree: "mostly_wrong",
      action: "explain_hint",
      answeredAt: new Date("2026-08-14T07:00:00.000Z"),
    });
    evaluateSocratic.mockResolvedValue({ ...MISS, degree: "mostly_wrong" });

    const result = await answer("turn-1", "2026-08-14T08:01:00.000Z");

    expect(result.rung).toBe("MOVE_ON");
    expect(result.action).toBe("move_on");
    expect(result.feedback).toContain("Let's park this one; it's going into your review cards.");
    expect(result.feedback).not.toContain(MISS.explanation);
  });
});

describe("answerSocraticSession and finalize — end reasons, review filing, next topic", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetFakeSocraticRepo();
    getTopicRow.mockResolvedValue(TOPIC_ROW);
    listGapsForTopic.mockResolvedValue([GAP]);
    evaluateSocratic.mockResolvedValue(CORRECT_EVAL);
  });

  function seedAnswered(count: number): void {
    for (let i = 1; i <= count; i++) {
      seedTurn({
        id: `done-${i}`,
        order: i,
        answer: "yes",
        degree: "correct",
        action: "advance",
        answeredAt: new Date("2026-08-14T07:00:00.000Z"),
      });
    }
  }

  it("should end the session with the normal summary and reason turn_cap on the 30th answer", async () => {
    seedAnswered(29);
    seedTurn({ id: "last", order: 30 });

    const result = await answer("last", "2026-08-14T08:00:00.000Z");

    expect(result.status).toBe("completed");
    expect(result.next).toBeNull();
    expect(result.checkpointSummary?.exchangeCount).toBe(30);
    expect(sessionRow.endReason).toBe("turn_cap");
  });

  it("should keep the session open on the 29th answer", async () => {
    seedAnswered(28);
    seedTurn({ id: "last", order: 29 });

    const result = await answer("last", "2026-08-14T08:00:00.000Z");

    expect(result.status).toBe("active");
    expect(sessionRow.endReason).toBeNull();
  });

  it("should record the learner and idle reasons", async () => {
    seedTurn({ answer: "yes", degree: "correct", action: "advance", answeredAt: new Date("2026-08-14T08:00:00.000Z") });
    await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z");

    expect(sessionRow.endReason).toBe("learner");

    resetFakeSocraticRepo();
    seedTurn({ createdAt: new Date("2026-08-14T07:00:00.000Z") });
    await checkSessionIdle("ss1", "2026-08-14T09:00:00.000Z");

    expect(sessionRow.endReason).toBe("idle");
  });

  it("should file one note per revealed or parked concept and report the count", async () => {
    seedTurn({ id: "a", gapId: "g1", conceptLabel: "Sharding", order: 1, answer: "x", degree: "mostly_wrong", action: "give_answer", rung: "REVEAL", referenceAnswer: "Split data by key.", answeredAt: new Date("2026-08-14T08:00:00.000Z") });
    seedTurn({ id: "b", gapId: "g2", conceptLabel: "Hinted", order: 2, answer: "x", degree: "correct", action: "advance", rung: "CONFIRM", referenceAnswer: "Hidden.", answeredAt: new Date("2026-08-14T08:01:00.000Z") });
    seedTurn({ id: "c", gapId: null, conceptLabel: "Opening", order: 3, answer: "x", degree: "mostly_wrong", action: "move_on", rung: "MOVE_ON", referenceAnswer: "Fallback.", answeredAt: new Date("2026-08-14T08:02:00.000Z") });

    const result = unwrapComplete(await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z"));

    expect(fileKeyedNotes).toHaveBeenCalledWith(
      [
        { key: "socratic:ss1:g1", text: "Sharding\n\nSplit data by key." },
        { key: "socratic:ss1:opening", text: "Opening\n\nFallback." },
      ],
      "s1",
      { sourceKind: "ai-session", origin: "Socratic tutor: High-load / TanStack Start" },
    );
    expect(sessionRow.reviewFiledCount).toBe(2);
    expect(result.summary?.missedConcepts).toEqual(["Sharding", "Opening"]);
    expect(result.summary?.reviewFiledCount).toBe(2);
  });

  it("should not file anything on the race loser", async () => {
    seedTurn({ rung: "REVEAL", referenceAnswer: "r", answer: "x", degree: "mostly_wrong", action: "give_answer", answeredAt: new Date("2026-08-14T08:00:00.000Z") });
    await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z");
    fileKeyedNotes.mockClear();

    await completeSessionNow("ss1", "2026-08-14T09:00:05.000Z");

    expect(fileKeyedNotes).not.toHaveBeenCalled();
  });

  it("should still end the session and leave the count null when filing fails", async () => {
    seedTurn({ rung: "REVEAL", referenceAnswer: "r", answer: "x", degree: "mostly_wrong", action: "give_answer", answeredAt: new Date("2026-08-14T08:00:00.000Z") });
    fileKeyedNotes.mockRejectedValueOnce(new Error("db down"));

    const result = unwrapComplete(await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z"));

    expect(result.completed).toBe(true);
    expect(sessionRow.reviewFiledCount).toBeNull();
    expect(result.summary?.reviewFiledCount).toBeUndefined();
    expect(result.summary?.missedConcepts).toEqual(["Server functions"]);
  });

  it("should skip filing when the topic is gone", async () => {
    seedTurn({ rung: "REVEAL", referenceAnswer: "r", answer: "x", degree: "mostly_wrong", action: "give_answer", answeredAt: new Date("2026-08-14T08:00:00.000Z") });
    getTopicRow.mockResolvedValue(null as never);

    const result = unwrapComplete(await completeSessionNow("ss1", "2026-08-14T09:00:00.000Z"));

    expect(result.summary).toBeNull();
    expect(fileKeyedNotes).not.toHaveBeenCalled();
  });

  it("should name the next topic when the topic completes", async () => {
    seedTurn({ id: "t-open", gapId: null, conceptLabel: "Opening" });
    seedTurn({ id: "prev", order: 0, gapId: null, conceptLabel: "Opening", answer: "p", answeredAt: new Date("2026-08-14T07:00:00.000Z"), degree: "mostly_wrong", action: "explain_hint" });
    listGapsForTopic.mockResolvedValue([]);
    findNextTopic.mockResolvedValue({ topicId: "t2", title: "Caching" });

    const result = await answer("t-open", "2026-08-14T08:00:00.000Z");

    expect(result.status).toBe("completed");
    expect(result.nextTopic).toEqual({ topicId: "t2", title: "Caching" });
    expect(sessionRow.endReason).toBe("topic_done");
  });
});
