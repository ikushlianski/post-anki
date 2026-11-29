import Foundation

enum BookQuotesAvailability: Equatable {
    case available
    case notInstalled
    case sandboxed
}

struct BookQuotesLastResult: Equatable {
    var lastRunAt: String
    var filed: Int
    var alreadyPresent: Int
    var remainingUnfiled: Int
    var lastError: String?
    var failedSites: [String]
}

enum BookQuotesLauncherError: Error, Equatable {
    case notInstalled
    case couldNotStart
}

protocol BookQuotesLauncher: Sendable {
    func availability() async -> BookQuotesAvailability
    func start() async throws
    func isRunning() -> Bool
    func lastResult() -> BookQuotesLastResult?
}
