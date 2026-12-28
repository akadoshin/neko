import SwiftUI
import WebKit
import AVKit

@main struct NekoPhone: App {
    @AppStorage(NekoLanguage.key) private var languageChoice = "system"

    var body: some Scene {
        WindowGroup {
            PhoneScreen().preferredColorScheme(.dark).tint(.neko)
                .environment(\.locale, Locale(identifier: NekoLanguage.resolve(languageChoice)))
        }
    }
}

extension Color {
    static let neko = Color(red:1,green:0.47,blue:0.30)
}

struct PhoneInkAction: ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    @Environment(\.accessibilityReduceMotion) private var reduce

    private struct Print: Shape {
        func path(in rect: CGRect) -> Path {
            let w=rect.width, h=rect.height
            var ink=Path()
            ink.move(to: CGPoint(x:0,y:5))
            ink.addLines([CGPoint(x:5,y:0),CGPoint(x:w,y:0),CGPoint(x:w,y:h-11),
                          CGPoint(x:w-11,y:h),CGPoint(x:0,y:h)])
            ink.closeSubpath()
            return ink
        }
    }
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .multilineTextAlignment(.center)
            .padding(.horizontal,16).padding(.vertical,6).frame(minHeight:48)
            .foregroundStyle(enabled ? Color.black : .white.opacity(0.7))
            .background(enabled ? Color.neko : .white.opacity(0.12),in:Print())
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.82 : 1)
            .scaleEffect(configuration.isPressed && !reduce ? 0.98 : 1)
            .animation(reduce ? nil : .easeOut(duration:0.12),value:configuration.isPressed)
    }
}

struct PhoneWeb: UIViewRepresentable {
    let web: WKWebView
    func makeUIView(context:Context) -> WKWebView {web}
    func updateUIView(_ uiView:WKWebView,context:Context) {}
}

private struct PhoneScreen: View {
    @StateObject private var browser = Browser()
    @StateObject private var downloads = OfflineController()
    @StateObject private var duo = PhoneRooms()
    @StateObject private var watching = NowWatching()
    @StateObject private var updates = PhoneUpdates.make()
    @StateObject private var updateEntry = PhoneUpdateEntry()
    @State private var expiryNotice: PhoneSigningExpiry?
    @State private var requested: PocketLink?
    @State private var started = false
    @State private var chooseOutput = false
    @State private var roomHeight:PresentationDetent = .large
    @Environment(\.scenePhase) private var phase
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.layoutDirection) private var direction

    private var canPresentUpdates: Bool {
        phase == .active && browser.ready && !browser.watching && browser.activeChannel == nil &&
        !downloads.showing && !duo.showing && !chooseOutput && !updateEntry.showing
    }
    private var canCheckForUpdates: Bool { canPresentUpdates && updates.automatic }
    private var canShowNotice: Bool { canPresentUpdates && updateEntry.browsing }
    private var notice: PhoneUpdateNotice.Kind? {
        if let expiryNotice { return .expiry(expiryNotice) }
        return updates.notice.map(PhoneUpdateNotice.Kind.release)
    }

    private var provider: Binding<Browser.ChannelRequest?> {
        Binding(get:{browser.activeChannel},set:{ if $0 == nil, let request=browser.activeChannel {browser.closeChannel(request)} })
    }

    var body: some View {
        GeometryReader { geometry in
            ZStack {
                Color("Ink").ignoresSafeArea()
                PhoneWeb(web:browser.view).ignoresSafeArea()
                if browser.ready && browser.watching && duo.docked && !duo.showing {
                    PhoneRoomDock(room:duo.room,chat:duo.chat,open:duo.expand,hide:duo.hideDock)
                }
                if canShowNotice, let notice {
                    PhoneUpdateNotice(kind: notice, show: { updateEntry.showing = true }) {
                        switch notice {
                        case .expiry: expiryNotice = nil
                        case .release(let release): updates.remindLater(release)
                        }
                    }
                    .padding(.bottom,geometry.size.width > 559 && geometry.size.height < 501 ? 10 : 70)
                    .frame(maxHeight:.infinity,alignment:.bottom)
                }
                if !browser.ready {
                    VStack(spacing:22) {
                        if let error=browser.error {
                            Image("Logo").resizable().scaledToFit().frame(width:84,height:84).accessibilityLabel("Neko")
                            Text(error).multilineTextAlignment(.center)
                            Button(NekoLanguage.text("Try again")) {browser.start(force:true)}
                                .buttonStyle(PhoneInkAction())
                        } else {NekoLoading(size:84,spoken:NekoLanguage.text("Opening Neko"))}
                    }.padding(24).frame(maxWidth:.infinity,maxHeight:.infinity)
                        .background(Color("Ink").ignoresSafeArea())
                }
            }
            .frame(maxWidth:.infinity,maxHeight:.infinity)
            .onChange(of:geometry.safeAreaInsets) { _, inset in sync(inset) }
            .onChange(of:typeSize) {_,_ in sync(geometry.safeAreaInsets)}
            .onChange(of:browser.ready,initial:true) {_, ready in
                if ready {
                    sync(geometry.safeAreaInsets)
                    route()
                }
            }
        }
        .ignoresSafeArea(.keyboard)
        .onAppear {
            guard !started else {return}
            started = true
            PhoneCredentials.activate(browser.libraryProfile)
            downloads.attach(browser)
            duo.attach(browser)
            browser.attachHousehold(duo.room)
            watching.attach(to:browser)
            updateEntry.attach(to:browser)
            browser.onDisplay = {event in if case .open = event { chooseOutput = true } }
            browser.start()
        }
        .onChange(of: canShowNotice, initial: true) { _, visible in
            // Keep an interrupted banner pending while onboarding or playback covers it.
            if visible, expiryNotice == nil { expiryNotice = updates.takeExpiryReminder() }
        }
        .task(id:canCheckForUpdates) {
            guard canCheckForUpdates else {return}
            await updates.check(manual:false,english:NekoLanguage.isEnglish)
        }
        .onOpenURL {url in
            if browser.friendLink(url){return}
            guard let link=PocketLink(url:url) else {return}
            requested = link
            route()
        }
        .onChange(of:browser.watching) { _,watching in
            if !watching {
                duo.hideDock()
                UIApplication.shared.isIdleTimerDisabled = false
                self.watching.finish()
            }
            if watching {
                updateEntry.showing = false
                try? AVAudioSession.sharedInstance().setCategory(.playback,mode:.moviePlayback,options:[])
            } else {
                chooseOutput = false
                try? AVAudioSession.sharedInstance().setActive(false,options:.notifyOthersOnDeactivation)
            }
        }
        .onReceive(browser.desk.$current) { item in
            if browser.watching {watching.refresh(item)}
            UIApplication.shared.isIdleTimerDisabled = browser.watching && item?.paused == false
        }
        .onChange(of:phase) { _,state in
            if state != .inactive {browser.onHouseholdVisibility?(state == .active)}
            if state == .active && browser.watching {watching.refresh(browser.desk.current)}
            if state == .background {
                Task {await Knowledge.shared.releaseVectors()}
            }
        }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.didReceiveMemoryWarningNotification)) { _ in
            Task {await Knowledge.shared.releaseVectors()}
        }
        .sheet(isPresented:$updateEntry.showing) {
            PhoneUpdateView(updates:updates)
                .onAppear { expiryNotice = nil }
        }
        .sheet(isPresented:$downloads.showing,onDismiss:{downloads.dismissProposal()}) {
            if let shelf=downloads.shelf {
                PhoneDownloads(controller:downloads,shelf:shelf)
            } else {
                ContentUnavailableView(NekoLanguage.text("Downloads unavailable"),systemImage:"externaldrive.badge.xmark",description:Text(downloads.error))
            }
        }
        .sheet(isPresented:$duo.showing,onDismiss:{roomHeight = .large}) {
            PhoneTogether(room:duo.room,chat:duo.chat,watching:browser.watching,minimize:duo.minimize)
                .presentationDetents([.medium,.large],selection:$roomHeight)
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented:$chooseOutput) {
            VStack(spacing:14) {
                Text("AirPlay").font(.title2.bold())
                Text(NekoLanguage.text("Tap the icon to choose a nearby display or speaker."))
                    .multilineTextAlignment(.center).foregroundStyle(.secondary)
                PhoneOutput().frame(width:60,height:60)
            }.padding().presentationDetents([.height(248)]).presentationDragIndicator(.visible)
        }
        .fullScreenCover(item:provider) { request in
            if let video=ChannelVideo(request.url) {
                PhoneProvider(browser:browser,request:request,video:video)
                    .id(request.id)
            } else {
                Button(NekoLanguage.text("Return to Neko")) { browser.closeChannel(request) }
            }
        }
        .environment(browser.loadingAppearance)
    }

    private func route() {
        guard browser.ready, let requested else {return}
        self.requested = nil
        guard !browser.watching, browser.activeChannel == nil else {return}
        if updateEntry.showing {updateEntry.showing = false}
        if duo.showing {duo.showing = false}
        if downloads.showing {downloads.showing = false}
        switch requested {
        case .mika:browser.command("mika")
        case .explore:browser.command("browse")
        case .downloads:browser.command("downloads")
        case .resume:browser.command(browser.desk.resume == nil ? "saved" : "deskResume")
        case .playing:break
        }
    }

    private func sync(_ inset:EdgeInsets) {
        guard browser.ready else {return}
        let rtl = direction == .rightToLeft
        let scale = UIFont.preferredFont(forTextStyle:.body).pointSize / 17
        let values = ["sat":inset.top,"sab":inset.bottom,"sal":rtl ? inset.trailing:inset.leading,
                      "sar":rtl ? inset.leading:inset.trailing,"scale":scale]
        browser.view.callAsyncJavaScript("""
            for(const [key,value] of Object.entries(values)) {
              document.documentElement.style.setProperty('--native-'+key, value+(key==='scale'?'':'px'));
            }
            window.dispatchEvent(new Event('neko-insets'))
            """,arguments:["values":values],in:nil,in:browser.world,completionHandler:nil)
    }
}

struct PhoneOutput:UIViewRepresentable {
    func makeUIView(context:Context) -> AVRoutePickerView {
        let view=AVRoutePickerView()
        view.prioritizesVideoDevices=true
        view.tintColor = .white
        view.activeTintColor = UIColor(Color.neko)
        return view
    }
    func updateUIView(_ uiView:AVRoutePickerView,context:Context) {}
}

private struct PhoneProvider: View {
    let browser:Browser
    let request:Browser.ChannelRequest
    @StateObject private var session:ChannelSession
    init(browser:Browser,request:Browser.ChannelRequest,video:ChannelVideo) {
        self.browser=browser
        self.request=request
        _session=StateObject(wrappedValue:ChannelSession(video,resume:request.resume,startPaused:request.startPaused) { [weak browser] type,seconds,duration in
            browser?.channelEvent(request,type:type,seconds:seconds,duration:duration)
        })
    }
    var body:some View {
        VStack(spacing:0) {
            HStack(spacing:12) {
                Button { browser.closeChannel(request) } label:{
                    Image(systemName:"chevron.down").frame(width:44,height:44)
                }.accessibilityLabel(NekoLanguage.text("Close video"))
                Text(request.title).lineLimit(1).font(.headline)
                Spacer()
                ChannelTimer(browser:browser,desk:browser.desk,playlist:session.video.playlist)
                PhoneOutput().frame(width:44,height:44)
            }.padding(.horizontal,10)
            ZStack {
                PhoneWeb(web:session.view)
                if session.phase == .waiting {NekoLoading(size:48,spoken:NekoLanguage.text("Preparing playback…"))}
                if session.phase == .failed {
                    VStack(spacing:20) {
                        Text(NekoLanguage.text("The channel couldn't open the video."))
                        Button(NekoLanguage.text("Retry")) {session.load()}.buttonStyle(PhoneInkAction())
                    }.frame(maxWidth:.infinity,maxHeight:.infinity).background(.black)
                }
            }
        }.background(.black)
        .onReceive(NotificationCenter.default.publisher(for:Notification.Name("NekoTransport"))) { note in
            guard browser.activeChannel?.id == request.id, let command=note.object as? String else {return}
            session.transport(command)
        }
        .onAppear {if session.generation == 0 {session.load()}}
        .onDisappear {session.stop()}
    }
}

private struct ChannelTimer:View {
    let browser:Browser
    @ObservedObject var desk:PlaybackDesk
    let playlist:Bool

    var body:some View {
        Menu {
            if let deadline=desk.deadline {
                Text((NekoLanguage.isEnglish ? "Pause at \(deadline.formatted(date:.omitted,time:.shortened))" : "Pausa a las \(deadline.formatted(date:.omitted,time:.shortened))"))
            }
            ForEach([15,30,45,60],id:\.self) { minutes in
                Button((NekoLanguage.isEnglish ? "In \(minutes) minutes" : "En \(minutes) minutos")){browser.setSleep(minutes)}
            }
            if !playlist {
                Button(NekoLanguage.text("At the end of this video")){browser.setSleep(-1)}
            }
            if desk.sleep != 0 {
                Button(NekoLanguage.text("Cancel timer")){browser.setSleep(0)}
            }
        } label:{
            Image(systemName:desk.sleep == 0 ? "moon":"moon.zzz.fill")
                .frame(width:44,height:44)
        }
        .accessibilityLabel(NekoLanguage.text("Timer"))
        .accessibilityValue(desk.sleep == 0 ? NekoLanguage.text("Off") : desk.sleep == -1 ? NekoLanguage.text("At the end") : NekoLanguage.text("Pause scheduled"))
    }
}
