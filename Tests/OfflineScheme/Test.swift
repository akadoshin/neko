import AppKit
import WebKit

#if !CHECKS
#error("Compile el banco aislado con CHECKS")
#endif

private final class Window:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState {.visible}
}

private final class Probe:NSObject,WKURLSchemeTask {
    var request:URLRequest
    var response:HTTPURLResponse?
    var received=Data()
    var chunks=0
    var maxChunk=0
    var ended=0
    var error:Error?
    init(_ url:URL,_ range:String?=nil,method:String="GET"){
        request=URLRequest(url:url)
        request.httpMethod=method
        request.mainDocumentURL=URL(string:"https://jkanime.net/")
        request.setValue(range,forHTTPHeaderField:"Range")
    }
    func didReceive(_ response:URLResponse){self.response=response as? HTTPURLResponse}
    func didReceive(_ data:Data) {
        chunks+=1;maxChunk=max(maxChunk,data.count)
        received.append(data)
    }
    func didFinish(){ended+=1}
    func didFailWithError(_ error:Error){self.error=error;ended+=1}
    var ok:Bool {ended==1 && error==nil}
}

@main @MainActor private struct Test {
    static var passed=0
    static func check(_ ok:Bool,_ name:String){
        guard ok else{print("FALLO",name);exit(1)}
        passed+=1;print("OK",name)
    }
    static func run() async throws {
        let folder=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let url=folder.appendingPathComponent("video.mp4")
        let handler=OfflineScheme()
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.mediaTypesRequiringUserActionForPlayback=[]
        cfg.setURLSchemeHandler(handler,forURLScheme:OfflineScheme.scheme)
        let web=WKWebView(frame:.zero,configuration:cfg)
        let w=Window(contentRect:NSRect(x:0,y:0,width:644,height:360),styleMask:.borderless,backing:.buffered,defer:false)
        w.contentView=web
        w.alphaValue=0;w.ignoresMouseEvents=true;w.orderBack(nil)
        defer {w.orderOut(nil)}
        let empty=folder.appendingPathComponent("empty.mp4")
        let link=folder.appendingPathComponent("link.mp4")
        try Data().write(to:empty)
        try FileManager.default.createSymbolicLink(at:link,withDestinationURL:url)
        check(handler.grant(empty)==nil && handler.grant(link)==nil,"Sin acceso a ficheros vacíos ni enlaces")
        check(handler.grant(folder)==nil && handler.grant(URL(string:"https://example.invalid/video.mp4")!)==nil,"Solo se abre un fichero local")
        guard let addr=handler.grant(url) else {throw URLError(.cannotOpenFile)}
        defer {handler.revoke()}
        check(addr.host=="video" && addr.scheme==OfflineScheme.scheme && addr.lastPathComponent != url.lastPathComponent && !addr.path.contains(folder.lastPathComponent),"Dirección sin ruta persistente")
        web.loadHTMLString("""
        <!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src neko-media:"><body><video width="640" height="360" playsinline muted></video></body>
        """,baseURL:URL(string:"https://jkanime.net/"))
        for _ in 0..<80 where web.isLoading {try await Task.sleep(for:.milliseconds(70))}
        func script(_ js:String) async throws ->Bool {
            try await web.callAsyncJavaScript(js,arguments:["addr":addr.absoluteString],in:nil,contentWorld:.defaultClient) as? Bool == true
        }
        let playing=try await script("""
        window.v=document.querySelector('video')
        window.until=async test=>{
          for(let n=0;n<85;n++){
             if(test())return true
             await new Promise(done=>setTimeout(done,60))
          }
          return false
        }
        v.muted=true
        v.src=addr
        v.play().catch(()=>{})
        return until(()=>v.currentTime>0.35 && v.videoWidth===640 && v.videoHeight===360 && Math.abs(v.duration-40)<0.1 && !v.error)
        """)
        check(playing,"Reproducción H.264 local en WKWebView aislado")
        check(try await script("return until(()=>v.getVideoPlaybackQuality().totalVideoFrames>0)"),"Se decodifican fotogramas")
        check(try await script("""
        v.pause()
        const start=v.currentTime
        await new Promise(done=>setTimeout(done,250))
        return Math.abs(start-v.currentTime)<0.05 && v.paused
        """),"La pausa conserva la posición")
        check(try await script("v.currentTime=32; return until(()=>v.paused && !v.seeking && Math.abs(v.currentTime-32)<0.1 && v.readyState>=2)"),"Salto al final en pausa")
        check(try await script("v.play().catch(()=>{});return until(()=>v.currentTime>32.3 && !v.paused)"),"Continuar desde el segundo guardado")
        check(try await script("v.currentTime=5;return until(()=>v.currentTime>5.15 && v.currentTime<7 && !v.seeking && !v.paused)"),"Salto hacia atrás sin perder la reproducción")
        check(try await script("v.pause();v.removeAttribute('src');v.load();return true"),"Desmontar el elemento de vídeo")
        let file=try FileHandle(forReadingFrom:url)
        defer {try? file.close()}
        let size=Int64(try file.seekToEnd())
        func bytes(_ pos:Int64,_ count:Int)throws ->Data{
            try file.seek(toOffset:UInt64(pos))
            return try file.read(upToCount:count) ?? Data()
        }
        func start(_ job:Probe){handler.webView(web,start:job)}
        func wait(_ jobs:Probe...)async throws{
            for _ in 0..<100 where jobs.contains(where:{$0.ended==0}) {try await Task.sleep(for:.milliseconds(20))}
        }
        let head=Probe(addr,method:"HEAD")
        start(head)
        check(head.ok && head.response?.statusCode==200 && head.response?.expectedContentLength==size && head.chunks==0,"HEAD indica tamaño sin leer datos")
        check(head.response?.value(forHTTPHeaderField:"Cache-Control")=="no-store" && head.response?.value(forHTTPHeaderField:"Accept-Ranges")=="bytes","Sin caché persistente y con rangos")
        let data=Probe(addr,"bytes=15-550000"),suffix=Probe(addr,"bytes=-60"),overlap=Probe(addr,"bytes=\(size-18)-\(size+900)")
        for probe in [data,suffix,overlap] {start(probe)}
        try await wait(data,suffix,overlap)
        check(data.ok && data.response?.statusCode==206 && data.response?.value(forHTTPHeaderField:"Content-Range")=="bytes 15-550000/\(size)","Respuesta parcial válida")
        check(data.maxChunk<=192*1024 && data.chunks>=3,"Lecturas acotadas para solicitudes largas")
        check(try bytes(15,550000-15+1)==data.received,"Los datos del rango largo son exactos")
        check(try bytes(size-60,60)==suffix.received && suffix.ok,"Leer los últimos bytes en paralelo")
        check(try bytes(size-18,18)==overlap.received && overlap.ok,"Recortar una solicitud que alcanza el final")
        check(OfflineScheme.interval("bytes=30-",size:100)==30..<100 && OfflineScheme.interval("bytes=-400",size:90)==0..<90,"Intervalos abiertos y sufijos largos")
        for invalid in ["bytes=-0","bytes=-","bytes=8-6","bytes=\(size)-","bytes=3-4,8-9","bytes=18446744073709551615-","otra=1-2"] {
            let p=Probe(addr,invalid)
            start(p)
            check(p.ok && p.response?.statusCode==416 && p.response?.value(forHTTPHeaderField:"Content-Range")=="bytes */\(size)" && p.chunks==0,"Rechazar \(invalid)")
        }
        let foreign=Probe(addr)
        foreign.request.mainDocumentURL=URL(string:"https://example.invalid/")
        let origin=Probe(addr)
        origin.request.setValue("https://example.invalid",forHTTPHeaderField:"Origin")
        for p in [foreign,origin,Probe(addr,method:"POST"),Probe(addr.appendingPathComponent("otra"))] {start(p)
            check(p.ended==1 && p.error != nil && p.response==nil && p.chunks==0,"Descartar peticiones ajenas al documento, método o permiso")
        }
        let cancelled=Probe(addr),inFlight=Probe(addr)
        start(cancelled)
        handler.webView(web,stop:cancelled)
        start(inFlight)
        let next=handler.grant(url)
        check(next != nil && next != addr,"Un nuevo permiso sustituye al anterior")
        try await Task.sleep(for:.milliseconds(150))
        check(cancelled.ended==0 && cancelled.chunks==0,"No se envían eventos tras la cancelación del visor")
        check(inFlight.ended==1 && inFlight.error != nil && inFlight.chunks==0,"La revocación interrumpe la lectura anterior")
        let old=Probe(addr)
        start(old)
        check(old.error != nil && old.chunks==0,"El permiso anterior queda inservible")
        let current=Probe(next!,"bytes=0-1")
        start(current)
        try await wait(current)
        check(current.ok && current.received.count==2,"La nueva lectura funciona")
        handler.revoke()
        handler.revoke()
        let closed=Probe(next!)
        start(closed)
        check(closed.error != nil && closed.chunks==0,"Salir del reproductor invalida el acceso")
        print("OfflineScheme · \(passed) comprobaciones superadas")
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task {@MainActor in
            do {try await run();exit(0)}catch{print(error);exit(2)}
        }
        app.run()
    }
}
