import AppKit
import WebKit

@MainActor final class LocalOnly: NSObject,WKNavigationDelegate {
    private(set) var blocked=0
    var localFixture=false
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy)->Void){
        let fixture=localFixture && action.request.url?.absoluteString=="https://jkanime.net/" && action.targetFrame?.isMainFrame==true && action.navigationType == .other
        if fixture {localFixture=false}
        let allowed = action.request.url?.scheme=="about" || fixture
        if !allowed {blocked+=1}
        decisionHandler(allowed ? .allow : .cancel)
    }
}
private final class OffscreenWindow:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState { .visible }
}
@main struct Test {
    @MainActor static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task {@MainActor in
            do {
                let path=CommandLine.arguments[1]+"/"
                let css=try ["app.css","details.css","player.css","pocket.css","source.css","ink.css","stream.css","crunchy.css","cinema.css","advance.css","ratings.css","studio.css","radar.css","welcome.css","scenes.css","discovery.css","home.css","explore.css","autocomplete.css","latest.css","roof.css","editorial.css","press.css","finish.css"].map{try String(contentsOfFile:path+$0,encoding:.utf8)}.joined(separator:"\n")
                let app=try String(contentsOfFile:path+"app.js",encoding:.utf8)
                func fragment(_ from:String,_ to:String)throws->String{
                    guard let a=app.range(of:from),let b=app.range(of:to,range:a.upperBound..<app.endIndex) else{
                        throw NSError(domain:"JournalPlayer",code:1,userInfo:[NSLocalizedDescriptionKey:from])
                    }
                    return String(app[a.lowerBound..<b.lowerBound])
                }
                let js=try ["mock.js",path+"catalog.js",path+"routing.js",path+"icons.js",path+"cinema.js",path+"advance.js",path+"standby.js",path+"pocketCore.js",path+"pocketJapanese.js",path+"pocketArt.js",path+"pocket.js",path+"player.js",path+"platforms.js",path+"journal.js","cases.js","buffer.js","mini.js","duo.js","outputs.js","downloads.js"].map{try String(contentsOfFile:$0,encoding:.utf8)}.joined(separator:"\n;\n")
                    .replacingOccurrences(of:"__NEKO_DOWNLOAD__",with:fragment("download:request=>","progress:(_,seconds,duration)=>"))
                    .replacingOccurrences(of:"__NEKO_TOOLS__",with:fragment("const el =","const settle =")+fragment("const btn =","const isHL =") +
                        fragment("const official = item","const identity = item")+fragment("function offerDownload(","function detailDownloads("))
                let embed=try String(contentsOfFile:path+"embedded.css",encoding:.utf8)
                let cfg=WKWebViewConfiguration()
                cfg.websiteDataStore = .nonPersistent()
                cfg.mediaTypesRequiringUserActionForPlayback=[]
                let handler=OfflineScheme()
                cfg.setURLSchemeHandler(handler,forURLScheme:OfflineScheme.scheme)
                cfg.userContentController.addUserScript(WKUserScript(source:try String(contentsOfFile:path+"guard.js",encoding:.utf8),injectionTime:.atDocumentStart,forMainFrameOnly:false))
                cfg.userContentController.addUserScript(WKUserScript(source:try String(contentsOfFile:path+"remote.js",encoding:.utf8),injectionTime:.atDocumentStart,forMainFrameOnly:false))
                let view=WKWebView(frame:NSRect(x:0,y:0,width:920,height:620),configuration:cfg)
                let window=OffscreenWindow(contentRect:NSRect(x:-9000,y:-9000,width:920,height:620),styleMask:.borderless,backing:.buffered,defer:false)
                window.ignoresMouseEvents=true
                window.isExcludedFromWindowsMenu=true
                window.isRestorable=false
                window.alphaValue=0
                window.contentView=view
                NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
                let guardrail=LocalOnly()
                view.navigationDelegate=guardrail
                view.loadHTMLString("""
                  <!DOCTYPE html><html class="still"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src about:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>\(css)</style></head>
                  <body class="watching"><div id="host"></div><script>\(js)</script></body>
                """,baseURL:nil)
                // Under build load WebKit may still be creating its content
                // process. Gate the suite on the actual, isolated test page.
                let deadline=ContinuousClock.now.advanced(by:.seconds(15))
                while true {
                    if !view.isLoading,
                       (try? await view.evaluateJavaScript("document.readyState==='complete' && typeof runAll==='function'")) as? Bool==true {break}
                    guard ContinuousClock.now<deadline else{throw URLError(.timedOut)}
                    try await Task.sleep(for:.milliseconds(80))
                }
                let result=try await view.callAsyncJavaScript("return await runAll()",arguments:[:],in:nil,contentWorld:.page)
                print(result ?? "No results")
                var rows=(result as? String ?? "").split(separator:"\n").map(String.init)
                let captures=ProcessInfo.processInfo.environment["NEKO_MINI_CAPTURES"]
                for width in [960,860,720,480,390,320] {
                    window.setContentSize(NSSize(width:width,height:width<800 ? (width*9/16):550))
                    try await Task.sleep(for:.milliseconds(140))
                    let scenes=width<800 ? ["vídeo","juntos","transmitir","descargas","pausa","ajustes","siguiente","error","cine","final","cargando","intro","alerta"] : ["vídeo","juntos","transmitir","descargas"]
                    for scene in scenes {
                        let report=try await view.callAsyncJavaScript("""
                            try {return await checkMini(size, scene, embed)}
                            catch(e){return 'FAIL  '+scene+' at '+size+' · '+e.message}
                            """, arguments:["size":width,"scene":scene,"embed":embed],in:nil,contentWorld:.page) as? String ?? "FAIL no result"
                        rows.append(report)
                        print(report)
                        if let captures {
                            let image=try await view.takeSnapshot(configuration:nil)
                            let bytes=NSBitmapImageRep(data:image.tiffRepresentation!)?.representation(using:.png,properties:[:])
                            try bytes?.write(to:URL(fileURLWithPath:captures).appendingPathComponent("mini-\(width)-\(scene).png"))
                        }
                    }
                }
                _=try await view.evaluateJavaScript("dispose?.();void 0")
                window.setContentSize(NSSize(width:960,height:540))
                guardrail.localFixture=true
                guard let url=handler.grant(URL(fileURLWithPath:CommandLine.arguments[2])) else {throw URLError(.cannotOpenFile)}
                let local=try [path+"catalog.js",path+"routing.js",path+"icons.js",path+"cinema.js",path+"advance.js",path+"pocketCore.js",path+"pocketJapanese.js",path+"pocketArt.js",path+"pocket.js",path+"player.js","local.js"].map{try String(contentsOfFile:$0,encoding:.utf8)}.joined(separator:"\n;\n")
                view.loadHTMLString("""
                  <!DOCTYPE html><html class="still"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src neko-media:; style-src 'unsafe-inline'; script-src 'unsafe-inline'"><style>\(css)</style></head>
                  <body class="watching"><div id="host" class="playerHost"></div><script>globalThis.testing=true;\(local)</script></body>
                """,baseURL:URL(string:"https://jkanime.net/"))
                for _ in 0..<80 where view.isLoading {try await Task.sleep(for:.milliseconds(70))}
                for scene in ["película","episodio","error","mini"] {
                    if scene=="mini" {window.setContentSize(NSSize(width:320,height:180))}
                    let report=try await view.callAsyncJavaScript("""
                        try {return await checkLocal(url,scene)}
                        catch(e){return 'FAIL  '+scene+' local · '+e.message}
                        """,arguments:["url":url.absoluteString,"scene":scene],in:nil,contentWorld:.page) as? String ?? "FAIL no result"
                    rows.append(report)
                    print(report)
                    if let captures {
                        let image=try await view.takeSnapshot(configuration:nil)
                        let bytes=NSBitmapImageRep(data:image.tiffRepresentation!)?.representation(using:.png,properties:[:])
                        try bytes?.write(to:URL(fileURLWithPath:captures).appendingPathComponent("local-\(scene).png"))
                    }
                }
                _=try await view.evaluateJavaScript("disposeLocal?.();void 0")
                handler.revoke()
                window.orderOut(nil)
                let good=rows.filter{$0.hasPrefix("OK ")}.count
                print("Tests passed \(good)/\(rows.count). External navigations blocked \(guardrail.blocked).")
                guard !rows.isEmpty,good==rows.count,guardrail.blocked==0 else { exit(1) }
                exit(0)
            }catch{print((error as NSError).userInfo);exit(2)}
        }
        app.run()
    }
}
