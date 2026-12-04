#if os(iOS)
import SwiftUI

/// tiny maps on the iPhone and iPad: the website's map pages from a bundle inside the app (docs/apps.md), so the app
/// needs neither maps.nenaj.at nor its Worker. One web view, edge to edge.
@main
struct TinyMapsApp: App {
    @State private var page = PageState()

    var body: some Scene {
        WindowGroup {
            MapView(page: page)
                .ignoresSafeArea()
                .background(Color(uiColor: WebCoordinator.sea).ignoresSafeArea())
                .preferredColorScheme(page.night ? .dark : .light)
                // a link to maps.nenaj.at or world.nenaj.at opens the same view here (universal links)
                .onOpenURL { page.link = $0 }
        }
    }
}
#endif
