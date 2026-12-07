#if os(iOS)
import AppIntents
import SwiftUI
import UIKit

/// The app's own two sheets (Bogen file "tiny vienna", page "iOS App"), opened from the page's settings, group
/// "iPhone" (bridge op app.sheet): Siri's sentences, and tiny maps as the default navigation app (EU only). Native
/// iOS sheets in the dark, the route's pink as the tint.
enum AppSheet: String, Identifiable {
    case siri, navigation, speechModel
    var id: String { rawValue }
}

extension Color {
    static let routePink = Color(red: 1, green: 61 / 255, blue: 143 / 255)
    static let hudSheet = Color(red: 9 / 255, green: 15 / 255, blue: 26 / 255)
    static let signBlue = Color(red: 30 / 255, green: 58 / 255, blue: 92 / 255)
}

struct SheetView: View {
    let sheet: AppSheet
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            Group {
                switch sheet {
                case .siri: SiriSheet()
                case .navigation: NavigationAppSheet()
                case .speechModel: if #available(iOS 26, *) { SpeechModelSheet() }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Color.hudSheet)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fertig") { dismiss() }.fontWeight(.semibold)
                }
            }
        }
        .tint(.routePink)
        .preferredColorScheme(.dark)
        .presentationDragIndicator(.visible)
    }
}

/// "Siri": the conversation as it goes, the sentences Siri knows, the Shortcuts app
struct SiriSheet: View {
    var body: some View {
        List {
            Section {
                VStack(alignment: .leading, spacing: 8) {
                    bubble("Navigiere mit tiny maps", mine: true)
                    bubble("Wohin?", mine: false)
                    bubble("Stephansplatz", mine: true)
                    HStack(spacing: 12) {
                        RouteTile().frame(width: 44, height: 44)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Route zum Stephansplatz").font(.headline)
                            Text("Startet in tiny maps, an deinem Standort").font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    .padding(.top, 8)
                }
                .padding(.vertical, 8)
                .accessibilityElement(children: .combine)
            }
            Section {
                phrase("„Navigiere mit tiny maps“", "Siri fragt nach dem Ziel")
                phrase("„Navigiere mit tiny maps nach Hause“", "Zuhause, Arbeit und deine Favoriten")
                phrase("„Zeig Café Central in tiny maps“", "Ein Favorit auf der Karte")
                phrase("„Beende die Navigation in tiny maps“", "Auch bei gesperrtem iPhone")
            } header: {
                Text("Sag zu Siri")
            } footer: {
                Text("Auf Englisch: „Navigate with tiny maps“. Ein Ziel, das nicht in deinen Favoriten ist, sagst du, wenn Siri fragt.")
            }
            Section {
                Button {
                    if let url = URL(string: "shortcuts://") { UIApplication.shared.open(url) }
                } label: {
                    HStack {
                        Text("In der Kurzbefehle-App öffnen")
                        Spacer()
                        Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                    }
                }
            }
        }
        .listStyle(.insetGrouped)
        .navigationTitle("Siri")
    }

    private func bubble(_ text: LocalizedStringKey, mine: Bool) -> some View {
        Text(text)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .background(mine ? Color.white.opacity(0.12) : Color.signBlue, in: RoundedRectangle(cornerRadius: 18))
            .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
    }

    private func phrase(_ said: LocalizedStringKey, _ what: LocalizedStringKey) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(said)
            Text(what).font(.subheadline).foregroundStyle(.secondary)
        }
        .padding(.vertical, 4)
    }
}

/// "Navigation": tiny maps as the default navigation app, the system setting drawn, what another app hands over
struct NavigationAppSheet: View {
    var body: some View {
        VStack(spacing: 0) {
            List {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Navigation mit tiny maps").font(.title.bold())
                        Text("Wählst du tiny maps als Navigations-App, öffnen Adressen und Routen aus Kalender, Kontakten und anderen Apps hier, mit Ansagen auch bei gesperrtem iPhone.")
                            .foregroundStyle(.secondary)
                    }
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 8, leading: 0, bottom: 8, trailing: 0))
                }
                Section {
                    HStack(spacing: 12) {
                        Image(systemName: "map.fill").foregroundStyle(.white).frame(width: 30, height: 30)
                            .background(Color(red: 0.51, green: 0.64, blue: 0.55), in: RoundedRectangle(cornerRadius: 7))
                        Text("Karten")
                    }
                    HStack(spacing: 12) {
                        RouteTile().frame(width: 30, height: 30)
                        Text("tiny maps")
                        Spacer()
                        Image(systemName: "checkmark").foregroundStyle(Color.routePink).fontWeight(.semibold)
                    }
                } header: {
                    Text("Einstellungen, Apps, Standard-Apps, Navigation")
                }
                .accessibilityElement(children: .combine)
                Section {
                    LabeledContent("Ziel", value: String(localized: "Adresse oder Ort"))
                    LabeledContent("Start", value: String(localized: "Dein Standort"))
                    LabeledContent("Auto, Rad oder zu Fuß", value: String(localized: "Wählst du hier"))
                } header: {
                    Text("Was eine andere App übergibt")
                }
            }
            .listStyle(.insetGrouped)
            VStack(spacing: 12) {
                Button {
                    let name = if #available(iOS 18.3, *) { UIApplication.openDefaultApplicationsSettingsURLString } else { UIApplication.openSettingsURLString }
                    guard let url = URL(string: name) else { return }
                    UIApplication.shared.open(url)
                } label: {
                    Text("Einstellungen öffnen").fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 50)
                }
                .buttonStyle(.borderedProminent)
                .foregroundStyle(Color.hudSheet)
                Text("Nur in der EU, ab iOS 18.4.").font(.footnote).foregroundStyle(.secondary)
            }
            .padding(.horizontal, 16).padding(.bottom, 16)
        }
    }
}

/// Before iOS fetches Apple's speech recognition for a language: what it is, one button, then the download
@available(iOS 26, *)
struct SpeechModelSheet: View {
    private var speech: SpeechController { SpeechController.shared }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Spracherkennung für \(speech.languageName)").font(.title2.bold())
            Text("Die Suche per Sprache nutzt die Spracherkennung von Apple. iOS lädt sie einmal auf dein iPhone, danach geht sie ohne Netz. Die Aufnahme verlässt das Gerät nicht.")
                .foregroundStyle(.secondary)
            if let p = speech.progress {
                ProgressView(value: p).tint(.routePink)
            }
            if speech.failed { Text("Das Laden hat nicht geklappt. Versuch es später noch einmal.").foregroundStyle(.red) }
            Spacer(minLength: 0)
            if speech.progress == nil {
                Button { speech.decide(true) } label: {
                    Text("Laden").fontWeight(.semibold).frame(maxWidth: .infinity, minHeight: 50)
                }
                .buttonStyle(.borderedProminent).foregroundStyle(Color.hudSheet)
                Button("Abbrechen") { speech.decide(false) }.frame(maxWidth: .infinity, minHeight: 44)
            }
        }
        .padding(16)
        .presentationDetents([.medium])
        .interactiveDismissDisabled(speech.progress != nil)
        .onDisappear { speech.decide(false) }
    }
}

/// The app's sign: the sea with the pink route to a white point
struct RouteTile: View {
    var body: some View {
        Canvas { ctx, size in
            let s = size.width / 44
            ctx.fill(Path(roundedRect: CGRect(origin: .zero, size: size), cornerRadius: 7 * s), with: .color(Color(red: 46 / 255, green: 145 / 255, blue: 176 / 255)))
            var p = Path()
            p.move(to: CGPoint(x: 8 * s, y: 34 * s))
            p.addCurve(to: CGPoint(x: 22 * s, y: 16 * s), control1: CGPoint(x: 16 * s, y: 30 * s), control2: CGPoint(x: 14 * s, y: 18 * s))
            p.addCurve(to: CGPoint(x: 36 * s, y: 8 * s), control1: CGPoint(x: 30 * s, y: 14 * s), control2: CGPoint(x: 32 * s, y: 10 * s))
            ctx.stroke(p, with: .color(.routePink), style: StrokeStyle(lineWidth: 4 * s, lineCap: .round))
            ctx.fill(Path(ellipseIn: CGRect(x: 32 * s, y: 4 * s, width: 8 * s, height: 8 * s)), with: .color(.white))
        }
        .accessibilityHidden(true)
    }
}
#endif
