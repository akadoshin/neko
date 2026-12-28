import Foundation

@main @MainActor struct UsageTests {
    final class Sink {
        var requests = [[String:Any]]()
        var result = 204
        var suspended: CheckedContinuation<Int,Never>?
        var holdNext = false
        func post(_ bytes: Data) async -> Int {
            requests.append(try! JSONSerialization.jsonObject(with:bytes) as! [String:Any])
            if holdNext {
                holdNext = false
                return await withCheckedContinuation { suspended = $0 }
            }
            return result
        }
        var latest: [String:Any] { requests.last! }
        var counts: [String:Int] { latest["counts"] as! [String:Int] }
    }

    static var checks = 0
    static func check(_ value: Bool, _ label: String) {
        precondition(value,label)
        print("OK",label)
        checks += 1
    }
    static func drain() async {
        for _ in 0..<20 { await Task.yield() }
    }
    static func testPresence(_ folder: URL) async throws {
        let domain = "local.neko.live.tests." + UUID().uuidString
        let defaults = UserDefaults(suiteName:domain)!
        defer { defaults.removePersistentDomain(forName:domain) }
        let path = folder.appendingPathComponent("Live/usage.plist")
        var date = Date()
        let records = Sink(), states = Sink()
        func open() -> UsageMeter {
            UsageMeter(defaults:defaults,file:path,version:"1.0.0",now:{date},upload:records.post,
                       presence:{ await states.post($0) == 204 ? 0 : 70 })
        }
        var meter = open()
        meter.start()
        _ = meter.handle("liveOn")
        _ = meter.handle("active")
        _ = meter.handle("on")
        await drain()
        let installation = records.latest["token"] as! String
        meter = open()
        meter.start()
        _ = meter.handle("playing")
        await drain()
        check(states.requests.isEmpty && !meter.liveEnabled,"An earlier daily opt-in never enables presence")
        _ = meter.handle("liveOn")
        _ = meter.handle("active")
        await drain()
        let first = states.latest
        let code = first["token"] as! String
        let local = try PropertyListSerialization.propertyList(from:Data(contentsOf:path),format:nil) as! [String:Any]
        check(code != installation && code.range(of:"^[0-9a-f]{64}$",options:.regularExpression) != nil &&
              !defaults.dictionaryRepresentation().description.contains(code) && !local.description.contains(code) &&
              local["token"] as? String == installation,"Session identity stays in memory without replacing the daily ID")
        check(Set(first.keys)==["v","token","seq","action","state"] && first["action"] as? String == "presence" &&
              first["state"] as? String == "active" && first["seq"] as? Int == 1,"Presence has its own minimal wire format")
        _ = meter.handle("playing")
        _ = meter.handle("active")
        await drain()
        check(states.requests.count==1,"Fast playback transitions coalesce")
        date.addTimeInterval(4)
        _ = meter.handle("playing")
        await drain()
        date.addTimeInterval(40)
        _ = meter.handle("playing")
        await drain()
        check(states.requests.count==3 && states.latest["token"] as? String == code &&
              states.latest["seq"] as? Int == 3,"State changes and heartbeats use ordered updates")
        meter.foreground(false)
        _ = meter.handle("active")
        await drain()
        check(states.requests.count==4 && states.latest["state"] as? String == "away","Background cannot report foreground activity")
        date.addTimeInterval(5)
        _ = meter.handle("playing")
        await drain()
        check(states.latest["state"] as? String == "playing","Advancing mini player can resume while inactive")
        _ = meter.handle("liveOff")
        _ = meter.handle("playing")
        await drain()
        check(states.requests.count==6 && states.latest["state"] as? String == "away" &&
              records.latest["token"] as? String == installation && meter.choice == .on,"Opting out of presence leaves daily counters enabled")
        meter.foreground(true)
        _ = meter.handle("liveOn")
        states.result=429
        _ = meter.handle("active")
        await drain()
        check(states.latest["token"] as? String != code && states.latest["seq"] as? Int == 1,"Re-enabling starts a new ephemeral session")
        states.result=204
        date.addTimeInterval(40)
        _ = meter.handle("playing")
        await drain()
        check(states.requests.count==7,"A cooldown drops samples without queueing")
        date.addTimeInterval(40)
        _ = meter.handle("active")
        await drain()
        let previous = states.latest["token"] as! String
        check(states.requests.count==8 && states.latest["seq"] as? Int == 2,"Only fresh state is sent after cooldown")
        meter.terminate()
        await drain()
        meter = open()
        meter.start()
        _ = meter.handle("active")
        await drain()
        check(meter.liveEnabled && states.requests[8]["state"] as? String == "away" &&
              states.latest["token"] as? String != previous,"Restart keeps the independent choice and rotates the session")
        _ = meter.handle("playing")
        meter.withdraw()
        await drain()
        check(states.latest["state"] as? String == "away" && !meter.liveEnabled &&
              records.latest["action"] as? String == "delete","Full opt-out cancels pending state and withdraws both signals")
        _ = meter.handle("onLive")
        _ = meter.handle("active")
        await drain()
        check(meter.liveEnabled && states.latest["state"] as? String == "active","Explicit combined opt-in enables both features")
        if CommandLine.arguments.contains("--local") {
            let a = try JSONSerialization.data(withJSONObject:first)
            let b = try JSONSerialization.data(withJSONObject:states.requests[3])
            let active = await UsageTransport.presence(a)
            let away = await UsageTransport.presence(b)
            let replay = await UsageTransport.presence(a)
            check(active==0 && away==0 && replay==0,"Local Worker accepts native heartbeats, withdrawal and stale delivery")
        }
    }
    static func main() async throws {
        let suite = "local.neko.usage.tests." + UUID().uuidString
        let defaults = UserDefaults(suiteName:suite)!
        defer { defaults.removePersistentDomain(forName:suite) }
        let dir = URL(fileURLWithPath:CommandLine.arguments[1]).appendingPathComponent("Usage")
        try await testPresence(dir)
        let file = dir.appendingPathComponent("local.plist")
        let server = Sink()
        var now = ISO8601DateFormatter().date(from:"2026-12-28T04:58:40Z")!
        func open(_ version: String = "10.18.0") -> UsageMeter {
            UsageMeter(defaults:defaults,file:file,version:version,now:{now},upload:server.post)
        }
        var meter = open()
        meter.start()
        meter.foreground(true)
        _ = meter.handle(["mika":5])
        await drain()
        check(meter.handle("state") == "ask" && server.requests.isEmpty && !FileManager.default.fileExists(atPath:file.path),
              "No identifier, queue or upload before permission")
        defaults.set("not sent",forKey:"profiles.v1")
        meter = open()
        meter.start()
        check(meter.handle("on") == "on","Opt-in persisted")
        await drain()
        let first = server.latest
        let key = first["token"] as! String
        check(key.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil &&
              !defaults.dictionaryRepresentation().description.contains(key),"Installation key isolated from defaults")
        check(Set(first.keys)==Set(["v","token","action","day","kind","platform","version","counts"]),
              "Exact wire contract with no account or profile")
        #if os(iOS)
        let platform = "iphone"
        #else
        let platform = "mac"
        #endif
        check(first["kind"] as? String == "new" && first["day"] as? String == "2026-12-27" &&
              first["platform"] as? String == platform && server.counts == ["launches":1,"sessions":1],
              "Fresh installation frozen before profile creation and dates use Bogotá")
        #if os(macOS)
        let attrs = try FileManager.default.attributesOfItem(atPath:file.path)
        check(attrs[.posixPermissions] as? Int == 0o600,"Private file permissions")
        #endif
        meter.start()
        meter.foreground(true)
        for malformed: Any in [["title":"unused"],["mika":"1"],["mika":true],["mika":0],["plays":-1],["plays":0.5],
                              ["launches":1],["sessions":1],["mika":10_001],["activeSeconds":86_401],
                              ["plays":1,"url":"test"],["token":1],"unexpected"] as [Any] {
            precondition(meter.handle(malformed)==nil)
        }
        now.addTimeInterval(20)
        check(meter.handle(["mika":1,"activeSeconds":20])=="on","Accepted only positive allowlisted deltas")
        await drain()
        check(server.requests.count==1,"No per-event uploads")
        now.addTimeInterval(26)
        _ = meter.handle(["activeSeconds":26,"plays":1,"playSeconds":13])
        await drain()
        check(server.requests.count==2 && server.counts==["sessions":1,"launches":1,"mika":1,"activeSeconds":46,"plays":1,"playSeconds":13],
              "Repeated WebView starts do not increment launches or sessions")
        now.addTimeInterval(35)
        _ = meter.handle(["activeSeconds":1,"stalls":1])
        await drain()
        check(server.latest["day"] as? String == "2026-12-28" && server.counts == ["activeSeconds":1,"stalls":1],
              "Day switch during a session resets counters without adding a session")
        meter = open("10.19.0")
        meter.start()
        now.addTimeInterval(50)
        _ = meter.handle(["searches":1])
        await drain()
        check(server.latest["token"] as? String == key && server.latest["version"] as? String == "10.19.0" &&
              server.counts["launches"]==1 && server.counts["sessions"]==nil,"Upgrade retains the identity and the 30-minute session")
        now.addTimeInterval(1_800)
        meter.foreground(true)
        await drain()
        check(server.counts["sessions"]==1 && server.counts["launches"]==1,"Thirty minutes of inactivity starts another session")
        for _ in 0..<20 {
            now.addTimeInterval(1_804)
            _ = meter.handle(["playSeconds":10_000])
            await drain()
        }
        check(server.requests.filter{$0["day"] as? String=="2026-12-28"}.count==10,"Ten-update cap for an active day")
        now.addTimeInterval(86_400)
        _ = meter.handle(["completions":2])
        await drain()
        let old = server.requests[server.requests.count-2]["counts"] as! [String:Int]
        check(old["playSeconds"]==86_400 && server.counts["completions"]==2,"Closed day final correction and bounded totals")
        server.result = 503
        check(meter.handle("off")=="deleting","Stop immediately even when offline")
        await drain()
        check(Set(server.latest.keys)==["v","token","action"] && server.latest["action"] as? String=="delete",
              "Remote erasure carries no counters")
        let local = try PropertyListSerialization.propertyList(from:Data(contentsOf:file),format:nil) as! [String:Any]
        check((local["days"] as? [String:Any])?.isEmpty==true && local["activity"]==nil,"Erase local counters before retrying")
        meter = open()
        meter.start()
        await drain()
        check(meter.handle("on")=="deleting" && meter.handle(["plays":1])=="deleting","No reactivation over a pending deletion")
        server.result = 204
        _ = meter.handle("retry")
        await drain()
        check(meter.choice == .off && !FileManager.default.fileExists(atPath:file.path),"Acknowledgment destroys the old key")
        server.holdNext = true
        _ = meter.handle("on")
        await drain()
        check(server.latest["token"] as? String != key && server.latest["kind"] as? String == "existing",
              "Re-enabling rotates the identifier without creating a new-install claim")
        meter.withdraw()
        await drain()
        server.suspended?.resume(returning:204)
        await drain()
        check(meter.choice == .off && server.latest["action"] as? String=="delete","Late acknowledgment cannot resurrect removed data")
        defaults.removePersistentDomain(forName:suite)
        defaults.set("legacy",forKey:"shelfUnified")
        server.result = 429
        meter = open()
        meter.start()
        _ = meter.handle("on")
        await drain()
        let before = server.requests.count
        now.addTimeInterval(290)
        _ = meter.handle(["earlyExits":1])
        await drain()
        check(server.requests.count==before && server.latest["kind"] as? String=="existing","Existing shelf and bounded retries")
        server.result = 204
        now.addTimeInterval(10)
        _ = meter.handle(["errors":1])
        await drain()
        check(server.counts["earlyExits"]==1 && server.counts["errors"]==1,"Retries upload latest totals")
        now.addTimeInterval(8*86_400)
        server.result = 410
        _ = meter.handle(["saves":1])
        await drain()
        check(server.counts["saves"]==1 && meter.choice == .off,"Expired days excluded and revoked key disabled")
        if CommandLine.arguments.contains("--local") {
            defaults.removePersistentDomain(forName:suite)
            let shadow = Sink()
            let local = UsageMeter(defaults:defaults,file:file,version:"10.18.0",upload:shadow.post)
            local.start()
            _ = local.handle("on")
            await drain()
            var sample = shadow.latest
            sample["counts"] = Dictionary(uniqueKeysWithValues:UsageMeter.Field.allCases.map { ($0.rawValue,1) })
            let body = try JSONSerialization.data(withJSONObject:sample)
            local.withdraw()
            await drain()
            let deletion = try JSONSerialization.data(withJSONObject:shadow.latest)
            let first = await UsageTransport.post(body)
            let retry = await UsageTransport.post(body)
            let erase = await UsageTransport.post(deletion)
            let stale = await UsageTransport.post(body)
            let eraseAgain = await UsageTransport.post(deletion)
            check(first==204 && retry==204 && erase==204 && stale==410 && eraseAgain==204,
                  "Local Worker accepts native payloads, deduplicates, revokes and rejects late reports")
        }
        print("UsageMeter:",checks,"checks passed without external requests")
    }
}
