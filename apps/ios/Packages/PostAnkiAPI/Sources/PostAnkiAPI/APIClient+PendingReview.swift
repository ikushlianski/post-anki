import Foundation

extension APIClient {
    public static func listPendingReview(limit: Int? = nil, subjectId: String? = nil) async throws -> [PendingReviewSource] {
        try await request(encodedPath("/knowledge-bits/pending-review", query: pendingReviewQuery(limit: limit, subjectId: subjectId)))
    }

    public static func listPendingReviewWithAttention(limit: Int? = nil, subjectId: String? = nil) async throws -> [PendingReviewSource] {
        let query = [URLQueryItem(name: "attention", value: "1")] + pendingReviewQuery(limit: limit, subjectId: subjectId)

        return try await request(encodedPath("/knowledge-bits/pending-review", query: query))
    }

    private static func pendingReviewQuery(limit: Int?, subjectId: String?) -> [URLQueryItem] {
        var query: [URLQueryItem] = []

        if let limit { query.append(URLQueryItem(name: "limit", value: String(limit))) }

        if let subjectId { query.append(URLQueryItem(name: "subjectId", value: subjectId)) }

        return query
    }

    public static func approveKnowledgeBit(id: String) async throws {
        let _: EmptyResponse = try await request("/knowledge-bits/\(encodedSegment(id))/approve", method: "POST")
    }

    @discardableResult
    public static func triageKnowledgeBit(id: String, keepVariantIds: [String]) async throws -> [String] {
        let response: PendingReviewTriageResponse = try await request(
            "/knowledge-bits/\(encodedSegment(id))/triage",
            method: "POST",
            body: PendingReviewTriageInput(keepVariantIds: keepVariantIds)
        )

        return response.droppedVariantIds
    }

    public static func undoTriageKnowledgeBit(id: String, restoreVariantIds: [String]) async throws {
        let _: EmptyResponse = try await request(
            "/knowledge-bits/\(encodedSegment(id))/triage/undo",
            method: "POST",
            body: PendingReviewTriageUndoInput(restoreVariantIds: restoreVariantIds)
        )
    }

    public static func rejectKnowledgeBit(id: String) async throws -> String? {
        let result: RejectKnowledgeBitResult = try await request("/knowledge-bits/\(encodedSegment(id))/reject", method: "POST")

        return result.feedbackId
    }

    public static func approveKnowledgeBits(ids: [String]) async throws -> PendingReviewBulkApprovalResult {
        try await request(
            "/knowledge-bits/approvals",
            method: "POST",
            body: PendingReviewBulkApprovalInput(knowledgeBitIds: ids)
        )
    }

    public static func approvePendingKnowledgeBits(subjectId: String) async throws -> PendingReviewBulkApprovalResult {
        try await request(
            "/knowledge-bits/approvals",
            method: "POST",
            body: ["subjectId": subjectId]
        )
    }

    public static func restoreKnowledgeBit(id: String) async throws {
        let _: EmptyResponse = try await request("/knowledge-bits/\(encodedSegment(id))/restore", method: "POST")
    }

    public static func pendingReviewCount() async throws -> Int {
        try await pendingReviewCounts().count
    }

    public static func pendingReviewCounts() async throws -> PendingReviewCountResponse {
        try await request("/knowledge-bits/pending-review/count")
    }
}
