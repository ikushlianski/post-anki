export interface LeakGuardFields {
  verdictLine: string;
  hint: string;
  followUpQuestion: string;
}

export interface LeakGuardInput {
  fields: LeakGuardFields;
  correctAnswer: string;
  conceptName: string;
  defaultVerdict?: string;
}

export interface LeakGuardResult {
  fields: LeakGuardFields;
  tripped: boolean;
}

const RUN_LENGTH = 8;
const CONTENT_WORD_RATIO = 0.6;
const MIN_CONTENT_WORD_LENGTH = 4;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

function hasSharedRun(answer: string[], field: string[]): boolean {
  if (answer.length < RUN_LENGTH || field.length < RUN_LENGTH) {
    return false;
  }

  const fieldRuns = new Set<string>();

  for (let i = 0; i + RUN_LENGTH <= field.length; i++) {
    fieldRuns.add(field.slice(i, i + RUN_LENGTH).join(" "));
  }

  for (let i = 0; i + RUN_LENGTH <= answer.length; i++) {
    if (fieldRuns.has(answer.slice(i, i + RUN_LENGTH).join(" "))) {
      return true;
    }
  }

  return false;
}

function hasHighWordOverlap(answer: string[], field: string[]): boolean {
  const content = [
    ...new Set(answer.filter((w) => w.length >= MIN_CONTENT_WORD_LENGTH)),
  ];

  if (content.length === 0) {
    return false;
  }

  const fieldSet = new Set(field);
  const shared = content.filter((w) => fieldSet.has(w)).length;

  return shared / content.length > CONTENT_WORD_RATIO;
}

export function isLeak(text: string, correctAnswer: string): boolean {
  const answer = words(correctAnswer);
  const field = words(text);

  return hasSharedRun(answer, field) || hasHighWordOverlap(answer, field);
}

export function applyLeakGuard(input: LeakGuardInput): LeakGuardResult {
  const { fields, correctAnswer, conceptName, defaultVerdict = "" } = input;
  const fallbackQuestion = `What would you check first to decide ${conceptName}?`;
  const verdictLeaks = isLeak(fields.verdictLine, correctAnswer);
  const hintLeaks = isLeak(fields.hint, correctAnswer);
  const questionLeaks = isLeak(fields.followUpQuestion, correctAnswer);

  return {
    fields: {
      verdictLine: verdictLeaks ? defaultVerdict : fields.verdictLine,
      hint: hintLeaks ? "" : fields.hint,
      followUpQuestion: questionLeaks ? fallbackQuestion : fields.followUpQuestion,
    },
    tripped: verdictLeaks || hintLeaks || questionLeaks,
  };
}
