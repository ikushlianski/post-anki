export type TutorMissRung = "NARROW" | "POINTER" | "RESOLVE";

export type TutorEarlierTry = {
  answer: string;
  degree?: string;
};

export type TutorInput = {
  topic: string;
  concept: string;
  missRung: TutorMissRung;
  answer: string;
  earlierTries?: TutorEarlierTry[];
  referenceMaterial?: string;
};

const MAX_LEARNER_CHARS = 4000;
const MAX_EARLIER_TRIES = 4;
const BLOCK_TAG = /<\s*\/?\s*(learner_answer|earlier_tries|reference_material)\b[^>]*>?/gi;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function sanitize(text: string): string {
  let previous: string;
  let current = text.replace(CONTROL_CHARS, "");

  do {
    previous = current;
    current = current.replace(BLOCK_TAG, "");
  } while (current !== previous);

  return current;
}

function clip(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) : text;
}

function formatTries(tries: TutorEarlierTry[]): string {
  return tries
    .slice(-MAX_EARLIER_TRIES)
    .map((t, i) => {
      const answer = clip(sanitize(t.answer), MAX_LEARNER_CHARS);
      const degree = t.degree ? ` (${sanitize(t.degree)})` : "";

      return `${i + 1}.${degree} ${answer}`;
    })
    .join("\n");
}

export function buildTutorInput(input: TutorInput): string {
  const lines = [
    `topic: ${sanitize(input.topic)}`,
    `concept: ${sanitize(input.concept)}`,
    `missRung: ${input.missRung}`,
    `<learner_answer>\n${clip(sanitize(input.answer), MAX_LEARNER_CHARS)}\n</learner_answer>`,
  ];

  if (input.earlierTries && input.earlierTries.length > 0) {
    lines.push(`<earlier_tries>\n${formatTries(input.earlierTries)}\n</earlier_tries>`);
  }

  if (input.referenceMaterial) {
    lines.push(
      `<reference_material>\n${sanitize(input.referenceMaterial)}\n</reference_material>`,
    );
  }

  return lines.join("\n");
}
