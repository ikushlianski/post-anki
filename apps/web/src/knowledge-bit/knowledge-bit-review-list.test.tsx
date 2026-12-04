import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { KnowledgeBitReviewList } from './knowledge-bit-review-list'
import { makeBit, makeSource } from './knowledge-bit-review-panel.test-helpers'
import { approvePendingSubjectForReview, getPendingKnowledgeBitsInSubjectForReview } from './knowledge-bit-review.api'

vi.mock('./knowledge-bit-review.api', () => ({
  approvePendingSubjectForReview: vi.fn(),
  getPendingKnowledgeBitsInSubjectForReview: vi.fn(),
}))

const subjects = [
  { subjectId: 'biology', path: 'Science / Biology' },
  { subjectId: 'history', path: 'History' },
]
const biology = makeSource('biology-source', [{ ...makeBit('one'), background: 'An example' }])

function selectBiology() {
  fireEvent.change(screen.getByRole('combobox', { name: 'Review by subject' }), { target: { value: 'biology' } })
}

describe('review list by subject', () => {
  beforeEach(() => vi.resetAllMocks())

  it('should confirm the selected subject and send one approval for its whole list', async () => {
    const approved = { approved: ['one', 'beyond-the-page'], skipped: [] }
    vi.mocked(getPendingKnowledgeBitsInSubjectForReview).mockResolvedValue({ items: [biology], total: 201 })
    vi.mocked(approvePendingSubjectForReview).mockResolvedValue(approved)
    const onApproved = vi.fn()
    render(<KnowledgeBitReviewList subjects={subjects} onApproved={onApproved} />)

    expect(screen.queryByRole('button', { name: 'Skip Triage and Accept' })).toBeNull()
    selectBiology()
    const skip = await screen.findByRole('button', { name: 'Skip Triage and Accept' })
    const section = screen.getByRole('region', { name: 'Review by subject' })
    expect(getPendingKnowledgeBitsInSubjectForReview).toHaveBeenCalledWith({ data: { subjectId: 'biology' } })
    expect(within(section).getByText(/Q one/)).toBeTruthy()
    expect(within(section).getByText(/A one/)).toBeTruthy()
    expect(within(section).getByText(/An example/)).toBeTruthy()
    expect(within(section).getByText('Showing 1 of 201 pending items.')).toBeTruthy()

    fireEvent.click(skip)
    expect(within(section).getByText(/Accept all ready cards in Science \/ Biology\?/)).toBeTruthy()
    expect(approvePendingSubjectForReview).not.toHaveBeenCalled()
    fireEvent.click(within(section).getByRole('button', { name: 'Cancel' }))
    expect(approvePendingSubjectForReview).not.toHaveBeenCalled()

    fireEvent.click(within(section).getByRole('button', { name: 'Skip Triage and Accept' }))
    fireEvent.click(within(section).getByRole('button', { name: 'Accept ready cards' }))

    await waitFor(() => expect(onApproved).toHaveBeenCalledWith(approved))
    expect(approvePendingSubjectForReview).toHaveBeenCalledExactlyOnceWith({ data: { subjectId: 'biology' } })
    expect(within(section).queryByRole('button', { name: 'Skip Triage and Accept' })).toBeNull()
  })

  it('should keep the subject list when approval fails', async () => {
    vi.mocked(getPendingKnowledgeBitsInSubjectForReview).mockResolvedValue({ items: [biology], total: 1 })
    vi.mocked(approvePendingSubjectForReview).mockRejectedValue(new Error('offline'))
    const onApproved = vi.fn()
    render(<KnowledgeBitReviewList subjects={subjects} onApproved={onApproved} />)

    selectBiology()
    fireEvent.click(await screen.findByRole('button', { name: 'Skip Triage and Accept' }))
    fireEvent.click(screen.getByRole('button', { name: 'Accept ready cards' }))

    expect(await screen.findByText("Couldn't accept cards in this subject. Try again.")).toBeTruthy()
    expect(screen.getByText(/Q one/)).toBeTruthy()
    expect(onApproved).not.toHaveBeenCalled()
  })
})
