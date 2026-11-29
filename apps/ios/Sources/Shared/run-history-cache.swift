import Foundation
import PostAnkiAPI

struct RunHistoryCache {
    static let key = "run-history.last-loaded"

    let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    func read() -> [ImportRun]? {
        guard let data = defaults.data(forKey: Self.key) else { return nil }

        return try? JSONDecoder().decode([ImportRun].self, from: data)
    }

    func write(_ runs: [ImportRun]) {
        guard let data = try? JSONEncoder().encode(runs) else { return }

        defaults.set(data, forKey: Self.key)
    }
}
