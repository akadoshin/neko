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
        .backgroundTask(.appRefresh(PremiereAlerts.taskID)) {
            await PremiereAlerts.shared.refresh()
        }
    }
}

extension NekoLanguage {
    @MainActor static func deviceText(_ english: String) -> String {
        let label = text(english)
        return UIDevice.current.userInterfaceIdiom == .pad
            ? label.replacingOccurrences(of: "iPhone", with: "iPad") : label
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
    @StateObject private var handset = Handset()
    @State private var waitingForScan:URL?
    @StateObject private var updates = PhoneUpdates.make()
    @StateObject private var updateEntry = PhoneUpdateEntry()
    @State private var expiryNotice: PhoneSigningExpiry?
    @State private var requested: PocketLink?
    @State private var started = false
    @State private var chooseOutput = false
    @State private var roomHeight:PresentationDetent = .large
    @State private var tabletWidth:CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var sideRoom:Bool {
        tabletWidth >= 940 && browser.watching && browser.activeChannel == nil && duo.showing
    }
    private var chatWidth:CGFloat { min(410,max(340,tabletWidth * 0.31)) }
    private var roomSheet:Binding<Bool> {
        Binding(get:{duo.showing && !sideRoom},set:{ value in
            // Changing windows can move the same room between a sheet and a side panel.
            if !value && !sideRoom {duo.showing=false}
        })
    }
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
                PhoneWeb(web:browser.view)
                    .padding(.trailing,sideRoom ? chatWidth : 0)
                    .ignoresSafeArea(sideRoom ? .container : .all)
                if browser.ready && browser.watching && duo.docked && !duo.showing {
                    PhoneRoomDock(room:duo.room,chat:duo.chat,open:duo.expand,hide:duo.hideDock)
                }
                if browser.ready && !browser.watching && browser.activeChannel==nil && !canShowNotice {
                    HandsetBar(model:handset)
                        .padding(.horizontal,12)
                        .padding(.bottom,tabletWidth >= 744 || geometry.size.height<490 ? 6:67)
                        .frame(maxWidth:.infinity,maxHeight:.infinity,alignment:.bottom)
                }
                if canShowNotice, let notice {
                    PhoneUpdateNotice(kind: notice, show: { updateEntry.showing = true }) {
                        switch notice {
                        case .expiry: expiryNotice = nil
                        case .release(let release): updates.remindLater(release)
                        }
                    }
                    .padding(.bottom,tabletWidth >= 744 || geometry.size.width > 559 && geometry.size.height < 501 ? 10 : 70)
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
                    if OpenRemoteIntent.pending {OpenRemoteIntent.pending=false;handset.show()}
                    if let url=waitingForScan {handset.open(url);waitingForScan=nil}
                    route()
                }
            }
        }
        .ignoresSafeArea(.keyboard,edges:sideRoom ? [] : .bottom)
        .onGeometryChange(for:CGFloat.self) { proxy in
            UIDevice.current.userInterfaceIdiom == .pad ? proxy.size.width : 0
        } action: { tabletWidth=$0 }
        .overlay(alignment:.trailing) {
            if sideRoom {
                PhoneTogether(room:duo.room,chat:duo.chat,watching:true,minimize:duo.minimize,
                              closePanel:{duo.showing=false})
                    .frame(width:chatWidth)
                    .background(Color("Ink").ignoresSafeArea())
                    .transition(reduceMotion ? .opacity : .move(edge:.trailing).combined(with:.opacity))
                    .accessibilityIdentifier("neko.room.sidebar")
            }
        }
        .animation(reduceMotion ? nil : .snappy(duration:0.32),value:sideRoom)
        .onAppear {
            guard !started else {return}
            started = true
            PhoneCredentials.activate(browser.libraryProfile)
            downloads.attach(browser)
            duo.attach(browser)
            browser.attachHousehold(duo.room)
            handset.attach(browser)
            OpenRemoteIntent.request={ [weak handset] in handset?.show() }
            watching.attach(to:browser,remote:handset)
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
            if url.scheme=="neko-pocket",url.host=="controller" {
                if browser.ready {handset.open(url)}else{waitingForScan=url}
                return
            }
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
            if state == .active {handset.foreground()}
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
        .sheet(isPresented:roomSheet,onDismiss:{roomHeight = .large}) {
            PhoneTogether(room:duo.room,chat:duo.chat,watching:browser.watching,minimize:duo.minimize)
                .presentationDetents([.medium,.large],selection:$roomHeight)
                .presentationDragIndicator(.visible)
        }
        .sheet(isPresented:$handset.expanded){
            HandsetPanel(model:handset).presentationDragIndicator(.visible)
        }
        .sheet(isPresented:$chooseOutput) {
            PhoneOutputSheet()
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
        case .playing,.remote:handset.show()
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

private struct PhoneOutputSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var textSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var visible = false

    private let paper = Color(red:1, green:0.95, blue:0.88)
    private let english = NekoLanguage.isEnglish

    private var screen: some View {
        Image("Logo").resizable().scaledToFit().frame(width:26,height:26)
            .frame(width:58,height:35)
            .background(Color("Ink"),in:RoundedRectangle(cornerRadius:5))
            .overlay { RoundedRectangle(cornerRadius:5).stroke(paper,lineWidth:2.5) }
            .overlay(alignment:.bottom) { Rectangle().fill(paper).frame(width:24,height:4).offset(y:6) }
            .overlay(alignment:.topTrailing) {
                ForEach(0..<2,id:\.self) { index in
                    let size:CGFloat = index==0 ? 13:24
                    Circle().trim(from:0.75,to:1).stroke(Color.neko,style:StrokeStyle(lineWidth:2.5,lineCap:.round))
                        .frame(width:size,height:size).offset(x:size/2+1,y:-size/2)
                        .opacity(visible || reduceMotion ? 1:0)
                        .animation(reduceMotion ? nil:.easeOut(duration:0.26).delay(0.12 * Double(index+1)),value:visible)
                }
            }
            .rotationEffect(.degrees(-6)).padding(.trailing,14)
            .accessibilityHidden(true)
    }
    var body: some View {
        ScrollView {
            VStack(spacing:18) {
                HStack(spacing:14) {
                    if !textSize.isAccessibilitySize {screen}
                    Text("AirPlay").font(.title.bold().italic()).fontWidth(.compressed)
                        .textCase(.uppercase).foregroundStyle(paper).accessibilityAddTraits(.isHeader)
                    Spacer(minLength:0)
                    Button {dismiss()} label:{
                        Image(systemName:"xmark").font(.headline)
                            .frame(width:44,height:44).background(.black.opacity(0.26),in:Circle())
                    }.foregroundStyle(paper).accessibilityLabel(english ? "Close":"Cerrar")
                }
                .padding(.leading,22).padding(.trailing,14).padding(.top,24).padding(.bottom,14)
                .background {
                    Canvas { context,size in
                        var dots=Path()
                        for x in stride(from:0.0,to:size.width,by:6) {
                            for y in stride(from:0.0,to:size.height,by:6) {
                                dots.addEllipse(in:CGRect(x:x,y:y,width:2,height:2))
                            }
                        }
                        context.fill(dots,with:.color(paper.opacity(0.12)))
                    }.background(Color(red:0.17,green:0.14,blue:0.2))
                }
                // Keep the real system control visible and directly tappable.
                PhoneOutput().frame(width:62,height:58)
                    .background(Color.white.opacity(0.09),in:RoundedRectangle(cornerRadius:15))
                Text(NekoLanguage.text("Tap the icon to choose a nearby display or speaker."))
                    .font(.body.weight(.medium)).foregroundStyle(paper)
                    .multilineTextAlignment(.center).frame(maxWidth:320).padding(.horizontal,24)
            }.padding(.bottom,16)
        }
        .scrollBounceBehavior(.basedOnSize)
        .presentationBackground(Color("Ink"))
        .presentationDetents(textSize.isAccessibilitySize ? [.large]:[.height(268),.large])
        .presentationDragIndicator(.visible)
        .onAppear {visible=true}
    }
}

struct PhoneOutput:UIViewRepresentable {
    func makeUIView(context:Context) -> AVRoutePickerView {
        let view=AVRoutePickerView()
        view.prioritizesVideoDevices=true
        view.tintColor = .white
        view.activeTintColor = UIColor(red:0.44,green:0.92,blue:0.81,alpha:1)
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
