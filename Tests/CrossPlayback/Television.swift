import Foundation
import WebKit

extension Screen {
    // Drive the production room from the actual receiver's media time. Never
    // substitute a Mac player or an estimated timeline for the TV observation.
    func television(_ folder:URL,peer:String,key:String)async throws {
        func display()throws ->JSON{
            let data=try Data(contentsOf:folder.appendingPathComponent("display"))
            guard let d=try JSONSerialization.jsonObject(with:data) as? JSON,
                  d["active"] as? Bool==true else{throw Failure("TV disconnected")}
            return d
        }
        func command(_ packet:JSON)throws{
            var body=packet
            body["id"]=UUID().uuidString
            try JSONSerialization.data(withJSONObject:body).write(to:folder.appendingPathComponent("instruction"),options:.atomic)
        }
        let base=Int.random(in:100...1000000)
        let first=try display()
        guard let duration=first["duration"] as? Double, (65...6000).contains(duration) else{throw Failure("Invalid TV duration")}
        try await eval("startTV()")
        var lastReport = -1,sequence=0,handled=0,quiet=0.0
        var observations=0
        var seekSent=0.0
        var sentSticker=""
        func tick()async throws ->JSON{
            if !issues.isEmpty{throw Failure(issues.joined(separator:" "))}
            if let error=read("error"){throw Failure("Phone: "+error)}
            let d=try display()
            let report=d["reports"] as? Int ?? -1
            guard report != lastReport,let at=d["seconds"] as? Double,let status=d["status"] as? String,
                  ["PLAYING","PAUSED_PLAYBACK"].contains(status) else{return d}
            observations+=1
            lastReport=report
            guard at<duration-0.1 else{throw Failure("Unexpected end of stream")}
            let paused=status=="PAUSED_PLAYBACK"
            let sample:JSON=["seconds":at,"duration":duration,"paused":paused,"waiting":d["waiting"] as? Bool ?? false,
                "ahead":d["ahead"] as? Int ?? 0,"commanded":now()<quiet,"seeking":false,"ended":false]
            guard let reply=try await page.callAsyncJavaScript("return tvStatus(sample)",arguments:["sample":sample],in:nil,contentWorld:.page) as? JSON else{throw Failure("TV clock rejected")}
            var packet:JSON=["together":true,"waiting":reply["waiting"] as? Bool ?? false]
            if let stamp=reply["sequence"] as? Int,stamp>sequence,let name=reply["sticker"] as? String,!name.isEmpty {
                sequence=stamp;handled+=1;sentSticker=name
                packet["sequence"]=stamp+base;packet["symbol"]=name
                print("Received phone reaction",name,stamp)
            }
            if let target=reply["seek"] as? Double {
                packet["seek"]=target;packet["paused"]=reply["paused"] as? Bool ?? paused
                quiet=now()+1.5;seekSent=now()
            }else if let intent=reply["paused"] as? Bool,intent != paused {
                packet["paused"]=intent
                quiet=now()+1.0
            }
            if packet.count>2 {try command(packet)}
            return d
        }
        @discardableResult func waitFor(_ title:String,_ seconds:Double=15,_ match:(JSON,Snapshot)->Bool)async throws->JSON{
            let start=now()
            var frames=0
            var note=""
            while now()-start<seconds {
                let d=try await tick()
                if let raw=read("snapshot") {
                    let snap=try JSONDecoder().decode(Snapshot.self,from:Data(raw.utf8))
                    frames=snap.presented
                    let at=d["seconds"] as? Double ?? 0
                    note="TV \(at) \(d["status"] ?? "-") phone \(snap.seconds) paused \(snap.paused) active \(room.active) waiting \(room.stalled) \(room.peerWaiting)"
                    if Date().timeIntervalSince1970-snap.time<1.1,match(d,snap){
                        print("PASS",title,note,"phone frames",frames,"TV frames",d["frames"] ?? "-", "time",now()-start)
                        fflush(stdout)
                        return d
                    }
                }
                try await sleep(60)
            }
            throw Failure(title+" "+note+" phone frames "+String(frames))
        }
        func playing(_ d:JSON,_ y:Snapshot)->Bool{
            room.playingTogether && y.running && d["status"] as? String=="PLAYING" &&
                abs((d["seconds"] as? Double ?? -10)-y.seconds)<1.1 && (d["width"] as? Int ?? 0)>0
        }
        defer{try? command(["paused":true,"together":false,"waiting":false])}
        try command(["together":true,"paused":false,"symbol":"","sequence":0])
        for _ in 0..<80 {
            let d=try await tick()
            if d["status"] as? String=="PLAYING", (d["seconds"] as? Double ?? 0)>0.5 {break}
            try await sleep(80)
        }
        try await social("invite",["peer":peer,"publicKey":key])
        try put("invite")
        let start=try await waitFor("Encrypted invitation and simultaneous video",24){d,y in playing(d,y) && y.presented>8}
        try await guest("react")
        try await waitFor("TV painted phone heart",12){d,y in
            handled>0 && sequence>0 && sentSticker=="heart" &&
              d["painted"] as? Int==sequence+base && playing(d,y) && (d["seconds"] as? Double ?? 0)>(start["seconds"] as? Double ?? 0)+1.2
        }
        try await guest("toggle")
        try await waitFor("iPhone paused both screens"){d,y in d["status"] as? String=="PAUSED_PLAYBACK" && y.paused && self.room.paused}
        try await guest("stall")
        let moved=try await waitFor("iPhone sought to 52 seconds while paused"){d,y in
            abs((d["seconds"] as? Double ?? 0)-52)<0.55 && abs(y.seconds-52)<0.6 && y.paused && d["status"] as? String=="PAUSED_PLAYBACK"
        }
        try check(seekSent>0 && moved["seekOK"] as? Bool==true,"Receiver sought in place in \(moved["seekTime"] ?? "-") seconds")
        try await guest("toggle")
        try await waitFor("Both screens resumed"){d,y in playing(d,y) && y.seconds>=53.2}
        try await guest("fire")
        try await waitFor("Second phone sticker rendered on TV"){d,y in handled>=2 && sentSticker=="fire" && d["painted"] as? Int==sequence+base && playing(d,y) && y.seconds>=55}
        try await guest("toggle")
        try await waitFor("Final pause"){d,y in d["status"] as? String=="PAUSED_PLAYBACK" && y.paused}
        try await sleep(400)
        try await guest("progress")
        let saved=try await take("history")
        guard let local=try await page.evaluateJavaScript("inspectProgress()") as? String else{throw Failure("No TV progress")}
        for entry in [local,saved]{
            guard let data=try JSONSerialization.jsonObject(with:Data(entry.utf8)) as? JSON,let log=data["intervals"] as? [[Double]],
                  log.count>=2,log.allSatisfy({$0.count==2 && ($0[1]<30 || $0[0]>45)}) else{throw Failure("Incorrect watch intervals")}
            print("PASS progress",log)
        }
        try await verifySavedEpisode()
        print("PASS phone and TV with",observations,"independent reports and",handled,"reactions")
        room.leave()
    }
}
