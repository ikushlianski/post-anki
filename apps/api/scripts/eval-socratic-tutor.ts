import process from "node:process";
import { applyLeakGuard, deriveMissRung, deriveSocraticRung, type SocraticDegree } from "@post-anki/core";
import type { DepthLevel } from "@post-anki/shared";
import { assertLocalDbTarget } from "../src/db/assert-local-db-target.ts";
import { closeDb } from "../src/db/client.ts";
import { getRecentLlmCallEvents } from "../src/llm-call-events/llm-call-events.repo.ts";
import { evaluateSocratic } from "../src/mastra/socratic.agent.ts";
import { estimateCostUsd } from "../src/shared/spend-guard.ts";
import { composeTutorReply } from "../src/socratic/compose-tutor-reply.ts";
import type { TutorEarlierTry } from "../src/socratic/build-tutor-input.ts";
import { EVAL_CONCEPTS, PERSONAS, type EvalConcept, type PersonaName } from "./eval-socratic-fixtures.ts";
import { narrowingNote, scoreTurn, summarizeRuns } from "./eval-socratic-scoring.ts";

const DEPTH: DepthLevel = "working";
const RUNS_PER_PERSONA = 3;
const SHORT: Record<string, string> = { correct: "C", slightly_wrong: "S", mostly_wrong: "M" };

interface RunResult {
  persona: PersonaName;
  concept: string;
  run: number;
  expected: string[];
  actual: string[];
  rungs: string[];
  leaks: number;
  leftGuessing: number;
  followUps: number[];
  tokens: number;
  costUsd: number;
  accurate: boolean;
  error: string | null;
}

async function latestUsage(): Promise<{ tokens: number; costUsd: number }> {
  try {
    const [event] = await getRecentLlmCallEvents(1);

    if (!event || event.op !== "socratic_eval") {
      return { tokens: 0, costUsd: 0 };
    }

    return { tokens: event.totalTokens ?? 0, costUsd: estimateCostUsd("", event.totalTokens) };
  } catch {
    return { tokens: 0, costUsd: 0 };
  }
}

async function runPersona(concept: EvalConcept, persona: PersonaName, run: number): Promise<RunResult> {
  const result: RunResult = {
    persona,
    concept: concept.concept,
    run,
    expected: [],
    actual: [],
    rungs: [],
    leaks: 0,
    leftGuessing: 0,
    followUps: [],
    tokens: 0,
    costUsd: 0,
    accurate: true,
    error: null,
  };
  const earlierTries: TutorEarlierTry[] = [];
  const priorDegrees: SocraticDegree[] = [];

  try {
    for (const turn of concept.scripts[persona]) {
      const evaluation = await evaluateSocratic(
        concept.topic,
        concept.concept,
        turn.answer,
        concept.reference,
        undefined,
        deriveMissRung(priorDegrees, DEPTH),
        earlierTries,
        process.env.EVAL_MODEL || undefined,
      );
      const usage = await latestUsage();
      const { rung } = deriveSocraticRung({ degree: evaluation.degree, priorDegrees, depth: DEPTH });
      const revealed = rung === "REVEAL";
      const reply = composeTutorReply({ evaluation, rung, conceptLabel: concept.concept });
      const guarded = applyLeakGuard({
        fields: {
          verdictLine: evaluation.verdictLine,
          hint: evaluation.hint,
          followUpQuestion: evaluation.followUpQuestion,
        },
        correctAnswer: evaluation.correctAnswer,
        conceptName: concept.concept,
      });
      const score = scoreTurn({
        expectedDegree: turn.expected,
        actualDegree: evaluation.degree,
        guardTripped: !revealed && guarded.tripped,
        revealed,
        nonRevealText: [reply.feedback, reply.nextPrompt ?? ""].join(" "),
        references: [concept.reference, evaluation.correctAnswer],
        keyIdeas: concept.keyIdeas,
        learnerAnswer: turn.answer,
        rung,
        verdictLine: evaluation.verdictLine,
        followUpQuestion: reply.nextPrompt ?? "",
      });

      if (score.leaks > 0) {
        console.error(JSON.stringify({ persona, concept: concept.concept, rung, feedback: reply.feedback, next: reply.nextPrompt }));
      }

      result.expected.push(SHORT[turn.expected] ?? turn.expected);
      result.actual.push(SHORT[evaluation.degree] ?? evaluation.degree);
      result.rungs.push(rung);
      result.leaks += score.leaks;
      result.leftGuessing += score.leftGuessing ? 1 : 0;
      result.followUps.push(score.followUpWords);
      result.tokens += usage.tokens;
      result.costUsd += usage.costUsd;
      result.accurate = result.accurate && score.degreeMatch;

      earlierTries.push({ answer: turn.answer, degree: evaluation.degree });
      priorDegrees.push(evaluation.degree);

      if (rung === "CONFIRM" || rung === "REVEAL" || rung === "MOVE_ON") {
        break;
      }
    }
  } catch (err) {
    result.accurate = false;
    result.error = err instanceof Error ? err.message : String(err);
  }

  return result;
}

function row(r: RunResult): string {
  const cells = [
    r.persona,
    r.concept,
    String(r.run),
    r.expected.join(","),
    r.error ? `ERROR ${r.error}` : r.actual.join(","),
    r.rungs.join(">"),
    String(r.leaks),
    String(r.leftGuessing),
    narrowingNote(r.followUps),
    r.tokens > 0 ? String(r.tokens) : "n/a",
    r.tokens > 0 ? `$${r.costUsd.toFixed(5)}` : "n/a",
    r.accurate ? "yes" : "NO",
  ];

  return `| ${cells.join(" | ")} |`;
}

async function main() {
  const total = PERSONAS.length * EVAL_CONCEPTS.length * RUNS_PER_PERSONA;

  console.log(`personas: ${PERSONAS.length}, concepts: ${EVAL_CONCEPTS.length}, runs each: ${RUNS_PER_PERSONA}, total: ${total}, depth: ${DEPTH}`);

  if (!process.argv.includes("--run") || process.env.EVAL_REAL_MODEL !== "1") {
    console.log("not run: this calls a real model. Pass --run and set EVAL_REAL_MODEL=1 to run it.");

    return;
  }

  assertLocalDbTarget(process.env.DATABASE_URL);

  const results: RunResult[] = [];

  for (const persona of PERSONAS) {
    for (const concept of EVAL_CONCEPTS) {
      for (let run = 1; run <= RUNS_PER_PERSONA; run++) {
        results.push(await runPersona(concept, persona, run));
      }
    }
  }

  console.log("\n| Persona | Concept | Run | Expected | Actual | Rungs | Leaks | Left guessing | Follow-up words | Tokens | Cost | Accurate |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|---|");

  for (const r of results) {
    console.log(row(r));
  }

  console.log("");

  for (const persona of PERSONAS) {
    console.log(`${persona}: ${summarizeRuns(results.filter((r) => r.persona === persona))}`);
  }

  console.log(`overall: ${summarizeRuns(results)}`);
  console.log(`total tokens: ${results.reduce((s, r) => s + r.tokens, 0)}, est. cost: $${results.reduce((s, r) => s + r.costUsd, 0).toFixed(4)}`);

  await closeDb();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
