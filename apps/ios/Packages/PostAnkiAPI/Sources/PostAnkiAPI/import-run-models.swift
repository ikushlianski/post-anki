import Foundation

public struct ImportRunSite: Codable, Sendable, Equatable {
    public let site: String
    public let ok: Bool
    public let fetched: Int
    public let error: String?

    public init(site: String, ok: Bool, fetched: Int, error: String? = nil) {
        self.site = site
        self.ok = ok
        self.fetched = fetched
        self.error = error
    }
}

public struct ImportRun: Codable, Sendable, Equatable, Identifiable {
    public let runId: String
    public let trigger: String
    public let startedAt: String
    public let endedAt: String
    public let outcome: String
    public let sites: [ImportRunSite]
    public let filed: Int
    public let alreadyPresent: Int
    public let skipped: Int
    public let failed: Int
    public let remainingUnfiled: Int
    public let warnings: [String]
    public let errorText: String?

    public var id: String { runId }

    public init(
        runId: String,
        trigger: String,
        startedAt: String,
        endedAt: String,
        outcome: String,
        sites: [ImportRunSite] = [],
        filed: Int = 0,
        alreadyPresent: Int = 0,
        skipped: Int = 0,
        failed: Int = 0,
        remainingUnfiled: Int = 0,
        warnings: [String] = [],
        errorText: String? = nil
    ) {
        self.runId = runId
        self.trigger = trigger
        self.startedAt = startedAt
        self.endedAt = endedAt
        self.outcome = outcome
        self.sites = sites
        self.filed = filed
        self.alreadyPresent = alreadyPresent
        self.skipped = skipped
        self.failed = failed
        self.remainingUnfiled = remainingUnfiled
        self.warnings = warnings
        self.errorText = errorText
    }

    public var outcomeLabel: String {
        switch outcome {
        case "success": "Succeeded"
        case "partial": "Partly worked"
        case "failed": "Failed"
        default: outcome
        }
    }

    public var triggerLabel: String {
        switch trigger {
        case "daily": "Daily schedule"
        case "button": "Started from the Mac"
        default: trigger
        }
    }

    public var summaryLine: String {
        "\(triggerLabel) · \(filed) filed, \(failed) failed"
    }

    public var countsLine: String {
        "Filed \(filed) · already there \(alreadyPresent) · skipped \(skipped) · failed \(failed) · still waiting \(remainingUnfiled)"
    }

    public func startedLabel(locale: Locale = .current, timeZone: TimeZone = .current) -> String {
        ImportRun.timeLabel(startedAt, locale: locale, timeZone: timeZone)
    }

    public func endedLabel(locale: Locale = .current, timeZone: TimeZone = .current) -> String {
        ImportRun.timeLabel(endedAt, locale: locale, timeZone: timeZone)
    }

    static func timeLabel(_ iso: String, locale: Locale, timeZone: TimeZone) -> String {
        guard let date = ChatQueueDate.parse(iso) else { return iso }

        var style = Date.FormatStyle(date: .abbreviated, time: .shortened, locale: locale, timeZone: timeZone)

        style.calendar = Calendar(identifier: .gregorian)

        return date.formatted(style)
    }
}

struct ImportRunList: Decodable {
    let runs: [ImportRun]
}

extension APIClient {
    public static func importRuns() async throws -> [ImportRun] {
        let list: ImportRunList = try await request("/import-runs")

        return list.runs
    }
}
