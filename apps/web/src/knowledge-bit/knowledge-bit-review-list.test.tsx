import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { KnowledgeBitReviewList } from './knowledge-bit-review-list'
import { makeBit, makeSource } from './knowledge-bit-review-panel.test-helpers'

describe('review list by subject', () => {
  it('shows each question, answer and example and approves only the selected subject', () => {
    const approve = vi.fn().mockResolvedValue(undefined)
    const bit = { ...makeBit('one'), background: 'An example' }
    const sources = [
      { ...makeSource('source-one', [bit]), subjectId: 'one', subjectName: 'Biology' },
      { ...makeSource('source-two', [makeBit('two')]), subjectId: 'two', subjectName: 'History' },
    ]

    render(<KnowledgeBitReviewList sources={sources} approve={approve} message={null} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Review by subject' }), { target: { value: 'one' } })

    const section = screen.getByRole('region', { name: 'Review by subject' })
    expect(within(section).getByText(/Q one/)).toBeTruthy()
    expect(within(section).getByText(/A one/)).toBeTruthy()
    expect(within(section).getByText(/An example/)).toBeTruthy()
    expect(within(section).queryByText('Q two')).toBeNull()
    fireEvent.click(within(section).getByRole('button', { name: 'Approve displayed ready (1)' }))
    fireEvent.click(within(section).getByRole('button', { name: 'Confirm approval' }))
    expect(approve).toHaveBeenCalledWith(['one'])
  })
})
