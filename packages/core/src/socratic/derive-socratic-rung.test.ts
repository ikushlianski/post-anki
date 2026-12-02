import { describe, expect, it } from "vitest";

import { deriveSocraticRung } from "./derive-socratic-rung";

describe("deriveSocraticRung", () => {
  it("should confirm a correct answer on any try", () => {
    expect(
      deriveSocraticRung({ degree: "correct", priorDegrees: ["mostly_wrong"], depth: "deep" }).rung,
    ).toBe("CONFIRM");
  });

  it("should narrow the question on the first miss", () => {
    expect(
      deriveSocraticRung({ degree: "mostly_wrong", priorDegrees: [], depth: "working" }),
    ).toEqual({ rung: "NARROW", missRung: "NARROW" });
  });

  it("should reveal on a working topic when the second miss follows a partly right answer", () => {
    expect(
      deriveSocraticRung({
        degree: "mostly_wrong",
        priorDegrees: ["slightly_wrong"],
        depth: "working",
      }).rung,
    ).toBe("REVEAL");
  });

  it("should move on at the cap when the learner was never partly right", () => {
    expect(
      deriveSocraticRung({
        degree: "mostly_wrong",
        priorDegrees: ["mostly_wrong"],
        depth: "awareness",
      }).rung,
    ).toBe("MOVE_ON");
  });

  it("should give a pointer on the second miss of a deep topic", () => {
    expect(
      deriveSocraticRung({
        degree: "mostly_wrong",
        priorDegrees: ["mostly_wrong"],
        depth: "deep",
      }),
    ).toEqual({ rung: "POINTER", missRung: "POINTER" });
  });

  it("should reveal on the third miss of a deep topic when this answer is partly right", () => {
    expect(
      deriveSocraticRung({
        degree: "slightly_wrong",
        priorDegrees: ["mostly_wrong", "mostly_wrong"],
        depth: "deep",
      }),
    ).toEqual({ rung: "REVEAL", missRung: "RESOLVE" });
  });

  it("should tell the model to resolve when the next miss would hit the cap", () => {
    expect(
      deriveSocraticRung({ degree: "correct", priorDegrees: ["mostly_wrong"], depth: "working" })
        .missRung,
    ).toBe("RESOLVE");
  });
});
