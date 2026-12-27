import SwiftUI

@MainActor final class PhoneRooms:ObservableObject {
    @Published var showing=false
    let room = DuoRoom()
    func attach(_ browser:Browser) {
        room.display = { [weak browser] in browser?.duoEvent($0) }
        room.notify = { [weak self, weak browser] in
            if self?.showing == false {browser?.duoEvent(["kind":"unread"])}
        }
        browser.onDuo = { [weak self, weak browser] action,value in
            guard let self else {return}
            if ["duo","duoQuick","duoAccept"].contains(action) {
                if action == "duoQuick" {self.room.startTogether()}
                if action == "duoAccept" {self.room.acceptHousehold()}
                if self.room.phase == .idle {self.room.refreshHousehold?()}
                self.showing=true
                browser?.duoEvent(["kind":"read"])
            } else {
                if action == "reset" {self.showing=false}
                self.room.input(action,value)
            }
        }
    }
}

struct PhoneTogether:View {
    @ObservedObject var room:DuoRoom
    @Environment(\.dismiss) private var dismiss
    @State private var join=false
    @State private var advanced=false
    @State private var remote=false
    @Namespace private var modes
    @State private var code=""
    @State private var address=""
    @State private var copied=false
    @State private var message=""
    @State private var confirmExit=false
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
                        case .paired: session
                        }
                    }.padding(20).frame(maxWidth:.infinity,alignment:.leading)
                }.scrollDismissesKeyboard(.interactively)
                .animation(reduce ? nil:.easeInOut(duration:0.18),value:room.phase)
                .sensoryFeedback(.success,trigger:room.phase == .paired){_,paired in paired}
                .onChange(of:room.messages.last?.id) { _, id in if let id {reader.scrollTo(id,anchor:.bottom)} }
                .safeAreaInset(edge:.bottom,spacing:0) {
                    if room.phase == .paired {conversation}
                }
            }.background(Color("Ink"))
            .navigationTitle(NekoLanguage.text("Watch Together")).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.confirmationAction) {Button(NekoLanguage.text("Done")){dismiss()}}
                if room.phase == .paired {
                    ToolbarItem(placement:.cancellationAction) {
                        Button(NekoLanguage.text("Leave"),role:.destructive){confirmExit=true}
                    }
                }
            }
            .confirmationDialog(NekoLanguage.text("Leave the room?"),isPresented:$confirmExit,titleVisibility:.visible) {
                Button(NekoLanguage.text("Close room"),role:.destructive){room.leave();dismiss()}
            }
            .onChange(of:room.phase) {_,next in
                copied=false
                if next != .idle {code="";address=""}
                if next == .idle {message="";advanced=false;join=false;remote=false}
            }
            .onChange(of:room.active) {_,active in
                if active && room.autoPrepared && message.isEmpty && !confirmExit {dismiss()}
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
                mode(NekoLanguage.isEnglish ? "Together" : "En pareja",joining:false)
                mode(NekoLanguage.text("Join"),joining:true)
            }
            .frame(maxWidth:.infinity,alignment:.leading)
            .background(alignment:.bottom) {Divider()}
            .accessibilityElement(children:.contain)
            .accessibilityLabel(NekoLanguage.text("Room"))
            if join {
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
                if let preview {
                    Text((NekoLanguage.isEnglish ? "You'll connect to \(preview.address). Only accept invitations you trust." : "Te conectarás a \(preview.address). Acepta solo invitaciones de confianza.")).font(.callout)
                } else {
                    Text(code.isEmpty ? NekoLanguage.text("Paste the private room code. The invitation lasts ten minutes.") : NekoLanguage.text("Check the code. It may be incomplete or expired.")).foregroundStyle(.secondary)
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
                DisclosureGroup(isExpanded:$advanced) {advancedOptions} label:{
                    Label(NekoLanguage.isEnglish ? "Other connections" : "Otras conexiones",systemImage:"network")
                        .font(.callout.weight(.medium)).frame(minHeight:46)
                }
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
            withAnimation(reduce ? nil : .easeOut(duration:0.19)) {join=joining}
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
        .accessibilityAddTraits(selected ? .isSelected:[])
    }
    private var invitationTitle:some View {
        VStack(alignment:.leading,spacing:4){
            Text(NekoLanguage.text("Room for two")).font(.title2.weight(.heavy)).tracking(-0.6)
            Label(NekoLanguage.text("Encrypted chat"),systemImage:"lock.fill").font(.callout.weight(.medium)).foregroundStyle(.secondary)
        }
    }
    private var invite:some View {
        VStack(alignment:.leading,spacing:16) {
            if room.invitation.isEmpty {
                ProgressView(NekoLanguage.text("Connecting to the room…"))
            } else {
                DuoBadge().frame(width:112,height:74)
                if !room.householdStatus.isEmpty {
                    Label(room.householdStatus,systemImage:"house.fill").foregroundStyle(Color.neko)
                        .font(.headline)
                } else {Text(NekoLanguage.text("Invite your partner")).font(.title2.bold())}
                if room.automatic {Text(room.launchHint).font(.callout)}
                Text(room.sharingHint)
                    .font(.callout).foregroundStyle(.secondary)
                ShareLink(item:room.invitation) {
                    Label(NekoLanguage.text("Share invitation"),systemImage:"square.and.arrow.up").frame(maxWidth:.infinity,minHeight:40)
                }.buttonStyle(PhoneInkAction())
                Button {
                    guard let link=DuoInvitation.parse(room.invitation) else{return}
                    UIPasteboard.general.setItems([["public.utf8-plain-text":room.invitation]],options:[
                        .localOnly:true,.expirationDate:Date(timeIntervalSince1970:Double(link.expires))
                    ])
                    copied=true
                } label:{
                    Label(copied ? NekoLanguage.text("Copied · Copy again") : NekoLanguage.text("Copy invitation"),
                          systemImage:copied ? "checkmark" : "doc.on.doc").frame(maxWidth:.infinity,minHeight:44)
                }
                if let link=DuoInvitation.parse(room.invitation) {
                    HStack {
                        Text(NekoLanguage.text("Invitation expires in"))
                        Text(Date(timeIntervalSince1970:Double(link.expires)),style:.timer).monospacedDigit()
                    }.font(.footnote).foregroundStyle(.secondary)
                }
            }
            Button(NekoLanguage.text("Cancel"),role:.destructive){room.leave()}
        }
    }
    @ViewBuilder private var session:some View {
        HStack {
            DuoBadge().frame(width:71,height:48)
            Text(room.remote ? NekoLanguage.text("Remote connection"):NekoLanguage.text("Local network")).foregroundStyle(.mint).bold()
            if let latency=room.latency {Text("\(latency) ms").font(.caption).foregroundStyle(.secondary)}
            Spacer()
            Button {room.muted.toggle()} label:{Image(systemName:room.muted ? "bell.slash":"bell").frame(width:44,height:44)}
                .accessibilityLabel(room.muted ? NekoLanguage.text("Enable reactions"):NekoLanguage.text("Mute reactions"))
        }
        if room.advancing || room.ended {
            DuoNextWait(room:room)
        } else if room.preparing {
            ProgressView(NekoLanguage.text("Your video is loading"))
        } else if let movie=room.offer {
            Text(verbatim:[movie.displayTitle,movie.part].filter{!$0.isEmpty}.joined(separator:" · ")).font(.headline)
            if room.matches {
                syncControls
                DuoNextSwitch(room:room)
            } else if room.wrongCut {
                Text(NekoLanguage.text("The runtimes differ. Find the same edition."))
            } else if room.joining && room.automatic {
                ProgressView(NekoLanguage.isEnglish ? "Opening episode…" : "Abriendo episodio…")
            } else if room.canOpen {
                action(NekoLanguage.text("Open on this iPhone"),"play.fill"){room.openOffer();dismiss()}
            } else {Text(NekoLanguage.text("Open the same video on your iPhone to sync."))}
            if room.host {Button(NekoLanguage.text("Withdraw proposal")) {room.withdraw()}}
        } else if room.host {
            if let movie=room.current {
                Text(verbatim:movie.displayTitle).font(.headline)
                Text(movie.shareable ? NekoLanguage.text("The title and episode will be shared.") : NekoLanguage.text("The title stays private. Both of you must open the same file.")).font(.footnote)
                action(NekoLanguage.text("Share and pause"),"person.2.fill"){room.propose()}
            } else {Text(room.automatic ? room.launchHint : NekoLanguage.text("Open a video in Neko to share it here."))}
            Button(NekoLanguage.text("Pass the turn to my partner")){room.passTurn()}
        } else {Text(room.automatic ? room.launchHint : NekoLanguage.text("Your partner is choosing the video."))}
        Divider()
        ForEach(room.messages.suffix(60)) {note in
            HStack {
                if note.mine {Spacer(minLength:24)}
                VStack(alignment:.leading) {
                    HStack {
                        if let reaction=note.reaction {DuoArt(reaction:reaction).frame(width:29,height:29)}
                        Text(verbatim:note.text)
                    }
                    if let at=note.at,room.canReturn(to:note) {
                        Button(String(format:NekoLanguage.text("Return to %d:%02d"),at/60,at%60)){room.returnTo(note)}.font(.footnote)
                    }
                }.padding(12).background(note.mine ? Color.neko.opacity(0.19) : Color.white.opacity(0.08),in:RoundedRectangle(cornerRadius:14))
                if !note.mine {Spacer(minLength:24)}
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
            Button(NekoLanguage.text("Ask for a break")){room.takeBreak()}.frame(minHeight:44)
        } else {
            Text(room.peerReady ? NekoLanguage.text("Your partner is ready") : NekoLanguage.text("Waiting for your partner…")).font(.callout)
            action(room.countdown>0 ? (NekoLanguage.isEnglish ? "Starting in \(room.countdown) · Cancel" : "Empieza en \(room.countdown) · Cancelar"):room.meReady ? NekoLanguage.text("Cancel"):NekoLanguage.text("I'm ready"),
                   room.meReady ? "xmark":"checkmark"){room.toggleReady()}
        }
    }
    private var conversation:some View {
        VStack(spacing:4) {
            HStack(spacing:0) {
                ForEach(DuoReaction.allCases,id:\.rawValue) { value in
                    DuoStickerButton(room:room,reaction:value)
                }
            }
            HStack {
                field(.message,icon:"bubble.left") {
                    TextField(NekoLanguage.text("Message"),text:$message,prompt:prompt(NekoLanguage.text("Message"))).submitLabel(.send).onSubmit(send)
                        .onChange(of:message) {_,text in if text.count>240 {message=String(text.prefix(240))}}
                }
                Button(action:send) {Image(systemName:"paperplane.fill").frame(width:44,height:44)}
                    .disabled(message.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty).accessibilityLabel(NekoLanguage.text("Send"))
            }
        }.padding(.horizontal,16).padding(.bottom,6).background(.ultraThinMaterial)
    }
    private func send(){room.chat(message);message=""}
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
