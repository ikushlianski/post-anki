import { useEffect, useState } from 'react'
import type { ListImportRunsResponse, StoredImportRun } from '@post-anki/shared'
import { RunHistoryDetails } from './run-history-details'
import { formatRunTime, OUTCOME_LABELS, TRIGGER_LABELS } from './run-history-format'

export function RunHistorySection({ onList }: { onList: () => Promise<ListImportRunsResponse> }) {
  const [runs, setRuns] = useState<StoredImportRun[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => {
    let active = true

    onList()
      .then((response) => {
        if (active) {
          setRuns(response.runs)
          setFailed(false)
        }
      })
      .catch(() => {
        if (active) setFailed(true)
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <section data-testid="run-history-section" className="mt-8">
      <h2 className="text-lg font-semibold tracking-tight">Book quotes import runs</h2>
      <p className="mt-1 text-sm text-neutral-500">Import runs start from the Mac app. This list is read-only.</p>

      {failed ? (
        <p role="alert" data-testid="run-history-error" className="mt-2 text-sm text-red-600">
          Couldn't load the import runs. Try again later.
        </p>
      ) : null}

      {runs && runs.length === 0 && !failed ? (
        <p data-testid="run-history-empty" className="mt-3 text-sm text-neutral-500">
          No import runs yet. They show up here after the Mac app runs the import.
        </p>
      ) : null}

      <ul data-testid="run-history-list" className="mt-3 space-y-2">
        {(runs ?? []).map((run) => {
          const open = openId === run.runId

          return (
            <li key={run.runId} data-testid={`run-history-${run.runId}`} className="rounded-md border border-neutral-200 p-3 text-sm">
              <button
                type="button"
                data-testid={`run-history-toggle-${run.runId}`}
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : run.runId)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 text-left sm:min-h-0"
              >
                <span className="font-medium">{formatRunTime(run.startedAt)}</span>
                <span data-testid={`run-history-outcome-${run.runId}`}>{OUTCOME_LABELS[run.outcome]}</span>
                <span className="text-xs text-neutral-500">
                  {TRIGGER_LABELS[run.trigger]} · {run.filed} filed, {run.failed} failed
                </span>
              </button>
              {open ? <RunHistoryDetails run={run} /> : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
