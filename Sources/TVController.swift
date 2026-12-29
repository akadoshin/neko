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
        if let owner,let b=owner.browser,(owner.output.active || b.wireless || owner.casting),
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
    #if !CHECKS
    weak var handset:Handset?
    weak var pairedRoom:DuoRoom?
    private var episodeToken=UUID()
    private var remoteSticker: (String,Int,Date)?
    #endif
    let output:TVWindow
    private(set) weak var browser:Browser?
    private(set) var panel:NSPanel?
    private var transition:Task<Void,Never>?
    @Published var receivers=[TVRenderer]()
    @Published var searching=false
    @Published var destination:TVRenderer?
    @Published var preparation=""
    @Published var fraction=0.0
    @Published var casting=false
    @Published var position=0
    @Published var total=0
    @Published var stopped=false
    private var discovery:Task<Void,Never>?
    private var warm:Task<Prepared?,Never>?
    private var expiry:Task<Void,Never>?
    private var streamOffset=0
    @Published var buffered=0
    @Published var pendingTarget:Int?
    @Published var movingChapter=false
    @Published private(set) var roomMode="solo"
    var inRoom:Bool {roomMode=="watch" || roomMode=="paired"}
    @Published private(set) var partnerWaiting=false
    @Published private(set) var reaction=""
    @Published private(set) var shareable=false
    var pairStatus:(()->(mine:Bool,peer:Bool)?)?
    private var lastTVReaction=Date.distantPast
    private var reactionID=0
    private var clearReaction:Task<Void,Never>?
    private var ignoreEchoUntil=Date.distantPast
    private var lastTick=Date.distantPast
    private var lastMotion=Date.distantPast
    private var endOfEpisode=false
    private var pendingEpisode=false
    private var switchingStream=false
    var changing:Bool {pendingTarget != nil || movingChapter}
    private struct Prepared {
        let worker:TVEncoder
        let job:TVMedia
        let expected:Double
    }
    private var transmission:Task<Void,Never>?
    private var instruction:Task<Void,Never>?
    #if !CHECKS
    private var previousScheduling:WKPreferences.InactiveSchedulingPolicy?
    #endif
    private var operation:UUID? {
        didSet {
            #if !CHECKS
            // The TV owns the decoder, but the room clock still lives in WebKit.
            // Restore the prior power policy as soon as the receiver is released.
            guard let preferences=browser?.view.configuration.preferences else{return}
            if operation != nil && oldValue==nil {
                previousScheduling=preferences.inactiveSchedulingPolicy
                preferences.inactiveSchedulingPolicy = .none
            }else if operation==nil,let previousScheduling {
                preferences.inactiveSchedulingPolicy=previousScheduling
                self.previousScheduling=nil
            }
            #endif
        }
    }
    private var activity:NSObjectProtocol?
    private var encoder:TVEncoder?
    private var relay:TVRelay?
    @Published private(set) var receiverAddress=""
    private var web:TVBrowser?
    private var stream:String?
    private var media:TVMedia?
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
        b.onTVScreenChange={ [weak self] token in
            if let self,operation != nil,token==nil || token==operation {close()}
        }
        b.onTVEvent={ [weak self,weak b] token,sample in
            guard let self,operation==token,destination != nil else{return}
            if let sample {
                if !movingChapter {b?.onDuo?("pulse",sample)}
            }
            else if !casting {return}
            else if instruction==nil {chapter(true,approved:true)}
            else {pendingEpisode=true}
        }
        b.onTVIntent={ [weak self,weak b] explicit in
            guard let self,let b,!output.active,!b.wireless,destination==nil,!busy else{return}
            // A fresh session gets no speculative network traffic unless the
            // viewer points at Cast. Never send to a receiver without a tap.
            let recent=Date().timeIntervalSince1970-UserDefaults.standard.double(forKey:"nekoLastDirectTV")
            guard explicit || (0...1800).contains(recent) else{return}
            preheat(b)
        }
        b.onTVCommand={ [weak self] key in
            guard let self,self.casting else{return false}
            switch key {
            case "cast":self.show()
            case "next":self.chapter(true)
            case "previous":self.chapter(false)
            case "forward":self.adjust(10)
            case "rewind":self.adjust(-10)
            case "pause":self.drive(.pause)
            case "toggle":self.drive(self.stopped ? .play:.pause)
            default:return false
            }
            return true
        }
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
        guard let b=browser,b.watching || casting,b.ready else{return}
        if destination==nil {message=""}
        compact=false
        if !output.active && !b.wireless && destination==nil && b.activeChannel==nil {scan();preheat(b)}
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
                    Color.clear.onChange(of:g.size,initial:true){[weak self,weak w] _,_ in
                        DispatchQueue.main.async {
                            // A route change may already have replaced the device list.
                            // Measure the current host instead of replaying stale geometry.
                            if let w,self?.panel === w,let host=w.contentView {self?.size(host.fittingSize)}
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
    func hide(){
        if destination==nil && warm != nil {endCast()}
        discovery?.cancel();discovery=nil;searching=false
        panel?.orderOut(nil)
    }
    func collapse(){
        if output.active || casting {compact.toggle()} else {hide()}
    }
    func restore(){
        transition?.cancel();transition=nil;busy=false
        if destination != nil {endCast(resume:true);hide()}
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
        if operation != nil {endCast()}
        if panel==nil && !busy && !output.active {return}
        restore()
        hide()
        panel?.contentView=nil;panel=nil
        original=nil
    }
    func send(to screen:NSScreen){
        guard destination==nil,let b=browser,b.ready,b.watching,!b.wireless,let window=b.view.window,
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
            if let host=self.panel?.contentView {self.size(host.fittingSize)}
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

extension TVController {
    func scan(){
        guard !searching,destination==nil else{return}
        searching=true
        receivers=[]
        discovery=Task { [weak self] in
            #if CHECKS
            let devices=[TVRenderer]()
            #else
            let devices=await TVRenderer.discover()
            #endif
            guard !Task.isCancelled,let self else{return}
            receivers=devices
            searching=false
        }
    }

    private var mediaTitle:String {
        label(browser?.desk.television ?? browser?.desk.current)
    }
    private func label(_ item:PlaybackDesk.Item?)->String {
        guard let item,UserDefaults.standard.object(forKey:"showNekoTitles") as? Bool != false else{return "Neko"}
        return ["Neko",item.title,item.label].filter{!$0.isEmpty}.joined(separator:" · ")
    }
    private func preheat(_ b:Browser) {
        #if !CHECKS
        guard warm==nil,operation==nil,TVEncoder.executable != nil else{return}
        let token=UUID()
        operation=token
        warm=Task { [weak self,weak b] in
            do {
                guard let b,let info=try await b.localTV("warm",id:token) as? [String:Any],
                      let expected=info["expected"] as? Double,expected>0,expected<=86400,
                      let raw=info["url"] as? String,let url=URL(string:raw),
                      info["reason"] as? String=="direct",OfflineTransfer.allowed(url,forTV:true),
                      self?.operation==token else{return nil}
                let job=try TVMedia()
                let worker=TVEncoder(folder:job.folder,offset:max(0,min(Int(expected)-1,info["seconds"] as? Int ?? 0)))
                try await worker.start(source:url,expected:expected)
                try Task.checkCancellation()
                return Prepared(worker:worker,job:job,expected:expected)
            }catch{return nil}
        }
        expiry=Task { [weak self] in
            do {try await Task.sleep(for:.seconds(26))}catch{return}
            if let self,self.operation==token,self.destination==nil {self.endCast()}
        }
        #endif
    }
    func transmit(_ tv:TVRenderer,browserOutput:Bool=false){
        guard let b=browser,b.watching,b.ready,b.activeChannel==nil,!b.wireless,!output.active,!busy,destination==nil else{return}
        let token=operation ?? UUID()
        expiry?.cancel();expiry=nil
        operation=token;destination=tv;message="";fraction=0
        preparation=NekoLanguage.text("Preparing playback…")
        transmission=Task { [weak self,weak b] in
            guard let self,let b else{return}
            // A cold TV launch can take longer than WebKit's idle interval.
            // Allow only one pending preflight and stop once receiver ticks take over.
            let preflight=Task { [weak self,weak b] in
                while !Task.isCancelled,let self,let b,self.operation==token,!self.casting,b.ready {
                    _=try? await b.view.callAsyncJavaScript("return !!globalThis.nekoTVSession",
                        arguments:[:],in:nil,contentWorld:b.world)
                    do {try await Task.sleep(for:.seconds(3))}catch{return}
                }
            }
            defer{preflight.cancel()}
            do {
                if browserOutput {warm?.cancel();warm=nil}
                let prepared=await warm?.value
                try Task.checkCancellation()
                if browserOutput {
                    guard TVEncoder.executable != nil,let base=Bundle.main.resourceURL else{throw TVFailure.unsupported}
                    let page=TVBrowser(root:base)
                    web=page
                    page.onInput={ [weak self,weak page] input in
                        guard let self,let page,self.web===page,self.operation==token else{return false}
                        return self.remote(input,token:token,page:page)
                    }
                    let address=try await page.open(tv)
                    try Task.checkCancellation()
                    receiverAddress=address
                    page.present(on:tv,address:address)
                    preparation=NekoLanguage.text("Open on the TV browser")
                }
                try Task.checkCancellation()
                warm=nil
                activity=ProcessInfo.processInfo.beginActivity(options:[.userInitiated,.idleSystemSleepDisabled],reason:"Neko TV")
                var classic:URL?
                if let prepared,!prepared.worker.failed {
                    media=prepared.job
                    encoder=prepared.worker
                    total=Int(prepared.expected.rounded())
                }else{
                    guard let info=try await b.localTV("source",id:token) as? [String:Any],
                          let expected=info["expected"] as? Double,expected>0,expected<=86400 else{throw TVFailure.unsupported}
                    try Task.checkCancellation()
                    let job=try TVMedia()
                    media=job
                    job.update={ [weak self] label,value in
                        guard let self,self.operation==token,self.stream==nil else{return}
                        self.preparation=NekoLanguage.text(label);self.fraction=value
                    }
                    let source:URL
                    if info["reason"] as? String=="library" {
                        source=try await job.library(b.offline)
                    }else{
                        guard info["reason"] as? String=="direct",let address=info["url"] as? String,
                              let address=URL(string:address),OfflineTransfer.allowed(address,forTV:true) else{throw TVFailure.unsupported}
                        source=address
                    }
                    let requested=max(0,min(Int(expected)-1,info["seconds"] as? Int ?? 0))
                    total=Int(expected.rounded())
                    if TVEncoder.executable != nil {
                        preparation=NekoLanguage.text("Converting for TV")
                        let worker=TVEncoder(folder:job.folder,offset:requested,browserOutput:browserOutput)
                        encoder=worker
                        do {
                            try await worker.start(source:source,expected:expected)
                        }catch {
                            worker.stop()
                            try Task.checkCancellation()
                            encoder=nil
                        }
                    }
                    if encoder==nil && browserOutput {throw TVFailure.unsupported}
                    if encoder==nil {
                        let input=source.isFileURL ? source:try await job.receive(source)
                        classic=try await job.fileForTV(input,expected:expected)
                    }
                }
                try Task.checkCancellation()
                media?.update=nil
                if let web {
                    preparation=NekoLanguage.text("Open on the TV browser")
                    for _ in 0..<600 where !web.ready {try await Task.sleep(for:.milliseconds(250))}
                    guard web.ready else{throw TVFailure.timedOut}
                    receiverAddress=""
                }
                preparation=NekoLanguage.text("Connecting…");fraction=0
                guard !b.wireless,let start=try await b.localTV("hold",id:token) as? Int else{throw TVFailure.changed}
                try Task.checkCancellation()
                position=start
                await tick(token,waiting:true)
                guard operation==token else{return}
                try Task.checkCancellation()
                var byte:Int64=0
                if let worker=encoder {
                    streamOffset=worker.offset
                    let elapsed=start-worker.offset
                    // The player was advancing during preparation. Let the existing
                    // stream catch up instead of opening a second CDN connection.
                    let ready=browserOutput ? 0:try await worker.catchUp(to:elapsed)
                    if let point=await worker.timeline.point(at:min(elapsed,ready)),elapsed>=0,elapsed<=ready+3 {
                        byte=point.byte;streamOffset+=point.second
                    }else if abs(elapsed)>3,let job=media,let source=worker.source {
                        let newer=TVEncoder(folder:job.folder,offset:max(0,min(start,total-1)),browserOutput:browserOutput)
                        try await newer.start(source:source,expected:Double(total),reusing:worker)
                        try Task.checkCancellation()
                        worker.stop();encoder=newer;streamOffset=newer.offset
                    }
                }
                guard let file=encoder?.output ?? classic else{throw TVFailure.unsupported}
                let server=try TVRelay(file:file,receiver:tv,progressive:encoder != nil && !(browserOutput && encoder?.complete==true),start:byte)
                relay=server
                let url=try await server.open()
                try Task.checkCancellation()
                stream=url
                if let web {
                    web.load(url,title:mediaTitle,duration:total-streamOffset,fragments:server)
                    web.offset=streamOffset
                }else{
                    try await tv.start(url,size:server.size,duration:total-streamOffset,title:mediaTitle,progressive:encoder != nil)
                }
                try await observe(tv,token:token,start:encoder==nil ? start:0)
            }catch{
                guard operation==token else{return}
                switch error {
                case TVFailure.busy:message=NekoLanguage.text("The TV is already playing something.")
                case TVFailure.unsupported:message=NekoLanguage.text("This source cannot be cast directly. Try another copy or use a display.")
                case TVFailure.changed:message=NekoLanguage.text("Playback changed. The TV session ended.")
                case CocoaError.fileWriteOutOfSpace:message=NekoLanguage.text("Not enough free space. Neko keeps 512 MiB in reserve.")
                case let e as LocalizedError:message=e.errorDescription ?? NekoLanguage.text("Couldn't connect to the TV.")
                default:message=NekoLanguage.text("Couldn't connect to the TV.")
                }
                endCast()
            }
        }
    }

    private func observe(_ tv:TVRenderer,token:UUID,start:Int) async throws {
        var deadline=Date().addingTimeInterval(40)
        var failures=0,lastSaved = -10
        while operation==token {
            try await Task.sleep(for:.milliseconds(casting ? (inRoom ? (web == nil ? 430:170):600):360))
            guard operation==token else{return}
            if switchingStream {deadline=Date().addingTimeInterval(40);continue}
            if pendingEpisode,instruction==nil {pendingEpisode=false;chapter(true,approved:true)}
            if instruction != nil && !movingChapter {
                deadline=Date().addingTimeInterval(40)
                if casting {await tick(token,waiting:pendingTarget != nil)}
                continue
            }
            guard let url=stream else{throw TVFailure.changed}
            if let web {
                buffered=min(total,position+web.ahead)
            }else if let encoder {
                let latest=await encoder.timeline.update(encoder.output)
                guard operation==token else{return}
                buffered=min(total,encoder.offset+latest)
            }
            if let encoder,encoder.complete {
                relay?.finish()
                if encoder.failed {throw TVFailure.response}
            }
            let state:String,point:TVRenderer.Position
            do {
                if let web {(state,point)=try web.transport()}
                else {
                    state=try await tv.state()
                    point=try await tv.position()
                }
                failures=0
            }catch{
                failures+=1
                if casting {await tick(token,waiting:true)}
                if case TVFailure.unsupported=error {throw TVFailure.unsupported}
                if failures>=3 {throw TVFailure.timedOut}
                continue
            }
            try Task.checkCancellation()
            guard operation==token else{return}
            if stream != url || switchingStream || (instruction != nil && !movingChapter) {continue}
            if point.url != url && !point.url.isEmpty {throw TVFailure.changed}
            if casting && ["STOPPED","NO_MEDIA_PRESENT"].contains(state){
                if position>=total-4 || (web != nil && (point.second ?? 0)+streamOffset>=total-3) {
                    position=total;stopped=true
                    if !endOfEpisode {
                        endOfEpisode=true
                        if web != nil {deadline=Date().addingTimeInterval(100)}
                        _=try? await browser?.localTV("sync",id:token,seconds:total)
                        guard operation==token else{return}
                        await tick(token,ended:true)
                    }else if web != nil && !movingChapter {
                        await tick(token,ended:true)
                    }
                    guard operation==token else{return}
                    if movingChapter || ((web != nil || inRoom) && Date()<deadline) {continue}
                }
                endCast(stop:false);hide();return
            }
            guard ["PLAYING","PAUSED_PLAYBACK"].contains(state),point.url==url else{
                if casting {await tick(token,waiting:true)}
                if Date()>deadline {throw TVFailure.timedOut}
                continue
            }
            deadline=Date().addingTimeInterval(40)
            if !casting {
                casting=true
                ignoreEchoUntil=Date().addingTimeInterval(2)
                lastMotion=Date()
                UserDefaults.standard.set(Date().timeIntervalSince1970,forKey:"nekoLastDirectTV")
                if start>2 && start<total-2 {
                    position=start;lastSaved=start
                    do {try await tv.drive(.seek(start),owner:url)}
                    catch TVFailure.changed {throw TVFailure.changed}
                    catch {if operation==token {message=NekoLanguage.text("The TV did not accept this control.")}}
                    continue
                }
            }
            endOfEpisode=false
            stopped=state=="PAUSED_PLAYBACK"
            let previousPosition=position
            if let at=point.second {position=min(total,at+streamOffset)}
            if position != previousPosition || stopped {lastMotion=Date()}
            if var item=browser?.desk.television ?? browser?.desk.current {
                item.seconds=Double(position);item.duration=Double(total);item.paused=stopped
                browser?.desk.television=item
            }
            await tick(token,waiting:web?.waiting==true || (!stopped && Date().timeIntervalSince(lastMotion)>2.7))
            guard operation==token,stream==url else{continue}
            if abs(lastSaved-position)>=8 {
                guard let ok=try await browser?.localTV("sync",id:token,seconds:position) as? Bool,ok else{throw TVFailure.changed}
                lastSaved=position
                if roomMode != "solo",browser?.watching==true {
                    _=try? await browser?.localTV("catalog",id:token)
                }
            }
        }
    }
    private func tick(_ token:UUID,waiting:Bool=false,ended:Bool=false) async {
        guard operation==token,let browser else{return}
        let stamp=Date()
        let until=encoder==nil ? total:buffered
        let clock=web.map{Double(streamOffset)+$0.displayTime} ?? Double(position)
        let data:[String:Any]=["seconds":clock,"duration":total,"paused":stopped,"waiting":waiting,
            "seeking":pendingTarget != nil,"ahead":max(0,until-position),"ended":ended,
            "display":true,"remote":true,"commanded":instruction != nil || stamp<ignoreEchoUntil]
        let result=try? await browser.tvRoom("tick",id:token,data:data)
        guard operation==token,stamp>lastTick else{return}
        guard let reply=result as? [String:Any] else{
            // A revoked or replaced profile no longer owns this receiver.
            endCast();hide();return
        }
        lastTick=stamp
        let mode=reply["mode"] as? String ?? "solo"
        if mode != roomMode {roomMode=mode}
        shareable=reply["available"] as? Bool==true
        partnerWaiting=waiting || reply["waiting"] as? Bool==true
        if mode=="solo" {reaction="";reactionID=0;clearReaction?.cancel()}
        if inRoom,let key=reply["sequence"] as? Int,key != reactionID,
           let value=reply["sticker"] as? String,Self.stickers.contains(value){
            reactionID=key;reaction=value
            clearReaction?.cancel()
            clearReaction=Task { [weak self] in
                do {try await Task.sleep(for:.seconds(2.6))}catch{return}
                self?.reaction=""
            }
        }
        web?.partnerWaiting=partnerWaiting && inRoom
        web?.together=mode != "solo"
        web?.sticker=reaction
        web?.stickerID=reactionID
        if let web {
            let item=browser.desk.television ?? browser.desk.current
            let details=reply["display"] as? [String:Any] ?? [:]
            web.checkIn=(inRoom || mode=="sofa") && !ended ? TVBrowser.CheckIn(details["checkIn"]):nil
            var panel=[String:Any]()
            for key in ["avatar","color","guest","guestColor","votes","count"] {
                if let n=details[key] as? Int,(0...99).contains(n){panel[key]=n}
            }
            panel["mode"]=mode
            panel["changing"]=movingChapter || pendingTarget != nil
            panel["vote"]=mode=="watch" && details["canVote"] as? Bool==true
            panel["voted"]=details["voted"] as? Bool==true
            if mode=="paired",let pair=pairStatus?() {
                panel["vote"]=true
                panel["voted"]=pair.mine
                panel["votes"]=(pair.mine ? 1:0)+(pair.peer ? 1:0)
                panel["count"]=2
            }
            panel["reactions"]=mode=="paired" || (mode=="watch" && details["react"] as? Bool==true)
            let series=shareable && item != nil
            panel["hasNext"]=series && item?.next==true
            panel["hasPrevious"]=series && !inRoom && item?.previous==true
            for k in ["next","previous"] {
                if let number=details[k] as? String,number.utf8.count<=10,number.allSatisfy({$0.isNumber || $0=="."}){
                    panel[k]=number
                }
            }
            panel["title"]=item?.title ?? ""
            panel["label"]=item?.label ?? ""
            web.controls=panel
        }
        #if !CHECKS
        offerRemote(reply,waiting:waiting,ended:ended)
        #endif
        guard casting,instruction==nil,!ended else{return}
        // A shared screen has one player. Its check-in can pause or resume
        // that player without giving it a second room clock or seeking it.
        if mode=="sofa",let pause=reply["paused"] as? Bool,pause != stopped {
            drive(pause ? .pause:.play,fromRoom:true)
        }
        guard inRoom else{return}
        if let target=reply["seek"] as? Double,target.isFinite,target>=0,target<Double(total){
            drive(.seek(Int(target.rounded(.down))),fromRoom:true,pauseAfter:reply["paused"] as? Bool)
        }else if let pause=reply["paused"] as? Bool,pause != stopped,stamp>=ignoreEchoUntil.addingTimeInterval(-1.0) {
            drive(pause ? .pause:.play,fromRoom:true)
        }
    }
    static let stickers=Set(TVBrowser.stickers)
    private func remote(_ input:TVBrowser.Input,token:UUID,page:TVBrowser)->Bool {
        guard casting,let b=browser,let owner=stream,owner==page.media,!changing,instruction==nil else{return false}
        func room(_ data:[String:Any]) {
            Task { [weak self,weak b,weak page] in
                guard let self,let b,let page,operation==token,web===page,stream==owner else{return}
                let accepted=try? await b.tvRoom("input",id:token,data:data) as? Bool
                if operation==token,web===page,stream==owner,accepted != true {page.notify("unavailable")}
            }
        }
        switch input {
        case .checkIn(let id,let value):
            guard inRoom || roomMode=="sofa",!endOfEpisode,page.checkIn?.accepts(value,id:id)==true else{return false}
            room(["type":"checkIn","id":id,"value":value])
        case .play,.pause:
            guard !endOfEpisode else{return false}
            drive(input == .play ? .play:.pause)
        case .seek(let seconds):
            guard (0..<total).contains(seconds),!endOfEpisode else{return false}
            seek(seconds)
        case .replay:
            guard !inRoom,endOfEpisode else{return false}
            drive(.seek(0),pauseAfter:false)
        case .next:
            guard page.controls["hasNext"] as? Bool==true else{return false}
            if inRoom {
                guard page.controls["vote"] as? Bool==true else{return false}
                if roomMode=="paired" {
                    guard let pair=pairStatus?() else{return false}
                    b.onDuo?("tvContinue",!pair.mine)
                }else {room(["type":"vote"])}
            }else {chapter(true)}
        case .previous:
            guard !inRoom,page.controls["hasPrevious"] as? Bool==true else{return false}
            chapter(false)
        case .react(let name):
            #if !CHECKS
            if !inRoom,shareable,handset?.guestPresent==true {
                return sendSticker(name)
            }
            #endif
            guard inRoom,page.controls["reactions"] as? Bool==true,
                  Date().timeIntervalSince(lastTVReaction)>0.65 else{return false}
            lastTVReaction=Date()
            if roomMode=="paired" {b.onDuo?("tvReaction",name)}
            else {room(["type":"reaction","value":name])}
        }
        return true
    }
    var roomLabel:String {
        if partnerWaiting && inRoom {return "Waiting for both screens…"}
        switch roomMode {
        case "sofa":return "Sharing this screen"
        case "watch","paired":return "Open watch party"
        default:return "Watch together"
        }
    }
    #if CHECKS
    func previewRoom(_ mode:String){roomMode=mode;shareable=true}
    #endif
    func openRoom(){
        guard let token=operation,let b=browser else{return}
        guard shareable else{return}
        hide()
        Task {
            if b.watching {_=try? await b.localTV("catalog",id:token)}
            _=try? await b.tvRoom("input",id:token,data:["type":"room"])
        }
    }
    func adjust(_ delta:Int){seek(position+delta)}
    func seek(_ target:Int){drive(.seek(max(0,min(total-1,target))))}
    func chapter(_ next:Bool,approved:Bool=false) {
        guard let tv=destination,let owner=stream,let token=operation,let b=browser,casting,
              let item=b.desk.television,instruction==nil,(next ? item.next:item.previous) else{return}
        if !approved && inRoom {
            Task { [weak self] in
                _=try? await b.tvRoom("input",id:token,data:["type":next ? "next":"previous"])
                if self?.operation==token {self?.hide()}
            }
            return
        }
        message="";movingChapter=true
        instruction=Task { [weak self,weak b] in
            guard let self,let b else{return}
            defer {if operation==token {instruction=nil;movingChapter=false;switchingStream=false}}
            do {
                if approved {
                    guard try await b.tvRoom("pending",id:token) as? Bool==true else{throw TVFailure.changed}
                }
                if b.watching {
                    guard try await b.localTV("catalog",id:token) as? Bool==true else{throw TVFailure.changed}
                }
                guard let info=try await b.localTV(next ? "next":"previous",id:token) as? [String:Any],
                      let episode=PlaybackDesk.Item(info),let expected=info["expected"] as? Double,expected>0,expected<=86400,
                      let raw=info["url"] as? String,let source=URL(string:raw),OfflineTransfer.allowed(source,forTV:true),
                      info["reason"] as? String=="direct" else{throw TVFailure.unsupported}
                try Task.checkCancellation()
                let job=try TVMedia(),worker=TVEncoder(folder:job.folder,offset:0,browserOutput:web != nil)
                try await worker.start(source:source,expected:expected)
                let server=try TVRelay(file:worker.output,receiver:tv,progressive:!worker.browserOutput || !worker.complete)
                let url=try await server.open()
                try Task.checkCancellation()
                let length=Int(expected.rounded())
                guard operation==token,stream==owner,try await b.localTV("sync",id:token,seconds:position) as? Bool==true else{throw TVFailure.changed}
                if approved {
                    guard try await b.tvRoom("pending",id:token) as? Bool==true else{throw TVFailure.changed}
                }
                guard operation==token,stream==owner else{throw TVFailure.changed}
                switchingStream=true
                try await replace(tv,from:owner,to:url,server:server,length:length,title:label(episode))
                guard try await b.localTV("commit",id:token) as? Bool==true,operation==token else{
                    if web==nil {try? await tv.drive(.stop,owner:url)}
                    else {web?.close()}
                    throw TVFailure.changed
                }
                #if !CHECKS
                episodeToken=UUID()
                #endif
                stream=url;relay?.stop();relay=server
                encoder?.stop();media?.cancel();media=job;encoder=worker
                total=length;position=0;buffered=0;streamOffset=0;stopped=false
                endOfEpisode=false;ignoreEchoUntil=Date().addingTimeInterval(2);lastMotion=Date()
                b.desk.television=episode
            }catch{
                guard operation==token else{return}
                _=try? await b.localTV("cancelChapter",id:token)
                web?.notify("chapter")
                message=NekoLanguage.text("No compatible copy of that episode was found.")
                show()
            }
        }
    }
    private func replace(_ tv:TVRenderer,from owner:String,to url:String,server:TVRelay,length:Int,title:String) async throws {
        try Task.checkCancellation()
        if let web {
            guard web.media==owner else{throw TVFailure.changed}
            web.load(url,title:title,duration:length,fragments:server)
            return
        }
        if !endOfEpisode {try await tv.drive(.stop,owner:owner)}
        do {
            try await Task.sleep(for:.milliseconds(250))
            try await tv.start(url,size:server.size,duration:length,title:title,progressive:true)
            try Task.checkCancellation()
        }catch{
            if stream==owner && !Task.isCancelled,let relay {
                try? await tv.start(owner,size:relay.size,duration:total-streamOffset,title:mediaTitle,progressive:encoder != nil)
            }
            throw error
        }
    }
    func drive(_ command:TVRenderer.Action,fromRoom:Bool=false,pauseAfter:Bool?=nil){
        guard let tv=destination,let owner=stream,casting,instruction==nil else{return}
        message=""
        if !fromRoom,inRoom,let token=operation,let b=browser {
            var data:[String:Any]
            switch command {
            case .pause:data=["type":"pause"]
            case .play:data=["type":"play"]
            case .seek(let target):data=["type":"seek","seconds":target]
            case .stop:return
            }
            Task { _=try? await b.tvRoom("input",id:token,data:data) }
            return
        }
        ignoreEchoUntil=Date().addingTimeInterval(2)
        if case .seek(let target)=command {pendingTarget=target}
        instruction=Task { [weak self] in
            guard let self else{return}
            let token=self.operation
            defer {if self.operation==token {self.instruction=nil;self.pendingTarget=nil}}
            do {
                if case .seek(let target)=command,let web=self.web,
                   try await web.seek(target-self.streamOffset,owner:owner,paused:pauseAfter ?? self.stopped) {
                    guard self.operation==token else{return}
                    self.position=target;self.lastMotion=Date()
                    return
                }
                if case .seek(let target)=command,let old=self.encoder,let source=old.source,let job=self.media {
                    var next:TVEncoder
                    let base:Int,byte:Int64
                    if !old.browserOutput {_=await old.timeline.update(old.output)}
                    if let point=await old.timeline.point(at:target-old.offset),!old.failed {
                        next=old;byte=point.byte;base=old.offset+point.second
                    }else{
                        next=TVEncoder(folder:job.folder,offset:target,browserOutput:self.web != nil)
                        let staged=Task { [next] in try await next.start(source:source,expected:Double(self.total),reusing:old)}
                        // The first converter keeps filling while a cold range opens.
                        // Prefer a now-ready keyframe and cancel redundant work.
                        defer {staged.cancel()}
                        var hit:TVTimeline.Point?
                        if !old.browserOutput,target>old.offset,target-self.buffered<=90 {
                            for _ in 0..<45 {
                                try Task.checkCancellation()
                                if await old.timeline.update(old.output)+old.offset>=target {
                                    hit=await old.timeline.point(at:target-old.offset)
                                    if hit != nil {break}
                                }
                                if next.complete || ((try? next.output.resourceValues(forKeys:[.fileSizeKey]).fileSize) ?? 0)>=245760 {break}
                                try await Task.sleep(for:.milliseconds(100))
                            }
                        }
                        if let hit,!old.failed {
                            staged.cancel();next.stop();next=old
                            byte=hit.byte;base=old.offset+hit.second
                        }else{
                            try await staged.value
                            byte=0;base=target
                        }
                    }
                    let server=try TVRelay(file:next.output,receiver:tv,progressive:!next.browserOutput || !next.complete,start:byte)
                    let url=try await server.open()
                    try Task.checkCancellation()
                    guard self.operation==token else{return}
                    try await self.replace(tv,from:owner,to:url,server:server,length:self.total-base,title:self.mediaTitle)
                    self.stream=url;self.relay?.stop();self.relay=server
                    if old !== next {old.stop();self.encoder=next;self.buffered=base}
                    self.web?.offset=base
                    self.streamOffset=base;self.position=base
                    self.lastMotion=Date()
                    self.ignoreEchoUntil=Date().addingTimeInterval(2)
                    if pauseAfter ?? self.stopped {
                        if let web=self.web {try web.control(.pause,owner:url)}
                        else{
                            try await Task.sleep(for:.seconds(1))
                            try? await tv.drive(.pause,owner:url)
                        }
                    }
                }else if let web=self.web {try web.control(command,owner:owner)}
                else {try await tv.drive(command,owner:owner)}
            }
            catch TVFailure.changed {if self.stream==owner {self.endCast(stop:false)}}
            catch {if self.stream==owner {self.web?.notify("unavailable");self.message=NekoLanguage.text("The TV did not accept this control.")}}
        }
    }
    func endCast(stop:Bool=true,resume:Bool=false){
        guard let token=operation else{return}
        #if !CHECKS
        handset?.finish()
        episodeToken=UUID();remoteSticker=nil
        #endif
        let last=casting ? position:-1
        operation=nil
        expiry?.cancel();expiry=nil;warm?.cancel();warm=nil
        pendingTarget=nil;movingChapter=false;streamOffset=0;buffered=0
        switchingStream=false;pendingEpisode=false;endOfEpisode=false;roomMode="solo";partnerWaiting=false
        reactionID=0;clearReaction?.cancel();clearReaction=nil;reaction=""
        shareable=false
        if !resume,casting,browser?.watching==false {browser?.onDuo?("screen",nil)}
        if let activity {ProcessInfo.processInfo.endActivity(activity);self.activity=nil}
        instruction?.cancel();instruction=nil
        transmission?.cancel();transmission=nil
        encoder?.stop();encoder=nil
        browser?.desk.television=nil
        media?.cancel();media=nil
        relay?.stop();relay=nil
        receiverAddress=""
        if let web {web.close();self.web=nil}
        else if stop,let tv=destination,let owner=stream {
            Task {try? await tv.drive(.stop,owner:owner)}
        }
        Task { [weak browser] in _=try? await browser?.localTV(resume && last>=0 ? "resume":"release",id:token,seconds:last) }
        stream=nil;destination=nil;compact=false;casting=false;stopped=false;position=0;total=0
        fraction=0;preparation=""
    }
}

#if !CHECKS
@MainActor extension TVController {
    func connectRemote(_ remote:Handset,duo:DuoRoom){
        handset=remote;pairedRoom=duo
        remote.operate={ [weak self] command in
            guard let self else{return false}
            return await self.operate(command)
        }
    }
    private func offerRemote(_ reply:[String:Any],waiting:Bool,ended:Bool){
        guard let handset,casting,let screen=destination?.name,let item=browser?.desk.television ?? browser?.desk.current,
              shareable,total>0 else{handset?.finish();return}
        let privateTitle=UserDefaults.standard.object(forKey:"showNekoTitles") as? Bool==false
        let details=reply["display"] as? [String:Any]
        var s=RemoteState(session:episodeToken,screen:String(screen.prefix(150)),
            title:privateTitle ? "Neko":item.title,label:privateTitle ? "":item.label,
            position:max(0,min(position,total)),duration:total,buffer:min(total,encoder==nil ? total:buffered),
            paused:stopped || ended,waiting:waiting || partnerWaiting || changing)
        s.next=item.next;s.previous=item.previous && !inRoom
        s.overlay=web != nil;s.shared=inRoom;s.room=inRoom
        s.canSave=true
        if !privateTitle,let record=reply["record"] as? [String:String] {
            s.slug=record["slug"];s.source=record["source"];s.number=record["number"]
        }
        if roomMode=="paired",let duo=pairedRoom {
            s.onBreak=duo.myBreak != nil;s.resumeBreak=duo.canResumeBreak
            s.canVote=pairStatus?() != nil
            s.voted=pairStatus?()?.mine==true
            s.messages=duo.messages.suffix(8).map{
                RemoteLine(id:$0.id.uuidString,name:$0.mine ? "":handsetText("Pareja","Partner"),
                    text:String($0.text.prefix(240)),mine:$0.mine,sticker:$0.reaction?.rawValue)
            }
        }else if roomMode=="watch" {
            s.onBreak=details?["onBreak"] as? Bool==true;s.resumeBreak=details?["resumeBreak"] as? Bool==true
            s.canVote=details?["canVote"] as? Bool==true
            s.voted=details?["voted"] as? Bool==true
            if let lines=reply["lines"],let data=try? JSONSerialization.data(withJSONObject:lines),
               let notes=try? JSONDecoder().decode([RemoteLine].self,from:data){s.messages=notes}
        }
        if !inRoom {
            web?.controls["reactions"]=handset.guestPresent
            web?.together=handset.guestPresent || roomMode=="sofa"
            if let (sticker,id,end)=remoteSticker,end>Date() {
                web?.sticker=sticker;web?.stickerID=id
                s.sticker=sticker;s.sequence=id
            }
        } else {s.sticker=reaction;s.sequence=reactionID}
        handset.offer(s)
    }
    private func sendSticker(_ name:String)->Bool {
        guard let web,Self.stickers.contains(name),Date().timeIntervalSince(lastTVReaction)>0.45 else{return false}
        lastTVReaction=Date()
        let id=Int.random(in:100000...99000000)
        remoteSticker=(name,id,Date().addingTimeInterval(2.8))
        web.sticker=name;web.stickerID=id
        return true
    }
    private func operate(_ command:RemotePacket) async->Bool {
        guard let token=operation,let browser,casting,shareable,episodeToken==command.session else{return false}
        func input(_ kind:String,_ key:String="text") async->Bool {
            let data=["type":kind,key:command.text ?? ""]
            return (try? await browser.tvRoom("input",id:token,data:data) as? Bool)==true && token==operation
        }
        switch command.action {
        case .chat:
            guard let text=command.text,!text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{return false}
            if roomMode=="watch"{return await input("chat")}
            guard roomMode=="paired",let duo=pairedRoom,duo.active else{return false}
            duo.chat(text);return true
        case .pin:return await input("pin")
        case .react:
            guard let name=command.text,let sticker=DuoReaction(rawValue:name) else{return false}
            if roomMode=="watch"{return await input("reaction","value")}
            if roomMode=="paired",let duo=pairedRoom,duo.active {
                let id=duo.messages.last?.id
                duo.react(sticker)
                return duo.messages.last?.id != id
            }
            return sendSticker(name)
        case .returned:
            if roomMode=="watch"{return await input("returned")}
            guard roomMode=="paired",let duo=pairedRoom,duo.myBreak != nil else{return false}
            duo.returnFromBreak(resume:command.text=="resume" && duo.canResumeBreak)
            return true
        case .away:
            if roomMode=="watch"{return await input("away")}
            let pause=command.text != "notify"
            if roomMode=="paired" {
                guard let duo=pairedRoom,duo.breakScope != nil,duo.myBreak==nil else{return false}
                duo.takeBreak(pause:pause)
                return true
            }
            guard !inRoom,handset?.guestPresent==true,!pause || instruction==nil else{return false}
            if pause && !stopped {drive(.pause)}
            return true
        default:break
        }
        guard !changing,instruction==nil else{return false}
        switch command.action {
        case .play:
            if endOfEpisode {
                guard !inRoom else{return false}
                drive(.seek(0),pauseAfter:false)
            }else if !stopped {return true}else{drive(.play)}
        case .pause:if !stopped {drive(.pause)}
        case .seek:
            guard let seconds=command.position,seconds>=0,seconds<total else{return false}
            seek(seconds)
        case .previous:
            guard !inRoom,browser.desk.television?.previous==true else{return false}
            chapter(false)
        case .next:
            guard browser.desk.television?.next==true else{return false}
            if roomMode=="watch"{return await input("vote")}
            if roomMode=="paired" {
                guard let pair=pairStatus?() else{return false}
                browser.onDuo?("tvContinue",!pair.mine)
            }else {chapter(true)}
        case .back:guard !inRoom else{return false};restore()
        case .transfer,.stop:guard !inRoom else{return false};endCast();hide()
        default:return false
        }
        return true
    }
}
#endif
