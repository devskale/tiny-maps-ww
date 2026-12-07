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
        // Live Activities a run before left behind end (LiveController)
        LiveController.shared.boot()
    }

    var body: some Scene {
        WindowGroup {
            MapView(page: page)
                .ignoresSafeArea()
                .background(Color(uiColor: WebCoordinator.sea).ignoresSafeArea())
                // the clock in white: in the app the page lays a dark veil under the status bar (app.css .top-tint)
                .preferredColorScheme(.dark)
                // a link to maps.nenaj.at or world.nenaj.at opens the same view here (universal links)
                .onOpenURL { page.link = $0 }
                .sheet(item: Bindable(page).sheet) { SheetView(sheet: $0) }
                // updates of the web part: looked for when the app comes to the front (at most every 6 h), switched
                // on in the background when nothing runs that a reload would break
                .onChange(of: phase) { _, now in
                    if now == .active { UpdateManager.shared.check() }
                    if now == .background { UpdateManager.shared.switchIfSafe(busy: NavController.shared.active || RideController.shared.active) }
                }
        }
    }
}
#endif
