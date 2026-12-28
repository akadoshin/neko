#!/bin/zsh
set -euo pipefail
cd "$0:h/.."
base=$(mktemp -d "$TMPDIR/neko-atlas.XXXXXXXX")
trap 'rm -rf -- "$base"' EXIT
cat > "$base/Fixture.swift" <<'SWIFT'
import Foundation

private final class Clock: @unchecked Sendable {
    private let lock=NSLock()
    private var time=Date(timeIntervalSince1970:1_800_000_000)
    func read() -> Date { lock.withLock { time } }
    func add(_ seconds:TimeInterval) { lock.withLock { time.addTimeInterval(seconds) } }
}

private final class Fixture:URLProtocol {
    private static let lock=NSLock()
    private static var calls=0, action="ok"
    private static var bulletins=[String:(Data,Bool)]()
    static func send(_ kind:String,stamp:Int,delayed:Bool,retain:Bool=true,rows:[[String:Any]]) throws {
        let payload=try JSONSerialization.data(withJSONObject:["fetchedAt":stamp,"stale":delayed,"items":rows])
        lock.withLock {bulletins[kind]=(payload,retain)}
    }
    static var count:Int { lock.withLock { calls } }
    static func mode(_ value:String) { lock.withLock { action=value } }
    override class func canInit(with request:URLRequest) -> Bool { true }
    override class func canonicalRequest(for request:URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        let url=request.url!
        if url.host=="neko-api.akadoshingames.co" {
            precondition(request.httpMethod=="GET" && url.query==nil)
            precondition(request.value(forHTTPHeaderField:"Authorization")==nil && request.value(forHTTPHeaderField:"Cookie")==nil)
            let value=Self.lock.withLock {Self.bulletins[url.lastPathComponent]}
            let headers=["Content-Type":"application/json","Cache-Control":value?.1==true ? "public":"NO-STORE"]
            let http=HTTPURLResponse(url:url,statusCode:value==nil ? 503:200,httpVersion:"HTTP/1.1",headerFields:headers)!
            client?.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
            client?.urlProtocol(self,didLoad:value?.0 ?? Data())
            client?.urlProtocolDidFinishLoading(self)
            return
        }
        precondition(url.absoluteString=="https://graphql.anilist.co/")
        precondition(request.httpMethod=="POST")
        precondition(request.value(forHTTPHeaderField:"Authorization")==nil && request.value(forHTTPHeaderField:"Cookie")==nil)
        let mode=Self.lock.withLock { Self.calls+=1; return Self.action }
        typealias Row=[String:Any]
        func tag(_ name:String, adult:Bool=false, general:Bool=false, spoiler:Bool=false, rank:Int=80) -> Row {
            ["name":name,"rank":rank,"isAdult":adult,"isGeneralSpoiler":general,"isMediaSpoiler":spoiler]
        }
        var row:Row=[
            "id":7,"idMal":23,"isAdult":false,"type":"ANIME","status":"FINISHED","format":"TV",
            "title":["romaji":"Luna","english":"Moon","native":"Luna"],"genres":["Comedy","Adventure"],
            "description":"Una <b>noche</b> &amp; otra.","averageScore":76,"trending":455,
            "startDate":["year":2008],"seasonYear":2009,"studios":["nodes":[["name":"Astro"]]],
            "stats":["scoreDistribution":[["score":40,"amount":10],["score":60,"amount":15]]],
            "tags":[tag("Space"),tag("Time",rank:98),tag("Space"),tag("General",general:true),tag("Hidden",spoiler:true),
                     tag("Private",adult:true),tag("Hentai"),tag("Minor",rank:13),["name":"Unknown","rank":100]]
        ]
        func change(_ extras:Row) -> Row { row.merging(extras) { _,value in value } }
        var media=[row,row,change(["id":11,"isAdult":true]),change(["id":12,"isAdult":NSNull()]),
                   change(["id":13,"type":"MANGA"]),change(["id":14,"status":"NOT_YET_RELEASED"]),
                   change(["id":15,"genres":["Hentai"]]),change(["id":16,"genres":["Ecchi"]])]
        var status=200, headers=["Content-Type":"application/json"]
        switch mode {
        case "ok": headers["Cache-Control"]="no-cache, private"
        case "update": media=[change(["id":99])]
        case "ratelimit": status=429; headers["Retry-After"]="90"; headers["X-RateLimit-Reset"]="1800000120"
        case "outage": status=503; headers["Retry-After"]="Fri, 15 Jan 2027 08:02:00 GMT"
        case "invalid": row["averageScore"]=110; row["trending"] = -10; row["description"]="~!Spoiler!~"
            row["stats"]=["scoreDistribution":[["score":40,"amount":10],["score":40,"amount":10]]]; media=[row]
        case "html": headers["Content-Type"]="text/html"
        case "oversize": headers["Content-Length"]="999999"
        case "nostore": headers["Cache-Control"]="private, no-store"
        case "empty": media=[]
        case "toomany": media=Array(repeating:row,count:25)
        case "private": media=[change(["isAdult":true])]
        default: break
        }
        var payload:Row=["data":["Page":["media":media]]]
        if mode=="cancel" {client?.urlProtocol(self,didFailWithError:URLError(.cancelled));return}
        if mode=="hang" {return}
        if mode=="calendar" || mode=="calendarNoStore" {
            if mode=="calendarNoStore" {headers["Cache-Control"]="no-store"}
            let events:[Row]=[["airingAt":1_800_003_000,"episode":3,
                               "media":["type":"ANIME","isAdult":false,"title":["romaji":"Direct"]]]]
            payload=["data":["Page":["airingSchedules":events]]]
        }
        if mode=="errors" { payload["errors"]=[["message":"Incomplete"]] }
        let data=try! JSONSerialization.data(withJSONObject:payload)
        let http=HTTPURLResponse(url:url,statusCode:status,httpVersion:"HTTP/1.1",headerFields:headers)!
        client?.urlProtocol(self,didReceive:http,cacheStoragePolicy:.notAllowed)
        client?.urlProtocol(self,didLoad:data)
        client?.urlProtocolDidFinishLoading(self)
    }
}

@main enum Tests {
    typealias Row=[String:Any]
    static func parse(_ raw:String) throws -> Row {
        try JSONSerialization.jsonObject(with:Data(raw.utf8)) as! Row
    }
    static func items(_ value:Row) -> [Row] { value["items"] as! [Row] }
    static func main() async throws {
        var count=0
        func check(_ valid:Bool,_ label:String) {
            if !valid { print("FAIL",label); exit(1) }
            count+=1
            print("OK",label)
        }
        let dir=URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true)
        let file=dir.appendingPathComponent("atlas.json")
        let config=URLSessionConfiguration.ephemeral
        config.protocolClasses=[Fixture.self]
        let fake=URLSession(configuration:config)
        defer { fake.invalidateAndCancel() }
        let clock=Clock()
        func make(_ timer:Clock) -> Atlas { Atlas(file:file,session:fake,now:{timer.read()}) }
        let a=make(clock)
        async let first=a.snapshot()
        async let second=a.snapshot()
        let fresh=try await parse(first)
        let same=try await parse(second)
        check(Fixture.count==1 && items(same).count==items(fresh).count,"One query for two readers")
        check(fresh["fetchedAt"] as? Int==1_800_000_000 && fresh["stale"] as? Bool==false,"Timestamp in seconds")
        check(items(fresh).count==1,"Deduplicate and exclude mature titles, manga and upcoming releases")
        let row=items(fresh)[0]
        check(row["id"] as? Int==7 && row["idMal"] as? Int==23 && row["title"] as? String=="Luna" &&
              row["aliases"] as? [String]==["Moon"],"Identifiers and names without duplicates")
        check(row["score"] as? Int==76 && row["trend"] as? Int==455 && row["votes"] as? Int==25,"Activity remains distinct from votes and scores")
        check(row["studio"] as? String=="Astro" && row["year"] as? Int==2008 && row["format"] as? String=="TV","Studio and release year")
        check(row["summary"] as? String=="Una noche & otra.","Description without HTML")
        check(row["tags"] as? [String]==["Time","Space"],"Discard less reliable, adult and spoiler labels")
        let disk=try String(contentsOf:file,encoding:.utf8)
        check(!disk.contains("scoreDistribution") && !disk.contains("Hidden") && !disk.contains("Private"),"Disk only with selected public data")
        clock.add(3599)
        let b=make(clock)
        let warm=try await parse(b.snapshot())
        check(Fixture.count==1 && warm["stale"] as? Bool==false,"Restart with fresh cache")
        clock.add(1)
        Fixture.mode("update")
        let old=try await parse(b.snapshot())
        check(old["stale"] as? Bool==true && items(old)[0]["id"] as? Int==7,"The expired response is labeled")
        let refreshed=try await parse(b.snapshot(waitForFresh:true))
        check(Fixture.count==2 && refreshed["stale"] as? Bool==false && items(refreshed)[0]["id"] as? Int==99,"Complete shared revalidation")
        clock.add(3600)
        Fixture.mode("outage")
        let offline=try await parse(b.snapshot())
        let missed=try? await b.snapshot(waitForFresh:true)
        let stale=try await parse(b.snapshot())
        check(missed==nil && Fixture.count==3 && offline["stale"] as? Bool==true && stale["stale"] as? Bool==true,"HTTP 503 preserves latest copy with warning")
        clock.add(82_800)
        let expired=try? await b.snapshot()
        check(expired==nil && !FileManager.default.fileExists(atPath:file.path),"Stop serving after 24 hours and remove the file")
        for mode in ["ratelimit","outage"] {
            Fixture.mode(mode)
            let timer=Clock()
            let c=make(timer), start=Fixture.count
            _=try? await c.snapshot()
            Fixture.mode("ok")
            timer.add(119)
            let paused=try? await c.snapshot()
            check(paused==nil && Fixture.count==start+1,"Respect Retry-After and X-RateLimit-Reset for \(mode)")
            timer.add(1)
            _=try await c.snapshot()
            check(Fixture.count==start+2,"Recovery after \(mode)")
            try FileManager.default.removeItem(at:file)
        }
        Fixture.mode("nostore")
        let noStore=make(clock)
        _=try await noStore.snapshot()
        let reuse=try? await noStore.snapshot()
        check(reuse==nil && !FileManager.default.fileExists(atPath:file.path),"Never cache no-store responses")
        for mode in ["html","oversize","errors","empty","toomany","private"] {
            Fixture.mode(mode)
            let bad=try? await make(clock).snapshot()
            check(bad==nil && !FileManager.default.fileExists(atPath:file.path),"Refuses \(mode) without polluting the cache")
        }
        Fixture.mode("invalid")
        try Data("archivo roto".utf8).write(to:file)
        let fixed=try await parse(make(clock).snapshot())
        let result=items(fixed)[0]
        check(result["score"]==nil && result["votes"]==nil && result["summary"]==nil && result["trend"]==nil,
              "Repair corrupt data and discard invalid statistics and text with spoilers")
        func client(_ clock:Clock,file:URL?=nil) -> Atlas {
            Atlas(file:file,session:fake,sharedFeeds:true,now:{clock.read()})
        }
        func calendar(_ atlas:Atlas) async throws -> [Row] {
            let text=try await atlas.calendar()
            return try JSONSerialization.jsonObject(with:Data(text.utf8)) as! [Row]
        }
        let start=1_800_000_000
        let oldStamp=start-7200
        let timer=Clock()
        let recent:[Row]=[["name":"Past","date":start-1,"episode":1],["name":"Now","date":start,"episode":2],
                          ["name":"Future","date":start+120,"episode":3],["name":"Next","date":start+3600,"episode":4],
                          ["name":"Outside","date":start+700000,"episode":5]]
        try Fixture.send("trends",stamp:oldStamp,delayed:true,rows:[row])
        try Fixture.send("calendar",stamp:oldStamp,delayed:true,rows:recent)
        Fixture.mode("update")
        let livePage=try await parse(client(timer).snapshot())
        check(items(livePage)[0]["id"] as? Int==99 && livePage["stale"] as? Bool==false,"Prefer direct trends to a delayed bulletin")
        Fixture.mode("calendar")
        let liveEvents=try await calendar(client(timer))
        check(liveEvents.first?["name"] as? String=="Direct","Prefer a direct schedule to stale events")

        Fixture.mode("outage")
        let delayedFile=dir.appendingPathComponent("delayed.json")
        let fallback=client(timer,file:delayedFile),before=Fixture.count
        let delayed=try await parse(fallback.snapshot())
        check(delayed["fetchedAt"] as? Int==oldStamp && delayed["stale"] as? Bool==true,"Preserve the original timestamp and stale flag")
        let events=try await calendar(fallback)
        check(events.map{$0["name"] as! String}==["Future","Next"] && events.allSatisfy{$0["stale"] as? Bool==true && $0["fetchedAt"] as? Int==oldStamp},
              "A trend rate limit still permits delayed upcoming events")
        check(Fixture.count==before+1,"Respect upstream backoff across feeds")
        timer.add(120)
        let remaining=try await calendar(fallback)
        check(remaining.count==1 && remaining.first?["name"] as? String=="Next","Remove aired events on cache hits")
        let newer=client(timer,file:delayedFile)
        try Fixture.send("trends",stamp:oldStamp-30,delayed:true,rows:[row])
        let preserved=try await parse(newer.snapshot(waitForFresh:true))
        check(preserved["fetchedAt"] as? Int==oldStamp && preserved["stale"] as? Bool==true,"Do not replace newer disk data with older server data")
        let preservedDisk=try parse(String(contentsOf:delayedFile,encoding:.utf8))
        check(preservedDisk["fetchedAt"] as? Int==oldStamp,"Retain the newer snapshot across restarts")

        let age=Clock()
        try Fixture.send("trends",stamp:start-86399,delayed:false,rows:[row])
        try Fixture.send("calendar",stamp:start-86399,delayed:false,rows:recent)
        let last=client(age)
        let boundary=try await parse(last.snapshot())
        let soon=try await calendar(last)
        check(boundary["stale"] as? Bool==true && soon.first?["stale"] as? Bool==true,"Never trust a fresh flag on old data")
        age.add(1)
        let expiredTrends=try? await last.snapshot(),expiredSchedule=try? await last.calendar()
        check(expiredTrends==nil && expiredSchedule==nil,"Drop both cached and shared feeds at 24 hours")

        try Fixture.send("trends",stamp:start,delayed:false,rows:[row])
        let freshAfterExpiry=try await parse(client(age).snapshot())
        check(freshAfterExpiry["stale"] as? Bool==false,"A new publication with the current timestamp is fresh")
        let zero=Clock(),uncachedFile=dir.appendingPathComponent("uncached.json")
        try Fixture.send("trends",stamp:oldStamp,delayed:true,retain:false,rows:[row])
        try Fixture.send("calendar",stamp:oldStamp,delayed:true,retain:false,rows:recent)
        let uncached=client(zero,file:uncachedFile)
        _=try await uncached.snapshot()
        let next=try? await uncached.snapshot()
        check(next==nil && !FileManager.default.fileExists(atPath:uncachedFile.path),"No-store delayed trends never enter memory or disk")
        _=try await uncached.calendar()
        try Fixture.send("calendar",stamp:start,delayed:false,rows:[recent[3]])
        let restored=try await calendar(uncached)
        check(restored.count==1 && restored.first?["stale"]==nil,"No-store calendar does not hide a fresh bulletin during trend backoff")
        Fixture.mode("calendarNoStore")
        try Fixture.send("calendar",stamp:oldStamp,delayed:true,rows:recent)
        let direct=client(zero),initial=Fixture.count
        _=try await direct.calendar()
        _=try await direct.calendar()
        check(Fixture.count==initial+2,"No-store direct calendar responses are fetched again")

        Fixture.mode("cancel")
        let cancelledTrends=try? await client(zero).snapshot()
        let cancelledSchedule=try? await client(zero).calendar()
        check(cancelledTrends==nil && cancelledSchedule==nil,"Cancellation never substitutes stale data")
        Fixture.mode("hang")
        let waiting=client(zero),prior=Fixture.count
        let blocked=Task {try await waiting.snapshot()}
        for _ in 0..<100 where Fixture.count==prior {try await Task.sleep(nanoseconds:5_000_000)}
        try Fixture.send("calendar",stamp:start,delayed:false,rows:recent)
        let simultaneous=try await calendar(waiting)
        blocked.cancel()
        let abandoned=try? await blocked.value
        check(simultaneous.count==2 && abandoned==nil && Fixture.count==prior+1,"A pending trend request cannot block a shared calendar read")
        if ProcessInfo.processInfo.environment["NEKO_ATLAS_LIVE"]=="1" {
            let live=Atlas(file:dir.appendingPathComponent("live.json"))
            let liveResult=try await parse(live.snapshot())
            let rows=items(liveResult)
            check((1...24).contains(rows.count) && liveResult["stale"] as? Bool==false,"AniList responded with \(rows.count) suitable titles")
            check(rows.contains { $0["score"] != nil && $0["votes"] != nil && $0["trend"] != nil && $0["tags"] != nil },"Real activity, genre and rating signals")
            let liveSecond=try await parse(live.snapshot())
            check(items(liveSecond).count==rows.count && liveResult["fetchedAt"] as? Int==liveSecond["fetchedAt"] as? Int,"Immediate subsequent index read")
        }
        print("Atlas checks passed \(count)")
    }
}
SWIFT
xcrun swiftc -swift-version 5 -target arm64-apple-macos14.0 -parse-as-library -warnings-as-errors Sources/Atlas.swift "$base/Fixture.swift" -o "$base/Checks"
"$base/Checks" "$base"
