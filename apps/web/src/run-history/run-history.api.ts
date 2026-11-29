import { createServerFn } from '@tanstack/react-start'

import type { ListImportRunsResponse } from '@post-anki/shared'
import { request } from '../curriculum/api-client'

export const listImportRuns = createServerFn({ method: 'GET' }).handler(
  (): Promise<ListImportRunsResponse> => request<ListImportRunsResponse>('/import-runs'),
)
