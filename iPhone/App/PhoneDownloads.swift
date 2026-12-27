import SwiftUI
import UniformTypeIdentifiers

struct PhoneDownloads:View {
    @ObservedObject var controller:OfflineController
    @ObservedObject var shelf:OfflineShelf
    @State private var revealing=false
    private var hasHidden:Bool {
        controller.proposal?.clip.hidden == true || shelf.clips.contains(where:{$0.hidden}) || shelf.jobs.contains(where:{$0.clip.hidden})
    }
    private func visible(_ clip:OfflineClip)->Bool { !clip.hidden || revealing }
    private func name(_ clip:OfflineClip)->String {visible(clip) ? clip.title:"Vídeo privado"}
    @State private var selecting=false
    @State private var enterLink=false
    @State private var url=""
    @State private var title=""
    @State private var removing:OfflineClip?
    var body:some View {
        NavigationStack {
            List {
                if hasHidden {
                    Toggle("Mostrar títulos privados",isOn:$revealing)
                }
                if let proposal=controller.proposal {
                    Section("Guardar en este iPhone") {
                        Text(name(proposal.clip)).bold()
                        if visible(proposal.clip), let host=proposal.url.host {Text(host).font(.footnote).foregroundStyle(.secondary)}
                        Button("Descargar vídeo") {controller.download()}
                        Button("Cancelar",role:.cancel) {controller.dismissProposal()}
                    }
                }
                if !shelf.notice.isEmpty {
                    Section {Text(shelf.notice).font(.callout)}
                }
                if !shelf.jobs.isEmpty {
                    Section("Transferencias") {
                        ForEach(shelf.jobs) {job in
                            VStack(alignment:.leading,spacing:10) {
                                Text(name(job.clip)).bold()
                                ProgressView(value:job.progress)
                                if job.held {Text("Esperando a que mejore la conexión").font(.caption)}
                                if case .failed(let reason)=job.state {Text(reason).font(.caption)}
                                HStack {
                                    Text(size(job.bytes)).font(.caption).foregroundStyle(.secondary)
                                    Spacer()
                                    switch job.state {
                                    case .failed: Button("Reintentar"){shelf.resume(job.id)}
                                    case .paused: Button("Reanudar"){shelf.resume(job.id)}
                                    default: if !job.url.isFileURL {Button("Pausar"){shelf.pause(job.id)}}
                                    }
                                    Button("Cancelar",role:.destructive){shelf.cancel(job.id)}
                                }.buttonStyle(.borderless).frame(minHeight:42)
                            }
                        }
                    }
                }
                Section {
                    if shelf.clips.isEmpty && shelf.jobs.isEmpty && controller.proposal == nil {
                        VStack(alignment:.leading,spacing:10) {
                            Image(systemName:"square.and.arrow.down.on.square.fill").font(.largeTitle).foregroundStyle(Color.neko)
                            Text("Para ver sin conexión").font(.title3.bold())
                            Text("Guarda un vídeo compatible desde el reproductor o importa tus archivos MP4, M4V y MOV.").foregroundStyle(.secondary)
                        }.padding(.vertical,10)
                    }
                    ForEach(shelf.clips) {clip in
                        HStack(spacing:12) {
                            Button {controller.play(clip.id)} label:{
                                HStack(spacing:14) {
                                    Image(systemName:clip.complete ? "arrow.counterclockwise.circle.fill":"play.circle.fill")
                                        .font(.title).foregroundStyle(Color.neko)
                                    VStack(alignment:.leading,spacing:5) {
                                        Text(name(clip)).font(.headline).lineLimit(2)
                                        Text([visible(clip) ? clip.label : "",size(clip.bytes)].filter{!$0.isEmpty}.joined(separator:" · "))
                                            .font(.caption).foregroundStyle(.secondary)
                                        if clip.duration>0 && clip.seconds>0 {ProgressView(value:min(1,clip.seconds/clip.duration))}
                                    }
                                    Spacer()
                                }.frame(minHeight:48).contentShape(Rectangle())
                            }.buttonStyle(.plain).accessibilityHint("Reproducir en Neko")
                            Menu {
                                Button("Ver desde el principio",systemImage:"gobackward"){controller.play(clip.id,restart:true)}
                                ShareLink(item:shelf.file(clip)) {Label("Compartir copia",systemImage:"square.and.arrow.up")}
                                Button("Eliminar del iPhone",systemImage:"trash",role:.destructive){removing=clip}.disabled(shelf.current==clip.id)
                            } label:{Image(systemName:"ellipsis.circle").frame(width:44,height:44)}
                                .accessibilityLabel("Opciones de \(name(clip))")
                        }
                    }
                } header:{
                    HStack {Text(controller.name);Spacer();Text(size(shelf.used))}
                }
                Section {
                    Button {selecting=true} label:{Label("Importar de Archivos",systemImage:"folder")}
                    Button {enterLink=true} label:{Label("Añadir enlace directo",systemImage:"link")}
                    Toggle("Preferir la copia descargada",isOn:Binding(get:{shelf.preferLocal},set:shelf.setPreference))
                } footer:{Text("Las descargas se guardan en el perfil activo. Mantén la app abierta mientras se transfieren.")}
            }
            .scrollContentBackground(.hidden).background(Color("Ink"))
            .onReceive(NotificationCenter.default.publisher(for:UIApplication.didEnterBackgroundNotification)) { _ in revealing=false }
            .navigationTitle("Descargas")
            .toolbar {ToolbarItem(placement:.confirmationAction) {Button("Listo"){controller.hide()}}}
            .fileImporter(isPresented:$selecting,allowedContentTypes:[.mpeg4Movie,.quickTimeMovie,UTType(filenameExtension:"m4v") ?? .mpeg4Movie],allowsMultipleSelection:true) {result in
                guard controller.shelf === shelf else {return}
                do {
                    for selected in try result.get() {
                        if let clip=OfflineClip.own(selected) {shelf.enqueue(clip,url:selected)}
                        else {shelf.notice="El formato del archivo no es compatible."}
                    }
                } catch {shelf.notice="No se pudo abrir la selección."}
            }
            .alert("Añadir vídeo",isPresented:$enterLink) {
                TextField("https://…",text:$url).textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                TextField("Título opcional",text:$title)
                Button("Cancelar",role:.cancel){url="";title=""}
                Button("Guardar"){if controller.add(url,title:title){url="";title=""}}.disabled(url.isEmpty)
            } message: { Text("Usa un enlace HTTPS directo a un archivo que puedas guardar.") }
            .alert("¿Eliminar la copia?",isPresented:Binding(get:{removing != nil},set:{if !$0 {removing=nil}}),presenting:removing) {clip in
                Button("Cancelar",role:.cancel){}
                Button("Eliminar",role:.destructive){shelf.remove(clip.id)}
            } message:{clip in Text(name(clip))}
        }
    }
    private func size(_ bytes:Int64) -> String {ByteCountFormatter.string(fromByteCount:bytes,countStyle:.file)}
}
