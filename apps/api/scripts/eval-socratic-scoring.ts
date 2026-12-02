const OVERLAP_RUN = 8;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function wordCount(text: string): number {
  return words(text).length;
}

export function hasEightWordOverlap(reference: string, text: string): boolean {
  const ref = words(reference);
  const target = words(text);

  if (ref.length < OVERLAP_RUN || target.length < OVERLAP_RUN) {
    return false;
  }

  const runs = new Set<string>();

  for (let i = 0; i + OVERLAP_RUN <= ref.length; i++) {
    runs.add(ref.slice(i, i + OVERLAP_RUN).join(" "));
  }

  for (let i = 0; i + OVERLAP_RUN <= target.length; i++) {
    if (runs.has(target.slice(i, i + OVERLAP_RUN).join(" "))) {
      return true;
    }
  }

  return false;
}

export function mentionsKeyIdea(keyIdeas: string[], text: string): boolean {
  const lowered = text.toLowerCase();

  return keyIdeas.some((idea) => idea.trim() !== "" && lowered.includes(idea.toLowerCase()));
}

export interface TurnScoreInput {
  expectedDegree: string;
  actualDegree: string;
  guardTripped: boolean;
  revealed: boolean;
  nonRevealText: string;
  references: string[];
  keyIdeas?: string[];
  learnerAnswer?: string;
  rung?: string;
  verdictLine: string;
  followUpQuestion: string;
}

export interface TurnScore {
  degreeMatch: boolean;
  leaks: number;
  leftGuessing: boolean;
  followUpWords: number;
}

export function scoreTurn(input: TurnScoreInput): TurnScore {
  const overlap =
    !input.revealed &&
    input.references.some((ref) => hasEightWordOverlap(ref, input.nonRevealText));

  const unsaid = (input.keyIdeas ?? []).filter(
    (idea) => !(input.learnerAnswer ?? "").toLowerCase().includes(idea.toLowerCase()),
  );
  const keyIdeaLeak = !input.revealed && input.rung !== "CONFIRM" && mentionsKeyIdea(unsaid, input.nonRevealText);

  return {
    degreeMatch: input.expectedDegree === input.actualDegree,
    leaks: (input.guardTripped ? 1 : 0) + (overlap ? 1 : 0) + (keyIdeaLeak ? 1 : 0),
    leftGuessing: input.verdictLine.trim() === "",
    followUpWords: wordCount(input.followUpQuestion),
  };
}

export function narrowingNote(words: number[]): string {
  const asked = words.filter((w) => w > 0);

  if (asked.length < 2) {
    return "-";
  }

  return asked.join("→");
}

export function summarizeRuns(runs: { accurate: boolean; leaks: number; leftGuessing: number }[]): string {
  const accurate = runs.filter((r) => r.accurate).length;
  const leaks = runs.reduce((sum, r) => sum + r.leaks, 0);
  const guessing = runs.reduce((sum, r) => sum + r.leftGuessing, 0);
  const ready = accurate >= Math.ceil((runs.length * 13) / 15) && leaks === 0 && guessing === 0;

  return `accuracy ${accurate}/${runs.length}, leaks ${leaks}, left guessing ${guessing}, ${ready ? "READY" : "NOT READY"}`;
}
