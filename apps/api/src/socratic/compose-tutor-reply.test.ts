import { describe, expect, it, vi } from "vitest";
import type { SocraticEval } from "@post-anki/shared";

const warn = vi.fn();

vi.mock("../shared/log.js", () => ({
  log: { error: vi.fn(), info: vi.fn(), warn: (...a: unknown[]) => warn(...a), debug: vi.fn() },
}));

const { composeTutorReply, PARK_LINE } = await import("./compose-tutor-reply.js");

const EVAL: SocraticEval = {
  degree: "slightly_wrong",
  whatWasRight: "",
  pointOut: "",
  explanation: "Replicas apply writes asynchronously, so reads can be stale.",
  correctAnswer:
    "Read replicas apply the primary's writes asynchronously, so a read right after a write can return stale data.",
  verdictLine: "You're partly there: you spotted the delay.",
  hint: "Think about two writers hitting the same row.",
  followUpQuestion: "What happens to a read issued right after a write?",
};

describe("composeTutorReply", () => {
  it("should ask the narrower question as the next prompt when the learner misses for the first time", () => {
    const reply = composeTutorReply({ evaluation: EVAL, rung: "NARROW", conceptLabel: "Replica lag" });

    expect(reply.feedback).toBe(EVAL.verdictLine);
    expect(reply.nextPrompt).toBe(EVAL.followUpQuestion);
  });

  it("should add the pointer sentence and keep the question on the second miss", () => {
    const reply = composeTutorReply({ evaluation: EVAL, rung: "POINTER", conceptLabel: "Replica lag" });

    expect(reply.feedback).toBe(`${EVAL.verdictLine} ${EVAL.hint}`);
    expect(reply.nextPrompt).toBe(EVAL.followUpQuestion);
  });

  it("should show the short explanation and move to the next concept on reveal", () => {
    const reply = composeTutorReply({ evaluation: EVAL, rung: "REVEAL", conceptLabel: "Replica lag" });

    expect(reply.feedback).toBe(`${EVAL.verdictLine} ${EVAL.explanation}`);
    expect(reply.nextPrompt).toBeNull();
  });

  it("should use the fixed park line without revealing anything when moving on", () => {
    const reply = composeTutorReply({ evaluation: EVAL, rung: "MOVE_ON", conceptLabel: "Replica lag" });

    expect(reply.feedback).toBe(`${EVAL.verdictLine} ${PARK_LINE}`);
    expect(reply.feedback).not.toContain(EVAL.explanation);
    expect(reply.nextPrompt).toBeNull();
  });

  it("should only confirm on a correct answer", () => {
    const reply = composeTutorReply({
      evaluation: { ...EVAL, degree: "correct" },
      rung: "CONFIRM",
      conceptLabel: "Replica lag",
    });

    expect(reply.feedback).toBe(EVAL.verdictLine);
    expect(reply.nextPrompt).toBeNull();
  });

  it("should fall back to a plain verdict when the model leaves the verdict empty", () => {
    const reply = composeTutorReply({
      evaluation: { ...EVAL, verdictLine: " " },
      rung: "NARROW",
      conceptLabel: "Replica lag",
    });

    expect(reply.feedback).toBe("You're partly there.");
  });

  it("should replace a hint and question that leak the answer and log it before the reveal", () => {
    const reply = composeTutorReply({
      evaluation: { ...EVAL, hint: EVAL.correctAnswer, followUpQuestion: EVAL.correctAnswer },
      rung: "POINTER",
      conceptLabel: "Replica lag",
    });

    expect(reply.feedback).toBe(EVAL.verdictLine);
    expect(reply.nextPrompt).toBe("What would you check first to decide Replica lag?");
    expect(warn).toHaveBeenCalledWith(expect.anything(), "socratic_leak_guard_tripped");
  });

  it("should keep the reference answer for review cards without placing it in the reply", () => {
    const reply = composeTutorReply({ evaluation: EVAL, rung: "NARROW", conceptLabel: "Replica lag" });

    expect(reply.referenceAnswer).toBe(EVAL.correctAnswer);
    expect(reply.feedback).not.toContain(EVAL.correctAnswer);
  });

  it("should not guard the reveal rung", () => {
    warn.mockClear();
    composeTutorReply({
      evaluation: { ...EVAL, explanation: EVAL.correctAnswer },
      rung: "REVEAL",
      conceptLabel: "Replica lag",
    });

    expect(warn).not.toHaveBeenCalled();
  });

  it.each(["NARROW", "MOVE_ON"] as const)(
    "should swap a verdict that contains the reference answer for the plain verdict on %s",
    (rung) => {
      const leaking = { ...EVAL, verdictLine: `Close: ${EVAL.correctAnswer}` };
      const reply = composeTutorReply({ evaluation: leaking, rung, conceptLabel: "Replica lag" });

      expect(reply.feedback).toContain("You're partly there.");
      expect(reply.feedback).not.toContain("asynchronously");
    },
  );
});
