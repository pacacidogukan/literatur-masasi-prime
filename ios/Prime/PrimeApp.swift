import SwiftUI

@main
struct PrimeApp: App {
    @State private var isLaunching = true
    @State private var usesRedHeader = false
    @State private var headerDimOpacity = 0.0
    var body: some Scene {
        WindowGroup {
            PrimeWebView(isLaunching: $isLaunching, usesRedHeader: $usesRedHeader, headerDimOpacity: $headerDimOpacity)
                .ignoresSafeArea(.container, edges: .top)
                // UIKit sizes the web view against its keyboard layout guide.
                .ignoresSafeArea(.keyboard, edges: .bottom)
                .background {
                    Color(uiColor: isLaunching ? PrimeSurface.redHeader : PrimeSurface.header)
                        .ignoresSafeArea(.container)
                }
                .preferredColorScheme(.light)
        }
    }
}
