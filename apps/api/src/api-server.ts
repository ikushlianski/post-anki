import { listKnowledgeSubjectSuggestions } from "./subject/subject-knowledge-suggestions.repo.js";
import http from "node:http";
import crypto from "node:crypto";
import { loadEnv } from "./shared/env.js";
import { resolveCorsDecision } from "./shared/cors.js";
import { log } from "./shared/log.js";
import { BodyTooLargeError, sendError, sendJson } from "./shared/http.js";
import { LlmBudgetCheckUnavailableError, LlmBudgetExceededError, secondsUntilUtcMidnight } from "./shared/spend-guard.js";
import {
  handleCreateSubject,
  handleDeleteSubject,
  handleListSubjects,
  handleMergeSubjects,
  handleReorderSubjects,
  handleUpdateSubject,
} from "./subject/subject.controller.js";
import {
  handleGetKnowledgeSourceRegeneration,
  handleRegenerateKnowledgeSource,
} from "./knowledge-source/knowledge-source-regeneration.controller.js";
import { handleDiscardKnowledgeSource } from "./knowledge-source/knowledge-source-discard.controller.js";
import { handleCreateKnowledgeSource } from "./knowledge-source/knowledge-source.controller.js";
import { handleCreateKnowledgeSourceSubjectCheck } from "./knowledge-source/knowledge-source-subject-check.controller.js";
import { handleCreateTxtImport, handleGetTxtImportStatus } from "./txt-import/txt-import.controller.js";
import { handleCreateKnowledgeSourcesFromPhrases } from "./knowledge-source/phrase-knowledge-source.controller.js";
import {
  handleDetectKnowledgeBits,
  handleTriggerKnowledgeBitEmbeddingScan,
  handleTriggerKnowledgeBitTaggingScan,
  handleTriggerKnowledgeBitQuestionGenerationScan,
  handleTriggerKnowledgeBitFillBlankGenerationScan,
  handleTriggerKnowledgeBitBasicCardGenerationScan,
  handleTriggerKnowledgeBitQuestionVariantEmbeddingScan,
} from "./knowledge-bit/detect-knowledge-bits.controller.js";
import { handleSweepKnowledgePipeline } from "./knowledge-bit/pipeline-sweep.controller.js";
import { handleGetReviewStatistics } from "./review-statistics/review-statistics.controller.js";
import { handleGetWeeklyDigestCard } from "./weekly-digest-card/weekly-digest-card.controller.js";
import { handleGetNothingExtractedStatistics } from "./nothing-extracted-statistics/nothing-extracted-statistics.controller.js";
import { handleGetChatQueueOutcomesStatistics } from "./chat-queue-outcomes-statistics/chat-queue-outcomes-statistics.controller.js";
import { handleGetRejectReasonsStatistics } from "./reject-reasons-statistics/reject-reasons-statistics.controller.js";
import { handleGetOwnerStatsLearning } from "./owner-stats/learning.controller.js";
import { handleGetAiSpend } from "./owner-stats/ai-spend.controller.js";
import {
  handleListSubjectDaySkips,
  handleSkipSubjectForDay,
  handleUnskipSubjectForDay,
} from "./subject-day-skip/subject-day-skip.controller.js";
import { handleListSubjectReviewDueCounts } from "./knowledge-bit/subject-review-due-counts.controller.js";
import { handleGradeKnowledgeBitVariantAnswer } from "./knowledge-bit/grade-knowledge-bit-variant-answer.controller.js";
import { handleListNextKnowledgeBitQuestionVariants } from "./knowledge-bit/list-next-knowledge-bit-question-variants.controller.js";
import {
  handleGetReviewPack,
  handleListKnowledgeBitReviewCards,
  handleRecordKnowledgeBitReview,
  handleRecordKnownKnowledgeBitReview,
  handleUndoKnowledgeBitReview,
  handleUpdateKnowledgeBitScheduleControls,
} from "./knowledge-bit/knowledge-bit-review.controller.js";
import { handleListRejectedKnowledgeBits, handleRestoreRejectedOnly } from "./knowledge-bit/knowledge-bit-rejected.controller.js";
import { handleListSuspendedKnowledgeBits } from "./knowledge-bit/knowledge-bit-suspended.controller.js";
import {
  handleCountKnowledgeBitBrowserSubjects,
  handleListKnowledgeBitBrowser,
} from "./knowledge-bit/knowledge-bit-browser.controller.js";
import { handleGetKnowledgeBitDetail } from "./knowledge-bit/knowledge-bit-detail.controller.js";
import { handleKnowledgeBitBrowserMatches } from "./knowledge-bit/knowledge-bit-browser-matches.controller.js";
import {
  handleDeleteTriageDecision,
  handleGetTriageDecision,
  handleListTriageDecisions,
  handlePutTriageDecision,
} from "./card-triage/card-triage-decision.controller.js";
import { handleIdleTriageSweep } from "./card-triage/card-triage-idle-sweep.controller.js";
import {
  handleDiscardTriageSession,
  handleDistillTriageSession,
  handleFinishTriageSession,
  handleGetTriageSession,
  handleStartTriageSession,
} from "./card-triage/card-triage-session.controller.js";
import { handleGetCardQualityByModel } from "./card-quality/card-quality.controller.js";
import { handleListRecentTriageDecisions, handlePatchTriageDecision } from "./card-triage/card-triage-history.controller.js";
import { handleDecideRewordedDraft, handleListRewordedDrafts } from "./card-rewording/card-rewording.controller.js";
import { handleListCardStyleNotes, handleUpdateCardStyleNote } from "./card-triage/card-style-note.controller.js";
import { handleListKnowledgeBitOverview } from "./knowledge-bit/knowledge-bit-overview.controller.js";
import { handleExportKnowledgeBits } from "./knowledge-bit/knowledge-bit-export.controller.js";
import {
  handleClearAllKnowledge,
  handleDeleteKnowledgeSource,
  handlePurgeKnowledgeBits,
} from "./knowledge-bit/knowledge-cleanup.controller.js";
import { handleBulkDeleteKnowledgeBits } from "./knowledge-bit/knowledge-bit-delete.controller.js";
import { handleCreateKnowledgeBitPhraseSplit } from "./knowledge-source/phrase-split.controller.js";
import { handleSetKnowledgeBitUserNote } from "./knowledge-bit/knowledge-bit-user-note.controller.js";
import { handleBulkMoveKnowledgeBits } from "./knowledge-bit/knowledge-bit-move.controller.js";
import {
  handleBulkApproveKnowledgeBits,
  handleCountPendingKnowledgeBits,
} from "./knowledge-bit/knowledge-bit-bulk-approval.controller.js";
import {
  handleApproveKnowledgeBit,
  handleEditKnowledgeBitQuestionVariant,
  handleListPendingKnowledgeBitsForReview,
  handleListPendingReviewSubjects,
  handleRejectKnowledgeBit,
} from "./knowledge-bit/knowledge-bit-approval.controller.js";
import { handleTriageKnowledgeBit } from "./knowledge-bit/knowledge-bit-triage.controller.js";
import { handleUndoTriageKnowledgeBit } from "./knowledge-bit/knowledge-bit-triage-undo.controller.js";
import {
  handleCreateSubjectCategory,
  handleListAllSubjectCategories,
  handleListSubjectCategories,
  handleMoveCategory,
  handleRenameCategory,
} from "./subject-category/subject-category.controller.js";
import {
  handleAddSources,
  handleApproveSources,
  handleCompletePreAssessment,
  handleConfirmCurriculum,
  handleConfirmStructure,
  handleCreateCurriculum,
  handleDeleteCurriculum,
  handleDeleteSource,
  handleGetCurriculum,
  handleGetStructureTurns,
  handleListCurricula,
  handleMergeCurricula,
  handleMoveCurriculum,
  handleReorderCurricula,
  handleReparse,
  handleResolveSupplementalResearch,
  handleRetryDraftStructure,
  handleRetryResearch,
  handleSubmitStructureTurn,
  handleUpdateCurriculum,
} from "./curriculum/curriculum.controller.js";
import {
  handleListCourseRefocusSuggestions,
  handleDismissCourseRefocusSuggestion,
} from "./curriculum/course-refocus.controller.js";
import {
  handleCreateModule,
  handleDeleteModule,
  handleReorderModules,
  handleUpdateModule,
} from "./module/module.controller.js";
import {
  handleCreateTopic,
  handleDeleteTopic,
  handleListDueTopics,
  handleListTopicGaps,
  handleReorderTopics,
  handleUpdateTopic,
} from "./topic/topic.controller.js";
import {
  handleAddModuleComment,
  handleAddTopicComment,
} from "./node-feedback/node-feedback.controller.js";
import {
  handleStartProbe,
  handleSubmitProbe,
} from "./probe/probe.controller.js";
import {
  handleActiveProbeSession,
  handleAnswerProbeSession,
  handlePrepareProbeSession,
} from "./probe-session/probe-session.controller.js";
import {
  handleAnswerSocratic,
  handleCheckSocraticSessionIdle,
  handleCompleteSocraticSession,
  handleStartSocratic,
} from "./socratic/socratic.controller.js";
import {
  handleAutoDeferSweep,
  handleCurateGap,
  handleDeclareGap,
  handleDueForResurface,
  handleMarkResurfaced,
  handleTriageGap,
} from "./gap/gap.controller.js";
import { handleDailyPush, handleDueQueue } from "./push/push.controller.js";
import { handleCreateMeAgentTodo } from "./me-agent/me-agent-todo.controller.js";
import {
  handleListTagNodes,
  handleSearch,
  handleSearchTopicsAndModules,
} from "./search/search.controller.js";
import {
  handleCreateDecideSession,
  handleListDecideSessions,
  handleResolveDecideBlindSpot,
} from "./decide/decide.controller.js";
import { handleCrossCutting } from "./concern/concern.controller.js";
import { handleGapMasteryCrossCuttingNudge } from "./gap/cross-cutting-nudge.controller.js";
import {
  handleGetAdminSettings,
  handleUpdateAdminSettings,
} from "./admin-settings/admin-settings.controller.js";
import { handleCreateImportRun, handleListImportRuns } from "./import-run/import-run.controller.js";
import { handleCreateApiToken, handleListApiTokens, handleRevokeApiToken } from "./api-token/api-token.controller.js";
import { handleGetAccount, handleUpdateAccount } from "./account/account.controller.js";
import {
  handleGetSubjectStudyOptions,
  handleUpdateSubjectStudyOptions,
} from "./subject-study-options/subject-study-options.controller.js";
import { handleGetStudyForecast } from "./study-plan/study-forecast.controller.js";
import {
  handleGetKnowledgeBitFeedbackByModel,
  handleGradeKnowledgeBit,
  handleRestoreRejectedKnowledgeBit,
  handleSetKnowledgeBitFeedbackReason,
} from "./knowledge-bit/knowledge-bit-feedback.controller.js";
import { handleListChatModels } from "./chat-model/chat-model.controller.js";
import { handleGetChatUsage } from "./chat-usage/chat-usage.controller.js";
import { handleGetAdminObservability } from "./admin-observability/admin-observability.controller.js";
import {
  handleSubmitProbeQuestionFeedback,
  handleSubmitSocraticTurnFeedback,
} from "./feedback/feedback.controller.js";
import {
  handleCaptureProbeQuestionOpenQuestion,
  handleCaptureSocraticTurnOpenQuestion,
  handleListOpenQuestions,
  handleResolveOpenQuestion,
} from "./open-questions/open-questions.controller.js";
import { handleAskStudyChat } from "./study-chat/study-chat.controller.js";
import { handleAskQaChat } from "./qa-chat/qa-chat.controller.js";
import { handleAskGlobalCardChat } from "./global-card-chat/global-card-chat.controller.js";
import { handleAskSubjectChat } from "./subject-chat/subject-chat.controller.js";
import { handleAskKnowledgeBitChat } from "./knowledge-bit/knowledge-bit-chat.controller.js";
import {
  handleDiscardKnowledgeBitFromInbox,
  handleListInboxKnowledgeBits,
  handleMoveKnowledgeBitToInbox,
  handleReturnKnowledgeBitFromInbox,
} from "./knowledge-bit/knowledge-bit-inbox.controller.js";
import {
  handleAcceptChatQueueProposal,
  handleRejectChatQueueProposal,
  handleRewordChatQueueProposal,
} from "./knowledge-bit/knowledge-bit-chat-queue-proposal.controller.js";
import { handleGenerateKnowledgeBitExample } from "./knowledge-bit/knowledge-bit-example.controller.js";
import {
  handleCancelChatQueueThread,
  handleDeleteLastChatQueueExchange,
  handleGetChatQueueThread,
  handleListChatQueueKnowledgeBits,
  handleCountChatQueueKnowledgeBits,
  handleGetStaleChatQueueSummary,
  handleExportChatQueueMarkdown,
  handleSearchChatQueueMessages,
  handleMoveKnowledgeBitToChatQueue,
  handleReturnKnowledgeBitFromChatQueue,
  handleSendChatQueueMessage,
  handleSnoozeChatQueueKnowledgeBit,
  handleUnsnoozeChatQueueKnowledgeBit,
} from "./knowledge-bit/knowledge-bit-chat-queue.controller.js";
import { handleDraftKnowledgeBitChat } from "./knowledge-bit/knowledge-bit-chat-draft.controller.js";
import { handleCreateDerivedKnowledgeItem } from "./knowledge-bit/knowledge-bit-derived-item.controller.js";
import { handleListKnowledgeBitVariants } from "./knowledge-bit/list-knowledge-bit-variants.controller.js";
import { handleGenerateKnowledgeBitVariants } from "./knowledge-bit/knowledge-bit-generate-variants.controller.js";
import { handleEditKnowledgeBit } from "./knowledge-bit/knowledge-bit-edit.controller.js";
import {
  handleGenerateRecommendations,
  handleGetCurriculumStats,
} from "./stats/stats.controller.js";
import { handleGetStreak } from "./streak/streak.controller.js";
import {
  handleGetGoalStreak,
  handleGetMotivationProgress,
  handleGetMotivationSettings,
  handleGetMotivationToday,
  handleGetSessionSummary,
  handleGetWeeklySummary,
  handlePauseStreak,
  handlePutMotivationSettings,
} from "./motivation/motivation.controller.js";
import {
  handleDeleteAddKnowledgeGoal,
  handleListAddKnowledgeGoalProgress,
  handleListAddKnowledgeGoals,
  handlePutAddKnowledgeGoal,
} from "./study-goal/add-knowledge-goal.controller.js";
import {
  handleGetDailyGoal,
  handleGetDailyGoalProgress,
  handlePutDailyGoal,
} from "./study-goal/study-goal-daily.controller.js";
import {
  handleCreateSubjectPriority,
  handleDeleteSubjectPriority,
  handleListCurrentPriorities,
  handleListSubjectPriorities,
  handleUpdateSubjectPriority,
} from "./study-goal/subject-priority.controller.js";
import { handleGetGamificationProfile } from "./gamification/gamification.controller.js";
import { handleGetHomeSummary, handleGetStudyOverview } from "./home/home.controller.js";
import { handleCreateTranscription } from "./transcription/transcription.controller.js";
import { handleGetElectricShape } from "./electric/electric-proxy.controller.js";
import {
  handleAssignTag,
  handleCreateTag,
  handleGetTagMastery,
  handleListTags,
  handleDeleteTag,
  handleMergeTags,
  handleRenameTag,
  handleRemoveTagAssignment,
} from "./tag/tag.controller.js";
import {
  handleCompileLecture,
  handleGatherLectureSources,
  handleGetLecture,
  handleListLectureSourceCandidates,
  handleReviewLectureSourceCandidate,
} from "./lecture/lecture.controller.js";
import {
  handleCompileCards,
  handleFindTopMatchingCards,
  handleGetCards,
  handleGetCurriculumCardsSummary,
  handleListCurriculumCards,
  handleTriggerCardEmbeddingScan,
} from "./cards/cards.controller.js";
import {
  handleCreateAttempts,
  handleCreatePhraseBatch,
  handleCreateWritingCheck,
  handleGetPhraseBank,
  handleGetPracticeSettings,
  handleListWritingChecks,
  handleUpdatePracticeSettings,
} from "./practice/practice.controller.js";
import {
  handleGetDomainMap,
  handleGetDomainPriorityReviewStatus,
  handleListDocScanSuggestions,
  handleListPrioritySuggestions,
  handleMergeDomainNodes,
  handleResolveDomainSupersessionSuggestion,
  handleResolveDomainTopicSuggestion,
  handleResolvePrioritySuggestion,
  handleTriggerAllDocScans,
  handleTriggerDocScan,
  handleTriggerDomainPriorityReview,
  handleUpdateDomainNode,
} from "./domain-map/domain-map.controller.js";
import {
  handleListDomainRecommendations,
  handleResolveDomainRecommendation,
  handleTriggerDomainRecommendations,
} from "./domain-recommendation/domain-recommendation.controller.js";
import {
  handleListSubjectDuplicateSuggestions,
  handleResolveSubjectDuplicateSuggestion,
  handleTriggerSubjectDuplicateScan,
} from "./subject-duplicate/subject-duplicate.controller.js";
import {
  handleListCardSubjectSuggestions,
  handleResolveCardSubjectSuggestion,
  handleTriggerCardSubjectSuggestionScan,
} from "./card-subject-suggestion/card-subject-suggestion.controller.js";
import {
  handleListSubjectSuggestions,
  handleResolveSubjectSuggestion,
  handleTriggerSubjectSuggestionScan,
} from "./subject-suggestion/subject-suggestion.controller.js";
import {
  handleListCurriculumDomainMappings,
  handleResolveCurriculumDomainMapping,
  handleTriggerCurriculumDomainMapping,
} from "./curriculum-domain-mapping/curriculum-domain-mapping.controller.js";
import {
  handleCaptureLearningListItem,
  handleChooseLearningListDestination,
  handleClassifyLearningListItem,
  handleCreateLearningListNudgeResponse,
  handleGetLearningListItem,
  handleListLearningListItems,
  handleResolveLearningListRecommendation,
} from "./learning-list/learning-list.controller.js";
import { handleCreateNudgeResponse } from "./liveness/liveness.controller.js";
import {
  handleAbandonLearningPath,
  handleCreateLearningPath,
  handleGetLearningPath,
  handleGetLearningPathStepPush,
  handleListLearningPaths,
  handleListRoleTemplates,
} from "./learning-path/learning-path.controller.js";
import {
  handleCaptureNote,
  handleListNotesForNode,
  handleSearchNotes,
} from "./note/note.controller.js";
import { handleReviewNote } from "./note/note-review.service.js";
import {
  handleGetCoverageReport,
  handleGetRetentionReport,
  handleGetWeeklyDigest,
} from "./analytics/analytics.controller.js";
import {
  handleCreateStudySession,
  handleEndStudySession,
  handleGetStudySession,
  handleGetStudySessionConsistency,
  handleGetStudySessionPush,
  handleListStudySessions,
  handleRecordStudySessionAnswer,
  handleStartStudySession,
} from "./study-session/study-session.controller.js";
import {
  handleListLibrarySources,
  handleRefetchSource,
} from "./content-library/content-library.controller.js";
import {
  handleListSourceDuplicateSuggestions,
  handleResolveSourceDuplicateSuggestion,
  handleTriggerSourceDuplicateScan,
} from "./source-duplicate/source-duplicate.controller.js";
import {
  handleListContentInbox,
  handleTriggerBizEducationDistill,
} from "./biz-education-distiller/content-inbox.controller.js";
import { handleCardSynthesisMining } from "./card-synthesis-mining/card-synthesis-mining-job.handler.js";
import { handleNotionEnglishPhrases } from "./notion-connector/english-phrases.handler.js";
import { handleGetMilestones } from "./milestone/milestone.controller.js";
import {
  handleListStudyMaterials,
  handleRequestStudyMaterial,
} from "./study-material/study-material.controller.js";
import { resolveRoute } from "./router.js";
import { hashApiToken } from "./api-token/api-token.hash.js";
import { findActiveTokenByHash, touchLastUsed } from "./api-token/api-token.repo.js";
import { classifyCredential, hasValidSessionToken, isDeviceTokenRoute, isNativeAuthRoute } from "./auth/api-credential.js";
import { fullAccessContext, setRequestAuthContext } from "./auth/request-auth-context.js";
import { CLIENT_IP_HEADER } from "./auth/auth.js";
import { handleCreateDeviceToken } from "./auth/device-token.controller.js";
import { handleAuthRequest, handleWebAuthCheck, isAuthPath } from "./auth/web-auth.controller.js";
import { handleCreateSyncToken, handleListSyncKeys } from "./sync-auth/sync-auth.controller.js";
import { handleMcpRequest, handleMcpMethodNotAllowed } from "./mcp/mcp.route.js";
import { createInngestServeHandler } from "./shared/inngest-serve.js";
import { backgroundJobFunction } from "./background-job/background-job.workflow.js";
import {
  extractionCancelHandler,
  extractionInngestFunction,
} from "./knowledge-bit/extraction-inngest.workflow.js";
import {
  cardsCompileFunction,
  cardsCompileTimeoutHandler,
} from "./cards/cards-inngest.workflow.js";
import {
  curriculumResearchFunction,
  curriculumResearchTimeoutHandler,
} from "./curriculum/curriculum-research-inngest.workflow.js";
import {
  curriculumDraftFunction,
  curriculumDraftTimeoutHandler,
} from "./curriculum/curriculum-draft-inngest.workflow.js";
import {
  curriculumParseFunction,
  curriculumParseTimeoutHandler,
} from "./curriculum/curriculum-parse-inngest.workflow.js";
import { ankiImportFunction } from "./anki-import/anki-import-inngest.workflow.js";
import {
  pipelineKickFollowUpFunction,
  pipelineKickInngestFunction,
} from "./knowledge-bit/pipeline-kick-inngest.workflow.js";

function timingSafeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash("sha256").update(a).digest();
  const digestB = crypto.createHash("sha256").update(b).digest();

  return crypto.timingSafeEqual(digestA, digestB);
}

async function authorized(req: http.IncomingMessage): Promise<boolean> {
  const env = loadEnv();

  if (!env.API_SHARED_SECRET) {
    setRequestAuthContext(req, fullAccessContext("shared_secret"));

    return true;
  }

  const header = req.headers.authorization;
  const expected = `Bearer ${env.API_SHARED_SECRET}`;

  if (header !== undefined && timingSafeEqualStrings(header, expected)) {
    setRequestAuthContext(req, fullAccessContext("shared_secret"));

    return true;
  }

  if (classifyCredential(header, env.API_SHARED_SECRET) === "none" || header === undefined) {
    return false;
  }

  const rawToken = header.slice("Bearer ".length);
  const token = await findActiveTokenByHash(hashApiToken(rawToken));

  if (token) {
    await touchLastUsed(token.id).catch((err: unknown) => log.error({ err }, "api_token_touch_last_used_failed"));
    setRequestAuthContext(req, { kind: "device_token", scopes: token.scopes });

    return true;
  }

  if (classifyCredential(header, env.API_SHARED_SECRET) !== "session_token" || !(await hasValidSessionToken(header))) {
    return false;
  }

  setRequestAuthContext(req, fullAccessContext("session_token"));

  return true;
}

function requiresSharedSecretOnly(path: string): boolean {
  return isAuthPath(path) || path === "/web-auth/checks" || path === "/notion-english-phrases" || path === "/card-synthesis-mining";
}

function hasSharedSecret(req: http.IncomingMessage): boolean {
  const env = loadEnv();

  if (!env.API_SHARED_SECRET) {
    return env.NODE_ENV !== "production";
  }

  const header = req.headers.authorization;

  return header !== undefined && timingSafeEqualStrings(header, `Bearer ${env.API_SHARED_SECRET}`);
}

const inngestServeHandler = createInngestServeHandler([
  extractionInngestFunction,
  extractionCancelHandler,
  backgroundJobFunction,
  pipelineKickInngestFunction,
  pipelineKickFollowUpFunction,
  cardsCompileFunction,
  cardsCompileTimeoutHandler,
  curriculumResearchFunction,
  curriculumResearchTimeoutHandler,
  curriculumDraftFunction,
  curriculumDraftTimeoutHandler,
  curriculumParseFunction,
  curriculumParseTimeoutHandler,
  ankiImportFunction,
]);

export function createApiRequestListener(): http.RequestListener {
  return (req, res) => {
    const method = req.method ?? "GET";
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    const requestId = crypto.randomUUID();
    const startedAt = Date.now();

    res.setHeader("x-request-id", requestId);
    res.on("finish", () => {
      log.info(
        { requestId, method, path, status: res.statusCode, ms: Date.now() - startedAt },
        "request_done",
      );
    });

    const env = loadEnv();
    const extraOrigins = env.WEB_ORIGINS
      ? env.WEB_ORIGINS.split(",").map((o) => o.trim()).filter(Boolean)
      : undefined;

    const cors = resolveCorsDecision({
      requestOrigin: req.headers.origin,
      webOrigin: env.WEB_ORIGIN,
      extensionId: env.EXTENSION_ID,
      extraOrigins,
    });

    res.setHeader("Vary", "Origin");

    if ("forbidden" in cors) {
      sendError(res, 403, "origin_not_allowed");
      return;
    }
    res.setHeader(
      "Access-Control-Allow-Origin",
      "allowedOrigin" in cors ? cors.allowedOrigin : env.WEB_ORIGIN,
    );
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "content-type, authorization");

    if (method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (method === "GET" && path === "/_healthz") {
      sendJson(res, 200, { ok: true });
      return;
    }

    if (method === "GET" && path === "/sync-keys") {
      void handleListSyncKeys(res).catch((err: unknown) => {
        log.error({ err }, "sync_keys_failed");

        if (!res.headersSent) {
          sendError(res, 500, "internal_error");
        }
      });
      return;
    }

    if (path === "/api/inngest") {
      inngestServeHandler(req, res);
      return;
    }

    void handleRequest(req, res, method, path, url, requestId);
  };
}

export function createApiServer(): http.Server {
  return http.createServer(createApiRequestListener());
}

async function handleRequest(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  method: string,
  path: string,
  url: URL,
  requestId: string,
): Promise<void> {
  try {
    if (isNativeAuthRoute(method, path)) {
      if (!hasSharedSecret(req)) {
        req.headers[CLIENT_IP_HEADER] = req.socket.remoteAddress ?? "unknown";
      }

      await handleAuthRequest(req, res);
      return;
    }

    if (isDeviceTokenRoute(method, path)) {
      if (!hasSharedSecret(req)) {
        req.headers[CLIENT_IP_HEADER] = req.socket.remoteAddress ?? "unknown";
      }

      await handleCreateDeviceToken(req, res);
      return;
    }

    if (!(await authorized(req))) {
      sendError(res, 401, "unauthorized");
      return;
    }

    if (requiresSharedSecretOnly(path) && !hasSharedSecret(req)) {
      sendError(res, 401, "unauthorized");
      return;
    }

    if (isAuthPath(path)) {
      await handleAuthRequest(req, res);
      return;
    }

    await route(req, res, method, path, url);
  } catch (err) {
    if (err instanceof LlmBudgetExceededError) {
      log.warn({ method, path }, "llm_budget_exceeded");

      if (!res.headersSent) {
        res.setHeader("Retry-After", String(secondsUntilUtcMidnight()));
        sendError(res, 429, "llm_budget_exceeded", err.message);
      }

      return;
    }

    if (err instanceof LlmBudgetCheckUnavailableError) {
      log.error({ err, method, path }, "llm_budget_check_unavailable");

      if (!res.headersSent) {
        res.setHeader("Retry-After", "30");
        sendError(res, 503, "llm_budget_check_unavailable", err.message);
      }

      return;
    }

    if (err instanceof BodyTooLargeError) {
      if (!res.headersSent) {
        sendError(res, 413, "payload_too_large", err.message);
      }

      return;
    }

    log.error({ err, method, path, requestId }, "request_failed");

    if (!res.headersSent) {
      sendJson(res, 500, { error: "internal_error", requestId });
    }
  }
}

async function route(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  method: string,
  path: string,
  url: URL,
): Promise<void> {
  const resolved = resolveRoute(method, path);

  if (!resolved) {
    sendError(res, 404, "not_found");
    return;
  }

  const id = resolved.params.id ?? "";

  switch (resolved.name) {
    case "mcp":
      return handleMcpRequest(req, res);
    case "mcpMethodNotAllowed":
      return handleMcpMethodNotAllowed(res);
    case "createSyncToken":
      return handleCreateSyncToken(req, res);
    case "listSyncKeys":
      return handleListSyncKeys(res);
    case "checkWebAuth":
      return handleWebAuthCheck(req, res);
    case "listKnowledgeSubjectSuggestions":
      return sendJson(res, 200, await listKnowledgeSubjectSuggestions());
    case "listSubjects":
      return handleListSubjects(res, url.searchParams.get("query"));
    case "createSubject":
      return handleCreateSubject(req, res);
    case "createKnowledgeSource":
      return handleCreateKnowledgeSource(req, res);
    case "createKnowledgeSourcesFromPhrases":
      return handleCreateKnowledgeSourcesFromPhrases(req, res);
    case "createTxtImport":
      return handleCreateTxtImport(req, res);
    case "getTxtImportStatus":
      return handleGetTxtImportStatus(res, id);
    case "createKnowledgeSourceSubjectCheck":
      return handleCreateKnowledgeSourceSubjectCheck(req, res);
    case "detectKnowledgeBits":
      return handleDetectKnowledgeBits(res);
    case "sweepKnowledgePipeline":
      return handleSweepKnowledgePipeline(res);
    case "triggerKnowledgeBitEmbeddingScan":
      return handleTriggerKnowledgeBitEmbeddingScan(res);
    case "triggerKnowledgeBitTaggingScan":
      return handleTriggerKnowledgeBitTaggingScan(res);
    case "triggerKnowledgeBitQuestionGenerationScan":
      return handleTriggerKnowledgeBitQuestionGenerationScan(res);
    case "triggerKnowledgeBitFillBlankGenerationScan":
      return handleTriggerKnowledgeBitFillBlankGenerationScan(res);
    case "triggerKnowledgeBitBasicCardGenerationScan":
      return handleTriggerKnowledgeBitBasicCardGenerationScan(res);
    case "triggerKnowledgeBitQuestionVariantEmbeddingScan":
      return handleTriggerKnowledgeBitQuestionVariantEmbeddingScan(res);
    case "gradeKnowledgeBitVariantAnswer":
      return handleGradeKnowledgeBitVariantAnswer(req, res, id);
    case "listNextKnowledgeBitQuestionVariants":
      return handleListNextKnowledgeBitQuestionVariants(res, url.search);
    case "listKnowledgeBitReviewCards":
      return handleListKnowledgeBitReviewCards(res, url.search);
    case "getKnowledgeBitReviewPack":
      return handleGetReviewPack(res, url.search);
    case "listSuspendedKnowledgeBits":
      return handleListSuspendedKnowledgeBits(res, url.search);
    case "listRejectedKnowledgeBits":
      return handleListRejectedKnowledgeBits(res, url.search);
    case "listSubjectReviewDueCounts":
      return handleListSubjectReviewDueCounts(res, url.search);
    case "listSubjectDaySkips":
      return handleListSubjectDaySkips(res, url.search);
    case "skipSubjectForDay":
      return handleSkipSubjectForDay(res, id, url.search);
    case "unskipSubjectForDay":
      return handleUnskipSubjectForDay(res, id, url.search);
    case "recordKnowledgeBitReview":
      return handleRecordKnowledgeBitReview(req, res);
    case "recordKnownKnowledgeBitReview":
      return handleRecordKnownKnowledgeBitReview(req, res);
    case "undoKnowledgeBitReview":
      return handleUndoKnowledgeBitReview(res, id);
    case "updateKnowledgeBitScheduleControls":
      return handleUpdateKnowledgeBitScheduleControls(req, res, id);
    case "listPendingKnowledgeBitsForReview":
      return handleListPendingKnowledgeBitsForReview(res, url.search);
    case "listPendingReviewSubjects":
      return handleListPendingReviewSubjects(res);
    case "countPendingKnowledgeBits":
      return handleCountPendingKnowledgeBits(res);
    case "listKnowledgeBitOverview":
      return handleListKnowledgeBitOverview(res, url.search);
    case "listKnowledgeBitBrowser":
      return handleListKnowledgeBitBrowser(res, url.search);
    case "countKnowledgeBitBrowserSubjects":
      return handleCountKnowledgeBitBrowserSubjects(res);
    case "listKnowledgeBitBrowserMatches":
      return handleKnowledgeBitBrowserMatches(res, url.search);
    case "exportKnowledgeBits":
      return handleExportKnowledgeBits(res, url.search);
    case "bulkDeleteKnowledgeBits":
      return handleBulkDeleteKnowledgeBits(req, res);
    case "purgeKnowledgeBits":
      return handlePurgeKnowledgeBits(req, res);
    case "clearAllKnowledge":
      return handleClearAllKnowledge(req, res);
    case "bulkMoveKnowledgeBits":
      return handleBulkMoveKnowledgeBits(req, res);
    case "bulkApproveKnowledgeBits":
      return handleBulkApproveKnowledgeBits(req, res);
    case "regenerateKnowledgeSource":
      return handleRegenerateKnowledgeSource(req, res, id);
    case "getKnowledgeSourceRegeneration":
      return handleGetKnowledgeSourceRegeneration(res, id);
    case "approveKnowledgeBit":
      return handleApproveKnowledgeBit(res, id);
    case "triageKnowledgeBit":
      return handleTriageKnowledgeBit(req, res, id);
    case "undoTriageKnowledgeBit":
      return handleUndoTriageKnowledgeBit(req, res, id);
    case "rejectKnowledgeBit":
      return handleRejectKnowledgeBit(res, id);
    case "startTriageSession":
      return handleStartTriageSession(req, res);
    case "getTriageSession":
      return handleGetTriageSession(res, id);
    case "sweepIdleTriageSessions":
      return handleIdleTriageSweep(res);
    case "finishTriageSession":
      return handleFinishTriageSession(req, res, id);
    case "discardTriageSession":
      return handleDiscardTriageSession(req, res, id);
    case "getCardQualityByModel":
      return handleGetCardQualityByModel(res, url.search);
    case "listRecentTriageDecisions":
      return handleListRecentTriageDecisions(res, url.search);
    case "patchTriageDecision":
      return handlePatchTriageDecision(req, res, id);
    case "listTriageDecisions":
      return handleListTriageDecisions(res, id, url.search);
    case "getTriageDecision":
      return handleGetTriageDecision(res, id, resolved.params.bitId ?? "");
    case "putTriageDecision":
      return handlePutTriageDecision(req, res, id, resolved.params.bitId ?? "");
    case "deleteTriageDecision":
      return handleDeleteTriageDecision(res, id, resolved.params.bitId ?? "");
    case "distillTriageSession":
      return handleDistillTriageSession(res, id);
    case "listCardStyleNotes":
      return handleListCardStyleNotes(res, url.search);
    case "updateCardStyleNote":
      return handleUpdateCardStyleNote(req, res, id);
    case "listRewordedDrafts":
      return handleListRewordedDrafts(res);
    case "decideRewordedDraft":
      return handleDecideRewordedDraft(req, res, id);
    case "restoreRejectedOnlyKnowledgeBit":
      return handleRestoreRejectedOnly(res, id);
    case "restoreRejectedKnowledgeBit":
      return handleRestoreRejectedKnowledgeBit(res, id);
    case "gradeKnowledgeBit":
      return handleGradeKnowledgeBit(req, res, id);
    case "setKnowledgeBitFeedbackReason":
      return handleSetKnowledgeBitFeedbackReason(req, res, id);
    case "getKnowledgeBitFeedbackByModel":
      return handleGetKnowledgeBitFeedbackByModel(res);
    case "editKnowledgeBitQuestionVariant":
      return handleEditKnowledgeBitQuestionVariant(req, res, id);
    case "discardKnowledgeSource":
      return handleDiscardKnowledgeSource(res, id);
    case "deleteKnowledgeSource":
      return handleDeleteKnowledgeSource(res, id);
    case "deleteSubject":
      return handleDeleteSubject(res, id);
    case "reorderSubjects":
      return handleReorderSubjects(req, res);
    case "updateSubject":
      return handleUpdateSubject(req, res, id);
    case "mergeSubjects":
      return handleMergeSubjects(req, res, id);
    case "listSubjectCategories":
      return handleListSubjectCategories(res, id);
    case "listAllSubjectCategories":
      return handleListAllSubjectCategories(res);
    case "createSubjectCategory":
      return handleCreateSubjectCategory(req, res, id);
    case "moveCategory":
      return handleMoveCategory(req, res, id);
    case "renameCategory":
      return handleRenameCategory(req, res, id);
    case "listCurricula":
      return handleListCurricula(res, url.searchParams.get("subjectId"));
    case "createCurriculum":
      return handleCreateCurriculum(req, res);
    case "getCurriculum":
      return handleGetCurriculum(res, id);
    case "getCurriculumCardsSummary":
      return handleGetCurriculumCardsSummary(res, id);
    case "listCurriculumCards":
      return handleListCurriculumCards(res, id);
    case "triggerCardEmbeddingScan":
      return handleTriggerCardEmbeddingScan(res);
    case "findTopMatchingCards":
      return handleFindTopMatchingCards(res, url.searchParams.get("q"), url.searchParams.get("limit"));
    case "updateCurriculum":
      return handleUpdateCurriculum(req, res, id);
    case "deleteCurriculum":
      return handleDeleteCurriculum(res, id);
    case "mergeCurricula":
      return handleMergeCurricula(req, res, id);
    case "moveCurriculum":
      return handleMoveCurriculum(req, res, id);
    case "confirmCurriculum":
      return handleConfirmCurriculum(res, id);
    case "completePreAssessment":
      return handleCompletePreAssessment(res, id);
    case "addSources":
      return handleAddSources(req, res, id);
    case "reparse":
      return handleReparse(res, id);
    case "retryResearch":
      return handleRetryResearch(res, id);
    case "retryDraftStructure":
      return handleRetryDraftStructure(res, id);
    case "approveSources":
      return handleApproveSources(req, res, id);
    case "getStructureTurns":
      return handleGetStructureTurns(res, id);
    case "submitStructureTurn":
      return handleSubmitStructureTurn(req, res, id);
    case "resolveSupplementalResearch":
      return handleResolveSupplementalResearch(req, res, id);
    case "confirmStructure":
      return handleConfirmStructure(res, id);
    case "deleteSource":
      return handleDeleteSource(res, id);
    case "reorderCurricula":
      return handleReorderCurricula(req, res, id);
    case "reorderModules":
      return handleReorderModules(req, res, id);
    case "createModule":
      return handleCreateModule(req, res, id);
    case "reorderTopics":
      return handleReorderTopics(req, res);
    case "createTopic":
      return handleCreateTopic(req, res, id);
    case "updateModule":
      return handleUpdateModule(req, res, id);
    case "deleteModule":
      return handleDeleteModule(res, id);
    case "updateTopic":
      return handleUpdateTopic(req, res, id);
    case "deleteTopic":
      return handleDeleteTopic(res, id);
    case "listDueTopics":
      return handleListDueTopics(res, url.searchParams.get("limit"));
    case "listTopicGaps":
      return handleListTopicGaps(res, id);
    case "addModuleComment":
      return handleAddModuleComment(req, res, id);
    case "addTopicComment":
      return handleAddTopicComment(req, res, id);
    case "startProbe":
      return handleStartProbe(req, res, id);
    case "submitProbe":
      return handleSubmitProbe(req, res, id);
    case "prepareProbeSession":
      return handlePrepareProbeSession(req, res);
    case "activeProbeSession":
      return handleActiveProbeSession(
        res,
        url.searchParams.get("scope"),
        url.searchParams.get("scopeId"),
        url.searchParams.get("mode"),
      );
    case "answerProbeSession":
      return handleAnswerProbeSession(req, res, id);
    case "startSocratic":
      return handleStartSocratic(req, res);
    case "answerSocratic":
      return handleAnswerSocratic(req, res, id);
    case "checkSocraticSessionIdle":
      return handleCheckSocraticSessionIdle(res, id);
    case "completeSocraticSessionRoute":
      return handleCompleteSocraticSession(res, id);
    case "declareGap":
      return handleDeclareGap(req, res);
    case "curateGap":
      return handleCurateGap(req, res, id);
    case "triageGap":
      return handleTriageGap(req, res, id);
    case "listGapsDueForResurface":
      return handleDueForResurface(res);
    case "markGapResurfaced":
      return handleMarkResurfaced(req, res, id);
    case "sweepAutoDeferGaps":
      return handleAutoDeferSweep(res);
    case "dailyPush":
      return handleDailyPush(
        res,
        url.searchParams.get("mode"),
        url.searchParams.get("subjectId"),
      );
    case "dueQueue":
      return handleDueQueue(res);
    case "search":
      return handleSearch(res, url.searchParams.get("q"));
    case "searchTopicsAndModules":
      return handleSearchTopicsAndModules(
        res,
        url.searchParams.get("q"),
        url.searchParams.get("limit"),
      );
    case "createDecideSession":
      return handleCreateDecideSession(req, res);
    case "listDecideSessions":
      return handleListDecideSessions(res);
    case "resolveDecideBlindSpot":
      return handleResolveDecideBlindSpot(req, res, id);
    case "crossCutting":
      return handleCrossCutting(res);
    case "gapMasteryCrossCuttingNudge":
      return handleGapMasteryCrossCuttingNudge(res);
    case "getAdminSettings":
      return handleGetAdminSettings(res);
    case "createMeAgentTodo":
      return handleCreateMeAgentTodo(req, res);
    case "updateAdminSettings":
      return handleUpdateAdminSettings(req, res);
    case "createApiToken":
      return handleCreateApiToken(req, res);
    case "listApiTokens":
      return handleListApiTokens(req, res);
    case "revokeApiToken":
      return handleRevokeApiToken(req, res, id);
    case "createImportRun":
      return handleCreateImportRun(req, res);
    case "listImportRuns":
      return handleListImportRuns(req, res);
    case "getAccount":
      return handleGetAccount(req, res);
    case "updateAccount":
      return handleUpdateAccount(req, res);
    case "getAdminObservability":
      return handleGetAdminObservability(res);
    case "getChatUsage":
      return handleGetChatUsage(res);
    case "listChatModels":
      return handleListChatModels(res);
    case "submitProbeQuestionFeedback":
      return handleSubmitProbeQuestionFeedback(req, res, id);
    case "submitSocraticTurnFeedback":
      return handleSubmitSocraticTurnFeedback(req, res, id);
    case "captureProbeQuestionOpenQuestion":
      return handleCaptureProbeQuestionOpenQuestion(req, res, id);
    case "captureSocraticTurnOpenQuestion":
      return handleCaptureSocraticTurnOpenQuestion(req, res, id);
    case "listOpenQuestions":
      return handleListOpenQuestions(
        res,
        url.searchParams.get("status"),
        url.searchParams.get("limit"),
      );
    case "resolveOpenQuestion":
      return handleResolveOpenQuestion(req, res, id);
    case "askStudyChat":
      return handleAskStudyChat(req, res, id);
    case "askQaChat":
      return handleAskQaChat(req, res);
    case "askGlobalCardChat":
      return handleAskGlobalCardChat(req, res);
    case "askSubjectChat":
      return handleAskSubjectChat(req, res);
    case "askKnowledgeBitChat":
      return handleAskKnowledgeBitChat(req, res, id);
    case "createKnowledgeBitPhraseSplit":
      return handleCreateKnowledgeBitPhraseSplit(res, id);
    case "moveKnowledgeBitToInbox":
      return handleMoveKnowledgeBitToInbox(res, id);
    case "returnKnowledgeBitFromInbox":
      return handleReturnKnowledgeBitFromInbox(res, id);
    case "discardKnowledgeBitFromInbox":
      return handleDiscardKnowledgeBitFromInbox(res, id);
    case "listInboxKnowledgeBits":
      return handleListInboxKnowledgeBits(res);
    case "listChatQueueKnowledgeBits":
      return handleListChatQueueKnowledgeBits(res);
    case "countChatQueueKnowledgeBits":
      return handleCountChatQueueKnowledgeBits(res);
    case "getStaleChatQueueSummary":
      return handleGetStaleChatQueueSummary(res);
    case "searchChatQueueMessages":
      return handleSearchChatQueueMessages(res, url.searchParams.get("q"));
    case "exportChatQueueMarkdown":
      return handleExportChatQueueMarkdown(res, url.searchParams.get("subjectId"));
    case "moveKnowledgeBitToChatQueue":
      return handleMoveKnowledgeBitToChatQueue(req, res, id);
    case "returnKnowledgeBitFromChatQueue":
      return handleReturnKnowledgeBitFromChatQueue(res, id);
    case "snoozeChatQueueKnowledgeBit":
      return handleSnoozeChatQueueKnowledgeBit(req, res, id);
    case "unsnoozeChatQueueKnowledgeBit":
      return handleUnsnoozeChatQueueKnowledgeBit(res, id);
    case "cancelChatQueueThread":
      return handleCancelChatQueueThread(res, id);
    case "deleteLastChatQueueExchange":
      return handleDeleteLastChatQueueExchange(res, id);
    case "getChatQueueThread":
      return handleGetChatQueueThread(res, id);
    case "sendChatQueueMessage":
      return handleSendChatQueueMessage(req, res, id);
    case "acceptChatQueueProposal":
      return handleAcceptChatQueueProposal(res, id, resolved.params.seq ?? "", resolved.params.index ?? "");
    case "rejectChatQueueProposal":
      return handleRejectChatQueueProposal(res, id, resolved.params.seq ?? "", resolved.params.index ?? "");
    case "rewordChatQueueProposal":
      return handleRewordChatQueueProposal(res, id, resolved.params.seq ?? "", resolved.params.index ?? "");
    case "generateKnowledgeBitExample":
      return handleGenerateKnowledgeBitExample(req, res, id);
    case "draftKnowledgeBitChat":
      return handleDraftKnowledgeBitChat(req, res, id);
    case "createDerivedKnowledgeItem":
      return handleCreateDerivedKnowledgeItem(req, res, id);
    case "listKnowledgeBitVariants":
      return handleListKnowledgeBitVariants(res, id);
    case "generateKnowledgeBitVariants":
      return handleGenerateKnowledgeBitVariants(res, id);
    case "getKnowledgeBitDetail":
      return handleGetKnowledgeBitDetail(res, id);
    case "setKnowledgeBitUserNote":
      return handleSetKnowledgeBitUserNote(req, res, id);
    case "editKnowledgeBit":
      return handleEditKnowledgeBit(req, res, id);
    case "getCurriculumStats":
      return handleGetCurriculumStats(res, id);
    case "generateRecommendations":
      return handleGenerateRecommendations(res, id);
    case "getMotivationSettings":
      return handleGetMotivationSettings(res);
    case "putMotivationSettings":
      return handlePutMotivationSettings(req, res);
    case "getMotivationToday":
      return handleGetMotivationToday(res);
    case "getGoalStreak":
      return handleGetGoalStreak(res);
    case "pauseGoalStreak":
      return handlePauseStreak(req, res);
    case "getMotivationSessionSummary":
      return handleGetSessionSummary(res);
    case "getMotivationProgress":
      return handleGetMotivationProgress(res, url.search);
    case "getMotivationWeeklySummary":
      return handleGetWeeklySummary(res);
    case "getStreak":
      return handleGetStreak(res);
    case "getGamificationProfile":
      return handleGetGamificationProfile(res);
    case "getHomeSummary":
      return handleGetHomeSummary(res);
    case "getStudyOverview":
      return handleGetStudyOverview(res, url.search);
    case "createTranscription":
      return handleCreateTranscription(req, res);
    case "getElectricShape":
      return handleGetElectricShape(res, url.search);
    case "listTags":
      return handleListTags(res);
    case "getTagMastery":
      return handleGetTagMastery(res);
    case "listTagNodes":
      return handleListTagNodes(res, id);
    case "createTag":
      return handleCreateTag(req, res);
    case "assignTag":
      return handleAssignTag(req, res, id);
    case "removeTagAssignment":
      return handleRemoveTagAssignment(res, id, resolved.params.assignmentId ?? "");
    case "mergeTags":
      return handleMergeTags(req, res, id);
    case "renameTag":
      return handleRenameTag(req, res, id);
    case "deleteTag":
      return handleDeleteTag(res, id);
    case "gatherLectureSources":
      return handleGatherLectureSources(res, id);
    case "listLectureSourceCandidates":
      return handleListLectureSourceCandidates(res, id);
    case "reviewLectureSourceCandidate":
      return handleReviewLectureSourceCandidate(req, res, id);
    case "compileLecture":
      return handleCompileLecture(res, id);
    case "getLecture":
      return handleGetLecture(res, id);
    case "compileCards":
      return handleCompileCards(res, id);
    case "getCards":
      return handleGetCards(res, id);
    case "listCurrentPriorities":
      return handleListCurrentPriorities(res, url.search);
    case "listSubjectPriorities":
      return handleListSubjectPriorities(res, id, url.search);
    case "createSubjectPriority":
      return handleCreateSubjectPriority(req, res, id, url.search);
    case "updateSubjectPriority":
      return handleUpdateSubjectPriority(req, res, id, url.search);
    case "deleteSubjectPriority":
      return handleDeleteSubjectPriority(res, id);
    case "getDailyStudyGoal":
      return handleGetDailyGoal(res);
    case "putDailyStudyGoal":
      return handlePutDailyGoal(req, res);
    case "getDailyStudyGoalProgress":
      return handleGetDailyGoalProgress(res, url.search);
    case "listAddKnowledgeGoals":
      return handleListAddKnowledgeGoals(res);
    case "putAddKnowledgeGoal":
      return handlePutAddKnowledgeGoal(req, res);
    case "deleteAddKnowledgeGoal":
      return handleDeleteAddKnowledgeGoal(res, id);
    case "listAddKnowledgeGoalProgress":
      return handleListAddKnowledgeGoalProgress(res, url.search);
    case "getSubjectStudyOptions":
      return handleGetSubjectStudyOptions(res, id);
    case "updateSubjectStudyOptions":
      return handleUpdateSubjectStudyOptions(req, res, id);
    case "getSubjectStudyForecast":
      return handleGetStudyForecast(res, id, url.search);
    case "getPracticeSettings":
      return handleGetPracticeSettings(res, id);
    case "updatePracticeSettings":
      return handleUpdatePracticeSettings(req, res, id);
    case "createPhraseBatch":
      return handleCreatePhraseBatch(res, id);
    case "createAttempts":
      return handleCreateAttempts(req, res, id);
    case "getPhraseBank":
      return handleGetPhraseBank(res, id);
    case "createWritingCheck":
      return handleCreateWritingCheck(req, res, id);
    case "listWritingChecks":
      return handleListWritingChecks(res, id);
    case "getDomainMap":
      return handleGetDomainMap(res, id);
    case "updateDomainNode":
      return handleUpdateDomainNode(req, res, id);
    case "mergeDomainNodes":
      return handleMergeDomainNodes(req, res, id);
    case "triggerDomainPriorityReview":
      return handleTriggerDomainPriorityReview(req, res, id);
    case "listPrioritySuggestions":
      return handleListPrioritySuggestions(res, id, url.searchParams.get("status"));
    case "resolvePrioritySuggestion":
      return handleResolvePrioritySuggestion(req, res, id);
    case "getDomainPriorityReviewStatus":
      return handleGetDomainPriorityReviewStatus(res, id);
    case "triggerDomainRecommendations":
      return handleTriggerDomainRecommendations(res, id);
    case "listDomainRecommendations":
      return handleListDomainRecommendations(res, id, url.searchParams.get("status"));
    case "resolveDomainRecommendation":
      return handleResolveDomainRecommendation(req, res, id);
    case "triggerDocScan":
      return handleTriggerDocScan(res, id);
    case "triggerAllDocScans":
      return handleTriggerAllDocScans(res);
    case "listDocScanSuggestions":
      return handleListDocScanSuggestions(res, id, url.searchParams.get("status"));
    case "resolveDomainTopicSuggestion":
      return handleResolveDomainTopicSuggestion(req, res, id);
    case "resolveDomainSupersessionSuggestion":
      return handleResolveDomainSupersessionSuggestion(req, res, id);
    case "triggerSubjectDuplicateScan":
      return handleTriggerSubjectDuplicateScan(res);
    case "listSubjectDuplicateSuggestions":
      return handleListSubjectDuplicateSuggestions(res, url.searchParams.get("status"));
    case "resolveSubjectDuplicateSuggestion":
      return handleResolveSubjectDuplicateSuggestion(req, res, id);
    case "triggerCardSubjectSuggestionScan":
      return handleTriggerCardSubjectSuggestionScan(res);
    case "listCardSubjectSuggestions":
      return handleListCardSubjectSuggestions(res, url.searchParams.get("status"));
    case "resolveCardSubjectSuggestion":
      return handleResolveCardSubjectSuggestion(req, res, id);
    case "triggerSubjectSuggestionScan":
      return handleTriggerSubjectSuggestionScan(res);
    case "listSubjectSuggestions":
      return handleListSubjectSuggestions(res, url.searchParams.get("status"));
    case "resolveSubjectSuggestion":
      return handleResolveSubjectSuggestion(req, res, id);
    case "triggerCurriculumDomainMapping":
      return handleTriggerCurriculumDomainMapping(res, id);
    case "listCurriculumDomainMappings":
      return handleListCurriculumDomainMappings(res, id);
    case "resolveCurriculumDomainMapping":
      return handleResolveCurriculumDomainMapping(req, res, id);
    case "captureLearningListItem":
      return handleCaptureLearningListItem(req, res);
    case "listLearningListItems":
      return handleListLearningListItems(req, res);
    case "getLearningListItem":
      return handleGetLearningListItem(res, id);
    case "resolveLearningListRecommendation":
      return handleResolveLearningListRecommendation(req, res, id);
    case "chooseLearningListDestination":
      return handleChooseLearningListDestination(req, res, id);
    case "classifyLearningListItem":
      return handleClassifyLearningListItem(req, res, id);
    case "createLearningListNudgeResponse":
      return handleCreateLearningListNudgeResponse(req, res, id);
    case "createNudgeResponse":
      return handleCreateNudgeResponse(req, res);
    case "listRoleTemplates":
      return handleListRoleTemplates(res);
    case "createLearningPath":
      return handleCreateLearningPath(req, res);
    case "listLearningPaths":
      return handleListLearningPaths(res, url.searchParams.get("status"));
    case "getLearningPath":
      return handleGetLearningPath(res, id);
    case "updateLearningPath":
      return handleAbandonLearningPath(req, res, id);
    case "getLearningPathStepPush":
      return handleGetLearningPathStepPush(res, id, resolved.params.stepId ?? "");
    case "captureNote":
      return handleCaptureNote(req, res);
    case "listNotesForNode":
      return handleListNotesForNode(
        res,
        url.searchParams.get("nodeType"),
        url.searchParams.get("nodeId"),
      );
    case "searchNotes":
      return handleSearchNotes(
        res,
        url.searchParams.get("q"),
        url.searchParams.get("concern"),
        url.searchParams.get("domainNodeId"),
      );
    case "reviewNote":
      return handleReviewNote(res, url.searchParams.get("excludeIds"));
    case "getCoverageReport":
      return handleGetCoverageReport(res);
    case "getRetentionReport":
      return handleGetRetentionReport(res);
    case "getWeeklyDigest":
      return handleGetWeeklyDigest(res);
    case "getWeeklyDigestCard":
      return handleGetWeeklyDigestCard(res);
    case "getReviewStatistics":
      return handleGetReviewStatistics(res, url.search);
    case "getRejectReasonsStatistics":
      return handleGetRejectReasonsStatistics(res);
    case "getChatQueueOutcomesStatistics":
      return handleGetChatQueueOutcomesStatistics(res);
    case "getNothingExtractedStatistics":
      return handleGetNothingExtractedStatistics(res);
    case "getOwnerStatsLearning":
      return handleGetOwnerStatsLearning(res, url.search);
    case "getOwnerStatsAiSpend":
      return handleGetAiSpend(res, url.search);
    case "createStudySession":
      return handleCreateStudySession(req, res);
    case "listStudySessions":
      return handleListStudySessions(res);
    case "getStudySessionConsistency":
      return handleGetStudySessionConsistency(res, url.searchParams.get("windowDays"));
    case "getStudySession":
      return handleGetStudySession(res, id);
    case "startStudySession":
      return handleStartStudySession(res, id);
    case "endStudySession":
      return handleEndStudySession(req, res, id);
    case "recordStudySessionAnswer":
      return handleRecordStudySessionAnswer(req, res, id);
    case "getStudySessionPush":
      return handleGetStudySessionPush(
        res,
        id,
        url.searchParams.get("excludeGapIds"),
        url.searchParams.get("mode"),
      );
    case "listLibrarySources":
      return handleListLibrarySources(res);
    case "refetchSource":
      return handleRefetchSource(res, id);
    case "listContentInbox":
      return handleListContentInbox(res);
    case "triggerBizEducationDistill":
      return handleTriggerBizEducationDistill(res);
    case "triggerNotionEnglishPhrases":
      return handleNotionEnglishPhrases(res, url);
    case "triggerCardSynthesisMining":
      return handleCardSynthesisMining(res, url);
    case "triggerSourceDuplicateScan":
      return handleTriggerSourceDuplicateScan(res);
    case "listSourceDuplicateSuggestions":
      return handleListSourceDuplicateSuggestions(res, url.searchParams.get("status"));
    case "resolveSourceDuplicateSuggestion":
      return handleResolveSourceDuplicateSuggestion(req, res, id);
    case "listMilestones":
      return handleGetMilestones(res);
    case "requestStudyMaterial":
      return handleRequestStudyMaterial(req, res, id);
    case "listStudyMaterials":
      return handleListStudyMaterials(res, id);
    case "listCourseRefocusSuggestions":
      return handleListCourseRefocusSuggestions(res);
    case "dismissCourseRefocusSuggestion":
      return handleDismissCourseRefocusSuggestion(
        res,
        resolved.params.curriculumId ?? "",
        resolved.params.reason ?? "",
      );
  }
}
