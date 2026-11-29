import Foundation
import PostAnkiAPI
import Testing

extension SmokeTests {
    @MainActor
    @Suite("Run history model")
    struct RunHistoryModelSmokeTests {
        struct Boom: Error {}

        func freshCache() -> RunHistoryCache {
            let defaults = UserDefaults(suiteName: "run-history-\(UUID().uuidString)")!

            return RunHistoryCache(defaults: defaults)
        }

        func run(_ id: String, outcome: String = "success") -> ImportRun {
            ImportRun(runId: id, trigger: "daily", startedAt: "2026-11-29T07:30:00Z", endedAt: "2026-11-29T07:31:00Z", outcome: outcome)
        }

        @Test("should keep the order the server sends, newest first")
        func keepsOrder() async {
            let model = RunHistoryModel(loader: { [self.run("new"), self.run("old")] }, cache: freshCache())

            await model.load()

            #expect(model.runs.map(\.id) == ["new", "old"])
            #expect(model.errorMessage == nil)
        }

        @Test("should show the empty message once loaded with no runs")
        func emptyState() async {
            let model = RunHistoryModel(loader: { [] }, cache: freshCache())

            #expect(!model.showsEmptyState)

            await model.load()

            #expect(model.showsEmptyState)
        }

        @Test("should show the last loaded list at once on the next open and refresh in the background")
        func cachedThenRefreshed() async {
            let cache = freshCache()

            await RunHistoryModel(loader: { [self.run("a")] }, cache: cache).load()

            let reopened = RunHistoryModel(loader: { [self.run("b"), self.run("a")] }, cache: cache)

            #expect(reopened.runs.map(\.id) == ["a"])

            await reopened.load()

            #expect(reopened.runs.map(\.id) == ["b", "a"])
        }

        @Test("should say the load failed plainly and keep the last loaded list")
        func failedLoadKeepsList() async {
            let cache = freshCache()

            await RunHistoryModel(loader: { [self.run("a")] }, cache: cache).load()

            let model = RunHistoryModel(loader: { throw Boom() }, cache: cache)

            await model.load()

            #expect(model.errorMessage == "Couldn't load the import runs. Try again later.")
            #expect(model.runs.map(\.id) == ["a"])
            #expect(!model.showsEmptyState)
        }

        @Test("should clear the failure message after a later load works")
        func recovers() async {
            nonisolated(unsafe) var fail = true
            let model = RunHistoryModel(loader: { if fail { throw Boom() }; return [self.run("a")] }, cache: freshCache())

            await model.load()
            fail = false
            await model.load()

            #expect(model.errorMessage == nil)
            #expect(model.runs.count == 1)
        }

        @Test("should open one run at a time and close it when tapped again")
        func toggles() {
            let model = RunHistoryModel(loader: { [] }, cache: freshCache())
            let first = run("a")
            let second = run("b")

            model.toggle(first)
            model.toggle(second)

            #expect(model.openRunId == "b")

            model.toggle(second)

            #expect(model.openRunId == nil)
        }
    }
}
