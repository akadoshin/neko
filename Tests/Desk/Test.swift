import SwiftUI
import WebKit

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}
@main @MainActor struct Test {
    static var total=0
    static func check(_ condition:Bool,_ label:String) {
        if !condition {print("FAIL",label);exit(1)}
        total+=1
        print("OK",label)
    }
    static func settle() async throws {try await Task.sleep(for:.milliseconds(230))}
    static func capture(_ name:String,_ panel:NSWindow) throws {
        guard let folder=ProcessInfo.processInfo.environment["NEKO_CAPTURE"],
              let hosted=panel.contentView,let rep=hosted.bitmapImageRepForCachingDisplay(in:hosted.bounds) else{return}
        hosted.cacheDisplay(in:hosted.bounds,to:rep)
        try rep.representation(using:.png,properties:[:])?.write(to:URL(fileURLWithPath:folder).appendingPathComponent(name+".png"))
    }
    static func run() async throws {
        let b=Browser(), win=DeskWindow()
        b.start()
        for _ in 0..<80 where !b.ready && b.error==nil {try await settle()}
        check(b.ready && !b.watching,"Isolated startup")
        b.setMini(true)
        b.setSleep(30)
        check(!b.mini && b.desk.sleep==0,"Idle Home leaves floating player and timer off")
        let test:[String:Any]=["title":"Viaje al amanecer","mode":"media","label":"E7","seconds":356,"duration":1461,"paused":false,"next":true,"previous":true]
        b.handle("pulse",value:test)
        check(b.desk.current==nil,"Discard data without player")
        check(NekoMark.menu.isTemplate && NekoMark.menu.size.width==20,"Bar icon")
        win.show(true,browser:b)
        try await settle()
        guard let panel=NSApp.windows.first(where:{$0.title=="Panel de Neko"}) else{throw URLError(.cannotCreateFile)}
        func size(_ name:String) async throws {
            try await settle()
            guard let content=panel.contentView else{throw URLError(.cannotOpenFile)}
            let fitting=content.fittingSize
            print(name,"real",panel.frame.size,"esperado",fitting)
            try capture(name,panel)
            check(abs(panel.frame.width-344)<1 && abs(panel.frame.height-fitting.height)<2,"Fitted size for "+name)
        }
        try await size("inicio")
        b.handle("deskResume",value:test)
        check(b.desk.resume?.seconds==356 && b.desk.resume?.title=="Viaje al amanecer","Continue from the same second")
        try await size("continuar")
        b.handle("screen",value:"player")
        var duoSignals=[String]()
        b.onDuo={action,_ in duoSignals.append(action)}
        b.handle("pulse",value:test)
        b.handle("duo",value:nil)
        b.handle("duoAction",value:["type":"pause"])
        check(duoSignals==["pulse","duo","duoAction"],"Pulse, room opening and user action arrive")
        b.duoEvent(["kind":"sync","seconds":2.5,"paused":true])
        let duoReceived=try await b.view.callAsyncJavaScript("return duoTest.kind==='sync' && duoTest.seconds===2.5 && duoTest.paused",arguments:[:],in:nil,contentWorld:b.world)
        check(duoReceived as? Bool==true,"Bridge sends a structured command to the isolated world")
        b.command("mini")
        try await settle()
        let small=try await b.view.callAsyncJavaScript("return document.body.classList.contains('mini')",arguments:[:],in:nil,contentWorld:b.world)
        check(b.mini && small as? Bool==true && b.desk.current?.next==true,"Floating player opens with menu bar synchronized")
        try await size("activo")
        let running=NekoMark.playing(b.desk.current)
        check(running.isTemplate && running.size.width>20,"The bar includes the progress indicator")
        let expanded=NSPanel(contentRect:NSRect(x:-10000,y:-10000,width:344,height:240),styleMask:[.borderless],backing:.buffered,defer:false)
        let hosted=NSHostingView(rootView:DeskControls(b:b,desk:b.desk,floating:false))
        expanded.contentView=hosted
        expanded.setContentSize(hosted.fittingSize)
        try await settle()
        try capture("barra",expanded)
        check(expanded.frame.width==344 && expanded.frame.height>220,"The bar panel shows the controls")
        b.handle("pulse",value:test.merging(["title":String(repeating:"Una historia muy larga · ",count:8),"paused":true]){_,new in new})
        b.setSleep(15)
        check(b.desk.sleep==15 && b.desk.deadline != nil,"Schedule Pause")
        try await size("pausa")
        check(NekoMark.playing(b.desk.current).tiffRepresentation != running.tiffRepresentation,"Distinct pause status in the menu bar")
        b.setSleep(-1)
        check(b.desk.sleep == -1 && b.desk.deadline==nil,"Episode end replaces clock")
        b.handle("sleepDone",value:nil)
        check(b.desk.sleep==0,"The episode timer is used only once")
        b.setSleep(30)
        b.setSleep(0)
        b.expireSleep()
        b.command("rewind")
        b.command("forward")
        b.command("toggle")
        b.command("next")
        b.setSleep(45)
        b.expireSleep()
        b.expireSleep()
        try await settle()
        let received=try await b.view.callAsyncJavaScript("return received.map(item=>item[0]).join(',')",arguments:[:],in:nil,contentWorld:b.world)
        check(received as? String=="sleepEnd,sleepOff,rewind,forward,toggle,next,pause","No duplicate commands and one pause")
        b.handle("screen",value:"player")
        check(b.mini && b.desk.current==nil,"Advance preserves window and clears details")
        b.setSleep(60)
        b.handle("screen",value:"home")
        check(!b.mini && !b.watching && b.desk.sleep==0 && b.desk.deadline==nil,"Closing player restores window and cancels pause")
        b.handle("deskResume",value:NSNull())
        check(b.desk.resume==nil,"Remove progress card")
        win.show(false,browser:b)
        check(panel.contentView==nil,"Unlock Desktop Panel")
        check(PlaybackDesk.Item(["title":String(repeating:"x",count:1025)])==nil,"Text limit on the bar")
        let corrupt=PlaybackDesk.Item(["title":"Ejemplo","seconds":Double.nan,"speed":-22,"duration":Double.infinity])
        check(corrupt?.seconds==0 && corrupt?.duration==0 && corrupt?.speed==1,"Ignore Invalid Times")
        try await checkRecovery(b, item:test)
        print("Panel tests passed",total)
    }

    static func checkRecovery(_ b:Browser, item:[String:Any]) async throws {
        func script(_ body:String) async throws -> Any? {
            try await b.view.callAsyncJavaScript(body,arguments:[:],in:nil,contentWorld:b.world)
        }
        func awaitReady() async throws {
            for _ in 0..<80 where !b.ready && b.error==nil {try await settle()}
            check(b.ready && !b.watching && b.error==nil,"Fresh shell ready without autoplay")
        }
        let episode = item.merging(["source":"jk","slug":"public-show","number":"7","privateVideo":false,
                                    "canRecover":true,"url":"https://invalid.example/secret"]) { _, new in new }
        let profile = b.libraryProfile
        let oldSession = try await script("return nekoSession") as? String ?? ""
        b.handle("persist",value:#"{"remember":true,"history":[{"seconds":350}],"saved":[]}"#)
        b.handle("screen",value:"player")
        b.handle("pulse",value:episode)
        var seeking=episode
        seeking["seconds"]=900
        seeking["seeking"]=true
        b.handle("pulse",value:seeking)
        b.setSleep(15)
        var reset = false
        b.onDuo = { action,_ in if action == "reset" {reset=true} }
        b.webViewWebContentProcessDidTerminate(b.view)
        check(!b.ready && !b.watching && b.desk.current==nil && b.desk.sleep==0 && reset,"Loss tears down native playback and room")
        check(!oldSession.isEmpty && !b.accepts(["session":oldSession,"profileID":profile]),"Lost document credentials retired")
        try await awaitReady()
        let restored = try await script("return initialState.history[0].seconds")
        check(restored as? Int == 350,"Reload preserves the last persisted progress")
        let hints = try await script("return recovered") as? [[String:Any]] ?? []
        check(hints.count==1 && hints[0].count==6 && hints[0]["profileId"] as? String==profile &&
              hints[0]["slug"] as? String=="public-show" && hints[0]["seconds"] as? Int==356 &&
              hints[0]["duration"] as? Int==1461 && hints[0]["source"] as? String=="jk" &&
              hints[0]["number"] as? String=="7","In-flight seek only offers the last settled position of the same public episode")
        b.webViewWebContentProcessDidTerminate(b.view)
        try await settle()
        check(!b.ready && b.error != nil,"Rapid second loss requires explicit retry")
        b.start(force:true)
        try await awaitReady()
        let retry = try await script("return recovered.length")
        check(retry as? Int==0,"A manual retry never replays an old recovery offer")
        b.handle("screen",value:"player")
        b.handle("pulse",value:episode)
        var hidden=seeking
        hidden["privateVideo"]=true
        b.handle("pulse",value:hidden)
        b.webViewWebContentProcessDidTerminate(b.view)
        try await awaitReady()
        let count = try await script("return recovered.length")
        check(count as? Int==0,"A private pulse clears the previous public offer")
        b.start(force:true)
        try await awaitReady()
        b.handle("screen",value:"player")
        b.handle("pulse",value:episode)
        seeking["number"]="8"
        b.handle("pulse",value:seeking)
        b.webViewWebContentProcessDidTerminate(b.view)
        try await awaitReady()
        let changed = try await script("return recovered.length")
        check(changed as? Int==0,"A different episode cannot inherit a pending seek checkpoint")
    }
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {try await run();exit(0)}catch{print(error);exit(2)}
        }
        app.run()
    }
}
