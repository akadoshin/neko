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
            .background(accent ?? .white.opacity(hover ? 0.16:0.065),in:RoundedRectangle(cornerRadius:11))
            .brightness(hover && enabled ? 0.055:0)
            .opacity(enabled ? 1:0.46)
            .contentShape(Rectangle())
            .scaleEffect(!reduce && configuration.isPressed ? 0.94:1)
            .animation(reduce ? nil:.easeOut(duration:0.13),value:configuration.isPressed)
            .onHover {hover=$0}
    }
}

struct DuoView:View {
    @ObservedObject var room:DuoRoom
    let hide:()->Void
    @Namespace private var modes
    @State private var join=false
    @State private var remote=false
    @State private var address=""
    @State private var code=""
    @State private var copied=false
    @State private var draft=""
    @State private var confirmExit=false
    @Environment(\.accessibilityReduceMotion) private var reduce
    private var paired:Bool {room.phase == .paired}
    private var preview:DuoInvitation? {DuoInvitation.parse(code)}
    private var caption:String {
        if paired {return room.remote ? "A distancia":"Red local"}
        if room.phase == .waiting {return "Esperando compañía"}
        if room.phase == .connecting {return "Conectando…"}
        return "Sala privada para dos"
    }
    var body:some View {
        VStack(spacing:0){
            header.padding(.bottom,14)
            if !room.status.isEmpty {
                Label(room.status,systemImage:"info.circle").foregroundStyle(sakura)
                    .font(.callout).fixedSize(horizontal:false,vertical:true).padding(.bottom,10)
            }
            switch room.phase {
            case .idle:landing
            case .connecting,.waiting:waiting
            case .paired:
                session
                chat
            }
        }
        .padding(18)
        .frame(width:378)
        .frame(minHeight:paired ? 488:330)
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
        .preferredColorScheme(.dark).foregroundStyle(.white).tint(paired ? jade:orange)
        .buttonStyle(DuoTap()).font(.system(size:13))
        .animation(reduce ? nil:.easeOut(duration:0.18),value:room.countdown)
        .onChange(of:room.phase){_,phase in
            code="";copied=false;draft=""
            if phase == .idle {address="";remote=false;join=false}
        }
        .confirmationDialog("¿Salir de la sala y borrar el chat?",isPresented:$confirmExit,titleVisibility:.visible){
            Button("Salir de la sala",role:.destructive){room.leave()}
            Button("Cancelar",role:.cancel){}
        }
        .onExitCommand(perform:hide)
    }
    private var header:some View {
        HStack(spacing:10){
            DuoBadge().frame(width:paired ? 67:91,height:paired ? 46:63)
            VStack(alignment:.leading,spacing:2) {
                Text("Ver juntos").font(.system(size:22,weight:.heavy)).tracking(-0.65)
                HStack(spacing:5){
                    if paired {Circle().fill(jade).frame(width:7,height:7)}
                    Text(caption)
                    if paired,let ms=room.latency {Text("· \(ms) ms").monospacedDigit().help("Tiempo de ida y vuelta entre los dos dispositivos")}
                }.font(.system(size:12,weight:.medium)).foregroundStyle(paired ? jade:dim)
            }
            Spacer(minLength:0)
            if paired {
                icon(room.muted ? "eye.slash":"sparkles",room.muted ? "Activar reacciones en pantalla":"Ocultar reacciones en pantalla"){room.muted.toggle()}
            }
            icon("chevron.down","Ocultar panel sin salir de la sala",hide)
        }
    }
    private func icon(_ symbol:String,_ hint:String,_ action:@escaping ()->Void)->some View {
        Button(action:action){Image(systemName:symbol)}.help(hint).accessibilityLabel(hint)
    }
    private func action(_ text:String,_ symbol:String,accent:Color?=orange,_ perform:@escaping ()->Void)->some View {
        Button(action:perform){
            HStack(spacing:6) {
                if symbol=="person.2.fill" {DuoArt().frame(width:29,height:22)}
                else {Image(systemName:symbol)}
                Text(text)
            }.padding(.horizontal,10).frame(maxWidth:.infinity,minHeight:39).contentShape(Rectangle())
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
            Label(title,systemImage:joining ? "ticket":"plus")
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
                mode("Crear sala",joining:false)
                mode("Unirme",joining:true)
            }
            .frame(maxWidth:.infinity,alignment:.leading)
            .background(alignment:.bottom){Divider()}
            .accessibilityElement(children:.contain)
            .accessibilityLabel("Sala")
            if join {
                HStack {
                    SecureField("Invitación de Neko",text:$code)
                        .modifier(PanelInput(icon:"ticket.fill",tint:orange))
                        .onChange(of:code){_,value in if value.utf8.count>1800 {code=""}}
                    icon("doc.on.clipboard","Pegar invitación"){code=NSPasteboard.general.string(forType:.string) ?? ""}
                }
                if let target=preview {
                    detail("Te conectarás a \(target.address). Acepta solo invitaciones de confianza.")
                        .lineLimit(5)
                } else {detail(code.isEmpty ? "Pega el código que te han enviado por privado. Es válido durante diez minutos.":"El código no es válido o ya caducó. Pide otro.")}
                action("Unirme a la sala","person.2.fill"){room.join(code)}
                    .disabled(preview==nil)
            } else {
                VStack(spacing:2){
                    connection("Misma red",icon:"wifi",remote:false)
                    connection("A distancia",icon:"globe.americas.fill",remote:true)
                }
                .accessibilityElement(children:.contain)
                .accessibilityLabel("Conexión")
                if remote {
                    TextField("wss://tu-dominio/duo",text:$address)
                        .modifier(PanelInput(icon:"network",tint:orange))
                        .accessibilityLabel("Dirección del servidor")
                    detail("Usa tu servidor de enlace de Neko. Ambos dispositivos necesitan acceso a esa dirección.")
                } else {detail("Conecten sus Mac o iPhone a la misma red. Cada persona abre su vídeo y los dos controlan la reproducción.")}
                action("Crear invitación","ticket.fill"){room.create(address:remote ? address:"")}
                    .disabled(remote && !DuoRelay.valid(address))
            }
            Label("Chat cifrado · Sin historial de sala",systemImage:"lock.fill")
                .font(.system(size:12,weight:.medium)).foregroundStyle(dim).frame(maxWidth:.infinity)
        }
    }
    private var waiting:some View {
        VStack(spacing:15){
            if room.phase == .waiting {
                Text("Invita a tu pareja").font(.system(size:23,weight:.bold))
                detail("Envía el código en privado. En el otro dispositivo, abre Ver juntos y elige Unirme.")
                action(copied ? "Copiada · Volver a copiar":"Copiar invitación",copied ? "checkmark":"doc.on.doc.fill"){
                    let pb=NSPasteboard.general
                    pb.clearContents()
                    pb.setData(Data(),forType:.init("org.nspasteboard.ConcealedType"))
                    copied=pb.setString(room.invitation,forType:.string)
                }
                if let v=DuoInvitation.parse(room.invitation) {
                    HStack {
                        Image(systemName:"timer")
                        Text("La invitación caduca en")
                        Text(Date(timeIntervalSince1970:Double(v.expires)),style:.timer).monospacedDigit()
                    }.foregroundStyle(dim)
                }
            } else {ProgressView().controlSize(.small).padding(18)}
            action("Cancelar","xmark",accent:nil){room.leave()}
        }
    }
    private func movie(_ value:DuoMovie)->some View {
        VStack(alignment:.leading,spacing:4){
            Text(verbatim:value.title).font(.system(size:17,weight:.bold)).lineLimit(2).help(value.title)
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
                action(room.paused ? "Reanudar juntos":"Pausar para ambos",room.paused ? "playpause.fill":"pause.fill"){room.togglePlayback()}
                icon("arrow.triangle.2.circlepath","Volver a sincronizar"){room.resync()}
            }
            Label(room.stalled ? "Tu vídeo está cargando":room.peerWaiting ? "Esperando al otro reproductor":room.paused ? "Pausa compartida":"En sincronía",systemImage:room.playingTogether ? "waveform":"hourglass")
                .font(.system(size:12,weight:.semibold)).foregroundStyle(jade)
        } else {
            HStack(spacing:16){
                Label("Tú",systemImage:room.meReady ? "checkmark.circle.fill":"circle").foregroundStyle(room.meReady ? jade:dim)
                Label(room.peerReady ? "Pareja lista":room.peerLoaded ? "Pareja en espera":"Falta abrir el vídeo",systemImage:room.peerReady ? "checkmark.circle.fill":"circle").foregroundStyle(room.peerReady ? sakura:dim)
            }.font(.system(size:12,weight:.semibold))
            let title=room.countdown>0 ? "Empieza en \(room.countdown) · Cancelar":room.meReady ? "Ya estoy listo · Cancelar":"Estoy listo"
            action(title,room.meReady ? "xmark":"checkmark",accent:room.meReady ? nil:jade){room.toggleReady()}
        }
    }
    private var session:some View {
        VStack(alignment:.leading,spacing:10){
            if room.advancing || room.ended {DuoNextWait(room:room)}
            else if let offer=room.offer {
                HStack(alignment:.top){
                    movie(offer)
                    if room.host {icon("xmark","Dejar de compartir este vídeo"){room.withdraw()}}
                }
                if room.matches {sharedControls;DuoNextSwitch(room:room)}
                else if room.wrongCut {detail("Las duraciones difieren más de tres segundos. Abre el mismo montaje para sincronizar.")}
                else if room.canOpen {
                    action("Abrir en este Mac","rectangle.on.rectangle"){room.openOffer()}
                } else {detail("Abre el mismo vídeo privado en este Mac. El título no se comparte.")}
            } else if room.host {
                if let current=room.current {
                    movie(current)
                    action("Compartir y pausar","person.2.fill"){room.propose()}
                    detail(current.shareable ? "Tu pareja recibirá la ficha y el episodio.":"Tu pareja tendrá que abrir el mismo vídeo. El título queda oculto.")
                } else {detail("Abre un vídeo en el reproductor de Neko y compártelo aquí cuando esté listo.")}
                Button(action:room.passTurn){
                    Label("Pasar el turno a mi pareja",systemImage:"arrow.left.arrow.right")
                        .foregroundStyle(jade).font(.system(size:12,weight:.semibold)).frame(minHeight:24)
                }.buttonStyle(.plain).help("Tu pareja podrá elegir el próximo vídeo")
            } else {detail("Tu pareja elige. Cuando proponga un vídeo podrás abrirlo aquí. Mientras tanto, envíale un saludo.")}
        }.padding(13).background(jade.opacity(0.07),in:RoundedRectangle(cornerRadius:15))
    }
    private var chat:some View {
        VStack(spacing:10){
            HStack(spacing:6){
                ForEach(DuoReaction.allCases,id:\.self){reaction in
                    DuoStickerButton(room:room,reaction:reaction)
                }
            }
            ScrollViewReader {reader in
                ScrollView {
                    LazyVStack(spacing:6){
                        ForEach(room.messages){note in
                            HStack {
                                if note.mine {Spacer(minLength:35)}
                                HStack(spacing:6){
                                    if let r=note.reaction {DuoArt(reaction:r).frame(width:27,height:27)}
                                    Text(verbatim:note.text).textSelection(.enabled)
                                    if let n=note.at {
                                        if room.canReturn(to:note) {
                                            Button {room.returnTo(note)} label:{
                                                Label(time(n),systemImage:"arrow.uturn.backward")
                                                    .font(.system(size:11,weight:.semibold)).monospacedDigit()
                                                    .foregroundStyle(jade).fixedSize().frame(minHeight:22).contentShape(Rectangle())
                                            }.buttonStyle(.plain).help("Volver juntos a este momento")
                                                .accessibilityLabel("Volver juntos a "+time(n))
                                        } else {Text(time(n)).font(.caption).monospacedDigit().foregroundStyle(dim)}
                                    }
                                }.padding(.horizontal,11).padding(.vertical,8)
                                    .background((note.mine ? jade:sakura).opacity(0.13),in:RoundedRectangle(cornerRadius:12))
                                    .accessibilityElement(children:.contain).accessibilityLabel(note.mine ? "Tú":"Tu pareja")
                                if !note.mine {Spacer(minLength:35)}
                            }.id(note.id)
                        }
                    }
                }.frame(height:132)
                .overlay {
                    if room.messages.isEmpty {Label("Solo ustedes pueden leer el chat",systemImage:"lock.fill").font(.callout).foregroundStyle(dim)}
                }
                .onChange(of:room.messages.last?.id,initial:true){_,id in
                    if let id {reader.scrollTo(id,anchor:.bottom)}
                }
            }
            HStack {
                TextField("Escribe a tu pareja",text:$draft).modifier(PanelInput(icon:"bubble.left",tint:jade)).onSubmit(sendMessage)
                    .onChange(of:draft){_,s in if s.unicodeScalars.count>240 {draft=String(s.unicodeScalars.prefix(240))}}
                icon("paperplane.fill","Enviar mensaje",sendMessage).disabled(draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
            }
            HStack {
                if room.active && !room.ended {
                    Button(action:room.takeBreak){Label("Ya vuelvo",systemImage:"cup.and.saucer.fill")}.help("Pausar para ambos y avisar a tu pareja")
                }
                Spacer()
                Button{confirmExit=true}label:{Label("Salir de la sala",systemImage:"rectangle.portrait.and.arrow.right").foregroundStyle(sakura)}
            }.buttonStyle(.plain).font(.system(size:12,weight:.semibold)).padding(.top,3)
        }.padding(.top,13)
    }
    private func sendMessage(){room.chat(draft);draft=""}
}

private final class DuoFloatingPanel:NSPanel {
    override var canBecomeKey:Bool {true}
    override var canBecomeMain:Bool {false}
    override func cancelOperation(_ sender:Any?) {orderOut(nil)}
}
@MainActor final class DuoWindow:ObservableObject {
    private(set) var panel:NSPanel?
    @Published private(set) var unread=false
    func alert(){
        if panel?.isVisible != true {unread=true}
    }
    func reset(){
        unread=false
        panel?.orderOut(nil)
        panel?.contentView=nil
        panel=nil
    }
    func show(_ room:DuoRoom,on screen:NSScreen?=nil) {
        unread=false
        if panel==nil {
            let p=DuoFloatingPanel(contentRect:NSRect(x:0,y:0,width:378,height:390),
                                   styleMask:[.borderless],backing:.buffered,defer:false)
            panel=p
            p.title="Ver juntos"
            p.backgroundColor = .clear
            p.isOpaque=false;p.isReleasedWhenClosed=false;p.hasShadow=true
            p.isMovableByWindowBackground=true
            p.level = .floating
            p.hidesOnDeactivate=true
            p.isRestorable=false
            p.sharingType = .none
            p.collectionBehavior=[.moveToActiveSpace,.fullScreenAuxiliary,.ignoresCycle]
            let root=DuoView(room:room,hide:{[weak p] in p?.orderOut(nil)})
                .fixedSize()
                .background(GeometryReader{g in
                    Color.clear.onChange(of:g.size,initial:true){[weak self] _,size in
                        DispatchQueue.main.async {self?.fit(size)}
                    }
                })
            let hosted=NSHostingView(rootView:root)
            hosted.sizingOptions=[.intrinsicContentSize,.preferredContentSize]
            p.contentView=hosted
            let area=(screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x:0,y:0,width:1000,height:700)
            p.setFrameTopLeftPoint(NSPoint(x:area.maxX-402,y:area.maxY-50))
            fit(hosted.fittingSize)
        }
        #if CHECKS
        panel?.setFrameOrigin(NSPoint(x:-11000,y:-11000))
        #else
        NSApp.activate(ignoringOtherApps:true)
        #endif
        panel?.makeKeyAndOrderFront(nil)
    }
    private func fit(_ size:CGSize){
        guard let p=panel,size.height>0,size.width>0 else{return}
        var frame=p.frame
        let height=ceil(size.height)
        frame.origin.y=frame.maxY-height
        frame.size=NSSize(width:378,height:height)
        #if !CHECKS
        if let area=p.screen?.visibleFrame {
            frame.origin.y=max(area.minY,min(frame.minY,area.maxY-height))
            frame.origin.x=max(area.minX,min(frame.minX,area.maxX-frame.width))
        }
        #endif
        if p.frame != frame {p.setFrame(frame,display:true)}
    }
}
