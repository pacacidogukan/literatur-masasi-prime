#if DEBUG
import Foundation

// Only enabled explicitly by UI tests. All requests are intercepted; no live API is used.
final class PrimeUITestProtocol: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool {
        !ProcessInfo.processInfo.arguments.contains("--prime-live-check")
    }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        let defaults = UserDefaults(suiteName: "PrimeUITests")!
        var bytes = request.httpBody ?? Data()
        if let stream = request.httpBodyStream {
            stream.open(); defer { stream.close() }
            var buffer = [UInt8](repeating: 0, count: 4096)
            while stream.hasBytesAvailable {
                let count = stream.read(&buffer, maxLength: buffer.count)
                if count <= 0 { break }; bytes.append(contentsOf: buffer.prefix(count))
            }
        }
        let body = (try? JSONSerialization.jsonObject(with: bytes)) as? [String: Any] ?? [:]
        let route = request.url!.path.components(separatedBy: "/api/mobile/").last!
        let authorized = request.value(forHTTPHeaderField: "X-Prime-Mobile-Session") == "ui-test-session"
        var status = 200
        var result: [String: Any] = ["ok": true]
        if route == "me" { result = ["authorized": authorized, "owner": false] }
        else if route == "access" {
            if body["installationId"] as? String != nil { result = ["sessionToken": "ui-test-session"] }
            else { status = 403; result = ["error": "Kod geçersiz."] }
        } else if !authorized { status = 401; result = ["error": "Oturum gerekli."] }
        else if route == "campaigns" {
            var campaigns: [[String: Any]] = [["id": "solgar", "productCategories": ["supplements"], "name": "Solgar", "hasCode": 1, "asset": "solgar.png",
                "offer": "Test ayrıcalığı", "tag": "Test markası", "type": "Vitamin",
                "photo": "solgar-detail.jpg", "channel": "https://example.com/prime-test", "description": "Test kampanyası açıklaması",
                "conditions": "Yalnızca otomatik test verisi.", "publishedAt": 1732975200, "lastSourceScannedAt": 1733061600, "lastSourceVerifiedAt": 1733061660, "expires": 2000000000, "demo": 0], ["id":"no-code", "productCategories":["care"], "name":"Test Markası", "asset":"solgar.png", "photo":"solgar-detail.jpg", "offer":"Kod gerektirmeyen ayrıcalık", "description":"Kodsuz test kampanyası", "conditions":"Test koşulları", "channel":"https://example.com/no-code", "hasCode":0, "expires":2000000000, "demo":0]]
            if ProcessInfo.processInfo.arguments.contains("--prime-expiry-fixtures") {
                campaigns[0]["expires"] = 0
                campaigns[0]["estimatedExpires"] = 1733061600
                campaigns[0]["expiryPrecision"] = "estimate"
                campaigns[1]["expires"] = 1733061600
                campaigns[1]["offer"] = "Kesin süresi dolan kampanya"
            }
            if ProcessInfo.processInfo.arguments.contains("--prime-photo-campaign") {
                campaigns.append(["id":"bioderma-test","productCategories":["care"],"name":"Bioderma",
                    "asset":"solgar.png","offer":"Bioderma test kampanyası","description":"Marka eşleştirme testi",
                    "channel":"https://example.com/bioderma","hasCode":0,"expires":0,"demo":0])
            }
            let noCodes = ProcessInfo.processInfo.arguments.contains("--prime-no-code-campaigns")
            result = ["campaigns": noCodes ? campaigns.filter { $0["hasCode"] as? Int == 0 } : campaigns]
        } else if route == "reveal" { result = ["code": "SPRING26", "demo": 0] }
        else if route == "notifications" {
            result = ["enabled": true, "notifications": [["id": "test-notice", "title": "Test bildirimi",
                "body": "Okundu durumunu kontrol et.", "created": 1792150000,
                "is_read": defaults.bool(forKey: "read") ? 1 : 0]]]
        } else if route == "notifications/read" {
            if ProcessInfo.processInfo.arguments.contains("--fail-notification-read") {
                status = 503; result = ["error": "Test: bildirim kaydedilemedi."]
            } else { defaults.set(true, forKey: "read"); result = ["ok": true, "is_read": 1] }
        } else if route == "push/sync" {
            result = ["registered": body["enabled"] as? Bool == true]
        } else if route == "delete-account" {
            result = ["ok": true, "deleted": true]
        } else if route != "logout" && route != "notifications/preference" {
            status = 404; result = ["error": "Bilinmeyen test isteği."]
        }
        let data = try! JSONSerialization.data(withJSONObject: result)
        let response = HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: "HTTP/1.1",
            headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: data)
        client?.urlProtocolDidFinishLoading(self)
    }
}
#endif
