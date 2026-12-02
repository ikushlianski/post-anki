// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { SocraticChat } from './socratic-chat'
import {
  answerSocraticSession,
  completeSocraticSession,
  startSocraticSession,
} from './socratic.api'

vi.mock('./socratic.api', () => ({
  startSocraticSession: vi.fn(),
  answerSocraticSession: vi.fn(),
  completeSocraticSession: vi.fn(),
}))

vi.mock('../feedback/item-feedback-buttons', () => ({
  ItemFeedbackButtons: () => null,
}))

vi.mock('../open-questions/capture-question-button', () => ({
  CaptureQuestionButton: () => null,
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({
    to,
    params,
    children,
    'data-testid': testId,
    className,
  }: {
    to: string
    params: Record<string, string>
    children: ReactNode
    'data-testid': string
    className?: string
  }) => (
    <a href={to} data-testid={testId} data-params={JSON.stringify(params)} className={className}>
      {children}
    </a>
  ),
  useRouter: () => ({
    invalidate: vi.fn().mockResolvedValue(undefined),
  }),
}))

const mockedStartSocraticSession = vi.mocked(startSocraticSession)

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

function renderHarness(topicId: string, curriculumId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })

  return render(
    <QueryClientProvider client={queryClient}>
      <SocraticChat topicId={topicId} curriculumId={curriculumId} />
    </QueryClientProvider>,
  )
}

describe('SocraticChat', () => {
  it('links a blocked calibration screen to that course’s calibration quiz', async () => {
    mockedStartSocraticSession.mockResolvedValue({ ok: false, code: 'calibration_required' })

    renderHarness('topic-1', 'curr-1')

    const link = await waitFor(() =>
      screen.getByTestId('socratic-calibration-required-link'),
    )

    expect(link.getAttribute('href')).toBe('/curriculum/$curriculumId/assess')
    expect(JSON.parse(link.getAttribute('data-params') ?? '{}')).toEqual({
      curriculumId: 'curr-1',
    })
  })

  it('should show an error and put the answer back in the box when sending fails', async () => {
    mockedStartSocraticSession.mockResolvedValue({
      ok: true,
      session: {
        id: 'ss1',
        status: 'active',
        topicMaturity: 0,
        current: { id: 'turn-1', prompt: 'What is a cache?' },
      },
    } as never)
    vi.mocked(answerSocraticSession).mockRejectedValueOnce(new Error('network'))
    Element.prototype.scrollTo = vi.fn()

    renderHarness('topic-1', 'curr-1')

    const input = await screen.findByTestId('socratic-input')

    fireEvent.change(input, { target: { value: 'fast storage' } })
    fireEvent.click(screen.getByTestId('socratic-send'))

    expect(await screen.findByTestId('socratic-error')).toBeTruthy()
    expect((screen.getByTestId('socratic-input') as HTMLInputElement).value).toBe('fast storage')
    expect(screen.queryAllByTestId('socratic-message-learner')).toHaveLength(0)
  })

  it('should say the tutor could not respond and restore the text when the tutor is unavailable', async () => {
    seedActiveSession()
    vi.mocked(answerSocraticSession).mockResolvedValueOnce({
      ok: false,
      code: 'tutor_unavailable',
    })

    renderHarness('topic-1', 'curr-1')
    sendAnswer(await screen.findByTestId('socratic-input'), 'fast storage')

    const error = await screen.findByTestId('socratic-error')

    expect(error.textContent).toBe('The tutor couldn’t respond, try again')
    expect((screen.getByTestId('socratic-input') as HTMLInputElement).value).toBe('fast storage')
    expect(screen.queryAllByTestId('socratic-message-learner')).toHaveLength(0)
    expect(screen.queryByTestId('socratic-degree-badge')).toBeNull()
  })

  it.each([
    ['correct', 'On track'],
    ['slightly_wrong', 'Partly there'],
    ['mostly_wrong', 'Not yet'],
  ] as const)('should show %s tutor replies as "%s"', async (degree, label) => {
    seedActiveSession()
    vi.mocked(answerSocraticSession).mockResolvedValueOnce({
      ok: true,
      result: answerResult({ degree }),
    })

    renderHarness('topic-1', 'curr-1')
    sendAnswer(await screen.findByTestId('socratic-input'), 'fast storage')

    expect((await screen.findByTestId('socratic-degree-badge')).textContent).toBe(label)
  })

  it('should link to the next topic tutor only when a next topic is named', async () => {
    seedActiveSession()
    vi.mocked(answerSocraticSession).mockResolvedValueOnce({
      ok: true,
      result: answerResult({ nextTopic: { topicId: 'topic-2', title: 'Eviction' } }),
    })

    renderHarness('topic-1', 'curr-1')
    sendAnswer(await screen.findByTestId('socratic-input'), 'fast storage')

    const link = await screen.findByTestId('socratic-next-topic')

    expect(JSON.parse(link.getAttribute('data-params') ?? '{}')).toEqual({ topicId: 'topic-2' })
    expect(link.textContent).toContain('Eviction')
  })

  it('should show no next-topic link on the last topic of the course', async () => {
    seedActiveSession()
    vi.mocked(answerSocraticSession).mockResolvedValueOnce({
      ok: true,
      result: answerResult({ nextTopic: null }),
    })

    renderHarness('topic-1', 'curr-1')
    sendAnswer(await screen.findByTestId('socratic-input'), 'fast storage')
    await screen.findByTestId('socratic-degree-badge')

    expect(screen.queryByTestId('socratic-next-topic')).toBeNull()
  })

  it('should show solid concepts, missed concepts and the sent-for-review count on Finish', async () => {
    seedActiveSession()
    vi.mocked(completeSocraticSession).mockResolvedValueOnce({
      completed: true,
      summary: {
        topicTitle: 'Caching',
        depth: 'recall',
        solidConcepts: ['Cache hit'],
        mostRecentGap: null,
        gapsLoggedCount: 0,
        crossCuttingConcerns: [],
        exchangeCount: 3,
        topicMaturity: 40,
        missedConcepts: ['Eviction'],
        reviewFiledCount: 2,
      },
    } as never)

    renderHarness('topic-1', 'curr-1')
    await screen.findByTestId('socratic-input')
    fireEvent.click(screen.getByTestId('socratic-finish'))

    expect((await screen.findByTestId('socratic-summary-solid')).textContent).toContain('Cache hit')
    expect(screen.getByTestId('socratic-summary-missed').textContent).toContain('Eviction')
    expect(screen.getByTestId('socratic-summary-review').textContent).toBe('2 sent for review')
  })
})

function seedActiveSession() {
  vi.mocked(startSocraticSession).mockResolvedValue({
    ok: true,
    session: {
      id: 'ss1',
      status: 'active',
      topicMaturity: 0,
      current: { id: 'turn-1', prompt: 'What is a cache?' },
    },
  } as never)
  Element.prototype.scrollTo = vi.fn()
}

function sendAnswer(input: HTMLElement, text: string) {
  fireEvent.change(input, { target: { value: text } })
  fireEvent.click(screen.getByTestId('socratic-send'))
}

function answerResult(overrides: Record<string, unknown>) {
  return {
    action: 'advance',
    degree: 'correct',
    feedback: 'Good.',
    conceptLabel: 'Cache',
    covered: false,
    next: null,
    status: 'active',
    conceptsCovered: 1,
    conceptsTotal: 3,
    topicMaturity: 10,
    checkpointReached: false,
    checkpointSummary: null,
    ...overrides,
  } as never
}
