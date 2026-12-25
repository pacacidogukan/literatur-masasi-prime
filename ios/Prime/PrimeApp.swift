import SwiftUI
import UserNotifications

@main
struct PrimeApp: App {
    @UIApplicationDelegateAdaptor(PrimePushDelegate.self) private var pushDelegate
    @State private var isLaunching = true
    @State private var usesRedHeader = false
    @State private var headerDimOpacity = 0.0
    @State private var couponSheetVisible = false
    var body: some Scene {
        WindowGroup {
            ZStack {
                Color(uiColor: couponSheetVisible ? .white : isLaunching ? PrimeSurface.redHeader : PrimeSurface.header)
                    .ignoresSafeArea(.container)
                PrimeWebView(isLaunching: $isLaunching, usesRedHeader: $usesRedHeader, headerDimOpacity: $headerDimOpacity, couponSheetVisible: $couponSheetVisible)
                    .ignoresSafeArea(.container, edges: .top)
            }
            // Keep the native view full-height so WebKit can handle keyboard occlusion once.
            .ignoresSafeArea(.keyboard, edges: .bottom)
            .preferredColorScheme(.light)
        }
    }
}

@MainActor
final class PrimePushDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    static weak var active: PrimePushDelegate?
    static let tokenChanged = Notification.Name("prime-push-token")
    static let campaignOpened = Notification.Name("prime-push-open")

    private(set) var token: String?
    private(set) var registrationFailed = false
    private var didRegister = false
    private var lastRegistration: TimeInterval = 0
    private let pendingKey = "prime-pending-push-campaign"

    private let eventKey = "prime-pending-event"
    private let historyKey = "prime-notification-history-v1"
    private let erasedKey = "prime-notification-erased-at"
    var pendingEvent: String? { UserDefaults.standard.string(forKey: eventKey) }

    // Persist device receipts independently of the user's current campaign filters.
    private struct Receipt: Codable, Sendable {
        let id: String
        let campaign: String
        let title: String
        let body: String
        let at: TimeInterval

        init?(_ note: UNNotification) {
            let content = note.request.content
            guard let key = content.userInfo["campaignId"] as? String,
                  key.range(of: "^[A-Za-z0-9_-]{1,128}$", options: .regularExpression) != nil else { return nil }
            campaign = key
            id = String(((content.userInfo["event"] as? String) ?? note.request.identifier).prefix(200))
            title = String(content.title.prefix(120))
            body = String(content.body.prefix(240))
            at = note.date.timeIntervalSince1970
        }
    }

    private var history: [Receipt] {
        guard let data = UserDefaults.standard.data(forKey: historyKey) else { return [] }
        return (try? JSONDecoder().decode([Receipt].self, from: data)) ?? []
    }

    @discardableResult private func remember(_ incoming: [Receipt]) -> [Receipt] {
        var items = history
        var ids = Set(items.map { $0.id })
        let cutoff = UserDefaults.standard.double(forKey: erasedKey)
        let extra = incoming.filter { $0.at > cutoff && !$0.id.isEmpty && ids.insert($0.id).inserted }
        if !extra.isEmpty {
            items.append(contentsOf: extra)
            items.sort { $0.at > $1.at }
            items = Array(items.prefix(500))
            if let data = try? JSONEncoder().encode(items) { UserDefaults.standard.set(data, forKey: historyKey) }
        }
        return items
    }

    // A delayed notification daemon must never block routing a tapped push.
    // Respond with the durable snapshot first, then notify WebKit of any new receipts.
    private var lastImport: TimeInterval = -60
    func inbox() -> [[String: Any]] {
        let now = ProcessInfo.processInfo.systemUptime
        if now - lastImport >= 1 {
            lastImport = now
            Task { @MainActor [weak self] in
                let delivered = await UNUserNotificationCenter.current().deliveredNotifications()
                guard let self, !delivered.isEmpty else { return }
                let before = self.history.map { $0.id }
                let after = self.remember(delivered.compactMap { Receipt($0) })
                if before != after.map({ $0.id }) {
                    NotificationCenter.default.post(name: Self.campaignOpened, object: nil)
                }
            }
        }
        return history.map {
            ["id": $0.id, "campaign": $0.campaign, "title": $0.title, "body": $0.body, "at": $0.at]
        }
    }

    var pendingCampaign: String? { UserDefaults.standard.string(forKey: pendingKey) }

    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        Self.active = self
        UNUserNotificationCenter.current().delegate = self
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--prime-ui-tests"),
           let fixture = ProcessInfo.processInfo.arguments.first(where: { $0.hasPrefix("--prime-push-campaign=") }) {
            routeCampaign(String(fixture.dropFirst("--prime-push-campaign=".count)))
        }
        #endif
        return true
    }

    func register(force: Bool = false) {
        let now = ProcessInfo.processInfo.systemUptime
        // Recover after APNs/network failures or a missing callback. Never re-prompt here.
        guard !didRegister || force || (token == nil && now - lastRegistration >= (registrationFailed ? 4 : 20)) else { return }
        lastRegistration = now
        didRegister = true
        registrationFailed = false
        UIApplication.shared.registerForRemoteNotifications()
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        let value = deviceToken.map { String(format: "%02x", $0) }.joined()
        let changed = token != value || registrationFailed
        token = value
        registrationFailed = false
        if changed { NotificationCenter.default.post(name: Self.tokenChanged, object: nil) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        guard !registrationFailed else { return }
        registrationFailed = true
        token = nil
        NotificationCenter.default.post(name: Self.tokenChanged, object: nil)
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        if let receipt = Receipt(notification) {
            await MainActor.run {
                self.remember([receipt])
                NotificationCenter.default.post(name: Self.campaignOpened, object: nil)
            }
        }
        return [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let id = response.notification.request.content.userInfo["campaignId"] as? String else { return }
        let receipt = Receipt(response.notification)
        await MainActor.run {
            if let receipt {
                self.remember([receipt])
                UserDefaults.standard.set(receipt.id, forKey: self.eventKey)
            }
            self.routeCampaign(id)
        }
    }

    private func routeCampaign(_ id: String) {
        guard id.range(of: "^[A-Za-z0-9_-]{1,128}$", options: .regularExpression) != nil else { return }
        UserDefaults.standard.set(id, forKey: pendingKey)
        NotificationCenter.default.post(name: Self.campaignOpened, object: nil)
    }

    func consume(_ id: String, event: String) {
        if pendingCampaign == id && (pendingEvent ?? "") == event {
            UserDefaults.standard.removeObject(forKey: pendingKey)
            UserDefaults.standard.removeObject(forKey: eventKey)
        }
    }

    func clear() {
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: erasedKey)
        for key in [pendingKey, eventKey, historyKey] { UserDefaults.standard.removeObject(forKey: key) }
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }

    static func permission(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .authorized, .provisional, .ephemeral: return "authorized"
        case .denied: return "denied"
        default: return "notDetermined"
        }
    }
}
