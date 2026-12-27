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
            if action == "duo" {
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
    @State private var remote=false
    @Namespace private var modes
    @State private var code=""
    @State private var address=""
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
            .navigationTitle("Ver juntos").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement:.confirmationAction) {Button("Listo"){dismiss()}}
                if room.phase == .paired {
                    ToolbarItem(placement:.cancellationAction) {
                        Button("Salir",role:.destructive){confirmExit=true}
                    }
                }
            }
            .confirmationDialog("¿Salir de la sala?",isPresented:$confirmExit,titleVisibility:.visible) {
                Button("Cerrar sala",role:.destructive){room.leave();dismiss()}
            }
            .onChange(of:room.phase) {_,next in
                if next != .idle {code="";address=""}
                if next == .idle {message=""}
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
                mode("Crear sala",joining:false)
                mode("Unirme",joining:true)
            }
            .frame(maxWidth:.infinity,alignment:.leading)
            .background(alignment:.bottom) {Divider()}
            .accessibilityElement(children:.contain)
            .accessibilityLabel("Sala")
            if join {
                HStack(spacing:6) {
                    field(.invitation,icon:"ticket.fill") {
                        SecureField("Invitación de Neko",text:$code,prompt:prompt("Invitación de Neko")).autocorrectionDisabled()
                            .textInputAutocapitalization(.never).submitLabel(.done)
                            .onSubmit {focused=nil}
                            .onChange(of:code) {_,value in if value.utf8.count>1800 {code=""}}
                    }
                    PasteButton(payloadType:String.self) {values in code=values.first ?? ""}
                        .labelStyle(.iconOnly).controlSize(.large).accessibilityLabel("Pegar invitación")
                }
                if let preview {
                    Text("Te conectarás a \(preview.address). Acepta solo invitaciones de confianza.").font(.callout)
                } else {
                    Text(code.isEmpty ? "Pega el código privado de la sala. La invitación dura diez minutos." : "Revisa el código. Puede estar incompleto o haber caducado.").foregroundStyle(.secondary)
                }
                action("Unirme a la sala","person.2.fill"){room.join(code.trimmingCharacters(in:.whitespacesAndNewlines))}
                    .disabled(preview==nil)
            } else {
                VStack(spacing:2) {
                    connection("Misma red Wi-Fi",icon:"wifi",remote:false)
                    connection("A distancia",icon:"globe.americas.fill",remote:true)
                }
                .accessibilityElement(children:.contain)
                .accessibilityLabel("Conexión")
                if remote {
                    field(.server,icon:"network") {
                        TextField("Dirección del servidor",text:$address,prompt:prompt("wss://tu-dominio/duo")).keyboardType(.URL)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .submitLabel(.done)
                            .onSubmit {focused=nil}
                    }
                    Text("Introduce el servidor de enlace de Neko que comparten los dos dispositivos.").font(.callout).foregroundStyle(.secondary)
                } else {
                    Text("Conecten sus Mac o iPhone a la misma red. Cada persona abre su vídeo y los dos controlan la reproducción.").font(.callout).foregroundStyle(.secondary)
                }
                action("Crear invitación","ticket.fill"){room.create(address:remote ? address:"")}.disabled(remote && !DuoRelay.valid(address))
            }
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
            Text("Sala para dos").font(.title2.weight(.heavy)).tracking(-0.6)
            Label("Chat cifrado",systemImage:"lock.fill").font(.callout.weight(.medium)).foregroundStyle(.secondary)
        }
    }
    private var invite:some View {
        VStack(alignment:.leading,spacing:16) {
            if room.invitation.isEmpty {
                ProgressView("Conectando con la sala…")
            } else {
                DuoBadge().frame(width:112,height:74)
                Text("Invita a tu pareja").font(.title2.bold())
                Text("Comparte la invitación en privado. En el otro dispositivo, abre Ver juntos y elige Unirme.")
                ShareLink(item:room.invitation) {
                    Label("Compartir invitación",systemImage:"square.and.arrow.up").frame(maxWidth:.infinity,minHeight:40)
                }.buttonStyle(PhoneInkAction())
                if let link=DuoInvitation.parse(room.invitation) {
                    HStack {
                        Text("La invitación caduca en")
                        Text(Date(timeIntervalSince1970:Double(link.expires)),style:.timer).monospacedDigit()
                    }.font(.footnote).foregroundStyle(.secondary)
                }
            }
            Button("Cancelar",role:.destructive){room.leave()}
        }
    }
    @ViewBuilder private var session:some View {
        HStack {
            DuoBadge().frame(width:71,height:48)
            Text(room.remote ? "A distancia":"Red local").foregroundStyle(.mint).bold()
            if let latency=room.latency {Text("\(latency) ms").font(.caption).foregroundStyle(.secondary)}
            Spacer()
            Button {room.muted.toggle()} label:{Image(systemName:room.muted ? "bell.slash":"bell").frame(width:44,height:44)}
                .accessibilityLabel(room.muted ? "Activar reacciones":"Silenciar reacciones")
        }
        if room.advancing || room.ended {
            DuoNextWait(room:room)
        } else if let movie=room.offer {
            Text(verbatim:[movie.title,movie.part].filter{!$0.isEmpty}.joined(separator:" · ")).font(.headline)
            if room.matches {
                syncControls
                DuoNextSwitch(room:room)
            } else if room.wrongCut {
                Text("Las duraciones difieren. Busquen la misma edición.")
            } else if room.canOpen {
                action("Abrir en este iPhone","play.fill"){room.openOffer();dismiss()}
            } else {Text("Abre el mismo vídeo en tu iPhone para sincronizar.")}
            if room.host {Button("Retirar propuesta") {room.withdraw()}}
        } else if room.host {
            if let movie=room.current {
                Text(verbatim:movie.title).font(.headline)
                Text(movie.shareable ? "Se compartirá la ficha y el episodio." : "El título será privado. Ambos deben abrir el mismo archivo.").font(.footnote)
                action("Compartir y pausar","person.2.fill"){room.propose()}
            } else {Text("Abre un vídeo en Neko para proponerlo aquí.")}
            Button("Pasar el turno a mi pareja"){room.passTurn()}
        } else {Text("Tu pareja está eligiendo el vídeo.")}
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
                        Button(String(format:"Volver a %d:%02d",at/60,at%60)){room.returnTo(note)}.font(.footnote)
                    }
                }.padding(12).background(note.mine ? Color.neko.opacity(0.19) : Color.white.opacity(0.08),in:RoundedRectangle(cornerRadius:14))
                if !note.mine {Spacer(minLength:24)}
            }.id(note.id)
        }
    }
    @ViewBuilder private var syncControls:some View {
        if room.active {
            if room.peerWaiting || room.stalled {Text("Esperando a que carguen ambos vídeos…")}
            HStack {
                Button(room.paused ? "Reproducir":"Pausa",systemImage:room.paused ? "play.fill":"pause.fill"){room.togglePlayback()}
                Spacer(minLength:6)
                Button("Sincronizar",systemImage:"arrow.triangle.2.circlepath"){room.resync()}
            }.buttonStyle(.borderless).font(.headline).frame(minHeight:44)
            Button("Pedir una pausa"){room.takeBreak()}.frame(minHeight:44)
        } else {
            Text(room.peerReady ? "Tu pareja está lista" : "Esperando a tu pareja…").font(.callout)
            action(room.countdown>0 ? "Empieza en \(room.countdown) · Cancelar":room.meReady ? "Cancelar":"Estoy listo",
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
                    TextField("Mensaje",text:$message,prompt:prompt("Mensaje")).submitLabel(.send).onSubmit(send)
                        .onChange(of:message) {_,text in if text.count>240 {message=String(text.prefix(240))}}
                }
                Button(action:send) {Image(systemName:"paperplane.fill").frame(width:44,height:44)}
                    .disabled(message.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty).accessibilityLabel("Enviar")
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
