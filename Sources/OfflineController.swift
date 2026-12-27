import SwiftUI
import WebKit
import UniformTypeIdentifiers

#if os(macOS)
private final class DownloadsPanel:NSPanel {
    override var canBecomeKey:Bool {true}
    override var canBecomeMain:Bool {false}
    var cancel:(()->Void)?
    override func cancelOperation(_ sender:Any?) {cancel?()}
}

#endif

@MainActor final class OfflineController:ObservableObject {
    struct Proposal {
        let clip:OfflineClip
        let url:URL
    }
    private let root:URL
    private var shelves=[String:OfflineShelf]()
    private var playbackBusy=false,limitedNetwork=false
    private func updatePriority(){
        for store in shelves.values {store.prioritizePlayback(playbackBusy || limitedNetwork)}
    }
    private weak var browser:Browser?
#if os(macOS)
    private(set) var panel:NSPanel?
#else
    @Published var showing = false
#endif
    private(set) var shelf:OfflineShelf?
    private var lease=""
    @Published private(set) var panelSession=UUID()
    @Published private(set) var proposal:Proposal?
    @Published private(set) var saving=false
    @Published private(set) var error=""
    @Published private(set) var name=""
    init(root:URL?=nil){
        if let root {self.root=root;return}
        #if CHECKS
        self.root=FileManager.default.temporaryDirectory.appendingPathComponent("neko-check-"+UUID().uuidString)
        #else
        self.root=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0]
            .appendingPathComponent("Neko/Descargas",isDirectory:true)
        #endif
    }
    func attach(_ b:Browser){
        browser=b
        b.onOffline={ [weak self] event,data in self?.receive(event,data) }
        if b.ready {receive("sync",nil)}
    }
    private func select(_ id:String){
        if shelf?.profile==id {return}
        hide()
        #if os(macOS)
        panel?.contentView=nil;panel=nil
        #endif
        shelf?.stopPlaying()
        shelf=nil;lease="";proposal=nil;error=""
        do {
            let store=try shelves[id] ?? OfflineShelf(root:root,profile:id)
            store.onChange={ [weak self,weak store] in
                if self?.shelf===store {self?.sync()}
            }
            shelf=store
            shelves[id]=store
            store.prioritizePlayback(playbackBusy || limitedNetwork)
        } catch {
            self.error="No se pudo abrir Descargas. Revisa la carpeta y el espacio libre."
        }
    }
    private func sync(){
        guard let b=browser,let shelf,b.libraryProfile==shelf.profile else{return}
        name=b.libraryName
        b.offlineEvent(["kind":"index","items":shelf.clips.map(\.index),"prefer":shelf.preferLocal,"hasProgress":shelf.clips.contains{$0.seconds>0}])
    }
    private func receive(_ event:String,_ data:Any?){
        guard let b=browser else{return}
        if event=="deleted" {
            guard let id=data as? String,id != b.libraryProfile,id != "main",OfflineShelf.validProfile(id) else{return}
            shelves.removeValue(forKey:id)?.shutdown()
            let folder=root.appendingPathComponent(id,isDirectory:true)
            if FileManager.default.fileExists(atPath:folder.path) {
                do {try FileManager.default.trashItem(at:folder,resultingItemURL:nil)}
                catch {shelf?.notice="No se pudieron mover a la papelera las copias del perfil eliminado."}
            }
            return
        }
        if event=="networkLimit" {
            limitedNetwork=data as? Bool == true
            updatePriority()
            return
        }
        if event=="playbackBusy" {
            let busy=data as? Bool == true
            if busy != playbackBusy {playbackBusy=busy;updatePriority()}
            return
        }
        if event=="stopped" {
            playbackBusy=false
            updatePriority()
            shelf?.stopPlaying()
            lease=""
            proposal=nil
            return
        }
        select(b.libraryProfile)
        if event=="switch" {return}
        if event=="sync" {sync();return}
        guard let shelf else{
            #if os(iOS)
            if event=="downloads" || event=="download" {showing=true}
            #elseif !CHECKS
            if event=="downloads" || event=="download" {
                let alert=NSAlert()
                alert.messageText="Descargas no disponibles";alert.informativeText=error
                alert.runModal()
            }
            #endif
            return
        }
        let d=data as? [String:Any] ?? [:]
        switch event {
        case "clearProgress":shelf.clearProgress()
        case "downloads":
            if b.activeChannel != nil {shelf.notice="Para este canal puedes usar las opciones de descarga de su aplicación oficial."}
            show()
        case "automaticDownload":
            guard d["reason"] as? String=="direct",d["hidden"] as? Bool==false,
                  let raw=d["url"] as? String,raw.utf8.count<=8192,
                  let url=URL(string:raw,encodingInvalidCharacters:false),OfflineTransfer.allowed(url),
                  let clip=OfflineClip.create(d,url:url),clip.source != "local",!shelf.contains(clip) else{return}
            shelf.enqueue(clip,url:url,automatic:true)
        case "download":
            proposal=nil;shelf.notice=""
            switch d["reason"] as? String {
            case "library":break
            case "direct":
                if let value=d["url"] as? String,value.utf8.count<=8192,
                   let url=URL(string:value,encodingInvalidCharacters:false),OfflineTransfer.allowed(url),
                   let clip=OfflineClip.create(d,url:url),clip.source != "local" {
                    if shelf.contains(clip) {shelf.notice="Este vídeo ya está en Descargas."}
                    else {proposal=Proposal(clip:clip,url:url)}
                } else {shelf.notice="Esta fuente no ofrece un enlace directo compatible."}
            case "protected":shelf.notice="Este vídeo tiene restricciones de descarga. Consulta las opciones de su proveedor."
            case "waiting":shelf.notice="Espera a que se reproduzca el vídeo y vuelve a intentarlo."
            default:shelf.notice="Esta copia no ofrece un archivo descargable compatible. Puedes importar un archivo propio."
            }
            show()
        case "localPlay":
            if let id=UUID(uuidString:d["id"] as? String ?? "") {play(id,restart:d["restart"] as? Bool == true)}
        case "localProgress":
            if !lease.isEmpty,d["lease"] as? String==lease,let id=UUID(uuidString:d["id"] as? String ?? ""),
               let seconds=d["seconds"] as? Double {shelf.remember(id,seconds:seconds)}
        case "localClosed":
            if !lease.isEmpty,data as? String==lease {
                shelf.stopPlaying();b.offline.revoke();lease=""
            }
        default:break
        }
    }
    func show(){
        guard let b=browser,let shelf,b.ready else{return}
        name=b.libraryName
#if os(macOS)
        if panel==nil {
            let p=DownloadsPanel(contentRect:NSRect(x:0,y:0,width:596,height:550),styleMask:[.borderless,.resizable],backing:.buffered,defer:false)
            p.cancel={ [weak self] in self?.hide() }
            p.isReleasedWhenClosed=false;p.isRestorable=false;p.title="Descargas de Neko"
            p.level = .floating;p.isOpaque=false;p.backgroundColor = .clear;p.hasShadow=true
            p.isMovableByWindowBackground=true;p.hidesOnDeactivate=true
            p.collectionBehavior=[.moveToActiveSpace,.fullScreenAuxiliary,.ignoresCycle]
            let view=NSHostingView(rootView:OfflineView(controller:self,shelf:shelf))
            view.sizingOptions=[]
            p.contentView=view
            p.minSize=NSSize(width:530,height:450)
            p.maxSize=NSSize(width:860,height:940)
            panel=p
        }
        guard let p=panel else{return}
        if !p.isVisible {
            panelSession=UUID()
            let screen=b.presenting ? NSScreen.screens.first{$0 != b.view.window?.screen}:b.view.window?.screen
            if let rect=(screen ?? NSScreen.main)?.visibleFrame {
                p.setContentSize(NSSize(width:596,height:min(612,max(450,rect.height-38))))
                p.setFrameOrigin(NSPoint(x:rect.midX-p.frame.width/2,y:rect.midY-p.frame.height/2))
            }
        }
        #if CHECKS
        p.setFrameOrigin(NSPoint(x:-13000,y:-13000))
        #else
        NSApp.activate(ignoringOtherApps:true)
        #endif
        p.makeKeyAndOrderFront(nil)
#else
        showing=true
#endif
    }
    func hide(){
        panelSession=UUID()
        proposal=nil
#if os(macOS)
        panel?.orderOut(nil)
#else
        showing=false
#endif
    }
    func dismissProposal(){proposal=nil}
    func download(){
        guard let proposal else{return}
        self.proposal=nil
        shelf?.enqueue(proposal.clip,url:proposal.url)
    }
    func add(_ raw:String,title:String)->Bool {
        let input=raw.trimmingCharacters(in:.whitespacesAndNewlines)
        guard input.utf8.count<=8192,let url=URL(string:input,encodingInvalidCharacters:false),
              url.scheme=="https",OfflineTransfer.allowed(url),let clip=OfflineClip.own(url,title:title) else{
            shelf?.notice="Usa una dirección HTTPS directa a un archivo de vídeo."
            return false
        }
        shelf?.enqueue(clip,url:url)
        return true
    }
    func play(_ id:UUID,restart:Bool=false){
        guard let b=browser,b.ready,let shelf,shelf.profile==b.libraryProfile,let (clip,file)=shelf.available(id) else{show();return}
        if let channel=b.activeChannel {b.closeChannel(channel)}
        if shelf.current==id && !restart && !lease.isEmpty {hide();return}
        shelf.stopPlaying()
        guard let url=b.offline.grant(file) else{
            shelf.notice="No se puede abrir esta copia. Comprueba el archivo."
            show()
            return
        }
        lease=UUID().uuidString
        shelf.current=id
        sync()
        b.offlineEvent(["kind":"play","url":url.absoluteString,"item":clip.record,"lease":lease,"restart":restart])
        hide()
        #if !CHECKS && os(macOS)
        if let w=b.view.window,!b.presenting {
            if w.isMiniaturized {w.deminiaturize(nil)}
            w.makeKeyAndOrderFront(nil)
        }
        #endif
    }
    #if os(macOS)
    func chooseFiles(){
        guard let shelf,let panel else{return}
        let dialog=NSOpenPanel()
        dialog.title="Importar vídeos a este perfil"
        dialog.allowedContentTypes=[.mpeg4Movie,.quickTimeMovie,UTType(filenameExtension:"m4v") ?? .mpeg4Movie]
        dialog.canChooseDirectories=false;dialog.allowsMultipleSelection=true
        dialog.beginSheetModal(for:panel){[weak self] response in
            guard response == .OK,self?.shelf===shelf else{return}
            for url in dialog.urls {
                if let clip=OfflineClip.own(url){shelf.enqueue(clip,url:url)}
            }
        }
    }
    nonisolated static func exportFile(_ url:URL,to dest:URL) async throws {
        let granted=dest.startAccessingSecurityScopedResource()
        defer {if granted {dest.stopAccessingSecurityScopedResource()}}
        let fm=FileManager.default
        let temp=dest.deletingLastPathComponent().appendingPathComponent(".neko-export-"+UUID().uuidString)
        defer{try? fm.removeItem(at:temp)}
        try fm.copyItem(at:url,to:temp)
        if fm.fileExists(atPath:dest.path) {_=try fm.replaceItemAt(dest,withItemAt:temp)}
        else {try fm.moveItem(at:temp,to:dest)}
    }
    func export(_ id:UUID){
        guard !saving,let shelf,let (clip,url)=shelf.available(id),let panel else{return}
        let dialog=NSSavePanel()
        dialog.title="Guardar una copia"
        dialog.allowedContentTypes=[UTType(filenameExtension:clip.ext) ?? .mpeg4Movie]
        let suggested=clip.hidden ? "Mi vídeo":[clip.title,clip.label].filter{!$0.isEmpty}.joined(separator:" · ")
        dialog.nameFieldStringValue=String(suggested.prefix(78)).replacingOccurrences(of:"/",with:"-").replacingOccurrences(of:":",with:"-")+"."+clip.ext
        dialog.beginSheetModal(for:panel){[weak self] response in
            guard let self,response == .OK,self.shelf===shelf,let dest=dialog.url else{return}
            guard !dest.resolvingSymlinksInPath().path.hasPrefix(self.root.resolvingSymlinksInPath().path+"/") else {
                shelf.notice="Elige una carpeta fuera de la biblioteca de Neko.";return
            }
            self.saving=true
            Task {
                defer{self.saving=false}
                do {try await Self.exportFile(url,to:dest);shelf.notice="Copia guardada en la carpeta elegida."}
                catch {shelf.notice="No se pudo guardar la copia. Comprueba los permisos y el espacio disponible."}
            }
        }
    }
    func remove(_ id:UUID){
        guard let panel,let shelf,shelf.current != id else{return}
        let prompt=NSAlert()
        prompt.messageText="¿Eliminar la descarga?"
        prompt.informativeText="Se borrará la copia de este perfil. Se conservan el archivo original, las copias exportadas y el historial."
        prompt.addButton(withTitle:"Conservar")
        prompt.addButton(withTitle:"Eliminar descarga")
        prompt.beginSheetModal(for:panel){[weak self] answer in
            if answer == .alertSecondButtonReturn,self?.shelf===shelf {shelf.remove(id)}
        }
    }
    #endif
    func shutdown(){
        hide()
        #if os(macOS)
        panel?.contentView=nil;panel=nil
        #endif
        for s in shelves.values {s.shutdown()}
        shelves.removeAll();shelf=nil
        browser?.offline.revoke()
    }
}
