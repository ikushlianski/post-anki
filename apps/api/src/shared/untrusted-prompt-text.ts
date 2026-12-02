const PROMPT_TAG_NAMES = [
  "source",
  "bit",
  "subject",
  "question",
  "reference_answer",
  "learner_answer",
  "feedback",
  "kind",
  "verdict",
  "reviewer_feedback",
  "style_notes",
  "subject_instructions",
  "subject_chat_instructions",
  "subject_examples",
  "session_feedback",
  "rejected_examples",
  "card_feedback",
  "current_notes",
  "learning_intent",
  "lessons",
  "lesson",
  "new",
  "existing",
  "suggestion",
  "phrase",
  "hint",
  "target_phrases",
  "target_phrase",
  "focus",
  "excerpt",
  "cards",
  "draft_cards",
  "known_cards",
  "known_card",
  "note",
];

const PROMPT_TAG_PATTERN = new RegExp(`<(\\s*/?\\s*(?:${PROMPT_TAG_NAMES.join("|")})(?![\\p{L}\\p{N}_]))`, "giu");

export function escapePromptTags(text: string): string {
  return text.replace(PROMPT_TAG_PATTERN, "<\\$1");
}

export function sanitizeUntrustedLine(text: string, maxChars: number): string {
  const flat = text
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return escapePromptTags(flat.slice(0, maxChars)).trim();
}
