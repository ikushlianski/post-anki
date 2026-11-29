import Foundation
import Testing
@testable import PostAnkiMac

struct BookQuotesLiveLauncherTests {
    final class Calls: @unchecked Sendable {
        var list: [[String]] = []
    }

    func makeHome(installed: Bool) throws -> URL {
        let home = FileManager.default.temporaryDirectory.appendingPathComponent("bq-\(UUID().uuidString)")
        let agents = home.appendingPathComponent("Library/LaunchAgents")

        try FileManager.default.createDirectory(at: agents, withIntermediateDirectories: true)

        if installed {
            try Data().write(to: agents.appendingPathComponent("com.postanki.book-quotes.plist"))
        }

        return home
    }

    func launcher(home: URL, calls: Calls, kickstartStatus: Int32 = 0, printStatus: Int32 = 0, sandboxed: Bool = false) -> BookQuotesLiveLauncher {
        BookQuotesLiveLauncher(home: home, uid: 501, isSandboxed: sandboxed) { executable, arguments in
            calls.list.append([executable] + arguments)

            return arguments.first == "kickstart" ? kickstartStatus : printStatus
        }
    }

    @Test func shouldReportNotInstalledWhenThePlistIsMissingWithoutAskingLaunchd() async throws {
        let calls = Calls()
        let result = await launcher(home: try makeHome(installed: false), calls: calls).availability()

        #expect(result == .notInstalled)
        #expect(calls.list.isEmpty)
    }

    @Test func shouldReportNotInstalledWhenLaunchdDoesNotKnowTheJob() async throws {
        let result = await launcher(home: try makeHome(installed: true), calls: Calls(), printStatus: 113).availability()

        #expect(result == .notInstalled)
    }

    @Test func shouldReportSandboxedBeforeTouchingAnything() async throws {
        let calls = Calls()
        let result = await launcher(home: try makeHome(installed: true), calls: calls, sandboxed: true).availability()

        #expect(result == .sandboxed)
        #expect(calls.list.isEmpty)
    }

    @Test func shouldWriteTheMarkerAndKickstartTheUserDomainJobByAbsolutePath() async throws {
        let calls = Calls()
        let live = launcher(home: try makeHome(installed: true), calls: calls)

        try await live.start()

        #expect(FileManager.default.fileExists(atPath: live.markerURL.path))
        #expect(calls.list.last == ["/bin/launchctl", "kickstart", "gui/501/com.postanki.book-quotes"])
    }

    @Test func shouldRemoveTheMarkerWhenKickstartFailsSoTheNextDailyRunIsNotMislabeled() async throws {
        let live = launcher(home: try makeHome(installed: true), calls: Calls(), kickstartStatus: 1)

        await #expect(throws: BookQuotesLauncherError.couldNotStart) { try await live.start() }

        #expect(!FileManager.default.fileExists(atPath: live.markerURL.path))
    }

    @Test func shouldNotWriteAMarkerWhenTheImporterIsNotInstalled() async throws {
        let live = launcher(home: try makeHome(installed: false), calls: Calls())

        await #expect(throws: BookQuotesLauncherError.notInstalled) { try await live.start() }

        #expect(!FileManager.default.fileExists(atPath: live.markerURL.path))
    }

    @Test func shouldReadTheLastResultFromTheStatusFile() throws {
        let live = launcher(home: try makeHome(installed: true), calls: Calls())
        let json = #"{"lastRunAt":"2026-11-29T07:30:00Z","sites":{"litres":{"ok":false,"fetched":0,"error":"x"},"yandex":{"ok":true,"fetched":3,"error":null}},"filed":3,"alreadyPresent":1,"remainingUnfiled":0,"warnings":[],"lastError":null}"#

        try FileManager.default.createDirectory(at: live.supportDirectory, withIntermediateDirectories: true)
        try Data(json.utf8).write(to: live.stateURL)

        let result = try #require(live.lastResult())

        #expect(result.filed == 3)
        #expect(result.failedSites == ["litres"])
        #expect(result.lastError == nil)
    }

    @Test func shouldTreatTheRunningFileAsRunning() throws {
        let live = launcher(home: try makeHome(installed: true), calls: Calls())

        #expect(!live.isRunning())

        try FileManager.default.createDirectory(at: live.supportDirectory, withIntermediateDirectories: true)
        try Data(#"{"pid":\#(getpid())}"#.utf8).write(to: live.runningURL)

        #expect(live.isRunning())
    }

    @Test func shouldNotTreatARunningFileOfADeadProcessAsRunning() throws {
        let live = launcher(home: try makeHome(installed: true), calls: Calls())

        try FileManager.default.createDirectory(at: live.supportDirectory, withIntermediateDirectories: true)
        try Data(#"{"pid":2147483646}"#.utf8).write(to: live.runningURL)

        #expect(!live.isRunning())
    }

    @Test func shouldNotTreatARunningFileOlderThanSixHoursAsRunning() throws {
        let live = launcher(home: try makeHome(installed: true), calls: Calls())

        try FileManager.default.createDirectory(at: live.supportDirectory, withIntermediateDirectories: true)
        try Data(#"{"pid":\#(getpid())}"#.utf8).write(to: live.runningURL)
        try FileManager.default.setAttributes([.modificationDate: Date().addingTimeInterval(-7 * 3600)], ofItemAtPath: live.runningURL.path)

        #expect(!live.isRunning())
    }
}
