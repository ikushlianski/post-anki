import { Link } from '@tanstack/react-router'

export function CalibrationRequired({ curriculumId }: { curriculumId: string }) {
  return (
    <div
      className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-4"
      data-testid="socratic-calibration-required"
    >
      <p className="text-sm text-amber-900">
        Take this course’s calibration quiz first — it sets your starting depth for each topic
        before the mentor dialogue opens.
      </p>
      {curriculumId ? (
        <Link
          to="/curriculum/$curriculumId/assess"
          params={{ curriculumId }}
          className="mt-2 inline-block text-sm font-medium text-amber-900 underline"
          data-testid="socratic-calibration-required-link"
        >
          Take the calibration quiz
        </Link>
      ) : null}
    </div>
  )
}
