import Foundation

enum AppSecrets {
    /// Google Maps place + reviews via SerpAPI. Empty → Nominatim / Wikipedia only.
    static var serpAPIKey: String {
        if let env = ProcessInfo.processInfo.environment["SERPAPI_KEY"]?
            .trimmingCharacters(in: .whitespacesAndNewlines), !env.isEmpty {
            return env
        }
        if let url = Bundle.main.url(forResource: "Secrets", withExtension: "plist"),
           let dict = NSDictionary(contentsOf: url) as? [String: Any],
           let key = (dict["SERPAPI_KEY"] as? String)?
            .trimmingCharacters(in: .whitespacesAndNewlines),
           !key.isEmpty, !key.contains("paste-your") {
            return key
        }
        return ""
    }
}
