import SwiftUI

private let ink=Color(red:0.073,green:0.073,blue:0.096)
private let mist=Color(red:0.76,green:0.76,blue:0.81)
private let mango=Color(red:1,green:0.56,blue:0.39)
private let mint=Color(red:0.38,green:0.92,blue:0.81)

private struct SaveButton:ButtonStyle {
    var fill:Color?
    @State private var hover=false
    @Environment(\.isEnabled) var enabled
    @Environment(\.accessibilityReduceMotion) var reduced
    func makeBody(configuration:Configuration)->some View {
        configuration.label.font(.system(size:13,weight:.semibold))
            .foregroundStyle(fill==nil ? Color.white:ink)
            .frame(minWidth:34,minHeight:34)
            .background(fill ?? .white.opacity(hover ? 0.14:0.065),in:RoundedRectangle(cornerRadius:10))
            .contentShape(Rectangle())
            .brightness(hover && fill != nil ? 0.08:0)
            .opacity(enabled ? 1:0.42)
            .scaleEffect(configuration.isPressed && !reduced ? 0.95:1)
            .animation(reduced ? nil:.easeOut(duration:0.14),value:configuration.isPressed)
            .onHover{hover=$0}
    }
}
private func iconButton(_ symbol:String,_ title:String,_ fill:Color?=nil,action:@escaping ()->Void)->some View {
    Button(action:action){Image(systemName:symbol)}
        .buttonStyle(SaveButton(fill:fill)).accessibilityLabel(title).help(title)
}
private func saveAction(_ title:String,_ symbol:String,_ fill:Color?=nil,action:@escaping ()->Void)->some View {
    Button(action:action){Label(title,systemImage:symbol).padding(.horizontal,12).fixedSize()}
        .buttonStyle(SaveButton(fill:fill))
}
private func weight(_ size:Int64)->String {
    ByteCountFormatter.string(fromByteCount:size,countStyle:.file)
}
private func timecode(_ seconds:Double)->String {
    let n=Int(min(3600000,max(0,seconds.rounded())))
    return n>=3600 ? String(format:"%d:%02d:%02d",n/3600,n/60%60,n%60):String(format:"%d:%02d",n/60,n%60)
}

@MainActor struct OfflineView:View {
    @ObservedObject var controller:OfflineController
    @ObservedObject var shelf:OfflineShelf
    @State private var showNames=false
    @State private var adding=false
    @State private var search=""
    @State private var address=""
    @State private var title=""
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var hasPrivate:Bool {
        shelf.clips.contains{$0.hidden} || shelf.jobs.contains{$0.clip.hidden} || controller.proposal?.clip.hidden==true
    }
    private func name(_ c:OfflineClip)->String {c.hidden && !showNames ? "Vídeo privado":c.title}
    private func label(_ c:OfflineClip)->String {
        if c.hidden && !showNames {return ""}
        if !c.label.isEmpty {return c.label}
        switch c.presentation {
        case "film":return "Película"
        case "series":return "Episodio "+c.number
        case "parts":return "Parte "+c.number
        default:return "Especial"
        }
    }
    private func resetForm(){adding=false;address="";title=""}
    private var header:some View {
        HStack(spacing:13){
            ZStack {
                Image(systemName:"tray.fill").font(.system(size:36,weight:.bold)).foregroundStyle(mango).offset(y:5)
                Image(nsImage:NekoMark.menu).renderingMode(.template).foregroundStyle(.white).offset(y:-9)
                Image(systemName:"arrow.down.circle.fill").font(.system(size:17,weight:.heavy))
                    .foregroundStyle(ink,mint).background(ink,in:Circle()).offset(x:18,y:11)
            }.frame(width:49,height:48).rotationEffect(.degrees(-8)).accessibilityHidden(true)
            VStack(alignment:.leading,spacing:3){
                Text("Descargas").font(.system(size:25,weight:.heavy,design:.rounded))
                Text(controller.name).lineLimit(1).foregroundStyle(mist)
            }
            Spacer()
            if hasPrivate {
                iconButton(showNames ? "eye.slash":"eye",showNames ? "Ocultar títulos privados":"Mostrar títulos privados"){showNames.toggle()}
            }
            iconButton("folder","Abrir carpeta de este perfil en Finder"){NSWorkspace.shared.open(shelf.directory)}
            iconButton("xmark","Cerrar descargas"){controller.hide()}
        }.padding(.horizontal,20).padding(.vertical,16)
        .background(LinearGradient(colors:[mango.opacity(0.11),.clear],startPoint:.topLeading,endPoint:.trailing))
    }
    private var linkForm:some View {
        VStack(alignment:.leading,spacing:10){
            Text("Archivo de vídeo por HTTPS").font(.headline)
            SecureField("Pega el enlace directo",text:$address).modifier(PanelInput(icon:"link",tint:mint))
            TextField("Nombre en tu biblioteca (opcional)",text:$title).modifier(PanelInput(icon:"textformat",tint:mint))
            HStack {
                Text("Solo enlaces públicos que tengas permiso para guardar.").font(.callout).foregroundStyle(mist).fixedSize(horizontal:false,vertical:true)
                Spacer()
                saveAction("Añadir","arrow.down.to.line",mint){
                    if controller.add(address,title:title) {resetForm();search=""}
                }.disabled(address.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty)
            }
        }
    }
    private func proposal(_ p:OfflineController.Proposal)->some View {
        VStack(alignment:.leading,spacing:10){
            Label("Guardar sin conexión",systemImage:"arrow.down.to.line").font(.headline).foregroundStyle(mint)
            Text(name(p.clip)).font(.system(size:19,weight:.bold)).lineLimit(2)
            Text([label(p.clip),p.clip.height>0 ? "\(p.clip.height)p":"",p.clip.hidden && !showNames ? "":p.url.host ?? ""].filter{!$0.isEmpty}.joined(separator:"  ·  "))
                .lineLimit(1).foregroundStyle(mist)
            Text("Guarda solo vídeos autorizados. Deja Neko abierta hasta que termine.").font(.callout).foregroundStyle(mist).fixedSize(horizontal:false,vertical:true)
            HStack {
                saveAction("Descargar","arrow.down.circle.fill",mint){controller.download()}
                saveAction("Cancelar","xmark"){controller.dismissProposal()}
            }
        }.frame(maxWidth:.infinity,alignment:.leading).padding(16)
        .background(mint.opacity(0.09),in:RoundedRectangle(cornerRadius:15))
        .overlay(RoundedRectangle(cornerRadius:15).stroke(mint.opacity(0.4)))
    }
    private func bar(_ value:Double,color:Color)->some View {
        GeometryReader { box in
            Capsule().fill(.white.opacity(0.12))
                .overlay(alignment:.leading){
                    Capsule().fill(color).frame(width:box.size.width*min(1,max(0,value)))
                }
        }.frame(height:5)
            .accessibilityElement().accessibilityLabel("Progreso").accessibilityValue("\(Int(value*100)) %")
    }
    private func jobRow(_ job:OfflineJob)->some View {
        HStack(spacing:10){
            VStack(alignment:.leading,spacing:7){
                Text([name(job.clip),label(job.clip)].filter{!$0.isEmpty}.joined(separator:"  ·  ")).font(.headline).lineLimit(2)
                Group {
                    switch job.state {
                    case .queued:Text("En cola")
                    case .failed(let message):Text(message).foregroundStyle(mango).fixedSize(horizontal:false,vertical:true)
                    case .paused,.loading:
                        let state=job.held ? "Esperando a que mejore la conexión":job.state == .paused ? "En pausa":job.url.isFileURL ? "Importando":"Descargando"
                        let details=job.size.map{ "  ·  \(weight(job.bytes)) de \(weight($0))" } ?? ""
                        Text(state+details).monospacedDigit()
                        if let fraction=job.progress {bar(fraction,color:job.state == .paused ? mango:mint)}
                        else if job.state == .loading {ProgressView().progressViewStyle(.linear).tint(mint).controlSize(.small)}
                    }
                }.foregroundStyle(mist).font(.callout)
            }
            Spacer()
            switch job.state {
            case .paused:iconButton("arrow.down.to.line","Reanudar",mint){shelf.resume(job.id)}
            case .failed:iconButton("arrow.clockwise","Reintentar"){shelf.resume(job.id)}
            default:if !job.url.isFileURL {iconButton("pause.fill","Pausar"){shelf.pause(job.id)}}
            }
            iconButton("xmark","Cancelar y retirar de la cola"){shelf.cancel(job.id)}
        }.padding(.vertical,6)
    }
    private func clipRow(_ clip:OfflineClip)->some View {
        let playing=shelf.current==clip.id
        let prompt=playing ? "Volver al vídeo":clip.complete ? "Volver a ver":clip.seconds>0 ? "Reanudar":"Reproducir"
        let info=[label(clip),clip.height>0 ? "\(clip.height)p":nil,timecode(clip.duration),weight(clip.bytes)].compactMap{$0}.filter{!$0.isEmpty}.joined(separator:"  ·  ")
        return HStack(spacing:10){
            iconButton(playing ? "waveform":clip.complete ? "arrow.counterclockwise":"play.fill",prompt,playing ? mango:mint){controller.play(clip.id)}
            VStack(alignment:.leading,spacing:5){
                Text(name(clip)).font(.system(size:15,weight:.bold)).lineLimit(2)
                Text(info).font(.callout).foregroundStyle(mist).lineLimit(2).monospacedDigit()
                if clip.complete {
                    Label("Visto",systemImage:"checkmark.circle.fill").font(.caption).foregroundStyle(mint)
                } else if clip.seconds>0 {
                    HStack {
                        bar(clip.seconds/clip.duration,color:mango)
                        Text(timecode(clip.seconds)).monospacedDigit().font(.caption).foregroundStyle(mango)
                    }
                }
            }.frame(maxWidth:.infinity,alignment:.leading)
            if clip.remaining>0 {iconButton("backward.end.fill","Desde el principio"){controller.play(clip.id,restart:true)}}
            iconButton("square.and.arrow.up","Guardar como…"){controller.export(clip.id)}.disabled(controller.saving)
            iconButton("trash",playing ? "Cierra el vídeo para eliminarlo":"Eliminar descarga"){controller.remove(clip.id)}.disabled(playing)
        }.padding(.vertical,7).accessibilityElement(children:.contain)
    }
    private var library:some View {
        let filtered=shelf.clips.filter{search.isEmpty || (name($0)+" "+label($0)).localizedStandardContains(search)}
        return VStack(alignment:.leading,spacing:6){
            HStack {
                Text("Disponibles · \(shelf.clips.count)").font(.headline)
                Spacer()
                if shelf.clips.count>1 || !search.isEmpty {
                    TextField("Buscar en descargas",text:$search)
                        .modifier(PanelInput(icon:"magnifyingglass",tint:mint)).frame(maxWidth:230)
                    if !search.isEmpty {iconButton("xmark","Borrar búsqueda"){search=""}}
                }
            }
            if filtered.isEmpty {Text("No hay coincidencias en este perfil.").foregroundStyle(mist).padding(.top,10)}
            LazyVStack(spacing:0) {
                ForEach(filtered){item in
                    clipRow(item)
                    Divider()
                }
            }
        }
    }
    private var empty:some View {
        VStack(spacing:11){
            Image(systemName:"film.stack").font(.system(size:40,weight:.medium)).foregroundStyle(mango)
                .rotationEffect(.degrees(-9)).padding(.bottom,5).accessibilityHidden(true)
            Text("Tu próxima sesión sin conexión").font(.system(size:18,weight:.bold,design:.rounded))
            Text("En los ajustes del reproductor elige «Descargar para ver sin conexión» o importa tus propios vídeos.")
                .lineSpacing(2).foregroundStyle(mist).frame(maxWidth:335).multilineTextAlignment(.center).fixedSize(horizontal:false,vertical:true)
            Text("MP4   ·   M4V   ·   MOV").font(.system(size:11,weight:.bold,design:.monospaced)).foregroundStyle(mint)
        }.padding(.vertical,24).frame(maxWidth:.infinity)
    }
    private var bodyContent:some View {
        ScrollViewReader{scroll in
            ScrollView{
                VStack(alignment:.leading,spacing:16){
                    HStack(spacing:10){
                        saveAction("Importar","plus.rectangle.on.folder",mango){controller.chooseFiles()}
                        saveAction(adding ? "Cancelar":"Desde enlace",adding ? "xmark":"link"){
                            if adding {resetForm()} else {controller.dismissProposal();adding=true;shelf.notice=""}
                        }
                        Spacer()
                        if controller.saving {ProgressView().controlSize(.small);Text("Guardando…").foregroundStyle(mist)}
                    }.id("top")
                    if let p=controller.proposal {proposal(p)}
                    if adding {linkForm}
                    if !shelf.notice.isEmpty {
                        HStack {
                            Text(shelf.notice).fixedSize(horizontal:false,vertical:true)
                            Spacer()
                            iconButton("xmark","Descartar aviso"){shelf.notice=""}
                        }.padding(10).background(mango.opacity(0.11),in:RoundedRectangle(cornerRadius:12))
                    }
                    if !shelf.jobs.isEmpty {
                        VStack(alignment:.leading,spacing:7){
                            let active=shelf.jobs.contains{if case .failed=$0.state {return false};return true}
                            Text((active ? "Cola":"Pendientes de revisión")+" · \(shelf.jobs.count)").font(.headline).foregroundStyle(active ? mint:mango)
                            ForEach(shelf.jobs){job in jobRow(job)}
                            if active {Text("Mantén Neko abierta hasta terminar.").font(.callout).foregroundStyle(mist)}
                        }
                    }
                    if !shelf.clips.isEmpty {library}
                    else if !adding && controller.proposal==nil && shelf.jobs.isEmpty {empty}
                }.padding(22)
            }
            .onChange(of:controller.proposal?.clip.id){_,id in if id != nil {resetForm();search="";scroll.scrollTo("top",anchor:.top)}}
            .onChange(of:shelf.notice){_,s in if !s.isEmpty {scroll.scrollTo("top",anchor:.top)}}
        }
    }
    var body:some View {
        VStack(spacing:0){
            header
            Divider()
            bodyContent
            Divider()
            HStack(spacing:14){
                VStack(alignment:.leading,spacing:4){
                    Label(weight(shelf.used)+" en Neko",systemImage:"internaldrive").font(.headline)
                    if let n=shelf.space {Text(weight(n)+" libres en el Mac").foregroundStyle(mist).font(.callout)}
                }
                Spacer()
                Toggle("Preferir copias locales",isOn:Binding(get:{shelf.preferLocal},set:{shelf.setPreference($0)}))
                    .toggleStyle(.switch).tint(mint).foregroundStyle(.white).help("Al reproducir desde el catálogo usa la descarga del mismo episodio y edición, incluso con conexión.")
            }.padding(.horizontal,22).padding(.vertical,16).background(.white.opacity(0.025))
        }
        .font(.system(size:13)).foregroundStyle(.white)
        .background(ink).clipShape(RoundedRectangle(cornerRadius:21))
        .overlay(RoundedRectangle(cornerRadius:21).strokeBorder(.white.opacity(0.15)))
        .preferredColorScheme(.dark)
        .animation(reduced ? nil:.easeInOut(duration:0.16),value:adding)
        .onExitCommand {if adding {resetForm()} else {controller.hide()}}
        .onChange(of:controller.panelSession){_,_ in showNames=false;search="";resetForm()}
    }
}
