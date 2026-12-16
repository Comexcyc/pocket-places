import UIKit
import WebKit
import CoreLocation

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: nil, sessionRole: session.role)
        config.delegateClass = PocketScene.self
        return config
    }
}

final class PocketScene: UIResponder, UIWindowSceneDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKUIDelegate, CLLocationManagerDelegate {
    var window: UIWindow?
    let web = WKWebView()
    let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.comexcyc.pocketplaces")
    var ready = false
    private var deliveredShares = Set<String>()

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let paper = UIColor(red: 249 / 255, green: 246 / 255, blue: 238 / 255, alpha: 1)
        let root = UIViewController()
        root.view.backgroundColor = paper
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = true
        web.backgroundColor = paper
        web.scrollView.backgroundColor = paper
        web.scrollView.bounces = false
        web.scrollView.alwaysBounceVertical = false
        web.scrollView.showsHorizontalScrollIndicator = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.scrollView.minimumZoomScale = 1
        web.scrollView.maximumZoomScale = 1
        web.allowsLinkPreview = false
        let language = Locale.preferredLanguages.first ?? "en"
        if let data = try? JSONEncoder().encode(language), let serialized = String(data: data, encoding: .utf8) {
            let languageScript = WKUserScript(source: "window.deviceLanguage = " + serialized,
                                             injectionTime: .atDocumentStart, forMainFrameOnly: true)
            web.configuration.userContentController.addUserScript(languageScript)
        }
        let bridge = """
        window.reviewsEnabled=\(!AppSecrets.serpAPIKey.isEmpty);
        window.__placeResolvePending=window.__placeResolvePending||{};
        window.placeResolveDone=function(id,result,error){
          var p=window.__placeResolvePending[id];if(!p)return;delete window.__placeResolvePending[id];
          clearTimeout(p.timer);
          if(error)p.reject(new Error(error));else p.resolve(result||{});
        };
        window.PlaceResolve={lookup:function(text,url){
          return new Promise(function(resolve,reject){
            var id=Math.random().toString(36).slice(2);
            var timer=setTimeout(function(){
              var p=window.__placeResolvePending[id];if(!p)return;delete window.__placeResolvePending[id];
              p.reject(new Error('timeout'));
            },14000);
            window.__placeResolvePending[id]={resolve:resolve,reject:reject,timer:timer};
            try{
              window.webkit.messageHandlers.placeResolve.postMessage({id:id,text:String(text||''),url:String(url||'')});
            }catch(err){
              delete window.__placeResolvePending[id];clearTimeout(timer);reject(err);
            }
          });
        }};
        window.PlaceReviews={lookup:function(opts){
          opts=opts||{};
          return new Promise(function(resolve,reject){
            var id=Math.random().toString(36).slice(2);
            var timer=setTimeout(function(){
              var p=window.__placeResolvePending[id];if(!p)return;delete window.__placeResolvePending[id];
              p.reject(new Error('timeout'));
            },16000);
            window.__placeResolvePending[id]={resolve:resolve,reject:reject,timer:timer};
            try{
              window.webkit.messageHandlers.placeReviews.postMessage({
                id:id,source:String(opts.source||'maps'),dataId:String(opts.dataId||''),name:String(opts.name||''),
                area:String(opts.area||''),locale:String(opts.locale||'')
              });
            }catch(err){
              delete window.__placeResolvePending[id];clearTimeout(timer);reject(err);
            }
          });
        }};
        window.PlaceGeocode={lookup:function(opts){
          opts=opts||{};
          return new Promise(function(resolve,reject){
            var id=Math.random().toString(36).slice(2);
            var timer=setTimeout(function(){
              var p=window.__placeResolvePending[id];if(!p)return;delete window.__placeResolvePending[id];
              p.reject(new Error('timeout'));
            },8000);
            window.__placeResolvePending[id]={resolve:resolve,reject:reject,timer:timer};
            try{
              window.webkit.messageHandlers.placeGeocode.postMessage({
                id:id,name:String(opts.name||''),area:String(opts.area||''),
                locale:String(opts.locale||'')
              });
            }catch(err){
              delete window.__placeResolvePending[id];clearTimeout(timer);reject(err);
            }
          });
        }};
        """
        web.configuration.userContentController.addUserScript(
            WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web.configuration.userContentController.add(self, name: "reviewSettings")
        web.configuration.userContentController.add(self, name: "nearbyLocation")
        web.configuration.userContentController.add(self, name: "done")
        web.configuration.userContentController.add(self, name: "placeResolve")
        web.configuration.userContentController.add(self, name: "placeReviews")
        web.configuration.userContentController.add(self, name: "placeGeocode")
        root.view.addSubview(web)
        web.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: root.view.topAnchor),
            web.bottomAnchor.constraint(equalTo: root.view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: root.view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: root.view.trailingAnchor)
        ])
        window = UIWindow(windowScene: scene)
        window?.rootViewController = root
        window?.makeKeyAndVisible()
        let url = Bundle.main.url(forResource: "index", withExtension: "html")!
        web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }
    func sceneDidBecomeActive(_ scene: UIScene) { drain() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        // Page JS was rebuilt; allow pending .share files to be delivered again.
        deliveredShares.removeAll()
        drain()
        let hasSerp = !AppSecrets.serpAPIKey.isEmpty
        if showReviewSetup && !hasSerp {
            showReviewSetup = false
            configureReviews()
        }
        webView.evaluateJavaScript("""
        if(document.head&&!document.querySelector('meta[name=place-resolve]')){
          var m=document.createElement('meta');m.name='place-resolve';m.content='native';document.head.appendChild(m);
        }
        \(hasSerp ? """
        if(document.head&&!document.querySelector('meta[name=place-search]')){
          var s=document.createElement('meta');s.name='place-search';s.content='serpapi';document.head.appendChild(s);
        }
        """ : "")
        """)
    }
    func drain() {
        guard ready, let dir, let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
        for file in files where file.pathExtension == "share" {
            let id = file.lastPathComponent
            if deliveredShares.contains(id) { continue }
            guard let text = try? String(contentsOf: file, encoding: .utf8) else { continue }
            deliveredShares.insert(id)
            web.callAsyncJavaScript("window.receive(id,text,id.endsWith('.note.share'))", arguments: ["id": id, "text": text], in: nil, in: .page, completionHandler: nil)
        }
    }
    private var showReviewSetup = ProcessInfo.processInfo.arguments.contains("--setup-reviews")
    private var validatingKey = false

    private func copyText(_ zh: String, _ en: String, _ pt: String, _ es: String) -> String {
        let lang = String((Locale.preferredLanguages.first ?? "en").prefix(2))
        return ["zh": zh, "pt": pt, "es": es][lang] ?? en
    }

    private func configureReviews() {
        guard !validatingKey, let root = window?.rootViewController, root.presentedViewController == nil else { return }
        let hint = copyText("密钥仅保存到此 iPhone 的钥匙串。开启后，查询会把地点名称和位置发给 SerpApi。",
                            "The key stays in this iPhone’s Keychain. Searches send place names and locations to SerpApi.",
                            "A chave fica no Porta-chaves deste iPhone. As pesquisas enviam nomes e locais à SerpApi.",
                            "La clave se guarda en el llavero de este iPhone. Las consultas envían nombres y ubicaciones a SerpApi.")
        let box = UIAlertController(title: "SerpApi", message: hint, preferredStyle: .alert)
        box.addTextField { field in
            field.placeholder = "SerpApi API Key"
            field.isSecureTextEntry = true
            field.autocapitalizationType = .none
            field.autocorrectionType = .no
            field.keyboardType = .asciiCapable
        }
        box.addAction(UIAlertAction(title: copyText("验证并保存", "Verify and save", "Verificar e guardar", "Verificar y guardar"), style: .default) { [weak self, weak box] _ in
            guard let self, let field = box?.textFields?.first else { return }
            let value = (field.text ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            field.text = ""
            self.validatingKey = true
            self.notice(self.copyText("正在验证密钥…", "Verifying key…", "A verificar…", "Verificando…"))
            Task {
                do {
                    let left = try await AppSecrets.validateAndSave(value)
                    self.settingsChanged(left == 0
                        ? self.copyText("已保存，当前额度已用完", "Saved. No searches left.", "Guardada. Sem saldo.", "Guardada. Sin saldo.")
                        : self.copyText("在线评价已开启", "Online reviews enabled", "Avaliações ativadas", "Reseñas activadas"))
                } catch {
                    let hint: String
                    switch error {
                    case AppSecrets.ValidationError.invalid:
                        hint = self.copyText("请检查密钥是否完整有效", "Check your API key", "Verifique a chave", "Revisa la clave")
                    case AppSecrets.ValidationError.storage:
                        hint = self.copyText("无法写入钥匙串", "Keychain unavailable", "Porta-chaves indisponível", "Llavero no disponible")
                    default:
                        hint = self.copyText("验证失败，请检查网络后重试", "Could not verify. Retry when online.", "Tente novamente com Internet", "Reintenta con conexión")
                    }
                    self.notice(hint)
                }
                self.validatingKey = false
            }
        })
        box.addAction(UIAlertAction(title: copyText("获取密钥", "Get API key", "Obter chave", "Obtener clave"), style: .default) { _ in
            UIApplication.shared.open(URL(string: "https://serpapi.com/manage-api-key")!)
        })
        if AppSecrets.deviceKey != nil {
            box.addAction(UIAlertAction(title: copyText("移除本机密钥", "Remove device key", "Remover chave local", "Eliminar clave local"), style: .destructive) { [weak self] _ in
                guard let self else { return }
                if AppSecrets.saveDeviceKey(nil) {
                    self.settingsChanged(self.copyText("已移除本机密钥", "Device key removed", "Chave removida", "Clave eliminada"))
                } else { self.notice(self.copyText("移除失败", "Removal failed", "Erro ao remover", "Error al eliminar")) }
            })
        }
        box.addAction(UIAlertAction(title: copyText("取消", "Cancel", "Cancelar", "Cancelar"), style: .cancel))
        root.present(box, animated: true)
    }

    private func notice(_ text: String) {
        web.callAsyncJavaScript("toast(text)", arguments: ["text": text], in: nil, in: .page, completionHandler: nil)
    }

    private func settingsChanged(_ text: String) {
        web.callAsyncJavaScript("reviewSettingsChanged(enabled); toast(text)",
            arguments: ["enabled": !AppSecrets.serpAPIKey.isEmpty, "text": text], in: nil, in: .page, completionHandler: nil)
    }

    // Start a single fix only in response to the Nearby button. Never retain a location.
    private var locator: CLLocationManager?
    private var locationRequest: Int?
    private var locating = false
    private var locationTimeout: Task<Void, Never>?

    private func requestPosition(_ id: Int) {
        locationTimeout?.cancel()
        locator?.delegate = nil
        locator?.stopUpdatingLocation()
        let manager = CLLocationManager()
        locator = manager
        locationRequest = id
        locating = false
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
        manager.delegate = self
        locationTimeout = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 40_000_000_000)
            if !Task.isCancelled { self?.finishPosition(error: "timeout") }
        }
        if manager.authorizationStatus == .notDetermined {
            manager.requestWhenInUseAuthorization()
        } else {
            locationManagerDidChangeAuthorization(manager)
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard manager === locator else { return }
        switch manager.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse:
            if !locating {
                locating = true
                manager.requestLocation()
            }
        case .denied, .restricted:
            finishPosition(error: "denied")
        case .notDetermined:
            break
        @unknown default:
            finishPosition(error: "unavailable")
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard manager === locator else { return }
        guard let fix = locations.last, fix.horizontalAccuracy >= 0,
              CLLocationCoordinate2DIsValid(fix.coordinate),
              abs(fix.timestamp.timeIntervalSinceNow) < 120 else {
            finishPosition(error: "unavailable")
            return
        }
        finishPosition(fix)
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        guard manager === locator else { return }
        finishPosition(error: (error as? CLError)?.code == .denied ? "denied" : "unavailable")
    }

    private func finishPosition(_ fix: CLLocation? = nil, error: String = "") {
        guard let id = locationRequest else { return }
        locationTimeout?.cancel()
        locationTimeout = nil
        locator?.delegate = nil
        locator?.stopUpdatingLocation()
        locator = nil
        locationRequest = nil
        web.callAsyncJavaScript("window.nearbyResult(id,lat,lng,accuracy,error)",
            arguments: ["id": id, "lat": fix?.coordinate.latitude ?? 0,
                        "lng": fix?.coordinate.longitude ?? 0, "accuracy": fix?.horizontalAccuracy ?? 0,
                        "error": error], in: nil, in: .page, completionHandler: nil)
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "nearbyLocation" {
            guard message.frameInfo.isMainFrame, web.url?.isFileURL == true,
                  let id = message.body as? Int else { return }
            requestPosition(id)
            return
        }
        if message.name == "reviewSettings" {
            guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true else { return }
            configureReviews()
            return
        }
        if message.name == "done" {
            guard let dir, let id = message.body as? String, id.hasSuffix(".share"), let uuid = UUID(uuidString: String(id.prefix(36))), [".share", ".note.share"].contains(String(id.dropFirst(36))), uuid.uuidString == String(id.prefix(36)) else { return }
            deliveredShares.remove(id)
            try? FileManager.default.removeItem(at: dir.appendingPathComponent(id))
            return
        }
        guard let body = message.body as? [String: Any],
              let id = body["id"] as? String else { return }
        let language = Locale.preferredLanguages.first ?? "en"
        if message.name == "placeReviews" {
            let source = body["source"] as? String ?? "maps"
            let dataId = body["dataId"] as? String ?? ""
            let name = body["name"] as? String ?? ""
            let area = body["area"] as? String ?? ""
            let locale = body["locale"] as? String ?? language
            Task.detached(priority: .userInitiated) { [weak web] in
                let result = await MapsResolve.onlineReviews(source: source, dataId: dataId, name: name, area: area, language: locale)
                let payload: String
                if let data = try? JSONSerialization.data(withJSONObject: result),
                   let json = String(data: data, encoding: .utf8) {
                    payload = json
                } else {
                    payload = "{\"reviews\":[],\"tripadvisor\":[],\"yelp\":[],\"dataId\":\"\"}"
                }
                let script = "window.placeResolveDone(\(Self.jsString(id)),\(payload),null)"
                await MainActor.run {
                    web?.evaluateJavaScript(script, completionHandler: nil)
                }
            }
            return
        }
        if message.name == "placeGeocode" {
            let name = body["name"] as? String ?? ""
            let area = body["area"] as? String ?? ""
            let locale = body["locale"] as? String ?? language
            Task.detached(priority: .userInitiated) { [weak web] in
                let result = await MapsResolve.geocode(name: name, area: area, language: locale)
                let payload: String
                if let data = try? JSONSerialization.data(withJSONObject: result),
                   let json = String(data: data, encoding: .utf8) {
                    payload = json
                } else {
                    payload = "{\"coords\":\"\"}"
                }
                let script = "window.placeResolveDone(\(Self.jsString(id)),\(payload),null)"
                await MainActor.run {
                    web?.evaluateJavaScript(script, completionHandler: nil)
                }
            }
            return
        }
        guard message.name == "placeResolve" else { return }
        let text = body["text"] as? String ?? ""
        let url = body["url"] as? String ?? ""
        Task.detached(priority: .userInitiated) { [weak web] in
            let result = await MapsResolve.lookup(text: text, url: url, language: language)
            let payload: String
            if let data = try? JSONSerialization.data(withJSONObject: result),
               let json = String(data: data, encoding: .utf8) {
                payload = json
            } else {
                payload = "{}"
            }
            let script = "window.placeResolveDone(\(Self.jsString(id)),\(payload),null)"
            await MainActor.run {
                web?.evaluateJavaScript(script, completionHandler: nil)
            }
        }
    }
    /// Escape a Swift string as a JS/JSON string literal (including quotes).
    /// NSJSONSerialization rejects a bare String as top-level, so wrap in an array.
    nonisolated private static func jsString(_ value: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [value]),
              let json = String(data: data, encoding: .utf8),
              json.hasPrefix("["), json.hasSuffix("]"), json.count >= 2 else {
            return "\"\""
        }
        return String(json.dropFirst().dropLast())
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = action.request.url, !url.isFileURL else { decisionHandler(.allow); return }
        decisionHandler(.cancel)
        if ["https","http"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let box = UIAlertController(title: message, message: nil, preferredStyle: .alert)
        box.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        box.addAction(UIAlertAction(title: "删除", style: .destructive) { _ in completionHandler(true) })
        window?.rootViewController?.present(box, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let box = UIAlertController(title: message, message: nil, preferredStyle: .alert)
        box.addAction(UIAlertAction(title: "知道了", style: .default) { _ in completionHandler() })
        window?.rootViewController?.present(box, animated: true)
    }
}

enum MapsResolve {
    private static let session: URLSession = {
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 8
        config.timeoutIntervalForResource = 12
        config.httpAdditionalHeaders = ["User-Agent": "PocketPlaces/0.1"]
        return URLSession(configuration: config)
    }()

    nonisolated static func lookup(text: String, url: String, language: String) async -> [String: Any] {
        let seed = [url, text].first { !$0.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty } ?? ""
        guard let token = firstURL(in: seed) else {
            return empty()
        }
        let expanded = await expand(token)
        let details = details(from: expanded.url)
        var name = details.name.isEmpty ? expanded.name : details.name
        var area = details.area.isEmpty ? expanded.area : details.area
        if isConsentTitle(name) { name = "" }
        if looksLikeMapsSlug(name) || (!name.isEmpty && area.isEmpty) {
            let split = splitMapsPlaceLabel(name)
            name = split.name
            if area.isEmpty { area = split.area }
        }
        name = decodeMapsLabel(name)
        if isConsentTitle(name) { name = "" }
        var category = ""
        var dataId = details.dataId.isEmpty ? expanded.dataId : details.dataId
        var coords = details.coords.isEmpty ? expanded.coords : details.coords
        var source = name.isEmpty ? "" : "url"
        var rating = 0.0
        var intro = ""
        let reviews: [[String: Any]] = []
        let lang = language.split(separator: "-").first.map(String.init) ?? "en"
        let serpKey = AppSecrets.serpAPIKey
        let query = name.isEmpty ? (expanded.url.isEmpty ? token : expanded.url) : [name, area].filter { !$0.isEmpty }.joined(separator: ", ")
        if !serpKey.isEmpty {
            if let hit = await serpMaps(query: query, language: lang, key: serpKey, coords: coords),
               dataId.isEmpty || hit.dataId.isEmpty || dataId.lowercased() == hit.dataId.lowercased() {
                if name.isEmpty || isConsentTitle(name) || looksLikeMapsSlug(name) { name = hit.name }
                if area.isEmpty { area = hit.area }
                if category.isEmpty { category = hit.category }
                if dataId.isEmpty { dataId = hit.dataId }
                if rating == 0 { rating = hit.rating }
                if intro.isEmpty { intro = hit.intro }
                if coords.isEmpty && !hit.coords.isEmpty { coords = hit.coords }
                if source.isEmpty { source = "serpapi" }
            }
        }
        if isConsentTitle(name) { name = "" }
        if name.isEmpty || area.isEmpty || coords.isEmpty {
            if let geo = await nominatim(name: name, area: area, coords: coords, language: language) {
                if name.isEmpty || isConsentTitle(name) {
                    if !isConsentTitle(geo.name) { name = geo.name }
                }
                if area.isEmpty { area = geo.area }
                if category.isEmpty { category = geo.category }
                if coords.isEmpty && !geo.coords.isEmpty { coords = geo.coords }
                if source.isEmpty { source = "nominatim" }
            }
        }
        if isConsentTitle(name) { name = "" }
        let finalURL = details.url.isEmpty ? expanded.url : details.url
        return [
            "url": finalURL,
            "name": name,
            "area": area,
            "category": category,
            "dataId": dataId,
            "source": source.isEmpty ? (finalURL.isEmpty ? "" : "url") : source,
            "rating": rating,
            "intro": intro,
            "reviews": reviews,
            "coords": coords
        ]
    }

    private struct SerpPlace {
        var name = ""
        var area = ""
        var category = ""
        var dataId = ""
        var rating = 0.0
        var intro = ""
        var coords = ""
    }

    nonisolated private static func serpMaps(query: String, language: String, key: String, coords: String) async -> SerpPlace? {
        guard !query.isEmpty else { return nil }
        var components = URLComponents(string: "https://serpapi.com/search.json")!
        var items = [
            URLQueryItem(name: "engine", value: "google_maps"),
            URLQueryItem(name: "type", value: "search"),
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "hl", value: language),
            URLQueryItem(name: "api_key", value: key)
        ]
        if coords.range(of: #"^-?\d+\.\d+,-?\d+\.\d+$"#, options: .regularExpression) != nil {
            items.append(URLQueryItem(name: "ll", value: "@\(coords),14z"))
        }
        components.queryItems = items
        guard let url = components.url else { return nil }
        do {
            let (data, response) = try await session.data(for: URLRequest(url: url))
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
            let place = (json["place_results"] as? [String: Any])
                ?? ((json["local_results"] as? [[String: Any]])?.first)
            guard let place, let title = place["title"] as? String, !title.isEmpty else { return nil }
            var types: [String] = []
            if let type = place["type"] as? String { types.append(type) }
            if let more = place["types"] as? [String] { types.append(contentsOf: more) }
            let ratingValue: Double
            if let number = place["rating"] as? Double { ratingValue = number }
            else if let number = place["rating"] as? Int { ratingValue = Double(number) }
            else if let text = place["rating"] as? String { ratingValue = Double(text) ?? 0 }
            else { ratingValue = 0 }
            var hitCoords = ""
            if let gps = place["gps_coordinates"] as? [String: Any] {
                let lat = (gps["latitude"] as? Double) ?? (gps["lat"] as? Double)
                let lng = (gps["longitude"] as? Double) ?? (gps["lng"] as? Double) ?? (gps["lon"] as? Double)
                if let lat, let lng, abs(lat) <= 90, abs(lng) <= 180 {
                    hitCoords = "\(lat),\(lng)"
                }
            }
            return SerpPlace(
                name: title,
                area: (place["address"] as? String) ?? (place["complete_address"] as? String) ?? "",
                category: types.joined(separator: " "),
                dataId: (place["data_id"] as? String) ?? "",
                rating: ratingValue,
                intro: (place["description"] as? String) ?? "",
                coords: hitCoords
            )
        } catch {
            return nil
        }
    }

    nonisolated private static func serpReviews(dataId: String, language: String, key: String) async -> [[String: Any]] {
        var components = URLComponents(string: "https://serpapi.com/search.json")!
        components.queryItems = [
            URLQueryItem(name: "engine", value: "google_maps_reviews"),
            URLQueryItem(name: "data_id", value: dataId),
            URLQueryItem(name: "hl", value: language),
            URLQueryItem(name: "sort_by", value: "newestFirst"),
            URLQueryItem(name: "api_key", value: key)
        ]
        guard let url = components.url else { return [] }
        do {
            let (data, response) = try await session.data(for: URLRequest(url: url))
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let rows = json["reviews"] as? [[String: Any]] else { return [] }
            var out: [[String: Any]] = []
            for review in rows.prefix(8) {
                let snippet = review["extracted_snippet"] as? [String: Any]
                let translated = snippet?["translated"] as? String
                let original = snippet?["original"] as? String
                let text = translated ?? original ?? (review["snippet"] as? String) ?? ""
                if text.isEmpty { continue }
                let user = review["user"] as? [String: Any]
                let ratingValue: Double
                if let number = review["rating"] as? Double { ratingValue = number }
                else if let number = review["rating"] as? Int { ratingValue = Double(number) }
                else { ratingValue = 0 }
                out.append([
                    "author": user?["name"] as? String ?? "",
                    "date": (review["iso_date"] as? String) ?? (review["date"] as? String) ?? "",
                    "rating": ratingValue,
                    "original": original ?? "",
                    "text": text,
                    "source": "google_maps"
                ])
                if out.count >= 5 { break }
            }
            return out
        } catch {
            return []
        }
    }

    nonisolated static func onlineReviews(source: String, dataId: String, name: String, area: String, language: String) async -> [String: Any] {
        let key = AppSecrets.serpAPIKey
        let lang = language.split(separator: "-").first.map(String.init) ?? "en"
        guard !key.isEmpty else {
            return ["reviews": [] as [Any], "tripadvisor": [] as [Any], "yelp": [] as [Any], "dataId": ""]
        }
        if source == "tripadvisor" { return ["tripadvisor": await tripadvisorReviews(name: name, area: area, key: key)] }
        if source == "yelp" { return ["yelp": await yelpReviews(name: name, area: area, key: key)] }
        guard source == "maps" else { return [:] }
        var resolvedId = dataId.replacingOccurrences(of: "%3A", with: ":", options: .caseInsensitive)
        if resolvedId.range(of: #"^0x[0-9a-f]+:0x[0-9a-f]+$"#, options: [.regularExpression, .caseInsensitive]) == nil,
           !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            let query = [name, area].filter { !$0.isEmpty }.joined(separator: " ")
            if let hit = await serpMaps(query: query, language: lang, key: key, coords: ""),
               hit.dataId.range(of: #"^0x[0-9a-f]+:0x[0-9a-f]+$"#, options: [.regularExpression, .caseInsensitive]) != nil {
                resolvedId = hit.dataId
            }
        }
        let maps: [[String: Any]]
        if resolvedId.range(of: #"^0x[0-9a-f]+:0x[0-9a-f]+$"#, options: [.regularExpression, .caseInsensitive]) != nil {
            maps = await serpReviews(dataId: resolvedId, language: lang, key: key)
        } else {
            maps = []
        }
        return [
            "reviews": maps,
            "dataId": resolvedId
        ]
    }

    nonisolated private static func titlesClose(_ a: String, _ b: String) -> Bool {
        func norm(_ value: String) -> String {
            value.folding(options: [.diacriticInsensitive, .caseInsensitive], locale: .current)
                .replacingOccurrences(of: #"[^\p{L}\p{N}]+"#, with: " ", options: .regularExpression)
                .trimmingCharacters(in: .whitespacesAndNewlines)
        }
        let left = norm(a), right = norm(b)
        guard !left.isEmpty, !right.isEmpty else { return false }
        return left == right || left.hasPrefix(right + " ") || right.hasPrefix(left + " ")
            || left.contains(right) || right.contains(left)
    }

    nonisolated private static func tripadvisorReviews(name: String, area: String, key: String) async -> [[String: Any]] {
        let query = [name, area].filter { !$0.isEmpty }.joined(separator: " ")
        guard !key.isEmpty, !query.isEmpty else { return [] }
        var search = URLComponents(string: "https://serpapi.com/search.json")!
        search.queryItems = [
            URLQueryItem(name: "engine", value: "tripadvisor"),
            URLQueryItem(name: "q", value: query),
            URLQueryItem(name: "ssrc", value: "a"),
            URLQueryItem(name: "limit", value: "8"),
            URLQueryItem(name: "api_key", value: key)
        ]
            guard let searchURL = search.url else { return [] }
        do {
            let (data, response) = try await session.data(for: URLRequest(url: searchURL))
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let json = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { return [] }
            let places = (json["places"] as? [[String: Any]]) ?? []
            let locations = (json["locations"] as? [[String: Any]]) ?? []
            let ranked = (places + locations).compactMap { place -> [String: Any]? in
                let type = (place["place_type"] as? String) ?? (place["location_type"] as? String) ?? ""
                let placeId = place["place_id"] ?? place["location_id"]
                guard placeId != nil, type != "GEO", type != "ATTRACTION_PRODUCT" else { return nil }
                var row = place
                row["place_id"] = placeId
                return row
            }
            let pick = ranked.first(where: { titlesClose(($0["title"] as? String) ?? "", name) })
                ?? ranked.first(where: { (($0["title"] as? String) ?? "").isEmpty == false })
                ?? ranked.first
            guard let pick, let placeId = pick["place_id"] else { return [] }
            var reviewsReq = URLComponents(string: "https://serpapi.com/search.json")!
            reviewsReq.queryItems = [
                URLQueryItem(name: "engine", value: "tripadvisor_reviews"),
                URLQueryItem(name: "place_id", value: "\(placeId)"),
                URLQueryItem(name: "sort_by", value: "most_recent"),
                URLQueryItem(name: "limit", value: "5"),
                URLQueryItem(name: "api_key", value: key)
            ]
            guard let reviewsURL = reviewsReq.url else { return [] }
            let (reviewData, reviewResponse) = try await session.data(for: URLRequest(url: reviewsURL))
            guard (reviewResponse as? HTTPURLResponse)?.statusCode == 200,
                  let reviewJSON = try JSONSerialization.jsonObject(with: reviewData) as? [String: Any],
                  let rows = reviewJSON["reviews"] as? [[String: Any]] else { return [] }
            var out: [[String: Any]] = []
            for review in rows.prefix(8) {
                let who = (review["author"] as? [String: Any]) ?? (review["user"] as? [String: Any])
                let snippet = (review["snippet"] as? String)
                    ?? [review["title"] as? String, review["text"] as? String].compactMap { $0 }.joined(separator: " — ")
                let text = snippet.trimmingCharacters(in: .whitespacesAndNewlines)
                if text.isEmpty { continue }
                let ratingValue: Double
                if let number = review["rating"] as? Double { ratingValue = number }
                else if let number = review["rating"] as? Int { ratingValue = Double(number) }
                else { ratingValue = 0 }
                out.append([
                    "author": (who?["username"] as? String)
                        ?? (who?["display_name"] as? String)
                        ?? (who?["name"] as? String)
                        ?? "",
                    "date": (review["date"] as? String) ?? "",
                    "rating": ratingValue,
                    "text": text,
                    "source": "tripadvisor"
                ])
                if out.count >= 3 { break }
            }
            return out
        } catch {
            return []
        }
    }

    nonisolated private static func yelpReviews(name: String, area: String, key: String) async -> [[String: Any]] {
        guard !key.isEmpty, !name.isEmpty, !area.isEmpty else { return [] }
        var search = URLComponents(string: "https://serpapi.com/search.json")!
        search.queryItems = [
            URLQueryItem(name: "engine", value: "yelp"),
            URLQueryItem(name: "find_desc", value: name),
            URLQueryItem(name: "find_loc", value: area),
            URLQueryItem(name: "api_key", value: key)
        ]
        guard let searchURL = search.url else { return [] }
        do {
            let (data, response) = try await session.data(for: URLRequest(url: searchURL))
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let rows = json["organic_results"] as? [[String: Any]] else { return [] }
            let pick = rows.first(where: {
                titlesClose(($0["title"] as? String) ?? "", name) && (($0["place_ids"] as? [Any])?.isEmpty == false)
            }) ?? rows.first(where: { (($0["place_ids"] as? [Any])?.isEmpty == false) })
            guard let placeIds = pick?["place_ids"] as? [Any], let first = placeIds.first else { return [] }
            let placeId = "\(first)"
            var reviewsReq = URLComponents(string: "https://serpapi.com/search.json")!
            reviewsReq.queryItems = [
                URLQueryItem(name: "engine", value: "yelp_reviews"),
                URLQueryItem(name: "place_id", value: placeId),
                URLQueryItem(name: "sortby", value: "date_desc"),
                URLQueryItem(name: "num", value: "5"),
                URLQueryItem(name: "api_key", value: key)
            ]
            guard let reviewsURL = reviewsReq.url else { return [] }
            let (reviewData, reviewResponse) = try await session.data(for: URLRequest(url: reviewsURL))
            guard (reviewResponse as? HTTPURLResponse)?.statusCode == 200,
                  let reviewJSON = try JSONSerialization.jsonObject(with: reviewData) as? [String: Any],
                  let reviews = reviewJSON["reviews"] as? [[String: Any]] else { return [] }
            var out: [[String: Any]] = []
            for review in reviews.prefix(8) {
                let comment = review["comment"] as? [String: Any]
                let text = ((comment?["text"] as? String) ?? (review["snippet"] as? String) ?? (review["text"] as? String) ?? "")
                    .trimmingCharacters(in: .whitespacesAndNewlines)
                if text.isEmpty { continue }
                let user = review["user"] as? [String: Any]
                let ratingValue: Double
                if let number = review["rating"] as? Double { ratingValue = number }
                else if let number = review["rating"] as? Int { ratingValue = Double(number) }
                else { ratingValue = 0 }
                out.append([
                    "author": (user?["name"] as? String) ?? "",
                    "date": (review["date"] as? String) ?? "",
                    "rating": ratingValue,
                    "text": text,
                    "source": "yelp"
                ])
                if out.count >= 3 { break }
            }
            return out
        } catch {
            return []
        }
    }

    nonisolated private static func empty() -> [String: Any] {
        ["url": "", "name": "", "area": "", "category": "", "dataId": "", "source": "", "coords": "",
         "rating": 0, "intro": "", "reviews": [] as [Any]]
    }

    nonisolated private static func firstURL(in raw: String) -> String? {
        let pattern = #"https?://[^\s<>，。]+"#
        guard let match = raw.range(of: pattern, options: [.regularExpression, .caseInsensitive]) else { return nil }
        return String(raw[match]).replacingOccurrences(of: #"[.,;!）】]+$"#, with: "", options: .regularExpression)
    }

    nonisolated private static func isMapsHost(_ host: String, path: String) -> Bool {
        let h = host.lowercased()
        if h == "maps.app.goo.gl" { return true }
        if h == "goo.gl" && path.hasPrefix("/maps/") { return true }
        let google = h.range(of: #"^(?:(?:www|maps)\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$"#, options: .regularExpression) != nil
        return google && (h.hasPrefix("maps.") || path.hasPrefix("/maps/") || path == "/maps")
    }

    nonisolated private static func isShort(_ url: URL) -> Bool {
        let h = url.host?.lowercased() ?? ""
        return h == "maps.app.goo.gl" || (h == "goo.gl" && url.path.hasPrefix("/maps/"))
    }

    private struct Expanded {
        var url = ""
        var name = ""
        var area = ""
        var dataId = ""
        var coords = ""
    }

    private static let consentCookie = "CONSENT=YES+; SOCS=CAESHAgBEhIaAB"

    nonisolated private static func decodeMapsLabel(_ raw: String) -> String {
        var text = raw.replacingOccurrences(of: "+", with: " ")
        text = text.removingPercentEncoding ?? text
        return text.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    nonisolated private static func looksLikeMapsSlug(_ raw: String) -> Bool {
        if raw.isEmpty { return false }
        if raw.contains("+") { return true }
        if raw.count > 48 && raw.contains(",") { return true }
        return raw.range(of: #",\s*(?:R\.|Rua|Av\.?|Avenida|Street|St\.|Rd\.|Road|Calle|Travessa|Largo|Praça|Plaza|\d{4}-\d{3}|\d{5})"#, options: [.regularExpression, .caseInsensitive]) != nil
    }

    nonisolated private static func splitMapsPlaceLabel(_ raw: String) -> (name: String, area: String) {
        let clipped = decodeMapsLabel(raw).split(separator: "@", maxSplits: 1).first.map(String.init)?
            .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if clipped.isEmpty { return ("", "") }
        if !clipped.contains(",") { return (clipped, "") }
        let parts = clipped.split(separator: ",").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        guard parts.count >= 2 else { return (clipped, "") }
        let addressy = #"^(?:R\.|Rua|Av\.?|Avenida|Street|St\.|Rd\.|Road|Calle|Travessa|Largo|Praça|Plaza|Alameda|Str\.|C\.|Camino|Via|\d)"#
        let postal = #"\b\d{4}-\d{3}\b|\b\d{5}(?:-\d{4})?\b"#
        var cut = parts.enumerated().first { index, part in
            index > 0 && (part.range(of: addressy, options: [.regularExpression, .caseInsensitive]) != nil
                || part.range(of: postal, options: .regularExpression) != nil)
        }?.offset ?? -1
        if cut < 0 {
            let geo = #"^(?:Lisboa|Porto|Portugal|Spain|France|Germany|Italy|Brazil|China|Japan|USA|UK|United Kingdom|London|Paris|Berlin|Madrid|Barcelona|New York|Tokyo|Beijing|Shanghai|Hong Kong|Macau|Singapore)"#
            cut = parts.enumerated().first { index, part in
                index > 0 && part.range(of: geo, options: [.regularExpression, .caseInsensitive]) != nil
            }?.offset ?? -1
            if cut < 0 { return (clipped, "") }
        }
        if cut <= 0 { cut = 1 }
        let name = parts.prefix(cut).joined(separator: ", ")
        let area = parts.suffix(from: cut).joined(separator: ", ")
        return (name.isEmpty ? clipped : name, area)
    }

    nonisolated private static func isConsentHost(_ host: String?) -> Bool {
        (host ?? "").lowercased().hasPrefix("consent.")
    }

    nonisolated private static func isConsentTitle(_ raw: String) -> Bool {
        let folded = raw.folding(options: .diacriticInsensitive, locale: Locale(identifier: "en_US_POSIX"))
            .lowercased()
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if folded.isEmpty { return false }
        return folded.contains("antes de continuar")
            || folded.contains("before you continue")
            || folded.contains("avant de continuer")
            || folded.contains("prima di continuare")
            || folded.range(of: #"bevor (sie |du )?fortfahren"#, options: .regularExpression) != nil
            || folded.contains("voordat u doorgaat")
            || folded.range(of: #"zanim (przejdziesz|zaczniesz)"#, options: .regularExpression) != nil
            || folded.contains("mielott folytat")
            || folded.range(of: #"inainte (de a continua|sa continui)"#, options: .regularExpression) != nil
            || folded.contains("antes de seguir")
            || folded.contains("계속하기 전에")
            || folded.contains("继续之前") || folded.contains("繼續之前")
            || folded.contains("続行する前") || folded.contains("続ける前")
    }

    nonisolated private static func scrubTitle(_ raw: String) -> String {
        var value = raw
        if let regex = try? NSRegularExpression(pattern: #"\s*[-–—|·•]\s*Google Maps\s*$"#, options: .caseInsensitive) {
            value = regex.stringByReplacingMatches(in: value, range: NSRange(value.startIndex..., in: value), withTemplate: "")
        }
        value = value.trimmingCharacters(in: .whitespacesAndNewlines)
        return isConsentTitle(value) ? "" : value
    }

    nonisolated private static func unwrapConsent(_ raw: String, base: String? = nil) -> String? {
        let url: URL?
        if let base, let baseURL = URL(string: base) {
            url = URL(string: raw, relativeTo: baseURL)?.absoluteURL
        } else {
            url = URL(string: raw)
        }
        guard let url else { return nil }
        if isConsentHost(url.host) || url.path.lowercased().contains("/consent") {
            if let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
               let cont = items.first(where: { $0.name == "continue" })?.value,
               !cont.isEmpty {
                return cont
            }
            return nil
        }
        return url.absoluteString
    }

    nonisolated private static func firstCapture(_ pattern: String, in html: String) -> String {
        guard let regex = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]),
              let match = regex.firstMatch(in: html, range: NSRange(html.startIndex..., in: html)),
              match.numberOfRanges > 1,
              let range = Range(match.range(at: 1), in: html) else { return "" }
        return String(html[range])
    }

    nonisolated private static func hints(from html: String) -> Expanded {
        var result = Expanded()
        let og = firstCapture(#"property=["']og:title["'][^>]*content=["']([^"']+)["']"#, in: html)
        let ogAlt = og.isEmpty ? firstCapture(#"content=["']([^"']+)["'][^>]*property=["']og:title["']"#, in: html) : og
        let title = ogAlt.isEmpty ? firstCapture(#"<title[^>]*>([^<]+)</title>"#, in: html) : ogAlt
        result.name = scrubTitle(title)
        if let id = html.range(of: #"0x[0-9a-f]+(?::|%3a)0x[0-9a-f]+"#, options: [.regularExpression, .caseInsensitive]) {
            result.dataId = String(html[id]).replacingOccurrences(of: "%3A", with: ":", options: .caseInsensitive)
        }
        if let match = html.range(of: #"@(-?\d+\.\d+),(-?\d+\.\d+)"#, options: .regularExpression) {
            let parts = String(html[match]).dropFirst().split(separator: ",")
            if parts.count >= 2 { result.coords = "\(parts[0]),\(parts[1])" }
        }
        var refresh = firstCapture(#"url=([^"'>\s]+)"#, in: html)
        if refresh.isEmpty {
            refresh = firstCapture(#"[?&]continue=([^&"'<\s]+)"#, in: html)
        }
        if !refresh.isEmpty {
            result.url = refresh.removingPercentEncoding ?? refresh
        }
        return result
    }

    // Keep a complete Maps redirect before URLSession follows it to a generic landing page.
    private final class MapsRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping (URLRequest?) -> Void) {
            let place = MapsResolve.details(from: request.url?.absoluteString ?? "")
            completionHandler(!place.name.isEmpty && !place.area.isEmpty && !place.dataId.isEmpty ? nil : request)
        }
    }

    nonisolated private static func expand(_ raw: String) async -> Expanded {
        var currentRaw = raw
        guard var current = URL(string: currentRaw) else { return Expanded(url: raw) }
        if isConsentHost(current.host) {
            guard let cont = unwrapConsent(currentRaw), let next = URL(string: cont) else {
                return Expanded()
            }
            currentRaw = cont
            current = next
        }
        guard isMapsHost(current.host ?? "", path: current.path) || isShort(current) else {
            return Expanded(url: raw)
        }
        if !isShort(current) && isMapsHost(current.host ?? "", path: current.path) {
            let details = details(from: currentRaw)
            return Expanded(url: currentRaw, name: details.name, area: details.area, dataId: details.dataId, coords: details.coords)
        }
        var html = ""
        var final = currentRaw
        for _ in 0..<8 {
            guard let here = URL(string: currentRaw) else { break }
            if isConsentHost(here.host) {
                guard let cont = unwrapConsent(currentRaw), cont != currentRaw else { break }
                currentRaw = cont
                continue
            }
            if !isShort(here) && isMapsHost(here.host ?? "", path: here.path) {
                final = currentRaw
                break
            }
            do {
                var request = URLRequest(url: here)
                request.httpMethod = "GET"
                request.setValue(consentCookie, forHTTPHeaderField: "Cookie")
                let (data, response) = try await session.data(for: request, delegate: MapsRedirect())
                if let redirect = response as? HTTPURLResponse, (300..<400).contains(redirect.statusCode),
                   let location = redirect.value(forHTTPHeaderField: "Location"),
                   let destination = URL(string: location, relativeTo: redirect.url) {
                    final = destination.absoluteString
                    break
                }
                final = response.url?.absoluteString ?? currentRaw
                if let landed = URL(string: final), isConsentHost(landed.host),
                   let cont = unwrapConsent(final), cont != final {
                    currentRaw = cont
                    continue
                }
                html = String(data: data.prefix(180_000), encoding: .utf8) ?? ""
                let page = hints(from: html)
                if !page.url.isEmpty {
                    var next = unwrapConsent(page.url, base: final) ?? page.url
                    if let nextURL = URL(string: next), isConsentHost(nextURL.host),
                       let cont = unwrapConsent(next) {
                        next = cont
                    }
                    if let nextURL = URL(string: next),
                       isMapsHost(nextURL.host ?? "", path: nextURL.path)
                        || isConsentHost(nextURL.host)
                        || isShort(nextURL) {
                        currentRaw = next
                        html = ""
                        continue
                    }
                }
                break
            } catch {
                break
            }
        }
        if let done = URL(string: final), isConsentHost(done.host), let cont = unwrapConsent(final) {
            final = cont
        }
        if let done = URL(string: final), isMapsHost(done.host ?? "", path: done.path) {
            let details = details(from: final)
            let page = hints(from: html)
            var name = details.name.isEmpty ? page.name : details.name
            if isConsentTitle(name) { name = "" }
            let split = splitMapsPlaceLabel(name)
            return Expanded(
                url: final,
                name: split.name,
                area: details.area.isEmpty ? split.area : details.area,
                dataId: details.dataId.isEmpty ? page.dataId : details.dataId,
                coords: details.coords.isEmpty ? page.coords : details.coords
            )
        }
        let page = hints(from: html)
        let split = splitMapsPlaceLabel(isConsentTitle(page.name) ? "" : page.name)
        return Expanded(url: raw, name: split.name, area: split.area, dataId: page.dataId, coords: page.coords)
    }

    private struct Details {
        var url = ""
        var name = ""
        var area = ""
        var dataId = ""
        var coords = ""
    }

    nonisolated private static func details(from raw: String) -> Details {
        guard let u = URL(string: raw), isMapsHost(u.host ?? "", path: u.path) else { return Details() }
        var result = Details(url: u.absoluteString)
        let path = u.path
        var label = ""
        if let regex = try? NSRegularExpression(pattern: #"/maps/(?:place|search)/([^/]+)"#),
           let match = regex.firstMatch(in: path, range: NSRange(path.startIndex..., in: path)),
           let range = Range(match.range(at: 1), in: path) {
            label = decodeMapsLabel(String(path[range]))
            if label.range(of: #"^(@|[-+]?\d+\.\d+,|place_id:)"#, options: .regularExpression) != nil { label = "" }
        }
        if label.isEmpty {
            let q = URLComponents(url: u, resolvingAgainstBaseURL: false)?
                .queryItems?
                .first { $0.name == "query" || $0.name == "q" }?
                .value ?? ""
            label = decodeMapsLabel(q)
        }
        let split = splitMapsPlaceLabel(label)
        result.name = split.name
        result.area = split.area
        if let id = raw.range(of: #"0x[0-9a-f]+(?::|%3a)0x[0-9a-f]+"#, options: [.regularExpression, .caseInsensitive]) {
            result.dataId = String(raw[id]).replacingOccurrences(of: "%3A", with: ":", options: .caseInsensitive)
        }
        if let match = path.range(of: #"@(-?\d+\.\d+),(-?\d+\.\d+)"#, options: .regularExpression) {
            let parts = String(path[match]).dropFirst().split(separator: ",")
            if parts.count >= 2 { result.coords = "\(parts[0]),\(parts[1])" }
        }
        return result
    }

    private struct Geo {
        var name = ""
        var area = ""
        var category = ""
        var coords = ""
    }

    nonisolated static func geocode(name: String, area: String, language: String) async -> [String: Any] {
        let geo = await nominatim(name: name, area: area, coords: "", language: language)
        return ["coords": geo?.coords ?? "", "name": geo?.name ?? name, "area": geo?.area ?? area]
    }

    nonisolated private static func nominatim(name: String, area: String = "", coords: String, language: String) async -> Geo? {
        let query = [name, area].map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }.joined(separator: ", ")
        if !query.isEmpty {
            var components = URLComponents(string: "https://nominatim.openstreetmap.org/search")!
            var items = [URLQueryItem(name: "q", value: query),
                         URLQueryItem(name: "format", value: "json"),
                         URLQueryItem(name: "limit", value: "1"),
                         URLQueryItem(name: "accept-language", value: language)]
            if coords.range(of: #"^-?\d+\.\d+,-?\d+\.\d+$"#, options: .regularExpression) != nil {
                let parts = coords.split(separator: ",")
                if let lat = Double(parts[0]), let lon = Double(parts[1]) {
                    items.append(URLQueryItem(name: "viewbox", value: "\(lon-0.02),\(lat+0.02),\(lon+0.02),\(lat-0.02)"))
                    items.append(URLQueryItem(name: "bounded", value: "0"))
                }
            }
            components.queryItems = items
            if let hit = await nominatimJSON(components.url) {
                if let list = hit as? [[String: Any]], let first = list.first {
                    var hitCoords = coords
                    if let lat = first["lat"] as? String, let lon = first["lon"] as? String {
                        hitCoords = "\(lat),\(lon)"
                    }
                    return Geo(name: first["name"] as? String ?? name,
                               area: first["display_name"] as? String ?? "",
                               category: (first["type"] as? String) ?? (first["class"] as? String) ?? "",
                               coords: hitCoords)
                }
            }
        }
        guard coords.range(of: #"^-?\d+\.\d+,-?\d+\.\d+$"#, options: .regularExpression) != nil else { return nil }
        let parts = coords.split(separator: ",")
        var components = URLComponents(string: "https://nominatim.openstreetmap.org/reverse")!
        components.queryItems = [
            URLQueryItem(name: "format", value: "json"),
            URLQueryItem(name: "accept-language", value: language),
            URLQueryItem(name: "lat", value: String(parts[0])),
            URLQueryItem(name: "lon", value: String(parts[1]))
        ]
        guard let dict = await nominatimJSON(components.url) as? [String: Any] else { return nil }
        return Geo(name: dict["name"] as? String ?? "",
                   area: dict["display_name"] as? String ?? "",
                   category: (dict["type"] as? String) ?? (dict["class"] as? String) ?? "",
                   coords: coords)
    }

    nonisolated private static func nominatimJSON(_ url: URL?) async -> Any? {
        guard let url else { return nil }
        do {
            let (data, response) = try await session.data(for: URLRequest(url: url))
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return nil }
            return try JSONSerialization.jsonObject(with: data)
        } catch {
            return nil
        }
    }
}
