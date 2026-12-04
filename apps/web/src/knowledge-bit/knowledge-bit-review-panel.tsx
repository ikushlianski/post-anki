import { useCallback, useRef, useState } from "react";
import type { PendingKnowledgeSourceForReview, PendingReviewSubjectCount } from "@post-anki/shared";

import { sendDecisionNote } from "./knowledge-bit-review-note";
import { removeBits, singleSubjectId } from "./knowledge-bit-review-sources";
import { useSourceRegeneration } from "./knowledge-bit-review-regeneration";
import { KnowledgeBitRecentReview } from "./knowledge-bit-recent-review";
import { KnowledgeBitReviewList } from "./knowledge-bit-review-list";
import { KnowledgeBitReviewLanding } from "./knowledge-bit-review-landing";
import { KnowledgeBitReviewAttentionBlock } from "./knowledge-bit-review-attention-block";
import {
  splitAttentionSources,
  useAttentionNotices,
} from "./use-attention-notices";
import { buildFocusQueue } from "./knowledge-bit-focus-queue";
import {
  useFocusKeyboard,
  type FocusKeyAction,
} from "./knowledge-bit-focus-keyboard";
import { KnowledgeBitReviewFocusView } from "./knowledge-bit-review-focus-view";
import {
  KnowledgeBitReviewAnnouncer,
  useReviewAnnouncer,
} from "./knowledge-bit-review-announcer";
import { useReviewQuestionRefresh } from "./use-review-question-refresh";
import { usePendingUndecidedCount } from "./pending-undecided-count";
import { useLeavingCard } from "./use-leaving-card";
import { useReviewDecisions } from "./use-review-decisions";
import { useReviewBitEdits } from "./use-review-bit-edits";
import { useTriageExtras } from "./use-triage-extras";
import { useResolvingSuggestions } from "../domain-map/use-resolving-suggestions";
import { RewordedDraftsSection } from "../card-triage/reworded-drafts-section";
import { TriageSessionSection } from "../card-triage/triage-session-section";
import { useCardDwell } from "../card-triage/use-card-dwell";
import { useTriageSession } from "../card-triage/use-triage-session";

export function KnowledgeBitReviewPanel({
  initialSources,
  pendingTotal,
  subjects,
}: {
  initialSources: PendingKnowledgeSourceForReview[];
  pendingTotal?: number;
  subjects?: PendingReviewSubjectCount[];
}) {
  const [sources, setSources] = useState(
    () => splitAttentionSources(initialSources).cards,
  );
  const [note, setNote] = useState({ bitId: "", text: "" });
  const editingBitIds = useRef(new Set<string>());
  const knownBitIds = useRef(
    new Set(initialSources.flatMap((s) => s.bits.map((bit) => bit.id))),
  );
  const regeneration = useSourceRegeneration({
    sources,
    setSources,
    knownBitIds,
  });
  const attention = useAttentionNotices({
    initial: splitAttentionSources(initialSources).notices,
    clearRetryState: regeneration.actions.onCancel,
  });
  const { reloadAfterRetry } = attention;

  const {
    claim: claimBit,
    release: releaseBit,
    isResolving: isBitResolving,
  } = useResolvingSuggestions();
  const { saveVariant, saveNote, saveBit } = useReviewBitEdits(setSources);
  const {
    decisions,
    rowErrors,
    approve,
    keepVariants,
    reject,
    undo,
    markApproved,
  } = useReviewDecisions({
    knownBitIds,
    claimBit,
    releaseBit,
    onDecided: (bitId, decision) => {
      extras.pushDecision(bitId);
      triageSession.recordDecision(bitId, decision.verdict, {
        note: note.bitId === bitId ? note.text.trim() : "",
        dwellMs: takeDwell(bitId),
      });
    },
    onUndone: (bitId) => triageSession.recordUndo(bitId),
  });
  const { announcement, announce } = useReviewAnnouncer();
  const extras = useTriageExtras({
    decisions,
    undoDecision: undo,
    claimBit,
    releaseBit,
    setSources,
    announce,
  });
  const pendingSources = sources.map((source) => ({
    ...source,
    bits: source.bits.filter(
      (bit) => !decisions[bit.id] && !extras.inboxedIds.has(bit.id) && !extras.chattedIds.has(bit.id),
    ),
  }));
  const undecidedCount = usePendingUndecidedCount(
    initialSources,
    pendingTotal,
    pendingSources,
    decisions,
    extras,
  );
  const triageSession = useTriageSession({
    decisions,
    subjectId: singleSubjectId(pendingSources),
    undecidedCount,
  });
  const queue = buildFocusQueue(pendingSources);
  const subjectChoices = subjects ?? [...new Map(initialSources.flatMap((source) =>
    source.subjectId ? [[source.subjectId, { subjectId: source.subjectId, path: source.subjectName ?? "Untitled subject" }] as const] : [],
  )).values()];
  function applyApproval(approved: string[], stale: string[]) {
    stale.forEach((id) => knownBitIds.current.add(id));
    markApproved(approved);
    setSources((current) => removeBits(current, new Set(stale)));
  }
  const undoError = Object.keys(rowErrors).find(
    (id) => rowErrors[id] && decisions[id],
  );
  const leavingCard = useLeavingCard<NonNullable<typeof queue.current>>();
  const [doneFeedback, setDoneFeedback] = useState("");
  const [choice, setChoice] = useState({ bitId: "", index: 0 });
  const inFocus = triageSession.isOpen && triageSession.phase === "idle";
  const currentBit = queue.current?.bit;
  const hasOptions = Boolean(currentBit?.answerChoice && currentBit.variants.length > 1);
  const selectedIndex = choice.bitId === currentBit?.id ? choice.index : 0;
  const takeDwell = useCardDwell(inFocus ? queue.current?.bit.id : undefined);

  const pollingGaveUp = useReviewQuestionRefresh({
    pendingSources,
    regeneration,
    reloadAfterRetry,
    rowErrors,
    setSources,
    knownBitIds,
    editingBitIds,
  });

  const handleEditingChange = useCallback((bitId: string, editing: boolean) => {
    if (editing) {
      editingBitIds.current.add(bitId);
    } else {
      editingBitIds.current.delete(bitId);
    }
  }, []);

  async function decide(action: "approve" | "reject") {
    const bitId = queue.current?.bit.id;

    if (
      !bitId ||
      leavingCard.isLeaving() ||
      editingBitIds.current.has(bitId) ||
      isBitResolving(bitId)
    ) {
      return;
    }

    const text = note.bitId === bitId ? note.text.trim() : "";
    const left = Math.max(queue.readyCount - 1, 0);
    const chosen = queue.current?.bit.answerChoice
      ? queue.current.bit.variants[selectedIndex]
      : undefined;
    const approveBit = () =>
      chosen ? keepVariants(bitId, [chosen.id]) : approve(bitId);
    const decision = await (action === "approve"
      ? approveBit()
      : reject(bitId));

    if (!decision) {
      return;
    }

    announce("polite", `${action === "approve" ? "Approved" : "Rejected"}, ${left} left`);

    if (text) {
      void sendDecisionNote(action, bitId, text, decision.feedbackId, () =>
        announce("assertive", "Couldn't save your note."),
      );
    }
  }

  function currentBitIfFree() {
    const bit = queue.current?.bit;

    return bit &&
      !leavingCard.isLeaving() &&
      !editingBitIds.current.has(bit.id) &&
      !isBitResolving(bit.id)
      ? bit
      : undefined;
  }

  function withFreeBit(run: (bit: NonNullable<ReturnType<typeof currentBitIfFree>>, left: number) => void) {
    const bit = currentBitIfFree();

    if (bit) {
      run(bit, Math.max(queue.readyCount - 1, 0));
    }
  }

  const chatAboutCurrent = () =>
    withFreeBit((bit, left) => {
      if (queue.current) {
        leavingCard.start("chat", queue.current);
      }

      void extras.sendToChat(bit.id, left);
    });
  const inboxCurrent = () => withFreeBit((bit, left) => void extras.sendToInbox(bit.id, left));
  const exampleForCurrent = () => withFreeBit((bit) => void extras.generateExample(bit));

  function moveOption(step: number) {
    const last = (currentBit?.variants.length ?? 1) - 1;

    setChoice({
      bitId: currentBit?.id ?? "",
      index: Math.min(Math.max(selectedIndex + step, 0), last),
    });
  }

  function handleAction(action: FocusKeyAction) {
    if (leavingCard.isLeaving()) {
      return;
    }

    if (action === "option-prev" || action === "option-next") {
      moveOption(action === "option-next" ? 1 : -1);
    } else if (action === "undo") {
      void extras.undoLast();
    } else if (action === "chat") {
      chatAboutCurrent();
    } else if (action === "inbox") {
      inboxCurrent();
    } else if (action === "example") {
      exampleForCurrent();
    } else {
      void decide(action);
    }
  }

  useFocusKeyboard(handleAction, inFocus, hasOptions);

  const session = (
    <TriageSessionSection session={triageSession} canStart={queue.readyCount > 0} hideOpenBar />
  );

  if (triageSession.isOpen) {
    return (
      <KnowledgeBitReviewFocusView
        queue={queue}
        leaving={leavingCard.leaving}
        triageSession={triageSession}
        pendingCount={undecidedCount}
        extras={extras}
        inFocus={inFocus}
        session={session}
        announcement={announcement}
        isBitResolving={isBitResolving}
        pollingGaveUp={pollingGaveUp}
        rowErrors={rowErrors}
        undoError={undoError}
        note={note}
        setNote={setNote}
        selectedIndex={selectedIndex}
        setChoice={setChoice}
        doneFeedback={doneFeedback}
        setDoneFeedback={setDoneFeedback}
        handlers={{
          onChat: chatAboutCurrent,
          onInbox: inboxCurrent,
          onExample: exampleForCurrent,
          onApprove: () => void decide("approve"),
          onReject: () => void decide("reject"),
          onEditingChange: handleEditingChange,
          onSaveVariant: saveVariant,
          onSaveBit: saveBit,
          onSaveNote: saveNote,
        }}
      />
    );
  }

  return (
    <div data-testid="knowledge-bit-review-panel">
      <KnowledgeBitReviewLanding
        sources={pendingSources}
        readyCount={queue.readyCount}
        waitingCount={queue.waitingCount}
        showWaiting={!pollingGaveUp}
        regenerationStates={regeneration.states}
        regenerationActions={regeneration.actions}
        hasNotices={attention.notices.length > 0 || undecidedCount > 0}
        notices={<KnowledgeBitReviewAttentionBlock notices={attention.notices} states={regeneration.states} actions={regeneration.actions} onDiscard={attention.discard} />}
      >
        {session}
        <KnowledgeBitReviewList subjects={subjectChoices} onApproved={(result) => applyApproval(
          result.approved,
          result.skipped.filter((item) => item.reason === "already_decided" || item.reason === "not_found").map((item) => item.id),
        )} />
      </KnowledgeBitReviewLanding>
      <KnowledgeBitRecentReview onApproved={applyApproval} />
      <RewordedDraftsSection />
      <KnowledgeBitReviewAnnouncer announcement={announcement} />
    </div>
  );
}
