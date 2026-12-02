public struct GamificationProfile: Decodable, Sendable {
    public struct Player: Decodable, Sendable {
        public let level: Int
        public let totalPoints: Int
    }

    public let player: Player
    public let todayPoints: Int
}

extension APIClient {
    public static func gamificationProfile() async throws -> GamificationProfile {
        try await request("/gamification/profile")
    }
}
