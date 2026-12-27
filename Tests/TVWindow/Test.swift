import SwiftUI
import WebKit

#if !CHECKS
#error("Compilar con CHECKS para evitar que las ventanas de prueba pasen a primer plano")
#endif
private struct Video: NSViewRepresentable {
    let web:WKWebView
    func makeNSView(context:Context)->WKWebView {web}
    func updateNSView(_ view:WKWebView,context:Context){}
}
private final class TestWindow:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState: NSWindow.OcclusionState {.visible}
}
@main @MainActor private struct Test {
    static var passed=0
    static func check(_ ok:Bool,_ label:String){
        guard ok else{print("FALLO",label);exit(1)}
        passed+=1
        print("OK",label)
    }
    static func run() async throws {
        guard let display=NSScreen.screens.first else{throw URLError(.resourceUnavailable)}
        let area=display.visibleFrame
        let w=TestWindow(contentRect:NSRect(x:area.minX+20,y:area.minY+20,width:960,height:588),styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        w.titleVisibility = .hidden
        w.titlebarAppearsTransparent=true
        w.isReleasedWhenClosed=false
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.mediaTypesRequiringUserActionForPlayback=[]
        let web=WKWebView(frame:.zero,configuration:cfg)
        let host=NSHostingView(rootView:Video(web:web).ignoresSafeArea().frame(minWidth:860,minHeight:550))
        host.sizingOptions=[.minSize]
        w.contentView=host
        w.alphaValue=0
        w.ignoresMouseEvents=true
        w.orderBack(nil)
        defer {w.orderOut(nil)}
        let base=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        web.loadFileURL(base.appendingPathComponent("video.html"),allowingReadAccessTo:base)
        for _ in 0..<60 where web.isLoading {try await Task.sleep(for:.milliseconds(100))}
        let token=try await web.callAsyncJavaScript("""
            const video=document.querySelector('video')
            window.media=video
            window.pauseCount=0
            window.id=Math.random()
            video.addEventListener('pause',()=>pauseCount++)
            video.muted=true
            await video.play()
            return window.id
        """,arguments:[:],in:nil,contentWorld:.page)
        var last=0.0
        var frames=0
        func video(_ label:String) async throws {
            try await Task.sleep(for:.milliseconds(540))
            // El contador de WebKit puede actualizarse a intervalos mayores que
            // los pulsos del reloj en una ventana de prueba transparente.
            for _ in 0..<12 {
                let count=try await web.evaluateJavaScript("media.getVideoPlaybackQuality().totalVideoFrames") as? Int ?? 0
                if count>frames {break}
                try await Task.sleep(for:.milliseconds(110))
            }
            let response=try await web.callAsyncJavaScript("""
                return {id,same:media===document.querySelector('video'),time:media.currentTime,pauses:pauseCount,playing:!media.paused,frames:media.getVideoPlaybackQuality().totalVideoFrames}
            """,arguments:[:],in:nil,contentWorld:.page)
            guard let v=response as? [String:Any],let at=v["time"] as? Double,let decoded=v["frames"] as? Int else{throw URLError(.badServerResponse)}
            print(label,"t",at,"fotogramas",decoded,"pausas",v["pauses"] ?? "-",w.frame,web.frame)
            check(v["same"] as? Bool==true && token as? Double==v["id"] as? Double && web.window===w,label+" · mismo vídeo, sesión y ventana")
            check(v["pauses"] as? Int==0 && v["playing"] as? Bool==true && at>last && decoded>0 && decoded>=frames,label+" · avanza el reloj de vídeo H.264 sin pausas")
            last=at;frames=decoded
        }
        try await video("Inicio")
        let old=w.frame,level=w.level,behavior=w.collectionBehavior,shadow=w.hasShadow
        let movable=w.isMovable,mask=w.styleMask,hidden=w.standardWindowButton(.closeButton)?.isHidden
        var list=[display]
        var exits=0
        let tv=TVWindow(displays:{list})
        let nc=NotificationCenter.default
        tv.onRestore={exits+=1}
        check(!tv.active && tv.screens.count==1 && tv.target==nil && w.frame==old,"No se mueve la ventana al enumerar destinos")
        check(TVWindow.identifier(display) != nil && TVWindow().screens.count==NSScreen.screens.count,"Identificador y destinos de AppKit")
        list=[]
        check(!tv.present(w,on:display) && !tv.active && w.frame==old,"No se acepta una salida retirada mientras se elige")
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(tv.screens.isEmpty && exits==0,"Actualizar salidas durante la elección")
        list=[display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(!tv.active && tv.screens.count==1 && w.frame==old,"Reconexión sin activación automática")
        check(tv.present(w,on:display) && tv.active,"Banco con una sola pantalla física")
        tv.restore()
        exits=0
        // Usamos el mismo panel físico en ambos roles para probar el cambio de
        // estilo real sin configurar, ocupar ni registrar una segunda pantalla.
        list=[display,display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(tv.present(w,on:display) && tv.active && tv.target===display,"Elección explícita")
        try await video("Presentación")
        check(w.frame==display.frame && web.frame.size==display.frame.size,"El vídeo cubre la pantalla")
        check(w.styleMask.isEmpty && !w.hasShadow && !w.isMovable && w.level == .statusBar,"Presentación externa sin marco ni sombra")
        let other=NSWindow(contentRect:.zero,styleMask:[],backing:.buffered,defer:false)
        check(!tv.present(other,on:display),"No se sustituye la ventana de vídeo")
        nc.post(name:NSWindow.willCloseNotification,object:other)
        check(tv.active && exits==0,"Las ventanas de controles son independientes")
        check(tv.present(w,on:display) && exits==0,"Repetir la elección no sobrescribe el origen")
        w.setFrame(old,display:true)
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        try await video("Reajuste")
        check(w.frame==display.frame && tv.active,"Se reajusta el área de salida")
        tv.restore()
        tv.restore()
        try await video("Regreso")
        check(!tv.active && tv.target==nil && w.frame==old && exits==1,"Se recupera una sola vez el marco original")
        check(w.styleMask==mask && w.canBecomeKey && w.collectionBehavior==behavior && w.level==level && w.isMovable==movable && w.hasShadow==shadow && w.standardWindowButton(.closeButton)?.isHidden==hidden,"Se recuperan botones y comportamiento")
        check(tv.present(w,on:display),"Segunda presentación")
        list=[]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        try await video("Desconexión simulada")
        check(frames>12,"Se han decodificado fotogramas de vídeo reales")
        check(w.frame==old && !tv.active && tv.screens.isEmpty && exits==2,"Retirada de pantalla simulada")
        list=[display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        list=[display,display]
        check(!tv.active && tv.present(w,on:display),"La salida solo se activa al elegirla de nuevo")
        list=[display]
        nc.post(name:NSApplication.didChangeScreenParametersNotification,object:NSApp)
        check(w.frame==old && !tv.active && exits==3 && w.canBecomeKey,"Vuelve al quedar una sola pantalla para conservar los controles")
        list=[display,display]
        check(tv.present(w,on:display),"Preparar prueba de cierre")
        nc.post(name:NSWindow.willCloseNotification,object:w)
        check(w.frame==old && !tv.active && exits==4,"Cierre del reproductor")
        check(tv.present(w,on:display),"Otra presentación")
        nc.post(name:NSApplication.willTerminateNotification,object:NSApp)
        check(w.frame==old && !tv.active && exits==5,"Cierre de Neko")
        let origin=NSRect(x:-2300,y:150,width:1900,height:1000)
        let dest=NSRect(x:110,y:-180,width:1280,height:720)
        let small=NSRect(x:-2280,y:470,width:880,height:620)
        let fit=TVWindow.returnFrame(small,from:origin,to:dest)
        check(dest.contains(fit) && fit.minX==dest.minX+20 && fit.maxY==dest.maxY-60,"Reubicar según el margen izquierdo y el superior")
        check(TVWindow.returnFrame(origin,from:origin,to:dest)==dest,"Ajuste a una resolución menor")
        check(TVWindow.returnFrame(small,from:origin,to:origin)==small,"Mantener la posición sin cambios de pantalla")
        print("TVWindow · \(passed) comprobaciones superadas")
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {try await run();exit(0)}catch{print("FALLO",error);exit(2)}
        }
        app.run()
    }
}
