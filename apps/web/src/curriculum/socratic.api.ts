import { createServerFn } from '@tanstack/react-start'
import {
  answerSocraticInput,
  startSocraticSessionInput,
  type CompleteSocraticSessionResult,
} from '@post-anki/shared'
import { z } from 'zod'

import * as api from './api-client'
import type { AnswerSocraticOutcome, StartSocraticSessionResult } from './api-client'

const completeSocraticInput = z.object({ sessionId: z.string() })

export const startSocraticSession = createServerFn({ method: 'POST' })
  .inputValidator((data: unknown) => startSocraticSessionInput.parse(data))
  .handler(({ data }): Promise<StartSocraticSessionResult> => api.startSocraticSession(data))

export const answerSocraticSession = createServerFn({ method: 'POST' })
  .inputValidator((data: unknown) => answerSocraticInput.parse(data))
  .handler(({ data }): Promise<AnswerSocraticOutcome> => api.answerSocraticSession(data))

export const completeSocraticSession = createServerFn({ method: 'POST' })
  .inputValidator((data: unknown) => completeSocraticInput.parse(data))
  .handler(
    ({ data }): Promise<CompleteSocraticSessionResult | null> =>
      api.completeSocraticSession(data),
  )
