import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TopicRow } from "../topic/topic-progress.repo.js";

const insertTurn = vi.fn();

vi.mock("./socratic.repo.js", () => ({
  insertTurn: (...a: unknown[]) => insertTurn(...a),
  listTurnRows: vi.fn(async () => [{ id: "t1" }]),
  getMostRecentTurnArchetype: vi.fn(),
}));
vi.mock("../gap/gap.repo.js", () => ({ listGapsForTopic: vi.fn() }));
vi.mock("../probe/probe.service.js", () => ({ buildProbeQuestionForGap: vi.fn() }));

const { makeOpeningTurn } = await import("./open-turn.js");

const topic = { id: "topic1", title: "Read replicas" } as TopicRow;

describe("makeOpeningTurn", () => {
  beforeEach(() => insertTurn.mockReset());

  it("should ask the follow-up question when the learner missed the gap-less opening question", async () => {
    const turn = await makeOpeningTurn("s1", topic, "2026-01-01T00:00:00Z", "What happens to a read after a write?");

    expect(turn.prompt).toBe("What happens to a read after a write?");
    expect(turn.gapId).toBeNull();
    expect(turn.order).toBe(2);
    expect(insertTurn).toHaveBeenCalledWith(turn);
  });

  it("should use the standard opening question when there is no follow-up", async () => {
    const turn = await makeOpeningTurn("s1", topic, "2026-01-01T00:00:00Z", null);

    expect(turn.prompt).toContain("Read replicas");
  });
});
