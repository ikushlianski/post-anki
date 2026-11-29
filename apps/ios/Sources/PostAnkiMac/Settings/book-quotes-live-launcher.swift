import Foundation

struct BookQuotesLiveLauncher: BookQuotesLauncher {
    typealias ProcessRunner = @Sendable (_ executable: String, _ arguments: [String]) async -> Int32

    static let label = "com.postanki.book-quotes"
    static let launchctlPath = "/bin/launchctl"

    let home: URL
    let uid: UInt32
    let isSandboxed: Bool
    let runProcess: ProcessRunner

    init(
        home: URL = FileManager.default.homeDirectoryForCurrentUser,
        uid: UInt32 = getuid(),
        isSandboxed: Bool = ProcessInfo.processInfo.environment["APP_SANDBOX_CONTAINER_ID"] != nil,
        runProcess: @escaping ProcessRunner = BookQuotesLiveLauncher.runLaunchctl
    ) {
        self.home = home
        self.uid = uid
        self.isSandboxed = isSandboxed
        self.runProcess = runProcess
    }

    var supportDirectory: URL {
        home.appendingPathComponent("Library/Application Support/PostAnki/book-quotes", isDirectory: true)
    }

    var plistURL: URL {
        home.appendingPathComponent("Library/LaunchAgents/\(Self.label).plist")
    }

    var markerURL: URL { supportDirectory.appendingPathComponent("trigger-button") }
    var runningURL: URL { supportDirectory.appendingPathComponent("running.json") }
    var stateURL: URL { supportDirectory.appendingPathComponent("state.json") }
    var jobTarget: String { "gui/\(uid)/\(Self.label)" }

    func availability() async -> BookQuotesAvailability {
        if isSandboxed { return .sandboxed }

        guard FileManager.default.fileExists(atPath: plistURL.path) else { return .notInstalled }

        let status = await runProcess(Self.launchctlPath, ["print", jobTarget])

        return status == 0 ? .available : .notInstalled
    }

    func start() async throws {
        switch await availability() {
        case .available: break
        case .notInstalled: throw BookQuotesLauncherError.notInstalled
        case .sandboxed: throw BookQuotesLauncherError.couldNotStart
        }

        do {
            try FileManager.default.createDirectory(at: supportDirectory, withIntermediateDirectories: true)
            try Data().write(to: markerURL, options: .atomic)
        } catch {
            throw BookQuotesLauncherError.couldNotStart
        }

        let status = await runProcess(Self.launchctlPath, ["kickstart", jobTarget])

        guard status == 0 else {
            try? FileManager.default.removeItem(at: markerURL)

            throw BookQuotesLauncherError.couldNotStart
        }
    }

    static let staleRunningAge: TimeInterval = 6 * 60 * 60

    func isRunning() -> Bool {
        guard let attributes = try? FileManager.default.attributesOfItem(atPath: runningURL.path) else { return false }

        if let modified = attributes[.modificationDate] as? Date,
           Date().timeIntervalSince(modified) > Self.staleRunningAge { return false }

        guard let data = try? Data(contentsOf: runningURL),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let pid = (object["pid"] as? NSNumber)?.int32Value else { return true }

        return kill(pid, 0) == 0 || errno == EPERM
    }

    func lastResult() -> BookQuotesLastResult? {
        guard let data = try? Data(contentsOf: stateURL),
              let state = try? JSONDecoder().decode(StateFile.self, from: data) else { return nil }

        return BookQuotesLastResult(
            lastRunAt: state.lastRunAt,
            filed: state.filed ?? 0,
            alreadyPresent: state.alreadyPresent ?? 0,
            remainingUnfiled: state.remainingUnfiled ?? 0,
            lastError: state.lastError,
            failedSites: (state.sites ?? [:]).filter { !$0.value.ok }.map(\.key).sorted()
        )
    }

    @Sendable
    static func runLaunchctl(executable: String, arguments: [String]) async -> Int32 {
        await withCheckedContinuation { continuation in
            let process = Process()

            process.executableURL = URL(fileURLWithPath: executable)
            process.arguments = arguments
            process.standardOutput = FileHandle.nullDevice
            process.standardError = FileHandle.nullDevice
            process.terminationHandler = { continuation.resume(returning: $0.terminationStatus) }

            do {
                try process.run()
            } catch {
                continuation.resume(returning: -1)
            }
        }
    }

    private struct StateFile: Decodable {
        struct Site: Decodable { var ok: Bool }

        var lastRunAt: String
        var filed: Int?
        var alreadyPresent: Int?
        var remainingUnfiled: Int?
        var lastError: String?
        var sites: [String: Site]?
    }
}
