// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { StoredImportRun } from '@post-anki/shared'
import { RunHistorySection } from './run-history-section'

afterEach(cleanup)

const run: StoredImportRun = {
  runId: '11111111-1111-4111-8111-111111111111',
  trigger: 'button',
  startedAt: '2026-11-28T07:30:00.000Z',
  endedAt: '2026-11-28T07:32:00.000Z',
  outcome: 'partial',
  sites: [
    { site: 'yandex-books', ok: true, fetched: 12, error: null },
    { site: 'litres', ok: false, fetched: 0, error: 'Site timed out' },
  ],
  filed: 9,
  alreadyPresent: 3,
  skipped: 1,
  failed: 2,
  remainingUnfiled: 4,
  warnings: ['One book had no title'],
  errorText: 'LitRes login expired',
  importer: 'book-quotes',
  postedAt: '2026-11-28T07:33:00.000Z',
}

const older: StoredImportRun = { ...run, runId: '22222222-2222-4222-8222-222222222222', outcome: 'success', errorText: null, warnings: [] }

describe('RunHistorySection', () => {
  it('should list runs in the order the server returns them, newest first, with their outcome', async () => {
    render(<RunHistorySection onList={vi.fn().mockResolvedValue({ runs: [run, older] })} />)

    await screen.findByTestId(`run-history-${run.runId}`)

    const ids = screen.getAllByTestId(/^run-history-[0-9a-f-]{36}$/).map((item) => item.dataset.testid)

    expect(ids).toEqual([`run-history-${run.runId}`, `run-history-${older.runId}`])
    expect(screen.getByTestId(`run-history-outcome-${run.runId}`).textContent).toBe('Partly worked')
    expect(screen.getByTestId(`run-history-outcome-${older.runId}`).textContent).toBe('Succeeded')
  })

  it('should show sites, counts, warnings and error text only after a run is opened', async () => {
    render(<RunHistorySection onList={vi.fn().mockResolvedValue({ runs: [run] })} />)

    fireEvent.click(await screen.findByTestId(`run-history-toggle-${run.runId}`))

    expect(screen.getByTestId('run-history-site-litres').textContent).toContain('Site timed out')
    expect(screen.getByTestId('run-history-warnings').textContent).toContain('One book had no title')
    expect(screen.getByTestId('run-history-error-text').textContent).toBe('LitRes login expired')
    expect(screen.getByTestId(`run-history-details-${run.runId}`).textContent).toContain('Filed 9')

    fireEvent.click(screen.getByTestId(`run-history-toggle-${run.runId}`))

    expect(screen.queryByTestId(`run-history-details-${run.runId}`)).toBeNull()
  })

  it('should say there are no runs yet when the history is empty', async () => {
    render(<RunHistorySection onList={vi.fn().mockResolvedValue({ runs: [] })} />)

    expect(await screen.findByTestId('run-history-empty')).toBeTruthy()
  })

  it('should say in plain words that the runs could not be loaded when the request fails', async () => {
    render(<RunHistorySection onList={vi.fn().mockRejectedValue(new Error('boom'))} />)

    expect((await screen.findByTestId('run-history-error')).textContent).toContain("Couldn't load")
    expect(screen.queryByTestId('run-history-empty')).toBeNull()
  })

  it('should tell the owner that import runs start from the Mac and offer no run button', async () => {
    render(<RunHistorySection onList={vi.fn().mockResolvedValue({ runs: [] })} />)

    await screen.findByTestId('run-history-empty')

    expect(screen.getByTestId('run-history-section').textContent).toContain('start from the Mac app')
    expect(screen.queryByRole('button')).toBeNull()
  })
})
