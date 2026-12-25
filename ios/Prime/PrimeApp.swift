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
        [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard response.actionIdentifier == UNNotificationDefaultActionIdentifier,
              let id = response.notification.request.content.userInfo["campaignId"] as? String else { return }
        await MainActor.run { self.routeCampaign(id) }
    }

    private func routeCampaign(_ id: String) {
        guard id.range(of: "^[A-Za-z0-9_-]{1,128}$", options: .regularExpression) != nil else { return }
        UserDefaults.standard.set(id, forKey: pendingKey)
        NotificationCenter.default.post(name: Self.campaignOpened, object: nil)
    }

    func consume(_ id: String) {
        if pendingCampaign == id { UserDefaults.standard.removeObject(forKey: pendingKey) }
    }

    func clear() { UserDefaults.standard.removeObject(forKey: pendingKey) }

    static func permission(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .authorized, .provisional, .ephemeral: return "authorized"
        case .denied: return "denied"
        default: return "notDetermined"
        }
    }
}
