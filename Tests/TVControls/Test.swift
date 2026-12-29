import SwiftUI
import WebKit
enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}
@main @MainActor struct Test {
    static var total=0
    static func check(_ condition:Bool,_ label:String){
        if !condition {print("FAIL",label);exit(1)}
        total+=1
        print("OK",label)
    }
    static func settle(_ ms:Int=280) async throws {try await Task.sleep(for:.milliseconds(ms))}
    static func run() async throws {
        let b=Browser()
        let tv=TVController()
        let win=NSWindow(contentRect:NSRect(x:-11000,y:-11000,width:920,height:590),
                         styleMask:[.titled,.resizable,.fullSizeContentView],backing:.buffered,defer:false)
        win.contentView=b.view
        tv.attach(b)
        b.start()
        for _ in 0..<120 where !b.ready && b.error==nil {try await settle(100)}
        check(b.ready && !b.watching && tv.panel==nil,"Isolated startup without casting")
        if let name=ProcessInfo.processInfo.environment["NEKO_TEST_TV"],!name.isEmpty {
            try await liveTest(name,b,tv)
            return
        }
        check(b.view.configuration.allowsAirPlayForMediaPlayback,"WebKit AirPlay playback permission")
        check(TVController.castPage?.isFileURL==true,"Chrome receives a local page")
        check(TVController.Settings.sound.url.scheme=="x-apple.systempreferences" && TVController.Settings.screens.url.scheme=="x-apple.systempreferences","Native macOS settings")
        func size(_ name:String) async throws {
            guard let panel=tv.panel,let content=panel.contentView else{throw URLError(.cannotOpenFile)}
            // SwiftUI reports its new size before the queued AppKit resize runs.
            // Require matching geometry across consecutive main-loop turns.
            var previous:CGSize?
            var stable=0
            for _ in 0..<50 {
                try await settle(40)
                let current=panel.frame.size
                let fits=abs(current.height-content.fittingSize.height)<2
                stable = !tv.busy && fits && current==previous ? stable+1 : 0
                if stable>=2 {break}
                previous=current
            }
            let frame=panel.frame.size
            print(name,frame,content.fittingSize)
            if let folder=ProcessInfo.processInfo.environment["NEKO_CAPTURE"],
               let rep=content.bitmapImageRepForCachingDisplay(in:content.bounds){
                content.cacheDisplay(in:content.bounds,to:rep)
                try rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name+".png"))
            }
            check(stable>=2 && abs(frame.width-388)<1 && frame.height<590 && abs(frame.height-content.fittingSize.height)<2,"Adaptive panel "+name)
        }
        func air(_ active:Bool,_ compatible:Bool){
            b.handle("airplay",value:["active":active,"compatible":compatible])
        }
        func received() async throws -> String {
            try await b.view.callAsyncJavaScript("return received.map(i=>i[0]).join(',')",arguments:[:],in:nil,contentWorld:b.world) as? String ?? ""
        }
        air(true,true)
        b.command("cast")
        check(!b.wireless && !b.supportsAirPlay && tv.panel==nil,"Ignore announcements without an active player")
        b.handle("screen",value:"player")
        let pulse:[String:Any]=["title":"El tren de medianoche","label":"E3","mode":"media","seconds":528.0,"duration":1420.0,"paused":false,"next":true,"previous":true]
        b.handle("pulse",value:pulse)
        b.handle("cast",value:nil)
        try await size("destinations")
        check(TVRenderer.seconds("00:23:46.00")==1426 && TVRenderer.seconds("00:92:18")==nil,"Renderer time parsing")
        check(!TVRenderer.accepts(URL(string:"http://192.168.1.2:9197/control")!,from:"192.168.1.3"),"Reject foreign control endpoint")
        check(!TVRenderer.accepts(URL(string:"http://user@192.168.1.2:9197/control")!,from:"192.168.1.2"),"Reject URL credentials")
        let testTV=TVRenderer(name:"TV Studio",host:"192.0.2.9",local:"192.0.2.10",control:URL(string:"http://192.0.2.9:9197/")!)
        tv.receivers=[testTV]
        try await size("nearby")
        tv.destination=testTV;tv.preparation=NekoLanguage.text("Preparing video on Mac");tv.fraction=0.42
        try await size("preparing")
        tv.casting=true;tv.position=27;tv.total=1426
        tv.previewRoom("watch")
        check(tv.inRoom && tv.roomLabel=="Open watch party","A casting room is accessible from the remote")
        try await size("tvPlayback")
        tv.collapse()
        try await size("tvMini")
        check(tv.compact && tv.casting && tv.panel!.frame.height<=84,"Compact TV remote keeps the current receiver connected")
        tv.collapse()
        try await size("tvExpanded")
        check(!tv.compact && tv.casting && tv.panel!.frame.height>84,"Expand the TV remote without a new session")
        b.desk.television=PlaybackDesk.Item(pulse)
        tv.buffered=729;tv.position=390
        for width in [420,720,1080] {
            let strip=NSHostingView(rootView:TVNowPlaying(controller:tv,desk:b.desk).frame(width:CGFloat(width)))
            let size=strip.fittingSize
            check(size.width<=CGFloat(width)+1 && size.height<166,"TV controls fit at "+String(width))
            strip.frame=NSRect(origin:.zero,size:size)
            if let folder=ProcessInfo.processInfo.environment["NEKO_CAPTURE"],
               let rep=strip.bitmapImageRepForCachingDisplay(in:strip.bounds) {
                strip.cacheDisplay(in:strip.bounds,to:rep)
                try rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder).appendingPathComponent("bar-\(width).png"))
            }
        }
        tv.hide()
        b.handle("screen",value:"home")
        check(!b.watching && tv.casting && b.desk.television?.title==pulse["title"] as? String && b.desk.current==nil,"Back keeps the TV item separate from the closed player")
        b.command("cast")
        check(tv.panel?.isVisible==true && tv.casting,"Reopen the remote from the catalog")
        b.desk.television=nil
        tv.destination=nil;tv.casting=false;tv.receivers=[]
        b.handle("screen",value:"player")
        b.handle("pulse",value:pulse)
        let edge=URL(string:"https://edge.mp4upload.com:183/play/one.mp4")!
        check(OfflineTransfer.allowed(edge,forTV:true) && !OfflineTransfer.allowed(edge),"Keep the TV edge separate from offline downloads")
        check(!OfflineTransfer.allowed(URL(string:"https://edge.mp4upload.com.invalid:183/test.mp4")!,forTV:true),"Reject untrusted media edge")
        b.handle("airplay",value:["active":"sí"])
        check(!b.wireless && !b.supportsAirPlay,"The incomplete signal is ignored")
        air(false,true)
        try await size("options")
        check(b.supportsAirPlay && !b.wireless,"Compatibility does not indicate a connection")
        tv.picker()
        try await settle()
        check(try await received()=="pickAirPlay","Open selector without setting a path")
        air(true,true)
        b.command("cast")
        try await size("wireless")
        check(b.wireless && !tv.output.active,"WebKit notification updates the remote")
        let screen=NSScreen.screens[0]
        tv.send(to:screen)
        try await settle()
        check(!tv.output.active && !tv.busy,"Never mix direct output and presentation")
        air(false,false)
        b.command("cast")
        let original=win.frame
        tv.send(to:screen)
        try await size("remote")
        check(b.presenting && tv.output.active && win.styleMask == .borderless,"Neko enters presentation mode")
        tv.collapse()
        try await size("compact")
        check(tv.compact && tv.panel!.frame.height<=84 && tv.output.active,"Minimizing the remote keeps TV active")
        b.command("cast")
        check(!tv.compact && tv.output.active,"Restore remote from menu")
        b.command("toggle");b.command("forward");b.command("rewind")
        try await settle()
        check(try await received()=="pickAirPlay,tvOn,toggle,forward,rewind","Controls target the same viewer")
        b.handle("fullscreen",value:nil)
        try await settle()
        check(win.styleMask.contains(.titled) && !tv.output.active && !b.presenting && original==win.frame,"Full screen restores geometry")
        check(try await received().hasSuffix("tvOff"),"Player recovers normal controls")
        b.command("cast")
        tv.send(to:screen)
        try await settle()
        b.command("mini")
        check(!b.presenting && !tv.output.active && b.mini,"Floating player removes TV window")
        b.command("cast")
        tv.send(to:screen)
        try await settle(600)
        check(!b.mini && b.presenting && tv.output.active,"Present from floating player")
        b.handle("screen",value:"player")
        check(b.presenting && tv.output.active,"The presentation continues when changing episode")
        b.handle("screen",value:"home")
        check(!b.presenting && !tv.output.active && tv.panel==nil && !b.watching,"Leaving for catalog closes remote and removes the window")
        b.handle("screen",value:"player")
        b.command("mini")
        b.command("cast")
        tv.send(to:screen)
        b.handle("screen",value:"saved")
        try await settle(640)
        check(!tv.busy && !tv.output.active && tv.panel==nil,"Exiting while restoring floating player cancels casting")
        print("Remote tests passed",total)
    }
    // Explicit opt-in only. The physical renderer and converter are real.
    // The two room controls and profile receipts remain local to this process.
    static func liveTest(_ name:String,_ b:Browser,_ tv:TVController) async throws {
        guard let source=readLine(),let endpoint=URL(string:source),OfflineTransfer.allowed(endpoint,forTV:true),
              let expected=Double(ProcessInfo.processInfo.environment["NEKO_TEST_DURATION"] ?? ""),expected>80 else{throw TVFailure.unsupported}
        var selected:TVRenderer?
        for _ in 0..<3 where selected==nil {selected=await TVRenderer.discover().first(where:{$0.name==name})}
        guard let receiver=selected else{throw TVFailure.timedOut}
        guard ["STOPPED","NO_MEDIA_PRESENT"].contains(try await receiver.state()) else{throw TVFailure.busy}
        var received=0
        b.onDuo={kind,body in
            if kind=="pulse",let d=body as? [String:Any],d["tv"] as? Bool==true {received+=1}
        }
        b.handle("screen",value:"player")
        b.handle("pulse",value:["title":"Neko","mode":"media","seconds":0,"duration":expected,"paused":false])
        let _=try await b.view.callAsyncJavaScript("""
          const item={source:'jk',slug:'local',number:'1',title:'Neko'}
          const progress=NekoSharedProgress.tracker(item,row=>globalThis.receipt=row)
          const sync=(seconds,paused,force)=>dispatchEvent(new CustomEvent('neko-sync',{detail:{seconds,paused,force,speed:1}}))
          const post=(action,value)=>window.webkit.messageHandlers.neko.postMessage({action,value,session:nekoSession,profileID:profileBook.active})
          globalThis.nekoTogether={tvMode:()=>'watch'}
          globalThis.nekoIsSticker=s=>s==='heart'
          globalThis.nekoTVControl=(action,id,seconds)=>{
            if(action==='source')return {url:address,expected:length,seconds:0,reason:'direct'}
            if(action==='hold'){
              globalThis.nekoTVSession=NekoTVRoom(id,{
                pulse:info=>{
                  const sample={...item,...info}
                  progress.pulse(sample);post('tvPulse',{id,sample})
                },
                control:info=>sync(info.seconds,info.paused,info.type==='seek'),
                end:()=>progress.flush()
              })
              return 0
            }
            if(action==='catalog')post('screen','home')
            if(action==='release')nekoTVSession.close(false)
            return true
          }
          globalThis.partner=sync
          return true
        """,arguments:["address":source,"length":expected],in:nil,contentWorld:b.world)
        let started=Date()
        tv.transmit(receiver)
        defer{tv.endCast()}
        func until(_ count:Int,_ label:String,_ ready:()->Bool) async throws {
            for _ in 0..<count {
                if ready(){print("PASS",label,"at",tv.position,"elapsed",Int(Date().timeIntervalSince(started)));return}
                if tv.destination==nil {print("Disconnected",tv.message);break}
                try await settle(200)
            }
            print("FAIL",label,tv.position,tv.stopped,tv.roomMode,received)
            throw TVFailure.timedOut
        }
        try await until(270,"Real TV reports room playback after Back"){tv.casting && tv.inRoom && !b.watching && tv.position>=4 && received>1}
        _=try await b.view.callAsyncJavaScript("dispatchEvent(new CustomEvent('neko-duo-reaction',{detail:'heart'}));partner(at,true,false)",arguments:["at":tv.position],in:nil,contentWorld:b.world)
        try await until(45,"Peer pause and sticker"){tv.stopped && tv.reaction=="heart"}
        try await settle(1300)
        tv.seek(46)
        try await until(140,"Seek without resuming"){tv.stopped && !tv.changing && (44...49).contains(tv.position)}
        try await settle(1200)
        tv.drive(.play)
        try await until(80,"Resume after jump"){!tv.stopped && tv.position>=51}
        tv.drive(.pause)
        try await until(42,"Pause from catalog"){tv.stopped}
        let recorded=try await b.view.callAsyncJavaScript("return JSON.stringify(receipt.intervals)",arguments:[:],in:nil,contentWorld:b.world) as? String ?? ""
        print("Physical TV watch intervals",recorded)
        let ranges=try JSONDecoder().decode([[Double]].self,from:Data(recorded.utf8))
        check(ranges.count>=2 && ranges.allSatisfy{$0[1]<15 || $0[0]>40},"Shared playback excludes the skipped section")
        tv.endCast()
        try await settle(1800)
        check(["STOPPED","NO_MEDIA_PRESENT"].contains(try await receiver.state()),"The selected renderer was released")
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {try await run();exit(0)}catch{print(error);try? await settle(1800);exit(2)}
        }
        app.run()
    }
}
