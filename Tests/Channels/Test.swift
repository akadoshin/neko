import SwiftUI
import WebKit

enum Checks {
    @MainActor static func run(_ b:Browser) async {}
}
@main @MainActor struct Test {
    static let video = "https://www.youtube.com/watch?v=80npsOIuT5U"
    static let list = "https://www.youtube.com/playlist?list=PLhLIuhReJ4ce51VlQOdpiNu-5HWucZY6F"
    static var total = 0

    static func check(_ value:Bool, _ label:String) {
        guard value else { print("ERROR",label); exit(1) }
        print("OK",label)
        total += 1
    }

    static func wait(_ ready:() -> Bool) async throws {
        for _ in 0..<180 {
            if ready() { return }
            try await Task.sleep(for:.milliseconds(125))
        }
        throw URLError(.timedOut)
    }

    static func local() async throws {
        let b = Browser()
        b.start()
        try await wait { b.ready || b.error != nil }
        check(b.ready,"Isolated start")
        let wrong = [video+"&a=b",video+"/",video+"#other",video.replacingOccurrences(of:"youtube.com",with:"youtube.com.example"),
                     "https://www.crunchyroll.com/series/ABCDEF123/example","https://www.netflix.com/title/882233"]
        check(wrong.allSatisfy { Browser.ChannelRequest($0) == nil && ChannelVideo(URL(string:$0)!) == nil },
              "Accept only known videos and playlists for integrated playback")
        check(Browser.ChannelRequest(["url":list,"resume":90])?.resume == 0, "A list does not share progress with an episode")
        let request:[String:Any] = ["url":video,"resume":94.8,"token":"first","startPaused":true]
        b.handle("screen",value:"player")
        b.handle("watchProvider",value:request)
        check(b.activeChannel == nil,"Avoid audio in parallel with the main player")
        b.handle("screen",value:"home")
        b.handle("watchProvider",value:request)
        guard let first = b.activeChannel else { throw URLError(.badURL) }
        check(first.resume == 94 && b.watching, "Recover the indicated position")
        check(first.startPaused && b.desk.current?.paused == true && b.desk.current?.seconds == 94,
              "Mac remote preserves pause and position across catalog changes")
        b.channelEvent(first,type:"progress",seconds:99,duration:468)
        b.channelEvent(first,type:"paused",seconds:.nan,duration:-10)
        b.handle("watchProvider",value:["url":video,"token":"second"])
        guard let second = b.activeChannel else { throw URLError(.badURL) }
        check(!second.startPaused && b.desk.current?.paused == false, "Pause is not inherited when opening another video")
        b.handle("closeChannel",value:first.token)
        b.channelEvent(first,type:"ended",seconds:467,duration:468)
        check(b.activeChannel?.id == second.id && second.id != first.id, "Ignore events and closures from a previous session")
        b.channelEvent(second,type:"progress",seconds:12.5,duration:468)
        b.command("back")
        check(b.activeChannel == nil && !b.watching, "Back to app closes session")
        b.handle("watchProvider",value:["url":video,"token":"third"])
        guard let third = b.activeChannel else { throw URLError(.badURL) }
        b.channelEvent(third,type:"ended",seconds:467.6,duration:468)
        b.handle("closeChannel",value:"third")
        let valid = try await b.view.callAsyncJavaScript("""
            return JSON.stringify(globalThis.received)===JSON.stringify([
                ['progress','first',99,468],['paused','first',99,468],
                ['progress','second',12.5,468],['closed','second',12.5,468],['providerClosed'],
                ['ended','third',468,468],['closed','third',468,468],['providerClosed']
            ])
            """,arguments:[:],in:nil,contentWorld:b.world)
        check(valid as? Bool == true,"Send progress, closure and end of episode in order and with valid positions")
    }

    static func compact() async throws {
        guard let video = ChannelVideo(URL(string:video)!) else { throw URLError(.badURL) }
        let session = ChannelSession(video)
        let browser = Browser()
        browser.start()
        try await wait { browser.ready || browser.error != nil }
        browser.handle("watchProvider",value:["url":video.url.absoluteString,"token":"controls"])
        let api = """
            <script>
            let position=6,state=0,loads=0
            const YT={PlayerState:{PLAYING:1,PAUSED:2,BUFFERING:3,ENDED:0},
              Player:function(key,{events}) {
                loads++
                const notify=next=>{state=next;events.onStateChange({data:state,target:this})}
                this.getVideoUrl=()=>'\(video.url.absoluteString)'
                this.mute=()=>{}
                this.getCurrentTime=()=>position
                this.getDuration=()=>18
                this.getPlayerState=()=>state
                this.seekTo=at=>{position=at}
                this.pauseVideo=()=>notify(2)
                this.playVideo=()=>notify(1)
                events.onReady({target:this})
              }}
            onYouTubeIframeAPIReady()
            </script>
            """
        let restored = ChannelSession(video,resume:6,startPaused:true)
        defer { restored.stop() }
        let pausedHTML = video.document(origin:restored.origin,resume:6,generation:restored.generation,startPaused:true)
            .replacingOccurrences(of:#"<script src="https://www.youtube.com/iframe_api" onerror="unavailable()"></script>"#,with:api)
        guard !pausedHTML.contains("<script src") else { throw URLError(.unsupportedURL) }
        restored.view.loadHTMLString(pausedHTML,baseURL:restored.origin)
        try await wait { restored.phase == .paused }
        let untouched = try await restored.view.evaluateJavaScript("state===0 && position===6 && loads===1")
        check(untouched as? Bool == true, "Paused recovery never starts playback even briefly")
        restored.transport("toggle")
        try await wait { restored.phase == .playing }
        check(restored.phase == .playing,"Resume recovered viewer from the remote")
        let html=video.document(origin:session.origin,resume:0,generation:session.generation)
            .replacingOccurrences(of:#"<script src="https://www.youtube.com/iframe_api" onerror="unavailable()"></script>"#,with:api)
        guard !html.contains("<script src") else { throw URLError(.unsupportedURL) }
        session.transport("pause")
        session.view.loadHTMLString(html,baseURL:session.origin)
        try await wait { session.phase == .paused }
        check(session.phase == .paused,"Startup pause applies on first state update")
        func surface(_ mini:Bool) -> ChannelView {
            ChannelView(session:session,title:String(repeating:"Canal de prueba ",count:16),mini:mini,
                        onMini:{browser.command("mini")},onClose:{browser.command("back")})
        }
        let window = NSWindow(contentRect:NSRect(x:-15000,y:0,width:860,height:550),
                              styleMask:.borderless,backing:.buffered,defer:false)
        let host = NSHostingView(rootView:surface(false))
        window.contentView = host
        window.orderBack(nil)
        defer { session.stop(); window.orderOut(nil) }
        try await wait { session.view.window === window }
        browser.command("toggle")
        try await wait { session.phase == .playing }
        browser.command("forward")
        let moved = try await session.view.evaluateJavaScript("position")
        check(moved as? Int == 16,"Channel transport advances ten seconds")
        browser.command("mini")
        host.rootView=surface(browser.mini)
        window.setContentSize(NSSize(width:424,height:239))
        try await wait { session.view.frame.width == 424 && session.view.frame.height <= 203 }
        check(session.view.frame.height >= 200 && session.view.window === window,
              "The compact bar leaves the video and its controls free")
        let kept = try await session.view.evaluateJavaScript("position===16 && state===1 && loads===1")
        check(kept as? Bool == true && session.generation == 0,"Floating player keeps document and position")
        browser.command("forward")
        let limit = try await session.view.evaluateJavaScript("position")
        check(limit as? Int == 18,"Seek clamps to video end")
        browser.command("rewind")
        browser.command("rewind")
        let start = try await session.view.evaluateJavaScript("position")
        check(start as? Int == 0,"Reverse seeks stop at the start")
        browser.command("toggle")
        try await wait { session.phase == .paused }
        browser.command("mini")
        host.rootView=surface(browser.mini)
        window.setContentSize(NSSize(width:860,height:550))
        try await wait { session.view.frame.width == 860 && session.view.frame.height > 470 }
        let paused = try await session.view.evaluateJavaScript("state===2 && loads===1")
        check(paused as? Bool == true && session.generation == 0,"Leaving the floating player preserves pause")
        browser.command("toggle")
        try await wait { session.phase == .playing }
        browser.setSleep(15)
        browser.expireSleep()
        try await wait { session.phase == .paused }
        check(session.phase == .paused && browser.desk.sleep == 0,"Timer pauses channel in same window")
        let stale = try await session.view.evaluateJavaScript("channelTransport('toggle', -1); state===2")
        check(stale as? Bool == true,"Ignore delayed commands from older generations")
        session.stop()
        browser.command("toggle")
        let closed = try await session.view.evaluateJavaScript("state===2")
        check(closed as? Bool == true,"A closed session ignores new commands")
        browser.command("back")
    }

    static func playback() async throws {
        guard let video = ChannelVideo(URL(string:video)!) else { throw URLError(.badURL) }
        var signals = [(String,Double)]()
        let session = ChannelSession(video,resume:94) { type,seconds,_ in signals.append((type,seconds)) }
        let rect = NSRect(x:-15000,y:0,width:860,height:550)
        let window = NSWindow(contentRect:rect,styleMask:.borderless,backing:.buffered,defer:false)
        window.contentView = session.view
        window.orderBack(nil)
        defer { session.stop(); window.orderOut(nil) }
        session.load()
        session.load()
        session.load()
        try await wait { signals.contains { $0.0 == "progress" && $0.1 > 94 } }
        let muted = try await session.view.evaluateJavaScript("YT.get('video').isMuted()")
        check(muted as? Bool == true, "Video muted in the test")
        _ = try await session.view.evaluateJavaScript("YT.get('video').pauseVideo();void 0")
        try await wait { signals.last?.0 == "paused" }
        let mark = signals.last!.1
        session.load()
        try await wait { signals.last?.0 == "progress" && signals.last!.1 >= mark-3 }
        check(mark > 94, "Resume after reloading")
        _ = try await session.view.evaluateJavaScript("YT.get('video').seekTo(YT.get('video').getDuration()-2,true);void 0")
        try await wait { signals.last?.0 == "ended" }
        check(signals.last!.1 > mark, "Detect the end of the episode")
    }

    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {
                try await local()
                try await compact()
                if ProcessInfo.processInfo.environment["NEKO_CHANNELS_PLAY"] == "1" { try await playback() }
                print("Channel tests passed",total)
                exit(0)
            } catch {
                print(error)
                exit(1)
            }
        }
        app.run()
    }
}
