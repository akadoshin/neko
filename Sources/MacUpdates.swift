#if NEKO_UPDATES
import SwiftUI
import Sparkle

/// One process-wide updater. Sparkle owns both the schedule and user preferences.
@MainActor final class MacUpdates: NSObject, ObservableObject, @preconcurrency SPUStandardUserDriverDelegate {
    @Published private(set) var canCheck = false
    @Published private(set) var automaticChecks = false
    @Published private(set) var automaticInstalls = false
    @Published private(set) var waitingVersion: String?
    private var busy = false
    private var started = false
    private lazy var controller = SPUStandardUpdaterController(
        startingUpdater: false, updaterDelegate: nil, userDriverDelegate: self
    )
    private var updater: SPUUpdater { controller.updater }

    func start() {
        guard !started else { return }
        started = true
        controller.startUpdater()
        updater.publisher(for: \.canCheckForUpdates).assign(to: &$canCheck)
        updater.publisher(for: \.automaticallyChecksForUpdates).assign(to: &$automaticChecks)
        updater.publisher(for: \.automaticallyDownloadsUpdates).assign(to: &$automaticInstalls)
    }

    func setChecks(_ enabled: Bool) { updater.automaticallyChecksForUpdates = enabled }
    func setInstalls(_ enabled: Bool) { updater.automaticallyDownloadsUpdates = enabled }
    func check() { updater.checkForUpdates() }

    // Scheduled prompts wait for the viewer to leave playback. User actions stay immediate.
    func setBusy(_ value: Bool) {
        busy = value
        if !busy, waitingVersion != nil { check() }
    }
    var supportsGentleScheduledUpdateReminders: Bool { true }
    func standardUserDriverShouldHandleShowingScheduledUpdate(_ update: SUAppcastItem,
                                                               andInImmediateFocus immediateFocus: Bool) -> Bool {
        !busy
    }
    func standardUserDriverWillHandleShowingUpdate(_ handleShowingUpdate: Bool,
                                                  forUpdate update: SUAppcastItem, state: SPUUserUpdateState) {
        if !handleShowingUpdate { waitingVersion = update.displayVersionString }
    }
    func standardUserDriverDidReceiveUserAttention(forUpdate update: SUAppcastItem) { waitingVersion = nil }
    func standardUserDriverWillFinishUpdateSession() { waitingVersion = nil }
}

struct UpdateCommands: Commands {
    @ObservedObject var updates: MacUpdates
    let language: String

    var body: some Commands {
        CommandGroup(after: .appInfo) {
            Button {
                updates.check()
            } label: {
                Label(updates.waitingVersion.map { "Neko \($0)…" } ??
                      (language == "es" ? "Buscar actualizaciones…" : "Check for Updates…"),
                      systemImage: "arrow.triangle.2.circlepath")
            }
            .disabled(!updates.canCheck)
            Menu(language == "es" ? "Actualizaciones automáticas" : "Automatic Updates") {
                Toggle(language == "es" ? "Buscar cada 6 horas" : "Check every 6 hours",
                       isOn: Binding(get: { updates.automaticChecks }, set: updates.setChecks))
                Toggle(language == "es" ? "Descargar e instalar al salir" : "Download and install on quit",
                       isOn: Binding(get: { updates.automaticChecks && updates.automaticInstalls }, set: updates.setInstalls))
                    .disabled(!updates.automaticChecks)
            }
        }
    }
}
#endif
