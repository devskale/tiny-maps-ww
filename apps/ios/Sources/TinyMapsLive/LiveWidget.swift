#if os(iOS)
import ActivityKit
import AppIntents
import LiveShared
import SwiftUI
import WidgetKit

/// The widget extension of tiny maps: its Live Activities in the Dynamic Island (compact, minimal, expanded), on the
/// lock screen, in StandBy and, from iOS 18, in the Apple Watch's Smart Stack. Design: Bogen file "tiny vienna", page
/// "Dynamic Island". The app starts and updates them (Sources/TinyMaps/LiveController.swift); what they show is a
/// `LiveState` (Sources/LiveShared).
@main
struct TinyMapsLiveBundle: WidgetBundle {
    var body: some Widget { LiveActivityWidget() }
}

struct LiveActivityWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: LiveAttributes.self) { context in
            LockView(kind: context.attributes.kind, state: context.state, stale: context.isStale)
        } dynamicIsland: { context in
            let kind = context.attributes.kind, state = context.state, stale = context.isStale
            return DynamicIsland {
                // (the lead holds the longest words, "Richtung Floridsdorf" and the next stop: it gets the width before the
                // trail, and goes under the camera when it is still too wide, instead of being cut to "Richtung...")
                DynamicIslandExpandedRegion(.leading, priority: 1) {
                    ExpandedLead(kind: kind, state: state, stale: stale).padding(.leading, 4)
                        .dynamicIsland(verticalPlacement: .belowIfTooWide)
                }
                DynamicIslandExpandedRegion(.trailing) { ExpandedTrail(kind: kind, state: state, stale: stale).padding(.trailing, 4) }
                DynamicIslandExpandedRegion(.bottom) { ExpandedBottom(kind: kind, state: state, stale: stale, buttons: true).padding(.horizontal, 4) }
            } compactLeading: {
                CompactLead(kind: kind, state: state)
            } compactTrailing: {
                CompactTrail(kind: kind, state: state, stale: stale)
            } minimal: {
                Minimal(kind: kind, state: state, stale: stale)
            }
            .keylineTint(Look.tint(kind, state))
        }
        .watchToo()
    }
}

private extension WidgetConfiguration {
    /// iOS 18: the same activity small, for the Apple Watch's Smart Stack (and CarPlay's dashboard)
    func watchToo() -> some WidgetConfiguration {
        if #available(iOS 18.0, *) { return supplementalActivityFamilies([.small, .medium]) }
        return self
    }
}

/* ---------- the look: the map's HUD (Barlow Condensed, the route's pink, the lines' colours) ---------- */

enum Look {
    static let route = Color(red: 1, green: 0.24, blue: 0.56)
    static let routeOnPaper = Color(red: 0.82, green: 0.11, blue: 0.43)
    static let live = Color(red: 0.49, green: 0.90, blue: 0.64)
    static let liveOnPaper = Color(red: 0.12, green: 0.48, blue: 0.24)
    static let late = Color(red: 1, green: 0.60, blue: 0.60)
    static let lateOnPaper = Color(red: 0.66, green: 0.20, blue: 0.12)
    static let sky = Color(red: 0.25, green: 0.75, blue: 0.91)
    static let skyOnPaper = Color(red: 0.09, green: 0.39, blue: 0.49)
    static let ink = Color(red: 0.04, green: 0.07, blue: 0.12)
    static let paper = Color(red: 0.97, green: 0.96, blue: 0.93)
    static let sign = Color(red: 0.12, green: 0.23, blue: 0.36)

    static func font(_ size: CGFloat, bold: Bool = false) -> Font {
        .custom(bold ? "BarlowCondensed-Bold" : "BarlowCondensed-SemiBold", size: size)
    }

    static func colour(_ hex: String) -> Color {
        let c = LiveState.rgb(hex)
        return Color(red: c.r, green: c.g, blue: c.b)
    }

    static func tint(_ kind: LiveKind, _ s: LiveState) -> Color {
        switch kind {
        case .nav: route
        case .ride: s.ride.map { colour($0.colour) } ?? route
        case .departure: s.departure.map { colour($0.colour) } ?? route
        case .flight: sky
        }
    }

    static func arrow(_ name: String) -> String {
        switch name {
        case "right", "sharp-right": "arrow.turn.up.right"
        case "left", "sharp-left": "arrow.turn.up.left"
        case "slight-right": "arrow.up.right"
        case "slight-left": "arrow.up.left"
        case "uturn": "arrow.uturn.down"
        case "roundabout": "arrow.counterclockwise"
        case "arrive": "flag.checkered"
        default: "arrow.up"
        }
    }

    /// what the move is, in words (the widget's own, German in the source and English in en.lproj)
    static func move(_ name: String) -> LocalizedStringKey {
        switch name {
        case "right": "rechts abbiegen"
        case "left": "links abbiegen"
        case "slight-right": "rechts halten"
        case "slight-left": "links halten"
        case "sharp-right": "scharf rechts"
        case "sharp-left": "scharf links"
        case "uturn": "wenden"
        case "roundabout": "im Kreisverkehr"
        case "arrive": "Ziel"
        default: "geradeaus"
        }
    }

    static func metres(_ m: Int) -> String {
        if m < 1000 { return "\(m) m" }
        return (Double(m) / 1000).formatted(.number.precision(.fractionLength(1))) + " km"
    }

    static func phase(_ p: String) -> LocalizedStringKey {
        switch p {
        case "taxi": "ROLLT"
        case "takeoff": "START"
        case "climb": "STEIGFLUG"
        case "descent": "SINKFLUG"
        case "approach": "LANDEANFLUG"
        case "landed": "GELANDET"
        default: "REISEFLUG"
        }
    }

    /// the aircraft's nose: up while it climbs, down while it comes in
    static func pitch(_ p: String) -> Angle {
        switch p {
        case "takeoff", "climb": .degrees(-20)
        case "descent", "approach": .degrees(18)
        default: .zero
        }
    }
}

/// A line's badge in its colour: square for the U-Bahn and trains, round for trams and buses, as on the map
struct Badge: View {
    let line: String, colour: String, round: Bool
    var size: CGFloat = 18

    var body: some View {
        Text(line)
            .font(Look.font(size, bold: true))
            .lineLimit(1)
            .minimumScaleFactor(0.6)
            .foregroundStyle(LiveState.darkInk(on: colour) ? Look.ink : .white)
            .padding(.horizontal, size * 0.28)
            .frame(minWidth: size * 1.75, minHeight: size * 1.35)
            .background(Look.colour(colour), in: RoundedRectangle(cornerRadius: round ? size : 4, style: .continuous))
    }
}

/// A countdown that runs by itself, as wide as its digits and no wider (a timer text takes all the room it can get)
struct Countdown: View {
    let to: Date
    var size: CGFloat = 18
    var width: CGFloat = 46

    var body: some View {
        Text(timerInterval: Date.now...max(to, Date.now.addingTimeInterval(1)), countsDown: true, showsHours: true)
            .font(Look.font(size, bold: true))
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .frame(width: width, alignment: .trailing)
    }
}

/* ---------- the island, compact and minimal ---------- */

struct CompactLead: View {
    let kind: LiveKind, state: LiveState

    var body: some View {
        switch kind {
        case .nav:
            Image(systemName: Look.arrow(state.nav?.arrow ?? "straight")).font(.system(size: 17, weight: .heavy)).foregroundStyle(Look.route)
        case .ride:
            if let r = state.ride { Badge(line: r.line, colour: r.colour, round: r.round, size: 15) }
        case .departure:
            if let d = state.departure { Badge(line: d.line, colour: d.colour, round: d.round, size: 15) }
        case .flight:
            Image(systemName: "airplane").font(.system(size: 16, weight: .bold)).foregroundStyle(Look.sky)
                .rotationEffect(Look.pitch(state.flight?.phase ?? ""))
        }
    }
}

struct CompactTrail: View {
    let kind: LiveKind, state: LiveState, stale: Bool

    var body: some View {
        switch kind {
        case .nav:
            if let n = state.nav { Text(Look.metres(n.metres)).font(Look.font(17, bold: true)).monospacedDigit().foregroundStyle(n.now ? Look.route : .white) }
        case .ride:
            if let r = state.ride {
                // minutes to the stop to get off at when one is chosen, else to the next stop
                if let at = r.exitAt ?? r.nextAt, at > .now { Countdown(to: at, size: 17).foregroundStyle(r.alert ? Look.route : .white) }
                else { Text("\(r.stopsLeft) Halte").font(Look.font(17, bold: true)) }
            }
        case .departure:
            if let d = state.departure?.ahead(at: .now) { Countdown(to: d.at, size: 17).foregroundStyle(d.late >= 2 ? Look.late : d.live ? Look.live : .white) }
            else { Image(systemName: "checkmark").font(.system(size: 14, weight: .bold)).foregroundStyle(.secondary) }
        case .flight:
            if let f = state.flight {
                // on the way down the height says more than the time; else the time to the landing
                if !stale, f.fresh(at: .now), ["descent", "approach"].contains(f.phase) { Text("\(f.altitude) m").font(Look.font(17, bold: true)).monospacedDigit() }
                else if let lands = f.lands, lands > .now { Countdown(to: lands, size: 17, width: 54) }
                else { Text(f.callsign).font(Look.font(15, bold: true)).lineLimit(1) }
            }
        }
    }
}

struct Minimal: View {
    let kind: LiveKind, state: LiveState, stale: Bool

    var body: some View {
        switch kind {
        case .nav:
            Image(systemName: Look.arrow(state.nav?.arrow ?? "straight")).font(.system(size: 15, weight: .heavy)).foregroundStyle(Look.route)
        case .ride:
            if let r = state.ride { Badge(line: r.line, colour: r.colour, round: r.round, size: 12) }
        case .departure:
            if let d = state.departure { Badge(line: d.line, colour: d.colour, round: d.round, size: 12) }
        case .flight:
            Image(systemName: "airplane").font(.system(size: 14, weight: .bold)).foregroundStyle(Look.sky)
                .rotationEffect(Look.pitch(state.flight?.phase ?? ""))
        }
    }
}

/* ---------- the island, expanded: the same three parts the lock screen stacks ---------- */

struct ExpandedLead: View {
    let kind: LiveKind, state: LiveState, stale: Bool
    var paper = false

    var body: some View {
        switch kind {
        case .nav:
            if let n = state.nav {
                HStack(spacing: 10) {
                    Image(systemName: Look.arrow(n.arrow)).font(.system(size: 32, weight: .heavy)).foregroundStyle(paper ? Look.routeOnPaper : Look.route)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(Look.metres(n.metres)).font(Look.font(32, bold: true)).monospacedDigit()
                        Text(Look.move(n.arrow)).font(Look.font(15)).foregroundStyle(.secondary)
                    }
                }
            }
        case .ride:
            if let r = state.ride {
                HStack(spacing: 8) {
                    Badge(line: r.line, colour: r.colour, round: r.round, size: 24)
                    VStack(alignment: .leading, spacing: 0) {
                        if r.alert { Text("Hier aussteigen").font(Look.font(15)).foregroundStyle(paper ? Look.routeOnPaper : Look.route) }
                        else { Text("Richtung \(r.towards)").font(Look.font(15)).foregroundStyle(.secondary).lineLimit(1) }
                        Text(r.next).font(Look.font(r.alert ? 24 : 22, bold: r.alert)).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
            }
        case .departure:
            if let d = state.departure {
                HStack(spacing: 8) {
                    Badge(line: d.line, colour: d.colour, round: d.round, size: 24)
                    VStack(alignment: .leading, spacing: 0) {
                        Text(d.station).font(Look.font(15)).foregroundStyle(.secondary).lineLimit(1)
                        Text(d.towards).font(Look.font(22)).lineLimit(1).minimumScaleFactor(0.7)
                    }
                }
            }
        case .flight:
            if let f = state.flight {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(f.callsign).font(Look.font(22, bold: true)).lineLimit(1)
                    if !f.type.isEmpty { Text(f.type).font(Look.font(15)).foregroundStyle(.secondary).lineLimit(1) }
                }
            }
        }
    }
}

struct ExpandedTrail: View {
    let kind: LiveKind, state: LiveState, stale: Bool
    var paper = false

    var body: some View {
        switch kind {
        case .nav:
            if let n = state.nav {
                VStack(alignment: .trailing, spacing: 0) {
                    Text(n.arrive, style: .time).font(Look.font(22, bold: true)).monospacedDigit()
                    Text(Look.metres(n.leftMetres)).font(Look.font(15)).foregroundStyle(.secondary).monospacedDigit()
                }
            }
        case .ride:
            if let r = state.ride, let at = r.nextAt, at > .now {
                Countdown(to: at, size: 30, width: 70).foregroundStyle(r.alert ? (paper ? Look.routeOnPaper : Look.route) : Color.primary)
            }
        case .departure:
            if let d = state.departure {
                if let a = d.ahead(at: .now) {
                    Countdown(to: a.at, size: 36, width: 86)
                        .foregroundStyle(a.late >= 2 ? (paper ? Look.lateOnPaper : Look.late) : a.live ? (paper ? Look.liveOnPaper : Look.live) : Color.primary)
                } else {
                    Text("abgefahren").font(Look.font(22)).foregroundStyle(.secondary)
                }
            }
        case .flight:
            if let f = state.flight {
                Text(Look.phase(f.phase)).font(Look.font(15, bold: true)).kerning(0.8).foregroundStyle(paper ? Look.skyOnPaper : Look.sky)
            }
        }
    }
}

struct ExpandedBottom: View {
    let kind: LiveKind, state: LiveState, stale: Bool
    var paper = false
    let buttons: Bool

    var body: some View {
        // (with its buttons the expanded island comes close to the 160 points it may be high: tighter rows there)
        VStack(spacing: buttons ? 6 : 8) {
            switch kind {
            case .nav: if let n = state.nav { nav(n) }
            case .ride: if let r = state.ride { ride(r) }
            case .departure: if let d = state.departure { departure(d) }
            case .flight: if let f = state.flight { flight(f) }
            }
        }
    }

    @ViewBuilder private func nav(_ n: LiveState.Nav) -> some View {
        HStack(spacing: 8) {
            if !n.street.isEmpty {
                // the street as on Vienna's signs: white on blue
                Text(n.street).font(Look.font(17)).foregroundStyle(.white).lineLimit(1)
                    .padding(.horizontal, 8).padding(.vertical, 2)
                    .background(Look.sign, in: RoundedRectangle(cornerRadius: 4))
                    .overlay(RoundedRectangle(cornerRadius: 4).strokeBorder(.white, lineWidth: 1.5))
            }
            Spacer(minLength: 4)
            if let then = n.thenArrow {
                Text("danach").font(Look.font(15)).foregroundStyle(.secondary)
                Image(systemName: Look.arrow(then)).font(.system(size: 13, weight: .heavy))
                if let s = n.thenStreet, !s.isEmpty, n.street.count + s.count < 34 { Text(s).font(Look.font(15)).lineLimit(1) }
            }
        }
        if !buttons {
            // (the lock screen only: the expanded island may be 160 points high, and its buttons need the row)
            HStack(spacing: 8) {
                ProgressView(value: n.progress).tint(paper ? Look.routeOnPaper : Look.route)
                if !n.goal.isEmpty { Text(n.goal).font(Look.font(15)).foregroundStyle(.secondary).lineLimit(1).frame(maxWidth: 150, alignment: .trailing) }
            }
        }
        if buttons {
            HStack(spacing: 8) {
                Button(intent: LiveMuteNavIntent()) { Pill(text: n.muted ? "Ansagen ein" : "Ansagen aus", icon: n.muted ? "speaker.wave.2.fill" : "speaker.slash.fill") }.buttonStyle(.plain)
                Button(intent: LiveEndNavIntent()) { Pill(text: "Beenden", action: true) }.buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder private func ride(_ r: LiveState.Ride) -> some View {
        // the strip: the stop behind, the stops ahead, the last dot the stop to get off at (pink) or the terminus
        HStack(spacing: 0) {
            ForEach(0..<r.dots, id: \.self) { i in
                if i > 0 { Rectangle().fill(Look.colour(r.colour).opacity(i < r.passed ? 1 : 0.45)).frame(height: 4) }
                if i == r.dots - 1, r.exit != nil {
                    Circle().fill(paper ? Look.routeOnPaper : Look.route).frame(width: 14, height: 14).overlay(Circle().strokeBorder(.white, lineWidth: 2.5))
                } else if i < r.passed {
                    Circle().fill(Look.colour(r.colour)).frame(width: 11, height: 11)
                } else {
                    Circle().strokeBorder(Look.colour(r.colour), lineWidth: 3).frame(width: 11, height: 11)
                }
            }
        }
        HStack {
            if r.stopsLeft == 1 { Text("nächster Halt").font(Look.font(15)).foregroundStyle(.secondary) }
            else { Text("noch \(r.stopsLeft) Halte").font(Look.font(15)).foregroundStyle(.secondary) }
            Spacer()
            if let exit = r.exit, !r.alert {
                Text("Aussteigen: \(exit)").font(Look.font(17)).lineLimit(1)
                if let at = r.exitAt { Text(at, style: .time).font(Look.font(17)).monospacedDigit() }
            } else if let at = r.nextAt {
                Text("an").font(Look.font(15)).foregroundStyle(.secondary)
                Text(at, style: .time).font(Look.font(15)).monospacedDigit().foregroundStyle(.secondary)
            }
        }
        if buttons {
            Button(intent: LiveEndRideIntent()) { Pill(text: "Fahrt beenden", action: true) }.buttonStyle(.plain)
        }
    }

    @ViewBuilder private func departure(_ d: LiveState.Departure) -> some View {
        let a = d.ahead(at: .now)
        HStack {
            if let a {
                HStack(spacing: 4) {
                    Text(a.live ? LocalizedStringKey("Echtzeit · ab") : LocalizedStringKey("laut Plan · ab")).font(Look.font(15))
                    Text(a.at, style: .time).font(Look.font(15)).monospacedDigit()
                    if a.late >= 2 { Text("· plus \(a.late) min").font(Look.font(15)) }
                }
                .foregroundStyle(a.late >= 2 ? (paper ? Look.lateOnPaper : Look.late) : a.live ? (paper ? Look.liveOnPaper : Look.live) : Color.secondary)
            }
            Spacer()
            if let next = (a ?? d).later.first {
                Text("danach").font(Look.font(15)).foregroundStyle(.secondary)
                Text(next, style: .time).font(Look.font(15)).monospacedDigit().foregroundStyle(.secondary)
            }
        }
        if buttons {
            HStack(spacing: 8) {
                if !(a ?? d).later.isEmpty { Button(intent: LiveNextDepartureIntent()) { Pill(text: "Nächste") }.buttonStyle(.plain) }
                Button(intent: LiveEndDepartureIntent()) { Pill(text: "Lösen") }.buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder private func flight(_ f: LiveState.Flight) -> some View {
        let sky = paper ? Look.skyOnPaper : Look.sky
        HStack(spacing: 8) {
            Text(f.from.isEmpty ? "–" : f.from).font(Look.font(28, bold: true))
            // the bar runs by itself from the take-off to the landing when both times are known
            if let from = f.departed, let to = f.lands, to > from {
                ProgressView(timerInterval: from...to, countsDown: false, label: { EmptyView() }, currentValueLabel: { EmptyView() }).tint(sky)
            } else {
                ProgressView(value: f.progress).tint(sky)
            }
            Image(systemName: "airplane").font(.system(size: 15, weight: .bold)).foregroundStyle(sky).rotationEffect(Look.pitch(f.phase))
            Text(f.to.isEmpty ? "–" : f.to).font(Look.font(28, bold: true))
        }
        HStack {
            Text(f.fromCity).font(Look.font(15)).foregroundStyle(.secondary).lineLimit(1)
            Spacer()
            if !stale, f.fresh(at: .now) {
                Text("\(f.altitude) m · \(f.speed) km/h").font(Look.font(17)).monospacedDigit()
            } else if let lands = f.lands, lands > .now {
                // the app is not in front: the values are old, the landing time still counts
                Text("Landung").font(Look.font(15)).foregroundStyle(.secondary)
                Text(lands, style: .time).font(Look.font(17)).monospacedDigit()
            } else {
                HStack(spacing: 4) {
                    Text("Stand").font(Look.font(15))
                    Text(f.asOf, style: .time).font(Look.font(15)).monospacedDigit()
                }.foregroundStyle(.secondary)
            }
            Spacer()
            Text(f.toCity).font(Look.font(15)).foregroundStyle(.secondary).lineLimit(1)
        }
        if buttons {
            Button(intent: LiveEndFlightIntent()) { Pill(text: "Folgen beenden") }.buttonStyle(.plain)
        }
    }
}

/// A button of the expanded island: a capsule, the map's pink for the one that ends the thing
struct Pill: View {
    let text: LocalizedStringKey
    var icon: String?
    var action = false

    var body: some View {
        HStack(spacing: 6) {
            if let icon { Image(systemName: icon).font(.system(size: 12, weight: .bold)) }
            Text(text).font(Look.font(15))
        }
        .foregroundStyle(.white)
        .frame(maxWidth: .infinity, minHeight: 30)
        .background(action ? AnyShapeStyle(Look.route) : AnyShapeStyle(.white.opacity(0.14)), in: Capsule())
        .contentShape(Capsule())
    }
}

/* ---------- the lock screen, StandBy and the Smart Stack ---------- */

struct LockView: View {
    let kind: LiveKind, state: LiveState, stale: Bool
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        if #available(iOS 18.0, *) { Family { content(small: $0) } } else { content(small: false) }
    }

    @ViewBuilder private func content(small: Bool) -> some View {
        let paper = scheme == .light
        Group {
            if small {
                // the watch and CarPlay: the two things that matter, no strip and no buttons
                HStack {
                    ExpandedLead(kind: kind, state: state, stale: stale, paper: paper)
                    Spacer(minLength: 4)
                    CompactTrail(kind: kind, state: state, stale: stale)
                }
                .padding(.horizontal, 8)
            } else {
                VStack(spacing: 8) {
                    HStack(alignment: .center) {
                        ExpandedLead(kind: kind, state: state, stale: stale, paper: paper)
                        Spacer(minLength: 8)
                        ExpandedTrail(kind: kind, state: state, stale: stale, paper: paper)
                    }
                    // (no buttons here: what the lock screen shows, anyone holding the phone may read, but not end)
                    ExpandedBottom(kind: kind, state: state, stale: stale, paper: paper, buttons: false)
                }
                .padding(16)
            }
        }
        .foregroundStyle(paper ? Look.ink : .white)
        .activityBackgroundTint(paper ? Look.paper : Look.ink)
        .activitySystemActionForegroundColor(paper ? Look.ink : .white)
    }
}

/// Which size the system asks for: small on the watch and in CarPlay (iOS 18)
@available(iOS 18.0, *)
private struct Family<Content: View>: View {
    @Environment(\.activityFamily) private var family
    @ViewBuilder let content: (Bool) -> Content

    var body: some View { content(family == .small) }
}
#endif
