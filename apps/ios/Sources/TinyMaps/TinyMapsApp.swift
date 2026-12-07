#if os(iOS)
import SwiftUI

/// tiny maps on the iPhone and iPad: the website's map pages from a bundle inside the app (docs/apps.md), so the app
/// needs neither maps.nenaj.at nor its Worker. One web view, edge to edge.
@main
struct TinyMapsApp: App {
    @State private var page = PageState()
    @Environment(\.scenePhase) private var phase

    init() {
        // a ride along kept from before iOS ended the app goes on (iOS may start the app in the background for it)
        RideController.shared.restore()
        // the page's sounds play also with the ring switch on silent, as on the website (AudioSetup)
        AudioSetup.base()
        // Live Activities a run before left behind end (LiveController)
        LiveController.shared.boot()
    }

    var body: some Scene {
        WindowGroup {
            // The page lies below the status bar, as on the website's home-screen app (status bar style "default"):
            // the bar shows the page's own colour (its theme-color), and the page gets no top inset; under the home
            // indicator and beside a notch in landscape it runs to the edge as there (viewport-fit=cover,
            // env(safe-area-inset-*))
            MapView(page: page)
                .ignoresSafeArea(edges: [.bottom, .horizontal])
                // (the keyboard: WebKit makes room for it inside the page, as in Safari; SwiftUI must not shrink the
                // view as well)
                .ignoresSafeArea(.keyboard)
                .background(page.bar.ignoresSafeArea())
                // the clock dark on the blue of Austria and the cities, light on the world's night sky
                .preferredColorScheme(page.night ? .dark : .light)
                // a link to maps.nenaj.at or world.nenaj.at opens the same view here (universal links)
                .onOpenURL { page.link = $0 }
                .sheet(item: Bindable(page).sheet) { SheetView(sheet: $0) }
                // updates of the web part: looked for when the app comes to the front (at most every 6 h), switched
                // on in the background when nothing runs that a reload would break
                .onChange(of: phase) { _, now in
                    // (in the log for the development installer, which waits for the background after a stuck install)
                    tmLog("tiny maps app: %@", now == .active ? "active" : now == .background ? "background" : "inactive")
                    if now == .active { UpdateManager.shared.check() }
                    if now == .background { UpdateManager.shared.switchIfSafe(busy: NavController.shared.active || RideController.shared.active) }
                }
        }
    }
}
#endif
