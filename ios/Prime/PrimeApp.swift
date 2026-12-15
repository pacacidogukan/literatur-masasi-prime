import SwiftUI

@main
struct PrimeApp: App {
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
