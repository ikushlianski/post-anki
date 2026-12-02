import type { DepthLevel } from "@post-anki/shared";

import { FOLLOW_UP_CAP, type SocraticDegree } from "./escalation";

export type SocraticRung = "CONFIRM" | "NARROW" | "POINTER" | "REVEAL" | "MOVE_ON";

export type SocraticMissRung = "NARROW" | "POINTER" | "RESOLVE";

export interface SocraticRungInput {
  degree: SocraticDegree;
  priorDegrees: SocraticDegree[];
  depth: DepthLevel;
}

export interface SocraticRungResult {
  rung: SocraticRung;
  missRung: SocraticMissRung;
}

export function deriveMissRung(
  priorDegrees: SocraticDegree[],
  depth: DepthLevel,
): SocraticMissRung {
  const priorMisses = priorDegrees.filter((d) => d !== "correct").length;

  if (priorMisses + 1 >= FOLLOW_UP_CAP[depth]) {
    return "RESOLVE";
  }

  return priorMisses === 0 ? "NARROW" : "POINTER";
}

export function deriveSocraticRung(input: SocraticRungInput): SocraticRungResult {
  const missRung = deriveMissRung(input.priorDegrees, input.depth);

  if (input.degree === "correct") {
    return { rung: "CONFIRM", missRung };
  }

  if (missRung !== "RESOLVE") {
    return { rung: missRung, missRung };
  }

  const everPartial =
    input.degree === "slightly_wrong" ||
    input.priorDegrees.includes("slightly_wrong");

  return { rung: everPartial ? "REVEAL" : "MOVE_ON", missRung };
}
