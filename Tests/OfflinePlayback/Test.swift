import AppKit
import WebKit

#if !CHECKS
#error("Compile el banco aislado con CHECKS")
#endif

private final class Window:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState {.visible}
}

private struct Failure:Error,CustomStringConvertible {
    let description:String
    init(_ value:String){description=value}
}

private func page() throws -> String {
    func read(_ path:String)throws->String{try String(contentsOfFile:path,encoding:.utf8)}
    let app=try read("Resources/app.js")
    func fragment(_ from:String,_ to:String)throws->String{
        guard let a=app.range(of:from),let b=app.range(of:to,range:a.upperBound..<app.endIndex) else {
            throw Failure("No aparece el enlace del reproductor en app.js, \(from)")
        }
        return String(app[a.lowerBound..<b.lowerBound])
    }
    let bridge=try read("Tests/OfflinePlayback/Harness.js")
        .replacingOccurrences(of:"__JOURNAL__",with:fragment("const el =","const settle =")+fragment("const btn =","const isHL =")+(try read("Tests/JournalPlayer/Scenes.js")))
        .replacingOccurrences(of:"__COPY_OF__",with:fragment("const compatibleCopy=","const localNeighbor=")+fragment("const syncHistory=","if(channel(current))"))
        .replacingOccurrences(of:"__BRIDGE__",with:fragment("const duoDetails=","if(pausePending)"))
    let scripts=try ["catalog","icons","cinema","platforms","routing","standby","advance","player","taste","explore","journal"].map{try read("Resources/\($0).js")}
    let source=(scripts+[bridge]).joined(separator:"\n;\n")
    return """
        <!DOCTYPE html><html lang="es" class="still"><head><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src 'none'; media-src neko-media:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
        <style>\(try read("Resources/app.css"))\(try read("Resources/player.css"))\(try read("Resources/journal.css"))</style></head>
        <body class="watching"><div id="host" class="playerHost"></div><script>\(source)</script></body></html>
        """
}

@main @MainActor private struct Test {
    static func run() async throws {
        let folder=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let video=folder.appendingPathComponent("video.mp4")
        let handler=OfflineScheme()
        let cfg=WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.mediaTypesRequiringUserActionForPlayback=[]
        cfg.setURLSchemeHandler(handler,forURLScheme:OfflineScheme.scheme)
        let web=WKWebView(frame:.zero,configuration:cfg)
        let w=Window(contentRect:NSRect(x:-9000,y:-9000,width:1024,height:600),styleMask:.borderless,backing:.buffered,defer:false)
        w.contentView=web
        w.alphaValue=0
        w.ignoresMouseEvents=true
        w.orderBack(nil)
        defer {handler.revoke();w.orderOut(nil)}
        web.loadHTMLString(try page(),baseURL:URL(string:"https://jkanime.net/"))
        for _ in 0..<80 where web.isLoading {try await Task.sleep(for:.milliseconds(70))}
        var count=0
        func execute(_ operation:String,_ url:URL) async throws {
            let output=try await web.callAsyncJavaScript("return await runTest(operation,url)",arguments:["operation":operation,"url":url.absoluteString],in:nil,contentWorld:.page)
            guard let result=output as? [String:Any],let names=result["passed"] as? [String] else{throw Failure("Faltan resultados")}
            for name in names {print("OK",name);count+=1}
            if let error=result["error"] as? String {throw Failure(error)}
        }
        guard let first=handler.grant(video) else{throw Failure("Sin acceso a la película")}
        try await execute("film",first)
        guard let second=handler.grant(video) else{throw Failure("Sin acceso al episodio")}
        try await execute("series",second)
        guard let third=handler.grant(video) else{throw Failure("Sin acceso al vídeo de prueba")}
        try await execute("journal",third)
        handler.revoke()
        try await execute("revocado",second)
        try await execute("inválido",URL(string:"https://example.invalid/archivo.mp4")!)
        print("OfflinePlayback · \(count) comprobaciones superadas")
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
