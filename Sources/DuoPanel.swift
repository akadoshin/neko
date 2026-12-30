import SwiftUI
import AppKit

private let orange=Color(red:1,green:0.45,blue:0.26)
private let jade=Color(red:0.39,green:0.93,blue:0.81)
private let sakura=Color(red:1,green:0.55,blue:0.67)
private let ink=Color(red:0.073,green:0.073,blue:0.10)
private let dim=Color(white:0.76)

private struct DuoTap:ButtonStyle {
    var accent:Color?
    @Environment(\.accessibilityReduceMotion) var reduce
    @Environment(\.isEnabled) var enabled
    @State private var hover=false
    func makeBody(configuration:Configuration)->some View {
        configuration.label
            .font(.system(size:13,weight:.bold))
            .foregroundStyle(accent==nil ? .white:ink)
            .frame(minWidth:34,minHeight:34)
            .background {
                if let accent {
                    UnevenRoundedRectangle(topLeadingRadius:6,bottomLeadingRadius:6,bottomTrailingRadius:14,topTrailingRadius:6)
                        .fill(accent)
                        .overlay {
                            if enabled {
                                Canvas { context,size in
                                    for col in 0..<14 {
                                        for row in 0..<Int(size.height/5) {
                                            let r=1.1-Double(col)*0.075
                                            context.fill(Path(ellipseIn:CGRect(x:size.width-5-Double(col*5)-r,
                                                y:Double(row*5)+3-r,width:2*r,height:2*r)),with:.color(ink.opacity(0.14)))
                                        }
                                    }
                                }.clipShape(UnevenRoundedRectangle(topLeadingRadius:6,bottomLeadingRadius:6,bottomTrailingRadius:14,topTrailingRadius:6))
                            }
                        }
                        .brightness(hover && enabled ? 0.075:0)
                } else {
                    RoundedRectangle(cornerRadius:9).fill(.white.opacity(hover && enabled ? 0.15:0.065))
                }
            }
            .opacity(enabled ? 1:0.52)
            .contentShape(Rectangle())
            .scaleEffect(!reduce && configuration.isPressed ? 0.97:1)
            .animation(reduce ? nil:.easeOut(duration:0.14),value:hover)
            .animation(reduce ? nil:.easeOut(duration:0.13),value:configuration.isPressed)
            .onHover {hover=$0}
    }
}

// Only the title area should move the panel. In particular a drag on a message
// must still select text, and buttons must never start a window drag.
private struct DuoDragHandle:NSViewRepresentable {
    final class Handle:NSView {
        override var mouseDownCanMoveWindow:Bool {false}
        override func acceptsFirstMouse(for event:NSEvent?)->Bool {true}
        override func resetCursorRects(){addCursorRect(bounds,cursor:.openHand)}
        override func mouseDown(with event:NSEvent){window?.performDrag(with:event)}
    }
    func makeNSView(context:Context)->Handle {
        let handle=Handle()
        handle.identifier=NSUserInterfaceItemIdentifier("DuoDragHandle")
        return handle
    }
    func updateNSView(_ view:Handle,context:Context){}
}

@MainActor final class DuoPanelState:ObservableObject {
    @Published var compact=false
    @Published var controlsExpanded=false
    @Published var maxHeight:CGFloat=900
    @Published var hasActivity=false
    var place:((DuoPosition)->Void)?
    @Published var draft=""
}

private struct DuoView:View {
    @ObservedObject var room:DuoRoom
    @ObservedObject var panel:DuoPanelState
    let hide:()->Void
    @Namespace private var modes
    @State private var join=false
    @State private var advanced=false
    @State private var remote=false
    @State private var address=""
    @State private var code=""
    @State private var copied=false
    @FocusState private var drafting:Bool
    @State private var atLatest=true
    @State private var chatBounds=CGRect.zero
    @State private var newMessages=false
    @State private var confirmExit=false
    @Environment(\.accessibilityReduceMotion) private var reduce
    private var paired:Bool {room.phase == .paired}
    private var canCompact:Bool {paired && room.active && !room.ended && !room.advancing && room.status.isEmpty}
    private var compact:Bool {canCompact && panel.compact}
    private var quickControls:Bool {compact || (canCompact && !panel.controlsExpanded)}
    private var preview:DuoInvitation? {DuoInvitation.parse(code)}
    private var caption:String {
        if paired {return room.peerStatus}
        if room.phase == .waiting {return NekoLanguage.text("Waiting for your partner")}
        if room.phase == .connecting {return NekoLanguage.text("Connecting…")}
        return NekoLanguage.text("Private room for two")
    }
    private var roomBody:some View {
        VStack(spacing:0){
            if !room.status.isEmpty {
                Label(room.status,systemImage:"info.circle").foregroundStyle(sakura)
                    .font(.callout).fixedSize(horizontal:false,vertical:true).padding(.bottom,10)
            }
            switch room.phase {
            case .idle:landing
            case .connecting,.waiting:waiting
            case .paired:
                if canCompact {
                    Button {
                        panel.controlsExpanded.toggle()
                    } label:{
                        HStack(spacing:8) {
                            Image(systemName:"slider.horizontal.3").foregroundStyle(jade)
                            Text(NekoLanguage.text("Room controls")).fontWeight(.semibold)
                            Spacer(minLength:0)
                            if !panel.controlsExpanded,let part=room.offer?.part {
                                Text(part).lineLimit(1).foregroundStyle(dim)
                            }
                            Image(systemName:panel.controlsExpanded ? "chevron.up":"chevron.down")
                        }.frame(minHeight:26).contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityValue(panel.controlsExpanded ? NekoLanguage.text("Expanded"):NekoLanguage.text("Collapsed"))
                    if panel.controlsExpanded {session.padding(.top,5)}
                } else {session}
                chat
            }
        }
    }
    var body:some View {
        VStack(spacing:compact ? 6:14){
            header
            if compact {DuoStickerPalette(room:room)}
            else {
                ViewThatFits(in:.vertical) {
                    roomBody.fixedSize(horizontal:false,vertical:true)
                    ScrollView {roomBody}.frame(height:max(100,panel.maxHeight-118))
                }
                .frame(maxHeight:max(100,panel.maxHeight-118))
            }
        }
        .padding(.horizontal,18).padding(.vertical,compact ? 10:18)
        .frame(width:378)
        .frame(minHeight:canCompact ? 0:min(panel.maxHeight,paired ? 488:330))
        .background {
            ZStack(alignment:.topTrailing){
                ink
                Canvas {c,size in
                    for i in 0...32 {for j in 0...15 {
                        let d=3.4-Double(i)*0.082-Double(j)*0.17
                        if d>0 {
                            let rect=CGRect(x:size.width-Double(i*7)-d,y:Double(j*7),width:d,height:d)
                            c.fill(Path(ellipseIn:rect),with:.color((paired ? jade:orange).opacity(0.19)))
                        }
                    }}
                }
            }
        }
        .overlay(RoundedRectangle(cornerRadius:21).stroke(.white.opacity(0.14),lineWidth:2))
        .clipShape(RoundedRectangle(cornerRadius:21))
        .modifier(DuoDockVisibility(eligible:compact && room.playingTogether && !panel.hasActivity))
        .preferredColorScheme(.dark).foregroundStyle(.white).tint(paired ? jade:orange)
        .buttonStyle(DuoTap()).font(.system(size:13))
        .animation(reduce ? nil:.easeOut(duration:0.18),value:room.countdown)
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
        .onChange(of:room.phase){_,phase in
            code="";copied=false;panel.draft="";panel.compact=false;panel.controlsExpanded=false;panel.hasActivity=false
            atLatest=true;newMessages=false
            if phase == .idle {address="";remote=false;join=false;advanced=false}
        }
        .onChange(of:room.active){_,active in
            if active && panel.draft.isEmpty && !confirmExit {
                panel.compact=true
                if room.autoPrepared {hide()}
            }
        }
        .onChange(of:compact){_,small in
            if !small {panel.hasActivity=false}
        }
        .onChange(of:room.messages.last?.id){_,_ in
            if compact && room.messages.last?.mine==false {panel.hasActivity=true}
        }
        .onChange(of:room.peerPlan){_,_ in
            if compact {panel.hasActivity=true}
        }
        .onChange(of:room.hasHouseholdInvite){_,pending in
            if pending && code.isEmpty && address.isEmpty {join=false;advanced=false}
        }
        .confirmationDialog(NekoLanguage.text("Leave the room and clear the chat?"),isPresented:$confirmExit,titleVisibility:.visible){
            Button(NekoLanguage.text("Leave room"),role:.destructive){room.leave()}
            Button(NekoLanguage.text("Cancel"),role:.cancel){}
        }
        .onExitCommand(perform:hide)
    }
    private var header:some View {
        HStack(spacing:6){
            HStack(spacing:7){
                Canvas {context,_ in
                    for x in [0.0,5.0] {for y in [0.0,5.0,10.0] {
                        context.fill(Path(ellipseIn:CGRect(x:x,y:y,width:2.5,height:2.5)),with:.color(dim))
                    }}
                }.frame(width:8,height:13)
                DuoBadge().frame(width:quickControls ? 42:paired ? 60:80,height:quickControls ? 32:paired ? 43:56)
                VStack(alignment:.leading,spacing:2) {
                    Text(NekoLanguage.text("Watch Together"))
                        .font(.system(size:quickControls ? 14:paired ? 19:21,weight:.heavy)).tracking(-0.55)
                        .lineLimit(1).minimumScaleFactor(0.85)
                    HStack(spacing:4){
                        if paired {
                            if room.partnerAway || room.peerPlan != nil {
                                Image(systemName:room.partnerAway ? "cup.and.saucer.fill":room.peerPlan?.symbol ?? "circle.fill")
                                    .accessibilityHidden(true)
                            } else {
                                Circle().fill(room.peerWaiting || room.stalled ? orange:jade).frame(width:6,height:6)
                            }
                        }
                        Text(quickControls ? shortStatus:caption).layoutPriority(1)
                            .accessibilityIdentifier("neko.room.peer-status")
                    }.font(.system(size:quickControls ? 11:12,weight:.medium))
                        .foregroundStyle(paired ? (room.partnerAway ? orange:room.peerPlan?.tone ?? jade):dim)
                        .lineLimit(1).minimumScaleFactor(0.85)
                        .animation(reduce ? nil:.easeOut(duration:0.16),value:room.peerPlan)
                }
                Spacer(minLength:0)
            }
            .overlay {DuoDragHandle().accessibilityHidden(true)}
            .help(NekoLanguage.text("Drag to move the room"))
            if quickControls {
                icon(room.paused ? "play.fill":"pause.fill",
                     room.paused ? NekoLanguage.text("Resume together"):NekoLanguage.text("Pause for both")){
                    room.togglePlayback()
                }
            }
            if compact {
                icon("bubble.left.and.bubble.right.fill",panel.hasActivity
                     ? NekoLanguage.text("Open room · New activity")
                     : NekoLanguage.text("Open chat and controls")){
                    panel.compact=false
                }.overlay(alignment:.topTrailing){
                    if panel.hasActivity {Circle().fill(sakura).frame(width:8,height:8).allowsHitTesting(false)}
                }
            } else if canCompact {
                icon("arrow.down.right.and.arrow.up.left",NekoLanguage.text("Compact view")){
                    panel.compact=true
                }
            }
            panelMenu
            icon("chevron.down",NekoLanguage.text("Hide panel and stay in the room"),hide)
        }
    }
    private var shortStatus:String {
        if room.partnerAway || room.peerPlan != nil || room.peerEnded {return room.peerStatus}
        if room.stalled {return NekoLanguage.text("Buffering…")}
        if room.peerWaiting {return NekoLanguage.text("Waiting for partner")}
        return room.paused ? NekoLanguage.text("Paused together"):NekoLanguage.text("In sync")
    }
    private var panelMenu:some View {
        let label=NekoLanguage.text("Move panel and options")
        return Menu {
            Section(NekoLanguage.text("Move panel")){
                Button {panel.place?(.topLeft)} label:{Label(NekoLanguage.text("Top left"),systemImage:"arrow.up.left")}
                Button {panel.place?(.topRight)} label:{Label(NekoLanguage.text("Top right"),systemImage:"arrow.up.right")}
                Button {panel.place?(.bottomLeft)} label:{Label(NekoLanguage.text("Bottom left"),systemImage:"arrow.down.left")}
                Button {panel.place?(.bottomRight)} label:{Label(NekoLanguage.text("Bottom right"),systemImage:"arrow.down.right")}
            }
            if paired {
                Divider()
                let network=room.remote ? NekoLanguage.text("Remote connection"):NekoLanguage.text("Local network")
                Text(network+(room.latency.map {" · \($0) ms"} ?? ""))
                Toggle(NekoLanguage.isEnglish ? "Messages and reactions on screen":"Mensajes y reacciones en pantalla",isOn:Binding(get:{!room.muted},set:{room.muted = !$0}))
            }
        } label:{
            Image(systemName:"arrow.up.and.down.and.arrow.left.and.right")
                .frame(width:34,height:34).contentShape(Rectangle())
        }
        .menuIndicator(.hidden).menuStyle(.borderlessButton).fixedSize()
        .frame(width:34,height:34)
        .background(.white.opacity(0.065),in:RoundedRectangle(cornerRadius:11))
        .help(label).accessibilityLabel(label)
    }
    private func icon(_ symbol:String,_ hint:String,_ action:@escaping ()->Void)->some View {
        Button(action:action){Image(systemName:symbol)}.help(hint).accessibilityLabel(hint)
    }
    private func action(_ text:String,_ symbol:String,accent:Color?=orange,_ perform:@escaping ()->Void)->some View {
        Button(action:perform){
            HStack(spacing:6) {
                if symbol=="person.2.fill" {DuoArt().frame(width:29,height:22)}
                else {Image(systemName:symbol)}
                Text(text).multilineTextAlignment(.center).fixedSize(horizontal:false,vertical:true)
            }.padding(.horizontal,10).padding(.vertical,6).frame(maxWidth:.infinity,minHeight:44).contentShape(Rectangle())
        }.buttonStyle(DuoTap(accent:accent))
    }
    private func detail(_ text:String)->some View {
        Text(text).font(.system(size:13)).foregroundStyle(dim).lineSpacing(2)
            .fixedSize(horizontal:false,vertical:true).frame(maxWidth:.infinity,alignment:.leading)
    }
    private func mode(_ title:String,joining:Bool)->some View {
        let active=join==joining
        return Button {
            guard join != joining else{return}
            withAnimation(reduce ? nil:.easeOut(duration:0.17)){join=joining;code=""}
        } label:{
            Label(title,systemImage:joining ? "ticket":room.hasHouseholdInvite ? "house.fill":"plus")
                .font(.system(size:14,weight:.bold))
                .foregroundStyle(active ? .white:dim)
                .padding(.horizontal,6).frame(minHeight:37)
                .overlay(alignment:.bottom){
                    if active {
                        GeometryReader{g in
                            Path { path in
                                let w=g.size.width
                                path.move(to:CGPoint(x:0,y:3))
                                path.addLines([CGPoint(x:w*0.05,y:1),CGPoint(x:w*0.87,y:0),
                                  CGPoint(x:w,y:1),CGPoint(x:w*0.8,y:3),CGPoint(x:w*0.16,y:5)])
                                path.closeSubpath()
                            }.fill(orange)
                        }.frame(height:5).matchedGeometryEffect(id:"mode",in:modes)
                    }
                }.contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected:[])
    }
    private func connection(_ text:String,icon:String,remote choice:Bool)->some View {
        let active=remote==choice
        return Button {remote=choice} label:{
            HStack(spacing:9){
                Image(systemName:icon).frame(width:22).foregroundStyle(active ? orange:dim)
                Text(text).font(.system(size:14,weight:.semibold)).foregroundStyle(active ? .white:dim)
                Spacer()
                if active {Image(systemName:"checkmark").fontWeight(.bold).foregroundStyle(orange)}
            }
            .padding(.horizontal,9).frame(minHeight:37)
            .background(.white.opacity(active ? 0.052:0))
            .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityAddTraits(active ? .isSelected:[])
    }
    private var landing:some View {
        VStack(alignment:.leading,spacing:14){
            HStack(spacing:16){
                mode(room.hasHouseholdInvite ? (NekoLanguage.isEnglish ? "Invitation":"Invitación") : (NekoLanguage.isEnglish ? "Create":"Crear"),joining:false)
                mode(NekoLanguage.text("Join"),joining:true)
            }
            .frame(maxWidth:.infinity,alignment:.leading)
            .background(alignment:.bottom){Divider()}
            .accessibilityElement(children:.contain)
            .accessibilityLabel(NekoLanguage.text("Room"))
            if join {
                if let target=preview {
                    DuoInvitationDestination(room:room,target:target).foregroundStyle(jade)
                    detail(room.invitationAdvice)
                    Button {code=""} label:{
                        Label(NekoLanguage.isEnglish ? "Use another invitation":"Usar otra invitación",systemImage:"arrow.triangle.2.circlepath")
                            .padding(.horizontal,11).frame(minHeight:34)
                    }
                } else {
                    HStack {
                        SecureField(NekoLanguage.text("Neko invitation"),text:$code)
                            .modifier(PanelInput(icon:"ticket.fill",tint:orange))
                            .onChange(of:code){_,value in if value.utf8.count>1800 {code=""}}
                        icon("doc.on.clipboard",NekoLanguage.text("Paste invitation")){code=NSPasteboard.general.string(forType:.string) ?? ""}
                    }
                    if code.isEmpty {
                        detail(NekoLanguage.isEnglish ? "Paste a private invitation. To scan a QR, use your phone camera." : "Pega la invitación privada. Para leer un QR, usa la cámara del celular.")
                    } else {
                        Label(NekoLanguage.text("This code is invalid or expired. Ask for a new one."),systemImage:"exclamationmark.triangle")
                            .foregroundStyle(sakura).fixedSize(horizontal:false,vertical:true)
                    }
                }
                action(NekoLanguage.text("Join room"),"person.2.fill"){room.join(code)}
                    .disabled(preview==nil)
            } else {
                if room.hasHouseholdInvite {
                    Label(room.invitationHeading,systemImage:"house.fill")
                        .font(.headline).foregroundStyle(jade).fixedSize(horizontal:false,vertical:true)
                }
                if !advanced || room.hasHouseholdInvite {
                    detail(room.startDetail).fixedSize(horizontal:false,vertical:true)
                    if room.hasHouseholdInvite {
                        action(room.acceptLabel,"person.2.fill",accent:jade){room.acceptHousehold()}
                    } else {
                        action(NekoLanguage.text("Create room"),"person.2.fill"){room.startTogether()}
                    }
                }
                DisclosureGroup(isExpanded:$advanced) {advancedOptions} label:{
                    Label(NekoLanguage.isEnglish ? "Other connections" : "Otras conexiones",systemImage:"network")
                        .foregroundStyle(dim).frame(minHeight:26)
                }
            }
            Label(NekoLanguage.text("Encrypted chat · No room history"),systemImage:"lock.fill")
                .font(.system(size:12,weight:.medium)).foregroundStyle(dim).frame(maxWidth:.infinity)
        }
    }
    private var advancedOptions:some View {
        VStack(alignment:.leading,spacing:10) {
            VStack(spacing:2){
                connection(NekoLanguage.text("Same network"),icon:"wifi",remote:false)
                connection(NekoLanguage.isEnglish ? "Custom relay" : "Servidor propio",icon:"globe.americas.fill",remote:true)
            }
            .accessibilityElement(children:.contain)
            .accessibilityLabel(NekoLanguage.text("Connection"))
            if remote {
                TextField("wss://example.org/duo",text:$address)
                    .modifier(PanelInput(icon:"network",tint:orange))
                    .accessibilityLabel(NekoLanguage.text("Server address"))
            }
            action(NekoLanguage.text("Create invitation"),"ticket.fill"){room.create(address:remote ? address:"")}
                .disabled(remote && !DuoRelay.valid(address))
        }
    }
    private var waiting:some View {
        VStack(alignment:.leading,spacing:13){
            if room.phase == .waiting {
                if !room.householdStatus.isEmpty {
                    Label(room.householdStatus,systemImage:"house.fill").foregroundStyle(jade)
                        .font(.headline).fixedSize(horizontal:false,vertical:true)
                } else {
                    Label(room.waitingHeading,systemImage:room.delivery == .sent ? "checkmark.seal.fill":"paperplane.fill")
                        .font(.system(size:19,weight:.heavy)).tracking(-0.5)
                        .foregroundStyle(room.delivery == .sent ? jade:.white)
                        .fixedSize(horizontal:false,vertical:true)
                }
                if room.automatic {detail(room.launchHint)}
                if room.delivery == .link {
                    detail(room.sharingHint)
                    HStack {
                        action(copied ? (NekoLanguage.isEnglish ? "Link copied":"Enlace copiado"):NekoLanguage.text("Copy invitation"),
                               copied ? "checkmark":"doc.on.doc.fill",accent:copied ? jade:orange){
                            let pb=NSPasteboard.general
                            pb.clearContents()
                            pb.setData(Data(),forType:.init("org.nspasteboard.ConcealedType"))
                            copied=pb.setString(room.roomLink,forType:.string)
                        }
                        DuoRoomQR(link:room.roomLink).id(room.roomLink)
                            .help(NekoLanguage.isEnglish ? "Room QR code":"Código QR de la sala")
                        ShareLink(item:room.roomLink) {
                            Image(systemName:"square.and.arrow.up").frame(width:44,height:44)
                        }.buttonStyle(DuoTap()).help(NekoLanguage.text("Share invitation"))
                            .accessibilityLabel(NekoLanguage.text("Share invitation"))
                    }
                }
                if room.automatic {action(room.browseLabel,"safari",accent:room.delivery == .link ? nil:jade,hide)}
                Divider()
                HStack(spacing:6){
                    if let v=DuoInvitation.parse(room.invitation) {
                        DuoInvitationExpiry(expires:v.expires).foregroundStyle(dim)
                    }
                    Spacer(minLength:2)
                    Button {room.leave()} label:{
                        Text(NekoLanguage.text("Cancel")).padding(.horizontal,8).frame(minHeight:34).contentShape(Rectangle())
                    }.buttonStyle(.plain).foregroundStyle(sakura)
                }
            } else {
                NekoLoading(NekoLanguage.text("Connecting to the room…")).padding(.vertical,14)
                action(NekoLanguage.text("Cancel"),"xmark",accent:nil){room.leave()}
            }
        }
    }
    private func movie(_ value:DuoMovie)->some View {
        VStack(alignment:.leading,spacing:4){
            Text(verbatim:value.displayTitle).font(.system(size:17,weight:.bold)).lineLimit(2).help(value.displayTitle)
            Text([value.part,time(Int(value.duration))].filter{!$0.isEmpty}.joined(separator:"  ·  "))
                .font(.system(size:12,weight:.medium)).foregroundStyle(dim)
        }.frame(maxWidth:.infinity,alignment:.leading)
    }
    private func time(_ n:Int)->String {
        n>=3600 ? String(format:"%d:%02d:%02d",n/3600,n/60%60,n%60):String(format:"%d:%02d",n/60,n%60)
    }
    @ViewBuilder private var sharedControls:some View {
        if room.active {
            HStack(spacing:8){
                action(room.paused ? NekoLanguage.text("Resume together"):NekoLanguage.text("Pause for both"),room.paused ? "playpause.fill":"pause.fill"){room.togglePlayback()}
                icon("arrow.triangle.2.circlepath",NekoLanguage.text("Sync again")){room.resync()}
            }
            Label(room.stalled ? NekoLanguage.text("Your video is loading"):room.peerWaiting ? NekoLanguage.text("Waiting for the other player"):room.paused ? NekoLanguage.text("Paused together"):NekoLanguage.text("In sync"),systemImage:room.playingTogether ? "waveform":"hourglass")
                .font(.system(size:12,weight:.semibold)).foregroundStyle(jade)
        } else {
            HStack(spacing:16){
                Label(NekoLanguage.text("You"),systemImage:room.meReady ? "checkmark.circle.fill":"circle").foregroundStyle(room.meReady ? jade:dim)
                Label(room.peerReady ? NekoLanguage.text("Partner ready"):room.peerLoaded ? NekoLanguage.text("Partner waiting"):NekoLanguage.text("Open the video first"),systemImage:room.peerReady ? "checkmark.circle.fill":"circle").foregroundStyle(room.peerReady ? sakura:dim)
            }.font(.system(size:12,weight:.semibold))
            let title=room.countdown>0 ? (NekoLanguage.isEnglish ? "Starting in \(room.countdown) · Cancel" : "Empieza en \(room.countdown) · Cancelar"):room.meReady ? NekoLanguage.text("I'm ready · Cancel"):NekoLanguage.text("I'm ready")
            action(title,room.meReady ? "xmark":"checkmark",accent:room.meReady ? nil:jade){room.toggleReady()}
        }
    }
    private var session:some View {
        VStack(alignment:.leading,spacing:10){
            if room.showPlans {
                DuoPlans(room:room) {
                    guard room.canChooseNext else{return}
                    hide()
                    room.pickTogether()
                }
            } else if room.advancing || room.ended {DuoNextWait(room:room)}
            else if room.preparing {
                NekoLoading(NekoLanguage.text("Your video is loading"))
            }
            else if let offer=room.offer {
                HStack(alignment:.top){
                    movie(offer)
                    if room.host {icon("xmark",NekoLanguage.text("Stop sharing this video")){room.withdraw()}}
                }
                if room.matches {sharedControls;DuoNextSwitch(room:room)}
                else if room.wrongCut {detail(NekoLanguage.text("The lengths differ by more than three seconds. Open the same cut to sync."))}
                else if room.joining && room.automatic {
                    NekoLoading(NekoLanguage.isEnglish ? "Opening episode…" : "Abriendo episodio…")
                } else if room.canOpen {
                    action(NekoLanguage.text("Open on this Mac"),"rectangle.on.rectangle"){room.openOffer()}
                } else {detail(NekoLanguage.text("Open the same private video on this Mac. Its title stays private."))}
            } else if room.continuationBlocked {
                detail(room.planHint)
            } else if room.host {
                if let current=room.current {
                    movie(current)
                    action(NekoLanguage.text("Share and pause"),"person.2.fill"){room.propose()}
                    detail(current.shareable ? NekoLanguage.text("Your partner will receive the title and episode."):NekoLanguage.text("Your partner will need to open the same video. Its title stays hidden."))
                } else if room.automatic || room.continuing {
                    detail(room.continuing ? room.continuationHint : room.launchHint)
                    action(room.pickLabel,"film.stack",accent:jade){
                        hide()
                        room.pickTogether()
                    }.accessibilityIdentifier("neko.room.pick")
                } else {
                    detail(NekoLanguage.text("Open a video in Neko's player and share it here when ready."))
                    action(room.browseLabel,"safari",accent:jade,hide)
                }
                Button(action:room.passTurn){
                    Label(NekoLanguage.text("Pass the turn to my partner"),systemImage:"arrow.left.arrow.right")
                        .foregroundStyle(jade).font(.system(size:12,weight:.semibold)).frame(minHeight:24)
                }.buttonStyle(.plain).help(NekoLanguage.text("Your partner can choose the next video"))
            } else {detail(room.continuing ? room.continuationHint : room.automatic ? room.launchHint : NekoLanguage.text("Your partner is choosing. Open the video here once they share it. Say hello in the meantime."))}
        }.padding(13).background(jade.opacity(0.07),in:RoundedRectangle(cornerRadius:15))
    }
    private var chat:some View {
        let viewport:CGFloat=132
        return VStack(spacing:10){
            DuoStickerPalette(room:room)
            ScrollViewReader {reader in
                ScrollView {
                    VStack(spacing:6){
                        ForEach(room.messages){note in
                            HStack(spacing:5) {
                                if note.mine {
                                    Spacer(minLength:0)
                                    DuoNoteReactions(room:room,note:note)
                                }
                                HStack(spacing:6){
                                    DuoMessageText(room:room,note:note){reader.scrollTo($0,anchor:.center)}
                                    if let n=note.at {
                                        if room.canReturn(to:note) {
                                            Button {room.returnTo(note)} label:{
                                                Label(time(n),systemImage:"arrow.uturn.backward")
                                                    .font(.system(size:11,weight:.semibold)).monospacedDigit()
                                                    .foregroundStyle(jade).fixedSize().frame(minHeight:22).contentShape(Rectangle())
                                            }.buttonStyle(.plain).help(NekoLanguage.text("Return to this moment together"))
                                                .accessibilityLabel(NekoLanguage.text("Return together to ")+time(n))
                                        } else {Text(time(n)).font(.caption).monospacedDigit().foregroundStyle(dim)}
                                    }
                                }.padding(.horizontal,11).padding(.vertical,8)
                                    .background((note.mine ? jade:sakura).opacity(0.13),in:UnevenRoundedRectangle(
                                        topLeadingRadius:12,bottomLeadingRadius:note.mine ? 12:3,
                                        bottomTrailingRadius:note.mine ? 3:12,topTrailingRadius:12))
                                    .accessibilityElement(children:.contain).accessibilityLabel(note.mine ? NekoLanguage.text("You"):NekoLanguage.text("Your partner"))
                                if !note.mine {
                                    DuoNoteReactions(room:room,note:note)
                                    Spacer(minLength:0)
                                }
                            }.id(note.id)
                        }
                    }
                    .onGeometryChange(for:CGRect.self) { proxy in
                        proxy.frame(in:.scrollView)
                    } action:{bounds in
                        // Appending an item increases the height before the reader can scroll.
                        // Only change the follow mode when the viewport itself has moved.
                        if bounds.maxY<=viewport+12 {
                            atLatest=true
                            newMessages=false
                        } else if bounds.minY != chatBounds.minY && bounds.height==chatBounds.height {
                            atLatest=false
                        }
                        chatBounds=bounds
                    }
                }.frame(height:viewport)
                .overlay {
                    if room.messages.isEmpty {Label(NekoLanguage.text("Only the two of you can read the chat"),systemImage:"lock.fill").font(.callout).foregroundStyle(dim)}
                }
                .overlay(alignment:.bottomTrailing){
                    if newMessages,let last=room.messages.last {
                        Button {
                            reader.scrollTo(last.id,anchor:.bottom)
                        } label:{
                            Label(NekoLanguage.text("New messages"),systemImage:"arrow.down")
                                .font(.caption.weight(.bold)).padding(7)
                                .foregroundStyle(ink).background(jade,in:RoundedRectangle(cornerRadius:9))
                        }.buttonStyle(.plain)
                    }
                }
                .onChange(of:room.messages.last?.id,initial:true){old,id in
                    guard let id else{return}
                    if old==id || atLatest || room.messages.last?.mine==true {reader.scrollTo(id,anchor:.bottom)}
                    else {newMessages=true}
                }
            }
            DuoDraftQuote(room:room)
            HStack {
                DuoMessageField(draft:$panel.draft,active:drafting,focus:{drafting=$0}){
                    TextField(NekoLanguage.text("Write to your partner"),text:$panel.draft)
                        .font(.system(size:14)).focused($drafting).onSubmit(sendMessage)
                        .onChange(of:room.replyingTo){_,id in if id != nil {drafting=true}}
                        .onChange(of:panel.draft){_,s in if s.unicodeScalars.count>240 {panel.draft=String(s.unicodeScalars.prefix(240))}}
                }
                let ready = !panel.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
                Button(action:sendMessage) {Image(systemName:"paperplane.fill").frame(width:38,height:38)}
                    .buttonStyle(DuoTap(accent:ready ? jade:nil)).disabled(!ready)
                    .help(NekoLanguage.text("Send message")).accessibilityLabel(NekoLanguage.text("Send message"))
            }
            HStack(spacing:4) {
                DuoBreakControl(room:room)
                Spacer(minLength:0)
                DuoPlanMenu(room:room)
                Spacer(minLength:0)
                Button{confirmExit=true}label:{Label(NekoLanguage.text("Leave room"),systemImage:"rectangle.portrait.and.arrow.right").foregroundStyle(sakura)}
            }.buttonStyle(.plain).font(.system(size:12,weight:.semibold))
                .lineLimit(1).minimumScaleFactor(0.88).padding(.top,3)
        }.padding(.top,13)
    }
    private func sendMessage(){
        guard room.phase == .paired,!panel.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{return}
        room.chat(panel.draft);panel.draft=""
    }
}

// Relative travel keeps the selected edge fixed as the chat expands or folds.
// Saving absolute screen coordinates would strand the panel on a removed display.
struct DuoPosition:Equatable {
    static let topLeft=DuoPosition(0,1),topRight=DuoPosition(1,1)
    static let bottomLeft=DuoPosition(0,0),bottomRight=DuoPosition(1,0)
    private let x:CGFloat,y:CGFloat
    private init(_ x:CGFloat,_ y:CGFloat){
        self.x=min(1,max(0,x));self.y=min(1,max(0,y))
    }
    init(saved:[Double]?){
        guard let saved,saved.count==2,saved.allSatisfy(\.isFinite) else {self = .topRight;return}
        self.init(saved[0],saved[1])
    }
    var saved:[Double] {[x,y]}
    init(frame:NSRect,in area:NSRect) {
        let travel=Self.travel(frame.size,in:area)
        self.init((frame.minX-travel.minX)/max(1,travel.width),
                  (frame.minY-travel.minY)/max(1,travel.height))
    }
    private static func travel(_ size:NSSize,in area:NSRect)->NSRect {
        let w=max(0,area.width-size.width),h=max(0,area.height-size.height)
        let dx=min(14,w/2),dy=min(14,h/2)
        return NSRect(x:area.minX+dx,y:area.minY+dy,width:w-2*dx,height:h-2*dy)
    }
    func frame(for size:NSSize,in area:NSRect)->NSRect {
        let size=NSSize(width:min(size.width,area.width),height:min(size.height,area.height))
        let travel=Self.travel(size,in:area)
        return NSRect(x:(travel.minX+travel.width*x).rounded(),y:(travel.minY+travel.height*y).rounded(),
                      width:size.width,height:size.height)
    }
}

private final class DuoFloatingPanel:NSPanel {
    override var canBecomeKey:Bool {true}
    override var canBecomeMain:Bool {false}
    override func cancelOperation(_ sender:Any?) {orderOut(nil)}
}
@MainActor final class DuoWindow:NSObject,ObservableObject,NSWindowDelegate {
    private static let positionKey="DuoWindow.position"
    private let defaults:UserDefaults
    private(set) var position:DuoPosition
    private(set) var state=DuoPanelState()
    private var lastControlScreen:NSScreen?
    private var placedFrame:NSRect?
    private(set) var panel:NSPanel?
    @Published private(set) var unread=false
    init(defaults:UserDefaults = .standard){
        self.defaults=defaults
        position=DuoPosition(saved:defaults.array(forKey:Self.positionKey) as? [Double])
        super.init()
        NotificationCenter.default.addObserver(self,selector:#selector(screensChanged),
            name:NSApplication.didChangeScreenParametersNotification,object:nil)
    }
    func alert(){
        if panel?.isVisible != true {unread=true}
        else if state.compact {state.hasActivity=true}
    }
    func reset(){
        unread=false
        panel?.delegate=nil
        panel?.orderOut(nil)
        panel?.contentView=nil
        panel=nil
        state=DuoPanelState()
        lastControlScreen=nil
        placedFrame=nil
    }
    func show(_ room:DuoRoom,on screen:NSScreen?=nil,appearance:NekoLoadingAppearance?=nil) {
        if room.phase == .idle {room.refreshHousehold?()}
        unread=false
        let target = screen == lastControlScreen ? panel?.screen ?? screen : screen
        lastControlScreen=screen
        let area=visibleArea(target)
        state.maxHeight=area.height-28
        if panel==nil {
            let p=DuoFloatingPanel(contentRect:NSRect(x:0,y:0,width:378,height:390),
                                   styleMask:[.borderless],backing:.buffered,defer:false)
            panel=p
            p.title=NekoLanguage.text("Watch Together")
            p.backgroundColor = .clear
            p.isOpaque=false;p.isReleasedWhenClosed=false;p.hasShadow=true
            p.isMovableByWindowBackground=false
            p.level = .floating
            p.hidesOnDeactivate=true
            p.isRestorable=false
            p.sharingType = .none
            p.collectionBehavior=[.moveToActiveSpace,.fullScreenAuxiliary,.ignoresCycle]
            state.place={ [weak self] position in self?.place(position) }
            let root=DuoView(room:room,panel:state,hide:{[weak p] in p?.orderOut(nil)})
                .environment(appearance)
                .fixedSize()
                .background(GeometryReader{[weak self,weak p] g in
                    Color.clear.onChange(of:g.size,initial:true){ _,size in
                        DispatchQueue.main.async {
                            guard let self,let p,self.panel === p else{return}
                            self.fit(size,in:self.visibleArea(p.screen))
                        }
                    }
                })
            let hosted=NSHostingView(rootView:root)
            hosted.sizingOptions=[.intrinsicContentSize,.preferredContentSize]
            p.contentView=hosted
            p.delegate=self
        }
        if let view=panel?.contentView {fit(view.fittingSize,in:area)}
        #if !CHECKS
        NSApp.activate(ignoringOtherApps:true)
        #endif
        panel?.makeKeyAndOrderFront(nil)
    }
    private func visibleArea(_ screen:NSScreen?)->NSRect {
        (screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x:0,y:0,width:1000,height:700)
    }
    private func remember(_ position:DuoPosition) {
        guard self.position != position else{return}
        self.position=position
        defaults.set(position.saved,forKey:Self.positionKey)
    }
    private func place(_ position:DuoPosition) {
        guard let p=panel else{return}
        remember(position)
        fit(p.frame.size,in:visibleArea(p.screen))
    }
    func windowDidMove(_ notification:Notification) {
        guard let p=panel,p.isVisible,p.frame != placedFrame,let screen=p.screen,
              notification.object as? NSPanel === p else{return}
        placedFrame=nil
        remember(DuoPosition(frame:p.frame,in:screen.visibleFrame))
    }
    func windowDidChangeScreen(_ notification:Notification){
        guard let screen=panel?.screen else{return}
        let limit=screen.visibleFrame.height-28
        if limit != state.maxHeight {state.maxHeight=limit}
    }
    @objc private func screensChanged() {
        guard let p=panel else{return}
        let area=visibleArea(p.screen)
        state.maxHeight=area.height-28
        fit(p.frame.size,in:area)
    }
    private func fit(_ size:CGSize,in area:NSRect){
        guard let p=panel,size.height>0,size.width>0 else{return}
        var frame=position.frame(for:NSSize(width:378,height:ceil(size.height)),in:area)
        #if CHECKS
        frame.origin=NSPoint(x:-11000,y:-11000)
        #endif
        placedFrame=frame
        if p.frame != frame {p.setFrame(frame,display:true)}
    }
}
