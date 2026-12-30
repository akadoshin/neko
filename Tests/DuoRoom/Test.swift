import Foundation

@MainActor private final class Screen {
    let room:DuoRoom
    var output = [[String: Any]]()
    var notifications = 0

    init(_ relay:String? = nil) {
        room = relay.map { $0 == DuoRoom.managedAddress ? DuoRoom() : DuoRoom(testRelay:$0) } ?? DuoRoom()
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
               paused: Bool = true, waiting: Bool = false, speed: Double = 1, next: String = "",
               seeking: Bool = false, ahead:Double? = nil, follow:Bool=false, manualNext:String?=nil) {
        var sample:[String:Any]=[
            "mode": "media", "seconds": seconds, "duration": duration, "paused": paused,
            "waiting": waiting, "seeking": seeking, "speed": speed, "source": source, "slug": slug, "number": episode,
            "privateVideo": hidden, "title": "Órbita", "label": "Episodio " + episode, "duoNext":next,"duoFollow":follow,
            "stream": "https://example.invalid/personal"
        ]
        if let manualNext {sample["duoPlanNext"]=manualNext}
        if let ahead {sample["readyState"]=4;sample["ahead"]=ahead}
        room.input("pulse",sample)
    }

    func finish(_ episode:String,_ next:String,manualNext:String?=nil){
        room.input("pulse", ["mode":"ended","paused":true,"seconds":1440.0,"source":"jk","slug":"orbita",
                             "number":episode,"duoNext":next,"duoPlanNext":manualNext ?? next] as [String:Any])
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

    static func quickStart(_ address:String) async throws {
        let a = Screen(address), b = Screen(address)
        let host = a.room, guest = b.room
        defer {host.leave();guest.leave()}
        var changes=[String?]()
        host.publishInvite = {changes.append($0)}
        a.pulse(140,paused:false)
        host.startTogether()
        check(host.holding && a.stopped==true && a.events("room").last?["waiting"] as? Bool==true &&
              a.events("room").last?["host"] as? Bool==true && a.events("open").isEmpty,
              "A playing host pauses at creation, before the relay is ready")
        a.pulse(140)
        host.startTogether()
        try await until("Quick start publishes one invitation after connecting") {
            host.phase == .waiting && changes.count == 1 && changes.first == host.invitation
        }
        let invite=host.invitation
        guest.householdInvite(invite,from:"Nova")
        check(guest.phase == .idle && guest.hasHouseholdInvite && guest.invitingProfile=="Nova",
              "A household invitation never connects until accepted")
        guest.startTogether()
        check(guest.phase == .idle && guest.hasHouseholdInvite,"Undated invitations require explicit acceptance")
        guest.householdInvite(nil)
        guest.householdInvite(invite,from:"Nova",sentAt:Date().timeIntervalSince1970-60)
        guest.startTogether()
        check(guest.phase == .idle && guest.hasHouseholdInvite,"An older invite never wins a new call")
        guest.acceptHousehold()
        try await until("Accept opens the shared episode and retracts the invitation") {
            host.meReady && changes.count==2 && changes[1]==nil && b.events("open").count==1
        }
        let packet=b.events("open")[0]
        check(packet["automatic"] as? Bool==true && packet["slug"] as? String=="orbita" &&
              packet["source"] as? String=="jk" && packet["number"] as? String=="7" &&
              packet["stream"]==nil && !guest.hasHouseholdInvite && !guest.meReady,
              "Only the catalog locator is opened and playback waits for the local media")
        guest.input("screen")
        b.pulse(waiting:true)
        check(guest.matches && !guest.meReady && guest.preparing,"Wait for the guest's initial buffer")
        b.pulse(seeking:true)
        check(!guest.meReady && guest.preparing,"A guest still finding its resume point cannot start the countdown")
        b.pulse()
        try await until("Exact episode and duration auto-confirm both viewers") {
            host.countdown>0 && guest.countdown>0
        }
        try await until("Both screens play on the same timeline") {host.active && guest.active}
        check(abs(a.time-b.time)<1 && abs(a.time-140)<1 && a.stopped==false && b.stopped==false,
              "Both viewers start at the host's position")
        guest.togglePlayback()
        try await until("Guest pauses both screens") {host.paused && guest.paused}
        // Report the applied clock as WebKit does. Otherwise the guest's old
        // resume position would correctly defer the host's chat as a spoiler.
        a.pulse(a.time)
        b.pulse(b.time)
        host.chat("Perfect")
        guest.react(.heart)
        try await until("Chat and reactions still work over the relay") {
            host.messages.contains{$0.reaction == .heart} && guest.messages.contains{$0.text=="Perfect"}
        }
        check(a.events("room").last?["follow"] as? Bool==true,"Active host can keep watching together")
        a.finish("7","")
        host.input("screen","player")
        a.pulse(0,episode:"1",slug:"luna",waiting:true,follow:true)
        check(host.preparing && host.offer==nil,"Changing shows waits for the host buffer")
        a.pulse(0,episode:"1",slug:"luna",follow:true)
        try await until("The next show opens without a second invitation") {b.events("open").count==2}
        check(b.events("open").last?["previous"] as? String=="jk/orbita/7" && host.meReady,
              "Only a prior shared player may be replaced")
        guest.input("screen","player")
        b.pulse(0,episode:"1",slug:"luna",waiting:true)
        check(!guest.meReady && host.countdown==0 && a.stopped==true,"No solo head start")
        b.pulse(0,episode:"1",slug:"luna")
        try await until("New countdown on both players") {host.countdown>0 && guest.countdown>0}
        check(a.events("room").last?["countdown"] as? Int==3,"Player stage sees the room countdown")
        try await until("Both start the next series at the same time") {host.active && guest.active}
        check(abs(a.time-b.time)<1 && a.time<1 && a.stopped==false && b.stopped==false,"Fresh timeline")
        host.withdraw()
        host.input("screen")
        a.pulse(0,episode:"8",follow:true)
        check(host.offer==nil,"Withdrawing cancels automatic continuation")
        host.propose()
        try await until("Manual offer needs explicit approval") {guest.offer?.number=="8"}
        check(b.events("open").count==2 && !guest.meReady && !host.meReady,"No automatic offer after withdrawal")
        host.input("reset")
        try await until("Profile change disconnects both screens") {guest.phase == .idle}
        check(changes.count==2 && !host.automatic && !guest.automatic,"Published invitation is cleared once")

        func pair(_ label:String) async throws {
            host.startTogether()
            try await until("Relay ready · "+label) {host.phase == .waiting}
            guest.join(host.invitation)
            try await until("Relay paired · "+label) {guest.phase == .paired && host.phase == .paired}
        }
        func reset() async throws {
            host.input("reset")
            try await until("Room closes") {guest.phase == .idle}
            guest.input("reset")
        }
        guest.input("reset")
        let openings=b.events("open").count
        try await pair("Start before choosing a video")
        check(host.offer==nil && b.events("open").count==openings,"An idle room shares nothing")
        guest.pickTogether()
        host.pickTogether()
        check(a.events("pick").count==1 && b.events("pick").isEmpty &&
              a.events("room").last?["host"] as? Bool==true && b.events("room").last?["host"] as? Bool==false,
              "Only the connected host opens the picker")
        host.passTurn()
        try await until("The guest can choose first") {guest.host && guest.automatic && !host.host}
        guest.pickTogether()
        check(b.events("pick").count==1 && b.events("open").count==openings,"The guest receives an empty picker")
        guest.passTurn()
        try await until("Passing the empty picker back preserves the countdown") {host.host && host.automatic && !guest.host}
        a.pulse(20,episode:"5",waiting:true)
        check(host.offer==nil && !host.meReady && host.preparing,"Wait for the host's initial buffer")
        a.pulse(20,episode:"5",seeking:true)
        check(host.offer==nil && !host.meReady && host.preparing,"A host still seeking cannot propose a stale position")
        a.pulse(20,episode:"5")
        try await until("First video opens on a guest who pasted a code") {b.events("open").count==openings+1}
        b.pulse(duration:300,episode:"5")
        check(guest.wrongCut && !guest.meReady && !guest.automatic,"A different cut cannot start")
        b.pulse(0,episode:"5")
        check(!guest.meReady,"Auto-confirm stays disabled after a mismatched cut")
        try await reset()

        a.pulse()
        b.pulse(0,episode:"4")
        try await pair("Different video already open")
        try await until("Manual switch remains available") {guest.canOpen}
        check(b.events("open").count==openings+1 && !guest.meReady,"Never replace a different episode without a choice")
        try await reset()

        a.pulse(0,hidden:true)
        try await pair("Private video")
        check(!host.automatic && host.offer==nil && !host.meReady,"Private video is never auto-shared")
        host.propose()
        try await until("Private identifiers remain hidden") {guest.offer?.shareable==false}
        check(!guest.meReady && b.events("open").count==openings+1,"Private offers stay manual")
        try await reset()

        a.pulse()
        b.pulse()
        try await pair("Both viewers on the same episode")
        try await until("Existing episode syncs without reopening") {guest.countdown>0 && host.countdown>0}
        guest.toggleReady()
        try await until("Cancel stops countdown and revokes readiness") {guest.countdown==0 && host.countdown==0 && !host.meReady}
        check(!guest.meReady && b.events("open").count==openings+1,"Cancel never retries automatically")
        try await reset()

        changes.removeAll()
        host.startTogether()
        try await until("Publish before cancellation") {changes.count==1}
        host.leave()
        check(changes.count==2 && changes[1]==nil,"Leaving retracts an unclaimed invitation synchronously")
        host.startDirected(toFriend:true)
        try await until("A private friend invitation is ready") {host.phase == .waiting}
        host.markInvitationSent()
        host.pickTogether()
        check(host.delivery == .sent && changes.count==2 && a.events("pick").count==1,
              "A waiting friend room stays private and does not open the picker prematurely")
        a.pulse(172,paused:false)
        check(a.stopped==true && host.holding && host.offer==nil,
              "A video opened before acceptance is paused and stays local")
        host.input("screen")
        a.pulse(48,episode:"2",paused:false)
        check(host.holding && a.stopped==true && abs(a.time-48)<1 &&
              a.sync["identity"] as? String=="jk/orbita/2" && host.offer==nil,
              "Browsing a different episode before acceptance keeps the waiting pause")
        host.leave()
        host.markInvitationSent()
        let end=a.events("room").last
        check(host.delivery == .link && end?["paired"] as? Bool==false && end?["waiting"] as? Bool==false &&
              end?["holding"] as? Bool==false,"Leaving clears the pending state and ignores a late delivery acknowledgement")
        host.input("reset")
        for switched in [false,true] {
            host.startDirected(toFriend:true)
            try await until("A fresh private room is ready") {host.phase == .waiting}
            b.pulse(54,episode:"5")
            guest.acceptTogether(host.invitation,replacingCurrent:true)
            let waiting=b.events("room").last
            check(waiting?["waiting"] as? Bool==true && waiting?["automatic"] as? Bool==true &&
                  waiting?["host"] as? Bool==false,"A connecting guest announces its waiting state")
            try await until("Both viewers enter without choosing a title") {host.phase == .paired && guest.phase == .paired}
            if switched {b.pulse(2,episode:"6")}
            let prior=b.events("open").count
            a.pulse(21,episode:"3")
            try await until("The guest receives the first episode proposal") {guest.canOpen}
            if switched {
                check(b.events("open").count==prior && !guest.joining,"A new guest video never inherits earlier consent")
            } else {
                check(b.events("open").count==prior+1 && b.events("open").last?["previous"] as? String=="" &&
                      guest.joining,"A direct acceptance offers the switch to WebKit without bypassing consent")
                b.pulse(55,episode:"5")
                check(guest.joining && b.events("room").last?["automatic"] as? Bool==true,
                      "A final pulse from the previous episode cannot cancel the accepted switch")
            }
            try await reset()
        }
        print("Quick start · \(passed) checks passed")
    }

    static func reactionScope() async throws {
        let screen = Screen(), host = screen.room
        host.create()
        defer { host.leave() }
        try await until("Reaction test room opens") {host.phase == .waiting}
        let peer = DuoLink(host:false, invitation:DuoInvitation.parse(host.invitation)!)
        defer { peer.close() }
        peer.start()
        try await until("Reaction test peer connects") {peer.paired && host.phase == .paired}
        func send(_ kind:String, _ value:String, ticket:String? = nil) throws {
            var packet:[String:Any] = ["kind":kind,"text":value,"seconds":19]
            packet["ticket"] = ticket
            peer.send(try JSONSerialization.data(withJSONObject:packet))
        }
        func propose(_ number:String) -> String {
            screen.pulse(episode:number)
            host.propose()
            return screen.events("room").last!["ticket"] as! String
        }
        try send("reaction","heart")
        try await until("Room reactions before a proposal remain in chat") {
            host.messages.last?.reaction == .heart && screen.events("reaction").isEmpty
        }
        let legacy=host.messages.last!
        host.react(.laugh,to:legacy)
        check(!host.supportsReplies && !legacy.addressable && host.messages.last?.mineReply==nil,
              "Legacy peers without message IDs retain chat and cannot send a reply packet")
        host.setPlan(.here)
        check(!host.supportsPlans && !host.canPlan && host.myPlan==nil,
              "New choices are unavailable without a peer capability")
        let old = propose("7"), current = propose("8")
        try send("reaction","cry",ticket:old)
        try send("reaction","hug")
        try send("chat","Previous episode",ticket:old)
        try await until("Late chat is delivered") {host.messages.last?.text == "Previous episode"}
        check(screen.events("reaction").isEmpty && screen.events("chat").isEmpty && host.messages.count == 4 &&
              host.messages.allSatisfy { $0.ticket == nil && $0.at == nil },
              "Stale and unscoped notes never animate or link into the new episode")
        let burst = DuoReaction.allCases
        for reaction in burst {try send("reaction",reaction.rawValue,ticket:current)}
        try send("chat","New episode",ticket:current)
        try await until("Chat arrives during a burst") {host.messages.last?.text == "New episode"}
        let recent = host.messages.dropFirst(4)
        check(recent.compactMap(\.reaction) == burst && recent.allSatisfy { $0.at == 19 },
              "All supported reactions and chat keep their scene links")
        let stickers = screen.events("reaction")
        check(stickers.count == 1 && stickers.first?["value"] as? String == burst.first?.rawValue &&
              stickers.first?["ticket"] as? String == current && stickers.first?["identity"] as? String == "jk/orbita/8",
              "Only the first sticker in a burst animates, scoped to the displayed episode")
        host.react(.kiss)
        check(screen.events("reaction").count == 2 && screen.events("reaction").last?["value"] as? String == "kiss",
              "An incoming burst does not block local reactions")
        let next = propose("9")
        try send("reaction","wow",ticket:next)
        try await until("New proposal accepts a reaction immediately") {
            let latest = screen.events("reaction").last
            return latest?["value"] as? String == "wow" && latest?["ticket"] as? String == next &&
                latest?["identity"] as? String == "jk/orbita/9"
        }
        try await Task.sleep(for:.milliseconds(360))
        try send("reaction","hug",ticket:next)
        try await until("Animation budget recovers on the same episode") {
            screen.events("reaction").last?["value"] as? String == "hug"
        }
        host.withdraw()
        func plan(_ value:String,ticket:String?=nil) throws {
            var packet:[String:Any]=["kind":"ping","supportsPlans":true,"plan":value]
            packet["ticket"]=ticket
            peer.send(try JSONSerialization.data(withJSONObject:packet))
        }
        try plan("here")
        try await until("New peers can signal presence in the lobby") {host.peerPlan == .here}
        try plan("done",ticket:next)
        try plan("next")
        try plan("unknown")
        try send("chat","Received")
        try await until("All delayed and malformed choices arrived before chat") {host.messages.last?.text=="Received"}
        check(host.peerPlan == .here && !host.continuationBlocked,
              "A stale ticket, invalid next episode or unknown choice cannot change a lobby decision")
    }

    static func messageReplies() async throws {
        let a=Screen(),b=Screen(),host=a.room,guest=b.room
        defer {host.leave();guest.leave()}
        a.pulse();b.pulse()
        host.create()
        try await until("Message test room opens") {host.phase == .waiting}
        guest.join(host.invitation)
        try await until("Two authenticated peers negotiate message reactions") {host.supportsReplies && guest.supportsReplies}
        host.propose()
        try await until("Both peers have the same video") {host.peerLoaded && guest.matches}
        host.toggleReady();guest.toggleReady()
        try await until("Message test starts after the shared countdown") {host.active && guest.active}
        host.chat("   Clear\u{202e} text   ")
        try await until("Only sanitized incoming chat floats on the correct screen") {
            let event=b.events("chat").last
            return a.events("chat").isEmpty && event?["text"] as? String=="Clear text" &&
                event?["identity"] as? String=="jk/orbita/7" && event?["mine"] as? Bool==false &&
                event?["ticket"] as? String==b.events("room").last?["ticket"] as? String
        }
        let sent=host.messages[0],received=guest.messages[0]
        check(sent.id==received.id && sent.addressable && received.addressable,"The same message ID reaches both devices")
        guest.react(.hug,to:received)
        host.react(.heart,to:sent)
        try await until("Each sender has one independent reaction on the same message") {
            host.messages[0].peerReply == .hug && guest.messages[0].mineReply == .hug &&
            host.messages[0].mineReply == .heart && guest.messages[0].peerReply == .heart
        }
        check(a.events("reaction").last?["reply"] as? Bool==true && a.events("reaction").last?["mine"] as? Bool==false &&
              b.events("reaction").isEmpty,"Only the original author sees a floating reply")
        guest.react(.kiss,to:received)
        try await until("Changing a reaction updates the original instead of appending chat") {
            host.messages.count==1 && guest.messages.count==1 && host.messages[0].peerReply == .kiss
        }
        guest.react(.kiss,to:received)
        try await until("Tapping the same reaction removes only that sender's choice") {
            host.messages[0].peerReply==nil && host.messages[0].mineReply == .heart && guest.messages[0].mineReply==nil
        }
        guest.muted=true
        host.chat("Muted")
        host.react(.wow)
        try await until("Muting hides incoming chat and stickers without losing the conversation") {
            guest.messages.count==3 && b.events("chat").count==1 && b.events("reaction").isEmpty
        }
        check(a.events("reaction").last?["mine"] as? Bool==true,"The player's own sticker keeps its attribution")
        guest.react(.cry,to:guest.messages[2])
        try await until("Sticker messages accept replies") {host.messages[2].peerReply == .cry}
        guest.muted=false
        a.pulse(75)
        host.chat("Future scene")
        host.react(.fire,to:sent)
        try await Task.sleep(for:.milliseconds(90))
        check(guest.messages.count==3 && guest.messages[0].peerReply == .heart && b.events("chat").count==1,
              "A message and an edit from a future scene reveal nothing early")
        b.pulse(75)
        try await until("The reply and chat appear together at the right scene") {
            guest.messages[0].peerReply == .fire && b.events("chat").last?["text"] as? String=="Future scene"
        }
        host.beginReply(to:sent)
        check(host.replyingTo==sent.id,"Only a visible message can be quoted")
        host.cancelReply()
        check(host.replyingTo==nil,"Cancel does not send a reply")
        guest.beginReply(to:received)
        guest.takeBreak(pause:false)
        try await until("Notify-only break does not interrupt playback or lose a draft") {
            host.partnerAway && guest.replyingTo==received.id && host.messages.last?.notice == .away &&
                host.messages.last?.replyTo==nil && guest.playingTogether && host.playingTogether
        }
        let count=guest.messages.count
        guest.takeBreak()
        check(guest.messages.count==count && !guest.canResumeBreak,"A second break tap cannot claim the playback clock")
        guest.returnFromBreak(resume:true)
        try await until("Returning from a notice keeps playback unchanged") {
            !host.partnerAway && host.messages.last?.notice == .back && host.playingTogether && guest.playingTogether
        }
        guest.chat("That scene!")
        try await until("A quoted reply references the original on both screens, without copying its text") {
            guest.replyingTo==nil && guest.messages.last?.replyTo==sent.id && host.messages.last?.replyTo==sent.id &&
                host.messages.last?.text=="That scene!" && host.original(host.messages.last?.replyTo)?.text==sent.text
        }
        guest.chat(DuoBreakNotice.away.text)
        try await until("Plain text cannot forge a status change"){host.messages.last?.text==DuoBreakNotice.away.text && !host.partnerAway}
        host.takeBreak()
        try await until("Host break ownership is acknowledged"){host.canResumeBreak && guest.partnerAway && guest.paused && !guest.canResumeBreak}
        guest.takeBreak()
        try await until("A second absence cannot take over or resume an existing pause"){
            host.partnerAway && !host.canResumeBreak && !guest.canResumeBreak
        }
        guest.returnFromBreak(resume:true)
        try await until("Only the first viewer can resume after both have returned"){
            !host.partnerAway && host.canResumeBreak && host.paused && guest.paused
        }
        host.returnFromBreak(resume:true)
        try await until("Host explicitly resumes for both viewers"){
            guest.playingTogether && host.playingTogether && !guest.partnerAway && host.myBreak==nil
        }
        guest.takeBreak()
        try await until("Guest break has a confirmed pause on both screens"){
            host.paused && guest.canResumeBreak && host.partnerAway
        }
        guest.returnFromBreak(resume:true)
        try await until("Guest can explicitly resume its own pause"){
            host.playingTogether && guest.playingTogether && !host.partnerAway
        }
        guest.takeBreak()
        try await until("Guest starts another pause"){host.paused && guest.canResumeBreak}
        a.action("play",75)
        a.action("pause",75,paused:true)
        guest.returnFromBreak(resume:true)
        try await until("Host rejects a stale guest resume after a new manual pause"){
            !host.partnerAway && host.paused && guest.paused && !guest.canResumeBreak
        }
        host.takeBreak()
        check(!host.canResumeBreak,"A break while already paused does not claim that pause")
        host.returnFromBreak(resume:true)
        try await until("A manual pause survives an availability notice and return"){
            !guest.partnerAway && guest.messages.last?.notice == .back && host.paused && guest.paused
        }
        host.beginReply(to:sent)
        for index in 1...48 {host.chat("Test \(index)")}
        try await until("Both transcripts stay bounded after messages roll off") {
            guest.messages.last?.text=="Test 48" && guest.messages.count==48 && host.messages.count==48
        }
        check(host.replyingTo==nil && host.original(sent.id)==nil,"Removing a message discards its reply preview")
        host.react(.heart,to:sent)
        check(host.messages.allSatisfy{$0.mineReply==nil},"A stale menu cannot react to an evicted message")
        host.beginReply(to:host.messages.last!)
        host.takeBreak()
        host.leave()
        check(host.myBreak==nil && !host.partnerAway && host.replyingTo==nil,"Leaving clears away and reply state")
        check(!host.supportsReplies && host.messages.isEmpty,"Leaving clears capabilities and message reactions")
    }

    static func transit() {
        var probe=DuoTransit()
        let local=2_000.0
        let first=probe.observe(sent:local,remote:40.0625,received:local+0.125)
        let spike=probe.observe(sent:local+8,remote:48.0625,received:local+10)
        let stable=probe.observe(sent:local+16,remote:56.0625,received:local+16.125)
        check([first,spike,stable].allSatisfy{$0==125},"A transient two-second RTT does not bias the lag estimate")
        check(probe.age(of:56.5,at:local+17,latency:stable)==0.5,"The best recent exchange measures individual packet age")
        check(probe.age(of:nil,at:local+17,latency:stable)==0.0625,"A peer without timestamps uses half of its typical RTT")
        check(probe.age(of:100,at:local+100,latency:stable)==0.0625,"A stale calibration cannot move the clock")
        check(probe.age(of:54,at:local+17,latency:stable)==2,"A queued packet cannot extrapolate beyond the safety bound")
    }

    // Delay individual messages on an authenticated local connection. The
    // host's monotonic clock has an arbitrary origin unrelated to the guest.
    static func jitter() async throws {
        let peer=DuoLink(host:true,invitation:.make())
        let screen=Screen(),guest=screen.room
        defer {guest.leave();peer.close()}
        let epoch=ProcessInfo.processInfo.systemUptime-35
        func stamp()->Double {ProcessInfo.processInfo.systemUptime-epoch}
        var invitation="",controls=[[String:Any]](),ping:Double?
        let ticket=UUID().uuidString
        func send(_ kind:String,_ fields:[String:Any]) throws {
            var packet=fields
            packet["kind"]=kind
            packet["ticket"]=ticket
            peer.send(try JSONSerialization.data(withJSONObject:packet))
        }
        peer.onReady={invitation=$0}
        peer.onMessage={ bytes in
            guard let packet=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any] else{return}
            switch packet["kind"] as? String {
            case "ping": ping=packet["seconds"] as? Double
            case "control": if let clock=packet["clock"] as? [String:Any] {controls.append(clock)}
            default:break
            }
        }
        peer.start()
        try await until("Jitter probe listens on loopback"){!invitation.isEmpty}
        screen.pulse()
        guest.join(invitation)
        try await until("Jitter probe receives initial ping"){ping != nil}
        let echo=["seconds":ping!,"sentAt":stamp()]
        try send("pong",echo)
        try await until("Jitter probe measures a round trip"){guest.latency != nil}
        let latency=guest.latency
        try send("offer",["movie":try JSONSerialization.jsonObject(with:JSONEncoder().encode(guest.current!))])
        try send("ready",["flag":true])
        try await until("Jitter probe shares an episode"){guest.peerReady && guest.matches}
        guest.toggleReady()
        func clock(_ at:Double,_ paused:Bool=false)->[String:Any] {
            ["clock":["seconds":at,"speed":1.5,"paused":paused,"force":false],"sentAt":stamp()]
        }
        try send("count",clock(40,true))
        try await until("Jitter probe reaches the countdown"){guest.countdown==3}
        let startAt=stamp(),start=clock(40)
        try await Task.sleep(for:.milliseconds(460))
        try send("start",start)
        try await until("Delayed start reaches the guest"){guest.active}
        check(abs(screen.time-40-(stamp()-startAt)*1.5)<0.16,"A late start advances by the packet's age at the selected speed")
        try send("pong",echo)
        let capturedAt=stamp(),snapshot=clock(63)
        try await Task.sleep(for:.milliseconds(670))
        try send("state",snapshot)
        try await until("Guest receives delayed heartbeat"){screen.time>=63}
        check(abs(screen.time-63-(stamp()-capturedAt)*1.5)<0.16,"A queued heartbeat does not pull a healthy guest behind")
        check(guest.latency==latency,"Duplicate pong cannot distort the round trip")
        guest.togglePlayback()
        try await until("Guest pause arrives"){!controls.isEmpty}
        check(abs((controls.last?["seconds"] as? Double ?? 0)-screen.time)<0.2,"Pausing uses the same timeline as the displayed video")
        var pause=clock(64,true)
        pause["sentAt"]=stamp()-0.4
        try send("state",pause)
        try await until("Queued pause freezes on the exact frame"){screen.time==64 && screen.stopped==true}
        try send("state",clock(64))
        try await until("Host resumes before a guest seek"){screen.stopped==false}
        screen.action("seek",97,speed:1.5)
        screen.pulse(97,paused:false,speed:1.5,seeking:true)
        try await until("The host receives a seek"){controls.count==2}
        let captured=stamp()
        try await Task.sleep(for:.milliseconds(400))
        try send("state",["clock":controls.last!,"sentAt":captured])
        try await until("The owner acknowledges the guest's in-flight seek"){screen.time>97.35}
        check(!screen.forced,"Acknowledging a guest seek never restarts the same range")
        try send("state",["clock":["seconds":112,"speed":1.5,"paused":false,"force":true]])
        try await until("A different seek from an older host still overrides the guest"){screen.forced && abs(screen.time-112)<0.15}
        screen.pulse(112,paused:false,waiting:true,speed:1.5)
        try send("wait",["flag":true,"seconds":112.0])
        try await until("Both devices are buffering"){guest.stalled && guest.peerWaiting}
        screen.pulse(112,paused:false,speed:1.5)
        check(screen.stopped==true && !guest.stalled && guest.peerWaiting,
              "When both buffers run dry, a recovered guest holds locally without a round trip")
        try send("wait",["flag":false])
        try await until("Clearing the last stall resumes the guest"){screen.stopped==false && guest.playingTogether}
        screen.pulse(112,paused:false,waiting:true,ahead:0)
        screen.pulse(112,paused:false,ahead:0)
        check(guest.stalled,"A readyState of 4 with an empty buffer does not immediately release a stall")
        try await until("An opaque decoder can resume without reporting ranges"){guest.playingTogether}
        screen.pulse(112,paused:false,ahead:4)
        screen.pulse(113,paused:false,seeking:true,ahead:0)
        screen.pulse(113,paused:false,ahead:0)
        check(guest.playingTogether,"A just-decoded seek gets one motion update before holding the host")
        screen.pulse(113.25,paused:false,ahead:0)
        try await Task.sleep(for:.milliseconds(720))
        check(guest.playingTogether,"Motion canceled the pending range check")
        screen.pulse(114,paused:false,seeking:true,ahead:0)
        screen.pulse(114,paused:false,ahead:0)
        screen.pulse(114,paused:false,waiting:true,ahead:0)
        check(guest.stalled,"A decoder wait interrupts the motion check immediately")
        screen.pulse(114,paused:false,ahead:3)
        screen.pulse(115,paused:false,seeking:true,ahead:0)
        screen.pulse(115,paused:false,ahead:0)
        try await Task.sleep(for:.milliseconds(1650))
        check(guest.stalled,"A known range stream still holds an empty seek after the opaque-stream timeout")
        screen.pulse(115,paused:false,ahead:1.2)
        check(guest.playingTogether,"Contiguous playback data releases the hold immediately")
        screen.pulse(116,paused:false,waiting:true,ahead:0)
        screen.pulse(116,paused:false,ahead:0)
        screen.pulse(116.32,paused:false,ahead:0)
        check(guest.playingTogether,"Actual playhead motion also releases a stale range report")
        try send("state",clock(117))
        try await until("A recovery heartbeat arrives without a usable forward range"){screen.time>=117}
        check(!screen.forced,"Recovery never forces a jump into an empty range")
        screen.pulse(116.4,paused:false,speed:1.5,ahead:5)
        try send("state",clock(117.25))
        try await until("The guest catches up inside the newly verified buffer"){screen.time>=117.25 && screen.forced}
        try send("state",clock(117.75))
        try await until("The next heartbeat uses normal speed corrections"){screen.time>=117.75 && !screen.forced}
    }

    static func planTests() async throws {
        let a=Screen(), b=Screen(), host=a.room, guest=b.room
        defer {host.leave();guest.leave()}
        host.create()
        try await until("A private room opens for decisions") {host.phase == .waiting}
        guest.join(host.invitation)
        try await until("Both ends negotiate plans over the authenticated link") {host.canPlan && guest.canPlan}
        check(!guest.planOptions.contains(.next),"The lobby has no next episode")
        let before=a.notifications
        guest.setPlan(.here)
        try await until("A check-in reaches a hidden panel without sending chat") {
            host.peerPlan == .here && a.notifications>before && host.messages.isEmpty
        }
        a.pulse(manualNext:"8")
        b.pulse(manualNext:"8")
        host.propose()
        try await until("Lobby decisions cannot leak into the proposed title") {
            guest.matches && host.peerLoaded && guest.myPlan==nil && host.peerPlan==nil
        }
        host.toggleReady()
        guest.toggleReady()
        try await until("The paired proposal starts") {host.active && guest.active}
        check(host.planOptions.contains(.next) && host.nextNumber==nil && !host.marathon,
              "A one-episode choice is available without enabling autoplay")
        guest.setPlan(.next)
        try await until("Early votes carry their own episode") {host.peerPlan == .next}
        b.pulse(manualNext:"9")
        try await until("A changed episode invalidates the earlier vote") {
            guest.myPlan == nil && host.peerPlan == nil
        }
        b.pulse(manualNext:"8")
        guest.takeBreak(pause:false)
        guest.setPlan(.done)
        try await until("An announced break blocks the chooser") {
            host.partnerAway && host.continuationBlocked && guest.myPlan==nil && guest.planOptions == [.here]
        }
        guest.setPlan(.here)
        try await until("Checking in after a break does not issue a play command") {
            !host.partnerAway && host.peerPlan == .here && guest.myBreak==nil
        }
        guest.setPlan(.done)
        try await until("The host sees a decision to stop before the end") {
            host.peerPlan == .done && a.events("room").last?["blockPick"] as? Bool == true
        }
        a.finish("7","",manualNext:"8")
        try await until("A host finishing first cannot change the other screen") {
            guest.peerEnded && !guest.ended && host.showPlans && !host.canChooseNext
        }
        b.pulse(1438,paused:false,manualNext:"8")
        b.finish("7","",manualNext:"8")
        try await until("Both players keep their end controls without a timer") {
            host.peerEnded && guest.showPlans && host.showPlans && !host.canChooseNext
        }
        host.pickTogether()
        check(a.events("pick").isEmpty,"Done for today prevents a host handoff")
        guest.setPlan(.choose)
        host.setPlan(.choose)
        try await until("Both can change their minds and request another title") {
            host.peerPlan == .choose && guest.peerPlan == .choose && host.canChooseNext
        }
        host.pickTogether()
        guest.pickTogether()
        check(a.events("pick").count==1 && b.events("pick").isEmpty &&
              a.events("pick").last?["after"] as? String == a.events("room").last?["ticket"] as? String,
              "Only the host can pick over the finished player for this ticket")
        host.setPlan(.next)
        try await until("A single vote never advances the other screen") {
            guest.peerPlan == .next && !host.advancing && !guest.advancing
        }
        host.setPlan(nil)
        try await until("Withdrawing a vote clears it remotely") {guest.peerPlan == nil}
        guest.setPlan(.next)
        try await until("The withdrawn vote cannot start a new episode") {host.peerPlan == .next && !host.advancing}
        host.setPlan(.next)
        try await until("Matching one-time votes start a single verified handoff") {
            host.advancing && guest.advancing && a.events("advance").count==1 && b.events("advance").count==1
        }
        check(a.events("advance").last?["manual"] as? Bool == true &&
              b.events("advance").last?["number"] as? String == "8" &&
              host.myPlan == nil && guest.peerPlan == nil && !guest.marathon && !host.marathon,
              "A manual handoff expires its votes and preserves the autoplay setting")
        a.pulse(0,episode:"8")
        b.pulse(0,episode:"8")
        try await until("The new episode uses the existing shared countdown") {host.active && guest.active}
        guest.takeBreak(pause:false)
        try await until("An ongoing break survives the last frame") {host.partnerAway}
        b.finish("8","")
        a.finish("8","")
        try await until("A finale keeps decisions without inventing another episode") {
            host.peerEnded && guest.peerEnded && host.showPlans && guest.showPlans &&
            !host.planOptions.contains(.next) && !guest.planOptions.contains(.next) && !host.canChooseNext
        }
        guest.setPlan(.here)
        try await until("A return at the finale reopens the title picker") {host.canChooseNext && !host.partnerAway}
        guest.takeBreak()
        try await until("End breaks have no playback controls") {
            host.partnerAway && !guest.canPauseForBreak && !guest.canResumeBreak && !host.canChooseNext
        }
        guest.returnFromBreak(resume:true)
        try await until("Returning cannot replay an ended episode") {
            !host.partnerAway && host.canChooseNext && guest.ended && host.ended
        }
        host.setPlan(.done)
        try await until("The partner sees the last choice") {guest.peerPlan == .done}
        host.input("reset")
        try await until("Room exit clears both choices and capability on both devices") {
            host.phase == .idle && guest.phase == .idle && host.myPlan==nil && guest.peerPlan==nil &&
            !host.supportsPlans && !guest.supportsPlans
        }
    }

    static func main() async throws {
        if let relay=ProcessInfo.processInfo.environment["NEKO_DUO_TEST_RELAY"] {
            try await quickStart(relay)
            return
        }
        transit()
        try await planTests()
        try await jitter()
        try await reactionScope()
        try await messageReplies()
        let a = Screen(), b = Screen()
        let host = a.room, guest = b.room
        defer { host.leave(); guest.leave() }
        let custom=DuoInvitation.make(address:"wss://example.org/duo",remote:true).text
        let managed=DuoInvitation.make(address:DuoRoom.managedAddress,remote:true).text
        guest.householdInvite(custom)
        guest.acceptTogether(custom)
        check(!guest.hasHouseholdInvite && guest.phase == .idle && !guest.status.isEmpty,
              "Household invitations cannot redirect to a custom relay")
        guest.householdInvite(managed,from:"Rin")
        check(guest.hasHouseholdInvite && guest.phase == .idle && guest.invitingProfile=="Rin",
              "Managed room is visible without automatically accepting")
        guest.input("reset")
        check(!guest.hasHouseholdInvite && guest.invitingProfile.isEmpty,"Profile switch clears invitations")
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
        b.action("pause", 49, paused: true)
        b.action("seek", 53, paused: true)
        try await until("A guest seek sent before the pause reply stays paused") {
            host.paused && guest.paused && a.stopped == true && b.stopped == true && a.time == 53 && b.time == 53
        }
        b.action("play", 53)
        b.action("seek", 64)
        try await until("A guest seek sent before the play reply keeps playing") {
            host.playingTogether && guest.playingTogether && abs(a.time-64)<0.1 && abs(b.time-64)<0.2
        }
        b.action("pause",64,paused:true)
        try await until("The guest can also pause") {host.paused && guest.paused}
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
        b.pulse(412.18, paused: false, waiting: true, speed: 1.25)
        try await until("If the guest loads, the host waits without blocking the guest buffer") {
            host.peerWaiting && guest.stalled && !host.playingTogether && !guest.playingTogether &&
            a.stopped == true && b.stopped == false && !host.paused && !guest.paused && abs(a.time-412.18)<0.01
        }
        b.pulse(412, paused: false, waiting: false, speed: 1.25)
        try await until("Guest recovery resumes both") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false
        }
        a.pulse(413, paused: false, waiting: true, speed: 1.25)
        try await until("If the host waits, the guest stops") {
            host.stalled && guest.peerWaiting && a.stopped == false && b.stopped == true && abs(b.time-413)<0.01
        }
        a.pulse(413, paused: false, waiting: false, speed: 1.25)
        try await until("Host buffer recovery resumes both at previous speed") {
            host.playingTogether && guest.playingTogether && a.stopped == false && b.stopped == false &&
            a.rate == 1.25 && b.rate == 1.25
        }

        b.pulse(50, paused: false, waiting: true, speed: 1.25)
        try await until("A stale wait stops the host without undoing the seek") {
            host.peerWaiting && guest.stalled && a.stopped == true && abs(a.time-413)<0.5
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
            host.paused && guest.paused && host.messages.last?.text == NekoLanguage.text("Let's take a break. Be right back.")
        }
        a.pulse(430, paused:true)
        host.chat("Later scene")
        try await Task.sleep(for:.milliseconds(160))
        check(guest.messages.last?.text != "Later scene","Upcoming scenes are hidden during a pause")
        b.pulse(430, paused:true)
        try await until("Scene note appears after reaching its timestamp"){guest.messages.last?.text == "Later scene"}
        b.pulse(episode: "8")
        try await until("Changing episode as guest interrupts previous synchronization") {
            !host.active && !guest.active && !host.peerLoaded && !guest.matches &&
            !host.meReady && !guest.meReady && a.stopped == true
        }
        check(guest.myBreak==nil && !host.partnerAway,"Changing the episode cancels a pending return")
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
        guest.setPlan(.done)
        try await until("An explicit stop revokes an existing marathon") {
            !guest.marathon && host.peerPlan == .done && !host.agreed
        }
        guest.setMarathon(true)
        try await until("Restarting marathon clears an incompatible choice") {
            guest.myPlan==nil && host.peerPlan==nil && host.agreed && guest.agreed
        }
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
