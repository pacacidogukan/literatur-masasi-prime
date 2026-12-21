import SwiftUI
import WebKit
import UIKit
import AVFoundation


private final class PrimeBarcodeCamera: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    private let session = AVCaptureSession()
    private let queue = DispatchQueue(label: "prime.barcode.capture")
    private let preview = AVCaptureVideoPreviewLayer()
    private let guide = UIView()
    private let torch = UIButton(type: .system)
    private var camera: AVCaptureDevice?
    private var completion: ((String, String) -> Void)?

    static func open(from web: WKWebView?, reply: @escaping (Any?, String?) -> Void) {
        func done(_ state: String, _ code: String = "") {
            reply(["status": 200, "data": ["state": state, "code": code]], nil)
        }
        func presentScanner() {
            guard let presenter = web?.window?.rootViewController,
                  presenter.presentedViewController == nil,
                  UIApplication.shared.applicationState == .active else { done("unavailable"); return }
            let scanner = PrimeBarcodeCamera()
            scanner.modalPresentationStyle = .fullScreen
            scanner.completion = done
            presenter.present(scanner, animated: true)
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: presentScanner()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { allowed in
                DispatchQueue.main.async {
                    if allowed { presentScanner() } else { done("denied") }
                }
            }
        default: done("denied")
        }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        preview.videoGravity = .resizeAspectFill
        view.layer.addSublayer(preview)
        guide.layer.borderColor = UIColor.white.cgColor
        guide.layer.borderWidth = 2
        guide.layer.cornerRadius = 16
        guide.isUserInteractionEnabled = false
        view.addSubview(guide)
        let close = UIButton(type: .system)
        let manual = UIButton(type: .system)
        let hint = UILabel()
        hint.text = "Barkodu çerçeveye hizala"
        hint.textColor = .white
        hint.textAlignment = .center
        hint.numberOfLines = 0
        hint.backgroundColor = UIColor.black.withAlphaComponent(0.65)
        hint.font = .preferredFont(forTextStyle: .headline)
        hint.adjustsFontForContentSizeCategory = true
        close.setTitle("Kapat", for: .normal)
        manual.setTitle("Barkodu elle gir", for: .normal)
        torch.setTitle("Flaş", for: .normal)
        torch.isEnabled = false
        close.addTarget(self, action: #selector(cancelScan), for: .touchUpInside)
        manual.addTarget(self, action: #selector(manualScan), for: .touchUpInside)
        torch.addTarget(self, action: #selector(toggleLight), for: .touchUpInside)
        for button in [close, manual, torch] {
            button.backgroundColor = button === manual ? PrimeSurface.redHeader : UIColor.black.withAlphaComponent(0.65)
            button.setTitleColor(.white, for: .normal)
            button.titleLabel?.font = .preferredFont(forTextStyle: .body)
            button.layer.cornerRadius = 14
            button.heightAnchor.constraint(greaterThanOrEqualToConstant: 48).isActive = true
        }
        let row = UIStackView(arrangedSubviews: [close, torch])
        row.distribution = .fillEqually
        row.spacing = 12
        let safe = view.safeAreaLayoutGuide
        for item in [row, hint, manual] as [UIView] {
            item.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(item)
            NSLayoutConstraint.activate([
                item.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
                item.widthAnchor.constraint(lessThanOrEqualToConstant: 480),
                item.widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -32)
            ])
            let width = item.widthAnchor.constraint(equalTo: safe.widthAnchor, constant: -32)
            width.priority = .defaultHigh
            width.isActive = true
        }
        NSLayoutConstraint.activate([
            row.topAnchor.constraint(equalTo: safe.topAnchor, constant: 8),
            hint.topAnchor.constraint(equalTo: row.bottomAnchor, constant: 12),
            hint.heightAnchor.constraint(greaterThanOrEqualToConstant: 44),
            manual.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -16)
        ])
        NotificationCenter.default.addObserver(self, selector: #selector(cancelScan),
            name: UIApplication.didEnterBackgroundNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(failed),
            name: .AVCaptureSessionRuntimeError, object: session)
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device), session.canAddInput(input)
        else { DispatchQueue.main.async { self.failed() }; return }
        session.addInput(input)
        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else { DispatchQueue.main.async { self.failed() }; return }
        session.addOutput(output)
        let types: [AVMetadataObject.ObjectType] = [.ean8, .ean13, .itf14]
        output.metadataObjectTypes = types.filter { output.availableMetadataObjectTypes.contains($0) }
        guard !output.metadataObjectTypes.isEmpty else { DispatchQueue.main.async { self.failed() }; return }
        output.setMetadataObjectsDelegate(self, queue: .main)
        preview.session = session
        camera = device
        torch.isEnabled = device.hasTorch
        torch.isHidden = !device.hasTorch
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard completion != nil, camera != nil else { failed(); return }
        queue.async { [session] in session.startRunning() }
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview.frame = view.bounds
        let width = min(460, view.safeAreaLayoutGuide.layoutFrame.width * 0.86)
        let height = min(width * 0.52, view.bounds.height * 0.32)
        guide.frame = CGRect(x: view.bounds.midX - width/2, y: view.bounds.midY - height/2, width: width, height: height)
        if let raw = view.window?.windowScene?.interfaceOrientation.rawValue,
           let orientation = AVCaptureVideoOrientation(rawValue: raw),
           preview.connection?.isVideoOrientationSupported == true {
            preview.connection?.videoOrientation = orientation
        }
    }

    @objc private func toggleLight() {
        guard let device = camera, device.isTorchAvailable else { return }
        do {
            try device.lockForConfiguration()
            defer { device.unlockForConfiguration() }
            device.torchMode = device.isTorchActive ? .off : .on
            torch.setTitle(device.torchMode == .on ? "Flaşı kapat" : "Flaş", for: .normal)
        } catch { torch.isEnabled = false }
    }
    @objc private func manualScan() { finish("manual") }
    @objc private func cancelScan() { finish("cancel") }
    @objc private func failed() { DispatchQueue.main.async { self.finish("unavailable") } }
    private func finish(_ state: String, _ value: String = "") {
        guard let callback = completion else { return }
        completion = nil
        NotificationCenter.default.removeObserver(self)
        queue.async { [session] in session.stopRunning() }
        dismiss(animated: true) { callback(state, value) }
    }
    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        for object in objects {
            guard let item = preview.transformedMetadataObject(for: object) as? AVMetadataMachineReadableCodeObject,
                  guide.frame.contains(CGPoint(x: item.bounds.midX, y: item.bounds.midY)),
                  let value = item.stringValue else { continue }
            finish("read", value)
            return
        }
    }
}

enum PrimeSurface {
    static let redHeader = UIColor(red: 1, green: 49.0 / 255.0, blue: 49.0 / 255.0, alpha: 1)
    // Matches --ps-header-bg (#f7f7f8) in the bundled web interface.
    static let header = UIColor(red: 247.0 / 255.0, green: 247.0 / 255.0,
                                blue: 248.0 / 255.0, alpha: 1)
}

// The regular safe area excludes system bars, but window controls also occupy
// a corner region on iPad. Keep the custom web header below that region.
final class PrimeWebContainer: UIView {
    let webView: WKWebView
    private let headerSurface = UIView()
    private let headerShade = UIView()
    private var previousTopInset: CGFloat?
    private var contentTopGuide: UILayoutGuide {
        if #available(iOS 26.0, *) { return layoutGuide(for: .safeArea(cornerAdaptation: .vertical)) }
        return safeAreaLayoutGuide
    }
    init(webView: WKWebView) {
        self.webView = webView
        super.init(frame: .zero)
        backgroundColor = PrimeSurface.header
        headerSurface.isUserInteractionEnabled = false
        headerSurface.translatesAutoresizingMaskIntoConstraints = false
        headerShade.backgroundColor = .black
        headerShade.frame = headerSurface.bounds
        headerShade.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        headerSurface.addSubview(headerShade)
        addSubview(headerSurface)
        addSubview(webView)
        webView.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            headerSurface.topAnchor.constraint(equalTo: topAnchor),
            headerSurface.leadingAnchor.constraint(equalTo: leadingAnchor),
            headerSurface.trailingAnchor.constraint(equalTo: trailingAnchor),
            headerSurface.bottomAnchor.constraint(equalTo: contentTopGuide.topAnchor),
            webView.topAnchor.constraint(equalTo: topAnchor),
            webView.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: safeAreaLayoutGuide.bottomAnchor)
        ])
    }
    func updateSurface(isLaunching: Bool, redHeader: Bool, dimOpacity: Double) {
        backgroundColor = isLaunching ? PrimeSurface.redHeader : PrimeSurface.header
        headerSurface.backgroundColor = isLaunching || redHeader ? PrimeSurface.redHeader : PrimeSurface.header
        headerShade.alpha = dimOpacity
    }

    override func layoutSubviews() {
        super.layoutSubviews()
        syncWebTopInset()
    }

    func syncWebTopInset(force: Bool = false) {
        let inset = max(0, contentTopGuide.layoutFrame.minY - bounds.minY)
        guard force || previousTopInset != inset else { return }
        previousTopInset = inset
        webView.evaluateJavaScript("document.documentElement.style.setProperty('--prime-native-top', '\(inset)px')", completionHandler: nil)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
}

struct PrimeWebView: UIViewRepresentable {
    @Binding var isLaunching: Bool
    @Binding var usesRedHeader: Bool
    @Binding var headerDimOpacity: Double
    @Binding var couponSheetVisible: Bool
    func makeCoordinator() -> Coordinator { Coordinator(isLaunching: $isLaunching, usesRedHeader: $usesRedHeader, headerDimOpacity: $headerDimOpacity, couponSheetVisible: $couponSheetVisible) }
    func makeUIView(context: Context) -> PrimeWebContainer {
        let configuration = WKWebViewConfiguration()
        configuration.ignoresViewportScaleLimits = false
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests") {
            configuration.userContentController.addUserScript(WKUserScript(source: """
            window.addEventListener('error',e=>window.webkit.messageHandlers.primeAPI.postMessage({path:'uitest/trace',body:{error:e.message,line:e.lineno}}).catch(()=>{}));
            ['click','pointerdown','pointerup','touchstart','touchend'].forEach(kind=>document.addEventListener(kind, e => {
              const el=e.target.closest('[data-action]');
              window.webkit.messageHandlers.primeAPI.postMessage({path:'uitest/trace',body:{kind,action:el?.dataset.action||e.target.tagName,x:e.clientX??e.changedTouches?.[0]?.clientX,y:e.clientY??e.changedTouches?.[0]?.clientY,hit:document.elementFromPoint(e.clientX??e.changedTouches?.[0]?.clientX,e.clientY??e.changedTouches?.[0]?.clientY)?.outerHTML.slice(0,240)}}).catch(()=>{});
            },true));
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            if ProcessInfo.processInfo.arguments.contains("--reset-test-state") {
                SecureStore.clear("session")
                // Reset in the app after launch; simctl pbcopy can time out
                // while the simulator's pasteboard service is still starting.
                UIPasteboard.general.string = "prime-ci-empty"
                UserDefaults(suiteName: "PrimeUITests")?.removePersistentDomain(forName: "PrimeUITests")
                configuration.userContentController.addUserScript(WKUserScript(source: "localStorage.clear();", injectionTime: .atDocumentStart, forMainFrameOnly: true))
            }
        }
        #endif
        configuration.userContentController.addUserScript(WKUserScript(
            source: "document.documentElement.classList.add('prime-native-edge')",
            injectionTime: .atDocumentEnd, forMainFrameOnly: true
        ))
        configuration.userContentController.addScriptMessageHandler(context.coordinator, contentWorld: .page, name: "primeAPI")
        let view = WKWebView(frame: .zero, configuration: configuration)
        context.coordinator.observeForeground(view)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.scrollView.bounces = false
        view.scrollView.pinchGestureRecognizer?.isEnabled = false
        view.allowsLinkPreview = false
        view.allowsBackForwardNavigationGestures = false
        if let root = Bundle.main.url(forResource: "Web", withExtension: nil),
           FileManager.default.fileExists(atPath: root.appendingPathComponent("index.html").path) {
            context.coordinator.webRoot = root.standardizedFileURL
            view.loadFileURL(root.appendingPathComponent("index.html"), allowingReadAccessTo: root)
        }
        let container = PrimeWebContainer(webView: view)
        container.updateSurface(isLaunching: isLaunching, redHeader: usesRedHeader, dimOpacity: headerDimOpacity)
        return container
    }
    func updateUIView(_ container: PrimeWebContainer, context: Context) {
        context.coordinator.isLaunching = $isLaunching
        context.coordinator.usesRedHeader = $usesRedHeader
        context.coordinator.headerDimOpacity = $headerDimOpacity
        context.coordinator.couponSheetVisible = $couponSheetVisible
        container.updateSurface(isLaunching: isLaunching, redHeader: usesRedHeader, dimOpacity: headerDimOpacity)
    }
    static func dismantleUIView(_ container: PrimeWebContainer, coordinator: Coordinator) {
        let view = container.webView
        view.configuration.userContentController.removeScriptMessageHandler(forName: "primeAPI", contentWorld: .page)
        view.navigationDelegate = nil
        view.uiDelegate = nil
        coordinator.stopObservingForeground()
        view.stopLoading()
    }

    final class Coordinator: NSObject, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
        var isLaunching: Binding<Bool>
        var usesRedHeader: Binding<Bool>
        var headerDimOpacity: Binding<Double>
        var couponSheetVisible: Binding<Bool>
        init(isLaunching: Binding<Bool>, usesRedHeader: Binding<Bool>, headerDimOpacity: Binding<Double>, couponSheetVisible: Binding<Bool>) {
            self.isLaunching = isLaunching
            self.usesRedHeader = usesRedHeader
            self.headerDimOpacity = headerDimOpacity
            self.couponSheetVisible = couponSheetVisible
            super.init()
        }
        private weak var foregroundWebView: WKWebView?
        func observeForeground(_ view: WKWebView) {
            foregroundWebView = view
            NotificationCenter.default.addObserver(self, selector: #selector(refreshOnForeground),
                name: UIApplication.didBecomeActiveNotification, object: nil)
        }
        func stopObservingForeground() {
            NotificationCenter.default.removeObserver(self, name: UIApplication.didBecomeActiveNotification, object: nil)
            foregroundWebView = nil
        }
        @objc private func refreshOnForeground() {
            foregroundWebView?.evaluateJavaScript("document.dispatchEvent(new Event('prime-foreground'))", completionHandler: nil)
        }
        var webRoot: URL?
        private let apiRoot = URL(string: "https://prime-campaign-editor.pacacidogukan.chatgpt.site/api/mobile/")!
        private let redirectGuard = PrimeAPIRedirectPolicy()
        private lazy var session: URLSession = {
            let config = URLSessionConfiguration.ephemeral
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests") {
                config.protocolClasses = [PrimeUITestProtocol.self]
            }
            #endif
            config.timeoutIntervalForRequest = 20
            config.httpShouldSetCookies = false
            config.urlCache = nil
            return URLSession(configuration: config, delegate: redirectGuard, delegateQueue: nil)
        }()
        private let methods = ["feedback":"POST","analytics/events":"POST","me":"GET", "access":"POST", "campaigns":"GET", "reveal":"POST",
            "notifications":"GET", "notifications/read":"POST", "notifications/preference":"POST", "logout":"POST", "delete-account":"POST"]

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage,
                                   replyHandler: @escaping (Any?, String?) -> Void) {
            guard message.frameInfo.isMainFrame,
                  let source = message.frameInfo.request.url, isLocal(source),
                  let payload = message.body as? [String: Any], let path = payload["path"] as? String else {
                replyHandler(nil, "Bu sayfaya erişim izni verilmedi."); return
            }
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests") {
                trace(["request": path, "body": path == "uitest/trace" ? (payload["body"] ?? "") : ""])
                if path == "uitest/trace" { replyHandler(["status":200, "data":["ok":true]], nil); return }
            }
            #endif
            if path == "barcode/scan" {
                DispatchQueue.main.async { PrimeBarcodeCamera.open(from: message.webView, reply: replyHandler) }
                return
            }
            if path == "barcode/settings" {
                DispatchQueue.main.async {
                    guard let url = URL(string: UIApplication.openSettingsURLString) else {
                        replyHandler(nil, "Ayarlar açılamadı."); return
                    }
                    UIApplication.shared.open(url, options: [:]) { opened in
                        replyHandler(["status":200, "data":["opened":opened]], nil)
                    }
                }
                return
            }
            if path == "ui/launch-state" {
                guard let body = payload["body"] as? [String: Any], let visible = body["visible"] as? Bool else {
                    replyHandler(nil, "Geçersiz ekran durumu."); return
                }
                let redHeader = body["redHeader"] as? Bool ?? false
                let couponSheetVisible = body["couponSheetVisible"] as? Bool ?? false
                let dimOpacity = body["dimOpacity"] as? Double ?? ((body["dimmed"] as? Bool == true) ? 0.4 : 0)
                Task { @MainActor in
                    self.isLaunching.wrappedValue = visible
                    self.usesRedHeader.wrappedValue = redHeader
                    self.headerDimOpacity.wrappedValue = min(1, max(0, dimOpacity))
                    self.couponSheetVisible.wrappedValue = couponSheetVisible
                    replyHandler(["status":200, "data":["ok":true]], nil)
                }
                return
            }
            if path == "ui/voiceover" {
                Task { @MainActor in
                    replyHandler(["status":200, "data":["enabled":UIAccessibility.isVoiceOverRunning]], nil)
                }
                return
            }
            if path == "ui/app-info" {
                let info = Bundle.main.infoDictionary ?? [:]
                replyHandler(["status":200, "data":[
                    "version":info["CFBundleShortVersionString"] as? String ?? "",
                    "build":info["CFBundleVersion"] as? String ?? "",
                    "date":info["PrimeReleaseDate"] as? String ?? ""
                ]], nil)
                return
            }
            if path == "contact-email" {
                let body = payload["body"] as? [String: Any] ?? [:]
                let subject = body["subject"] as? String ?? "Prime iletişim"
                let message = body["message"] as? String ?? ""
                let email = body["email"] as? String ?? ""
                guard subject.count <= 100, message.count <= 2000, email.count <= 254 else {
                    replyHandler(nil, "Mesaj bilgileri geçersiz."); return
                }
                var components = URLComponents()
                components.scheme = "mailto"
                components.path = "marka@literaturmasasi.com"
                components.queryItems = [
                    URLQueryItem(name: "subject", value: "Prime · " + subject),
                    URLQueryItem(name: "body", value: message + (email.isEmpty ? "" : "\n\nE-posta: " + email))
                ]
                guard let url = components.url else { replyHandler(nil, "E-posta bağlantısı açılamadı."); return }
                Task { @MainActor in
                    UIApplication.shared.open(url) { opened in
                        if opened { replyHandler(["status":200, "data":["ok":true]], nil) }
                        else { replyHandler(nil, "E-posta uygulamanı açamadık. marka@literaturmasasi.com adresine yazabilirsin.") }
                    }
                }
                return
            }
            if path == "share-campaign" {
                guard let body = payload["body"] as? [String: Any],
                      let text = body["text"] as? String, !text.isEmpty, text.count <= 2000,
                      let value = body["url"] as? String, value.count <= 2048,
                      let url = URL(string: value), url.scheme?.lowercased() == "https",
                      let host = url.host, !host.isEmpty, url.user == nil, url.password == nil else {
                    replyHandler(nil, "Kampanya paylaşım bilgisi geçersiz."); return
                }
                Task { @MainActor in
                    guard let view = message.webView,
                          let presenter = view.window?.rootViewController,
                          presenter.presentedViewController == nil else {
                        replyHandler(nil, "Paylaşım ekranı açılamadı."); return
                    }
                    let activity = UIActivityViewController(activityItems: [text, url], applicationActivities: nil)
                    if let popover = activity.popoverPresentationController {
                        popover.sourceView = view
                        popover.sourceRect = CGRect(x: view.bounds.maxX - 56, y: 8, width: 44, height: 44)
                        popover.permittedArrowDirections = .up
                    }
                    presenter.present(activity, animated: true) {
                        replyHandler(["status":200, "data":["ok":true]], nil)
                    }
                }
                return
            }
            if path == "open-external" {
                guard let body = payload["body"] as? [String: Any],
                      let value = body["url"] as? String, value.count <= 2048,
                      let url = URL(string: value), url.scheme?.lowercased() == "https",
                      let host = url.host, !host.isEmpty, url.user == nil, url.password == nil else {
                    replyHandler(nil, "Kampanyanın web adresi geçerli değil."); return
                }
                let fallback = (body["fallback"] as? String).flatMap { URL(string: $0) }.flatMap { home in
                    home.scheme == "https" && home.host == host && home.port == url.port &&
                    home.user == nil && home.password == nil &&
                    (home.path.isEmpty || home.path == "/") && home.query == nil && home.fragment == nil ? home : nil
                }
                #if DEBUG
                if host == "example.com", ProcessInfo.processInfo.arguments.contains("--prime-ui-tests"), let view = message.webView {
                    let label = UILabel(frame: CGRect(x: 8, y: 95, width: 360, height: 24))
                    label.accessibilityIdentifier = "prime-test-external-url"
                    label.text = url.absoluteString
                    (view.window ?? view).addSubview(label)
                    replyHandler(["status":200, "data":["ok":true]], nil)
                    return
                }
                #endif
                Task { @MainActor in
                    var target = url
                    if let fallback, await Self.destinationUnavailable(url) {
                        target = fallback
                    }
                    var opened = await UIApplication.shared.open(target, options: [:])
                    if !opened, let fallback, target != fallback {
                        target = fallback
                        opened = await UIApplication.shared.open(target, options: [:])
                    }
                    #if DEBUG
                    if opened, ProcessInfo.processInfo.arguments.contains("--prime-ui-tests"), let view = message.webView {
                        let container = view.window ?? view
                        let label = UILabel(frame: CGRect(x: 8, y: 95, width: 360, height: 24))
                        label.accessibilityIdentifier = "prime-test-external-url"
                        label.text = target.absoluteString
                        container.addSubview(label)
                    }
                    #endif
                    if opened { replyHandler(["status":200, "data":["ok":true]], nil) }
                    else { replyHandler(nil, "Web sitesi açılamadı. Lütfen tekrar dene.") }
                }
                return
            }
            if path == "copy" {
                guard let body = payload["body"] as? [String: Any], let text = body["text"] as? String, text.count <= 1000 else {
                    replyHandler(nil, "Kopyalanacak metin geçersiz."); return
                }
                UIPasteboard.general.string = text
                #if DEBUG
                if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests"), let view = message.webView {
                    trace(["pasteboard": UIPasteboard.general.string ?? "EMPTY"])
                    let container = view.window ?? view
                    let label = (container.viewWithTag(9364) as? UILabel) ?? UILabel(frame: CGRect(x: 8, y: 65, width: 300, height: 24))
                    label.tag = 9364
                    label.accessibilityIdentifier = "prime-test-clipboard"
                    label.text = UIPasteboard.general.string ?? "EMPTY"
                    label.backgroundColor = .white
                    label.isUserInteractionEnabled = false
                    container.addSubview(label)
                }
                #endif
                replyHandler(["status":200, "data":["ok":true]], nil); return
            }
            guard let method = methods[path] else { replyHandler(nil, "İşlem desteklenmiyor."); return }
            let requestBody = payload["body"] as? [String: Any] ?? [:]
            Task { @MainActor in
                var body = requestBody
                do {
                    if path == "access" { body["installationId"] = try SecureStore.installationID() }
                    if path == "reveal", var analytics = body["analytics"] as? [String: Any] { analytics["version"] = "\(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") (\(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""))"; body["analytics"] = analytics }
                    if path == "analytics/events" || path == "feedback" { body["version"] = "\(Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "") (\(Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? ""))" }
                    var request = URLRequest(url: apiRoot.appendingPathComponent(path))
                    request.httpMethod = method
                    request.setValue("application/json", forHTTPHeaderField: "Accept")
                    if method == "POST" {
                        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                        request.httpBody = try JSONSerialization.data(withJSONObject: body)
                    }
                    let requestToken = SecureStore.read("session")
                    if path == "campaigns", requestToken == nil {
                        replyHandler(["status":401, "data":["error":"Oturum gerekli."]], nil)
                        return
                    }
                    if let requestToken { request.setValue(requestToken, forHTTPHeaderField: "X-Prime-Mobile-Session") }
                    let (data, response) = try await session.data(for: request)
                    guard let http = response as? HTTPURLResponse,
                          http.value(forHTTPHeaderField: "Content-Type")?.contains("application/json") == true,
                          var result = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
                        throw BridgeError.invalidResponse
                    }
                    if (200..<300).contains(http.statusCode), path == "access" {
                        guard let token = result.removeValue(forKey: "sessionToken") as? String else { throw BridgeError.invalidResponse }
                        try SecureStore.write(token, account: "session")
                    }
                    if path == "delete-account", (200..<300).contains(http.statusCode), result["deleted"] as? Bool == true {
                        SecureStore.clear("session")
                        SecureStore.clear("installation")
                    }
                    let invalidSession = http.statusCode == 401 || (path == "me" && result["authorized"] as? Bool == false)
                    if path == "logout" || (invalidSession && requestToken == SecureStore.read("session")) {
                        SecureStore.clear("session")
                    }
                    if path == "reveal", (200..<300).contains(http.statusCode) {
                        UINotificationFeedbackGenerator().notificationOccurred(.success)
                    }
                    replyHandler(["status":http.statusCode, "data":result], nil)
                } catch {
                    if path == "logout" { SecureStore.clear("session") }
                    #if DEBUG
                    if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests") {
                        replyHandler(nil, "UI test: \(error.localizedDescription)"); return
                    }
                    #endif
                    replyHandler(nil, "Bağlantı kurulamadı. İnternet bağlantını kontrol edip tekrar dene.")
                }
            }
        }
        #if DEBUG
        private func trace(_ event: [String: Any]) {
            guard let root = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
                  let data = try? JSONSerialization.data(withJSONObject: event),
                  let text = String(data: data, encoding: .utf8) else { return }
            let file = root.appendingPathComponent("ui-trace.log")
            if !FileManager.default.fileExists(atPath: file.path) {
                FileManager.default.createFile(atPath: file.path, contents: nil)
            }
            guard let handle = try? FileHandle(forWritingTo: file) else { return }
            defer { try? handle.close() }
            do {
                try handle.seekToEnd()
                try handle.write(contentsOf: Data((text + "\\n").utf8))
            } catch { return }
        }
        #endif
        private static func destinationUnavailable(_ url: URL) async -> Bool {
            let configuration = URLSessionConfiguration.ephemeral
            configuration.timeoutIntervalForRequest = 3
            configuration.timeoutIntervalForResource = 4
            let session = URLSession(configuration: configuration)
            defer { session.finishTasksAndInvalidate() }
            var request = URLRequest(url: url)
            request.httpMethod = "HEAD"
            guard let (_, response) = try? await session.data(for: request),
                  let http = response as? HTTPURLResponse else { return false }
            // Stores can block HEAD while allowing browser navigation.
            return [404, 410].contains(http.statusCode)
        }
        private func isLocal(_ url: URL) -> Bool {
            guard url.isFileURL, let root = webRoot else { return false }
            return url.standardizedFileURL.path.hasPrefix(root.path + "/")
        }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            (webView.superview as? PrimeWebContainer)?.syncWebTopInset(force: true)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
            if isLocal(url) { decisionHandler(.allow); return }
            if navigationAction.navigationType == .linkActivated, url.scheme == "https" { UIApplication.shared.open(url) }
            decisionHandler(.cancel)
        }
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                     for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if navigationAction.navigationType == .linkActivated,
               let url = navigationAction.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
            return nil
        }
        enum BridgeError: Error { case invalidResponse }
    }
}

private final class PrimeAPIRedirectPolicy: NSObject, URLSessionTaskDelegate {
    // Only this verified alias migration belongs to the same Prime gateway.
    // Never follow arbitrary redirects with the installation session token.
    static func verifiedRequest(original: URLRequest?, response: HTTPURLResponse, destination: URLRequest) -> URLRequest? {
        guard let original = original, let from = original.url, let target = destination.url,
              let responseURL = response.url,
              [301,302,303,307,308].contains(response.statusCode),
              from.scheme == "https", responseURL.scheme == "https", target.scheme == "https",
              from.host == "prime-campaign-editor.sunlitcreek513.chatgpt.site",
              responseURL.host == from.host,
              target.host == "prime-campaign-editor.pacacidogukan.chatgpt.site",
              from.port == nil, target.port == nil,
              from.user == nil, from.password == nil, target.user == nil, target.password == nil,
              from.query == nil, from.fragment == nil, target.query == nil, target.fragment == nil,
              from.path.hasPrefix("/api/mobile/"), from.path == target.path, responseURL.path == from.path
        else { return nil }
        var verified = original
        verified.url = target
        // 301/302 can otherwise turn an access POST into a GET. Preserve the exact request.
        return verified
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        guard let verified = Self.verifiedRequest(original: task.originalRequest, response: response, destination: request)
        else { completionHandler(nil); return }
        completionHandler(verified)
    }
}
