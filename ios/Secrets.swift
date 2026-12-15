import Foundation

enum AppSecrets {
    /// Optional local SerpAPI key (CI / Yingcan release builds). Empty in shipping when using PLACE_API_BASE.
    static var serpAPIKey: String {
        if let env = ProcessInfo.processInfo.environment["SERPAPI_KEY"]?
            .trimmingCharacters(in: .whitespacesAndNewlines), !env.isEmpty {
            return env
        }
        if let key = plistString("SERPAPI_KEY"),
           !key.isEmpty, !key.contains("paste-your") {
            return key
        }
        return ""
    }

    /// Hosted Places API base URL (no trailing slash). Phone users never set this — Yingcan deploys once.
    static var placeAPIBase: String {
        if let env = ProcessInfo.processInfo.environment["PLACE_API_BASE"]?
            .trimmingCharacters(in: .whitespacesAndNewlines), !env.isEmpty {
            return env.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        }
        if let base = plistString("PLACE_API_BASE"),
           !base.isEmpty, !base.contains("paste-your"),
           base.hasPrefix("https://") || base.hasPrefix("http://") {
            return base.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        }
        return ""
    }

    static var hasReviewsBackend: Bool {
        !serpAPIKey.isEmpty || !placeAPIBase.isEmpty
    }

    private static func plistString(_ key: String) -> String? {
        guard let url = Bundle.main.url(forResource: "Secrets", withExtension: "plist"),
              let dict = NSDictionary(contentsOf: url) as? [String: Any] else { return nil }
        return (dict[key] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
