import SwiftUI
import WebKit

/// The local preferences page can open this panel, but cannot ask for a URL or a network request.
@MainActor final class PhoneUpdateEntry: NSObject, ObservableObject, WKScriptMessageHandler {
    @Published var showing = false
    @Published private(set) var browsing = false
    private weak var browser: Browser?

    func attach(to browser: Browser) {
        self.browser = browser
        browser.view.configuration.userContentController.add(self, contentWorld: browser.world, name: "nekoUpdates")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        let origin = message.frameInfo.securityOrigin
        guard let browser, message.webView === browser.view, message.frameInfo.isMainFrame,
              origin.protocol == "https", origin.host == Source.url.host, [0, 443].contains(origin.port),
              let request = message.body as? [String: Any], browser.accepts(request) else { return }
        switch request["action"] as? String {
        case "browsing": browsing = true
        case "busy": browsing = false
        case "preferences" where browser.ready && !browser.watching && browser.activeChannel == nil:
            showing = true
        default: break
        }
    }
}

extension PhoneUpdates {
    static func make() -> PhoneUpdates {
        #if DEBUG && targetEnvironment(simulator)
        let expiryFixture = ProcessInfo.processInfo.arguments.contains("-NekoExpiryFixture")
        if expiryFixture || ProcessInfo.processInfo.arguments.contains("-NekoUpdateFixture") {
            let suite = "local.neko.updates.fixture"
            let defaults = UserDefaults(suiteName: suite)!
            defaults.removePersistentDomain(forName: suite)
            let expiry = expiryFixture ? PhoneSigningExpiry.profile(Date().addingTimeInterval(86400)) : nil
            let updates = PhoneUpdates(channel: .local, defaults: defaults, profileExpiry: expiry) {
                Data(#"{"version":"99.1.0","build":42,"minimumOS":"17.0"}"#.utf8)
            }
            if expiryFixture { updates.automatic = false }
            return updates
        }
        #endif
        return PhoneUpdates()
    }
}

private func signingExpiryText(_ expiry: PhoneSigningExpiry) -> String {
    let style = Date.FormatStyle(date: .abbreviated, time: .shortened, locale: Locale(identifier: NekoLanguage.current))
    let date = expiry.date.formatted(style)
    switch expiry {
    case .profile:
        return NekoLanguage.isEnglish ? "Signing profile expires \(date)" : "El perfil de firma vence el \(date)"
    case .certificate:
        return NekoLanguage.isEnglish ? "Signing certificate expires \(date)" : "El certificado de firma vence el \(date)"
    }
}

struct PhoneUpdateNotice: View {
    enum Kind: Equatable {
        case release(PhoneBuild), expiry(PhoneSigningExpiry)
    }
    let kind: Kind
    let show: () -> Void
    let dismiss: () -> Void
    private var en: Bool { NekoLanguage.isEnglish }

    private var labels: (title: String, action: String, close: String, id: String) {
        switch kind {
        case .release(let release):
            return (en ? "Neko \(release.version) is available" : "Neko \(release.version) está disponible",
                    en ? "View update" : "Ver actualización",
                    en ? "Remind me tomorrow" : "Recordármelo mañana", "neko.update.notice")
        case .expiry(let date):
            return (signingExpiryText(date), en ? "How to renew" : "Cómo renovar la firma",
                    en ? "Dismiss reminder" : "Cerrar recordatorio", "neko.expiry.notice")
        }
    }

    var body: some View {
        let labels = self.labels
        HStack(spacing: 0) {
            Button(action: show) {
                HStack(spacing: 12) {
                    Image("Logo").resizable().scaledToFit().frame(width: 36, height: 36).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(labels.title).font(.headline)
                        Text(labels.action).font(.subheadline.bold()).foregroundStyle(Color.neko)
                    }
                    Spacer(minLength: 0)
                }.frame(minHeight: 48).contentShape(Rectangle())
            }.accessibilityIdentifier(labels.id)
            Button(action: dismiss) {
                Image(systemName: "xmark").frame(width: 48, height: 48).contentShape(Rectangle())
            }.accessibilityLabel(labels.close)
        }
        .buttonStyle(.plain)
        .padding(.vertical, 9).padding(.leading, 15)
        .background(Color(white: 0.13), in: RoundedRectangle(cornerRadius: 16))
        .shadow(color: .black.opacity(0.45), radius: 10, y: 4)
        .frame(maxWidth: 440)
        .padding(.horizontal, 14)
        .task(id: kind) {
            guard !UIAccessibility.isVoiceOverRunning else { return }
            do { try await Task.sleep(for: .seconds(20)) } catch { return }
            guard !Task.isCancelled, !UIAccessibility.isVoiceOverRunning else { return }
            dismiss()
        }
    }
}

struct PhoneUpdateView: View {
    @ObservedObject var updates: PhoneUpdates
    @Environment(\.dismiss) private var dismiss
    @State private var checking = false
    private var en: Bool { NekoLanguage.isEnglish }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    HStack(spacing: 14) {
                        Image("Logo").resizable().scaledToFit().frame(width: 50, height: 50).accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Neko").font(.title2.bold())
                            if let installed = updates.installed {
                                Text(en ? "Installed \(installed.label)" : "Versión instalada \(installed.label)")
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }
                        }
                    }
                    if let expiry = updates.signingExpiry {
                        Divider()
                        VStack(alignment: .leading, spacing: 10) {
                            Label(signingExpiryText(expiry), systemImage: "calendar.badge.clock")
                                .font(.headline).accessibilityIdentifier("neko.expiry.date")
                            Text(en ? "Renew before this date with the same Apple Account. In AltStore Classic, tap My Apps → Refresh All. If you used Xcode, run Neko again with the same team and bundle ID."
                                    : "Renueva la firma antes de esa fecha con la misma cuenta de Apple. En AltStore Classic, toca My Apps → Refresh All. Si usaste Xcode, vuelve a ejecutar Neko con el mismo equipo y el mismo identificador de la app.")
                                .font(.subheadline).foregroundStyle(.secondary)
                            Toggle(en ? "Remind me once in Neko during the last 48 hours"
                                      : "Avisarme una vez en Neko durante las últimas 48 horas",
                                   isOn: $updates.expiryReminders)
                                .font(.subheadline).accessibilityIdentifier("neko.expiry.reminders")
                        }
                        Divider()
                    }
                    if checking {
                        NekoLoading(en ? "Checking for updates…" : "Buscando actualizaciones…")
                    } else {
                        details
                    }
                    Group {
                        if case .available = updates.status {
                            checkButton
                        } else {
                            checkButton.buttonStyle(PhoneInkAction())
                        }
                    }
                    .disabled(checking)
                    .task(id: checking) {
                        guard checking else { return }
                        await updates.check(manual: true, english: en)
                        checking = false
                    }
                    Divider()
                    Toggle(en ? "Check automatically" : "Buscar automáticamente", isOn: $updates.automatic)
                        .font(.headline)
                    Text(en ? "When you open Neko, it checks for new versions and waits until playback ends to let you know."
                            : "Al abrir Neko, la app busca nuevas versiones y espera a que termines de ver el vídeo para avisarte.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }.frame(maxWidth: 520, alignment: .leading).padding(22)
            }
            .frame(maxWidth: .infinity)
            .background(Color("Ink"))
            .onAppear {
                if let notice = updates.notice { updates.remindLater(notice) }
            }
            .navigationTitle(en ? "Neko updates" : "Actualizaciones de Neko")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(NekoLanguage.text("Done")) { dismiss() }
                }
            }
        }
    }

    private var checkButton: some View {
        Button { checking = true } label: {
            Label(en ? "Check now" : "Buscar ahora", systemImage: "arrow.clockwise")
                .frame(maxWidth: .infinity, minHeight: 44)
        }
    }

    private var destination: String {
        switch updates.channel {
        case .local: return en ? "See installation instructions" : "Ver instrucciones de instalación"
        case .appstore: return en ? "Open App Store" : "Abrir App Store"
        case .testflight: return en ? "Open TestFlight" : "Abrir TestFlight"
        }
    }

    @ViewBuilder private var details: some View {
        switch updates.status {
        case .idle: EmptyView()
        case .current:
            Label(en ? "Neko is up to date." : "Neko está al día.", systemImage: "checkmark.circle")
        case .requiresOS(let version):
            Text(en ? "The new version requires iOS \(version) or later."
                    : "La nueva versión requiere iOS \(version) o posterior.")
        case .failed:
            Text(en ? "Couldn’t check for updates. Try again later."
                    : "No se pudieron buscar actualizaciones. Inténtalo más tarde.")
        case .available(let release, let url):
            VStack(alignment: .leading, spacing: 12) {
                Text(en ? "Neko \(release.label) is available" : "Neko \(release.label) está disponible")
                    .font(.title3.bold())
                if updates.channel == .local {
                    Text(en ? "Use Xcode or contact the person who registered this device to install the new build."
                            : "Para instalar la nueva versión, usa Xcode o contacta a quien registró este dispositivo.")
                }
                Link(destination: url) {
                    Label(destination, systemImage: "arrow.up.right")
                        .frame(maxWidth: .infinity, minHeight: 44)
                }.buttonStyle(PhoneInkAction()).accessibilityIdentifier("neko.update.instructions")
                if updates.automatic {
                    Button(en ? "Remind me tomorrow" : "Recordármelo mañana") {
                        updates.remindLater(release)
                        dismiss()
                    }.frame(minHeight: 44)
                    Button(en ? "Skip this build" : "Omitir esta compilación") {
                        updates.skip(release)
                        dismiss()
                    }.frame(minHeight: 44).foregroundStyle(.secondary)
                }
            }
        }
    }
}
