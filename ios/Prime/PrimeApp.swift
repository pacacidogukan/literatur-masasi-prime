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
                .background {
                    ZStack {
                        Color(uiColor: isLaunching || usesRedHeader ? PrimeSurface.redHeader : PrimeSurface.header)
                        Color.black.opacity(headerDimOpacity)
                    }
                    .ignoresSafeArea(.container, edges: .top)
                }
                .background {
                    Color(uiColor: isLaunching ? PrimeSurface.redHeader : PrimeSurface.header)
                        .ignoresSafeArea(.container)
                }
                .preferredColorScheme(.light)
        }
    }
}
