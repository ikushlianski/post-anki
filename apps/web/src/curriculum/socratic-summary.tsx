import type { SocraticDegree, SocraticSessionSummary } from '@post-anki/shared'

const DEGREE_BADGE: Record<SocraticDegree, { label: string; className: string }> = {
  correct: { label: 'On track', className: 'bg-emerald-100 text-emerald-800' },
  slightly_wrong: { label: 'Partly there', className: 'bg-amber-100 text-amber-800' },
  mostly_wrong: { label: 'Not yet', className: 'bg-red-100 text-red-800' },
}

export function DegreeBadge({ degree }: { degree: SocraticDegree }) {
  const badge = DEGREE_BADGE[degree]

  return (
    <span
      data-testid="socratic-degree-badge"
      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${badge.className}`}
    >
      {badge.label}
    </span>
  )
}

export function SocraticSummary({ summary }: { summary: SocraticSessionSummary }) {
  const missed = summary.missedConcepts ?? []
  const filed = summary.reviewFiledCount ?? 0

  return (
    <div
      data-testid="socratic-summary"
      className="space-y-2 rounded-md border border-neutral-200 bg-white p-3 text-sm text-neutral-800"
    >
      <p className="font-medium">{summary.topicTitle}</p>
      <div>
        <p className="text-xs font-medium text-neutral-500">Solid concepts</p>
        {summary.solidConcepts.length > 0 ? (
          <ul data-testid="socratic-summary-solid" className="list-disc pl-5">
            {summary.solidConcepts.map((concept) => (
              <li key={concept}>{concept}</li>
            ))}
          </ul>
        ) : (
          <p className="text-neutral-400">None yet</p>
        )}
      </div>
      {missed.length > 0 ? (
        <div>
          <p className="text-xs font-medium text-neutral-500">Missed concepts</p>
          <ul data-testid="socratic-summary-missed" className="list-disc pl-5">
            {missed.map((concept) => (
              <li key={concept}>{concept}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {filed > 0 ? (
        <p data-testid="socratic-summary-review" className="text-xs text-neutral-600">
          {filed} sent for review
        </p>
      ) : null}
    </div>
  )
}
