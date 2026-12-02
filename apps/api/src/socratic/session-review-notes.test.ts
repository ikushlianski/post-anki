import { describe, expect, it, vi } from "vitest";
import type { SocraticTurnRow } from "./socratic.repo.js";

vi.mock("../shared/log.js", () => ({ log: { error: vi.fn() } }));
vi.mock("../curriculum/curriculum.repo.js", () => ({ getCurriculum: vi.fn() }));
vi.mock("../mcp/file-keyed-notes.js", () => ({ fileKeyedNotes: vi.fn() }));
vi.mock("./socratic.repo.js", () => ({ setReviewFiledCount: vi.fn() }));

const { buildReviewNotes, missedConceptLabels } = await import("./session-review-notes.js");

function turn(over: Partial<SocraticTurnRow>): SocraticTurnRow {
  return {
    id: "x",
    sessionId: "s1",
    gapId: "g1",
    conceptLabel: "Concept",
    order: 1,
    prompt: "p",
    answer: "a",
    degree: null,
    action: null,
    createdAt: new Date(),
    answeredAt: new Date(),
    archetype: null,
    referenceAnswer: null,
    rung: null,
    ...over,
  };
}

describe("buildReviewNotes", () => {
  it("should file only revealed or parked concepts, one note per gap key", () => {
    const notes = buildReviewNotes("s1", [
      turn({ gapId: "g1", rung: "REVEAL", referenceAnswer: "ref" }),
      turn({ gapId: "g1", rung: "MOVE_ON", referenceAnswer: "ref2" }),
      turn({ gapId: "g2", rung: "POINTER", referenceAnswer: "hidden" }),
      turn({ gapId: null, conceptLabel: "Open", rung: "MOVE_ON", referenceAnswer: "o" }),
    ]);

    expect(notes.map((n) => n.key)).toEqual(["socratic:s1:g1", "socratic:s1:opening"]);
    expect(notes[0]?.text).toBe("Concept\n\nref");
  });

  it("should list missed concept labels without duplicates", () => {
    expect(
      missedConceptLabels([
        turn({ rung: "REVEAL" }),
        turn({ rung: "MOVE_ON" }),
        turn({ conceptLabel: "Other", rung: "CONFIRM" }),
      ]),
    ).toEqual(["Concept"]);
  });
});
