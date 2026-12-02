import { useEffect, useRef, useState } from 'react'
import { Link, useRouter } from '@tanstack/react-router'
import { useMutation, useQuery } from '@tanstack/react-query'

import type { SocraticDegree, SocraticNextTopic, SocraticSessionSummary } from '@post-anki/shared'

import {
  answerSocraticSession,
  completeSocraticSession,
  startSocraticSession,
} from './socratic.api'
import { CalibrationRequired } from './socratic-calibration-required'
import { DegreeBadge, SocraticSummary } from './socratic-summary'
import { ItemFeedbackButtons } from '../feedback/item-feedback-buttons'
import { CaptureQuestionButton } from '../open-questions/capture-question-button'

interface ChatMessage {
  id: string
  role: 'mentor' | 'learner'
  text: string
  turnId?: string
  degree?: SocraticDegree | null
}

class TutorUnavailableError extends Error {}

export function SocraticChat({
  topicId,
  curriculumId,
}: {
  topicId: string
  curriculumId: string
}) {
  const router = useRouter()
  const { data: startResult, isLoading } = useQuery({
    queryKey: ['socratic-session', topicId],
    queryFn: () => startSocraticSession({ data: { topicId } }),
  })

  const session = startResult?.ok ? startResult.session : undefined

  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [answer, setAnswer] = useState('')
  const [turnId, setTurnId] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)
  const [nextTopic, setNextTopic] = useState<SocraticNextTopic | null>(null)
  const [summary, setSummary] = useState<SocraticSessionSummary | null>(null)
  const pendingMessageId = useRef<string | null>(null)
  const seededSessionId = useRef<string | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (session && seededSessionId.current !== session.id) {
      seededSessionId.current = session.id
      setMessages([])
      setAnswer('')
      setCompleted(false)
      setNextTopic(null)
      setSummary(null)

      if (session.current) {
        setTurnId(session.current.id)
        setMessages([
          {
            id: session.current.id,
            role: 'mentor',
            text: session.current.prompt,
            turnId: session.current.id,
          },
        ])
      } else if (session.status === 'completed') {
        setCompleted(true)
      }
    }
  }, [session])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages])

  const mutation = useMutation({
    mutationFn: async (vars: { turnId: string; answer: string }) => {
      const outcome = await answerSocraticSession({
        data: { sessionId: session!.id, turnId: vars.turnId, answer: vars.answer },
      })

      if (outcome.ok) {
        return outcome.result
      }

      throw outcome.code === 'tutor_unavailable'
        ? new TutorUnavailableError('tutor_unavailable')
        : new Error(outcome.code)
    },
    onSuccess: (result, vars) => {
      setMessages((prev) => [
        ...prev,
        {
          id: `${vars.turnId}-feedback`,
          role: 'mentor',
          text: result.feedback,
          degree: result.degree,
        },
      ])
      setNextTopic(result.nextTopic ?? null)

      if (result.next && result.next.id !== vars.turnId) {
        setTurnId(result.next.id)
        setMessages((prev) => [
          ...prev,
          {
            id: result.next!.id,
            role: 'mentor',
            text: result.next!.prompt,
            turnId: result.next!.id,
          },
        ])
      } else if (!result.next) {
        setTurnId(null)

        if (result.status === 'completed') {
          setCompleted(true)
        }
      }

      if (result.covered) {
        void router.invalidate()
      }
    },
    onError: (_error, vars) => {
      setMessages((prev) => prev.filter((message) => message.id !== pendingMessageId.current))
      setAnswer((current) => (current.length === 0 ? vars.answer : current))
    },
  })

  const finishMutation = useMutation({
    mutationFn: () => completeSocraticSession({ data: { sessionId: session!.id } }),
    onSuccess: (result) => {
      if (result?.summary) {
        setSummary(result.summary)
        setCompleted(true)
        setTurnId(null)
      }
    },
  })

  function send() {
    if (!turnId || answer.trim().length === 0 || mutation.isPending) {
      return
    }

    const messageId = `${turnId}-answer-${Date.now()}`

    pendingMessageId.current = messageId
    setMessages((prev) => [...prev, { id: messageId, role: 'learner', text: answer }])
    mutation.mutate({ turnId, answer })
    setAnswer('')
  }

  if (isLoading) {
    return (
      <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-4">
        <p role="status" className="text-sm text-neutral-400">The mentor is preparing a question…</p>
      </div>
    )
  }

  if (startResult && !startResult.ok && startResult.code === 'calibration_required') {
    return <CalibrationRequired curriculumId={curriculumId} />
  }

  if (!session) {
    return (
      <div className="mt-3 rounded-md border border-neutral-200 bg-neutral-50 p-4">
        <p className="text-sm text-neutral-500">
          Couldn’t start the mentor session right now. Try reloading.
        </p>
      </div>
    )
  }

  return (
    <div
      className="mt-3 flex flex-col rounded-md border border-neutral-200 bg-neutral-50"
      data-testid="socratic-chat"
    >
      <div
        ref={scrollRef}
        className="max-h-96 space-y-2 overflow-y-auto p-4"
        data-testid="socratic-messages"
      >
        {messages.map((message) => (
          <div key={message.id} className={message.role === 'mentor' ? 'mr-auto max-w-[85%]' : 'ml-auto max-w-[85%]'}>
            <div
              data-testid={`socratic-message-${message.role}`}
              className={
                message.role === 'mentor'
                  ? 'rounded-lg rounded-bl-none bg-white px-3 py-2 text-sm text-neutral-800 shadow-sm'
                  : 'rounded-lg rounded-br-none bg-neutral-900 px-3 py-2 text-sm text-white'
              }
            >
              {message.text}
            </div>
            {message.degree ? <DegreeBadge degree={message.degree} /> : null}
            {message.turnId ? (
              <>
                <ItemFeedbackButtons itemType="socratic_turn" itemId={message.turnId} />
                <CaptureQuestionButton itemType="socratic_turn" itemId={message.turnId} />
              </>
            ) : null}
          </div>
        ))}

        {mutation.isPending ? (
          <div
            data-testid="socratic-typing-indicator"
            className="mr-auto flex max-w-[60%] items-center gap-1 rounded-lg rounded-bl-none bg-white px-3 py-2 text-sm text-neutral-400 shadow-sm"
          >
            <span className="animate-pulse">Thinking…</span>
          </div>
        ) : null}

        {mutation.isError ? (
          <p role="alert" data-testid="socratic-error" className="text-xs text-red-600">
            {mutation.error instanceof TutorUnavailableError
              ? 'The tutor couldn’t respond, try again'
              : 'Couldn’t send that answer. Your text is back in the box, try again.'}
          </p>
        ) : null}

        {finishMutation.isError || (finishMutation.isSuccess && !summary) ? (
          <p role="alert" data-testid="socratic-finish-error" className="text-xs text-red-600">
            Couldn’t finish the session, try again.
          </p>
        ) : null}

        {summary ? <SocraticSummary summary={summary} /> : null}

        {nextTopic ? (
          <Link
            to="/probe/$topicId"
            params={{ topicId: nextTopic.topicId }}
            search={{ mode: 'socratic', curriculumId }}
            className="inline-block text-sm font-medium text-neutral-900 underline"
            data-testid="socratic-next-topic"
          >
            Next topic: {nextTopic.title} →
          </Link>
        ) : null}

        {completed ? (
          <p
            className="text-center text-xs text-emerald-700"
            data-testid="socratic-complete"
          >
            Topic complete — {session.topicMaturity}%
          </p>
        ) : null}
      </div>

      {!completed ? (
        <div className="flex gap-2 border-t border-neutral-200 p-3">
          <input
            type="text"
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                send()
              }
            }}
            disabled={mutation.isPending || !turnId}
            placeholder="Your answer…"
            data-testid="socratic-input"
            className="flex-1 rounded-md border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-500 disabled:bg-neutral-100"
          />
          <button
            type="button"
            data-testid="socratic-send"
            disabled={mutation.isPending || !turnId || answer.trim().length === 0}
            onClick={send}
            className="rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Send
          </button>
        </div>
      ) : null}

      {!summary ? (
        <div className="flex justify-end border-t border-neutral-200 p-2">
          <button
            type="button"
            data-testid="socratic-finish"
            disabled={mutation.isPending || finishMutation.isPending}
            onClick={() => finishMutation.mutate()}
            className="rounded-md border border-neutral-300 px-3 py-1 text-xs font-medium text-neutral-700 disabled:opacity-50"
          >
            Finish
          </button>
        </div>
      ) : null}
    </div>
  )
}
