import { useRef, useState } from 'react'
import type { BulkApproveKnowledgeBitsResponse, PendingKnowledgeSourceForReview, PendingReviewListWithTotal, PendingReviewSubjectCount } from '@post-anki/shared'

import { describeBulkApprovalResult } from './knowledge-bit-review-bulk-result'
import { notifyPendingReviewChanged } from './knowledge-bit-review-events'
import { approvePendingSubjectForReview, getPendingKnowledgeBitsInSubjectForReview } from './knowledge-bit-review.api'
import { KnowledgeBitSkipTriage } from './knowledge-bit-skip-triage'

type SubjectPage = PendingReviewListWithTotal<PendingKnowledgeSourceForReview>

export function KnowledgeBitReviewList({ subjects, onApproved }: {
  subjects: Pick<PendingReviewSubjectCount, 'subjectId' | 'path'>[]
  onApproved: (result: BulkApproveKnowledgeBitsResponse) => void
}) {
  const [subjectId, setSubjectId] = useState('')
  const [page, setPage] = useState<SubjectPage | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [message, setMessage] = useState('')
  const inFlight = useRef(false)
  const subject = subjects.find((item) => item.subjectId === subjectId)

  async function selectSubject(nextId: string) {
    if (inFlight.current) return

    setSubjectId(nextId)
    setPage(null)
    setConfirming(false)
    setMessage('')

    if (!nextId) return

    inFlight.current = true
    setBusy(true)

    try {
      setPage(await getPendingKnowledgeBitsInSubjectForReview({ data: { subjectId: nextId } }))
    } catch {
      setMessage("Couldn't load this subject. Choose it again to retry.")
      setSubjectId('')
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  async function approveSubject() {
    if (!subject || !confirming || inFlight.current) return

    inFlight.current = true
    setConfirming(false)
    setBusy(true)
    setMessage('Accepting ready cards…')

    try {
      const result = await approvePendingSubjectForReview({ data: { subjectId: subject.subjectId } })
      const pending = new Set(result.skipped
        .filter((item) => item.reason === 'no_variant' || item.reason === 'needs_manual_review')
        .map((item) => item.id))
      setPage((current) => current && {
        items: current.items.map((source) => ({
          ...source,
          bits: source.bits.filter((bit) => pending.has(bit.id)),
        })).filter((source) => source.bits.length > 0),
        total: pending.size,
      })
      onApproved(result)
      notifyPendingReviewChanged()
      setMessage(describeBulkApprovalResult(result))

      if (pending.size > 0) {
        try {
          setPage(await getPendingKnowledgeBitsInSubjectForReview({ data: { subjectId: subject.subjectId } }))
        } catch {
          setMessage(`${describeBulkApprovalResult(result)} Couldn't refresh the list. Choose the subject again to reload it.`)
        }
      }
    } catch {
      setMessage("Couldn't accept cards in this subject. Try again.")
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  const visible = page?.items.flatMap((source) => source.bits) ?? []

  return (
    <section className="space-y-3 rounded-2xl bg-neutral-50 p-4" aria-label="Review by subject">
      <label className="block font-medium" htmlFor="review-list-subject">Review by subject</label>
      <select id="review-list-subject" value={subjectId} disabled={busy} onChange={(event) => void selectSubject(event.target.value)}>
        <option value="">Choose a subject or subsubject</option>
        {subjects.map((item) => <option key={item.subjectId} value={item.subjectId}>{item.path}</option>)}
      </select>
      {subject && page && (
        <>
          {page.total > 0 && (
            <KnowledgeBitSkipTriage
              subjectName={subject.path}
              disabled={busy}
              isConfirming={confirming}
              onRequest={() => setConfirming(true)}
              onConfirm={() => void approveSubject()}
              onCancel={() => setConfirming(false)}
            />
          )}
          <p>{page.total === 0 ? 'No pending items.' : `Showing ${visible.length} of ${page.total} pending items.`}</p>
          <ul className="space-y-3">
            {visible.map((bit) => <li key={bit.id} className="rounded-xl bg-white p-3">
              {bit.variants.length === 0 && <p>Questions are still being prepared.</p>}
              {bit.variants.map((variant) => <div key={variant.id}>
                <p><strong>Question:</strong> {variant.prompt}</p>
                <p><strong>Answer:</strong> {variant.answer}</p>
              </div>)}
              {bit.background && <p><strong>Example:</strong> {bit.background}</p>}
            </li>)}
          </ul>
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  )
}
