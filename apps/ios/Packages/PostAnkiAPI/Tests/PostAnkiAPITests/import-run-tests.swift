import Foundation
import Testing
@testable import PostAnkiAPI

extension NetworkContracts {
    @Suite("Import run history")
    struct ImportRunContractTests {
        static let json = #"{"runs":[{"runId":"11111111-1111-4111-8111-111111111111","trigger":"button","startedAt":"2026-11-29T07:30:00+03:00","endedAt":"2026-11-29T07:31:10+03:00","outcome":"partial","sites":[{"site":"yandex-books","ok":true,"fetched":12,"error":null},{"site":"litres","ok":false,"fetched":0,"error":"login failed"}],"filed":9,"alreadyPresent":3,"skipped":1,"failed":2,"remainingUnfiled":4,"warnings":["slow"],"errorText":null,"importer":"book-quotes","postedAt":"2026-11-29T04:31:12.000Z"},{"runId":"22222222-2222-4222-8222-222222222222","trigger":"daily","startedAt":"2026-11-28T07:30:00Z","endedAt":"2026-11-28T07:30:30Z","outcome":"failed","sites":[],"filed":0,"alreadyPresent":0,"skipped":0,"failed":0,"remainingUnfiled":0,"warnings":[],"errorText":"crashed","importer":"book-quotes","postedAt":"2026-11-28T07:30:31.000Z"}]}"#

        @Test("should list runs in the order the server sends them with sites, warnings and error text")
        func listsRuns() async throws {
            RecordingStub.install(body: Data(Self.json.utf8))

            let runs = try await APIClient.importRuns()

            #expect(RecordingStub.last?.method == "GET")
            #expect(RecordingStub.last?.path == "/import-runs")
            #expect(runs.map(\.trigger) == ["button", "daily"])
            #expect(runs[0].sites.map(\.site) == ["yandex-books", "litres"])
            #expect(runs[0].sites[1].error == "login failed")
            #expect(runs[0].warnings == ["slow"])
            #expect(runs[1].errorText == "crashed")
        }

        @Test("should describe outcome and trigger in plain words and keep unknown values readable")
        func labels() {
            let partial = ImportRun(runId: "a", trigger: "button", startedAt: "x", endedAt: "y", outcome: "partial")
            let odd = ImportRun(runId: "b", trigger: "cron", startedAt: "x", endedAt: "y", outcome: "paused")

            #expect(partial.outcomeLabel == "Partly worked")
            #expect(partial.triggerLabel == "Started from the Mac")
            #expect(odd.outcomeLabel == "paused")
            #expect(odd.triggerLabel == "cron")
        }

        @Test("should show counts for filed, already there, skipped, failed and waiting quotes")
        func counts() {
            let run = ImportRun(
                runId: "a", trigger: "daily", startedAt: "x", endedAt: "y", outcome: "success",
                filed: 9, alreadyPresent: 3, skipped: 1, failed: 2, remainingUnfiled: 4
            )

            #expect(run.countsLine == "Filed 9 · already there 3 · skipped 1 · failed 2 · still waiting 4")
            #expect(run.summaryLine == "Daily schedule · 9 filed, 2 failed")
        }

        @Test("should show times in the reader's time zone and fall back to the raw text when unreadable")
        func timeLabels() {
            let utc = TimeZone(identifier: "UTC")!
            let run = ImportRun(runId: "a", trigger: "daily", startedAt: "2026-11-29T07:30:00+03:00", endedAt: "nope", outcome: "success")

            #expect(run.startedLabel(locale: Locale(identifier: "en_US"), timeZone: utc).contains("4:30"))
            #expect(run.endedLabel() == "nope")
        }

        @Test("should accept the import-runs write scope so key lists still decode")
        func newScope() {
            #expect(ApiTokenScope(rawValue: "import-runs:write") == .importRunsWrite)
            #expect(ApiTokenSummary(id: "t", name: "n", scopes: ["import-runs:write"], createdAt: "x").scopeLabels == ["Report book quote import runs"])
        }
    }
}
