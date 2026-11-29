import Foundation
import Testing
@testable import PostAnkiMac

@MainActor
struct BookQuotesRunNowModelTests {
    final class FakeLauncher: BookQuotesLauncher, @unchecked Sendable {
        var availabilityValue = BookQuotesAvailability.available
        var startError: BookQuotesLauncherError?
        var running = false
        var result: BookQuotesLastResult?
        var startCalls = 0
        var onStart: (() -> Void)?

        func availability() async -> BookQuotesAvailability { availabilityValue }

        func start() async throws {
            startCalls += 1

            if let startError { throw startError }

            onStart?()
        }

        func isRunning() -> Bool { running }
        func lastResult() -> BookQuotesLastResult? { result }
    }

    func result(at time: String, error: String? = nil, failedSites: [String] = []) -> BookQuotesLastResult {
        BookQuotesLastResult(lastRunAt: time, filed: 4, alreadyPresent: 2, remainingUnfiled: 1, lastError: error, failedSites: failedSites)
    }

    func makeModel(_ launcher: FakeLauncher, refreshed: @escaping @MainActor () -> Void = {}) -> BookQuotesRunNowModel {
        BookQuotesRunNowModel(launcher: launcher, refreshHistory: { refreshed() }, pause: {}, startGraceTicks: 2)
    }

    @Test func shouldTellTheOwnerToInstallTheImporterAndStartNothingWhenItIsMissing() async {
        let launcher = FakeLauncher()

        launcher.startError = .notInstalled

        let model = makeModel(launcher)

        await model.press()

        #expect(model.state == .notInstalled)
        #expect(BookQuotesRunNowModel.notInstalledMessage.contains("scripts/book-quotes-agent"))
    }

    @Test func shouldGoBackToIdleWithAPlainMessageWhenTheJobCannotBeStarted() async {
        let launcher = FakeLauncher()

        launcher.startError = .couldNotStart

        let model = makeModel(launcher)

        await model.press()

        #expect(model.state == .failedToStart)
        #expect(model.canPress)
    }

    @Test func shouldShowRunningAtOnceAndBusyWhileTheStartIsPending() async {
        let launcher = FakeLauncher()
        let model = makeModel(launcher)
        var seenWhileStarting: BookQuotesRunNowModel.State?

        launcher.onStart = { seenWhileStarting = model.state }

        await model.press()

        #expect(seenWhileStarting == .starting)
        #expect(model.isBusy)
    }

    @Test func shouldKeepShowingRunningWhileTheRunningFileExistsAndNotStartASecondRun() async {
        let launcher = FakeLauncher()

        launcher.running = true

        let model = makeModel(launcher)

        await model.press()

        #expect(model.state == .running)
        #expect(launcher.startCalls == 0)
        #expect(!model.canPress)
    }

    @Test func shouldShowTheResultAndRefreshTheHistoryWhenTheRunEnds() async {
        let launcher = FakeLauncher()
        var refreshes = 0
        let model = makeModel(launcher) { refreshes += 1 }

        launcher.result = result(at: "old")
        launcher.onStart = { launcher.running = true }

        await model.press()

        launcher.running = false
        launcher.result = result(at: "new")

        let keepGoing = await model.tick()

        #expect(!keepGoing)
        #expect(model.state == .finished(message: "The import finished: 4 filed, 2 already there, 1 waiting.", isError: false))
        #expect(refreshes == 1)
    }

    @Test func shouldReportARunThatFinishedBeforeTheRunningFileWasSeen() async {
        let launcher = FakeLauncher()
        let model = makeModel(launcher)

        launcher.result = result(at: "old")
        launcher.onStart = { launcher.result = self.result(at: "new") }

        await model.press()

        _ = await model.tick()

        #expect(model.state == .finished(message: "The import finished: 4 filed, 2 already there, 1 waiting.", isError: false))
    }

    @Test func shouldShowTheImporterErrorWhenTheRunEndsWithOne() {
        let state = BookQuotesRunNowModel.summary(of: result(at: "t", error: "Site login failed"))

        #expect(state == .finished(message: "The import finished with a problem: Site login failed", isError: true))
    }

    @Test func shouldNameTheSitesThatCouldNotBeRead() {
        let state = BookQuotesRunNowModel.summary(of: result(at: "t", failedSites: ["litres"]))

        #expect(state == .finished(message: "The import finished, but litres could not be read. 4 filed.", isError: true))
    }

    @Test func shouldRollBackToAStartFailureWhenTheJobNeverBegins() async {
        let launcher = FakeLauncher()
        let model = makeModel(launcher)

        launcher.result = result(at: "old")

        await model.press()

        #expect(await model.tick())
        #expect(!(await model.tick()))
        #expect(model.state == .failedToStart)
    }

    @Test func shouldShowTheSandboxMessageAndDisableTheButtonInTheSandboxedBuild() async {
        let launcher = FakeLauncher()

        launcher.availabilityValue = .sandboxed

        let model = makeModel(launcher)

        await model.prepare()

        #expect(model.state == .unavailable)
        #expect(!model.canPress)
    }

    @Test func shouldPickUpARunAlreadyInProgressWhenTheScreenOpens() async {
        let launcher = FakeLauncher()

        launcher.running = true

        let model = makeModel(launcher)

        await model.prepare()
        model.stopWatching()

        #expect(model.state == .running)
    }

    @Test func shouldRestartWatchingAndSettleWhenTheScreenComesBackWhileRunning() async {
        let launcher = FakeLauncher()

        launcher.running = true

        let model = makeModel(launcher)

        await model.prepare()
        model.stopWatching()

        #expect(!model.isWatching)

        launcher.running = false
        launcher.result = result(at: "new")

        await model.prepare()

        #expect(model.isWatching)

        _ = await model.tick()

        #expect(model.state == .finished(message: "The import finished: 4 filed, 2 already there, 1 waiting.", isError: false))
    }

    @Test func shouldNotReportAStartFailureWhenAFinishedRunIsNewerThanThePress() async {
        let launcher = FakeLauncher()
        let pressTime = ISO8601DateFormatter().date(from: "2026-11-29T08:00:00Z") ?? Date()
        let model = BookQuotesRunNowModel(launcher: launcher, refreshHistory: {}, pause: {}, startGraceTicks: 1, now: { pressTime })

        launcher.result = result(at: "2026-11-29T08:00:05Z")

        await model.press()

        #expect(!(await model.tick()))
        #expect(model.state != .failedToStart)
        #expect(model.state == .finished(message: "The import finished: 4 filed, 2 already there, 1 waiting.", isError: false))
    }
}
