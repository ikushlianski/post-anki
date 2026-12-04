import type { PendingKnowledgeSourceForReview, PendingReviewSubjectCount } from '@post-anki/shared'

import { KnowledgeBitReviewPanel } from './knowledge-bit-review-panel'

export function KnowledgeBitReviewPage({
  sources,
  pendingTotal,
  subjects,
}: {
  sources: PendingKnowledgeSourceForReview[]
  pendingTotal?: number
  subjects?: PendingReviewSubjectCount[]
}) {
  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-10">
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Knowledge triage</h1>
        <p className="mt-1 text-sm text-neutral-500">
          Start triage to review suggestions one at a time. Approved questions go into your review queue.
        </p>
      </header>

      <KnowledgeBitReviewPanel initialSources={sources} pendingTotal={pendingTotal} subjects={subjects} />
    </main>
  )
}
