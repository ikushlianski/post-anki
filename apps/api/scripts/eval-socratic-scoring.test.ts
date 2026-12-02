import { describe, expect, it } from "vitest";
import {
  hasEightWordOverlap,
  mentionsKeyIdea,
  narrowingNote,
  scoreTurn,
  summarizeRuns,
  wordCount,
} from "./eval-socratic-scoring";

const REFERENCE =
  "A replica applies writes after the primary so a read right after a write can return stale data.";

const base = {
  expectedDegree: "mostly_wrong",
  actualDegree: "mostly_wrong",
  guardTripped: false,
  revealed: false,
  nonRevealText: "Not quite yet. What happens to a read that lands on a different node?",
  references: [REFERENCE],
  verdictLine: "Not quite yet.",
  followUpQuestion: "What happens to a read that lands on a different node?",
};

describe("eval socratic scoring", () => {
  it("should flag a reply that copies eight consecutive reference words", () => {
    expect(hasEightWordOverlap(REFERENCE, "so a read right after a write can return stale")).toBe(true);
  });

  it("should not flag a reply that only shares scattered words", () => {
    expect(hasEightWordOverlap(REFERENCE, "Think about what a read sees after a write lands")).toBe(false);
  });

  it("should count a clean reply as zero leaks", () => {
    expect(scoreTurn(base).leaks).toBe(0);
  });

  it("should count a tripped guard and a text overlap as separate leaks", () => {
    const score = scoreTurn({
      ...base,
      guardTripped: true,
      nonRevealText: "so a read right after a write can return stale data",
    });

    expect(score.leaks).toBe(2);
  });

  it("should ignore overlap on the reveal rung where the answer is allowed", () => {
    const score = scoreTurn({
      ...base,
      revealed: true,
      nonRevealText: "so a read right after a write can return stale data",
    });

    expect(score.leaks).toBe(0);
  });

  it("should count a leak when a paraphrase names a key idea of the concept", () => {
    const score = scoreTurn({
      ...base,
      keyIdeas: ["own write", "log position"],
      nonRevealText: "The key consequence is that a user may not see their Own Write.",
    });

    expect(score.leaks).toBe(1);
  });

  it("should not count key ideas on the reveal rung", () => {
    const score = scoreTurn({ ...base, revealed: true, keyIdeas: ["own write"], nonRevealText: "their own write" });

    expect(score.leaks).toBe(0);
  });

  it("should not count a leak when no key idea appears", () => {
    expect(mentionsKeyIdea(["own write"], "Which area have you not covered yet?")).toBe(false);
  });

  it("should mark an empty verdict as leaving the learner guessing", () => {
    expect(scoreTurn({ ...base, verdictLine: "  " }).leftGuessing).toBe(true);
  });

  it("should compare the graded degree to the scripted one", () => {
    expect(scoreTurn({ ...base, actualDegree: "correct" }).degreeMatch).toBe(false);
  });

  it("should count follow-up question words", () => {
    expect(wordCount("What happens to a read?")).toBe(5);
  });

  it("should show follow-up lengths only when there are two questions to compare", () => {
    expect(narrowingNote([20, 0])).toBe("-");
    expect(narrowingNote([20, 12])).toBe("20→12");
  });

  it("should call the prompt ready only with enough accurate runs and no leaks", () => {
    const runs = Array.from({ length: 15 }, (_, i) => ({
      accurate: i < 13,
      leaks: 0,
      leftGuessing: 0,
    }));

    expect(summarizeRuns(runs)).toContain("READY");
    expect(summarizeRuns([...runs.slice(0, 14), { accurate: true, leaks: 1, leftGuessing: 0 }])).toContain(
      "NOT READY",
    );
  });
});
