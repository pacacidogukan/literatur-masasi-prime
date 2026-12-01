import SwiftUI

@main
struct PrimeApp: App {
    @State private var isLaunching = true
    @State private var usesRedHeader = false
    @State private var headerDimOpacity = 0.0
    var body: some Scene {
        WindowGroup {
            ZStack {
                Color(uiColor: isLaunching ? PrimeSurface.redHeader : PrimeSurface.header)
                    .ignoresSafeArea(.container)
                PrimeWebView(isLaunching: $isLaunching, usesRedHeader: $usesRedHeader, headerDimOpacity: $headerDimOpacity)
                    .ignoresSafeArea(.container, edges: .top)
            }
            // Keep the native view full-height so WebKit can handle keyboard occlusion once.
            .ignoresSafeArea(.keyboard, edges: .bottom)
            .preferredColorScheme(.light)
        }
    }
}
