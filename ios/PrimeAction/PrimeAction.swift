import WebKit
import SafariServices
import UniformTypeIdentifiers
import LinkPresentation
import Vision
import AVFoundation
import UIKit
import ImageIO

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

@MainActor final class ShareViewController: UIViewController, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private var web: WKWebView!
    private var token: String?
    private let network = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
    private var image: CGImage?
    private var metadata: LPMetadataProvider?
    private var previewURL: URL?
    private let accessID = UUID().uuidString
    private var closed = false
    override func viewDidLoad() {
        super.viewDidLoad()
        // Retire the previous persistent key on first use after upgrade.
        UserDefaults.standard.removeObject(forKey:"installation")
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addUserScript(WKUserScript(source: "window.primeShareMode=true", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "primeAPI")
        web = WKWebView(frame: view.bounds, configuration: config)
        view.backgroundColor = UIColor(red: 1, green: 49.0/255, blue: 49.0/255, alpha: 1)
        web.translatesAutoresizingMaskIntoConstraints = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.navigationDelegate = self
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor)
        ])
        guard let folder = Bundle.main.url(forResource:"Web", withExtension:nil) else { finish(); return }
        web.loadFileURL(folder.appendingPathComponent("index.html"), allowingReadAccessTo:folder)
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        decisionHandler(action.request.url?.isFileURL == true && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { finish() }
    private func finish() {
        guard !closed else { return }
        closed = true
        metadata?.cancel()
        previewURL = nil
        image = nil
        if let token, let url = URL(string:"https://prime-campaign-editor.pacacidogukan.chatgpt.site/api/mobile/logout") {
            var request = URLRequest(url:url, timeoutInterval:2)
            request.httpMethod = "POST"
            request.setValue(token, forHTTPHeaderField:"X-Prime-Mobile-Session")
            request.setValue("application/json", forHTTPHeaderField:"Content-Type")
            request.httpBody = Data("{}".utf8)
            self.token = nil
            // iOS may suspend the extension as soon as completeRequest returns.
            Task { @MainActor in
                _ = try? await self.network.data(for:request)
                self.completeClose()
            }
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: 2_500_000_000)
                self.completeClose()
            }
        } else { completeClose() }
    }
    private var completedClose = false
    private func completeClose() {
        guard !completedClose else { return }
        completedClose = true
        network.invalidateAndCancel()
        token = nil
        web?.configuration.userContentController.removeScriptMessageHandler(forName:"primeAPI", contentWorld:.page)
        extensionContext?.completeRequest(returningItems:nil)
    }
    private nonisolated static func thumbnail(_ url: URL, movie: Bool) -> CGImage? {
        if movie {
            let generator = AVAssetImageGenerator(asset: AVURLAsset(url:url))
            generator.appliesPreferredTrackTransform = true
            generator.maximumSize = CGSize(width:1400,height:1400)
            return (try? generator.copyCGImage(at:CMTime(seconds:1,preferredTimescale:600),actualTime:nil))
                ?? (try? generator.copyCGImage(at:.zero,actualTime:nil))
        }
        guard let source = CGImageSourceCreateWithURL(url as CFURL,nil) else { return nil }
        return CGImageSourceCreateThumbnailAtIndex(source,0,[
            kCGImageSourceCreateThumbnailFromImageAlways:true,kCGImageSourceCreateThumbnailWithTransform:true,
            kCGImageSourceThumbnailMaxPixelSize:1400] as CFDictionary)
    }
    private func picture(_ provider:NSItemProvider, _ type:UTType) async -> CGImage? {
        await withCheckedContinuation { continuation in
            provider.loadFileRepresentation(forTypeIdentifier:type.identifier) { url,_ in
                continuation.resume(returning:url.flatMap { Self.thumbnail($0,movie:type == .movie) })
            }
        }
    }
    private func readInput() async -> [String:String] {
        let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
        let providers = items.flatMap { $0.attachments ?? [] }
        var text = items.compactMap { $0.attributedContentText?.string }.joined(separator:" ")
        var link: URL?
        for type in [UTType.image,.movie] {
            if let provider = providers.first(where: { $0.hasItemConformingToTypeIdentifier(type.identifier) }) {
                image = await picture(provider,type)
                if image != nil { break }
            }
        }
        for p in providers.prefix(6) {
            if p.hasItemConformingToTypeIdentifier(UTType.url.identifier),
               let url = try? await p.loadItem(forTypeIdentifier:UTType.url.identifier,options:nil) as? URL { link = url }
            if p.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
               let value = try? await p.loadItem(forTypeIdentifier:UTType.plainText.identifier,options:nil) as? String {
                text += " " + String(value.prefix(2048))
            }
        }
        if link == nil, let detector = try? NSDataDetector(types:NSTextCheckingResult.CheckingType.link.rawValue) {
            link = detector.firstMatch(in:text,range:NSRange(text.startIndex...,in:text))?.url
        }
        if let url = link, ["https","http"].contains(url.scheme?.lowercased() ?? ""),url.host != nil,url.user == nil,url.password == nil {
            text += " " + (url.host ?? "") + " " + url.path
            if image == nil, url.scheme?.lowercased() == "https", url.port == nil || url.port == 443,
               let host = url.host?.lowercased(), host.contains("."),
               host.range(of:"^[a-z0-9.-]+[.][a-z]{2,}$", options:.regularExpression) != nil,
               ![".local",".internal",".localhost",".lan",".home"].contains(where:{host.hasSuffix($0)}),
               var clean = URLComponents(url:url,resolvingAgainstBaseURL:false) {
                clean.query = nil
                clean.fragment = nil
                previewURL = clean.url
            }
        }
        var result = output(text)
        if let url = previewURL { result["preview"] = url.absoluteString }
        return result
    }

    // Only the explicit preview button can consume the original, sanitized destination.
    private func fetchPreview() async -> [String:String] {
        guard !closed, let url = previewURL, image == nil else { return [:] }
        previewURL = nil
        let loader = LPMetadataProvider()
        metadata = loader
        loader.timeout = 8
        defer { metadata = nil }
        guard let info = try? await loader.startFetchingMetadata(for:url), !closed else { return [:] }
        if let provider = info.imageProvider { image = await picture(provider,.image) }
        return output(info.title ?? "")
    }
    private func output(_ text:String) -> [String:String] {
        var result = ["text":String(text.prefix(4096))]
        if let image, let bytes = UIImage(cgImage:image).jpegData(compressionQuality:0.86) {
            result["image"] = "data:image/jpeg;base64," + bytes.base64EncodedString()
        }
        return result
    }
    private nonisolated static func recognize(_ crop:CGImage) async -> String {
        let ocr = VNRecognizeTextRequest()
        ocr.recognitionLevel = .accurate
        ocr.usesLanguageCorrection = false
        ocr.recognitionLanguages = ["en-US","tr-TR"]
        try? VNImageRequestHandler(cgImage:crop,options:[:]).perform([ocr])
        return (ocr.results ?? []).compactMap { $0.topCandidates(1).first }.filter { $0.confidence >= 0.45 }.map { $0.string }.joined(separator:" ")
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let payload = message.body as? [String:Any],let path = payload["path"] as? String else { replyHandler(nil,"Geçersiz istek");return }
        let body = payload["body"] as? [String:Any] ?? [:]
        Task { @MainActor in
            func ok(_ result:[String:Any]) { replyHandler(["status":200,"data":result],nil) }
            do {
                guard !closed else { ok([:]); return }
                switch path {
                case "share/input": ok(await readInput())
                case "share/preview": ok(await fetchPreview())
                case "share/close": ok([:]);finish()
                case "share/scan":
                    guard let image,let box = body["box"] as? [Double],box.count == 4,
                          box.allSatisfy({ (0...1).contains($0) }) else { ok([:]);return }
                    let w = Double(image.width), h = Double(image.height)
                    guard let crop = image.cropping(to:CGRect(x:w*box[0],y:h*box[1],width:w*box[2],height:h*box[3]).integral) else { ok([:]);return }
                    ok(["text":await Self.recognize(crop)])
                case "open-external":
                    guard !closed, view.window != nil, presentedViewController == nil,
                          let link = body["url"] as? String, let url = URL(string: link),
                          url.scheme?.lowercased() == "https", url.host?.isEmpty == false,
                          url.user == nil, url.password == nil, url.port == nil || url.port == 443 else {
                        replyHandler(nil, "Kampanya sayfası açılamadı. Lütfen tekrar dene.")
                        return
                    }
                    let browser = SFSafariViewController(url: url)
                    browser.preferredControlTintColor = view.backgroundColor
                    browser.dismissButtonStyle = .close
                    present(browser, animated: true)
                    ok(["ok": true])
                case "copy":
                    if let text = body["text"] as? String { UIPasteboard.general.string = text }
                    ok(["ok":true])
                case "access","campaigns","reveal":
                    if path != "access" && token == nil { replyHandler(["status":401,"data":[:]],nil);return }
                    guard let url = URL(string:"https://prime-campaign-editor.pacacidogukan.chatgpt.site/api/mobile/"+path) else { throw URLError(.badURL) }
                    var request = URLRequest(url:url,timeoutInterval:18)
                    request.setValue("application/json",forHTTPHeaderField:"Accept")
                    if path != "campaigns" {
                        request.httpMethod = "POST"
                        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
                        let fields = path == "access" ? ["installationId":accessID] : ["id":body["id"] as? String ?? ""]
                        request.httpBody = try JSONSerialization.data(withJSONObject:fields)
                    }
                    if path != "access" { request.setValue(token,forHTTPHeaderField:"X-Prime-Mobile-Session") }
                    let (data,response) = try await network.data(for:request)
                    guard let http = response as? HTTPURLResponse, var json = try JSONSerialization.jsonObject(with:data) as? [String:Any] else { throw URLError(.badServerResponse) }
                    if path == "access" { token = json.removeValue(forKey:"sessionToken") as? String }
                    replyHandler(["status":http.statusCode,"data":json],nil)
                default: replyHandler(nil,"Desteklenmiyor")
                }
            } catch { replyHandler(nil,"Bağlantı kurulamadı") }
        }
    }
}
