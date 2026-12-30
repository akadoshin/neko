import AppKit
import WebKit

#if !CHECKS
#error("This harness requires the loopback interface")
#endif

private struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ message: String) { description = message }
}

private func page(localFile: Bool) throws -> String {
    func load(_ path: String) throws -> String {
        try String(contentsOfFile: path, encoding: .utf8)
    }
    let app = try load("Resources/app.js")
    func fragment(_ start: String, _ end: String) throws -> String {
        guard let a = app.range(of: start), let b = app.range(of: end, range: a.upperBound..<app.endIndex)
            else { throw Failure("Missing app.js binding starting at \(start)") }
        return String(app[a.lowerBound..<b.lowerBound])
    }
    let harness = try load("Tests/DuoPlayback/Harness.js")
        .replacingOccurrences(of: "__PROGRESS__", with: load("Tests/CrossPlayback/Progress.js"))
        .replacingOccurrences(of: "__AUTO_NEXT__", with: fragment("const autoNext=", "const persist ="))
        .replacingOccurrences(of: "__DUO_LOAD__", with: fragment("const roomPick=manual", "const changedRoom="))
        .replacingOccurrences(of: "__DUO_WAIT__,", with: fragment("waitForRoom:()=>", "sharedReplay:"))
        .replacingOccurrences(of: "__DUO_IDENTITY__", with: fragment("const duoDetails=", "closeMovie=mountPlayer"))
        .replacingOccurrences(of: "__DUO_OUTPUT__", with: fragment("duo:()=>", "finished:finishTimer,"))
        .replacingOccurrences(of: "__DUO_INPUT__", with: fragment("globalThis.nekoDuo=", "globalThis.nekoCommand="))
    let scripts = try ["catalog", "platforms", "routing", "icons", "cinema", "advance", "standby", "player",
                       "mika-policy", "taste", "account", "shared-progress", "checkIn", "checkInUI", "avatars",
                       "watchStage", "watchMessages", "watchBreakArt", "watchBreak", "watchStatus", "watch", "presence",
                       "match-catalog", "match-deck", "social", "together"]
        .map { try load("Resources/\($0).js") }
    var mock = try load("Tests/Playback/mock.js")
    if localFile {
        guard let a = mock.range(of:"const setupMedia="), let b = mock.range(of:"let token=0"),
              a.lowerBound < b.lowerBound else { throw Failure("Missing media fixture factory") }
        mock.replaceSubrange(a.lowerBound..<b.lowerBound, with: """
            const setupMedia=(frame,name)=>{
                const doc=frame.contentDocument,v=doc.createElement('video')
                v.muted=true
                v.defaultMuted=true
                v.playsInline=true
                v.dataset.host=name
                v.preload='auto'
                v.src=new URL('video.mp4',location.href).href
                v.addEventListener('error',()=>errors.push('Video error '+v.error?.code))
                doc.body.append(v)
                v.load()
            };
            """)
    }
    let source = (["const localFile=\(localFile)", mock] + scripts + [harness]).joined(separator: "\n;\n")
    return """
        <!DOCTYPE html><html class="still"><head><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src about:; media-src file:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
        <style>\(try load("Resources/player.css"))</style></head>
        <body class="watching"><div id="host"></div><script>\(source)</script></body></html>
        """
}

private final class HiddenWindow: NSWindow {
    override var isVisible: Bool { true }
    override var occlusionState: NSWindow.OcclusionState { .visible }
}

private struct Video: Decodable {
    var ready: Bool, paired: Bool, holding: Bool, paused: Bool
    var seconds: Double, rate: Double, frames: Int, local: Bool
    var reactions: [String], errors: [String]
}

@MainActor private final class Screen: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
    let room:DuoRoom
    let view: WKWebView
    let window: NSWindow
    var loaded = false, blocked = 0, pulses = 0
    var actions = [String](), issues = [String]()

    let file: URL?
    init(html: String, file: URL?,relay:String?) throws {
        room = relay.map { $0 == DuoRoom.managedAddress ? DuoRoom() : DuoRoom(testRelay:$0) } ?? DuoRoom()
        self.file = file
        let frame = NSRect(x: 0, y: 0, width: 920, height: 560)
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.mediaTypesRequiringUserActionForPlayback = []
        for name in ["guard", "remote"] {
            let source = try String(contentsOfFile:"Resources/\(name).js", encoding:.utf8)
            config.userContentController.addUserScript(WKUserScript(source:source, injectionTime:.atDocumentStart, forMainFrameOnly:false))
        }
        view = WKWebView(frame: frame, configuration: config)
        window = HiddenWindow(contentRect: frame.offsetBy(dx: -9000, dy: -9000), styleMask: .borderless, backing: .buffered, defer: false)
        super.init()
        window.ignoresMouseEvents = true
        window.isExcludedFromWindowsMenu = true
        window.isRestorable = false
        window.alphaValue = 0
        window.contentView = view
        NotificationCenter.default.post(name: NSWindow.didChangeOcclusionStateNotification, object: window)
        view.navigationDelegate = self
        view.configuration.userContentController.add(self, name: "playback")
        room.display = { [weak self] event in
            self?.view.callAsyncJavaScript("await window.nekoDuo(event)", arguments: ["event": event], in: nil, in: .page) { [weak self] result in
                if case .failure(let error) = result { self?.issues.append(String(describing: error)) }
            }
        }
        if let file {
            view.loadFileURL(file, allowingReadAccessTo: file.deletingLastPathComponent())
        } else {
            view.loadHTMLString(html, baseURL: nil)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let allowed = action.request.url?.scheme == "about" ||
            (file != nil && action.request.url?.standardizedFileURL == file?.standardizedFileURL)
        if !allowed { blocked += 1 }
        decisionHandler(allowed ? .allow : .cancel)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { loaded = true }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame,
              let data = message.body as? [String: Any],
              let action = data["action"] as? String else {issues.append("Invalid message");return}
        if action=="playbackBusy",data["value"] is Bool {return}
        guard let value = data["value"] as? [String: Any] else { issues.append("Invalid payload for "+action); return }
        if action == "duoAction" { actions.append(value["type"] as? String ?? "?") }
        else if action == "pulse" { pulses += 1 }
        else { issues.append("Unexpected message \(action)"); return }
        room.input(action, value)
    }
    func run(_ script: String) async throws {
        _ = try await view.callAsyncJavaScript(script, arguments: [:], in: nil, contentWorld: .page)
    }
    func inspect() async throws -> Video {
        if !issues.isEmpty { throw Failure(issues.joined(separator: "\n")) }
        guard let json = try await view.evaluateJavaScript("inspectPlayback()") as? String else { throw Failure("Missing WebKit state") }
        let video = try JSONDecoder().decode(Video.self, from: Data(json.utf8))
        if !video.errors.isEmpty { throw Failure(video.errors.joined(separator: "\n")) }
        return video
    }
    func close() {
        room.display = nil
        room.leave()
        view.configuration.userContentController.removeScriptMessageHandler(forName: "playback")
        view.evaluateJavaScript("stopPlayback()", completionHandler: nil)
        window.orderOut(nil)
    }
}

@main @MainActor private struct Test {
    static var count = 0
    static func check(_ value: Bool, _ name: String) throws {
        guard value else { throw Failure(name) }
        count += 1
        print("OK · \(name)")
    }
    static func run() async throws {
        let file = CommandLine.arguments.dropFirst().first.map { URL(fileURLWithPath:$0, isDirectory:true).appendingPathComponent("duo.html") }
        print(file == nil ? "Simulated media" : "Local H.264 playback")
        let html = try page(localFile: file != nil)
        if let file { try html.write(to:file, atomically:true, encoding:.utf8) }
        let relay=ProcessInfo.processInfo.environment["NEKO_DUO_TEST_RELAY"]
        let a = try Screen(html: html, file: file,relay:relay), b = try Screen(html: html, file: file,relay:relay)
        let host = a.room, guest = b.room
        defer { a.close(); b.close() }
        for _ in 0..<150 where !a.loaded || !b.loaded { try await Task.sleep(for: .milliseconds(40)) }
        try check(a.loaded && b.loaded, "Two isolated offscreen WebKit documents")
        try await a.run("startPlayback(5)")
        if relay==nil {try await b.run("startPlayback(22)")}
        @discardableResult func until(_ name: String, _ ready: (Video, Video) -> Bool) async throws -> (Video, Video) {
            let deadline = ProcessInfo.processInfo.systemUptime + 5
            while true {
                let x = try await a.inspect(), y = try await b.inspect()
                if ready(x, y) {
                    try check(true, name)
                    return (x, y)
                }
                if ProcessInfo.processInfo.systemUptime > deadline {
                    throw Failure("\(name) · \(x), \(y) · \(host.phase), \(guest.phase) · \(a.actions), \(b.actions)")
                }
                try await Task.sleep(for: .milliseconds(40))
            }
        }
        let start:Double
        if let relay {
            try await until("Host is playing, guest has no open player") {
                $0.ready && !$1.ready && $0.seconds>=4.95 && a.pulses>0 && b.pulses==0
            }
            host.startTogether()
            let held=try await until("The host pauses while waiting on the selected relay") {x,y in
                host.phase == .waiting && DuoInvitation.parse(host.invitation)?.address==relay &&
                x.holding && x.paused && !x.paired && !y.ready
            }
            try await Task.sleep(for:.milliseconds(600))
            let still=try await a.inspect()
            try check(still.paused && abs(still.seconds-held.0.seconds)<0.15 && b.pulses==0,
                      "Neither clock advances before the guest accepts")
            guest.householdInvite(host.invitation,from:"Host")
            start=ProcessInfo.processInfo.systemUptime
            guest.acceptHousehold()
            try await until("Accept opens the episode and readies both players") {
                $0.paired && $1.paired && $1.ready && host.peerReady && guest.peerReady && guest.matches
            }
        } else {
            try await until("Two muted media emit independent pulses") {
                $0.ready && $1.ready && $0.seconds >= 4.95 && $1.seconds >= 21.95 && a.pulses > 0 && b.pulses > 0
            }
            host.create()
            try await until("The room only listens to 127.0.0.1") { _, _ in
                host.phase == .waiting && DuoInvitation.parse(host.invitation)?.address.hasPrefix("127.0.0.1:") == true
            }
            guest.join(host.invitation)
            try await until("The two players receive the connection and recognize the episode") {
                $0.paired && $1.paired && host.current?.valid == true && guest.current == host.current
            }
            host.propose()
            try await until("The proposal pauses the host and lets the guest choose") {
                $0.holding && $0.paused && !$1.holding && !$1.paused && guest.matches && host.peerLoaded
            }
            guest.toggleReady()
            try await until("Accepting guest remains paused") {
                $0.paused && $1.paused && $1.holding && host.peerReady
            }
            start = ProcessInfo.processInfo.systemUptime
            host.toggleReady()
        }
        for n in [3, 2, 1] {
            try await until("Shared countdown at \(n) with both videos at the same position") {
                host.countdown == n && guest.countdown == n && $0.paused && $1.paused && abs($0.seconds - $1.seconds) < 0.12
            }
        }
        let (x, _) = try await until("Both players start after countdown") {
            !$0.paused && !$1.paused && host.playingTogether && guest.playingTogether
        }
        try check(ProcessInfo.processInfo.systemUptime - start >= 2.95, "Countdown lasts three seconds")
        try await until("Concurrent steady progress") {
            $0.seconds - x.seconds > 1.3 && abs($0.seconds - $1.seconds) < 0.4
        }
        if file != nil {
            try await until("Both viewers decode real local H.264 frames") {
                $0.local && $1.local && $0.frames > 10 && $1.frames > 10
            }
            // Introduce a subsecond offset on the guest. Count every WebKit seek,
            // including the one used to create the offset.
            // Measure the baseline on the host. The guest can already be
            // slightly behind it after a network handshake.
            let reference = try await a.inspect().seconds
            try await b.run("""
                window.seeks=0
                media().addEventListener('seeking',()=>window.seeks++)
                media().currentTime=\(reference)+0.32
                """)
            let initial=try await b.inspect().seconds - a.inspect().seconds
            var skew=[Double](),adjusted=false
            for _ in 0..<75 {
                try await Task.sleep(for:.milliseconds(100))
                let h=try await a.inspect(), g=try await b.inspect()
                skew.append(abs(h.seconds-g.seconds))
                adjusted = adjusted || (g.rate < 1 && g.rate >= 0.949)
            }
            let residual=skew.suffix(10).sorted()[5]
            print(String(format:"Offset %.0f ms, residual %.0f ms after 7.5 s",initial*1000,residual*1000))
            try await b.run("if(window.seeks!==1)throw Error('Redundant seeks: '+window.seeks)")
            try check(initial>0.22 && adjusted && residual<0.12,"Guest catches up without a second seek")
            try await until("Temporary adjustment ends at the selected rate") { $0.rate==1 && $1.rate==1 }
        }
        try await b.run("media().currentTime+=8")
        try await until("Host pulse corrects eight seconds of drift") {
            abs($0.seconds - $1.seconds) < 0.4 && $0.seconds < x.seconds + (file == nil ? 6 : 16)
        }
        try check(a.actions.isEmpty && b.actions.isEmpty, "Countdown, startup and correction produce no echo commands")
        try await b.run("q('.np-play').click()")
        try await until("The guest pause reaches both") {
            $0.paused && $1.paused && host.paused && guest.paused
        }
        try await b.run("""
            const s=q('.np-progress')
            s.value=40
            s.dispatchEvent(new Event('input'))
            s.dispatchEvent(new Event('change'))
            """)
        try await until("One seek moves both videos to second 40 while paused") {
            $0.seconds == 40 && $1.seconds == 40 && $0.paused && $1.paused
        }
        if file == nil {
            // The simulated source previously ended its single range at 30 s.
            for screen in [a,b] {
                try await screen.run("media().buffered.end=()=>75;media().dispatchEvent(new Event('seeked'))")
            }
        }
        try await a.run("q('.np-settings').click();clickChoice('1,5×');q('.np-close').click()")
        try await until("The interface speed is applied on both sides") {
            $0.rate == 1.5 && $1.rate == 1.5
        }
        try await a.run("window.dispatchEvent(new CustomEvent('neko-transport',{detail:'toggle'}))")
        try await until("Resuming from remote preserves position and speed") {
            !$0.paused && !$1.paused && $0.seconds > 41 && abs($0.seconds - $1.seconds) < 0.4
        }
        if file == nil {
            try await b.run("media().buffered.end=()=>0;media().readyState=2;media().dispatchEvent(new Event('waiting'))")
            try await until("When the guest buffer is emptied, only the host is paused") {
                $0.paused && !$1.paused && host.peerWaiting && guest.stalled
            }
            try await b.run("media().readyState=4;media().dispatchEvent(new Event('playing'))")
            try await Task.sleep(for:.milliseconds(450))
            let held=try await a.inspect()
            try check(held.paused && host.peerWaiting && guest.stalled,"A decoded frame with no contiguous data does not restart the host")
            try await b.run("media().buffered.end=()=>75;media().dispatchEvent(new Event('seeked'))")
            try await until("Both resume when the buffer recovers") {
                !$0.paused && !$1.paused && !host.peerWaiting && !guest.stalled
            }
        }
        guest.react(.heart)
        try await until("Each screen receives one heart") {
            $0.reactions == ["heart"] && $1.reactions == ["heart"]
        }
        try await until("Reaction disappears while clocks stay synchronized") {
            $0.reactions.isEmpty && $1.reactions.isEmpty && abs($0.seconds - $1.seconds) < 0.5
        }
        try check(a.actions == ["rate","play"] && b.actions == ["pause","seek"], "Only the four manual actions crossed the bridge")
        try check(a.pulses < 60 && b.pulses < 60, "Pulses without feedback loops")
        if file != nil {
            host.setMarathon(true)
            guest.setMarathon(true)
            try await until("Explicit agreement to continue episode 4") { _,_ in host.agreed && guest.agreed }
            try await a.run("q('.np-progress').value=media().duration-1;q('.np-progress').dispatchEvent(new Event('input'))")
            try await until("Both H.264 videos finish and open the next episode paused") {
                host.current?.number=="4" && guest.current?.number=="4" && host.countdown>0 && guest.countdown>0 &&
                $0.holding && $1.holding && $0.paused && $1.paused
            }
            // Measure the three-second countdown independently of the WebKit
            // frame counter, which can update after the playback clock.
            func together(_ x: Video, _ y: Video) -> Bool {
                !x.paused && !y.paused && x.seconds>0.15 && y.seconds>0.15 &&
                host.playingTogether && guest.playingTogether && abs(x.seconds-y.seconds)<0.5
            }
            try await until("Resume both copies in sync", together)
            try await until("The two screens decode the new episode and remain synchronized") {
                together($0,$1) && $0.local && $1.local && $0.frames>1 && $1.frames>1
            }
            try check(!host.marathon && !guest.marathon && host.planOptions.contains(.next),
                      "A disabled profile autoplay setting still permits a single shared choice")
            guest.setPlan(.done)
            try await until("A change of plan arrives without interrupting playback") {
                host.peerPlan == .done && together($0,$1)
            }
            try await a.run("q('.np-progress').value=media().duration-1;q('.np-progress').dispatchEvent(new Event('input'))")
            try await until("Both videos reach their own decision screen and stay at the end") {
                $0.paused && $1.paused && host.showPlans && guest.showPlans && host.peerEnded && guest.peerEnded
            }
            for screen in [a,b] {
                try await screen.run("if(!q('.np-finale .np-primary')?.textContent.includes('Decide together'))throw Error('Missing room action '+q('.np-finale')?.textContent)")
            }
            host.setPlan(.next)
            try await until("One vote cannot override a stop") { _,_ in
                guest.peerPlan == .next && guest.ended && host.ended && !host.canChooseNext
            }
            guest.takeBreak()
            try await until("The viewer can step away after playback without sending a pause") { _,_ in
                host.partnerAway && !guest.canPauseForBreak && !guest.canResumeBreak && guest.ended
            }
            guest.returnFromBreak(resume:true)
            guest.setPlan(.next)
            try await until("An explicit one-time agreement opens episode 5 in pause") {
                host.current?.number=="5" && guest.current?.number=="5" && host.countdown>0 && guest.countdown>0 &&
                $0.holding && $1.holding && $0.paused && $1.paused
            }
            try await until("Both screens decode the voted episode in sync without carrying the old votes") {
                together($0,$1) && $0.local && $1.local && $0.frames>1 && $1.frames>1 &&
                host.myPlan==nil && guest.peerPlan==nil && !host.marathon && !guest.marathon
            }
        }
        guest.leave()
        try await until("Leaving clears both rooms and the sync flag") {
            !$0.paired && !$1.paired && !$0.holding && !$1.holding && host.phase == .idle && guest.phase == .idle
        }
        try await b.run("q('.np-progress').value=65;q('.np-progress').dispatchEvent(new Event('input'))")
        try await Task.sleep(for: .milliseconds(250))
        let left = try await a.inspect(), right = try await b.inspect()
        try check(left.seconds < 60 && right.seconds >= 65 && b.actions.count == 2, "Each person regains control of their own player")
        try check(a.blocked + b.blocked == 0 && a.issues.isEmpty && b.issues.isEmpty, "Zero external navigations and link errors")
        print("Tests passed \(count)/\(count) · Pulses \(a.pulses) and \(b.pulses)")
    }
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {
                try await run()
                exit(0)
            } catch {
                print("FAIL · \(error)")
                exit(1)
            }
        }
        app.run()
    }
}
