import { useState } from 'react'
import type { PendingKnowledgeBitForReview } from '@post-anki/shared'
import { approveKnowledgeBitForReview, rejectKnowledgeBitForReview, triageKnowledgeBitForReview, getNewestPendingKnowledgeBitsForReview } from './knowledge-bit-review.api'
import { notifyPendingReviewChanged } from './knowledge-bit-review-events'

export function KnowledgeBitRecentReview({ onApproved }: { onApproved: (approved: string[], stale: string[]) => void }) {
  const [items, setItems] = useState<PendingKnowledgeBitForReview[] | null>(null)
  const [total, setTotal] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [choices, setChoices] = useState<Record<string, string>>({})

  async function load() {
    setBusy(true)
    setMessage('')

    try {
      const page = await getNewestPendingKnowledgeBitsForReview()
      setItems(page.items.flatMap((source) => source.bits).sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || b.id.localeCompare(a.id)))
      setTotal(page.total)
    } catch {
      setMessage("Couldn't load recent items. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function decide(bit: PendingKnowledgeBitForReview, decision: 'approve' | 'reject') {
    if (busy || !items) return

    const snapshot = items
    const chosen = choices[bit.id]

    if (decision === 'approve' && bit.answerChoice && bit.variants.length > 1 && !chosen) {
      setMessage('Choose an answer before approving this item.')

      return
    }

    setBusy(true)
    setMessage('')
    setItems((current) => current?.filter((item) => item.id !== bit.id) ?? null)
    setTotal((current) => Math.max(0, current - 1))

    try {
      if (decision === 'reject') {
        await rejectKnowledgeBitForReview({ data: { bitId: bit.id } })
      } else if (bit.answerChoice && bit.variants.length > 1) {
        await triageKnowledgeBitForReview({ data: { bitId: bit.id, keepVariantIds: [chosen] } })
      } else {
        await approveKnowledgeBitForReview({ data: { bitId: bit.id } })
      }

      onApproved(decision === 'approve' ? [bit.id] : [], decision === 'reject' ? [bit.id] : [])
      notifyPendingReviewChanged()
    } catch {
      setItems(snapshot)
      setTotal((current) => current + 1)
      setMessage(`Couldn't ${decision} this item. Try again.`)
    } finally {
      setBusy(false)
    }
  }

  return <section aria-label="Recent triage" className="space-y-3 rounded-2xl bg-neutral-50 p-4">
    <button type="button" onClick={() => void load()} disabled={busy}>Show latest items</button>
    {items && <>
      <p>Newest first · showing {items.length} of {total} pending items</p>
      <ul className="space-y-3">{items.map((bit) => <li key={bit.id} className="rounded-xl bg-white p-3">
        {bit.createdAt && <time dateTime={bit.createdAt}>{new Date(bit.createdAt).toLocaleString()}</time>}
        {bit.variants.length === 0 && <p>Questions are still being prepared.</p>}
        {bit.variants.map((variant) => <div key={variant.id}><p><strong>Question:</strong> {variant.prompt}</p><p><strong>Answer:</strong> {variant.answer}</p></div>)}
        {bit.background && <p><strong>Example:</strong> {bit.background}</p>}
        {bit.answerChoice && bit.variants.length > 1 && <label>Choose an answer
          <select aria-label={`Choose an answer for ${bit.body}`} value={choices[bit.id] ?? ''} disabled={busy} onChange={(event) => setChoices((current) => ({ ...current, [bit.id]: event.target.value }))}>
            <option value="">Choose an answer</option>
            {bit.variants.map((variant) => <option key={variant.id} value={variant.id}>{variant.answer}</option>)}
          </select>
        </label>}
        <div className="flex gap-2 pt-2">
          <button type="button" disabled={busy} onClick={() => void decide(bit, 'reject')}>Reject</button>
          <button type="button" disabled={busy || bit.variants.length === 0 || Boolean(bit.answerChoice && bit.variants.length > 1 && !choices[bit.id])} onClick={() => void decide(bit, 'approve')}>Approve</button>
        </div>
      </li>)}</ul>
    </>}
    {message && <p role="status">{message}</p>}
  </section>
}
