import UIKit
import Vision
import UniformTypeIdentifiers

final class ShareController: UIViewController {
    private let label = UILabel()
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        label.text = message("正在接收…", "Receiving…", "A receber…", "Recibiendo…")
        label.numberOfLines = 0
        label.textAlignment = .center
        label.frame = view.bounds
        label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(label)
        Task { await receive() }
    }

    private func receive() async {
        var parts = [String]()
        var screenshot = false
        for case let item as NSExtensionItem in extensionContext?.inputItems ?? [] {
            if let text = item.attributedContentText?.string { parts.append(text) }
            for provider in item.attachments ?? [] {
                if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
                    screenshot = true
                    label.text = message("正在识别截图…", "Reading screenshot…", "A ler captura…", "Leyendo captura…")
                    let data: Data? = await withCheckedContinuation { continuation in
                        provider.loadDataRepresentation(forTypeIdentifier: UTType.image.identifier) { data, _ in
                            continuation.resume(returning: data)
                        }
                    }
                    let result = await Task.detached { Self.readText(data) }.value
                    parts = [result]
                    break
                }
                for type in [UTType.plainText, UTType.url] where provider.hasItemConformingToTypeIdentifier(type.identifier) {
                    let value = try? await provider.loadItem(forTypeIdentifier: type.identifier, options: nil)
                    if let url = value as? URL { parts.append(url.absoluteString) }
                    if let text = value as? String { parts.append(text) }
                }
            }
            if screenshot { break }
        }
        let text = parts.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        if (screenshot || !text.isEmpty), let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.comexcyc.pocketplaces"),
           let _ = try? text.write(to: dir.appendingPathComponent(UUID().uuidString + (screenshot ? ".note.share" : ".share")), atomically: true, encoding: .utf8) {
            label.text = screenshot
                ? message("打开口袋好去处核对摘记", "Open Pocket Places to check your note", "Abra Pocket Places para rever a nota", "Abre Pocket Places para revisar la nota")
                : message("已放入口袋", "Saved to Pocket Places", "Guardado", "Guardado")
        } else {
            label.text = message("未能接收，请重试", "Please share again", "Tente novamente", "Vuelve a intentarlo")
        }
        try? await Task.sleep(nanoseconds: 1_600_000_000)
        extensionContext?.completeRequest(returningItems: nil)
    }

    private func message(_ zh: String, _ en: String, _ pt: String, _ es: String) -> String {
        let code = String((Locale.preferredLanguages.first ?? "en").prefix(2))
        return ["zh": zh, "pt": pt, "es": es][code] ?? en
    }

    nonisolated private static func readText(_ data: Data?) -> String {
        guard let data else { return "" }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.automaticallyDetectsLanguage = true
        do {
            try VNImageRequestHandler(data: data, options: [:]).perform([request])
            let lines = request.results?.compactMap { $0.topCandidates(1).first?.string } ?? []
            return String(lines.joined(separator: "\n").prefix(12000))
        } catch { return "" }
    }
}
