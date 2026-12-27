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
 let view=WKWebView()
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
 override var isVisible:Bool { false }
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
    b.view.loadHTMLString("""
        <html><style>body{margin:0;background:black;color:white}</style>
        <body>Test<script>window.session = 92118</script></body></html>
        """,baseURL:nil)
    func step(_ label:String) async {
        try? await Task.sleep(for:.milliseconds(260))
        w.contentView?.layoutSubtreeIfNeeded()
        print(label,w.frame,"min",w.minSize,"max",w.maxSize,"aspect",w.aspectRatio,"inc",w.resizeIncrements,"web",b.view.frame)
    }
    await step("START")
    let normal=w.frame,behavior=w.collectionBehavior,level=w.level,wasHidden=w.standardWindowButton(.closeButton)?.isHidden, ratio=w.aspectRatio
    check(b.view.window===w,"Vista enlazada inicialmente")
    b.setMini(true)
    await step("ENTER")
    check(b.view.window===w,"Mismo visor")
    check(w.level == .floating && w.collectionBehavior.contains([.canJoinAllSpaces,.fullScreenAuxiliary]),"Nivel flotante y espacios")
    check(w.frame.size==NSSize(width:440,height:248),"Tamaño de entrada")
    check(b.view.frame.size==w.frame.size,"Sin recorte")
    check(w.minSize==NSSize(width:320,height:180)&&w.maxSize==NSSize(width:720,height:405),"Límites")
    check(w.standardWindowButton(.closeButton)?.isHidden==true,"Botones ocultos")
    let theme=w.contentView!.superview!
    let titleY=theme.isFlipped ? 13 : theme.frame.height-13
    let left=theme.hitTest(NSPoint(x:60,y:titleY))
    let right=theme.hitTest(NSPoint(x:400,y:titleY))
    check(left?.mouseDownCanMoveWindow==true,"Arrastre nativo en el borde superior")
    check(right===b.view || right?.isDescendant(of:b.view)==true,"Controles del visor libres a la derecha")
    
    let newBox=NSRect(x:area.minX+12,y:area.minY+10,width:320,height:180)
    w.setFrame(newBox,display:false)
    NotificationCenter.default.post(name:NSWindow.didEndLiveResizeNotification,object:w)
    await step("RESIZE")
    b.setMini(false)
    await step("EXIT")
    check(w.level==level && w.collectionBehavior==behavior && ratio==w.aspectRatio,"Nivel y proporción recuperados")
    check(w.frame==normal,"Recuperar geometría")
    check(w.standardWindowButton(.closeButton)?.isHidden==wasHidden,"Recuperar controles")
    check(prefs.string(forKey:"miniWindowFrame").map(NSRectFromString)==newBox,"Guardar posición de mini")
    b.setMini(true)
    await step("REENTER")
    check(w.frame==newBox,"Recuperar posición de mini")
    b.activeChannel=Browser.Request()
    await step("CHANNEL")
    check(w.frame.size.width>=424 && w.frame.size.height>=239,"Ajuste del canal")
    b.activeChannel=nil
    b.setMini(false)
    await step("NORMAL")
    check(w.frame==normal,"Recuperar al salir del canal")
    let other=NSWindow(contentRect:.zero,styleMask:[],backing:.buffered,defer:false)
    NotificationCenter.default.post(name:NSWindow.didEnterFullScreenNotification,object:other)
    check(b.seen.isEmpty,"Filtrar ventana ajena")
    b.setMini(true)
    await step("COMPACT")
    NotificationCenter.default.post(name:NSWindow.willEnterFullScreenNotification,object:w)
    await step("SYSTEM FULL")
    check(w.frame==normal && !b.mini,"Salida al solicitar pantalla completa")
    let session=try await b.view.evaluateJavaScript("window.session")
    check(session as? Int==92118,"Página sin recarga")
    let removed=NSRect(x:-11000,y:-2300,width:640,height:360)
    let moved=FloatingWindow.Host.compactFrame(removed,area:area,minimum:FloatingWindow.minimum(channel:false))
    check(area.contains(moved),"Cambio de monitor")
    b.setMini(true)
    await step("FINAL MINI")
    NotificationCenter.default.post(name:NSWindow.willCloseNotification,object:w)
    check(w.frame==normal && w.level==level,"Cierre con geometría normal")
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
