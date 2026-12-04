import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { KnowledgeBitRecentReview } from './knowledge-bit-recent-review'
import { makeBit, makeSource } from './knowledge-bit-review-panel.test-helpers'

vi.mock('./knowledge-bit-review.api', () => ({
  getNewestPendingKnowledgeBitsForReview: vi.fn(),
  approveKnowledgeBitForReview: vi.fn(),
  rejectKnowledgeBitForReview: vi.fn(),
  triageKnowledgeBitForReview: vi.fn(),
}))

import { approveKnowledgeBitForReview, getNewestPendingKnowledgeBitsForReview, rejectKnowledgeBitForReview, triageKnowledgeBitForReview } from './knowledge-bit-review.api'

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
  it('should keep bulk approval out of the latest-items list', async () => {
    vi.mocked(getNewestPendingKnowledgeBitsForReview).mockResolvedValue({ total: 201, items: [makeSource('one', [makeBit('one')])] })

    render(<KnowledgeBitRecentReview onApproved={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Show latest items' }))
    await screen.findByRole('listitem')

    expect(screen.queryByRole('button', { name: /all pending|displayed ready|skip triage/i })).toBeNull()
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
