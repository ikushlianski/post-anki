import type { DetailLevel, KnowledgeHighlight } from "@post-anki/shared";
import type { SubjectKind } from "../subject/subject-kind.js";
import type { LearningIntentLoader } from "./knowledge-bit-learning-intent.js";
import type { LessonDraft } from "./knowledge-bit-source-item-validation.js";
import type { AskAiChatHandle } from "./ask-ai-extraction.js";
import type { InsertSourceItemsInput, SourceInsertState } from "./knowledge-bit-source-items.repo.js";

export type EmptyExtractionReason = "generation_empty" | "review_empty";

export interface WriteOptions {
  modelId?: string;
  strictLanguage?: boolean;
  feedbackBlock?: string;
  knownCardsBlock?: string;
  styleNotesBlock?: string;
  learningIntent?: string;
  subjectPath?: string;
  detailLevel?: DetailLevel;
  subjectKind?: SubjectKind;
  sourceKind?: string;
  englishSubject?: boolean;
  targetPhrases?: string[];
  focus?: KnowledgeHighlight[];
  abortSignal?: AbortSignal;
  sourceChunk?: { knowledgeSourceId: string; chunkIndex: number };
  onNothingWorthKeeping?: (reason?: EmptyExtractionReason) => void;
  onClarification?: (gapText: string) => void;
  forceAtLeastOne?: boolean;
  fusionModelIds?: string[];
  ankiImport?: boolean;
  webSearchBudget?: number;
}

export interface GenerateItemsDeps {
  writeItems: (chunk: string, options: WriteOptions) => Promise<LessonDraft[]>;
  enrichItems?: (items: readonly LessonDraft[], budget: number) => Promise<LessonDraft[]>;
  getInsertState: (sourceId: string) => Promise<SourceInsertState>;
  insertItems: (input: InsertSourceItemsInput) => Promise<number>;
  markDetected: (id: string, claimedAt: Date) => Promise<boolean>;
  markItemCapReached?: (id: string, claimedAt: Date) => Promise<boolean>;
  markNothingExtracted?: (id: string, claimedAt: Date) => Promise<boolean>;
  markFailed: (id: string, reason: string, claimedAt: Date) => Promise<boolean>;
  loadFeedbackBlock: (subjectId: string | null) => Promise<string>;
  loadKnownCards?: (chunk: string, context: { knowledgeSourceId: string; chunkIndex: number }) => Promise<string>;
  loadStyleNotesBlock?: (subjectId: string | null) => Promise<string>;
  loadLearningIntent?: LearningIntentLoader;
  loadSubjectKind?: (subjectId: string | null) => Promise<SubjectKind>;
  loadIsEnglishSubject?: (subjectId: string | null) => Promise<boolean>;
  loadSourceKind?: (sourceId: string) => Promise<string>;
  loadIsAnkiImport?: (sourceId: string) => Promise<boolean>;
  loadTargetPhrases?: (sourceId: string) => Promise<string[]>;
  loadHighlights?: (sourceId: string) => Promise<KnowledgeHighlight[]>;
  loadDetailLevel?: (subjectId: string | null) => Promise<DetailLevel>;
  loadFusionModelIds?: () => Promise<string[]>;
  loadDefaultModelId?: () => Promise<string>;
  openAskAiChat?: (sourceId: string, gapText: string) => Promise<AskAiChatHandle | null>;
}

export interface GenerateItemsResult {
  status: "detected" | "failed";
  inserted: number;
  failureReason: string | null;
}

export interface RunState {
  seenStatements: Set<string>;
  accepted: number;
  inserted: number;
  reclaimed: Error | null;
  deliberateEmptyChunks: number;
  capped: boolean;
  gapByChunk: Map<number, string>;
}

