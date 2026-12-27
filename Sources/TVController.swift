import SwiftUI
import WebKit

private final class TVPanel:NSPanel {
    override var canBecomeKey:Bool {true}
    override var canBecomeMain:Bool {false}
    weak var owner:TVController?
    override func cancelOperation(_ sender:Any?) {
        if owner?.output.active==true {owner?.restore()} else {orderOut(nil)}
    }
    override func keyDown(with e:NSEvent){
        if let owner,let b=owner.browser,(owner.output.active || b.wireless),
           e.modifierFlags.intersection([.command,.control,.option,.shift]).isEmpty {
            switch e.keyCode {
            case 49:if !e.isARepeat {b.command("toggle")};return
            case 123:b.command("rewind");return
            case 124:b.command("forward");return
            case 53:cancelOperation(nil);return
            default:break
            }
        }
        super.keyDown(with:e)
    }
}

@MainActor final class TVController:ObservableObject {
    let output:TVWindow
    private(set) weak var browser:Browser?
    private(set) var panel:NSPanel?
    private var transition:Task<Void,Never>?
    @Published private(set) var busy=false
    @Published private(set) var compact=false
    @Published private(set) var message=""
    @Published private(set) var original:CGDirectDisplayID?
    init(output:TVWindow?=nil){self.output=output ?? TVWindow()}
    var controlScreen:NSScreen? {
        guard let target=output.target.flatMap(TVWindow.identifier) else{return nil}
        return output.screens.first { TVWindow.identifier($0)==original && original != target }
            ?? output.screens.first { TVWindow.identifier($0) != target }
    }
    func attach(_ b:Browser){
        browser=b
        output.onRestore={ [weak self] in
            guard let self else{return}
            self.compact=false
            self.browser?.presentationChanged(false)
            self.original=self.browser?.view.window?.screen.flatMap(TVWindow.identifier)
        }
        b.onDisplay={ [weak self] event in
            switch event {
            case .open:self?.show()
            case .restore:self?.restore()
            case .stop:self?.close()
            }
        }
    }
    func show(){
        guard let b=browser,b.watching,b.ready else{return}
        message="";compact=false
        if !output.active { original=b.view.window?.screen.flatMap(TVWindow.identifier) }
        if panel==nil {
            let w=TVPanel(contentRect:NSRect(x:0,y:0,width:388,height:425),styleMask:.borderless,backing:.buffered,defer:false)
            w.owner=self
            w.title=NekoLanguage.text("Cast from Neko")
            w.isOpaque=false;w.backgroundColor = .clear
            w.isReleasedWhenClosed=false;w.hasShadow=true
            w.isRestorable=false;w.isMovableByWindowBackground=true
            w.level = .floating;w.hidesOnDeactivate=false
            w.collectionBehavior=[.moveToActiveSpace,.fullScreenAuxiliary,.ignoresCycle]
            let root=TVControls(controller:self,output:output,b:b,desk:b.desk)
                .fixedSize()
                .background(GeometryReader {g in
                    Color.clear.onChange(of:g.size,initial:true){[weak self,weak w] _,size in
                        DispatchQueue.main.async {
                            if self?.panel === w {self?.size(size)}
                        }
                    }
                })
            let host=NSHostingView(rootView:root)
            host.sizingOptions=[.preferredContentSize,.intrinsicContentSize]
            w.contentView=host
            panel=w
            size(host.fittingSize)
        }
        place(on:controlScreen ?? b.view.window?.screen)
        #if !CHECKS
        NSApp.activate(ignoringOtherApps:true)
        #endif
        panel?.makeKeyAndOrderFront(nil)
    }
    private func size(_ size:CGSize){
        guard let w=panel,size.height>0,size.width>0 else{return}
        var frame=w.frame
        frame.origin.y=frame.maxY-ceil(size.height)
        frame.size=NSSize(width:ceil(size.width),height:ceil(size.height))
        #if !CHECKS
        if let area=w.screen?.visibleFrame {
            frame.origin.y=max(area.minY,min(area.maxY-frame.height,frame.minY))
        }
        #endif
        if w.frame != frame {w.setFrame(frame,display:true)}
    }
    private func place(on screen:NSScreen?){
        guard let panel else{return}
        #if CHECKS
        panel.setFrameOrigin(NSPoint(x:-12000,y:-12000))
        #else
        guard let area=(screen ?? NSScreen.main)?.visibleFrame else{return}
        let x=output.active ? area.minX+26 : max(area.minX,area.maxX-panel.frame.width-26)
        panel.setFrameTopLeftPoint(NSPoint(x:x,
                                          y:min(area.maxY,max(area.minY+panel.frame.height,area.maxY-36))))
        #endif
    }
    func hide(){panel?.orderOut(nil)}
    func collapse(){
        if output.active {compact.toggle()} else {hide()}
    }
    func restore(){
        transition?.cancel();transition=nil;busy=false
        let returning=output.active
        output.restore()
        if returning {
            hide()
            #if !CHECKS
            if let w=browser?.view.window,w.isVisible {w.makeKeyAndOrderFront(nil)}
            #endif
        }
        message=""
    }
    func close(){
        if panel==nil && !busy && !output.active {return}
        restore()
        hide()
        panel?.contentView=nil;panel=nil
        original=nil
    }
    func send(to screen:NSScreen){
        guard let b=browser,b.ready,b.watching,!b.wireless,let window=b.view.window,
              let dest=TVWindow.identifier(screen),!busy else{return}
        message="";busy=true;compact=false
        let wasMini=b.mini
        let wasFull=window.styleMask.contains(.fullScreen)
        if wasMini {b.setMini(false)}
        if wasFull {window.toggleFullScreen(nil)}
        // Restore mini player bounds and leave the full-screen space before
        // capturing player geometry.
        transition=Task { @MainActor [weak self,weak b,weak window] in
            do {
                if wasMini || wasFull {
                    for _ in 0..<50 {
                        try await Task.sleep(for:.milliseconds(80))
                        guard let window else{break}
                        if !window.styleMask.contains(.fullScreen) && window.maxSize.width>FloatingWindow.maximum.width {break}
                    }
                    try await Task.sleep(for:.milliseconds(260))
                }
                try Task.checkCancellation()
            }catch{return}
            guard let self else{return}
            self.busy=false
            guard let b,let window,b.watching,b.ready,!b.mini,!b.wireless,window === b.view.window,
                  let live=self.output.screens.first(where:{TVWindow.identifier($0)==dest}),
                  self.output.present(window,on:live) else{
                self.message=NekoLanguage.text("Couldn't move the window. Check the connection and select the display again.")
                return
            }
            b.presentationChanged(true)
            self.place(on:self.controlScreen)
            self.panel?.makeKeyAndOrderFront(nil)
        }
    }
    func picker(){
        guard let b=browser,b.watching,b.supportsAirPlay || b.wireless else{return}
        if output.active {restore()}
        hide()
        #if !CHECKS
        b.view.window?.makeKeyAndOrderFront(nil)
        #endif
        b.command("pickAirPlay")
    }
    enum Settings:String {
        case screens="com.apple.Displays-Settings.extension"
        case sound="com.apple.Sound-Settings.extension"
        var url:URL { URL(string:"x-apple.systempreferences:"+rawValue)! }
    }
    func settings(_ value:Settings){
        #if !CHECKS
        if !NSWorkspace.shared.open(value.url) {
            message=NekoLanguage.text("Open System Settings and select ")+(value == .screens ? NekoLanguage.text("Displays."):NekoLanguage.text("Sound → Output."))
        }
        #endif
    }
    static var chrome:URL? {NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome")}
    static var castPage:URL? {
        guard let page=Bundle.main.url(forResource:"Cast",withExtension:"html"),
              var components=URLComponents(url:page,resolvingAgainstBaseURL:false) else {return nil}
        components.fragment=NekoLanguage.current
        return components.url
    }
    func chromeCast(){
        guard let app=Self.chrome,let page=Self.castPage,page.isFileURL else{
            message=NekoLanguage.text("This option requires Google Chrome and Neko's casting page.")
            return
        }
        #if !CHECKS
        hide()
        // Open only the bundled page. Exclude episode identifiers and session
        // parameters from this URL.
        NSWorkspace.shared.open([page],withApplicationAt:app,configuration:.init()){[weak self] _,error in
            if error != nil {Task { @MainActor in
                self?.show()
                self?.message=NekoLanguage.text("Chrome couldn't open the casting view.")
            }}
        }
        #endif
    }
}
