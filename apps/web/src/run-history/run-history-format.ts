import type { StoredImportRun } from '@post-anki/shared'

export const OUTCOME_LABELS: Record<StoredImportRun['outcome'], string> = {
  success: 'Succeeded',
  partial: 'Partly worked',
  failed: 'Failed',
}

export const TRIGGER_LABELS: Record<StoredImportRun['trigger'], string> = {
  daily: 'Daily schedule',
  button: 'Started from the Mac',
}

export function formatRunTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}
