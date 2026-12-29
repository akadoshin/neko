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
    var changing:Bool {pendingTarget != nil || movingChapter}
    private struct Prepared {
        let worker:TVEncoder
        let job:TVMedia
        let expected:Double
    }
    private var transmission:Task<Void,Never>?
    private var instruction:Task<Void,Never>?
    private var operation:UUID?
    private var activity:NSObjectProtocol?
    private var encoder:TVEncoder?
    private var relay:TVRelay?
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
    func hide(){
        if destination==nil && warm != nil {endCast()}
        discovery?.cancel();discovery=nil;searching=false
        panel?.orderOut(nil)
    }
    func collapse(){
        if output.active {compact.toggle()} else {hide()}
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
    func transmit(_ tv:TVRenderer){
        guard let b=browser,b.watching,b.ready,b.activeChannel==nil,!b.wireless,!output.active,!busy,destination==nil else{return}
        let token=operation ?? UUID()
        expiry?.cancel();expiry=nil
        operation=token;destination=tv;message="";fraction=0
        preparation=NekoLanguage.text("Preparing playback…")
        transmission=Task { [weak self,weak b] in
            guard let self,let b else{return}
            do {
                let prepared=await warm?.value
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
                        let worker=TVEncoder(folder:job.folder,offset:requested)
                        encoder=worker
                        do {
                            try await worker.start(source:source,expected:expected)
                        }catch {
                            worker.stop()
                            try Task.checkCancellation()
                            encoder=nil
                        }
                    }
                    if encoder==nil {
                        let input=source.isFileURL ? source:try await job.receive(source)
                        classic=try await job.fileForTV(input,expected:expected)
                    }
                }
                try Task.checkCancellation()
                media?.update=nil
                preparation=NekoLanguage.text("Connecting…");fraction=0
                guard !b.wireless,let start=try await b.localTV("hold",id:token) as? Int else{throw TVFailure.changed}
                try Task.checkCancellation()
                var byte:Int64=0
                if let worker=encoder {
                    streamOffset=worker.offset
                    let elapsed=start-worker.offset
                    // The player was advancing during preparation. Let the existing
                    // stream catch up instead of opening a second CDN connection.
                    let ready=try await worker.catchUp(to:elapsed)
                    if let point=await worker.timeline.point(at:min(elapsed,ready)),elapsed>=0,elapsed<=ready+3 {
                        byte=point.byte;streamOffset+=point.second
                    }else if abs(elapsed)>3,let job=media,let source=worker.source {
                        let newer=TVEncoder(folder:job.folder,offset:max(0,min(start,total-1)))
                        try await newer.start(source:source,expected:Double(total))
                        try Task.checkCancellation()
                        worker.stop();encoder=newer;streamOffset=newer.offset
                    }
                }
                guard let file=encoder?.output ?? classic else{throw TVFailure.unsupported}
                let server=try TVRelay(file:file,receiver:tv,progressive:encoder != nil,start:byte)
                relay=server
                let url=try await server.open()
                try Task.checkCancellation()
                stream=url
                try await tv.start(url,size:server.size,duration:total-streamOffset,title:mediaTitle,progressive:encoder != nil)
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
            try await Task.sleep(for:.milliseconds(casting ? 1800:800))
            if instruction != nil {deadline=Date().addingTimeInterval(40);continue}
            guard let url=stream else{throw TVFailure.changed}
            if let encoder {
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
                state=try await tv.state()
                point=try await tv.position()
                failures=0
            }catch{
                failures+=1
                if failures>=3 {throw TVFailure.timedOut}
                continue
            }
            try Task.checkCancellation()
            guard operation==token else{return}
            if stream != url || instruction != nil {continue}
            if point.url != url && !point.url.isEmpty {throw TVFailure.changed}
            if casting && ["STOPPED","NO_MEDIA_PRESENT"].contains(state){
                if position>=total-4 {position=total}
                endCast(stop:false);hide();return
            }
            guard ["PLAYING","PAUSED_PLAYBACK"].contains(state),point.url==url else{
                if Date()>deadline {throw TVFailure.timedOut}
                continue
            }
            deadline=Date().addingTimeInterval(40)
            if !casting {
                casting=true
                UserDefaults.standard.set(Date().timeIntervalSince1970,forKey:"nekoLastDirectTV")
                if start>2 && start<total-2 {
                    position=start;lastSaved=start
                    do {try await tv.drive(.seek(start),owner:url)}
                    catch TVFailure.changed {throw TVFailure.changed}
                    catch {if operation==token {message=NekoLanguage.text("The TV did not accept this control.")}}
                    continue
                }
            }
            stopped=state=="PAUSED_PLAYBACK"
            if let at=point.second {position=min(total,at+streamOffset)}
            if var item=browser?.desk.television ?? browser?.desk.current {
                item.seconds=Double(position);item.duration=Double(total);item.paused=stopped
                browser?.desk.television=item
            }
            if abs(lastSaved-position)>=8 {
                guard let ok=try await browser?.localTV("sync",id:token,seconds:position) as? Bool,ok else{throw TVFailure.changed}
                lastSaved=position
            }
        }
    }
    func adjust(_ delta:Int){seek(position+delta)}
    func seek(_ target:Int){drive(.seek(max(0,min(total-1,target))))}
    func chapter(_ next:Bool) {
        guard let tv=destination,let owner=stream,let token=operation,let b=browser,casting,
              let item=b.desk.television,instruction==nil,(next ? item.next:item.previous) else{return}
        message="";movingChapter=true
        instruction=Task { [weak self,weak b] in
            guard let self,let b else{return}
            defer {if operation==token {instruction=nil;movingChapter=false}}
            do {
                if b.watching {
                    guard try await b.localTV("catalog",id:token) as? Bool==true else{throw TVFailure.changed}
                }
                guard let info=try await b.localTV(next ? "next":"previous",id:token) as? [String:Any],
                      let episode=PlaybackDesk.Item(info),let expected=info["expected"] as? Double,expected>0,expected<=86400,
                      let raw=info["url"] as? String,let source=URL(string:raw),OfflineTransfer.allowed(source,forTV:true),
                      info["reason"] as? String=="direct" else{throw TVFailure.unsupported}
                try Task.checkCancellation()
                let job=try TVMedia(),worker=TVEncoder(folder:job.folder,offset:0)
                try await worker.start(source:source,expected:expected)
                let server=try TVRelay(file:worker.output,receiver:tv,progressive:true)
                let url=try await server.open()
                try Task.checkCancellation()
                let length=Int(expected.rounded())
                guard operation==token,stream==owner,try await b.localTV("sync",id:token,seconds:position) as? Bool==true else{throw TVFailure.changed}
                try await replace(tv,from:owner,to:url,server:server,length:length,title:label(episode))
                guard try await b.localTV("commit",id:token) as? Bool==true,operation==token else{
                    try? await tv.drive(.stop,owner:url);throw TVFailure.changed
                }
                stream=url;relay?.stop();relay=server
                encoder?.stop();media?.cancel();media=job;encoder=worker
                total=length;position=0;buffered=0;streamOffset=0;stopped=false
                b.desk.television=episode
            }catch{
                guard operation==token else{return}
                _=try? await b.localTV("cancelChapter",id:token)
                message=NekoLanguage.text("No compatible copy of that episode was found.")
                show()
            }
        }
    }
    private func replace(_ tv:TVRenderer,from owner:String,to url:String,server:TVRelay,length:Int,title:String) async throws {
        try Task.checkCancellation()
        try await tv.drive(.stop,owner:owner)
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
    func drive(_ command:TVRenderer.Action){
        guard let tv=destination,let owner=stream,casting,instruction==nil else{return}
        message=""
        if case .seek(let target)=command {pendingTarget=target}
        instruction=Task { [weak self] in
            guard let self else{return}
            let token=self.operation
            defer {if self.operation==token {self.instruction=nil;self.pendingTarget=nil}}
            do {
                if case .seek(let target)=command,let old=self.encoder,let source=old.source,let job=self.media {
                    let next:TVEncoder,base:Int,byte:Int64
                    if let point=await old.timeline.point(at:target-old.offset),!old.failed {
                        next=old;byte=point.byte;base=old.offset+point.second
                    }else{
                        next=TVEncoder(folder:job.folder,offset:target)
                        try await next.start(source:source,expected:Double(self.total))
                        byte=0;base=target
                    }
                    let server=try TVRelay(file:next.output,receiver:tv,progressive:true,start:byte)
                    let url=try await server.open()
                    try Task.checkCancellation()
                    guard self.operation==token else{return}
                    try await self.replace(tv,from:owner,to:url,server:server,length:self.total-base,title:self.mediaTitle)
                    self.stream=url;self.relay?.stop();self.relay=server
                    if old !== next {old.stop();self.encoder=next;self.buffered=base}
                    self.streamOffset=base;self.position=base
                    if self.stopped {
                        try await Task.sleep(for:.seconds(1))
                        try? await tv.drive(.pause,owner:url)
                    }
                }else{try await tv.drive(command,owner:owner)}
            }
            catch TVFailure.changed {if self.stream==owner {self.endCast(stop:false)}}
            catch {if self.stream==owner {self.message=NekoLanguage.text("The TV did not accept this control.")}}
        }
    }
    func endCast(stop:Bool=true,resume:Bool=false){
        guard let token=operation else{return}
        let last=casting ? position:-1
        operation=nil
        expiry?.cancel();expiry=nil;warm?.cancel();warm=nil
        pendingTarget=nil;movingChapter=false;streamOffset=0;buffered=0
        if let activity {ProcessInfo.processInfo.endActivity(activity);self.activity=nil}
        instruction?.cancel();instruction=nil
        transmission?.cancel();transmission=nil
        encoder?.stop();encoder=nil
        browser?.desk.television=nil
        media?.cancel();media=nil
        relay?.stop();relay=nil
        if stop,let tv=destination,let owner=stream {
            Task {try? await tv.drive(.stop,owner:owner)}
        }
        Task { [weak browser] in _=try? await browser?.localTV(resume && last>=0 ? "resume":"release",id:token,seconds:last) }
        stream=nil;destination=nil;casting=false;stopped=false;position=0;total=0
        fraction=0;preparation=""
    }
}
