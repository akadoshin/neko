import AppKit
import WebKit

private final class OffscreenWindow:NSWindow {
    override var isVisible:Bool {true}
    override var occlusionState:NSWindow.OcclusionState { .visible }
}

@main struct Test {
    @MainActor static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {
                let cfg=WKWebViewConfiguration()
                cfg.websiteDataStore = .nonPersistent()
                cfg.mediaTypesRequiringUserActionForPlayback=[]
                for script in ["guard.js","remote.js"] {
                    let source=try String(contentsOfFile:"../../Resources/"+script,encoding:.utf8)
                    cfg.userContentController.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentStart,forMainFrameOnly:false,in:.defaultClient))
                }
                let view=WKWebView(frame:NSRect(x:0,y:0,width:640,height:360),configuration:cfg)
                let window=OffscreenWindow(contentRect:NSRect(x:-9000,y:-9000,width:640,height:360),styleMask:.borderless,backing:.buffered,defer:false)
                window.ignoresMouseEvents=true
                window.isExcludedFromWindowsMenu=true
                window.isRestorable=false
                window.alphaValue=0
                window.contentView=view
                NotificationCenter.default.post(name:NSWindow.didChangeOcclusionStateNotification,object:window)
                guard let url=URL(string:CommandLine.arguments[1]),url.host=="127.0.0.1" else {exit(1)}
                @MainActor func open(_ target:URL) async throws {
                    view.load(URLRequest(url:target))
                    for _ in 0..<300 {
                        try await Task.sleep(for:.milliseconds(50))
                        if view.url==target && !view.isLoading {return}
                    }
                    throw URLError(.timedOut)
                }
                try await open(url)
                let isolated=try await view.callAsyncJavaScript("return !!frames[0] && !window.NekoFrameGate && !frames[0].NekoFrameGate",arguments:[:],in:nil,contentWorld:.page)
                guard isolated as? Bool == true else {print("FAIL Page-world isolation");exit(1)}
                let script=try String(contentsOfFile:"probe.js",encoding:.utf8)
                let result=try await view.callAsyncJavaScript(script+"\nreturn await runGateProbe()",arguments:[:],in:nil,contentWorld:.defaultClient)
                print(result ?? "Missing result")
                guard let report=result as? String,report.hasSuffix("COMPLETE") else {exit(1)}
                try await open(url.appendingPathComponent("visual"))
                let probe=try String(contentsOfFile:"visual.js",encoding:.utf8)
                @MainActor func run(_ method:String,_ world:WKContentWorld) async throws {
                    let outcome=try await view.callAsyncJavaScript(probe+"\nreturn await "+method,arguments:[:],in:nil,contentWorld:world)
                    guard outcome as? String == "OK" else {print("FAIL",method,outcome ?? "No result");exit(1)}
                }
                var passed=true
                for stage in ["clean","injected","seek"] {
                    if stage=="injected" {try await run("injectArt()",.page)}
                    try await run("verifyVideo('\(stage)')",.defaultClient)
                    if try await !inspect(view,stage) {passed=false}
                }
                exit(passed ? 0:1)
            } catch {print("FAIL",error);exit(1)}
        }
        app.run()
    }
}

@MainActor private func inspect(_ view:WKWebView,_ stage:String) async throws -> Bool {
    let config=WKSnapshotConfiguration()
    config.afterScreenUpdates=true
    let snapshot=try await view.takeSnapshot(configuration:config)
    guard let bytes=snapshot.tiffRepresentation,let pixels=NSBitmapImageRep(data:bytes) else {return false}
    if let dir=ProcessInfo.processInfo.environment["NEKO_GATE_SHOTS"] {
        let output=URL(fileURLWithPath:dir,isDirectory:true)
        try FileManager.default.createDirectory(at:output,withIntermediateDirectories:true)
        try pixels.representation(using:.png,properties:[:])?.write(to:output.appendingPathComponent(stage+".png"))
    }
    func color(_ x:Int,_ y:Int)->NSColor {
        pixels.colorAt(x:x*pixels.pixelsWide/640,y:y*pixels.pixelsHigh/360)?.usingColorSpace(.sRGB) ?? .black
    }
    func lime(_ pixel:NSColor)->Bool {
        pixel.greenComponent>0.75 && pixel.greenComponent-max(pixel.redComponent,pixel.blueComponent)>0.45
    }
    var green=0,pink=0,count=0
    for y in stride(from:6,to:124,by:6) {
        for x in stride(from:412,to:638,by:6) {
            let pixel=color(x,y)
            if lime(pixel) {green+=1}
            if min(pixel.redComponent,pixel.blueComponent)-pixel.greenComponent>0.45 {pink+=1}
            count+=1
        }
    }
    let control=color(30,330)
    let cyan=control.greenComponent>0.75 && control.blueComponent>0.75 && control.redComponent<0.25
    let border=stride(from:4,to:640,by:8).allSatisfy{lime(color($0,4)) && lime(color($0,356))} &&
        stride(from:4,to:360,by:8).allSatisfy{lime(color(4,$0)) && lime(color(636,$0))}
    let ok=cyan && border && green==count && pink==0
    print(ok ? "OK":"FAIL",stage,"green",green,"of",count,"overlay",pink,"app controls",cyan,"full frame",border)
    return ok
}
