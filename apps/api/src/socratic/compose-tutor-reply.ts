import type { SocraticDegree, SocraticEval, SocraticRung } from "@post-anki/shared";
import { applyLeakGuard } from "@post-anki/core";
import { log } from "../shared/log.js";

export const PARK_LINE = "Let's park this one; it's going into your review cards.";

const DEFAULT_VERDICT: Record<SocraticDegree, string> = {
  correct: "Right, that holds up.",
  slightly_wrong: "You're partly there.",
  mostly_wrong: "Not quite yet.",
};

export interface TutorReply {
  feedback: string;
  nextPrompt: string | null;
  referenceAnswer: string;
}

export interface ComposeTutorReplyInput {
  evaluation: SocraticEval;
  rung: SocraticRung;
  conceptLabel: string;
}

function join(parts: string[]): string {
  return parts.map((p) => p.trim()).filter(Boolean).join(" ");
}

export function composeTutorReply(input: ComposeTutorReplyInput): TutorReply {
  const { evaluation, rung, conceptLabel } = input;
  let verdictLine = evaluation.verdictLine;
  let hint = evaluation.hint;
  let followUp = evaluation.followUpQuestion;

  if (rung !== "REVEAL") {
    const guarded = applyLeakGuard({
      fields: { verdictLine, hint, followUpQuestion: followUp },
      correctAnswer: evaluation.correctAnswer,
      conceptName: conceptLabel,
      defaultVerdict: DEFAULT_VERDICT[evaluation.degree],
    });

    if (guarded.tripped) {
      log.warn({ conceptLabel, rung }, "socratic_leak_guard_tripped");
    }

    verdictLine = guarded.fields.verdictLine;
    hint = guarded.fields.hint;
    followUp = guarded.fields.followUpQuestion;
  }

  const verdict = verdictLine.trim() || DEFAULT_VERDICT[evaluation.degree];
  const referenceAnswer = evaluation.correctAnswer;

  if (rung === "POINTER") {
    return { feedback: join([verdict, hint]), nextPrompt: followUp.trim() || null, referenceAnswer };
  }

  if (rung === "NARROW") {
    return { feedback: verdict, nextPrompt: followUp.trim() || null, referenceAnswer };
  }

  if (rung === "REVEAL") {
    return { feedback: join([verdict, evaluation.explanation]), nextPrompt: null, referenceAnswer };
  }

  if (rung === "MOVE_ON") {
    return { feedback: join([verdict, PARK_LINE]), nextPrompt: null, referenceAnswer };
  }

  return { feedback: verdict, nextPrompt: null, referenceAnswer };
}
