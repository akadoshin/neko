import AppKit
import WebKit

private struct Progress:Decodable{
    let seconds:Double,intervals:[[Double]],completed:Bool
}

extension Screen{
    func now()->Double{ProcessInfo.processInfo.systemUptime}
    func check(_ condition:Bool,_ label:String)throws{
        guard condition else{throw Failure(label)}
        print("PASS \(label)")
    }
    func guest(_ name:String)async throws{
        for _ in 0..<100 where read("operation") != nil{try await sleep(20)}
        try put("operation",name)
    }
    @discardableResult func until(_ label:String,limit:Double=9,
                         _ check:(Snapshot,Snapshot)->Bool)async throws->(Snapshot,Snapshot){
        let start=now()
        while true{
            if let error=read("error"){throw Failure("iPhone: "+error)}
            let (x,_)=try await snapshot()
            if let data=read("snapshot"){
                let y=try JSONDecoder().decode(Snapshot.self,from:Data(data.utf8))
                if x.time-y.time<0.5 && check(x,y){
                    print(String(format:"PASS %@ (%.3fs) clocks %.3f / %.3f, decoded %d / %d, presented %d / %d",
                        label,now()-start,x.seconds,y.seconds,x.frames,y.frames,x.presented,y.presented))
                    return (x,y)
                }
                if now()-start>limit{
                    throw Failure("\(label): Mac \(x), iPhone \(y), room \(room.phase), waiting \(room.peerWaiting), actions \(actions)")
                }
            }else if now()-start>limit{throw Failure("No iPhone snapshots")}
            try await sleep(45)
        }
    }
    func drift(_ x:Snapshot,_ y:Snapshot)->Double{
        // Both WKWebViews share the Mac's wall clock. Normalize sequential
        // measurements to the same instant, excluding stale snapshots.
        abs(x.seconds-y.seconds-(x.time-y.time)*y.rate)
    }
    func measure(_ label:String,scope:String)async throws{
        var trace="elapsed,mac,iphone,mac_frame,iphone_frame,mac_rate,iphone_rate,clock_gap,frame_gap\n"
        var samples=[Double](),presented=[Double](),last=0.0
        let (first,second)=try await until("Steady "+label){x,y in x.running && y.running}
        let start=now()
        let (x,y)=try await until("Continuous playback "+label){x,y in
            if x.running && y.running && y.time != last && abs(x.time-y.time)<0.18{
                samples.append(drift(x,y))
                presented.append(abs(x.mediaTime-y.mediaTime-(x.time-y.time)*y.rate))
                trace += [now()-start,x.seconds,y.seconds,x.mediaTime,y.mediaTime,x.rate,y.rate,
                          samples.last!,presented.last!].map {String(format:"%.5f",$0)}.joined(separator:",")+"\n"
                last=y.time
            }
            return now()-start>2.6
        }
        try trace.write(toFile:"\(scope)-\(label).csv",atomically:true,encoding:.utf8)
        try check(samples.count>=15 && x.presented-first.presented>=15 && y.presented-second.presented>=15,
                  "Newly presented frames on both devices")
        samples.sort()
        presented.sort()
        let p95=samples[Int(ceil(Double(samples.count)*0.95))-1]
        let paint=presented[Int(ceil(Double(presented.count)*0.95))-1]
        try check(paint<0.45,String(format:"%@ presented frame p95 %.3fs",label,paint))
        try check(p95<0.45,String(format:"%@ p95 %.3fs, peak %.3fs (%d independent samples)",label,p95,samples.last!,samples.count))
    }
    func test(scope:String)async throws{
        print("Testing "+scope)
        try await load()
        _=try await take("ready")
        try await auth("create")
        try await social("state")
        if scope=="household"{
            guard let code=try await auth("reveal")["key"] as? String else{throw Failure("No household code")}
            try put("key",code)
        }else{
            guard let code=try await social("code")["code"] as? String else{throw Failure("No friendship code")}
            try put("code",code)
        }
        try put("kind",scope)
        let peer=try await take("registered")
        if scope != "household"{try await social("approve",["peer":peer])}
        guard let contact=(try await social("state")["contacts"] as? [JSON])?.first(where:{$0["id"] as? String==peer}),
              let pub=contact["publicKey"] as? String else{throw Failure("No contact")}
        try check(contact["household"] as? Bool == (scope=="household"),"Authenticated "+scope+" profiles")
        if let folder=ProcessInfo.processInfo.environment["NEKO_TV_PAIR"] {
            try await television(URL(fileURLWithPath:folder),peer:peer,key:pub)
            return
        }
        try await eval("startPlayback()")
        for _ in 0..<160{
            let (snapshot,_)=try await snapshot()
            if snapshot.frames>36 && snapshot.ready {break}
            try await sleep(55)
        }
        let (start,_)=try await snapshot()
        try check(start.frames>8 && start.ready,"Host video ready \(start)")
        try await social("invite",["peer":peer,"publicKey":pub])
        for _ in 0..<40 {
            let (video,_)=try await snapshot()
            if video.paused && video.holding {break}
            try await sleep(50)
        }
        let (waiting,_)=try await snapshot()
        try await sleep(750)
        let (held,_)=try await snapshot()
        try check(room.phase == .waiting && !held.paired && waiting.paused && held.paused &&
                  held.holding && abs(held.seconds-waiting.seconds)<0.12,
                  "The Mac stays paused until the iPhone accepts")
        try put("invite")
        try await until("Encrypted invitation, countdown and real playback",limit:18){x,y in
            self.room.playingTogether && x.running && y.running && x.presented>15 && y.presented>15 && self.drift(x,y)<0.25
        }
        try await measure("initial",scope:scope)
        try await guest("frame")
        try await frame(URL(fileURLWithPath:scope+"-mac.png"))
        for _ in 0..<100 where !FileManager.default.fileExists(atPath:dir.appendingPathComponent("frame.png").path){try await sleep(25)}
        try FileManager.default.copyItem(at:dir.appendingPathComponent("frame.png"),to:URL(fileURLWithPath:scope+"-phone.png"))
        try await guest("drift")
        try await sleep(320)
        try await until("Host corrects an independent six-second media jump"){x,y in
            x.running && y.running && x.seconds<12 && self.drift(x,y)<0.4 && self.read("operation")==nil
        }
        try await guest("toggle")
        // Both decoders may be paused for buffering before the phone's
        // pause command reaches the host. Require its actual acknowledgement.
        try await until("Pause from phone"){x,y in
            self.room.paused && x.paused && y.paused && !x.seeking && !y.seeking
        }
        try await eval("exercise('toggle')")
        try await until("Both players resume before the rapid controls"){x,y in
            self.room.playingTogether && x.running && y.running
        }
        try await guest("pauseSeek")
        try await until("Immediate pause and seek from phone"){x,y in
            x.paused && y.paused && abs(x.seconds-12)<0.2 && abs(y.seconds-12)<0.2 && !x.seeking && !y.seeking
        }
        try await sleep(450)
        try await until("No delayed reply undoes the guest pause",limit:1){x,y in
            self.room.paused && x.paused && y.paused && abs(x.seconds-12)<0.2 && abs(y.seconds-12)<0.2
        }
        try await eval("exercise('toggle')")
        let delayPhone=ProcessInfo.processInfo.environment["NEKO_CROSS_DELAY"]=="phone"
        let blocked=delayPhone ? "iPhone":"Mac",partner=delayPhone ? "Mac":"iPhone"
        let (hostBefore,guestBefore)=try await until("Resume from Mac"){x,y in
            x.running && y.running && x.seconds>13 && self.drift(x,y)<0.4
        }
        let pre=delayPhone ? guestBefore:hostBefore
        try check(pre.end<50,"Seek target outside \(blocked) buffer")
        if delayPhone{try await eval("exercise('stall')")}else{try await guest("stall")}
        try await until("Real Range starvation on \(blocked) pauses \(partner)",limit:8){x,y in
            let waiting=delayPhone ? y:x,other=delayPhone ? x:y
            return other.paused && (waiting.state<3 || waiting.seeking) && (waiting.waits>pre.waits || waiting.seconds>50)
                && (delayPhone ? self.room.peerWaiting:self.room.stalled)
        }
        try await sleep(850)
        let (hostHeld,guestHeld)=try await until("\(partner) remains paused while socket is blocked",limit:1){x,y in
            (delayPhone ? x:y).paused && FileManager.default.fileExists(atPath:"delayed")
        }
        try Data().write(to:URL(fileURLWithPath:"release"))
        let (hostFrame,guestFrame)=try await until("Both present the seek target after bytes are released"){x,y in
            x.running && y.running && !self.room.stalled && !self.room.peerWaiting && self.drift(x,y)<0.4 &&
                x.presented>hostHeld.presented && y.presented>guestHeld.presented &&
                [x,y].allSatisfy{$0.seconds>=52 && (51.95...55).contains($0.mediaTime) && abs($0.mediaTime-$0.seconds)<0.25}
        }
        print(String(format:"PASS Released seek, actual presented frames at %.3fs / %.3fs",hostFrame.mediaTime,guestFrame.mediaTime))
        try await measure("post-buffer",scope:scope)
        try await guest("checkIn")
        try await until("The iPhone check-in pauses both screens"){x,y in
            self.room.paused && x.paused && y.paused && self.drift(x,y)<0.4
        }
        try await guest("checkInResume")
        try await until("Both screens resume from the check-in"){x,y in
            self.room.playingTogether && x.running && y.running && self.drift(x,y)<0.4
        }
        try await eval("exercise('undoSeek')")
        try await until("Backward seek from Mac"){x,y in
            x.running && y.running && x.seconds>=19 && x.seconds<22 && self.drift(x,y)<0.4
        }
        try await measure("post-seek",scope:scope)
        try await guest("toggle")
        try await until("Final pause"){x,y in self.room.paused && x.paused && y.paused}
        try await sleep(380)
        try await guest("progress")
        let phone=try await take("history")
        try await verifySavedEpisode()
        print("PASS Both profiles recovered their own encrypted episode from the server with empty local caches")
        guard let host=try await page.evaluateJavaScript("inspectProgress()") as? String else{throw Failure("Missing local progress")}
        for (name,value) in [("Mac",host),("iPhone",phone)]{
            let p=try JSONDecoder().decode(Progress.self,from:Data(value.utf8))
            try check(!p.completed && (52...60).contains(p.seconds) && p.intervals.count>=2 &&
                      p.intervals.allSatisfy{$0.count==2 && $0[0]<$0[1] && ($0[1]<30 || $0[0]>45)},
                      "\(name) resumed at \(p.seconds)s, did not count skipped 30–45s, \(p.intervals)")
        }
        // This marker records the latest shared position after rewinding.
        // The private episode histories keep the furthest confirmed position.
        let contacts=try await social("state")["contacts"] as? [JSON] ?? []
        guard let marker=contacts.first(where:{$0["id"] as? String==peer})?["marker"] as? JSON,
              let item=marker["item"] as? JSON,let at=marker["seconds"] as? Double,
              item["slug"] as? String=="local",item["number"] as? String=="3",
              (19...25).contains(at) else{throw Failure("Shared rewind marker did not reach the server")}
        print(String(format:"PASS Pair marker received at %.3fs",at))
        try await eval("exercise('toggle')")
        try await until("Resume before the ending"){x,y in self.room.playingTogether && x.running && y.running}
        try await eval("exercise('ending')")
        try await until("Both media elements reach the real ending",limit:12){x,y in
            x.mode=="ended" && y.mode=="ended" && x.paired && y.paired && abs(x.seconds-y.seconds)<0.25
        }
        // Click only the host's ordinary next-episode button. A new invite,
        // proposal from the test driver or start command would mask a bug.
        try await eval("exercise('follow')")
        var early=false
        try await until("Automatic follow on both screens before the first frame advances",limit:14){x,y in
            for sample in [x,y] where sample.part=="4" && sample.ready {
                if !sample.paused || sample.seconds>0.1 {early=true}
            }
            return [x,y].allSatisfy{$0.part=="4" && $0.ready && $0.follow && $0.holding && !$0.countdown.isEmpty}
        }
        try check(!early,"Host waited for the phone before the second episode")
        try await until("Both players present new frames on the second source"){x,y in
            self.room.playingTogether && self.drift(x,y)<0.35 &&
            [x,y].allSatisfy{$0.running && $0.part=="4" && $0.follow && $0.presented>12 && $0.countdown.isEmpty && $0.seconds<4}
        }
        try await measure("follow",scope:scope)
        let exitTime = try await snapshot().0.seconds
        room.leave()
        try await until("Leave releases both players"){x,y in !x.paired && !y.paired}
        for _ in 0..<100 where read("mac-exit")==nil || read("phone-exit")==nil {try await sleep(40)}
        guard read("mac-exit")==own,read("phone-exit")==peer else{
            throw Failure("Missing exit acknowledgement for the current pair")
        }
        let finalContacts=try await social("state")["contacts"] as? [JSON] ?? []
        guard let saved=finalContacts.first(where:{$0["id"] as? String==peer})?["marker"] as? JSON,
              let finalItem=saved["item"] as? JSON,finalItem["slug"] as? String=="local",
              finalItem["number"] as? String=="4",let position=saved["seconds"] as? Double,
              position>0,abs(position-exitTime)<1.5 else{
            throw Failure("The final shared bookmark did not survive exit")
        }
        print("PASS Both exits acknowledged and final episode bookmark preserved",position)
        if read("late-marker") != nil {print("PASS Rejected duplicate after peer exit")}
    }
}

@main @MainActor private struct Mac{
    static func main(){
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task{ @MainActor in
            let args=CommandLine.arguments
            let host=Screen(dir:URL(fileURLWithPath:args[1]),api:args[2],web:args[3])
            var failed=false
            do{try await host.test(scope:args[4])}catch{print("FAIL \(error)");failed=true}
            try? host.put("stop")
            for _ in 0..<90 where host.read("closed")==nil{try? await host.sleep(50)}
            if host.read("closed")==nil{print("FAIL iPhone cleanup timed out");failed=true}
            if let error=host.read("error"){print("FAIL iPhone \(error)");failed=true}
            do{try await host.cleanup()}catch{print("FAIL cleanup \(error)");failed=true}
            exit(failed ? 1:0)
        }
        app.run()
    }
}
