import SwiftUI
import WebKit
struct Checks { @MainActor static func run(_ b:Browser) async {} }
struct ServiceButton:ButtonStyle { var accent:Bool; func makeBody(configuration: Configuration) -> some View {configuration.label} }
struct ChannelVideo { init?(_ url:String) {} }
struct ChannelView:View {
 init(video:ChannelVideo,title:String,resume:Int,startPaused:Bool,mini:Bool,onMini:()->Void,onCast:()->Void,onEvent:(String,Double,Double)->Void,onClose:()->Void){}
 var body: some View { Color.blue }
}
@MainActor final class Browser:ObservableObject {
 struct Request:Identifiable {
  var url=""; var id=UUID();var title="";var resume=0;var startPaused=false
 }
 let view: WKWebView = {
    let config=WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    config.mediaTypesRequiringUserActionForPlayback = []
    return WKWebView(frame:.zero,configuration:config)
 }()
 @Published var activeChannel:Request?
 @Published var mini=false
 @Published var error:String?
 var seen=[String]()
 func channelEvent(_ request:Request,type:String,seconds:Double,duration:Double){}
 func closeChannel(_ request:Request){}
 func setMini(_ on:Bool){mini=on}
 func start(force:Bool=false){}
 func command(_ key:String) { seen.append(key) }
}
@MainActor final class Window:NSWindow {
 override var isVisible:Bool { true }
 override var occlusionState:NSWindow.OcclusionState { .visible }
}
@main @MainActor struct Test {
 static var n=0
 static func check(_ ok:Bool, _ label:String) {
    if !ok { print("ERROR",label);exit(1) }
    n+=1
    print("OK",label)
 }
 static func run() async throws {
    let b=Browser()
    let id="local.neko.mini.tests.\(ProcessInfo.processInfo.processIdentifier)"
    let prefs=UserDefaults(suiteName:id)!
    defer {prefs.removePersistentDomain(forName:id)}
    prefs.removePersistentDomain(forName:id)
    let area=NSScreen.main!.visibleFrame
    let w=Window(contentRect:NSRect(x:area.minX+20,y:area.minY+20,width:990,height:610),styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
    w.titleVisibility = .hidden
    w.titlebarAppearsTransparent=true
    w.isReleasedWhenClosed=false
    let shell=NSHostingView(rootView: Shell(b:b))
    shell.sizingOptions=[.minSize]
    w.contentView=shell
    w.alphaValue=0
    w.ignoresMouseEvents=true
    w.orderBack(nil)
    let base=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
    b.view.loadFileURL(base.appendingPathComponent("video.html"),allowingReadAccessTo:base)
    for _ in 0..<50 {
        if !b.view.isLoading { break }
        try await Task.sleep(for:.milliseconds(100))
    }
    let session=try await b.view.callAsyncJavaScript("""
      const video = document.querySelector("video")
      window.pauseEvents = 0
      video.addEventListener("pause",()=>pauseEvents++)
      window.media = video
      window.id = Math.random()
      video.muted = true
      await video.play()
      return window.id
    """,arguments:[:],in:nil,contentWorld:.page)
    var last=0.0
    func verify(_ label:String) async throws {
        try await Task.sleep(for:.milliseconds(650))
        let value=try await b.view.callAsyncJavaScript("""
        return {id:window.id,same:window.media===document.querySelector('video'),current:media.currentTime,pauses:pauseEvents,playing:!media.paused,ready:media.readyState,width:innerWidth,height:innerHeight}
        """,arguments:[:],in:nil,contentWorld:.page)
        guard let result=value as? [String:Any],let current=result["current"] as? Double else { exit(2) }
        print(label,result)
        check(result["same"] as? Bool == true && result["id"] as? Double == session as? Double,label+" · The same video element")
        check(result["pauses"] as? Int == 0 && result["playing"] as? Bool == true && current>last,label+" · Progress without pause")
        last=current
    }
    try await verify("Inicio")
    b.setMini(true)
    try await verify("Miniatura")
    w.setFrame(NSRect(x:area.minX+40,y:area.minY+20,width:320,height:180),display:true)
    NotificationCenter.default.post(name:NSWindow.didEndLiveResizeNotification,object:w)
    try await verify("Redimensionar")
    b.setMini(false)
    try await verify("Restaurar")
    b.setMini(true)
    try await verify("Repeat floating player")
    b.setMini(false)
    try await verify("Back to normal size")
    print("PASS",n)
    w.orderOut(nil)
 }
 static func main() {
   let app=NSApplication.shared
   app.setActivationPolicy(.prohibited)
   Task { @MainActor in
    do {try await run();exit(0)}catch{print(error);exit(2)}
   }
   app.run()
 }
}
