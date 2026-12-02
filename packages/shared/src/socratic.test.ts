import { describe, expect, it } from "vitest";
import {
  answerSocraticResultSchema,
  socraticEvalSchema,
  socraticRungSchema,
  socraticSessionSummarySchema,
} from "./socratic";

const baseResult = {
  action: "advance",
  degree: "correct",
  feedback: "ok",
  conceptLabel: "c",
  covered: true,
  next: null,
  status: "active",
  conceptsCovered: 1,
  conceptsTotal: 2,
  topicMaturity: 10,
  checkpointReached: false,
  checkpointSummary: null,
};

describe("socratic schemas", () => {
  it("should accept an answer result without rung or next topic", () => {
    expect(answerSocraticResultSchema.safeParse(baseResult).success).toBe(true);
  });

  it("should accept a rung and a next topic on an answer result", () => {
    const parsed = answerSocraticResultSchema.safeParse({
      ...baseResult,
      rung: "MOVE_ON",
      nextTopic: { topicId: "t2", title: "Next" },
    });

    expect(parsed.success).toBe(true);
  });

  it("should reject an unknown rung", () => {
    expect(socraticRungSchema.safeParse("SHRUG").success).toBe(false);
  });

  it("should never expose correctAnswer on the client-facing answer result", () => {
    expect(Object.keys(answerSocraticResultSchema.shape)).not.toContain(
      "correctAnswer",
    );
  });

  it("should accept a summary with missed concepts and review count", () => {
    const parsed = socraticSessionSummarySchema.safeParse({
      topicTitle: "T",
      depth: "working",
      solidConcepts: [],
      mostRecentGap: null,
      gapsLoggedCount: 0,
      crossCuttingConcerns: [],
      exchangeCount: 1,
      topicMaturity: 5,
      missedConcepts: ["a"],
      reviewFiledCount: 1,
    });

    expect(parsed.success).toBe(true);
  });

  it("should require the tutor wording fields on the model eval", () => {
    const parsed = socraticEvalSchema.safeParse({
      degree: "correct",
      whatWasRight: "",
      pointOut: "",
      explanation: "",
      correctAnswer: "",
    });

    expect(parsed.success).toBe(false);
  });
});
