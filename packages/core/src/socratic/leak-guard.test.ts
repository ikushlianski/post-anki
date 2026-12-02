import { describe, expect, it } from "vitest";

import { applyLeakGuard } from "./leak-guard";

const correctAnswer =
  "Replicas apply the primary's log asynchronously, so reads from them can return stale data until they catch up.";

const clean = {
  verdictLine: "Not quite yet.",
  hint: "Think about when a write becomes visible elsewhere.",
  followUpQuestion: "What happens to a read right after a write?",
};

describe("applyLeakGuard", () => {
  it("should leave a reply untouched when it does not echo the answer", () => {
    const result = applyLeakGuard({ fields: clean, correctAnswer, conceptName: "read replica lag" });

    expect(result).toEqual({ fields: clean, tripped: false });
  });

  it("should blank a hint that copies an 8-word run of the answer", () => {
    const result = applyLeakGuard({
      fields: { ...clean, hint: "Remember: the Primary's log asynchronously, so reads from them can matter." },
      correctAnswer,
      conceptName: "read replica lag",
    });

    expect(result.fields.hint).toBe("");
    expect(result.tripped).toBe(true);
  });

  it("should replace a question that restates most of the answer's key words", () => {
    const result = applyLeakGuard({
      fields: {
        ...clean,
        followUpQuestion: "Do replicas apply primary log asynchronously, returning stale data until catch up?",
      },
      correctAnswer,
      conceptName: "read replica lag",
    });

    expect(result.fields.followUpQuestion).toBe(
      "What would you check first to decide read replica lag?",
    );
    expect(result.tripped).toBe(true);
  });

  it("should ignore punctuation and case when comparing", () => {
    const result = applyLeakGuard({
      fields: { ...clean, hint: "REPLICAS APPLY THE PRIMARY'S LOG ASYNCHRONOUSLY; SO, READS!" },
      correctAnswer,
      conceptName: "x",
    });

    expect(result.fields.hint).toBe("");
  });

  it("should replace a verdict that echoes the answer with the default verdict", () => {
    const result = applyLeakGuard({
      fields: { ...clean, verdictLine: correctAnswer },
      correctAnswer,
      conceptName: "read replica lag",
      defaultVerdict: "Not quite yet.",
    });

    expect(result.fields.verdictLine).toBe("Not quite yet.");
    expect(result.tripped).toBe(true);
  });
});
