import UIKit
import WebKit

@main
final class App: UIResponder, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting session: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: nil, sessionRole: session.role)
        config.delegateClass = PocketScene.self
        return config
    }
}

final class PocketScene: UIResponder, UIWindowSceneDelegate, WKNavigationDelegate, WKScriptMessageHandler, WKUIDelegate {
    var window: UIWindow?
    let web = WKWebView()
    let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.comexcyc.pocketplaces")
    var ready = false

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options: UIScene.ConnectionOptions) {
        guard let scene = scene as? UIWindowScene else { return }
        let paper = UIColor(red: 245 / 255, green: 235 / 255, blue: 216 / 255, alpha: 1)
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
            let script = WKUserScript(source: "window.deviceLanguage = " + serialized,
                                      injectionTime: .atDocumentStart, forMainFrameOnly: true)
            web.configuration.userContentController.addUserScript(script)
        }
        web.configuration.userContentController.add(self, name: "done")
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
        web.loadFileURL(url, allowingReadAccessTo: url)
    }
    func sceneDidBecomeActive(_ scene: UIScene) { drain() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        ready = true
        drain()
    }
    func drain() {
        guard ready, let dir, let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
        for file in files where file.pathExtension == "share" {
            if let text = try? String(contentsOf: file, encoding: .utf8) {
                web.callAsyncJavaScript("window.receive(id,text)", arguments: ["id":file.lastPathComponent,"text":text], in: nil, in: .page, completionHandler: nil)
            }
        }
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let dir, let id = message.body as? String, id.hasSuffix(".share"), UUID(uuidString: String(id.dropLast(6))) != nil else { return }
        try? FileManager.default.removeItem(at: dir.appendingPathComponent(id))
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
