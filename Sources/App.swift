import SwiftUI

@MainActor final class Delegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationDidFinishLaunching(_ notification: Notification) {
        #if !CHECKS
        NSApp.activate(ignoringOtherApps: true)
        #endif
        if let window = NSApp.windows.first(where: { $0.canBecomeMain }) {
            window.isRestorable = false
            window.titlebarSeparatorStyle = .none
            window.backgroundColor = NSColor(white:0.045,alpha:1)
        }
    }
}

@main struct NekoApp: App {
    @NSApplicationDelegateAdaptor(Delegate.self) var delegate
    @StateObject private var b = Browser()
    @AppStorage("showNekoMenu") private var showMenu=true
    @AppStorage("showNekoDesk") private var showDesk=false
    @AppStorage("showNekoTitles") private var titles=true
    @StateObject private var deskWindow=DeskWindow()
    @StateObject private var tv=TVController()
    @StateObject private var downloads=OfflineController()
    @StateObject private var duo=DuoRoom()
    @StateObject private var duoWindow=DuoWindow()
    private func showDuo(){
        duoWindow.show(duo,on:tv.controlScreen ?? b.view.window?.screen)
        b.duoEvent(["kind":"read"])
    }
    private func attachDuo(){
        duo.display={ [weak b] packet in b?.duoEvent(packet) }
        duo.notify={ [weak b, weak duoWindow] in
            duoWindow?.alert()
            if duoWindow?.unread==true {b?.duoEvent(["kind":"unread"])}
        }
        b.onDuo={ [weak b, weak duo, weak duoWindow, weak tv] action,value in
            guard let duo else{return}
            if action=="duo" {
                duoWindow?.show(duo,on:tv?.controlScreen ?? b?.view.window?.screen)
                b?.duoEvent(["kind":"read"])
            } else {
                if action=="reset" {duoWindow?.reset()}
                duo.input(action,value)
            }
        }
    }
    var body: some Scene {
        Window("Neko", id:"neko") {
            Shell(b:b)
                #if !CHECKS
                .onAppear { attachDuo();tv.attach(b);downloads.attach(b);deskWindow.show(showDesk,browser:b) }
                .onReceive(NotificationCenter.default.publisher(for:NSApplication.willTerminateNotification)) { _ in downloads.shutdown();tv.close();duo.leave();duoWindow.reset() }
                .onReceive(NotificationCenter.default.publisher(for:NSWindow.willCloseNotification)) { note in
                    if let w=note.object as? NSWindow,w === b.view.window {downloads.shutdown();tv.close();duo.leave();duoWindow.reset()}
                }
                .onChange(of:showDesk) { _,enabled in deskWindow.show(enabled,browser:b) }
                #endif
        }
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width:1280, height:805)
        .windowResizability(.contentMinSize)
        .commands {
            CommandGroup(replacing:.newItem) {}
            CommandMenu("Reproducción") {
                Button("Abrir descargas"){b.command("downloads")}
                    .keyboardShortcut("d",modifiers:[.command,.shift]).disabled(!b.ready)
                Button("Descargar vídeo actual"){b.command("download")}
                    .keyboardShortcut("s",modifiers:[.command,.option]).disabled(!b.watching)
                Divider()
                Button(b.presenting || b.wireless ? "Mando de reproducción":"Transmitir a otra pantalla"){b.command("cast")}
                    .keyboardShortcut("t",modifiers:[.command,.shift]).disabled(!b.watching)
                if b.presenting {
                    Button("Volver al Mac"){tv.restore()}
                        .keyboardShortcut("t",modifiers:[.command,.option])
                }
                Button(b.mini ? "Volver a la ventana normal" : "Mini reproductor") { b.command("mini") }
                    .keyboardShortcut("m", modifiers:[.command,.shift]).disabled(!b.watching)
                Button("Reproducir o pausar") { b.command("toggle") }.disabled(!b.watching)
                Button("Retroceder 10 s") { b.command("rewind") }.disabled(!b.watching)
                Button("Avanzar 10 s") { b.command("forward") }.disabled(!b.watching)
                Divider()
                SleepOptions(b:b,desk:b.desk)
                Divider()
                Toggle("Neko en la barra de menús",isOn:$showMenu)
                Toggle("Panel de escritorio",isOn:$showDesk).keyboardShortcut("e",modifiers:[.command,.shift])
                Toggle("Mostrar títulos en los paneles",isOn:$titles)
                Button("Centrar panel de escritorio"){
                    showDesk=true
                    deskWindow.show(true,browser:b)
                    deskWindow.center()
                }
            }
            CommandMenu("Ver juntos") {
                Button(duoWindow.unread ? "Abrir sala · Hay novedades":"Abrir sala"){showDuo()}
                    .keyboardShortcut("j",modifiers:[.command,.shift])
                Button("Volver a sincronizar"){duo.resync()}.disabled(!duo.active)
                Divider()
                ForEach(Array(DuoReaction.allCases.enumerated()),id:\.offset){i,r in
                    Button{duo.react(r)}label:{Label {Text(r.label)} icon:{DuoArt(reaction:r).frame(width:19,height:19)}}
                        .keyboardShortcut(KeyEquivalent(Character(String(i+1))),modifiers:[.option,.command])
                        .disabled(duo.phase != .paired)
                }
                Divider()
                Button("Salir de la sala"){duo.leave()}.disabled(duo.phase == .idle)
            }
            CommandMenu("Navegación") {
                Button("Inicio") { b.command("home") }.keyboardShortcut("1")
                Button("Explorar") { b.command("browse") }.keyboardShortcut("2")
                Button("Mi lista") { b.command("saved") }.keyboardShortcut("3")
                Button("Novedades") { b.command("news") }.keyboardShortcut("4")
                Button("Mi perfil") { b.command("profile") }.keyboardShortcut("p",modifiers:[.command,.shift]).disabled(b.watching)
                Button("Preguntar a Mika") { b.command("mika") }.keyboardShortcut("j").disabled(b.watching)
                Button("Continuar viendo") { b.command("resume") }.keyboardShortcut("s",modifiers:[.command,.shift]).disabled(b.watching)
                Button("Buscar") { b.command("search") }.keyboardShortcut("k")
                Divider()
                Button("Atrás") { b.command("back") }.keyboardShortcut("[")
                Button("Actualizar") { b.command("reload") }.keyboardShortcut("r")
                Button("Añadir o quitar de Mi lista") { b.command("save") }.keyboardShortcut("d")
                Button("Pantalla completa") { b.command("fullscreen") }.keyboardShortcut("t").disabled(!b.watching)
                Button("Preferencias") { b.command("settings") }.keyboardShortcut(",")
            }
        }
        #if !CHECKS
        MenuBarExtra(isInserted:$showMenu) {
            DeskControls(b:b,desk:b.desk,floating:false)
        } label: {
            MenuGlyph(desk:b.desk)
        }
        .menuBarExtraStyle(.window)
        #endif
    }
}
