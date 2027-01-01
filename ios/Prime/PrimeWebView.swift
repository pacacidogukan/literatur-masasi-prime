import SwiftUI
import WebKit
import UserNotifications
import UIKit
import AVFoundation


import Vision
import PhotosUI
import ImageIO
import CoreText

// Photos never enter the network session. Downsample before decoding full-resolution camera data.
private enum PrimePhotoAnalysis {
    static let queue = DispatchQueue(label: "prime.local.brand", qos: .userInitiated)
    static let root = Bundle.main.url(forResource: "Web", withExtension: nil)
    static func image(_ data: Data, maxSize: Int) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil) else { return nil }
        return CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: maxSize
        ] as CFDictionary)
    }

    #if DEBUG
    static let references: [String: String] = {
        guard let url = root?.appendingPathComponent("scan-references.json"),
              let data = try? Data(contentsOf: url),
              let refs = try? JSONDecoder().decode([String:String].self, from: data) else { return [:] }
        return refs
    }()
    #endif

    static func process(_ data: Data, completion: @escaping ([String:Any]) -> Void) {
        queue.async {
            let response: [String:Any] = autoreleasepool {
                guard let input = image(data, maxSize: 1800) else { return ["state":"unavailable"] }
                do {
                    let ocr = VNRecognizeTextRequest()
                    ocr.recognitionLevel = .accurate
                    ocr.usesLanguageCorrection = false
                    ocr.minimumTextHeight = 0.008
                    let available = try ocr.supportedRecognitionLanguages()
                    let languages = ["en-US","tr-TR","fr-FR"].filter { available.contains($0) }
                    if !languages.isEmpty { ocr.recognitionLanguages = languages }
                    try VNImageRequestHandler(cgImage: input, options: [:]).perform([ocr])
                    let lines = (ocr.results ?? []).compactMap { $0.topCandidates(1).first }
                        .filter { $0.confidence >= 0.45 }.map { $0.string }
                    return ["state":"read","text":String(lines.joined(separator:" ").prefix(4096))]
                } catch { return ["state":"unavailable"] }
            }
            DispatchQueue.main.async { completion(response) }
        }
    }
}

private final class PrimePhotoPicker: NSObject, PHPickerViewControllerDelegate {
    private var reply: (([String:Any]) -> Void)?
    func open(_ web: WKWebView?, reply: @escaping ([String:Any]) -> Void) {
        guard self.reply == nil, let host = web?.window?.rootViewController,
              host.presentedViewController == nil else { reply(["state":"unavailable"]); return }
        self.reply = reply
        var config = PHPickerConfiguration()
        config.filter = .images
        config.selectionLimit = 1
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        picker.isModalInPresentation = true
        host.present(picker, animated: true)
    }
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        guard let callback = reply else { return }
        reply = nil
        picker.dismiss(animated: true) {
            guard let provider = results.first?.itemProvider else { callback(["state":"cancel"]); return }
            provider.loadDataRepresentation(forTypeIdentifier: "public.image") { data, _ in
                guard let data = data else {
                    DispatchQueue.main.async { callback(["state":"unavailable"]) }
                    return
                }
                PrimePhotoAnalysis.process(data, completion: callback)
            }
        }
    }
}

private final class PrimeProductCamera: UIViewController, AVCapturePhotoCaptureDelegate {
    private let session = AVCaptureSession()
    private let output = AVCapturePhotoOutput()
    private let queue = DispatchQueue(label: "prime.photo.capture")
    private let preview = AVCaptureVideoPreviewLayer()
    private let finder = UIView()
    private let corners = CAShapeLayer()
    private let capture = UIButton(type: .system)
    private var completion: ((String, Data?) -> Void)?
    private var ready = false

    static func open(from web: WKWebView?, reply: @escaping (String, Data?) -> Void) {
        func presentCamera() {
            guard let host = web?.window?.rootViewController, host.presentedViewController == nil,
                  UIApplication.shared.applicationState == .active else { reply("unavailable",nil); return }
            let camera = PrimeProductCamera()
            camera.modalPresentationStyle = .fullScreen
            camera.completion = reply
            host.present(camera, animated: true)
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: presentCamera()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { allowed in
                DispatchQueue.main.async {
                    if allowed { presentCamera() } else { reply("denied",nil) }
                }
            }
        default: reply("denied",nil)
        }
    }

    private func outfit(_ size: CGFloat, medium: Bool = false) -> UIFont {
        guard let url = PrimePhotoAnalysis.root?.appendingPathComponent("Outfit.ttf"),
              let provider = CGDataProvider(url: url as CFURL), let cg = CGFont(provider) else {
            return .systemFont(ofSize: size, weight: medium ? .medium : .regular)
        }
        let base = CTFontCreateWithGraphicsFont(cg, size, nil, nil) as UIFont
        let descriptor = base.fontDescriptor.addingAttributes([UIFontDescriptor.AttributeName(rawValue:kCTFontVariationAttribute as String):[0x77676874: medium ? 500 : 400]])
        return UIFont(descriptor: descriptor, size: size)
    }
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = PrimeSurface.header
        let safe = view.safeAreaLayoutGuide
        let bar = UIView()
        bar.backgroundColor = PrimeSurface.redHeader
        let label = UILabel()
        label.text = "Fotoğrafla Ara"
        label.font = outfit(16, medium: true)
        label.textColor = .white
        let close = UIButton(type: .system)
        close.setImage(UIImage(systemName: "chevron.left"), for: .normal)
        close.tintColor = .white
        close.accessibilityLabel = "Geri"
        close.addTarget(self, action: #selector(cancel), for: .touchUpInside)
        finder.clipsToBounds = true
        finder.layer.cornerRadius = 17
        finder.backgroundColor = .black
        preview.videoGravity = .resizeAspectFill
        finder.layer.addSublayer(preview)
        corners.fillColor = UIColor.clear.cgColor
        corners.strokeColor = UIColor.white.cgColor
        corners.lineWidth = 2
        finder.layer.addSublayer(corners)
        let hint = UILabel()
        hint.text = "Marka adı çerçevede net görünsün."
        hint.textAlignment = .center
        hint.textColor = UIColor(red:116/255.0,green:120/255.0,blue:127/255.0,alpha:1)
        hint.font = outfit(14)
        hint.numberOfLines = 0
        let gallery = UIButton(type: .system)
        for (button, text, symbol) in [(capture,"Fotoğraf çek","camera"),(gallery,"Galeriden seç","photo")] {
            var config = UIButton.Configuration.plain()
            config.title = text
            config.image = UIImage(systemName: symbol)
            config.imagePadding = 8
            config.baseForegroundColor = button === capture ? .white : UIColor(red:52/255.0,green:54/255.0,blue:58/255.0,alpha:1)
            let font = outfit(14, medium: true)
            config.titleTextAttributesTransformer = UIConfigurationTextAttributesTransformer { initial in
                var updated = initial
                updated.font = font
                return updated
            }
            button.configuration = config
            button.layer.cornerRadius = 14
        }
        capture.backgroundColor = PrimeSurface.redHeader
        capture.isEnabled = false
        capture.addTarget(self, action: #selector(shoot), for: .touchUpInside)
        gallery.addTarget(self, action: #selector(choose), for: .touchUpInside)
        for item in [bar,label,close,finder,hint,capture,gallery] as [UIView] {
            view.addSubview(item)
            item.translatesAutoresizingMaskIntoConstraints = false
        }
        let width = finder.widthAnchor.constraint(equalTo: safe.widthAnchor, constant:-28)
        width.priority = .defaultHigh
        let height = finder.heightAnchor.constraint(equalTo: safe.heightAnchor, multiplier:0.538)
        height.priority = .defaultHigh
        NSLayoutConstraint.activate([
            bar.leadingAnchor.constraint(equalTo:view.leadingAnchor), bar.trailingAnchor.constraint(equalTo:view.trailingAnchor),
            bar.topAnchor.constraint(equalTo:view.topAnchor), bar.bottomAnchor.constraint(equalTo:safe.topAnchor,constant:60),
            label.centerXAnchor.constraint(equalTo:safe.centerXAnchor),label.centerYAnchor.constraint(equalTo:safe.topAnchor,constant:30),
            close.leadingAnchor.constraint(equalTo:safe.leadingAnchor,constant:12),close.centerYAnchor.constraint(equalTo:label.centerYAnchor),
            close.widthAnchor.constraint(equalToConstant:44),close.heightAnchor.constraint(equalToConstant:44),
            finder.centerXAnchor.constraint(equalTo:safe.centerXAnchor), finder.topAnchor.constraint(equalTo:bar.bottomAnchor,constant:24),
            width,height, finder.widthAnchor.constraint(lessThanOrEqualToConstant:652),
            finder.widthAnchor.constraint(lessThanOrEqualTo:safe.widthAnchor,constant:-28),
            hint.topAnchor.constraint(equalTo:finder.bottomAnchor,constant:16),hint.centerXAnchor.constraint(equalTo:finder.centerXAnchor),
            hint.widthAnchor.constraint(equalTo:finder.widthAnchor),
            capture.topAnchor.constraint(equalTo:hint.bottomAnchor,constant:16),capture.centerXAnchor.constraint(equalTo:finder.centerXAnchor),
            capture.widthAnchor.constraint(equalTo:finder.widthAnchor),capture.heightAnchor.constraint(equalToConstant:49),
            gallery.topAnchor.constraint(equalTo:capture.bottomAnchor,constant:6),gallery.centerXAnchor.constraint(equalTo:finder.centerXAnchor),
            gallery.heightAnchor.constraint(equalToConstant:48),gallery.bottomAnchor.constraint(lessThanOrEqualTo:safe.bottomAnchor,constant:-8)
        ])
        NotificationCenter.default.addObserver(self, selector:#selector(cancel),name:UIApplication.didEnterBackgroundNotification,object:nil)
        NotificationCenter.default.addObserver(self, selector:#selector(failed),name:.AVCaptureSessionRuntimeError,object:session)
        guard let device = AVCaptureDevice.default(for:.video),
              let input = try? AVCaptureDeviceInput(device:device), session.canAddInput(input) else { return }
        session.addInput(input)
        guard session.canAddOutput(output) else { return }
        session.addOutput(output)
        preview.session = session
        ready = true
    }
    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview.frame = finder.bounds
        corners.frame = finder.bounds
        let path = UIBezierPath()
        for x: CGFloat in [19, finder.bounds.width-19] {
            for y: CGFloat in [19, finder.bounds.height-19] {
                path.move(to:CGPoint(x:x+(x==19 ? 30 : -30),y:y))
                path.addLine(to:CGPoint(x:x,y:y))
                path.addLine(to:CGPoint(x:x,y:y+(y==19 ? 30 : -30)))
            }
        }
        corners.path = path.cgPath
        if let raw = view.window?.windowScene?.interfaceOrientation.rawValue,
           let orientation = AVCaptureVideoOrientation(rawValue:raw) {
            for connection in [preview.connection,output.connection(with:.video)].compactMap({ $0 }) where connection.isVideoOrientationSupported {
                connection.videoOrientation = orientation
            }
        }
    }
    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard ready else { failed(); return }
        queue.async { [session] in
            session.startRunning()
            DispatchQueue.main.async { [weak self] in
                guard let self = self, self.completion != nil else { return }
                if session.isRunning { self.capture.isEnabled = true } else { self.failed() }
            }
        }
    }
    @objc private func shoot() {
        guard capture.isEnabled else { return }
        capture.isEnabled = false
        output.capturePhoto(with:AVCapturePhotoSettings(),delegate:self)
    }
    func photoOutput(_ output: AVCapturePhotoOutput, didFinishProcessingPhoto photo: AVCapturePhoto, error: Error?) {
        let data = error == nil ? photo.fileDataRepresentation() : nil
        DispatchQueue.main.async { self.finish(data == nil ? "unavailable" : "photo",data) }
    }
    @objc private func cancel() { finish("cancel") }
    @objc private func choose() { finish("gallery") }
    @objc private func failed() { DispatchQueue.main.async { self.finish("unavailable") } }
    private func finish(_ state:String,_ data:Data? = nil) {
        guard let callback = completion else { return }
        completion = nil
        NotificationCenter.default.removeObserver(self)
        queue.async { [session] in session.stopRunning() }
        dismiss(animated:true) { callback(state,data) }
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
        var showTour = true
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests") {
            showTour = ProcessInfo.processInfo.arguments.contains("--prime-tour")
        }
        #endif
        if showTour {
            configuration.userContentController.addUserScript(WKUserScript(source: "window.primeTour=true", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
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
        private let photoPicker = PrimePhotoPicker()
        private weak var foregroundWebView: WKWebView?
        func observeForeground(_ view: WKWebView) {
            foregroundWebView = view
            NotificationCenter.default.addObserver(self, selector: #selector(openPhotoSearch),
                name: PrimePushDelegate.photoOpened, object: nil)
            NotificationCenter.default.addObserver(self, selector: #selector(refreshOnForeground),
                name: UIApplication.didBecomeActiveNotification, object: nil)
            NotificationCenter.default.addObserver(self, selector: #selector(pushTokenChanged),
                name: PrimePushDelegate.tokenChanged, object: nil)
            NotificationCenter.default.addObserver(self, selector: #selector(pushCampaignOpened),
                name: PrimePushDelegate.campaignOpened, object: nil)
        }
        @MainActor @objc private func openPhotoSearch() {
            guard PrimePushDelegate.photoRequested, let web = foregroundWebView,
                  let url = web.url, isLocal(url), !web.isLoading else { return }
            PrimePushDelegate.photoRequested = false
            let allowed = AVCaptureDevice.authorizationStatus(for: .video) == .authorized
            web.evaluateJavaScript("window.primeWidgetScan(\(allowed))", completionHandler: nil)
        }
        func stopObservingForeground() {
            NotificationCenter.default.removeObserver(self, name: PrimePushDelegate.photoOpened, object: nil)
            NotificationCenter.default.removeObserver(self, name: UIApplication.didBecomeActiveNotification, object: nil)
            NotificationCenter.default.removeObserver(self, name: PrimePushDelegate.tokenChanged, object: nil)
            NotificationCenter.default.removeObserver(self, name: PrimePushDelegate.campaignOpened, object: nil)
            foregroundWebView = nil
        }
        @objc private func refreshOnForeground() {
            foregroundWebView?.evaluateJavaScript("document.dispatchEvent(new Event('prime-foreground'))", completionHandler: nil)
        }
        @objc private func pushTokenChanged() {
            foregroundWebView?.evaluateJavaScript("document.dispatchEvent(new Event('prime-push-token'))", completionHandler: nil)
        }
        @objc private func pushCampaignOpened() {
            foregroundWebView?.evaluateJavaScript("document.dispatchEvent(new Event('prime-push-open'))", completionHandler: nil)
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
            "notifications":"GET", "notifications/read":"POST", "notifications/preference":"POST", "push/sync":"POST", "logout":"POST", "delete-account":"POST"]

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
            if ["push/state", "push/enable", "push/settings", "push/pending", "push/consumed"].contains(path) {
                Task { @MainActor in
                    let center = UNUserNotificationCenter.current()
                    let body = payload["body"] as? [String: Any]
                    switch path {
                    case "push/settings":
                        guard let url = URL(string: UIApplication.openSettingsURLString),
                              await UIApplication.shared.open(url) else {
                            replyHandler(nil, "Ayarlar açılamadı."); return
                        }
                        replyHandler(["status": 200, "data": ["ok": true]], nil)
                    case "push/pending":
                        let delegate = PrimePushDelegate.active
                        var receipts = delegate?.inbox() ?? []
                        #if DEBUG
                        let args = ProcessInfo.processInfo.arguments
                        if args.contains("--prime-ui-tests"), args.contains("--prime-inbox-fixture") {
                            let now = Date().timeIntervalSince1970
                            receipts = [0, 1].map { index -> [String: Any] in
                                ["id": "solgar:publish:\(index)", "campaign": "solgar",
                                 "title": "Solgar", "body": "Test ayrıcalığı", "at": now - Double(index)]
                            }
                        }
                        #endif
                        let result: [String: Any] = ["campaignId": delegate?.pendingCampaign ?? "",
                            "event": delegate?.pendingEvent ?? "", "receipts": receipts]
                        replyHandler(["status": 200, "data": result], nil)
                    case "push/consumed":
                        if let id = body?["campaignId"] as? String { PrimePushDelegate.active?.consume(id, event: body?["event"] as? String ?? "") }
                        replyHandler(["status": 200, "data": ["ok": true]], nil)
                    default:
                        #if DEBUG
                        if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests") {
                            let initial = path == "push/state" && ProcessInfo.processInfo.arguments.contains("--prime-first-push")
                            replyHandler(["status": 200, "data": ["permission": initial ? "notDetermined" : "authorized"]], nil)
                            return
                        }
                        #endif
                        var settings = await center.notificationSettings()
                        if path == "push/enable", settings.authorizationStatus == .notDetermined {
                            do { _ = try await center.requestAuthorization(options: [.alert, .badge, .sound]) }
                            catch { replyHandler(nil, "Bildirim izni alınamadı."); return }
                            settings = await center.notificationSettings()
                        }
                        let permission = PrimePushDelegate.permission(settings.authorizationStatus)
                        if path == "push/enable", permission == "authorized" { PrimePushDelegate.active?.register(force: true) }
                        replyHandler(["status": 200, "data": ["permission": permission]], nil)
                    }
                }
                return
            }
            if path == "scan/camera" || path == "scan/gallery" {
                let web = message.webView
                DispatchQueue.main.async { [photoPicker] in
                    let done: ([String:Any]) -> Void = { value in
                        replyHandler(["status":200,"data":value], nil)
                    }
                    #if DEBUG
                    if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests") {
                        if path == "scan/camera" { done(["state":"denied"]); return }
                        // Simulators have no camera. Use the bundled official-store sample as image input.
                        guard let base64 = PrimePhotoAnalysis.references["sensibio"],
                              let bytes = Data(base64Encoded:base64) else { done(["state":"unavailable"]); return }
                        PrimePhotoAnalysis.process(bytes) { response in
                            var fixture = response
                            // Stable OCR transcript for the tiny label on the reference thumbnail.
                            fixture["text"] = "BIODERMA Sensibio Gel Moussant 500 ml"
                            done(fixture)
                        }
                        return
                    }
                    #endif
                    if path == "scan/gallery" { photoPicker.open(web,reply:done); return }
                    PrimeProductCamera.open(from:web) { state,data in
                        if state == "gallery" { photoPicker.open(web,reply:done) }
                        else if let data = data { PrimePhotoAnalysis.process(data,completion:done) }
                        else { done(["state":state]) }
                    }
                }
                return
            }
            if path == "scan/settings" {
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
                    if value == "https://apps.apple.com/tr/app/id6823890365?action=write-review",
                       await Self.destinationUnavailable(url) {
                        replyHandler(["status":404, "data":["error":"App Store değerlendirme sayfası henüz açık değil. Görüşünü Geri Bildirim ve Öneriler bölümünden iletebilirsin."]], nil)
                        return
                    }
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
                    var pushPermission: String?
                    if path == "push/sync" {
                        let center = UNUserNotificationCenter.current()
                        let permission = PrimePushDelegate.permission(await center.notificationSettings().authorizationStatus)
                        let enabled = body["enabled"] as? Bool == true
                        let push = PrimePushDelegate.active
                        #if DEBUG
                        let testing = ProcessInfo.processInfo.arguments.contains("--prime-ui-tests")
                        #else
                        let testing = false
                        #endif
                        if enabled && permission == "authorized" && !testing {
                            push?.register()
                            if push?.token == nil {
                                replyHandler(["status": 200, "data": [
                                    "permission": permission,
                                    "pending": push?.registrationFailed != true,
                                    "unavailable": push?.registrationFailed == true
                                ]], nil)
                                return
                            }
                        }
                        pushPermission = testing ? "authorized" : permission
                        body["installationId"] = try SecureStore.installationID()
                        body["enabled"] = enabled && (permission == "authorized" || testing)
                        body["token"] = body["enabled"] as? Bool == true ? push?.token : nil
                    }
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
                        PrimePushDelegate.active?.clear()
                    }
                    let invalidSession = http.statusCode == 401 || (path == "me" && result["authorized"] as? Bool == false)
                    if path == "logout" || (invalidSession && requestToken == SecureStore.read("session")) {
                        SecureStore.clear("session")
                    }
                    if path == "reveal", (200..<300).contains(http.statusCode) {
                        UINotificationFeedbackGenerator().notificationOccurred(.success)
                    }
                    if let pushPermission { result["permission"] = pushPermission }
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
            Task { @MainActor in self.openPhotoSearch() }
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
