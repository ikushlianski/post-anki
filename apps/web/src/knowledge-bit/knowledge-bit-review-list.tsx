import { useState } from 'react'
import type { PendingKnowledgeSourceForReview } from '@post-anki/shared'
import { BULK_APPROVAL_MAX_IDS } from '@post-anki/shared'

export function KnowledgeBitReviewList({ sources, approve, message, incomplete = false }: {
  sources: PendingKnowledgeSourceForReview[]
  approve: (ids: string[]) => Promise<void>
  message: string | null
  incomplete?: boolean
}) {
  const [subject, setSubject] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState<string[] | null>(null)
  const subjects = Array.from(new Map(sources.filter((s) => s.subjectId).map((s) => [s.subjectId!, s.subjectName ?? 'Untitled subject'])).entries())
  const visible = subject ? sources.filter((s) => s.subjectId === subject).flatMap((s) => s.bits) : []
  const ready = visible.filter((bit) => bit.variants.length > 0)

  async function approveVisible() {
    const ids = confirming ?? []
    setConfirming(null)
    setBusy(true)

    try {
      await approve(ids)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-3 rounded-2xl bg-neutral-50 p-4" aria-label="Review by subject">
      <label className="block font-medium" htmlFor="review-list-subject">Review by subject</label>
      <select id="review-list-subject" value={subject} disabled={busy} onChange={(event) => { setSubject(event.target.value); setConfirming(null) }}>
        <option value="">Choose a subject or subsubject</option>
        {subjects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
      {incomplete && <p>Only the first 200 pending items are loaded. The subject list may be incomplete.</p>}
      {subject && <>
        <p>{visible.length} pending {visible.length === 1 ? 'item' : 'items'}</p>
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
        {ready.length > BULK_APPROVAL_MAX_IDS && <p>Review fewer than {BULK_APPROVAL_MAX_IDS + 1} ready items at a time.</p>}
        {confirming ? <div><p>Approve {confirming.length} ready items in this subject? Items needing manual review will remain pending.</p>
          <button type="button" onClick={() => void approveVisible()} disabled={busy}>Confirm approval</button>{' '}
          <button type="button" onClick={() => setConfirming(null)}>Cancel</button></div> :
          <button type="button" disabled={busy || ready.length === 0 || ready.length > BULK_APPROVAL_MAX_IDS} onClick={() => setConfirming(ready.map((bit) => bit.id))}>Approve displayed ready ({ready.length})</button>}
      </>}
      {message && <p role="status">{message}</p>}
    </section>
  )
}
