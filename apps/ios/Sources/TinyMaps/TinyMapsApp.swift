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
            // Edge to edge, as Apple Maps: the map runs up under the clock and down under the home indicator. The page
            // gets the real insets (viewport-fit=cover, env(safe-area-inset-*)): its top HUD stands below the clock
            // (--top in app.css), and a dark veil over the status bar's height keeps the white clock legible over a
            // bright map (.top-tint, html[data-app="phone"]). The clock is white throughout (Info.plist
            // UIStatusBarStyle)
            MapView(page: page)
                .ignoresSafeArea(edges: .all)
                // (the keyboard: WebKit makes room for it inside the page, as in Safari; SwiftUI must not shrink the
                // view as well)
                .ignoresSafeArea(.keyboard)
                .background(page.bar.ignoresSafeArea())
                // (the app's own sheets and alerts: dark on the world's night sky, light elsewhere)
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
