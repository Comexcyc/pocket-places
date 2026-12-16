import Foundation
import Security

enum AppSecrets {
    /// SerpAPI key for Maps place + in-app Maps / Tripadvisor / Yelp reviews. Empty → Nominatim / Wikipedia only.
    static var serpAPIKey: String {
        if let stored = deviceKey { return stored }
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

    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.comexcyc.pocketplaces.reviews",
         kSecAttrAccount as String: "SerpApi"]
    }

    static var deviceKey: String? {
        var attributes = query
        attributes[kSecReturnData as String] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(attributes as CFDictionary, &result) == errSecSuccess,
              let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    static func saveDeviceKey(_ value: String?) -> Bool {
        guard let value else {
            let status = SecItemDelete(query as CFDictionary)
            return status == errSecSuccess || status == errSecItemNotFound
        }
        let changes: [String: Any] = [
            kSecValueData as String: Data(value.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        ]
        let status = SecItemUpdate(query as CFDictionary, changes as CFDictionary)
        if status == errSecItemNotFound {
            return SecItemAdd(query.merging(changes) { _, new in new } as CFDictionary, nil) == errSecSuccess
        }
        return status == errSecSuccess
    }

    enum ValidationError: Error { case invalid, unavailable, storage }

    static func validateAndSave(_ value: String) async throws -> Int? {
        guard !value.isEmpty, value.count < 256, !value.contains(where: { $0.isWhitespace })
        else { throw ValidationError.invalid }
        var parts = URLComponents(string: "https://serpapi.com/account.json")!
        parts.queryItems = [URLQueryItem(name: "api_key", value: value)]
        guard let url = parts.url else { throw ValidationError.invalid }
        let session = URLSession(configuration: .ephemeral)
        defer { session.invalidateAndCancel() }
        let (data, response) = try await session.data(for: URLRequest(url: url, timeoutInterval: 12))
        let code = (response as? HTTPURLResponse)?.statusCode
        if code == 401 || code == 403 { throw ValidationError.invalid }
        guard code == 200, let result = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              result["account_id"] is String else { throw ValidationError.unavailable }
        guard saveDeviceKey(value) else { throw ValidationError.storage }
        return result["total_searches_left"] as? Int
    }
}
