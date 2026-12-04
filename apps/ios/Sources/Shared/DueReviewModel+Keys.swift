import PostAnkiAPI

extension DueReviewModel {
    @discardableResult
    func handleConfirmKey(_ revealedGrade: ReviewGrade = .good) -> Bool {
        guard current != nil, !isGrading else { return false }

        if isRevealed {
            Task { await grade(revealedGrade) }
        } else {
            reveal()
        }

        return true
    }
}
