import UIKit
import UniformTypeIdentifiers

final class ShareController: UIViewController {
    private let label = UILabel()
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        label.text = "正在接收地点…"
        label.numberOfLines = 0
        label.textAlignment = .center
        label.frame = view.bounds
        label.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(label)
        Task { await receive() }
    }

    private func receive() async {
        var parts = [String]()
        for case let item as NSExtensionItem in extensionContext?.inputItems ?? [] {
            if let text = item.attributedContentText?.string { parts.append(text) }
            for provider in item.attachments ?? [] {
                for type in [UTType.plainText, UTType.url] where provider.hasItemConformingToTypeIdentifier(type.identifier) {
                    let value = try? await provider.loadItem(forTypeIdentifier: type.identifier, options: nil)
                    if let url = value as? URL { parts.append(url.absoluteString) }
                    if let text = value as? String { parts.append(text) }
                }
            }
        }
        let text = parts.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
        if !text.isEmpty, let dir = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: "group.com.comexcyc.pocketplaces"),
           let _ = try? text.write(to: dir.appendingPathComponent(UUID().uuidString + ".share"), atomically: true, encoding: .utf8) {
            label.text = "已放入口袋 🐻\n打开「口袋好去处」即可查看"
        } else {
            label.text = "未能接收，请复制地图链接后手动添加"
        }
        try? await Task.sleep(nanoseconds: 1_600_000_000)
        extensionContext?.completeRequest(returningItems: nil)
    }
}
