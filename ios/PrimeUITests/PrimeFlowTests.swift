import XCTest
import UIKit

final class PrimeFlowTests: XCTestCase {
    let app = XCUIApplication()
    override func setUpWithError() throws {
        continueAfterFailure = false
        app.launchArguments = ["--prime-ui-tests", "--reset-test-state"]
        app.launch()
    }
    func testFirstLaunchNinePages() {
        app.terminate()
        app.launchArguments.append("--prime-tour")
        app.launch()
        XCTAssertTrue(button("Atla").waitForExistence(timeout: 20))
        for _ in 0..<8 { tap("Devam") }
        tap("Başla")
        home()
        relaunch()
        home()
        XCTAssertFalse(button("Atla").exists)
    }
    func testFirstLaunchCampaignChoice() {
        app.terminate()
        app.launchArguments.append("--prime-first-push")
        app.launch()
        XCTAssertTrue(button("Bildirimleri aç").waitForExistence(timeout: 20))
        tap("Şimdi değil")
        home()
        XCTAssertFalse(button("Şimdi değil").exists)
        tap("Profili aç")
        XCTAssertTrue(button("Geri").waitForExistence(timeout: 10))
    }

    @MainActor
    func testPhotoWidgetRoute() throws {
        guard #available(iOS 17.0, *) else { throw XCTSkip("Widget requires iOS 17") }
        let route = try XCTUnwrap(URL(string: "lmprime://photo-search"))
        home()
        app.terminate()
        app.open(route)
        if UIDevice.current.userInterfaceIdiom == .pad {
            home()
            XCTAssertFalse(button("Galeriden seç").exists)
            return
        }
        XCTAssertTrue(button("Galeriden seç").waitForExistence(timeout: 45), app.debugDescription)
        tap("Geri")
        home()
        XCUIDevice.shared.press(.home)
        app.open(route)
        XCTAssertTrue(button("Kamerayı aç").waitForExistence(timeout: 20), app.debugDescription)
        XCTAssertTrue(button("Galeriden seç").exists)
    }

    func testPrimeProductPhotoFlow() {
        app.terminate()
        app.launchArguments.append("--prime-photo-campaign")
        app.launch()
        home()
        tap("Fotoğrafla Ara")
        XCTAssertTrue(button("Galeriden seç").waitForExistence(timeout: 10))
        tap("Kamerayı aç")
        XCTAssertTrue(button("Ayarları aç").waitForExistence(timeout: 10))
        tap("Galeriden seç")
        let result = app.webViews.staticTexts["Marka Kampanyaları"].firstMatch
        XCTAssertTrue(result.waitForExistence(timeout: 40), app.debugDescription)
        XCTAssertTrue(app.webViews.staticTexts["Bioderma"].firstMatch.exists)
        XCTAssertTrue(button("Bioderma: Bioderma test kampanyası").exists)
        tap("Geri")
        tap("Geri")
        XCTAssertTrue(button("Profili aç").waitForExistence(timeout: 10))
        for tab in ["Markalar","Kampanyalar"] {
            tap(tab)
            tap("Fotoğrafla Ara")
            XCTAssertTrue(button("Kamerayı aç").waitForExistence(timeout: 10))
            tap("Geri")
            XCTAssertTrue(button("Fotoğrafla Ara").waitForExistence(timeout: 10))
        }
    }
    func button(_ label: String) -> XCUIElement { app.webViews.buttons[label].firstMatch }
    func tap(_ label: String) {
        let element = button(label)
        XCTAssertTrue(element.waitForExistence(timeout: 15), "Missing button: \(label)")
        if ["Fotoğrafla Ara","Kamerayı aç","Galeriden seç"].contains(label) || label == "Profili aç" || label == "Geri" || label.contains(" favori kampanya") {
            // WKWebView accessibility activation can miss controls on iPad.
            // Touch the element itself so window positioning is respected.
            element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        } else {
            element.tap()
        }
    }
    func toggleFavorite(_ label: String) {
        let element = app.webViews.switches[label].firstMatch
        XCTAssertTrue(element.waitForExistence(timeout: 15), app.debugDescription)
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: element.frame.midX, dy: element.frame.midY)).tap()
        let nextLabel = label.contains("favorilerden çıkar")
            ? label.replacingOccurrences(of: "favorilerden çıkar", with: "favorilere ekle")
            : label.replacingOccurrences(of: "favorilere ekle", with: "favorilerden çıkar")
        XCTAssertTrue(app.webViews.switches[nextLabel].firstMatch.waitForExistence(timeout: 15),
                      "Favorite state did not change after the tap.")
    }
    func login() { home() }
    func relaunch() {
        app.terminate()
        app.launchArguments.removeAll { $0 == "--reset-test-state" }
        app.launch()
    }
    func home() { XCTAssertTrue(button("Ana Sayfa").waitForExistence(timeout: 45), app.debugDescription) }
    func openInbox() {
        home()
        tap("Profili aç")
        // VoiceOver appends the live count to each navigation label.
        for title in ["Bildirimleri Yönet", "Tüm Bildirimler"] {
            let row = app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", title)).firstMatch
            XCTAssertTrue(row.waitForExistence(timeout: 15))
            row.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }
    }
    func openSolgarCampaign() {
        tap("Markalar")
        tap("Solgar kampanyalarını aç")
        XCTAssertTrue(app.webViews.staticTexts["Marka Kampanyaları"].waitForExistence(timeout: 15))
        XCTAssertEqual(app.webViews.switches.matching(NSPredicate(format: "label CONTAINS %@", "favorilere")).count, 0)
        tap("Solgar: Test ayrıcalığı")
    }
    func testBottomNavigationDoubleTapsDoNotZoom() {
        home()
        let labels = ["Ana Sayfa", "Markalar", "Kampanyalar", "Favoriler"]
        let web = app.webViews.firstMatch
        func point(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
            app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: x, dy: y))
        }
        func settle() {
            // Wait through WebKit's double-tap recognition and zoom animation.
            let pause = expectation(description: "Smart zoom settled")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { pause.fulfill() }
            wait(for: [pause], timeout: 2)
        }
        for label in labels {
            tap(label)
            let before = labels.map { button($0).frame }
            let frame = web.frame
            var points = [CGPoint(x: frame.minX + 2, y: before[0].midY),
                          CGPoint(x: frame.maxX - 2, y: before[0].midY),
                          CGPoint(x: frame.midX, y: frame.maxY - 2)]
            for i in 0..<3 {
                points.append(CGPoint(x: (before[i].maxX + before[i+1].minX)/2, y: before[i].midY))
            }
            for p in points {
                point(p.x, p.y).doubleTap(); settle()
                for (i, name) in labels.enumerated() {
                    let after = button(name).frame
                    XCTAssertEqual(after.width, before[i].width, accuracy: 1, "Zoom after blank-area tap: \(label)")
                    XCTAssertEqual(after.minX, before[i].minX, accuracy: 1)
                    XCTAssertEqual(after.minY, before[i].minY, accuracy: 1)
                }
            }
            button(label).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).doubleTap()
            settle()
            XCTAssertEqual(button(label).frame.width, before[labels.firstIndex(of: label)!].width, accuracy: 1)
        }
        tap("Markalar")
        XCTAssertTrue(button("Solgar kampanyalarını aç").waitForExistence(timeout: 15))
        tap("Favoriler")
        XCTAssertTrue(app.webViews.staticTexts["Henüz favorin yok"].waitForExistence(timeout: 15))
        tap("Ana Sayfa"); home()
    }
    func testAppScreensKeepTheirScaleDuringPinchAndLongPress() {
        home()
        let web = app.webViews.firstMatch
        let nav = button("Ana Sayfa")
        for label in ["Ana Sayfa", "Markalar", "Kampanyalar", "Favoriler"] {
            tap(label)
            let before = nav.frame
            XCTAssertFalse(before.isEmpty, label)
            func assertScaleIsUnchanged() {
                XCTAssertTrue(nav.exists, "\(label): \(app.debugDescription)")
                let after = nav.frame
                XCTAssertEqual(after.width, before.width, accuracy: 1, label)
                XCTAssertEqual(after.minX, before.minX, accuracy: 1, label)
                XCTAssertEqual(after.minY, before.minY, accuracy: 1, label)
            }

            web.pinch(withScale: 1.6, velocity: 1)
            assertScaleIsUnchanged()
            web.pinch(withScale: 0.65, velocity: -1)
            assertScaleIsUnchanged()
            web.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.34))
                .press(forDuration: 1.0)
            assertScaleIsUnchanged()
        }
        tap("Markalar")
        XCTAssertTrue(button("Solgar kampanyalarını aç").waitForExistence(timeout: 15))
    }

    func testBrandCampaignLongPressDoesNotOfferSystemCopy() {
        home()
        tap("Markalar")
        tap("Solgar kampanyalarını aç")
        let header = app.webViews.staticTexts["Marka Kampanyaları"].firstMatch
        XCTAssertTrue(header.waitForExistence(timeout: 15))
        let targets = [
            header.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)),
            app.webViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.34))
        ]
        for target in targets {
            target.press(forDuration: 1.0)
            for title in ["Copy", "Kopyala"] {
                XCTAssertFalse(app.menuItems[title].exists)
                XCTAssertFalse(app.buttons[title].exists)
            }
        }
        tap("Geri")
        XCTAssertTrue(button("Solgar kampanyalarını aç").waitForExistence(timeout: 15))
    }

    private func assertNoProfileKeyboardBackdrop(above keyboard: CGRect) throws {
        let screenshot = try XCTUnwrap(XCUIScreen.main.screenshot().image.cgImage)
        let bounds = app.frame
        let scaleX = CGFloat(screenshot.width) / bounds.width
        let scaleY = CGFloat(screenshot.height) / bounds.height
        // Sample both outer gutters above the keyboard. Red behind the page
        // spans these gutters, while the inset Save button does not.
        let bottom = keyboard.minY - bounds.minY - 4
        let top = max(135, bottom - 155)
        guard bottom - top >= 70 else { return }
        let rowCount = 64
        var gutters: [[UInt8]] = []
        for position: CGFloat in [0.035, 0.965] {
            let region = CGRect(x: (bounds.width * position - 2) * scaleX,
                                y: top * scaleY, width: 4 * scaleX,
                                height: (bottom - top) * scaleY).integral
            let strip = try XCTUnwrap(screenshot.cropping(to: region))
            var pixels = [UInt8](repeating: 0, count: rowCount * 4)
            try pixels.withUnsafeMutableBytes { bytes in
                let context = try XCTUnwrap(CGContext(data: bytes.baseAddress, width: 1, height: rowCount,
                    bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(),
                    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue))
                context.draw(strip, in: CGRect(x: 0, y: 0, width: 1, height: CGFloat(rowCount)))
            }
            gutters.append(pixels)
        }
        var consecutiveRedRows = 0
        for row in 0..<rowCount {
            let redAcrossPage = gutters.allSatisfy { pixels in
                let offset = row * 4
                return pixels[offset] > 200 && pixels[offset + 1] < 95 && pixels[offset + 2] < 95
            }
            consecutiveRedRows = redAcrossPage ? consecutiveRedRows + 1 : 0
            XCTAssertLessThan(consecutiveRedRows, 12, "The profile exposed a full-width red band above the keyboard.")
        }
    }

    func testProfileNamePersists() throws {
        login(); tap("Profili aç"); tap("Profili düzenle")
        let expectedName = "Test Kullanıcısı"
        let name = app.webViews.textFields["Profil adı"].firstMatch
        XCTAssertTrue(name.waitForExistence(timeout: 15))
        name.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        name.typeText(expectedName)
        XCTAssertEqual(name.value as? String, expectedName, app.debugDescription)
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 10))
        let keyboardFrame = keyboard.frame
        if keyboardFrame.width >= app.frame.width * 0.8, abs(keyboardFrame.maxY - app.frame.maxY) < 30 {
            XCTAssertLessThan(name.frame.minY, keyboardFrame.minY, "The focused name field must be above the keyboard.")
            try assertNoProfileKeyboardBackdrop(above: keyboardFrame)
        }
        tap("Kaydet")
        XCTAssertTrue(app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "İsim kaydedildi")).firstMatch.waitForExistence(timeout: 15), app.debugDescription)
        tap("Geri"); tap("Profili düzenle")
        XCTAssertEqual(name.value as? String, expectedName, app.debugDescription)
        relaunch(); home(); tap("Profili aç"); tap("Profili düzenle")
        XCTAssertTrue(name.waitForExistence(timeout: 15))
        XCTAssertEqual(name.value as? String, expectedName, app.debugDescription)
    }
    func testAutomaticOpeningAndPersistence() { login(); relaunch(); home(); tap("Profili aç"); XCTAssertFalse(button("Çıkış Yap").exists) }
    func testDeleteAccessAndLocalData() { login(); tap("Profili aç");tap("Verilerimi sil");tap("Verileri sil");home();relaunch();home();tap("Favoriler");XCTAssertTrue(app.webViews.staticTexts["Henüz favorin yok"].waitForExistence(timeout:15)) }
    func testCampaignWebsiteIsDisplayedWithoutNavigation() {
        login(); home(); openSolgarCampaign()
        let address = app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "example.com")).firstMatch
        XCTAssertTrue(address.waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertEqual(app.webViews.links.matching(NSPredicate(format: "label CONTAINS %@", "web sitesini aç")).count, 0)
        address.tap()
        XCTAssertEqual(app.state, .runningForeground)
        XCTAssertTrue(button("Kampanya kodunu göster").exists)
        tap("Geri"); home()
    }
    func testHomeHidesSectionsWithoutLiveCampaigns() {
        app.terminate()
        app.launchArguments.append("--prime-no-code-campaigns")
        app.launch()
        home()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.staticTexts["Marka Kampanyaları"].waitForExistence(timeout: 15))
        XCTAssertFalse(button("Trendyol kampanyalarının hepsini gör").exists)
        XCTAssertFalse(button("Hepsiburada kampanyalarının hepsini gör").exists)
        XCTAssertFalse(button("Kampanya kodlu tüm fırsatları gör").exists)
    }
    func testCampaignSourceShowsConfirmedIstanbulTime() {
        login(); openSolgarCampaign()
        let web = app.webViews.firstMatch
        let source = web.descendants(matching: .any).matching(
            NSPredicate(format: "label == %@", "Kaynak bilgileri")).firstMatch
        XCTAssertTrue(source.waitForExistence(timeout: 15), app.debugDescription)
        source.tap()
        let time = web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "1 Aralık 2024, 17.00")).firstMatch
        XCTAssertTrue(time.waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertEqual(web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Son güncelleme")).count, 1)
        XCTAssertFalse(web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "1 Aralık 2024, 17.01")).firstMatch.exists)
        XCTAssertFalse(web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Son doğrulama")).firstMatch.exists)
        XCTAssertFalse(web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "İlk yayın kaydı")).firstMatch.exists)
        XCTAssertTrue(web.staticTexts["Kampanya koşulları değişebilir."].exists)
    }
    func testPastEstimateStillOpensTheCampaign() {
        app.terminate()
        app.launchArguments.append("--prime-expiry-fixtures")
        app.launch()
        login()
        XCTAssertFalse(button("Test Markası kampanyalarını aç").exists)
        openSolgarCampaign()
        let web = app.webViews.firstMatch
        let estimate = web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "Tahmini kampanya bitişi")).firstMatch
        XCTAssertTrue(estimate.waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertTrue(web.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "1 Aralık 2024")).firstMatch.exists)
    }
    func testNotificationInboxReadAndFilter() {
        app.terminate()
        app.launchArguments.append("--prime-inbox-fixture")
        app.launch()
        openInbox()
        let web = app.webViews.firstMatch
        XCTAssertTrue(app.webViews.switches["Okunmamış (2)"].firstMatch.waitForExistence(timeout: 15))
        let unread = web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Okunmamış, Solgar")).firstMatch
        XCTAssertTrue(unread.waitForExistence(timeout: 10))
        unread.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(web.staticTexts["Test ayrıcalığı"].firstMatch.waitForExistence(timeout: 15))
        XCTAssertFalse(button("Okundu olarak işaretle").exists)
        tap("Geri")
        let remaining = app.webViews.switches["Okunmamış (1)"].firstMatch
        XCTAssertTrue(remaining.waitForExistence(timeout: 10))
        remaining.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Solgar, Test ayrıcalığı")).firstMatch.waitForNonExistence(timeout: 10))
        XCTAssertEqual(web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Okunmamış, Solgar")).count, 1)
        tap("Tümünü okundu olarak işaretle")
        XCTAssertTrue(app.webViews.switches["Okunmamış (0)"].firstMatch.waitForExistence(timeout: 10))
        relaunch()
        openInbox()
        XCTAssertTrue(app.webViews.switches["Okunmamış (0)"].firstMatch.waitForExistence(timeout: 10))
        app.webViews.switches["Tümü"].firstMatch.tap()
        XCTAssertFalse(button("Tümünü okundu olarak işaretle").exists)
    }
    func testBackgroundNotificationCompletionAndResume() {
        app.terminate()
        app.launchArguments.append("--prime-warm-push")
        app.launch()
        home()
        XCUIDevice.shared.press(.home)
        XCTAssertTrue(app.wait(for: .runningBackground, timeout: 20))
        app.activate()
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.staticTexts["Test ayrıcalığı"].firstMatch.waitForExistence(timeout: 30))
        tap("Geri")
        home()
        XCUIDevice.shared.press(.home)
        app.activate()
        home()
        XCTAssertFalse(web.staticTexts["Prime Ayrıcalıkları"].exists)
    }

    func testNotificationSettingsAndCampaignRouting() {
        home()
        tap("Profili aç")
        tap("Bildirimleri Yönet")
        tap("Tüm Bildirimler")
        XCTAssertTrue(app.webViews.switches["Tümü"].firstMatch.waitForExistence(timeout: 10))
        tap("Geri")
        let web = app.webViews.firstMatch
        XCTAssertTrue(web.switches.matching(NSPredicate(format: "label BEGINSWITH %@", "Bildirimleri al")).firstMatch.exists)
        let campaignCategories = web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Kampanya kategorileri")).firstMatch
        XCTAssertTrue(campaignCategories.waitForExistence(timeout: 10))
        campaignCategories.tap()
        XCTAssertEqual(web.switches.count, 12)
        tap("Geri")
        let productCategories = web.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Ürün kategorileri")).firstMatch
        XCTAssertTrue(productCategories.waitForExistence(timeout: 10))
        let discount = web.switches.matching(NSPredicate(format: "label BEGINSWITH %@", "%50 ve üzeri")).firstMatch
        XCTAssertTrue(discount.waitForExistence(timeout: 10))
        XCTAssertFalse(web.switches.matching(NSPredicate(format: "label BEGINSWITH %@", "Yeni marka kampanyaları")).firstMatch.exists)
        XCTAssertFalse(web.staticTexts["Hangi ürünler için?"].exists)
        let first = campaignCategories.frame, second = productCategories.frame, third = discount.frame
        XCTAssertEqual(first.height, second.height, accuracy: 1)
        XCTAssertEqual(second.height, third.height, accuracy: 1)
        XCTAssertEqual(first.maxY, second.minY, accuracy: 1)
        XCTAssertEqual(second.maxY, third.minY, accuracy: 1)
        productCategories.tap()
        XCTAssertEqual(web.switches.count, 3)

        app.terminate()
        app.launchArguments = ["--prime-ui-tests", "--prime-push-campaign=solgar"]
        app.launch()
        XCTAssertTrue(web.staticTexts["Test ayrıcalığı"].firstMatch.waitForExistence(timeout: 30))
        tap("Geri")
        home()

        app.terminate()
        app.launchArguments = ["--prime-ui-tests", "--prime-push-campaign=expired-fixture"]
        app.launch()
        XCTAssertTrue(web.staticTexts["Kampanya artık aktif değil"].waitForExistence(timeout: 30))
    }
    func testNoCredentialInputOnOpening() {
        home()
        XCTAssertFalse(button("Giriş yap").exists)
        let accessCode = app.webViews.textFields.matching(NSPredicate(format: "label BEGINSWITH %@", "Kodun ")).firstMatch
        XCTAssertFalse(accessCode.exists)
    }
    func testFavoritesPersistAndCanBeRemoved() {
        login(); home(); openSolgarCampaign()
        toggleFavorite("Solgar favorilere ekle"); relaunch(); home(); tap("Favoriler")
        tap("Solgar, 1 favori kampanya"); tap("Solgar: Test ayrıcalığı"); toggleFavorite("Solgar favorilerden çıkar")
        relaunch(); home(); tap("Favoriler")
        XCTAssertTrue(app.webViews.staticTexts["Henüz favorin yok"].waitForExistence(timeout: 15))
        XCTAssertFalse(button("Solgar, 1 favori kampanya").exists)
    }
    func testCodelessCampaignHasWebsiteActionOnly() {
        login(); tap("Markalar"); tap("Test Markası kampanyalarını aç")
        tap("Test Markası: Kod gerektirmeyen ayrıcalık")
        XCTAssertTrue(app.webViews.links["Kampanya sayfasına git"].firstMatch.waitForExistence(timeout: 15))
        XCTAssertFalse(button("Kampanya kodunu göster").exists)
        XCTAssertFalse(button("Kopyala").exists)
    }
    func testSearchFindsBrandsAndCampaignTitles() {
        login()
        tap("Kampanyalar")
        let search = app.webViews.textFields["Marka veya kampanya ara"].firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 15))
        search.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        search.typeText("Test ayrıcalığı")
        XCTAssertTrue(button("Solgar: Test ayrıcalığı").waitForExistence(timeout: 15))
        tap("Solgar: Test ayrıcalığı")
        XCTAssertTrue(app.webViews.staticTexts["Prime Ayrıcalıkları"].waitForExistence(timeout: 15))
        tap("Geri")
        tap("Markalar")
        let brandSearch = app.webViews.textFields["Marka veya kampanya ara"].firstMatch
        brandSearch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        brandSearch.typeText("Test ayrıcalığı")
        let brandResult = button("Solgar: Test ayrıcalığı")
        XCTAssertTrue(brandResult.waitForExistence(timeout: 15))
        // Use a physical tap while the WKWebView search field still has focus.
        brandResult.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(app.webViews.staticTexts["Prime Ayrıcalıkları"].waitForExistence(timeout: 15))
    }
    func testFavoriteAppearsImmediatelyAndSettingsOpen() {
        login()
        openSolgarCampaign()
        toggleFavorite("Solgar favorilere ekle")
        tap("Geri")
        tap("Favoriler")
        let favoriteCard = button("Solgar, 1 favori kampanya")
        XCTAssertTrue(favoriteCard.waitForExistence(timeout: 15))
        let favoriteSize = favoriteCard.frame.size
        XCTAssertGreaterThan(favoriteSize.width, favoriteSize.height, "Favorite card must be landscape.")
        XCTAssertEqual(favoriteSize.height, 108, accuracy: 2)
        let bookmark = app.webViews.switches["Solgar favorilerden çıkar"].firstMatch
        XCTAssertFalse(bookmark.exists)
        let screenshot = XCUIScreen.main.screenshot()
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent("prime-review-screenshots")
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? screenshot.pngRepresentation.write(to: directory.appendingPathComponent("04-favorites.png"))
        tap("Markalar")
        let brandCard = button("Solgar kampanyalarını aç")
        XCTAssertTrue(brandCard.waitForExistence(timeout: 15))
        XCTAssertEqual(brandCard.frame.height, favoriteSize.height, accuracy: 2)
        XCTAssertEqual(brandCard.frame.width, favoriteSize.width, accuracy: 2)
        tap("Ana Sayfa")
        tap("Profili aç")
        tap("Gizlilik")
        XCTAssertTrue(app.webViews.staticTexts["Prime Gizlilik ve KVKK Aydınlatma Metni"].waitForExistence(timeout: 15))
        tap("Geri")
        tap("Kullanıcı Sözleşmesi")
        XCTAssertTrue(app.webViews.staticTexts["Prime Kullanıcı Sözleşmesi"].waitForExistence(timeout: 15))
    }
    func testLiveStoreScreenshots() throws {
        app.terminate()
        app.launchArguments = ["--prime-ui-tests", "--reset-test-state", "--prime-live-check"]
        app.launch()
        home()
        let firstOffer = app.webViews.buttons.matching(NSPredicate(format: "label CONTAINS %@", ": ")).firstMatch
        func capture(_ name: String) throws {
            // Allow the visible remote campaign artwork to finish decoding.
            Thread.sleep(forTimeInterval: 4)
            let screenshot = XCUIScreen.main.screenshot()
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent("prime-review-screenshots")
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            try screenshot.pngRepresentation.write(to: directory.appendingPathComponent(name + ".png"))
            let attachment = XCTAttachment(screenshot: screenshot)
            attachment.name = name
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        if ProcessInfo.processInfo.environment["PRIME_ALLOW_EMPTY_TESTFLIGHT_FEED"] == "1" {
            let emptyHome = app.webViews.staticTexts["Yeni ayrıcalıklar yakında"].firstMatch
            if emptyHome.waitForExistence(timeout: 10), !firstOffer.exists {
                try capture("testflight-empty-home")
                tap("Kampanyalar")
                let emptyCampaigns = app.webViews.staticTexts["Seçimlerine uygun kampanya bulunamadı."].firstMatch
                XCTAssertTrue(emptyCampaigns.waitForExistence(timeout: 15), app.debugDescription)
                return
            }
        }
        XCTAssertTrue(firstOffer.waitForExistence(timeout: 30), app.debugDescription)
        try capture("01-home")
        // A clickable collapsed poster is still a layout failure (WKWebView flex/ratio regression).
        XCTAssertGreaterThan(firstOffer.frame.height, firstOffer.frame.width,
                             "The first portrait campaign card collapsed or lost its format.")
        // WKWebView virtual activation can miss freshly loaded image buttons.
        // Send the same physical touch used for the native header and copy footer.
        app.coordinate(withNormalizedOffset: .zero)
            .withOffset(CGVector(dx: firstOffer.frame.midX, dy: firstOffer.frame.midY)).tap()
        XCTAssertTrue(app.webViews.staticTexts["Prime Ayrıcalıkları"].waitForExistence(timeout: 15), app.debugDescription)
        try capture("02-campaign")
        tap("Geri")
        tap("Markalar")
        XCTAssertTrue(app.webViews.buttons.matching(NSPredicate(format: "label ENDSWITH %@", "kampanyalarını aç")).firstMatch.waitForExistence(timeout: 15))
        try capture("03-brands")
    }
    func testSwipeRevealsAndCopiesCampaignCode() throws {
        login(); home(); openSolgarCampaign()
        let opener = button("Kampanya kodunu göster")
        XCTAssertTrue(opener.waitForExistence(timeout: 15))
        let window = app.coordinate(withNormalizedOffset: .zero)
        let frame = opener.frame
        let trackEnd = app.webViews.firstMatch.frame.maxX - app.frame.minX - 44
        let offsetY = frame.midY - app.frame.minY
        let code = app.webViews.staticTexts["SPRING26"]
        let close = button("Kod penceresini kapat")
        XCTAssertFalse(close.exists)
        window.withOffset(CGVector(dx: trackEnd - 20, dy: offsetY)).tap()
        XCTAssertFalse(close.exists, "Tapping the red track should not reveal a code.")
        let start = window.withOffset(CGVector(dx: frame.midX - app.frame.minX, dy: offsetY))
        start.tap()
        XCTAssertFalse(close.exists, "Tapping the white thumb should not reveal a code.")
        let end = window.withOffset(CGVector(dx: trackEnd, dy: offsetY))
        start.press(forDuration: 0.1, thenDragTo: end)
        XCTAssertTrue(app.webViews.staticTexts["SPRING26"].waitForExistence(timeout: 15))
        let clipboard = app.staticTexts["prime-test-clipboard"]
        XCTAssertTrue(clipboard.waitForExistence(timeout: 15), app.debugDescription)
        XCTAssertEqual(clipboard.label, "SPRING26")
        XCTAssertTrue(app.webViews.staticTexts["Kod kopyalandı"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.webViews.staticTexts["Kampanya kodu hazırlanıyor…"].exists)
        let screenshot = try XCTUnwrap(XCUIScreen.main.screenshot().image.cgImage)
        let scaleX = CGFloat(screenshot.width) / app.frame.width
        let scaleY = CGFloat(screenshot.height) / app.frame.height
        let bottom = CGRect(x: (app.frame.width / 2 - 80) * scaleX, y: CGFloat(screenshot.height) - 14 * scaleY,
                            width: 4 * scaleX, height: 4 * scaleY).integral
        let swatch = try XCTUnwrap(screenshot.cropping(to: bottom))
        var rgb = [UInt8](repeating: 0, count: 4)
        try rgb.withUnsafeMutableBytes { bytes in
            let context = try XCTUnwrap(CGContext(
                data: bytes.baseAddress, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue
            ))
            context.draw(swatch, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        }
        XCTAssertTrue(rgb.prefix(3).allSatisfy { $0 >= 252 }, "The coupon panel bottom must remain white, including the iOS safe area.")
        let destination = app.staticTexts["prime-test-external-url"]
        XCTAssertFalse(destination.exists)
        let visit = app.webViews.links["Kampanya sayfasına git"].firstMatch
        XCTAssertTrue(visit.waitForExistence(timeout: 15))
        visit.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(destination.waitForExistence(timeout: 15))
        XCTAssertEqual(destination.label, "https://example.com/prime-test")
        XCTAssertTrue(code.waitForExistence(timeout: 15))
        XCTAssertTrue(close.waitForExistence(timeout: 15))
        close.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(opener.waitForExistence(timeout: 15))
        XCTAssertFalse(close.exists)
    }
    func testSwipeThumbIsExposedAsTheOnlyAccessibleCouponControl() {
        login(); openSolgarCampaign()
        let openers = app.webViews.buttons.matching(identifier: "Kampanya kodunu göster")
        XCTAssertTrue(openers.firstMatch.waitForExistence(timeout: 15))
        XCTAssertEqual(openers.count, 1)
        XCTAssertLessThanOrEqual(openers.firstMatch.frame.width, 52,
                                "Only the visible white thumb should expose the code action.")
        XCTAssertFalse(button("Kod penceresini kapat").exists)
    }

}

