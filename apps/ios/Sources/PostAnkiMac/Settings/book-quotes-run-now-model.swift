import Foundation

@Observable
@MainActor
final class BookQuotesRunNowModel {
    enum State: Equatable {
        case idle
        case starting
        case running
        case notInstalled
        case unavailable
        case finished(message: String, isError: Bool)
        case failedToStart
    }

    static let notInstalledMessage = "The book quotes importer is not installed on this Mac. Install it first: see scripts/book-quotes-agent/README.md."
    static let unavailableMessage = "Run import now is not available in this build because the app is sandboxed. Use the standard Mac build."
    static let failedToStartMessage = "The import could not be started. Nothing was changed. Try again, or run scripts/book-quotes-agent/install.sh check."

    var state: State = .idle

    private let launcher: BookQuotesLauncher
    private let refreshHistory: @MainActor () async -> Void
    private let pause: @Sendable () async -> Void
    private let startGraceTicks: Int
    private var watchTask: Task<Void, Never>?
    private var baselineRunAt: String?
    private var sawRunning = false
    private var waitedTicks = 0

    init(
        launcher: BookQuotesLauncher,
        refreshHistory: @escaping @MainActor () async -> Void,
        pause: @escaping @Sendable () async -> Void = { try? await Task.sleep(for: .seconds(2)) },
        startGraceTicks: Int = 3
    ) {
        self.launcher = launcher
        self.refreshHistory = refreshHistory
        self.pause = pause
        self.startGraceTicks = startGraceTicks
    }

    var isBusy: Bool { state == .starting || state == .running }
    var canPress: Bool { !isBusy && state != .unavailable }

    func prepare() async {
        guard !isBusy else { return }

        if await launcher.availability() == .sandboxed {
            state = .unavailable
        } else if launcher.isRunning() {
            sawRunning = true
            state = .running
            beginWatching()
        }
    }

    func stopWatching() {
        watchTask?.cancel()
        watchTask = nil
    }

    func press() async {
        guard canPress else { return }

        state = .starting

        if launcher.isRunning() {
            sawRunning = true
            state = .running
            beginWatching()

            return
        }

        baselineRunAt = launcher.lastResult()?.lastRunAt
        sawRunning = false
        waitedTicks = 0

        do {
            try await launcher.start()
        } catch BookQuotesLauncherError.notInstalled {
            state = .notInstalled

            return
        } catch {
            state = .failedToStart

            return
        }

        beginWatching()
    }

    func tick() async -> Bool {
        guard isBusy else { return false }

        if launcher.isRunning() {
            sawRunning = true
            state = .running

            return true
        }

        if sawRunning || launcher.lastResult()?.lastRunAt != baselineRunAt {
            await finish()

            return false
        }

        waitedTicks += 1

        if waitedTicks >= startGraceTicks {
            state = .failedToStart

            return false
        }

        return true
    }

    private func beginWatching() {
        watchTask?.cancel()
        watchTask = Task { [weak self] in
            while let self, !Task.isCancelled {
                guard await self.tick() else { return }

                await self.pause()
            }
        }
    }

    private func finish() async {
        state = Self.summary(of: launcher.lastResult())

        await refreshHistory()
    }

    static func summary(of result: BookQuotesLastResult?) -> State {
        guard let result else {
            return .finished(message: "The import finished.", isError: false)
        }

        if let error = result.lastError {
            return .finished(message: "The import finished with a problem: \(error)", isError: true)
        }

        if !result.failedSites.isEmpty {
            let sites = result.failedSites.joined(separator: ", ")

            return .finished(message: "The import finished, but \(sites) could not be read. \(result.filed) filed.", isError: true)
        }

        return .finished(
            message: "The import finished: \(result.filed) filed, \(result.alreadyPresent) already there, \(result.remainingUnfiled) waiting.",
            isError: false
        )
    }
}
