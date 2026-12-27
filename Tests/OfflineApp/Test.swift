import AppKit
import WebKit

#if !CHECKS
#error("Este banco usa perfiles de prueba y requiere CHECKS")
#endif

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}

private final class Window:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState {.visible}
}

private struct Failure:Error,CustomStringConvertible {
    let description:String
    init(_ text:String){description=text}
}

@main @MainActor private struct Test {
    static var passed=0
    static func run() async throws {
        let area=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let video=area.appendingPathComponent("video.mp4"),root=area.appendingPathComponent("library",isDirectory:true)
        let b=Browser(),controller=OfflineController(root:root)
        let window=Window(contentRect:NSRect(x:-9500,y:-9500,width:1010,height:620),styleMask:.borderless,backing:.buffered,defer:false)
        window.contentView=b.view
        window.alphaValue=0
        window.ignoresMouseEvents=true
        window.orderBack(nil)
        defer {
            controller.shutdown()
            window.orderOut(nil)
            let suite="local.neko.tests2."+String(ProcessInfo.processInfo.processIdentifier)
            UserDefaults(suiteName:suite)?.removePersistentDomain(forName:suite)
        }
        let content=b.view.configuration.userContentController
        for key in ["nekoCatalog","availability","ratings","platforms","trends","secondOpinion","leaderboard"] {
            content.removeScriptMessageHandler(forName:key,contentWorld:b.world)
        }
        controller.attach(b)
        func script(_ code:String) async throws -> Any? {
            try await b.view.callAsyncJavaScript(code,arguments:[:],in:nil,contentWorld:b.world)
        }
        func until(_ name:String,_ ready:() async throws->Bool) async throws {
            for _ in 0..<130 {
                if try await ready(){
                    passed+=1
                    print("OK",name)
                    return
                }
                if let error=b.error {throw Failure(error)}
                try await Task.sleep(for:.milliseconds(65))
            }
            let state=try? await script("""
                return JSON.stringify({mode:document.querySelector('.np-player')?.dataset.mode,
                  body:document.body.className,reason:document.querySelector('.playerHost')?.innerText?.slice(0,350),
                  seconds:document.querySelector('video')?.currentTime,error:document.querySelector('video')?.error?.code})
                """)
            print("Estado",state ?? "sin respuesta","reproductor",b.watching,"progreso",controller.shelf?.clips.first?.seconds ?? -1)
            throw Failure(name)
        }
        func player(_ name:String,_ condition:String) async throws {
            try await until(name){
                try await script("""
                    const q=s=>document.querySelector(s),v=q('video.np-episode'),mode=q('.np-player')?.dataset.mode
                    return Boolean(\(condition))
                    """) as? Bool == true
            }
        }
        b.start()
        try await until("Aplicación real iniciada con un perfil aislado"){b.ready && controller.shelf != nil}
        try await player("Aplicación y reproductor cargados sin catálogos remotos","typeof nekoOffline==='function' && typeof mountPlayer==='function' && !v")
        b.command("downloads")
        try await until("Abrir Descargas desde el menú"){controller.panel?.isVisible==true}
        guard let shelf=controller.shelf,let item=OfflineClip.own(video,title:"Prueba de la biblioteca") else{throw Failure("No hay biblioteca")}
        shelf.enqueue(item,url:video)
        try await until("Archivo importado y verificado"){shelf.available(item.id) != nil && shelf.jobs.isEmpty}
        controller.play(item.id)
        try await player("Decodificar H.264 en el reproductor integrado","v && !v.paused && mode==='media' && v.currentTime>0.3 && v.videoWidth===640 && v.videoHeight===360 && v.getVideoPlaybackQuality().totalVideoFrames>0")
        try await until("La sesión nativa identifica al vídeo abierto"){shelf.current==item.id && b.watching && controller.panel?.isVisible==false}
        try await player("El vídeo procede solo del lector local","v.currentSrc.startsWith('neko-media://video/') && !q('iframe') && q('.np-title').textContent.includes('Prueba de la biblioteca')")
        b.command("pause")
        try await player("Pausar desde el mando de Neko","v.paused")
        b.command("forward")
        try await player("Avance local en pausa","v.paused && !v.seeking && v.currentTime>10")
        try await until("El progreso se refleja en el almacén local"){(shelf.available(item.id)?.0.seconds ?? 0)>10}
        let position=shelf.available(item.id)!.0.seconds
        _=try await script("document.querySelector('.np-back').click()")
        try await until("Cerrar libera la sesión y el permiso"){!b.watching && shelf.current==nil}
        try await player("No queda reproductor montado","!v && !mode")
        let disk=try OfflineShelf(root:root,profile:"main")
        try await until("Posición guardada en el índice"){disk.available(item.id)?.0.seconds==position}
        b.command("downloads")
        try await until("Abrir la biblioteca de nuevo"){controller.panel?.isVisible==true}
        controller.play(item.id)
        try await player("Reanudar desde la posición guardada","mode==='media' && !v.paused && v.currentTime>=\(position) && v.currentTime<\(position+3) && !v.seeking")
        _=try await script("document.querySelector('.np-details').click()")
        try await until("El botón del reproductor abre la misma biblioteca"){controller.panel?.isVisible==true && b.watching && controller.shelf===shelf}
        controller.hide()
        _=try await script("document.querySelector('.np-back').click()")
        try await until("Cierre final sin reproductor ni copia activa"){!b.watching && shelf.current==nil}
        b.command("settings")
        try await until("Se puede borrar el progreso aunque solo haya archivos importados"){
            try await script("return document.querySelector('.clear-history')?.disabled===false") as? Bool == true
        }
        _=try await script("document.querySelector('.clear-history').click()")
        try await until("Antes de confirmar se conserva el progreso local"){shelf.clips.first?.seconds ?? 0 > 0}
        _=try await script("document.querySelector('.clear-history').click()")
        try await until("Borrar el progreso conserva la copia y vacía el índice local"){
            guard shelf.clips.first?.seconds==0 else{return false}
            return try OfflineShelf(root:root,profile:"main").available(item.id)?.0.seconds==0
        }
        print("OfflineApp · \(passed) comprobaciones superadas")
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
