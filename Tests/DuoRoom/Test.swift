import Foundation

@MainActor private final class Screen {
    let room = DuoRoom()
    var output = [[String: Any]]()
    var notifications = 0

    init() {
        room.display = { [weak self] in self?.output.append($0) }
        room.notify = { [weak self] in self?.notifications += 1 }
    }

    func events(_ kind: String) -> [[String: Any]] {
        output.filter { $0["kind"] as? String == kind }
    }
    var sync: [String: Any] { events("sync").last ?? [:] }
    var stopped: Bool? { sync["paused"] as? Bool }
    var time: Double { sync["seconds"] as? Double ?? -1 }
    var rate: Double? { sync["speed"] as? Double }
    var forced: Bool { sync["force"] as? Bool == true }

    func pulse(_ seconds: Double = 40, duration: Double = 1440, episode: String = "7",
               source: String = "jk", slug: String = "orbita", hidden: Bool = false,
               paused: Bool = true, waiting: Bool = false, speed: Double = 1, next: String = "") {
        room.input("pulse", [
            "mode": "media", "seconds": seconds, "duration": duration, "paused": paused,
            "waiting": waiting, "speed": speed, "source": source, "slug": slug, "number": episode,
            "privateVideo": hidden, "title": "Órbita", "label": "Episodio " + episode, "duoNext":next,
            "stream": "https://example.invalid/personal"
        ] as [String: Any])
    }

    func finish(_ episode:String,_ next:String){
        room.input("pulse", ["mode":"ended","paused":true,"seconds":1440.0,"source":"jk","slug":"orbita",
                             "number":episode,"duoNext":next] as [String:Any])
    }

    func action(_ kind: String, _ seconds: Double, speed: Double = 1, paused: Bool = false) {
        room.input("duoAction", [
            "type": kind, "seconds": seconds, "speed": speed, "paused": paused
        ] as [String: Any])
    }
}

@main @MainActor private struct Test {
    static var passed = 0

    static func check(_ ok: Bool, _ name: String, line: UInt = #line) {
        guard ok else {
            print("FAIL on line \(line) · \(name)")
            exit(1)
        }
        passed += 1
        print("OK · \(name)")
    }

    static func until(_ name: String, _ condition: () -> Bool, line: UInt = #line) async throws {
        for _ in 0..<400 {
            if condition() { break }
            try await Task.sleep(for: .milliseconds(10))
        }
        check(condition(), name, line: line)
    }

    static func main() async throws {
        let a = Screen(), b = Screen()
        let host = a.room, guest = b.room
        defer { host.leave(); guest.leave() }
        guest.join("invitación rota")
        host.create(address: "http://example.org")
        check(host.phase == .idle && guest.phase == .idle && !host.status.isEmpty && !guest.status.isEmpty,
              "Invalid code and insecure server rejected")
        a.pulse()
        host.create()
        try await until("Room waits on loopback") {
            host.phase == .waiting && DuoInvitation.parse(host.invitation)?.address.hasPrefix("127.0.0.1:") == true
        }
        guest.join(host.invitation)
        try await until("Two instances paired by authenticated TCP") {
            host.phase == .paired && guest.phase == .paired && host.latency != nil && guest.latency != nil
        }
        check(host.host && !guest.host && host.invitation.isEmpty && !host.remote && !guest.remote &&
              a.events("room").last?["paired"] as? Bool == true && b.events("room").last?["paired"] as? Bool == true,
              "Hides the code, assigns roles and informs both players")
        check(host.current?.valid == true && host.current?.title == "Órbita",
              "The video that was open before creating the room is preserved")
        b.pulse()
        guest.passTurn()
        check(!guest.host && host.host,"Only the current chooser can hand over control")
        host.passTurn()
        try await until("Switch turns without creating a new room") {guest.host && !host.host}
        guest.propose()
        try await until("Guest can propose after taking the turn") {host.matches && guest.peerLoaded}
        guest.passTurn()
        check(guest.host && !host.host,"An open proposal retains the turn")
        guest.withdraw()
        guest.passTurn()
        try await until("Withdrawing the proposal allows handing back the turn") {host.host && !guest.host && host.offer == nil}
        guest.propose()
        check(guest.offer == nil && host.offer == nil, "Only the host can propose")
        a.pulse(slug: "../../privado")
        host.propose()
        check(host.current == nil && host.offer == nil, "Invalid locator discarded")
        a.pulse(hidden: true)
        host.propose()
        try await until("The guest receives the private proposal") { guest.offer != nil }
        let hidden = try JSONEncoder().encode(guest.offer!)
        let encoded = String(decoding: hidden, as: UTF8.self)
        check(guest.offer?.title == "Vídeo privado" && guest.offer?.part == "" && !guest.canOpen &&
              guest.offer?.source == nil && guest.offer?.slug == nil && guest.offer?.number == nil &&
              !encoded.contains("Órbita") && !encoded.contains("orbita") && !encoded.contains("personal"),
              "Private proposal hides title, episode, URL and locator")
        guest.openOffer()
        check(b.events("open").isEmpty && guest.matches,
              "Recognizable private local file without remote opening")
        host.withdraw()
        try await until("Withdrawing the proposal clears the room") { guest.offer == nil && !host.holding }
        a.pulse(source: "privado")
        check(host.current?.shareable == false && host.current?.title == "Vídeo privado",
              "Sources outside the shareable catalog also stay hidden")

        b.pulse(episode: "8")
        a.pulse()
        host.propose()
        try await until("A new proposal detects that the other person has another episode") {
            guest.canOpen && !guest.matches && !guest.wrongCut
        }
        check(a.stopped == true && host.holding && !guest.holding,
              "The host holds the proposed video on pause")
        guest.toggleReady()
        check(!guest.meReady, "A different episode prevents the approval")
        guest.openOffer()
        let opened = b.events("open").last
        check(opened?["source"] as? String == "jk" && opened?["number"] as? String == "7" &&
              opened?["slug"] as? String == "orbita" && opened?["stream"] == nil &&
              (opened?["ticket"] as? String)?.isEmpty == false,
              "Open asks the local player to solve the episode without sharing the URL")
        guest.input("pulse", ["mode": "error"])
        check(!guest.status.isEmpty && guest.canOpen, "Failed opening allows retry")
        guest.openOffer()
        b.pulse(duration: 1443.01)
        guest.toggleReady()
        check(guest.wrongCut && !guest.canOpen && !guest.meReady && !host.peerLoaded,
              "Reject matching episodes with runtime differences over three seconds")
        b.pulse(120, duration: 1443)
        try await until("The three-second limit is accepted and the host is advised") {
            guest.matches && host.peerLoaded && !guest.wrongCut
        }
        guest.toggleReady()
        try await until("A single approval does not start playback") {
            host.peerReady && !host.meReady && host.countdown == 0 && !guest.active
        }
        host.toggleReady()
        try await until("Countdown begins at three when both are ready") {
            host.countdown == 3 && guest.countdown == 3
        }
        guest.toggleReady()
        try await until("Cancel countdown without starting video") {
            host.countdown == 0 && guest.countdown == 0 && !host.meReady && !guest.meReady &&
            !host.peerReady && !guest.peerReady && !host.active && !guest.active
        }
        let start = ProcessInfo.processInfo.systemUptime
        host.toggleReady()
        guest.toggleReady()
        for n in [3, 2, 1] {
            try await until("Both countdowns show \(n)") { host.countdown == n && guest.countdown == n }
            check(a.stopped == true && b.stopped == true && a.time == 40 && b.time == 40,
                  "Both wait at the host position during countdown")
        }
        try await until("Shared playback starts") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false
        }
        check(ProcessInfo.processInfo.systemUptime - start >= 2.95 && host.countdown == 0 &&
              guest.countdown == 0 && a.sync["identity"] as? String == "jk/orbita/7" &&
              b.sync["identity"] as? String == "jk/orbita/7" && abs(a.time - b.time) < 0.6,
              "The start respects three seconds and the identity of the proposal")

        a.action("pause", 47, paused: true)
        try await until("Host pause applies to both") {
            host.paused && guest.paused && a.stopped == true && b.stopped == true && b.time == 47
        }
        guest.togglePlayback()
        try await until("The other person can resume playback") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false
        }
        b.action("pause", 53, paused: true)
        try await until("The guest can also pause") {
            host.paused && guest.paused && a.stopped == true && b.stopped == true && a.time == 53
        }
        b.action("seek", 412, paused: true)
        try await until("Guest seek preserves pause and forces position") {
            a.forced && b.forced && a.time == 412 && b.time == 412 && host.paused && guest.paused
        }
        a.action("rate", 412, speed: 1.25, paused: true)
        try await until("The speed change is reflected in the two players") {
            a.rate == 1.25 && b.rate == 1.25 && !a.forced && !b.forced
        }
        let firstCount = a.events("sync").count, secondCount = b.events("sync").count
        a.action("rate", 412, speed: 8)
        b.action("seek", 2000)
        b.action("seek", -1)
        a.pulse(412, speed: 1.25)
        b.pulse(412, speed: 1.25)
        try await Task.sleep(for: .milliseconds(180))
        check(a.events("sync").count == firstCount && b.events("sync").count == secondCount,
              "Confirmations and invalid controls do not echo")
        guest.resync()
        try await until("The resynchronization requested by the guest forces a correction for both") {
            a.forced && b.forced && a.time == 412 && b.time == 412
        }
        a.action("play", 412, speed: 1.25)
        try await until("Host resumes at agreed speed") {
            host.playingTogether && guest.playingTogether && a.rate == 1.25 && b.rate == 1.25
        }
        b.pulse(412, paused: false, waiting: true, speed: 1.25)
        try await until("If the guest loads, the host waits without blocking the guest buffer") {
            host.peerWaiting && guest.stalled && !host.playingTogether && !guest.playingTogether &&
            a.stopped == true && b.stopped == false && !host.paused && !guest.paused
        }
        b.pulse(412, paused: false, waiting: false, speed: 1.25)
        try await until("Guest recovery resumes both") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false
        }
        a.pulse(413, paused: false, waiting: true, speed: 1.25)
        try await until("If the host waits, the guest stops") {
            host.stalled && guest.peerWaiting && a.stopped == false && b.stopped == true
        }
        a.pulse(413, paused: false, waiting: false, speed: 1.25)
        try await until("Host buffer recovery resumes both at previous speed") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false &&
            a.rate == 1.25 && b.rate == 1.25
        }

        b.pulse(413, paused: false, waiting: true, speed: 1.25)
        try await until("A new guest wait stops the host") {
            host.peerWaiting && guest.stalled && a.stopped == true
        }
        a.action("pause", 413, speed: 1.25, paused: true)
        try await until("Manual pause is accepted during waiting") {
            host.paused && guest.paused && a.stopped == true && b.stopped == true
        }
        b.pulse(413, paused: true, waiting: false, speed: 1.25)
        try await until("Buffer recovery does not override manual pause") {
            !host.peerWaiting && !guest.stalled && host.paused && guest.paused &&
            a.stopped == true && b.stopped == true
        }
        b.action("play", 413, speed: 1.25)
        try await until("Both can resume after manual pause") {
            host.playingTogether && guest.playingTogether && a.rate == 1.25 && b.rate == 1.25
        }

        let loading = ["mode": "loading", "source": "jk", "slug": "orbita", "number": "7"]
        host.input("pulse",loading)
        try await until("Host provider switch waits without releasing the episode") {
            guest.peerWaiting && host.active && guest.active && b.stopped == true
        }
        a.pulse(414, paused: false, speed: 1.25)
        try await until("Revalidate edition and sync when the copy recovers") {
            guest.playingTogether && host.playingTogether && a.forced && b.forced
        }
        guest.input("pulse",loading)
        try await until("Wait for guest fallback") {
            host.peerWaiting && guest.stalled && a.stopped == true
        }
        b.pulse(414, paused: false, speed: 1.25)
        try await until("The guest returns to the same position") {
            guest.playingTogether && host.playingTogether && b.forced && !host.peerWaiting
        }
        host.chat("   \n ")
        a.pulse(415, paused: false, speed: 1.25)
        host.chat("  ¿Viste\u{202e} eso?  ")
        try await until("Chat delivers one sanitized message with video position") {
            host.messages.count == 1 && guest.messages.count == 1 &&
            host.messages[0].mine && !guest.messages[0].mine && guest.messages[0].at == 415 &&
            guest.messages[0].text == "¿Viste eso?"
        }
        guest.chat(String(repeating: "x", count: 300))
        try await until("Cap long messages at both ends") {
            host.messages.last?.text.count == 240 && guest.messages.last?.text.count == 240
        }
        let alerts = a.notifications
        guest.react(.heart)
        guest.react(.hug)
        try await until("The heart appears in the conversation and both players") {
            host.messages.last?.reaction == .heart && guest.messages.last?.reaction == .heart &&
            a.events("reaction").last?["value"] as? String == "heart" &&
            b.events("reaction").last?["value"] as? String == "heart" && a.notifications == alerts + 1
        }
        check(host.messages.count == 3 && guest.messages.count == 3, "Consecutive reactions filtered")
        guest.muted = true
        host.react(.fire)
        try await until("Muting animations retains the other message") {
            guest.messages.last?.reaction == .fire && b.events("reaction").count == 1 &&
            a.events("reaction").count == 2
        }
        let note = guest.messages.first!
        check(guest.canReturn(to:note),"Bookmark valid for the active proposal")
        guest.returnTo(note)
        try await until("Bookmark returns both Macs to the same scene") {
            a.forced && b.forced && abs(a.time-415) < 0.1 && abs(b.time-415) < 0.1
        }
        guest.takeBreak()
        try await until("Away notice pauses both players") {
            host.paused && guest.paused && host.messages.last?.text.contains("Ya vuelvo") == true
        }
        b.pulse(episode: "8")
        try await until("Changing episode as guest interrupts previous synchronization") {
            !host.active && !guest.active && !host.peerLoaded && !guest.matches &&
            !host.meReady && !guest.meReady && a.stopped == true
        }
        a.pulse(episode: "8")
        try await until("When changing the host, the previous proposal is withdrawn") {
            host.offer == nil && guest.offer == nil && !host.holding && !guest.holding
        }
        host.propose()
        try await until("The new episode is recognized with a different proposal identifier") {
            host.matches && guest.matches && host.peerLoaded &&
            (b.events("room").last?["ticket"] as? String) != (opened?["ticket"] as? String)
        }
        check(!guest.canReturn(to:note),"The mark of an earlier proposal does not affect the new episode")
        host.setMarathon(true)
        check(!host.marathon,"Cannot activate advance without another available episode")
        a.pulse(episode:"8",next:"../9")
        check(host.nextNumber==nil,"Routes as episode numbers are not supported")
        a.pulse(episode:"8",next:"9")
        b.pulse(episode:"8",next:"10")
        host.setMarathon(true)
        try await until("Consent is bilateral and specific to the series"){guest.peerNext=="9" && !guest.agreed}
        guest.setMarathon(true)
        try await until("The two catalogues must match on the next episode"){host.peerNext=="10" && !host.agreed}
        b.pulse(episode:"8",next:"9")
        try await until("They both agree to move forward"){host.agreed && guest.agreed}
        guest.setMarathon(false)
        try await until("Consent may be withdrawn"){!host.agreed && !guest.agreed}
        guest.setMarathon(true)
        host.toggleReady()
        guest.toggleReady()
        try await until("Playback synchronized before advance"){host.active && guest.active && host.agreed}
        a.finish("8","9")
        try await Task.sleep(for:.milliseconds(90))
        check(host.ended && !host.advancing && a.events("advance").isEmpty && b.events("advance").isEmpty,"One ending cannot advance the other screen")
        b.finish("8","9")
        try await until("Both endings trigger one verified transition"){
            host.advancing && guest.advancing && a.events("advance").count==1 && b.events("advance").count==1
        }
        let command=a.events("advance").first!
        check(command["number"] as? String=="9" && command["previous"] as? String=="jk/orbita/8" &&
              command["ticket"] as? String==b.events("advance").first?["ticket"] as? String &&
              a.events("room").last?["holding"] as? Bool==true,
              "Handoff identifies the session and prevents independent auto-advance")
        b.pulse(0,episode:"9",next:"10")
        check(!guest.active && guest.advancing,"The fastest device waits for the other one in pause")
        a.pulse(0,episode:"9",next:"10")
        try await until("Verify matching cuts after both load and count down together"){host.countdown==3 && guest.countdown==3}
        try await until("The next episode starts on both screens automatically"){
            host.playingTogether && guest.playingTogether && !host.advancing && !guest.advancing &&
            host.agreed && guest.agreed && abs(a.time-b.time)<0.6
        }
        b.finish("9","10")
        a.finish("9","10")
        try await until("Consent persists for the next episode"){host.advancing && guest.advancing}
        a.pulse(0,episode:"10")
        b.pulse(0,duration:1401,episode:"10")
        try await until("Different cuts cancel auto-advance on both screens and retain chat"){
            !host.advancing && !guest.advancing && !host.active && !guest.active && !host.marathon && !guest.marathon &&
            !guest.messages.isEmpty && !host.holding && !guest.holding
        }
        guest.input("reset")
        try await until("When changing profile, the room is closed and alerted to the other end") {
            host.phase == .idle && guest.phase == .idle && !host.status.isEmpty
        }
        check(host.messages.isEmpty && guest.messages.isEmpty && !guest.muted &&
              host.current == nil && guest.current == nil && host.offer == nil && guest.offer == nil &&
              a.events("room").last?["paired"] as? Bool == false &&
              b.events("room").last?["paired"] as? Bool == false,
              "Closing deletes chat, session preferences and status of both players")
        print("DuoRoom · \(passed) checks passed")
    }
}
