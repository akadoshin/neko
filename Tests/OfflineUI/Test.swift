import SwiftUI
import WebKit

#if !CHECKS
#error("El banco requiere un contenedor de prueba y un servidor local")
#endif

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}

private struct Failure: Error,CustomStringConvertible {
    let description:String
    init(_ name:String){description=name}
}

@main @MainActor private struct Test {
    static var passed=0
    static func check(_ value:Bool,_ name:String) throws {
        guard value else{throw Failure(name)}
        passed+=1
        print("OK",name)
    }
    static func delay(_ ms:Int=250) async throws {try await Task.sleep(for:.milliseconds(ms))}
    static func wait(_ name:String,_ ready:()->Bool) async throws {
        for _ in 0..<240 {
            if ready(){break}
            try await delay(50)
        }
        try check(ready(),name)
    }

    static func run() async throws {
        let area=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let port=CommandLine.arguments[2]
        let root=area.appendingPathComponent("library",isDirectory:true)
        let fm=FileManager.default
        let video=area.appendingPathComponent("video.mp4")
        let b=Browser(),downloads=OfflineController(root:root)
        let frame=NSRect(x:-12000,y:-12000,width:950,height:610)
        let window=NSWindow(contentRect:frame,styleMask:[.titled,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        window.contentView=b.view
        downloads.attach(b)
        defer {
            downloads.shutdown()
            window.orderOut(nil)
            let suite="local.neko.tests2."+String(ProcessInfo.processInfo.processIdentifier)
            UserDefaults(suiteName:suite)?.removePersistentDomain(forName:suite)
        }
        func serverLog() throws -> String {
            try String(contentsOf:area.appendingPathComponent("requests"),encoding:.utf8)
        }
        func send(_ action:String,_ value:Any) async throws {
            _=try await b.view.callAsyncJavaScript("send(action,value)",arguments:["action":action,"value":value],in:nil,contentWorld:b.world)
            try await delay(90)
        }
        func js(_ body:String) async throws -> Any? {
            try await b.view.callAsyncJavaScript("return "+body,arguments:[:],in:nil,contentWorld:b.world)
        }
        func packet(_ kind:String) async throws -> [String:Any] {
            for _ in 0..<12 {
                if let result=try await js("packets.filter(item=>item.kind==='\(kind)').at(-1)") as? [String:Any] {return result}
                try await delay(80)
            }
            throw Failure("Sin mensaje de tipo \(kind)")
        }
        func capture(_ label:String,width:Int?=nil,height:Int?=nil) async throws {
            guard let panel=downloads.panel,let view=panel.contentView else{throw Failure("Panel ausente en "+label)}
            if let width,let height {panel.setContentSize(NSSize(width:width,height:height))}
            try await delay(360)
            let size=view.frame.size
            print("Panel",label,size)
            try check(panel.isVisible && size.width>=panel.minSize.width && size.height>=panel.minSize.height && abs(size.width-panel.frame.width)<1 && abs(size.height-panel.frame.height)<1,"Panel completo "+label)
            guard let dir=ProcessInfo.processInfo.environment["NEKO_CAPTURE"] else{return}
            let output=URL(fileURLWithPath:dir,isDirectory:true)
            try fm.createDirectory(at:output,withIntermediateDirectories:true)
            guard let rep=view.bitmapImageRepForCachingDisplay(in:view.bounds) else{throw Failure("Sin imagen "+label)}
            view.cacheDisplay(in:view.bounds,to:rep)
            guard let png=rep.representation(using:.png,properties:[:]) else{throw Failure("Sin PNG "+label)}
            try png.write(to:output.appendingPathComponent(label+".png"))
        }
        let direct:[String:Any]=["source":"jk","slug":"el-tren-de-las-estrellas","title":"El tren de las estrellas","label":"Episodio 3","number":"3","presentation":"series","height":360,"reason":"direct","url":"http://127.0.0.1:\(port)/video.mp4?token=temporal"]
        b.start()
        try await wait("Arranque de WebKit con un perfil aislado"){b.ready && downloads.shelf != nil && downloads.error.isEmpty}
        guard let shelf=downloads.shelf else{throw Failure("Perfil sin almacén")}
        try check(shelf.profile=="main" && downloads.name==b.libraryName && downloads.panel==nil && shelf.clips.isEmpty,"Perfil principal sin archivos")
        let index=try await packet("index")
        try check((index["items"] as? [Any])?.isEmpty==true && index["prefer"] as? Bool==false,"Sincronización inicial con el navegador")
        try await send("download",direct)
        try check(downloads.proposal==nil && downloads.panel==nil,"Ignorar descargas fuera del reproductor")
        b.command("download")
        try await capture("vacio")
        downloads.hide()
        try await send("screen","player")
        b.command("download")
        try await delay(120)
        try check(try await js("commands.at(-1)") as? String=="download","El menú dirige la solicitud al reproductor")
        try await send("download",direct)
        try await capture("propuesta")
        try check(downloads.proposal?.clip.number=="3" && shelf.jobs.isEmpty && (try serverLog()).isEmpty,"Ni consultas HEAD ni descargas antes de confirmar")
        downloads.dismissProposal()
        downloads.download()
        try check(shelf.jobs.isEmpty && (try serverLog()).isEmpty,"Rechazar una propuesta no inicia ninguna conexión")
        var hidden=direct
        hidden["hidden"]=true
        try await send("download",hidden)
        try await capture("privado")
        try check(downloads.proposal?.clip.hidden==true && (try serverLog()).isEmpty,"Mantener la privacidad de la propuesta hasta cerrarla")
        downloads.hide()
        try check(downloads.proposal==nil && !downloads.add(direct["url"] as! String,title:"Prueba"),"Cerrar descarta la propuesta y el formulario personal exige HTTPS")
        try await send("download",direct)
        guard let clip=downloads.proposal?.clip else{throw Failure("Falta la propuesta")}
        downloads.download()
        downloads.download()
        try await wait("Se inicia la transferencia solo tras confirmar"){(shelf.jobs.first?.progress ?? 0)>0.12}
        try await capture("progreso")
        shelf.pause(clip.id)
        let bytes=shelf.jobs.first?.bytes
        try await capture("pausa")
        try check(shelf.jobs.first?.state == .paused && shelf.jobs.first?.bytes==bytes && (try serverLog())=="GET\n","Pausa estable y una única petición tras dos confirmaciones")
        shelf.resume(clip.id)
        try await wait("Descarga finalizada y validada"){shelf.available(clip.id) != nil && shelf.jobs.isEmpty}
        shelf.setPreference(true)
        try await delay()
        let live=try await packet("index")
        let items=live["items"] as? [[String:Any]]
        try check(live["prefer"] as? Bool==true && items?.count==1 && items?.first?["id"] as? String==clip.id.uuidString && items?.first?["url"]==nil && items?.first?["title"]==nil,"La interfaz recibe solo identidad, formato y preferencia")
        try await send("download",direct)
        try check(downloads.proposal==nil && !shelf.notice.isEmpty && (try serverLog())=="GET\n","El navegador no vuelve a guardar la misma copia")
        shelf.notice=""
        for (number,title) in ["Horizontes de invierno","Al otro lado de la montaña, hacia la ciudad que no aparecía en los mapas"].enumerated() {
            let file=area.appendingPathComponent("import-\(number).mp4")
            try fm.copyItem(at:video,to:file)
            guard let item=OfflineClip.own(file,title:title) else{throw Failure("Metadatos locales")}
            shelf.enqueue(item,url:file)
        }
        try await wait("Dos importaciones y una descarga en la misma biblioteca"){shelf.clips.count==3 && shelf.jobs.isEmpty}
        try await capture("biblioteca")
        try await capture("minimo",width:530,height:450)
        try await capture("amplio",width:800,height:700)
        let dest=area.appendingPathComponent("exportado.mp4")
        let saved=shelf.file(clip)
        try await OfflineController.exportFile(saved,to:dest)
        try check(fm.contentsEqual(atPath:dest.path,andPath:video.path),"Exportación íntegra a una carpeta independiente")
        try Data("archivo temporal".utf8).write(to:dest,options:.atomic)
        try await OfflineController.exportFile(saved,to:dest)
        try check(fm.contentsEqual(atPath:dest.path,andPath:video.path) && !(try fm.contentsOfDirectory(atPath:area.path)).contains(where:{$0.hasPrefix(".neko-export-")}),"Sustitución en la carpeta temporal sin restos")
        var bad=direct
        bad["number"]="4";bad["label"]="Episodio 4"
        bad["url"]="http://127.0.0.1:\(port)/caducado.mp4"
        try await send("download",bad)
        downloads.download()
        try await wait("Error controlado si el enlace ha caducado"){
            guard let job=shelf.jobs.first,case .failed=job.state else{return false}
            return true
        }
        try await capture("error",width:596,height:612)
        shelf.cancel(shelf.jobs[0].id)
        try await send("download",["reason":"protected"])
        try check(!shelf.notice.isEmpty && downloads.proposal==nil && shelf.jobs.isEmpty,"El contenido protegido no se envía a la cola")
        try await capture("restriccion")
        try await send("localPlay",["id":clip.id.uuidString,"restart":false])
        let play=try await packet("play")
        guard let lease=play["lease"] as? String,let url=play["url"] as? String else{throw Failure("Sesión ausente")}
        try check(!lease.isEmpty && url.hasPrefix("neko-media://video/") && !url.contains(clip.id.uuidString.lowercased()) && shelf.current==clip.id && downloads.panel?.isVisible==false,"El navegador recibe un permiso efímero y se cierra el panel")
        try await send("localProgress",["id":clip.id.uuidString,"seconds":14.25,"lease":"caducado"])
        try check(shelf.available(clip.id)?.0.seconds==0,"No aceptar el progreso de una sesión ajena")
        try await send("localProgress",["id":clip.id.uuidString,"seconds":12.25,"lease":lease])
        try await send("localClosed","caducado")
        try check(shelf.current==clip.id && shelf.available(clip.id)?.0.seconds==12.25,"Aceptar el progreso de la sesión actual e ignorar cierres ajenos")
        try await send("localClosed",lease)
        try check(shelf.current==nil && (try OfflineShelf(root:root,profile:"main")).available(clip.id)?.0.seconds==12.25,"Cerrar el reproductor persiste la posición")
        shelf.notice=""
        try await send("downloads",NSNull())
        try await capture("reanudar")
        try await send("localPlay",["id":clip.id.uuidString,"restart":true])
        let restarted=try await packet("play")
        try check(restarted["restart"] as? Bool==true && restarted["lease"] as? String != lease && restarted["url"] as? String != url,"Volver a empezar renueva el permiso")
        try await send("screen","home")
        try check(shelf.current==nil && !b.watching,"Volver al catálogo libera la copia")
        _=try b.changeProfile(#"{"action":"create","active":"main","name":"Segundo perfil"}"#)
        try await wait("Selección de un segundo perfil en el navegador"){b.ready && b.libraryProfile != "main" && downloads.name=="Segundo perfil"}
        let peer=b.libraryProfile
        try check(downloads.shelf?.clips.isEmpty==true && downloads.shelf?.preferLocal==false && downloads.panel==nil,"Perfil nuevo sin preferencias ni archivos heredados")
        try await send("localPlay",["id":clip.id.uuidString])
        try check(downloads.shelf?.current==nil && downloads.panel?.isVisible==true,"Un perfil no puede reproducir una copia del otro")
        _=try b.changeProfile("{\"action\":\"switch\",\"active\":\"\(peer)\",\"id\":\"main\"}")
        try await wait("Restaurar la biblioteca y la preferencia del perfil principal"){b.ready && downloads.shelf===shelf && downloads.shelf?.clips.count==3 && shelf.preferLocal}
        try await send("clearProgress",#"{"history":[],"saved":[]}"#)
        try check(shelf.available(clip.id)?.0.seconds==0 && (try OfflineShelf(root:root,profile:"main")).available(clip.id)?.0.seconds==0,"Borrar el historial también borra la posición local")
        try check(try serverLog()=="GET\nGET\n","Solo se realizaron las dos peticiones confirmadas")
        var automatic=direct
        automatic["number"]="5";automatic["label"]="Episodio 5";automatic["hidden"]=false
        try await send("automaticDownload",automatic)
        try check(try serverLog()=="GET\nGET\n" && shelf.jobs.isEmpty,"No hay descargas automáticas desde el catálogo")
        try await send("screen","player")
        var protected=automatic
        protected["reason"]="protected"
        try await send("automaticDownload",protected)
        var privateCopy=automatic
        privateCopy["hidden"]=true
        try await send("automaticDownload",privateCopy)
        try check(try serverLog()=="GET\nGET\n" && shelf.jobs.isEmpty,"Ni los vídeos protegidos ni los privados se transfieren")
        try await send("playbackBusy",true)
        try await send("automaticDownload",automatic)
        try check(shelf.jobs.first?.state == .queued,"El salto mantiene en cola las descargas automáticas")
        try await send("playbackBusy",false)
        try await send("automaticDownload",automatic)
        try await wait("La descarga automática guarda el vídeo de prueba completo"){
            shelf.jobs.isEmpty && shelf.clips.contains(where:{$0.number=="5"})
        }
        guard let savedCopy=shelf.clips.first(where:{$0.number=="5"}) else{throw Failure("Copia automática ausente")}
        try check(downloads.proposal==nil && downloads.panel?.isVisible != true &&
            fm.contentsEqual(atPath:video.path,andPath:shelf.file(savedCopy).path),"Copia automática idéntica sin abrir el panel")
        try await send("automaticDownload",automatic)
        try check(try serverLog()=="GET\nGET\nGET\n" && shelf.clips.count==4,"Solo una petición para tres intentos del mismo episodio")
        print("OfflineUI · \(passed) comprobaciones superadas")
    }

    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task {@MainActor in
            do {try await run();exit(0)}catch{print("FALLO",error);exit(2)}
        }
        app.run()
    }
}
