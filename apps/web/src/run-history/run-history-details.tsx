import type { StoredImportRun } from '@post-anki/shared'
import { formatRunTime, TRIGGER_LABELS } from './run-history-format'

export function RunHistoryDetails({ run }: { run: StoredImportRun }) {
  return (
    <div data-testid={`run-history-details-${run.runId}`} className="mt-2 space-y-2 text-xs">
      <p className="text-neutral-500">
        {TRIGGER_LABELS[run.trigger]} · {formatRunTime(run.startedAt)} to {formatRunTime(run.endedAt)}
      </p>
      <p>
        Filed {run.filed} · already there {run.alreadyPresent} · skipped {run.skipped} · failed {run.failed} · still
        waiting {run.remainingUnfiled}
      </p>
      <ul className="space-y-1">
        {run.sites.map((site) => (
          <li key={site.site} data-testid={`run-history-site-${site.site}`}>
            <span className="font-medium">{site.site}</span>: {site.ok ? 'worked' : 'did not work'}, {site.fetched} fetched
            {site.error ? <span className="block text-red-600">{site.error}</span> : null}
          </li>
        ))}
      </ul>
      {run.warnings.length > 0 ? (
        <ul data-testid="run-history-warnings" className="list-disc space-y-1 pl-4 text-amber-700">
          {run.warnings.map((warning, index) => (
            <li key={index}>{warning}</li>
          ))}
        </ul>
      ) : null}
      {run.errorText ? (
        <p data-testid="run-history-error-text" className="text-red-600">
          {run.errorText}
        </p>
      ) : null}
    </div>
  )
}
