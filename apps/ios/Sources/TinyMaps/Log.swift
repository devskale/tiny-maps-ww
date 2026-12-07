#if os(iOS)
import Foundation
import os

/// The app's own lines in the phone's log (Console, or pymobiledevice3 syslog), readable there: NSLog's do not reach
/// the log relay the PC reads, so these go through os.Logger, marked public (they hold no personal data: which voice
/// said a sentence of the navigation, an update's state, the page's warnings)
private let appLog = Logger(subsystem: "at.nenaj.tinymaps", category: "app")

func tmLog(_ format: String, _ args: CVarArg...) {
    let line = String(format: format, arguments: args)
    appLog.notice("\(line, privacy: .public)")
}
#endif
