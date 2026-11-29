import Foundation
import PostAnkiAPI

@Observable
@MainActor
final class RunHistoryModel {
    typealias Loader = () async throws -> [ImportRun]

    static let failureMessage = "Couldn't load the import runs. Try again later."
    static let emptyMessage = "No import runs yet. They show up here after the Mac app runs the import."

    var runs: [ImportRun]
    var hasLoaded: Bool
    var errorMessage: String?
    var openRunId: String?

    private let loader: Loader
    private let cache: RunHistoryCache
    private var isLoading = false

    init(
        loader: @escaping Loader = { try await APIClient.importRuns() },
        cache: RunHistoryCache = RunHistoryCache()
    ) {
        self.loader = loader
        self.cache = cache

        let cached = cache.read()

        runs = cached ?? []
        hasLoaded = cached != nil
    }

    var showsEmptyState: Bool { hasLoaded && runs.isEmpty && errorMessage == nil }

    func toggle(_ run: ImportRun) {
        openRunId = openRunId == run.id ? nil : run.id
    }

    func load() async {
        guard !isLoading else { return }

        isLoading = true
        defer { isLoading = false }

        do {
            let loaded = try await loader()

            runs = loaded
            hasLoaded = true
            errorMessage = nil
            cache.write(loaded)
        } catch is CancellationError {
            return
        } catch {
            errorMessage = Self.failureMessage
        }
    }
}
