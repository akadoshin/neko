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
    @AppStorage(NekoLanguage.key) private var languageChoice = "system"
    @AppStorage("showNekoMenu") private var showMenu=true
    @AppStorage("showNekoDesk") private var showDesk=false
    @AppStorage("showNekoTitles") private var titles=true
    @StateObject private var deskWindow=DeskWindow()
    @StateObject private var tv=TVController()
    #if !CHECKS
    @StateObject private var handset=Handset()
    #endif
    @StateObject private var downloads=OfflineController()
    @StateObject private var duo=DuoRoom()
    @StateObject private var duoWindow=DuoWindow()
    #if NEKO_UPDATES
    @StateObject private var updates = MacUpdates()
    #endif
    private func showDuo(){
        duoWindow.show(duo,on:tv.controlScreen ?? b.view.window?.screen,appearance:b.loadingAppearance)
        b.duoEvent(["kind":"read"])
    }
    private func attachDuo(){
        #if !CHECKS
        b.attachHousehold(duo)
        #endif
        tv.pairStatus={ [weak duo] in
            guard let duo,duo.active,duo.matches,!duo.advancing,!duo.ended,
                  let number=duo.nextNumber else{return nil}
            return (duo.marathon,duo.peerNext==number)
        }
        duo.display={ [weak b] packet in b?.duoEvent(packet) }
        duo.notify={ [weak b, weak duoWindow] in
            duoWindow?.alert()
            if duoWindow?.unread==true {b?.duoEvent(["kind":"unread"])}
        }
        b.onDuo={ [weak b, weak duo, weak duoWindow, weak tv] action,value in
            guard let duo else{return}
            if ["duo","duoQuick","duoJoin","duoLink","duoAccept"].contains(action) {
                if action=="duoJoin" {duo.previewInvitation(value as? String)}
                if action=="duoLink" {duo.startDirected()}
                if action=="duoAccept" && !duo.hasHouseholdInvite {return}
                if action=="duoQuick" {duo.startTogether()}
                if action=="duoAccept" {duo.acceptHousehold()}
                duoWindow?.show(duo,on:tv?.controlScreen ?? b?.view.window?.screen,appearance:b?.loadingAppearance)
                b?.duoEvent(["kind":"read"])
            } else {
                if action=="reset" {duoWindow?.reset()}
                duo.input(action,value)
            }
        }
    }
    var body: some Scene {
        let language = NekoLanguage.resolve(languageChoice)
        Window("Neko", id:"neko") {
            Shell(b:b)
                .safeAreaInset(edge:.bottom,spacing:0) {
                    if tv.casting && !b.watching {TVNowPlaying(controller:tv,desk:b.desk)}
                    #if !CHECKS
                    if !b.watching && !tv.casting {HandsetBar(model:handset)}
                    #endif
                }
                .environment(\.locale, Locale(identifier: language))
                #if NEKO_UPDATES
                .onAppear { updates.start() }
                .onChange(of: b.watching || duo.active || b.presenting || b.wireless || tv.casting, initial: true) { _, busy in
                    updates.setBusy(busy)
                }
                #endif
                #if !CHECKS
                .sheet(isPresented:$handset.expanded){HandsetPanel(model:handset)}
                .onOpenURL {url in if !handset.open(url){b.friendLink(url)}}
                .onAppear {handset.attach(b);tv.connectRemote(handset,duo:duo)}
                .onAppear { attachDuo();tv.attach(b);downloads.attach(b);deskWindow.show(showDesk,browser:b) }
                .onReceive(NotificationCenter.default.publisher(for:NSApplication.willTerminateNotification)) { _ in downloads.shutdown();tv.close();duo.leave();duoWindow.reset() }
                .onReceive(NotificationCenter.default.publisher(for:NSWindow.willCloseNotification)) { note in
                    if let w=note.object as? NSWindow,w === b.view.window {downloads.shutdown();tv.close();duo.leave();duoWindow.reset()}
                }
                .onChange(of:language) { _,_ in deskWindow.updateTitle() }
                .onChange(of:showDesk) { _,enabled in deskWindow.show(enabled,browser:b) }
                #endif
        }
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width:1280, height:805)
        .windowResizability(.contentMinSize)
        .commands {
            #if NEKO_UPDATES
            UpdateCommands(updates: updates, language: language)
            #endif
            CommandGroup(replacing:.newItem) {}
            CommandMenu(NekoLanguage.text("Playback", language:language)) {
                Button(NekoLanguage.text("Open Downloads", language:language)){b.command("downloads")}
                    .keyboardShortcut("d",modifiers:[.command,.shift]).disabled(!b.ready)
                Button(NekoLanguage.text("Download current video", language:language)){b.command("download")}
                    .keyboardShortcut("s",modifiers:[.command,.option]).disabled(!b.watching)
                Divider()
                Button(b.presenting || b.wireless || tv.casting ? NekoLanguage.text("Playback controls", language:language):NekoLanguage.text("Cast to another screen", language:language)){b.command("cast")}
                    .keyboardShortcut("t",modifiers:[.command,.shift]).disabled(!b.watching && !tv.casting)
                if b.presenting || tv.casting {
                    Button(NekoLanguage.text("Return to Mac", language:language)){tv.restore()}
                        .keyboardShortcut("t",modifiers:[.command,.option])
                }
                Button(b.mini ? NekoLanguage.text("Return to normal window", language:language) : NekoLanguage.text("Mini player", language:language)) { b.command("mini") }
                    .keyboardShortcut("m", modifiers:[.command,.shift]).disabled(!b.watching)
                Button(NekoLanguage.text("Play or pause", language:language)) { b.command("toggle") }.disabled(!b.watching && !tv.casting)
                Button(NekoLanguage.text("Back 10 s", language:language)) { b.command("rewind") }.disabled(!b.watching && !tv.casting)
                Button(NekoLanguage.text("Forward 10 s", language:language)) { b.command("forward") }.disabled(!b.watching && !tv.casting)
                Divider()
                SleepOptions(b:b,desk:b.desk)
                Divider()
                Toggle(NekoLanguage.text("Show Neko in the menu bar", language:language),isOn:$showMenu)
                Toggle(NekoLanguage.text("Desktop panel", language:language),isOn:$showDesk).keyboardShortcut("e",modifiers:[.command,.shift])
                Toggle(NekoLanguage.text("Show titles in panels", language:language),isOn:$titles)
                Button(NekoLanguage.text("Center desktop panel", language:language)){
                    showDesk=true
                    deskWindow.show(true,browser:b)
                    deskWindow.center()
                }
            }
            CommandMenu(NekoLanguage.text("Watch Together", language:language)) {
                Button(duoWindow.unread ? NekoLanguage.text("Open room · New activity", language:language):NekoLanguage.text("Open room", language:language)){showDuo()}
                    .keyboardShortcut("j",modifiers:[.command,.shift])
                Button(NekoLanguage.text("Sync again", language:language)){duo.resync()}.disabled(!duo.active)
                Divider()
                ForEach(Array(DuoReaction.allCases.prefix(6).enumerated()),id:\.offset){i,r in
                    Button{duo.react(r)}label:{Label {Text(r.label)} icon:{DuoArt(reaction:r).frame(width:19,height:19)}}
                        .keyboardShortcut(KeyEquivalent(Character(String(i+1))),modifiers:[.option,.command])
                        .disabled(duo.phase != .paired)
                }
                Divider()
                Button(NekoLanguage.text("Leave room", language:language)){duo.leave()}.disabled(duo.phase == .idle)
            }
            CommandMenu(NekoLanguage.text("Navigation", language:language)) {
                Button(NekoLanguage.text("Home", language:language)) { b.command("home") }.keyboardShortcut("1")
                Button(NekoLanguage.text("Explore", language:language)) { b.command("browse") }.keyboardShortcut("2")
                Button(NekoLanguage.text("My List", language:language)) { b.command("saved") }.keyboardShortcut("3")
                Button(NekoLanguage.text("What's New", language:language)) { b.command("news") }.keyboardShortcut("4")
                Button(NekoLanguage.text("My profile", language:language)) { b.command("profile") }.keyboardShortcut("p",modifiers:[.command,.shift]).disabled(b.watching)
                Button(NekoLanguage.text("Ask Mika", language:language)) { b.command("mika") }.keyboardShortcut("j").disabled(b.watching)
                Button(NekoLanguage.text("Continue watching", language:language)) { b.command("resume") }.keyboardShortcut("s",modifiers:[.command,.shift]).disabled(b.watching)
                Button(NekoLanguage.text("Search", language:language)) { b.command("search") }.keyboardShortcut("k")
                Divider()
                Button(NekoLanguage.text("Back", language:language)) { b.command("back") }.keyboardShortcut("[")
                Button(NekoLanguage.text("Refresh", language:language)) { b.command("reload") }.keyboardShortcut("r")
                Button(NekoLanguage.text("Add to or remove from My List", language:language)) { b.command("save") }.keyboardShortcut("d")
                Button(NekoLanguage.text("Full screen", language:language)) { b.command("fullscreen") }.keyboardShortcut("t").disabled(!b.watching)
                Button(NekoLanguage.text("Preferences", language:language)) { b.command("settings") }.keyboardShortcut(",")
            }
        }
        #if !CHECKS
        MenuBarExtra(isInserted:$showMenu) {
            VStack(spacing:0){
                if handset.hosting {
                    Button {NSApp.activate(ignoringOtherApps:true);handset.show()}label:{
                        Label(handsetText("Mando del celular","Phone remote"),systemImage:"iphone.radiowaves.left.and.right")
                    }.buttonStyle(.plain).padding(.top,10)
                }else{HandsetBar(model:handset)}
                DeskControls(b:b,desk:b.desk,floating:false)
            }
        } label: {
            MenuGlyph(desk:b.desk).id(language)
        }
        .menuBarExtraStyle(.window)
        #endif
    }
}
