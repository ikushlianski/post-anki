import { createServerFn } from '@tanstack/react-start'
import { listKnowledgeSubjectSuggestions as fetchSuggestions } from '../curriculum/api-client'

export const listKnowledgeSubjectSuggestions = createServerFn({ method: 'GET' })
  .handler(() => fetchSuggestions())
