import { SECONDARY_BUTTON_CLASS } from './knowledge-bit-review-classes'

const acceptClass = 'inline-flex min-h-11 items-center justify-center rounded-md bg-green-700 px-4 py-2 text-sm font-semibold text-white hover:bg-green-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-green-700 disabled:opacity-50 sm:min-h-8'

export function KnowledgeBitSkipTriage({
  subjectName,
  disabled,
  isConfirming,
  onRequest,
  onConfirm,
  onCancel,
}: {
  subjectName: string
  disabled: boolean
  isConfirming: boolean
  onRequest: () => void
  onConfirm: () => void
  onCancel: () => void
}) {
  if (!isConfirming) {
    return (
      <button type="button" className={acceptClass} disabled={disabled} onClick={onRequest}>
        Skip Triage and Accept
      </button>
    )
  }

  return (
    <div className="space-y-2">
      <p className="text-sm text-neutral-700">
        Accept all ready cards in {subjectName}? Cards outside the displayed list are included. Cards that still need a question or a manual choice stay pending.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={acceptClass} disabled={disabled} onClick={onConfirm}>Accept ready cards</button>
        <button type="button" className={SECONDARY_BUTTON_CLASS} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  )
}
