#if os(macOS) && CHECKS
import Foundation

// Optional hardware test. Keep the selected browser connected across several
// independent simulator runs, without exposing any test account on the LAN.
@main @MainActor struct LiveReceiver {
    static func main() async {
        do {try await run()} catch {print("Receiver test stopped",error);exit(1)}
    }
    static func run()async throws {
        let env=ProcessInfo.processInfo.environment
        guard let name=env["NEKO_TEST_TV"],!name.isEmpty,let dir=env["NEKO_TV_PAIR"],let video=env["NEKO_CROSS_VIDEO"] else{throw TVFailure.unsupported}
        let root=URL(fileURLWithPath:dir)
        func file(_ key:String)->URL{root.appendingPathComponent(key)}
        func save(_ key:String,_ data:Data)throws{try data.write(to:file(key),options:.atomic)}
        let movie=URL(fileURLWithPath:video)
        let duration=try await OfflineTransfer.validateFile(movie)
        let encoder=TVEncoder(folder:root,offset:0,browserOutput:true)
        defer{encoder.stop()}
        try await encoder.start(source:movie,expected:duration)
        var target:TVRenderer?
        for _ in 0..<4 where target==nil {target=await TVRenderer.discover().first{$0.name==name}}
        guard let tv=target,["STOPPED","NO_MEDIA_PRESENT"].contains(try await tv.state()) else{throw TVFailure.busy}
        let screen=TVBrowser(root:URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("Resources"))
        defer{screen.close()}
        let url=try await screen.open(tv)
        try save("address",Data(url.utf8))
        if env["NEKO_TV_OPEN"]=="1"{screen.present(on:tv,address:url)}
        print("Receiver available");fflush(stdout)
        let publisher=try TVRelay(file:encoder.output,receiver:tv,progressive:true)
        defer{publisher.stop()}
        let media=try await publisher.open()
        var applied="",last=0.0,seekTime=0.0,seekOK=false
        let title=env["NEKO_TV_TEST_TITLE"] ?? "Neko"
        let end=Date().addingTimeInterval(1200)
        var didLoad=false
        while Date()<end {
            if FileManager.default.fileExists(atPath:file("finish").path){break}
            if encoder.failed {throw TVFailure.response}
            if encoder.complete {publisher.finish()}
            if screen.ready && !didLoad {
                screen.load(media,title:title,duration:Int(duration.rounded()),fragments:publisher)
                didLoad=true
            }
            if let data=try? Data(contentsOf:file("instruction")),let input=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
               let id=input["id"] as? String,id != applied,didLoad {
                if let together=input["together"] as? Bool {screen.together=together}
                if let wait=input["waiting"] as? Bool {screen.partnerWaiting=wait}
                if let s=input["symbol"] as? String,let seq=input["sequence"] as? Int {
                    screen.sticker=s;screen.stickerID=seq
                }
                if let jump=input["seek"] as? Double {
                    let start=ProcessInfo.processInfo.systemUptime
                    seekOK=try await screen.seek(Int(jump.rounded()),owner:media,paused:input["paused"] as? Bool ?? false)
                    seekTime=ProcessInfo.processInfo.systemUptime-start
                    print("Seek",jump,"result",seekOK,"time",seekTime)
                    fflush(stdout)
                }else if let paused=input["paused"] as? Bool {
                    try screen.control(paused ? .pause:.play,owner:media)
                }
                applied=id
            }
            let status=(try? screen.transport().0) ?? "unavailable"
            let data:[String:Any]=["active":screen.ready,"page":screen.pageOpened,"reports":screen.reports,
                "seconds":screen.displayTime,"duration":duration,"status":status,"reportsSeek":screen.canSeek(52),
                "ahead":screen.ahead,"width":screen.width,"blocked":screen.blocked,"frames":screen.displayFrames,
                "waiting":screen.waiting,"painted":screen.painted,"done":applied,"seekTime":seekTime,"seekOK":seekOK]
            try save("display",JSONSerialization.data(withJSONObject:data))
            if Date().timeIntervalSince1970-last>4 {
                print("Display",status,screen.reports,screen.displayTime,"frames",screen.displayFrames,"width",screen.width,"ahead",screen.ahead,"blocked",screen.blocked,"painted",screen.painted)
                fflush(stdout);last=Date().timeIntervalSince1970
            }
            try await Task.sleep(for:.milliseconds(60))
        }
    }
}
#endif
