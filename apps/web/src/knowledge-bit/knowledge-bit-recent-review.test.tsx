import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { KnowledgeBitRecentReview } from './knowledge-bit-recent-review'
import { makeBit, makeSource } from './knowledge-bit-review-panel.test-helpers'

vi.mock('./knowledge-bit-review.api', () => ({
  getNewestPendingKnowledgeBitsForReview: vi.fn(),
  approveAllPendingForReview: vi.fn(),
  bulkApproveKnowledgeBitsForReview: vi.fn(),
  approveKnowledgeBitForReview: vi.fn(),
  rejectKnowledgeBitForReview: vi.fn(),
  triageKnowledgeBitForReview: vi.fn(),
}))

import { approveAllPendingForReview, approveKnowledgeBitForReview, getNewestPendingKnowledgeBitsForReview, rejectKnowledgeBitForReview, triageKnowledgeBitForReview } from './knowledge-bit-review.api'

describe('recent triage', () => {
  it('shows the newest candidates first even when sources contain interleaved items', async () => {
    vi.mocked(getNewestPendingKnowledgeBitsForReview).mockResolvedValue({
      total: 3,
      items: [makeSource('first', [
        { ...makeBit('newest'), createdAt: '2026-12-02T10:00:00Z' },
        { ...makeBit('oldest'), createdAt: '2026-12-01T10:00:00Z' },
      ]), makeSource('second', [{ ...makeBit('middle'), createdAt: '2026-12-02T09:00:00Z' }])],
    })

    render(<KnowledgeBitRecentReview onApproved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show latest items' }))
    const rows = await screen.findAllByRole('listitem')

    expect(within(rows[0]).getByText(/Q newest/)).toBeTruthy()
    expect(within(rows[1]).getByText(/Q middle/)).toBeTruthy()
    expect(within(rows[2]).getByText(/Q oldest/)).toBeTruthy()
  })
  it('approves all pending items beyond the visible page only after confirmation', async () => {
    vi.mocked(getNewestPendingKnowledgeBitsForReview).mockResolvedValue({ total: 201, items: [makeSource('one', [makeBit('one')])] })
    vi.mocked(approveAllPendingForReview).mockResolvedValue({ approved: ['one', 'outside'], skipped: [{ id: 'needs-choice', reason: 'needs_manual_review' }] })
    const onApproved = vi.fn()

    render(<KnowledgeBitRecentReview onApproved={onApproved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show latest items' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Approve all pending (201)' }))
    expect(approveAllPendingForReview).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm all pending' }))
    await waitFor(() => expect(onApproved).toHaveBeenCalledWith(['one', 'outside'], []))
    expect(screen.getByRole('status').textContent).toContain('needs a manual review')
  })

  it('approves a recent item and updates the rest of the review screen', async () => {
    vi.mocked(getNewestPendingKnowledgeBitsForReview).mockResolvedValue({ total: 1, items: [makeSource('one', [makeBit('one')])] })
    vi.mocked(approveKnowledgeBitForReview).mockResolvedValue({ ok: true })
    const onApproved = vi.fn()

    render(<KnowledgeBitRecentReview onApproved={onApproved} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show latest items' }))
    const row = await screen.findByRole('listitem')
    fireEvent.click(within(row).getByRole('button', { name: 'Approve' }))
    await waitFor(() => expect(onApproved).toHaveBeenCalledWith(['one'], []))
    expect(screen.queryByText(/Q one/)).toBeNull()
  })

  it('restores a recent item when rejection fails', async () => {
    vi.mocked(getNewestPendingKnowledgeBitsForReview).mockResolvedValue({ total: 1, items: [makeSource('one', [makeBit('one')])] })
    vi.mocked(rejectKnowledgeBitForReview).mockRejectedValue(new Error('offline'))

    render(<KnowledgeBitRecentReview onApproved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show latest items' }))
    const row = await screen.findByRole('listitem')
    fireEvent.click(within(row).getByRole('button', { name: 'Reject' }))
    await screen.findByText("Couldn't reject this item. Try again.")
    expect(screen.getByText(/Q one/)).toBeTruthy()
  })

  it('requires an explicit answer choice and keeps the selected variant', async () => {
    const bit = makeBit('one')
    bit.answerChoice = true
    bit.variants.push({ id: 'var-two', kind: 'wh_question', prompt: 'Other Q', answer: 'Other answer' })
    vi.mocked(getNewestPendingKnowledgeBitsForReview).mockResolvedValue({ total: 1, items: [makeSource('one', [bit])] })
    vi.mocked(triageKnowledgeBitForReview).mockResolvedValue({ ok: true, droppedVariantIds: ['var-one'] })

    render(<KnowledgeBitRecentReview onApproved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show latest items' }))
    const row = await screen.findByRole('listitem')
    const approve = within(row).getByRole('button', { name: 'Approve' }) as HTMLButtonElement
    expect(approve.disabled).toBe(true)
    fireEvent.change(within(row).getByRole('combobox'), { target: { value: 'var-two' } })
    fireEvent.click(approve)
    await waitFor(() => expect(triageKnowledgeBitForReview).toHaveBeenCalledWith({ data: { bitId: 'one', keepVariantIds: ['var-two'] } }))
  })

})
