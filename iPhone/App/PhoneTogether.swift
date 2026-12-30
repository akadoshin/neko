import SwiftUI
import Combine

@MainActor final class PhoneRoomChat:ObservableObject {
    @Published var message=""
    @Published var unread=false
    @Published var bottom=false
}

@MainActor final class PhoneRooms:ObservableObject {
    @Published var showing=false
    @Published private(set) var docked=false
    @Published private(set) var chat=PhoneRoomChat()
    let room = DuoRoom()
    private var phase:AnyCancellable?

    init() {
        phase=room.$phase.removeDuplicates().sink { [weak self] next in
            guard let self,next == .idle else {return}
            self.hideDock()
            // A dismissed sheet may still hold a binding during its exit animation.
            self.chat.message=""
            self.chat=PhoneRoomChat()
        }
    }

    func expand() {
        chat.unread=false
        room.display?(["kind":"read"])
        showing=true
    }
    func minimize() {
        docked=room.phase == .paired
        showing=false
    }
    func hideDock() {docked=false}

    func attach(_ browser:Browser) {
        room.display = { [weak browser] in browser?.duoEvent($0) }
        room.notify = { [weak self, weak browser] in
            guard let self,!self.showing else {return}
            self.chat.unread=self.room.phase == .paired
            browser?.duoEvent(["kind":"unread"])
        }
        browser.onDuo = { [weak self, weak browser] action,value in
            guard let self else {return}
            if ["duo","duoQuick","duoJoin","duoLink","duoAccept"].contains(action) {
                if action=="duoJoin" {self.room.previewInvitation(value as? String)}
                if action=="duoLink" {self.room.startDirected()}
                if action=="duoAccept" && !self.room.hasHouseholdInvite {return}
                if action == "duoQuick" {self.room.startTogether()}
                if action == "duoAccept" {self.room.acceptHousehold()}
                if self.room.phase == .idle {self.room.refreshHousehold?()}
                if self.room.phase == .paired && browser?.watching == true && !self.docked {
                    self.minimize()
                } else {self.expand()}
            } else {
                if action == "reset" {self.showing=false}
                self.room.input(action,value)
            }
        }
    }
}

struct PhoneRoomDock:View {
    @ObservedObject var room:DuoRoom
    @ObservedObject var chat:PhoneRoomChat
    let open:()->Void
    let hide:()->Void
    @Environment(\.accessibilityReduceMotion) private var reduce
    @GestureState private var drag:CGFloat=0
    private var moveLabel:String {
        if chat.bottom {return NekoLanguage.isEnglish ? "Move to the top" : "Mover arriba"}
        return NekoLanguage.isEnglish ? "Move to the bottom" : "Mover abajo"
    }
    var body:some View {
        GeometryReader { geometry in
            let wide=geometry.size.width >= 496
            let layout=wide ? AnyLayout(HStackLayout(spacing:4)) : AnyLayout(VStackLayout(spacing:0))
            let waiting=room.peerWaiting && !room.peerEnded
            let highlight=room.showPlans || room.partnerAway || waiting || room.peerPlan != nil || room.peerEnded
            let question=NekoLanguage.isEnglish ? "What’s next?":"¿Qué sigue?"
            let signal=room.showPlans && room.peerPlan==nil && !room.partnerAway && !waiting ? question:room.peerStatus
            let tone=room.partnerAway || waiting ? Color.neko:room.peerPlan?.tone ?? .mint
            // Leave the player header and both layouts of the transport controls accessible.
            let inset:CGFloat=60
            let transport:CGFloat=geometry.size.width>700 ? 110:154
            let travel=max(0,geometry.size.height-inset-transport-(wide ? 56:100))
            let offset=min(travel,max(0,(chat.bottom ? travel:0)+drag))
            layout {
                HStack(spacing:0) {
                    Image(systemName:chat.bottom ? "chevron.up.2":"chevron.down.2")
                        .frame(width:44,height:44).contentShape(Rectangle())
                        .gesture(DragGesture(minimumDistance:0,coordinateSpace:.global)
                            .updating($drag) { value,state,_ in state=value.translation.height }
                            .onEnded { value in
                                let y=value.translation.height
                                if abs(y)<10 {chat.bottom.toggle()}
                                else {chat.bottom=y>0}
                            })
                        .accessibilityElement(children:.ignore)
                        .accessibilityLabel(moveLabel)
                        .accessibilityAddTraits(.isButton)
                        .accessibilityAction {chat.bottom.toggle()}
                        .accessibilityIdentifier("neko.room.move")
                    Button(action:open) {
                        HStack(spacing:6) {
                            Image(systemName:"bubble.left.and.bubble.right.fill")
                                .overlay(alignment:.topTrailing) {
                                    if chat.unread {Circle().fill(.white).frame(width:7,height:7).offset(x:4,y:-4)}
                                }
                            if highlight || !wide {
                                Text(highlight ? signal:"Chat").font(.subheadline.bold())
                                    .lineLimit(2).minimumScaleFactor(0.8)
                                    .multilineTextAlignment(.leading)
                            }
                        }
                        .frame(minWidth:44,maxWidth:wide && !highlight ? 44:.infinity,minHeight:44)
                        .foregroundStyle(highlight ? tone:chat.unread ? Color.neko:Color.white)
                        .contentShape(Rectangle())
                    }
                    .accessibilityLabel(chat.unread
                        ? (NekoLanguage.isEnglish ? "Open chat, unread activity":"Abrir chat, actividad sin leer")
                        : (NekoLanguage.isEnglish ? "Open chat and controls":"Abrir chat y controles"))
                    .accessibilityIdentifier("neko.room.chat")
                    .accessibilityValue(highlight ? signal:room.peerStatus)
                    Button(action:hide) {
                        Image(systemName:"xmark").frame(width:44,height:44).contentShape(Rectangle())
                    }
                    .accessibilityLabel(NekoLanguage.text("Hide panel and stay in the room"))
                    .accessibilityIdentifier("neko.room.hide")
                }
                DuoStickerPalette(room:room).frame(width:wide && highlight ? 220:nil)
            }
            .font(.callout.bold())
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .buttonStyle(.plain)
            .padding(6)
            .frame(maxWidth:wide ? 480:352)
            .background(.black.opacity(0.78),in:RoundedRectangle(cornerRadius:18))
            .modifier(DuoDockVisibility(eligible:room.playingTogether && !highlight && !chat.unread && drag==0))
            .animation(reduce ? nil:.snappy(duration:0.22),value:highlight)
            .padding(.horizontal,6)
            .frame(maxWidth:.infinity)
            .offset(y:inset+offset)
            .animation(reduce ? nil:.snappy(duration:0.25),value:chat.bottom)
        }
    }
}

struct PhoneTogether:View {
    @ObservedObject var room:DuoRoom
    @ObservedObject var chat:PhoneRoomChat
    let watching:Bool
    let minimize:()->Void
    var closePanel:(()->Void)? = nil
    private func closeView() {
        if let closePanel {closePanel()} else {dismiss()}
    }
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var join=false
    @State private var advanced=false
    @State private var remote=false
    @Namespace private var modes
    @State private var code=""
    @State private var address=""
    @State private var copied=false
    @State private var confirmExit=false
    @State private var atEnd=true
    @State private var newMessages=false
    private enum Field {case invitation,server,message}
    @FocusState private var focused:Field?
    @Environment(\.accessibilityReduceMotion) private var reduce
    private var preview:DuoInvitation? {DuoInvitation.parse(code.trimmingCharacters(in:.whitespacesAndNewlines))}
    var body:some View {
        NavigationStack {
            ScrollViewReader { reader in
                ScrollView {
                    VStack(alignment:.leading,spacing:16) {
                        if !room.status.isEmpty {Text(room.status).font(.callout).foregroundStyle(Color.neko).accessibilityAddTraits(.updatesFrequently)}
                        switch room.phase {
                        case .idle: begin
                        case .connecting,.waiting: invite
                        case .paired: session(reader)
                        }
                    }.padding(20).frame(maxWidth:.infinity,alignment:.leading)
                    .onGeometryChange(for:Bool.self) { proxy in
                        guard let viewport=proxy.bounds(of:.scrollView) else {return true}
                        return proxy.size.height <= viewport.maxY+44
                    } action: { visible in
                        atEnd=visible
                        if visible {newMessages=false}
                    }
                }.scrollDismissesKeyboard(.interactively)
                .animation(reduce ? nil:.easeInOut(duration:0.18),value:room.phase)
                .sensoryFeedback(.success,trigger:room.phase == .paired){_,paired in paired}
                .onChange(of:room.messages.last?.id,initial:true) { previous,id in
                    guard let id else {newMessages=false;return}
                    if previous == id && room.showPlans {return}
                    if atEnd || room.messages.last?.mine == true || (previous == id && room.active) {
                        reader.scrollTo(id,anchor:.bottom)
                    } else {newMessages=true}
                }
                .onChange(of:room.showPlans){_,shown in
                    guard shown && atEnd && focused != .message else{return}
                    withAnimation(reduce ? nil:.snappy(duration:0.24)){reader.scrollTo("room-start",anchor:.top)}
                }
                .safeAreaInset(edge:.bottom,spacing:0) {
                    if room.phase == .paired {
                        VStack(spacing:0) {
                            if newMessages,let id=room.messages.last?.id {
                                Button {
                                    reader.scrollTo(id,anchor:.bottom)
                                } label:{
                                    Label(NekoLanguage.isEnglish ? "New messages" : "Mensajes nuevos",systemImage:"arrow.down")
                                        .font(.callout.bold()).frame(minHeight:44)
                                }
                            }
                            conversation
                        }.background(.ultraThinMaterial)
                    }
                }
                .toolbar {
                    if room.phase == .paired {
                        ToolbarItem(placement:.principal) {
                            if room.showPlans {
                                Button {
                                    focused=nil
                                    withAnimation(reduce ? nil:.snappy(duration:0.24)){reader.scrollTo("room-start",anchor:.top)}
                                } label:{
                                    Label(NekoLanguage.isEnglish ? "What’s next?":"¿Qué sigue?",systemImage:"arrow.up")
                                        .font(.callout.bold()).lineLimit(1).minimumScaleFactor(0.8)
                                }.accessibilityIdentifier("neko.room.decisions")
                            } else if room.canPlan {
                                DuoPlanMenu(room:room)
                            }
                        }
                    }
                }
            }.background(Color("Ink"))
            .navigationTitle(NekoLanguage.text("Watch Together")).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.confirmationAction) {
                    if room.phase == .paired && watching {
                        Button(action:minimize) {Image(systemName:"chevron.down")}
                            .accessibilityLabel(NekoLanguage.isEnglish ? "Minimize chat":"Minimizar chat")
                            .accessibilityIdentifier("neko.room.minimize")
                    } else {Button(NekoLanguage.text("Done")){closeView()}}
                }
                if room.phase == .paired {
                    ToolbarItem(placement:.cancellationAction) {
                        Button(NekoLanguage.text("Leave"),role:.destructive){confirmExit=true}
                    }
                }
            }
            .confirmationDialog(NekoLanguage.text("Leave the room?"),isPresented:$confirmExit,titleVisibility:.visible) {
                Button(NekoLanguage.text("Close room"),role:.destructive){room.leave();closeView()}
            }
            .onChange(of:room.joinPreview,initial:true){_,value in
                guard let value,room.phase == .idle else{return}
                join=true;advanced=false;code=value
                room.joinPreview=nil
            }
            .task(id:copied) {
                guard copied else{return}
                do {try await Task.sleep(for:.seconds(2))}catch{return}
                copied=false
            }
            .onChange(of:room.phase) {_,next in
                focused=nil
                copied=false
                if next != .idle {code="";address=""}
                if next == .idle {advanced=false;join=false;remote=false}
            }
            .onChange(of:room.active) {_,active in
                if closePanel == nil && active && watching && chat.message.isEmpty && focused != .message && !confirmExit {minimize()}
            }
            .onChange(of:room.hasHouseholdInvite) {_,pending in
                if pending && code.isEmpty && address.isEmpty {join=false;advanced=false}
            }
        }
    }
    private var begin:some View {
        VStack(alignment:.leading,spacing:16) {
            ViewThatFits(in:.horizontal) {
                HStack(spacing:14) {
                    DuoBadge().frame(width:99,height:68)
                    invitationTitle.fixedSize()
                }
                VStack(alignment:.leading,spacing:10) {
                    DuoBadge().frame(width:98,height:66)
                    invitationTitle
                }
            }
            HStack(spacing:20) {
                mode(room.hasHouseholdInvite ? (NekoLanguage.isEnglish ? "Invitation":"Invitación") : (NekoLanguage.isEnglish ? "Create":"Crear"),joining:false)
                mode(NekoLanguage.text("Join"),joining:true)
            }
            .frame(maxWidth:.infinity,alignment:.leading)
            .background(alignment:.bottom) {Divider()}
            .accessibilityElement(children:.contain)
            .accessibilityLabel(NekoLanguage.text("Room"))
            if join {
                if let target=preview {
                    DuoInvitationDestination(room:room,target:target).foregroundStyle(Color.neko)
                    Text(room.invitationAdvice).font(.callout).foregroundStyle(.secondary)
                    Button {code=""} label:{
                        Label(NekoLanguage.isEnglish ? "Use another invitation":"Usar otra invitación",systemImage:"arrow.triangle.2.circlepath")
                            .font(.callout.bold()).frame(minHeight:44)
                    }
                } else {
                    HStack(spacing:6) {
                        field(.invitation,icon:"ticket.fill") {
                            SecureField(NekoLanguage.text("Neko invitation"),text:$code,prompt:prompt(NekoLanguage.text("Neko invitation"))).autocorrectionDisabled()
                                .textInputAutocapitalization(.never).submitLabel(.done)
                                .onSubmit {focused=nil}
                                .onChange(of:code) {_,value in if value.utf8.count>1800 {code=""}}
                        }
                        PasteButton(payloadType:String.self) {values in code=values.first ?? ""}
                            .labelStyle(.iconOnly).controlSize(.large).accessibilityLabel(NekoLanguage.text("Paste invitation"))
                    }
                    if code.isEmpty {
                        Text(NekoLanguage.isEnglish ? "Paste the invitation or scan the room QR with Camera. Valid for 10 minutes." : "Pega la invitación o escanea el QR con Cámara. Dura 10 minutos.")
                            .font(.callout).foregroundStyle(.secondary)
                    } else {
                        Label(NekoLanguage.text("Check the code. It may be incomplete or expired."),systemImage:"exclamationmark.triangle")
                            .font(.callout).foregroundStyle(Color.neko).fixedSize(horizontal:false,vertical:true)
                    }
                }
                action(NekoLanguage.text("Join room"),"person.2.fill"){room.join(code.trimmingCharacters(in:.whitespacesAndNewlines))}
                    .disabled(preview==nil)
            } else {
                if room.hasHouseholdInvite {
                    Label(room.invitationHeading,systemImage:"house.fill")
                        .font(.headline).foregroundStyle(Color.neko)
                }
                if !advanced || room.hasHouseholdInvite {
                    Text(room.startDetail).font(.callout).foregroundStyle(.secondary)
                    if room.hasHouseholdInvite {
                        action(room.acceptLabel,"person.2.fill"){room.acceptHousehold()}
                    } else {
                        action(NekoLanguage.text("Create room"),"person.2.fill"){room.startTogether()}
                    }
                }
                Button {
                    withAnimation(reduce ? nil:.easeInOut(duration:0.18)){advanced.toggle()}
                } label:{
                    HStack {
                        Label(NekoLanguage.isEnglish ? "Other connections" : "Otras conexiones",systemImage:"network")
                        Spacer()
                        Image(systemName:"chevron.down").rotationEffect(.degrees(advanced ? 180:0))
                            .accessibilityHidden(true)
                    }
                    .font(.callout.weight(.medium)).frame(minHeight:46).contentShape(Rectangle())
                }
                .buttonStyle(.plain).foregroundStyle(Color.neko)
                .accessibilityIdentifier("neko.room.connections")
                .accessibilityValue(advanced ? (NekoLanguage.isEnglish ? "Expanded":"Abierto") :
                    (NekoLanguage.isEnglish ? "Collapsed":"Cerrado"))
                if advanced {advancedOptions}
            }
        }
    }
    private var advancedOptions:some View {
        VStack(alignment:.leading,spacing:14) {
            VStack(spacing:2) {
                connection(NekoLanguage.text("Same Wi-Fi network"),icon:"wifi",remote:false)
                connection(NekoLanguage.isEnglish ? "Custom relay" : "Servidor propio",icon:"globe.americas.fill",remote:true)
            }
            .accessibilityElement(children:.contain)
            .accessibilityLabel(NekoLanguage.text("Connection"))
            if remote {
                field(.server,icon:"network") {
                    TextField(NekoLanguage.text("Server address"),text:$address,prompt:prompt("wss://example.org/duo")).keyboardType(.URL)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .submitLabel(.done)
                        .onSubmit {focused=nil}
                }
            }
            action(NekoLanguage.text("Create invitation"),"ticket.fill"){room.create(address:remote ? address:"")}.disabled(remote && !DuoRelay.valid(address))
                .accessibilityIdentifier("neko.room.invite")
        }
    }
    private func prompt(_ value:String) -> Text {Text(verbatim:value).foregroundStyle(.white.opacity(0.68))}
    private func field<Content:View>(_ key:Field,icon:String,@ViewBuilder content:()->Content) -> some View {
        let active=focused == key
        return HStack(spacing:10) {
            Image(systemName:icon).foregroundStyle(active ? Color.neko : .secondary).accessibilityHidden(true)
            content().textFieldStyle(.plain).focused($focused,equals:key)
                .padding(.vertical,10).frame(maxWidth:.infinity,minHeight:46)
        }
        .padding(.horizontal,10)
        .background(.white.opacity(active ? 0.09 : 0.05))
        .overlay(alignment:.bottom) {
            Rectangle().fill(active ? Color.neko : .white.opacity(0.24)).frame(height:active ? 2 : 1)
        }
        .contentShape(Rectangle())
        .onTapGesture {focused=key}
    }
    private struct Brush:Shape {
        func path(in rect:CGRect) -> Path {
            let w=rect.width, h=rect.height
            var path=Path()
            path.move(to:CGPoint(x:0,y:h*0.74))
            path.addLines([CGPoint(x:w*0.036,y:h*0.23),CGPoint(x:w*0.83,y:0),
                           CGPoint(x:w,y:h*0.12),CGPoint(x:w*0.87,y:h*0.52),
                           CGPoint(x:w*0.94,y:h*0.54),CGPoint(x:w*0.46,y:h),CGPoint(x:w*0.15,y:h*0.82)])
            path.closeSubpath()
            return path
        }
    }
    private func mode(_ title:String,joining:Bool) -> some View {
        let selected=join == joining
        return Button {
            guard join != joining else{return}
            focused=nil
            withAnimation(reduce ? nil : .easeOut(duration:0.19)) {join=joining;code=""}
        } label:{
            Text(title).font(.headline.weight(.bold))
                .fixedSize(horizontal:false,vertical:true)
                .foregroundStyle(selected ? Color.primary : Color.secondary)
                .padding(.horizontal,4).padding(.vertical,9).frame(minHeight:46)
                .overlay(alignment:.bottom) {
                    if selected {
                        Brush().fill(Color.neko).frame(height:5)
                            .matchedGeometryEffect(id:"room-mode",in:modes)
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(joining ? "neko.room.join":"neko.room.create")
        .accessibilityAddTraits(selected ? .isSelected:[])
    }
    private func connection(_ title:String,icon:String,remote choice:Bool) -> some View {
        let selected=remote == choice
        return Button {
            remote=choice
        } label:{
            HStack(spacing:12) {
                Image(systemName:icon).frame(width:24).foregroundStyle(selected ? Color.neko : Color.secondary)
                Text(title).fontWeight(selected ? .semibold : .regular)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal:false,vertical:true)
                Spacer(minLength:0)
                if selected {
                    Image(systemName:"checkmark").fontWeight(.heavy).foregroundStyle(Color.neko)
                }
            }
            .frame(minHeight:46)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(title)
        .accessibilityIdentifier(choice ? "neko.room.relay":"neko.room.local")
        .accessibilityAddTraits(selected ? .isSelected:[])
    }
    private var invitationTitle:some View {
        VStack(alignment:.leading,spacing:4){
            Text(NekoLanguage.text("Room for two")).font(.title2.weight(.heavy)).tracking(-0.6)
            Label(NekoLanguage.text("Encrypted chat"),systemImage:"lock.fill").font(.callout.weight(.medium)).foregroundStyle(.secondary)
        }
    }
    @ViewBuilder private var linkActions:some View {
        Text(room.sharingHint)
            .font(.callout).foregroundStyle(.secondary)
        ShareLink(item:room.roomLink) {
            Label(NekoLanguage.text("Share invitation"),systemImage:"square.and.arrow.up")
                .fixedSize(horizontal:false,vertical:true).frame(maxWidth:.infinity,minHeight:40)
        }.buttonStyle(PhoneInkAction())
        HStack(spacing:12) {
            Button {
                guard let link=DuoInvitation.parse(room.invitation) else{return}
                UIPasteboard.general.setItems([["public.utf8-plain-text":room.roomLink]],options:[
                    .localOnly:true,.expirationDate:Date(timeIntervalSince1970:Double(link.expires))
                ])
                copied=true
            } label:{
                Label(copied ? (NekoLanguage.isEnglish ? "Link copied":"Enlace copiado") : NekoLanguage.text("Copy invitation"),
                      systemImage:copied ? "checkmark" : "doc.on.doc")
                    .font(.callout.bold()).fixedSize(horizontal:false,vertical:true)
                    .frame(maxWidth:.infinity,minHeight:44).contentShape(Rectangle())
            }
            .buttonStyle(.plain).foregroundStyle(copied ? Color.mint : Color.primary)
            Divider().frame(height:26)
            DuoRoomQR(link:room.roomLink).id(room.roomLink)
        }
    }
    private var invite:some View {
        VStack(alignment:.leading,spacing:16) {
            if room.invitation.isEmpty {
                NekoLoading(NekoLanguage.text("Connecting to the room…"))
            } else {
                let heading=typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading,spacing:8)) : AnyLayout(HStackLayout(spacing:14))
                heading {
                    DuoBadge().frame(width:86,height:58)
                    if !room.householdStatus.isEmpty {
                        Label(room.householdStatus,systemImage:"house.fill").foregroundStyle(Color.neko)
                            .font(.headline).fixedSize(horizontal:false,vertical:true)
                    } else {
                        Text(room.waitingHeading).font(.title2.bold())
                            .foregroundStyle(room.delivery == .sent ? Color.mint:Color.primary)
                            .fixedSize(horizontal:false,vertical:true)
                    }
                }
                if room.automatic {Text(room.launchHint).font(.callout)}
                if room.delivery == .link {linkActions}
                if room.automatic {
                    Button(action:closeView) {
                        Label(room.browseLabel,systemImage:"safari")
                            .font(.headline).frame(maxWidth:.infinity,minHeight:44)
                    }.accessibilityIdentifier("neko.room.browse")
                }
                Divider()
            }
            let footer=typeSize.isAccessibilitySize ? AnyLayout(VStackLayout(alignment:.leading,spacing:6)) : AnyLayout(HStackLayout(spacing:6))
            footer {
                if let link=DuoInvitation.parse(room.invitation) {
                    DuoInvitationExpiry(expires:link.expires).foregroundStyle(.secondary)
                    if !typeSize.isAccessibilitySize {Spacer(minLength:0)}
                }
                Button(role:.destructive){room.leave()} label:{
                    Text(NekoLanguage.text("Cancel")).font(.callout.weight(.medium))
                        .fixedSize(horizontal:false,vertical:true).frame(minHeight:44)
                }
            }
        }
    }
    @ViewBuilder private func session(_ reader:ScrollViewProxy)->some View {
        HStack {
            DuoBadge().frame(width:71,height:48)
            VStack(alignment:.leading,spacing:2) {
                Text(room.peerStatus)
                    .foregroundStyle(room.partnerAway || (room.peerWaiting && !room.peerEnded) ? Color.neko:room.peerPlan?.tone ?? .mint)
                    .bold().fixedSize(horizontal:false,vertical:true)
                    .accessibilityIdentifier("neko.room.peer-status")
                let network=room.remote ? NekoLanguage.text("Remote connection"):NekoLanguage.text("Local network")
                Text(network+(room.latency.map {" · \($0) ms"} ?? ""))
                    .font(.caption).monospacedDigit().foregroundStyle(.secondary)
                    .fixedSize(horizontal:false,vertical:true)
            }
            Spacer(minLength:0)
            Button {room.muted.toggle()} label:{Image(systemName:room.muted ? "bell.slash":"bell").frame(width:44,height:44)}
                .accessibilityLabel(room.muted
                    ? (NekoLanguage.isEnglish ? "Show messages and reactions on screen":"Mostrar mensajes y reacciones en pantalla")
                    : (NekoLanguage.isEnglish ? "Hide messages and reactions on screen":"Ocultar mensajes y reacciones en pantalla"))
        }
        .id("room-start")
        if room.showPlans {
            DuoPlans(room:room) {
                guard room.canChooseNext else{return}
                closeView()
                room.pickTogether()
            }
        } else if room.advancing || room.ended {
            DuoNextWait(room:room)
        } else if room.preparing {
            NekoLoading(NekoLanguage.text("Your video is loading"))
        } else if let movie=room.offer {
            Text(verbatim:[movie.displayTitle,movie.part].filter{!$0.isEmpty}.joined(separator:" · ")).font(.headline)
            if room.matches {
                syncControls
                DuoNextSwitch(room:room)
            } else if room.wrongCut {
                Text(NekoLanguage.text("The runtimes differ. Find the same edition."))
            } else if room.joining && room.automatic {
                NekoLoading(NekoLanguage.isEnglish ? "Opening episode…" : "Abriendo episodio…")
            } else if room.canOpen {
                action(NekoLanguage.deviceText("Open on this iPhone"),"play.fill"){room.openOffer();closeView()}
            } else {Text(NekoLanguage.deviceText("Open the same video on your iPhone to sync."))}
            if room.host {Button(NekoLanguage.text("Withdraw proposal")) {room.withdraw()}}
        } else if room.continuationBlocked {
            Text(room.planHint)
        } else if room.host {
            if let movie=room.current {
                Text(verbatim:movie.displayTitle).font(.headline)
                Text(movie.shareable ? NekoLanguage.text("The title and episode will be shared.") : NekoLanguage.text("The title stays private. Both of you must open the same file.")).font(.footnote)
                action(NekoLanguage.text("Share and pause"),"person.2.fill"){room.propose()}
            } else if room.automatic || room.continuing {
                Text(room.continuing ? room.continuationHint : room.launchHint)
                action(room.pickLabel,"film.stack"){
                    closeView()
                    room.pickTogether()
                }.accessibilityIdentifier("neko.room.pick")
            } else {
                Text(NekoLanguage.text("Open a video in Neko to share it here."))
                action(room.browseLabel,"safari",closeView)
            }
            Button(NekoLanguage.text("Pass the turn to my partner")){room.passTurn()}
        } else {Text(room.continuing ? room.continuationHint : room.automatic ? room.launchHint : NekoLanguage.text("Your partner is choosing the video."))}
        Divider()
        ForEach(room.messages.suffix(60)) {note in
            HStack(spacing:5) {
                if note.mine {
                    Spacer(minLength:0)
                    DuoNoteReactions(room:room,note:note)
                }
                VStack(alignment:.leading) {
                    DuoMessageText(room:room,note:note){reader.scrollTo($0,anchor:.center)}
                    if let at=note.at,room.canReturn(to:note) {
                        Button {room.returnTo(note)} label:{
                            Label(String(format:NekoLanguage.text("Return to %d:%02d"),at/60,at%60),systemImage:"arrow.uturn.backward")
                                .font(.footnote.weight(.semibold)).monospacedDigit().frame(minHeight:44)
                        }.foregroundStyle(.mint)
                    }
                }.padding(.horizontal,12).padding(.vertical,9)
                    .background(note.mine ? Color.neko.opacity(0.19) : Color.white.opacity(0.08),in:UnevenRoundedRectangle(
                        topLeadingRadius:14,bottomLeadingRadius:note.mine ? 14:4,
                        bottomTrailingRadius:note.mine ? 4:14,topTrailingRadius:14))
                    .accessibilityElement(children:.contain)
                    .accessibilityLabel(note.mine ? NekoLanguage.text("You"):NekoLanguage.text("Your partner"))
                if !note.mine {
                    DuoNoteReactions(room:room,note:note)
                    Spacer(minLength:0)
                }
            }.id(note.id)
        }
    }
    @ViewBuilder private var syncControls:some View {
        if room.active {
            if room.peerWaiting || room.stalled {Text(NekoLanguage.text("Waiting for both videos to load…"))}
            HStack {
                Button(room.paused ? NekoLanguage.text("Play"):NekoLanguage.text("Pause"),systemImage:room.paused ? "play.fill":"pause.fill"){room.togglePlayback()}
                Spacer(minLength:6)
                Button(NekoLanguage.text("Sync"),systemImage:"arrow.triangle.2.circlepath"){room.resync()}
            }.buttonStyle(.borderless).font(.headline).frame(minHeight:44)
        } else {
            Text(room.peerReady ? NekoLanguage.text("Your partner is ready") : NekoLanguage.text("Waiting for your partner…")).font(.callout)
            action(room.countdown>0 ? (NekoLanguage.isEnglish ? "Starting in \(room.countdown) · Cancel" : "Empieza en \(room.countdown) · Cancelar"):room.meReady ? NekoLanguage.text("Cancel"):NekoLanguage.text("I'm ready"),
                   room.meReady ? "xmark":"checkmark"){room.toggleReady()}
        }
    }
    private var conversation:some View {
        VStack(spacing:4) {
            DuoStickerPalette(room:room)
            DuoDraftQuote(room:room)
            HStack {
                DuoBreakControl(room:room)
                DuoMessageField(draft:$chat.message,active:focused == .message,focus:{focused=$0 ? .message:nil}) {
                    TextField(NekoLanguage.text("Message"),text:$chat.message,prompt:prompt(NekoLanguage.text("Message"))).submitLabel(.send).onSubmit(send)
                        .focused($focused,equals:.message).frame(minHeight:44)
                        .onChange(of:chat.message) {_,text in if text.unicodeScalars.count>240 {chat.message=String(text.unicodeScalars.prefix(240))}}
                        .onChange(of:room.replyingTo){_,id in if id != nil {focused = .message}}
                        .accessibilityIdentifier("neko.room.message")
                }
                Button(action:send) {Image(systemName:"paperplane.fill").frame(width:44,height:44)}
                    .disabled(chat.message.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty).accessibilityLabel(NekoLanguage.text("Send"))
            }
        }.padding(.horizontal,16).padding(.bottom,6)
    }
    private func send(){
        guard room.phase == .paired,!chat.message.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else {return}
        room.chat(chat.message)
        chat.message=""
    }
    private func action(_ title:String,_ symbol:String,_ perform:@escaping ()->Void) -> some View {
        Button(action:perform){
            HStack {
                if symbol=="person.2.fill" {DuoArt().frame(width:34,height:24)} else {Image(systemName:symbol)}
                Text(title)
            }.bold().frame(maxWidth:.infinity,minHeight:40)
        }
            .buttonStyle(PhoneInkAction())
    }
}
